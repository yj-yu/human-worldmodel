# SPDX-License-Identifier: MIT
"""Learn a blood test level or its change, using only the budgeted stays."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

import aggregate
import personal_fit

PENALTY = np.array([0.001, 0.01, 0.1, 1.0, 10.0, 100.0])
FOLDS = 3
METHODS = (
    "last",
    "linear",
    "ridge",
    "change_ridge",
    "tree",
    "change_tree",
    "discounted_tree",
    "discounted_change",
)
DIRECT = ("linear", "ridge", "tree")
PROPOSAL = METHODS[-1]


def folds(n):
    """A fixed permutation of eligible training rows. All estimators share folds."""
    if n < FOLDS:
        raise ValueError("Not enough training cases")
    order = np.random.Generator(np.random.PCG64(147092)).permutation(n)
    labels = np.empty(n, dtype=int)
    labels[order] = np.arange(n) % FOLDS
    return labels


def latest(x):
    return x[:, 3::10]


def design(x, new):
    """Center nonmissing values, impute, append indicators and standardize."""
    n = np.isfinite(x).sum(axis=0)
    fill = np.nansum(x, axis=0) / np.maximum(n, 1)

    def augment(z):
        missing = np.isnan(z)
        return np.column_stack((np.where(missing, fill, z), missing))

    train = augment(x)
    center, sd = train.mean(axis=0), train.std(axis=0)
    fixed = (np.ptp(train, axis=0) == 0) | (sd == 0)
    sd[fixed] = 1.0
    return (train - center) / sd, (augment(new) - center) / sd


def regress(last, y, level):
    centered = last - last.mean()
    variance = centered @ centered
    if np.ptp(last) == 0:
        return np.full_like(level, y.mean(), dtype=float)
    slope = (centered @ (y - y.mean())) / variance
    return np.maximum(0, y.mean() + slope * (level - last.mean()))


def candidates(x, y, j, new):
    """Two responses, six penalties and one tree per response, on one split."""
    last, level = latest(x)[:, j], latest(new)[:, j]
    target = np.column_stack((y, y - last))
    offset = np.column_stack((np.zeros(len(level)), level))
    z, test = design(x, new)
    base = target.mean(0)
    gram = z.T @ z
    rhs = z.T @ (target - base)
    penalty = len(y) * np.eye(z.shape[1])
    # Column k=0 estimates the next level, k=1 the increment above L.
    ridge = np.stack(
        [test @ np.linalg.solve(gram + a * penalty, rhs) for a in PENALTY], axis=-1
    )
    boosted = np.column_stack(
        [personal_fit.tree().fit(x, response).predict(new) for response in target.T]
    )
    return (
        np.maximum(0, ridge + (base + offset)[:, :, None]),
        np.maximum(0, boosted + offset),
    )


@dataclass(frozen=True)
class Tuning:
    penalties: np.ndarray
    weights: np.ndarray
    oof: tuple[str, str]


def select(x, y, j):
    """Estimate level/change hyperparameters from out-of-fold predictions only."""
    assignment = folds(len(y))
    ridge = np.empty((len(y), 2, len(PENALTY)))
    trees = np.empty((len(y), 2))
    for k in range(FOLDS):
        keep = assignment != k
        ridge[~keep], trees[~keep] = candidates(x[keep], y[keep], j, x[~keep])
    chosen = np.abs(ridge - y[:, None, None]).sum(0).argmin(axis=1)
    last = latest(x)[:, j]
    weights = np.array([personal_fit.trust(p - last, y - last) for p in trees.T])
    return Tuning(chosen, weights, (aggregate.numeric(ridge), aggregate.numeric(trees)))


def train(x, y, j, new):
    """Predict only where the anchor was observed. No evaluation labels needed."""
    last, all_levels = latest(x)[:, j], latest(new)[:, j]
    if not (np.isfinite(last).all() and np.isfinite(y).all() and (last >= 0).all()):
        raise ValueError("Training requires anchors and targets")
    take = np.isfinite(all_levels)
    level = all_levels[take]
    if not len(level):
        raise ValueError("No observed anchors")
    params = select(x, y, j)
    ridge, trees = candidates(x, y, j, new[take])
    adjusted = level[:, None] + params.weights * (trees - level[:, None])
    values = np.column_stack(
        (
            level,
            regress(last, y, level),
            ridge[:, np.arange(2), params.penalties],
            trees,
            np.maximum(0, adjusted),
        )
    )
    if not np.isfinite(values).all() or np.min(values) < 0:
        raise ValueError("Invalid prediction")
    pred = np.full((len(new), len(METHODS)), np.nan)
    pred[take] = values
    return pred, params
