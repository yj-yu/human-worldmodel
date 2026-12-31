"""Sequential conditioning on a small physiological ensemble.

Only comparisons of group-average curves, see GALLBLADDER_FOLLOWUP.md.
Entries contain alternative kinetics and do not describe patient types.
"""

from __future__ import annotations

from dataclasses import dataclass
from itertools import product

import numpy as np

from .gallbladder import Response

FOLLOW = "2e2c345411144502c0842fb0dde8bb2ff09b7dce"
STEPS_PER_MINUTE = 4
ESTIMATORS = ("frozen", "carry", "reset", "scale", "last", "both")


def bank(m):
    def entry(l, t, r, j):
        delay, wd = l
        tau, wt = t
        rec, wr = r
        return (
            m.delay + delay,
            m.tau * tau,
            m.recovery * rec,
            m.contraction * 2 ** (j / 2),
            np.log(wd * wt * wr) - j * j / 8,
        )

    inputs = product(
        ((0, 4), (8, 2), (20, 1)),
        ((0.35, 1), (0.6, 2), (1.0, 4), (1.7, 2), (3.0, 1)),
        ((0.5, 1), (1.0, 2), (2.0, 1)),
        range(-5, 6),
    )
    return np.array([entry(*p) for p in inputs], float)


def transition(ensemble, half, f, clock, offset):
    """Evaluate the state and log memory on one common time grid.

    Differences between two possible remaining fractions decay exactly
    by exp(-integral(r + c u)), independent of their initial values.
    """
    d, tau, r, c, _ = ensemble.T[:, :, None]
    start = min(0, offset)
    steps = np.arange((clock.max() - start) * STEPS_PER_MINUTE + 1) / STEPS_PER_MINUTE
    right = steps + start - offset
    dt = np.clip(right - d, 0, 1.0 / STEPS_PER_MINUTE)
    dt[:, 0] = 0.0
    drive = f * np.exp(-np.maximum(0, right - d - dt / 2) / tau)
    rate = r + c * drive / (half + drive)
    areas = dt * rate
    a = np.cumsum(areas, axis=1)
    adds = -r * np.expm1(-areas) / rate
    x = (1 + np.cumsum(adds * np.exp(a), axis=1)) * np.exp(-a)
    idx = (clock - start) * STEPS_PER_MINUTE
    return 100 * (1 - x[:, idx]), a[:, idx]


def weights(log_prior, predicted, revealed, sd):
    obs = np.asarray(revealed, float)
    if (
        not np.isfinite(sd)
        or sd <= 0
        or obs.ndim != 1
        or not obs.size
        or not np.isfinite(obs).all()
        or np.any(obs >= 100)
        or np.any(obs < -100)
    ):
        raise ValueError(
            "Expected finite percentage drops and positive measurement noise"
        )
    logw = log_prior - 0.5 * np.square((predicted - obs) / sd).sum(axis=1)
    w = np.exp(logw - np.max(logw))
    return w / w.sum()


@dataclass(frozen=True)
class Forecast:
    estimates: dict
    residual_pp: float
    scale: float
    effective: float


class Trial:
    """Construct without outcomes. Only two revealed values enter forecast()."""

    def __init__(self, model: Response, fat, clock, cut, offset=0):
        t = np.array(clock)
        if (
            not np.isfinite(fat)
            or not 0 < fat <= 100
            or offset not in (-5, 0, 5)
            or cut not in (30, 60)
            or t.ndim != 1
            or t.dtype.kind not in "iu"
            or not t.size
            or np.any(np.diff(t) <= 0)
            or t[0] < 0
        ):
            raise ValueError(
                "Need increasing minute clock, 30/60 cut, known dose and allowed shift"
            )

        def nearest(at):
            i = np.argmin(abs(t - at))
            if abs(t[i] - at) > 5:
                raise ValueError("No eligible observation")
            return i

        self.given = np.array([nearest(cut // 2), nearest(cut)])
        self.held = np.flatnonzero((t > t[self.given[-1]]) & (t <= cut * 2))
        if len(self.held) < 2:
            raise ValueError("Need two later observations")
        self.times = t[np.r_[self.given, self.held]]
        grid = bank(model)
        self.log_prior = grid[:, -1]
        self.path, self.area = transition(grid, model.half, fat, self.times, offset)
        self.active = self.times - offset
        self.base = model.drop(fat, self.active)[0]
        self.fat, self.model = fat, model
        nominal = np.flatnonzero(
            np.isclose(grid[:, 0], model.delay)
            & np.isclose(grid[:, 1], model.tau)
            & np.isclose(grid[:, 2], model.recovery)
            & np.isclose(grid[:, 3], model.contraction)
        )
        (self.nominal,) = nominal
        if not np.allclose(self.base, self.path[self.nominal], atol=1.0e-10, rtol=0):
            raise ValueError("Reference trajectory drift")
        self.remain = np.exp(self.area[:, 1:2] - self.area[:, 2:])

    def adjust(self, last):
        lo, hi = 0.0, 6.0
        for _ in range(40):
            c = (lo + hi) / 2
            val = self.model.drop(self.fat, self.active[1], c)[0, 0]
            if val < last:
                lo = c
            else:
                hi = c
        scale = (lo + hi) / 2
        return scale, self.model.drop(self.fat, self.active[1:], scale)[0]

    def forecast(self, revealed, sd=4.0):
        y = np.asarray(revealed, float)
        if y.shape != (2,):
            raise ValueError("Reveal only the planned pair")
        w = weights(self.log_prior, self.path[:, :2], y, sd)
        last = weights(self.log_prior, self.path[:, 1:2], y[1:], sd)
        conditional = self.path[:, 2:] + (y[1] - self.path[:, 1:2]) * self.remain
        scale, calibrated = self.adjust(y[1])
        return Forecast(
            {
                "frozen": self.base[2:].copy(),
                "carry": np.full(len(self.held), y[1]),
                "reset": conditional[self.nominal],
                "scale": calibrated[1:],
                "last": last @ conditional,
                "both": w @ conditional,
            },
            calibrated[0] - y[1],
            scale,
            1 / (w @ w),
        )
