"""Causal CGM increments with a small, ephemeral prior-day ridge fit."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_hour_model as hour
else:
    import meal_hour_model as hour

PLAN = "2424da9c205a07b0428746a7dbb2531d55e9b162"
ROOT = Path(__file__).resolve().parent
FIT = ROOT / "meal_next_fit.json"
DEV = ROOT / "meal_next_internal.json"
EXT = ROOT / "meal_next_transfer.json"
METHODS = ("hold", "trend", "pooled", "local")
ISSUES = (60, 75, 90, 105)
BOOT = 80719
SPEC = {
    "plan": PLAN,
    "issues": list(ISSUES),
    "step": 15,
    "bins": 95,
    "minimum": 76,
    "windows": 32,
    "methods": list(METHODS),
    "scale": 20,
    "clip": 3,
    "population_ridge": 0.05,
    "local_ridge": 0.10,
    "floor": 5,
    "flat": 5,
    "target": 0.90,
    "seed": BOOT,
}


def usable_levels(a):
    return np.isfinite(a) & (a >= 20) & (a <= 600)


def cap(x):
    return np.clip(x, -SPEC["clip"], SPEC["clip"])


def features(previous, median):
    """Each row has exactly three available levels, oldest first."""
    if (
        previous.ndim != 3
        or previous.shape[-1] != 3
        or previous.shape[:1] != median.shape
    ):
        raise ValueError("Need three readings and a prior level")
    a, b, c = np.moveaxis(previous, -1, 0)
    return cap(
        np.stack((c - b, b - a, (c - median[:, None]) / 2), axis=-1) / SPEC["scale"]
    )


def windows(days):
    return np.lib.stride_tricks.sliding_window_view(days, 4, axis=-1)


@dataclass(frozen=True)
class History:
    median: np.ndarray
    spread: np.ndarray
    count: np.ndarray
    gram: np.ndarray
    rhs: np.ndarray

    def take(self, index):
        return History(
            *(
                x[index]
                for x in (self.median, self.spread, self.count, self.gram, self.rhs)
            )
        )

    def adapt(self, population):
        lam = SPEC["local_ridge"]
        adjusted = self.rhs + lam * np.asarray(population)
        # An explicit final dimension works with NumPy 1.x and 2.x.
        return np.linalg.solve(self.gram + lam * np.eye(3), adjusted[..., None])[..., 0]


def summarize(days):
    """Only the earlier 95 quarter-hours enter this solve."""
    days = np.asarray(days, dtype=float)
    if days.ndim != 2 or days.shape[1] != SPEC["bins"] or not len(days):
        raise ValueError("Expected one row of 95 bins per issue series")
    valid = usable_levels(days)
    if (
        np.any(valid.sum(axis=1) < SPEC["minimum"])
        or not (valid | np.isnan(days)).all()
    ):
        raise ValueError("Missing prior day or invalid reading")
    median = np.nanmedian(days, axis=1)
    spread = np.hypot(SPEC["floor"], np.nanmedian(abs(np.diff(days, axis=1)), axis=1))
    sequences = windows(days)
    complete = np.isfinite(sequences).all(axis=-1)
    count = complete.sum(axis=1)
    if np.any(count < SPEC["windows"]):
        raise ValueError("Too few complete windows")
    x = features(sequences[:, :, :3], median)
    y = cap((sequences[:, :, 3] - sequences[:, :, 2]) / SPEC["scale"])
    # Exclude the entire training example when even its target is missing.
    x = np.where(complete[:, :, None], x, 0)
    y = np.where(complete, y, 0)
    gram = np.einsum("nqi,nqj->nij", x, x) / count[:, None, None]
    rhs = np.einsum("nqi,nq->ni", x, y) / count[:, None]
    return History(median, spread, count, gram, rhs)


def learn(ids, past, previous, truth):
    if previous.shape != (len(ids), 4, 3) or truth.shape != (len(ids), 4):
        raise ValueError("Training requires four aligned issues per meal")
    if not usable_levels(truth).all() or not usable_levels(previous).all():
        raise ValueError("Training requires valid levels")
    x = features(previous, past.median).reshape(-1, 3)
    y = cap((truth - previous[:, :, 2]) / SPEC["scale"]).ravel()
    mass = np.repeat(hour.weights(ids) / 4, 4)
    gram = x.T @ (x * mass[:, None])
    rhs = x.T @ (mass * y)
    return np.linalg.solve(gram + SPEC["population_ridge"] * np.eye(3), rhs).round(10)


def apply(previous, features, coef):
    # np.einsum allows a common vector or one vector for each earlier day.
    change = np.einsum(
        "nqi,ni->nq", features, np.broadcast_to(coef, (len(previous), 3))
    )
    return previous[:, :, 2] + SPEC["scale"] * cap(change)


def predict(past, previous, population):
    if not usable_levels(previous).all():
        raise ValueError("Invalid input reading")
    x = features(previous, past.median)
    c = previous[:, :, 2]
    return {
        "hold": c.copy(),
        "trend": c + np.clip((c - previous[:, :, 1]) / 2, -60, 60),
        "pooled": apply(previous, x, population),
        "local": apply(previous, x, past.adapt(population)),
    }


def recursive(past, first, population):
    """No new readings after the first issue. Only the initial triple enters."""
    if first.shape != (len(past.median), 3) or not usable_levels(first).all():
        raise ValueError("Need initial measurements")
    through = first[:, None, :].copy()
    coef = past.adapt(population)
    result = []
    for _ in ISSUES:
        estimate = apply(through, features(through, past.median), coef)
        result.append(estimate[:, 0])
        through = np.concatenate((through[:, :, 1:], estimate[:, :, None]), axis=-1)
    return np.column_stack(result)


def calibrate(ids, forecast, truth, spread):
    if (
        truth.shape != (len(ids), 4)
        or spread.shape != (len(ids),)
        or not (spread > 0).all()
    ):
        raise ValueError("Invalid calibration panel")
    mass = np.repeat(hour.weights(ids) / 4, 4)
    result = {}
    for k in METHODS:
        if forecast[k].shape != truth.shape:
            raise ValueError("Misaligned calibration predictions")
        scores = abs(forecast[k] - truth) / spread[:, None]
        result[k] = round(float(hour.quantile(scores.ravel(), mass)), 10)
    return result
