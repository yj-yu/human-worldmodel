"""Direct 15-minute CGM prediction with a fixed population prior and local fit.

Inputs are nominal five-minute grid levels. Missing history bins are NaN.
Neither forecasts nor fits alter any of the physiological state variables.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_next_model as prior
else:
    import meal_next_model as prior

ROOT = Path(__file__).resolve().parent
FIT = ROOT / "cgm_resolution_fit.json"
DEV = ROOT / "cgm_resolution_internal.json"
EXT = ROOT / "cgm_resolution_transfer.json"
PLAN = "72a7cb2f77d62532548a9f8fc6945c960c09c422"
BASE = "8f25de14b0ddea8d880088f82e04be8200cd1401"
ISSUES = tuple(range(60, 106, 5))
METHODS = ("hold", "trend", "previous", "aligned", "shared", "local")
SEED = 41813
MIN_SLOTS = 228
MIN_WINDOWS = 96
POPULATION = 0.05
LOCAL = 0.10
SPEC = {
    "plan": PLAN,
    "base": BASE,
    "issues": list(ISSUES),
    "methods": list(METHODS),
    "bins": 285,
    "minimum": MIN_SLOTS,
    "windows": MIN_WINDOWS,
    "step": 5,
    "horizon": 15,
    "scale": 20,
    "delta": 10,
    "level": 40,
    "clip": 3,
    "population_ridge": POPULATION,
    "local_ridge": LOCAL,
    "target": 0.90,
    "seed": SEED,
}


def sequences(values):
    return np.lib.stride_tricks.sliding_window_view(values, 10, axis=-1)


def levels_ok(values):
    return prior.usable_levels(values)


def counts(days):
    """First four and ten consecutive bins required by the paired designs."""
    n = len(days)
    coarse, fine = days[:, :95], days[:, 95:]
    if days.shape != (n, 380) or not (levels_ok(days) | np.isnan(days)).all():
        raise ValueError("Invalid combined day")
    valid = np.isfinite(coarse)
    ready = np.isfinite(fine)
    return np.stack(
        [
            valid.sum(1),
            prior.windows(valid).all(-1).sum(1),
            ready.sum(1),
            sequences(ready).all(-1).sum(1),
        ],
        axis=1,
    )


def sufficient(days):
    return (counts(days) >= np.array([76, 32, MIN_SLOTS, MIN_WINDOWS])).all(axis=1)


def design(previous, median, fine):
    """Last seven readings in time order. No future target or group label."""
    if previous.shape[-1] != 7 or previous.shape[:-1] != np.shape(median):
        raise ValueError("Seven levels and a day center per issue")
    z = (previous[..., 6] - median) / 40
    delta = (
        np.diff(previous, axis=-1)[..., ::-1] / 10
        if fine
        else np.diff(previous[..., ::3], axis=-1)[..., ::-1] / 20
    )
    return prior.cap(np.concatenate([delta, z[..., None]], axis=-1))


def weights(who, unit):
    """Equal people, equal units within people, equal issues in each unit."""
    groups, inverse, n = np.unique(
        np.stack([who, unit], axis=1), axis=0, return_inverse=True, return_counts=True
    )
    inverse = inverse.reshape(-1)
    return prior.hour.weights(groups[:, 0])[inverse] / n[inverse]


@dataclass(frozen=True)
class Inputs:
    days: np.ndarray
    day: np.ndarray
    previous: np.ndarray

    def __post_init__(self):
        n = len(self.day)
        if not n or self.previous.shape != (n, 7) or not levels_ok(self.previous).all():
            raise ValueError("Incomplete issue")
        if (
            self.day.ndim != 1
            or not np.issubdtype(self.day.dtype, np.integer)
            or self.day.min() < 0
            or self.day.max() >= len(self.days)
        ):
            raise ValueError("Incorrect history index")
        if not sufficient(self.days).all():
            raise ValueError("History too sparse for matched methods")

    def take(self, index):
        keep, local = np.unique(self.day[index], return_inverse=True)
        return Inputs(self.days[keep], local, self.previous[index])

    @property
    def center(self):
        return np.nanmedian(self.days[:, :95], axis=1)[self.day]


def learn(inputs, truth, who, unit):
    n = len(inputs.day)
    if truth.shape != (n,) or not levels_ok(truth).all():
        raise ValueError("Invalid training targets")
    x = design(inputs.previous, inputs.center, True)
    y = prior.cap((truth - inputs.previous[:, -1]) / 20)
    mass = weights(who, unit)
    return np.linalg.solve(
        x.T @ (x * mass[:, None]) + POPULATION * np.eye(x.shape[1]), x.T @ (mass * y)
    ).round(10)


def adapt(fine_days, median, anchor, fine):
    """Earlier outcomes stay inside the same day. A gap drops the whole example."""
    z = sequences(fine_days)
    valid = np.isfinite(z).all(-1)
    n = valid.sum(axis=1)
    if (n < MIN_WINDOWS).any():
        raise ValueError("Too few windows")
    prior_w = np.asarray(anchor, dtype=float)
    if prior_w.shape != ((7,) if fine else (3,)) or not np.isfinite(prior_w).all():
        raise ValueError("Wrong population slopes")
    x = design(z[..., :7], np.broadcast_to(median[:, None], valid.shape), fine)
    x = np.where(valid[..., None], x, 0)
    y = np.where(valid, prior.cap((z[..., 9] - z[..., 6]) / 20), 0)
    gram = x.transpose(0, 2, 1) @ x / n[:, None, None]
    rhs = np.einsum("nqi,nq->ni", x, y) / n[:, None]
    return np.linalg.solve(
        gram + LOCAL * np.eye(x.shape[2]), (rhs + LOCAL * prior_w)[..., None]
    )[..., 0]


def profiles(days, previous, shared):
    if not sufficient(days).all():
        raise ValueError("Need both clocks")
    old = prior.summarize(days[:, :95])
    native = days[:, 95:]
    return old, {
        "previous": old.adapt(previous),
        "aligned": adapt(native, old.median, previous, False),
        "local": adapt(native, old.median, shared, True),
    }


def predict(inputs, previous, shared):
    """Return all six point forecasts and a shared earlier-only scale."""
    old, slopes = profiles(inputs.days, previous, shared)
    day = inputs.day
    p = inputs.previous
    center = old.median[day]
    coarse = design(p, center, False)
    fine = design(p, center, True)
    g = p[:, -1]

    def apply(a, w):
        return g + 20 * prior.cap((a * w).sum(axis=-1))

    values = {
        "hold": g,
        "trend": g + np.clip((g - p[:, 3]) / 2, -60, 60),
        "previous": apply(coarse, slopes["previous"][day]),
        "aligned": apply(coarse, slopes["aligned"][day]),
        "shared": apply(fine, shared),
        "local": apply(fine, slopes["local"][day]),
    }
    if not all(np.isfinite(v).all() for v in values.values()):
        raise ValueError("Non-finite prediction")
    return values, old.spread[day]
