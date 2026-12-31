"""Fit a reduced, aggregate meal response and test cross-protocol transfer.

No online calls. The only fits use four published mean MRI trajectories.
Individual ultrasound measurements belong to a separate benchmark.
"""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np

PLAN = "0fa59dd4c9abc635373078a5a9f95efab7ac819a"
FIT = Path(__file__).with_name("gallbladder_fit.json")
DOSES = np.array([1.5, 3.5, 6.5, 10.0])
CLOCK = np.arange(5, 66, 10)
BARI_CLOCK = np.array([0, 5, 10, 15, 20, 25, 30, 45, 60, 75, 90, 105, 120])
NAMES = ("Choco-A", "Choco-I", "Nutridrink")
LOW = np.array([0.0, 2.0, 0.05, 0.001, 0.001])
HIGH = np.array([7.0, 180.0, 100.0, 0.15, 0.5])


@dataclass(frozen=True)
class Response:
    delay: float
    tau: float
    half: float
    recovery: float
    contraction: float

    def __post_init__(self):
        p = np.array(list(asdict(self).values()))
        if (
            not np.isfinite(p).all()
            or np.min(p - LOW) < -1e-10
            or np.min(HIGH - p) < -1e-10
        ):
            raise ValueError("Expected finite response parameters within the protocol")

    def drop(self, fat, minutes, scale=1.0):
        """Percent volume reduction. Minutes on the half-minute grid.

        Integrate the contraction equation with a midpoint drive, splitting
        the activation step at the estimated delay. Vectorise over meals and
        use an integrating factor for the affine step recurrence.
        """
        f = np.asarray(fat, float).reshape(-1, 1)
        t = np.atleast_1d(np.asarray(minutes, float))
        s = np.asarray(scale, float).reshape(-1, 1)
        if (
            t.ndim != 1
            or not t.size
            or not f.size
            or not s.size
            or s.size not in {1, len(f)}
            or not all(np.isfinite(x).all() for x in [f, s, t])
            or np.min(f) < 0
            or np.min(s) < 0
            or np.max(s) > 6
            or np.min(t) < 0
            or np.max(t) > 180
            or not np.array_equal(t * 2, np.rint(t * 2))
        ):
            raise ValueError(
                "Nonnegative fat, scale 0–6, and half-minute times 0–180 required"
            )
        right = np.arange(0, t.max() + 0.25, 0.25)
        dt = np.clip(right - self.delay, 0, 0.25)
        dt[0] = 0.0
        z = f * np.exp(-np.maximum(0, right - dt / 2 - self.delay) / self.tau)
        q = self.recovery + self.contraction * s * (z / (self.half + z))
        area = q * dt
        log_weight = np.cumsum(area, axis=1)
        gain = -self.recovery * np.expm1(-area) / q
        x = (1.0 + np.cumsum(gain * np.exp(log_weight), axis=1)) * np.exp(-log_weight)
        return 100 * np.clip(1.0 - x[:, (4 * t).astype(int)], 0, 1)

    def calibrate(self, fat, fast, at45):
        """Use only the fasting and 45-minute scans. Return scale, signed residual."""
        f, v, y = np.broadcast_arrays(
            *[np.asarray(a, float).ravel() for a in (fat, fast, at45)]
        )
        if not (
            v.size
            and (v > 0).all()
            and (y > 0).all()
            and np.isfinite(v).all()
            and np.isfinite(y).all()
        ):
            raise ValueError("Positive volumes required")
        target = 100 * (1 - y / v)
        lo = np.zeros(len(v))
        hi = np.full(len(v), 6.0)
        for _ in range(44):
            mid = (lo + hi) / 2
            higher = self.drop(f, [45], mid)[:, 0] < target
            lo, hi = np.where(higher, mid, lo), np.where(higher, hi, mid)
        scale = np.where(f > 0, (lo + hi) / 2, 1.0)
        return scale, self.drop(f, [45], scale)[:, 0] - target


def rmse(residual):
    return float(np.sqrt(np.mean(np.square(residual))))


def mae(residual):
    return float(np.mean(np.abs(residual)))


def fit(doses, y, *, tau=None, warm=None):
    """Bounded multi-start. Use a common unit dose for the blind curve.

    For a single dose K sets the ratio to that dose and cannot be
    discarded. Retain K in both models.
    """
    from scipy.optimize import least_squares

    doses = np.array(doses, float)
    y = np.asarray(y, float)
    if (
        doses.ndim != 1
        or not doses.size
        or not np.isfinite(doses).all()
        or np.any(doses <= 0)
        or y.shape != (doses.size, CLOCK.size)
        or not np.isfinite(y).all()
    ):
        raise ValueError("Need complete scans for each training drink")
    # Fit the four positive parameters in log units.
    free = np.array([True, tau is None, True, True, True])

    def pack(p):
        return np.r_[p[0], np.log(p[1:])][free]

    def decode(w):
        z = w if tau is None else np.insert(w, 1, np.log(tau))
        return Response(z[0], *np.exp(z[1:]))

    def obj(w):
        return (decode(w).drop(doses, CLOCK) - y).ravel()

    seeds = (
        [list(asdict(warm).values())]
        if warm is not None
        else [
            [2.0, 15.0, 0.7, 0.03, 0.05],
            [0.0, 60.0, 1.0, 0.01, 0.02],
            [4.0, 5.0, 0.1, 0.003, 0.1],
            [6.0, 130.0, 25.0, 0.08, 0.2],
            [3.5, 25.0, 5.0, 0.05, 0.04],
        ]
    )
    candidates = [
        least_squares(
            obj,
            pack(seed),
            bounds=(pack(LOW), pack(HIGH)),
            xtol=1e-10,
            ftol=1e-10,
            gtol=1e-10,
            max_nfev=800,
        )
        for seed in seeds
    ]
    result = min(candidates, key=lambda b: b.cost)
    if not result.success:
        raise RuntimeError("Fit did not converge")
    return decode(result.x)


def load():
    obj = json.loads(FIT.read_text())
    if obj["plan"] != PLAN:
        raise ValueError("Wrong fit protocol")
    return Response(**obj["model"])
