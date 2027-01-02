# SPDX-License-Identifier: MIT
"""Learn from other stays, discount a new reading, and quantify forecast noise."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from sklearn.ensemble import HistGradientBoostingRegressor

import personal_time as pt

STEPS = tuple(range(1, len(pt.HOURS)))
BASES = ("age", "sex", "both", "history")
SIZES = (250, 500, 1000, 2000)
PATHS = 12
PERTURBATIONS = 8


def tree(*, noise=False):
    return HistGradientBoostingRegressor(
        loss="absolute_error",
        learning_rate=0.06,
        max_iter=50 if noise else 85,
        max_leaf_nodes=10,
        l2_regularization=2.0,
        min_samples_leaf=64 if noise else 24,
        max_bins=127,
        early_stopping=False,
        random_state=71822,
    )


def scales(a):
    s = np.nanmean(abs(a.y - a.early), axis=0)
    if not np.all((s > 0) & np.isfinite(s)):
        raise ValueError("Invalid training scales")
    return s


def trust(diff, residual):
    """Minimize sum |r - a*d| over a in [0,1]. Lower weighted median in ties."""
    keep = np.isfinite(diff) & np.isfinite(residual) & (diff != 0)
    if not keep.any():
        return 0.0
    ratio = residual[keep] / diff[keep]
    w = abs(diff[keep])
    order = np.argsort(ratio, kind="stable")
    mass = np.cumsum(w[order])
    k = np.searchsorted(mass, mass[-1] / 2, side="left")
    return float(np.clip(ratio[order[k]], 0.0, 1.0))


def increment(x, h, p):
    return np.where(pt.changed(x, h), pt.level(x[:, h]) - p, 0.0)


def learn_steps(b):
    p = b.early.copy()
    weights = []
    for h in STEPS:
        diff = increment(b.x, h, p)
        w = np.array([trust(d, r) for d, r in zip(diff.T, (b.y - p).T, strict=True)])
        p = p + diff * w
        weights.append(w)
    return np.stack(weights)


def online(x, weights):
    p = pt.level(x[:, 0]).copy()
    out = {"last_6": p}
    for h, w in zip(STEPS, weights, strict=True):
        p = p + w * increment(x, h, p)
        out[f"step_{pt.HOURS[h]}"] = p
        out[f"last_{pt.HOURS[h]}"] = pt.level(x[:, h])
    return out


def inputs(x, mode):
    if mode == "age":
        return x[:, 0, 0:1]
    if mode == "sex":
        return x[:, 0, 1:2]
    if mode == "both":
        return x[:, 0, :2]
    if mode == "history":
        return x[:, -1, 2:]
    return x[:, pt.HOURS.index(mode), :]


def point_fit(a, s, mode, rows=None):
    x = inputs(a.x, mode)
    keep = a.mask
    if rows is not None:
        keep &= rows[:, None]
    return [tree().fit(x[m], a.y[m, j] / s[j]) for j, m in enumerate(keep.T)]


def point_predict(estimators, x, s, mode):
    predictors = inputs(x, mode)
    return np.maximum(
        0, np.column_stack([model.predict(predictors) for model in estimators]) * s
    )


def rank90(errors):
    """Calibration scores have no missing elements after assay selection."""
    if len(errors) < 9 or not np.all(np.isfinite(errors) & (errors >= 0)):
        raise ValueError("Insufficient or nonfinite calibration data")
    k = (9 * (len(errors) + 1) + 9) // 10
    return np.partition(errors, k - 1)[k - 1]


def noise_inputs(x, p, j, h, s):
    return np.column_stack((inputs(x, h), p[:, j] / s[j]))


@dataclass(frozen=True)
class Forecast:
    hour: int
    scales: np.ndarray
    level_models: list
    error_models: list
    constants: np.ndarray
    multipliers: np.ndarray

    def predict(self, x):
        p = point_predict(self.level_models, x, self.scales, self.hour)
        local = width(self.error_models, x, p, self.hour, self.scales)
        return p, local * self.multipliers


def width(models, x, p, h, s):
    sigma = [
        model.predict(noise_inputs(x, p, j, h, s)) for j, model in enumerate(models)
    ]
    return s * np.maximum(0.1, np.column_stack(sigma))


def train(a, b, c, h, s):
    models = point_fit(a, s, h)
    pred = point_predict(models, b.x, s, h)
    observed = abs(b.y - pred) / s
    error_models = [
        tree(noise=True).fit(
            noise_inputs(b.x, pred, j, h, s)[valid], observed[valid, j]
        )
        for j, valid in enumerate(b.mask.T)
    ]
    center = point_predict(models, c.x, s, h)
    spread = width(error_models, c.x, center, h, s)
    error = abs(c.y - center)
    fixed, local = [], []
    for j, eligible in enumerate(c.mask.T):
        fixed.append(rank90(error[eligible, j]))
        local.append(rank90(error[eligible, j] / spread[eligible, j]))
    return Forecast(h, s, models, error_models, np.array(fixed), np.array(local))


def nested(n):
    if max(SIZES) > n:
        raise ValueError("Too few training rows")
    rng = np.random.Generator(np.random.PCG64(871430))
    for r in range(PATHS):
        order = rng.permutation(n)
        mask = np.zeros(n, bool)
        for size in SIZES:
            mask[order[:size]] = True
            yield r, size, mask.copy()


def perturb(model, x, traces, site):
    """Stress the post-landmark readings. All original draws through hour six stay fixed."""
    sid = ("c", "eicu").index(site)
    out = {}
    for k, name in enumerate(("drop", "noise")):
        gen = np.random.Generator(
            np.random.PCG64(np.random.SeedSequence([63717, sid, k]))
        )
        modified = x.copy()
        simulations = []
        for _ in range(PERTURBATIONS):
            altered = traces.perturb(gen, model.scales, name)
            modified[:, -1] = altered.encode(x[:, 0, :2], pt.MINUTES[-1])
            simulations.append(model.predict(modified))
        out[name] = np.asarray(simulations)
    return out
