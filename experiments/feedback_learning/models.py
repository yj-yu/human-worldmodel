# SPDX-License-Identifier: MIT
"""Point predictions, trained in A. All transforms for new records are frozen."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import Ridge
from threadpoolctl import threadpool_limits

import net

LEARNERS = ("ridge", "boost", "mlp")
BASES = ("last", "median", *LEARNERS, *(f"{name}_change" for name in LEARNERS))


@dataclass(frozen=True)
class Scaler:
    low: np.ndarray
    high: np.ndarray
    fill: np.ndarray
    mean: np.ndarray
    std: np.ndarray

    @classmethod
    def train(cls, source):
        x = source.copy()
        x[:, np.isnan(x).all(axis=0)] = 0
        lo, med, hi = np.nanquantile(x, [0.005, 0.50, 0.995], axis=0)
        data = np.where(np.isnan(x), med, x.clip(lo, hi))
        std = data.std(0)
        return cls(lo, hi, med, data.mean(0), np.where(std > 1e-10, std, 1.0))

    def transform(self, x):
        missing = np.isnan(x)
        imputed = np.where(missing, self.fill, x.clip(self.low, self.high))
        return np.column_stack(((imputed - self.mean) / self.std, missing))


def scale(last, observed):
    s = np.nanmean(np.abs(observed - last), axis=0)
    if not (np.isfinite(s) & (s > 0)).all():
        raise ValueError("Each lab needs training observations and positive loss")
    return s


def estimator(name):
    if name == "ridge":
        return Ridge(alpha=100, solver="cholesky")
    if name != "boost":
        raise ValueError(name)
    return HistGradientBoostingRegressor(
        learning_rate=0.055,
        max_iter=125,
        max_leaf_nodes=12,
        min_samples_leaf=48,
        l2_regularization=2.0,
        max_bins=127,
        loss="absolute_error",
        early_stopping=False,
        random_state=17617,
    )


def learn(name, x, target, other):
    if name == "mlp":
        return net.ensemble(x, target, other)
    predictions = []
    for col in target.T:
        mask = np.isfinite(col)
        predictions.append(estimator(name).fit(x[mask], col[mask]).predict(other))
    return np.column_stack(predictions)


def project(raw, last):
    mask = np.isfinite(last)
    if raw.shape != last.shape or not np.isfinite(raw[mask]).all():
        raise ArithmeticError("Missing prediction for observed lab")
    return np.where(mask, np.maximum(0.0, raw), np.nan)


@threadpool_limits.wrap(limits=1)
def predict(train, y, other, rules=None):
    """Only the training data have labels. Rules are fixed functions of histories.

    Each entry in rules maps its name to a pair of A and other predictions.
    The 'rule' entry is the accepted rule used by the hybrid. Include every
    proposal separately, in addition to this entry, irrespective of acceptance.
    """
    last = train.labs()
    current = other.labs()
    s = scale(last, y)
    outcome = np.where(np.isfinite(last), y, np.nan)
    x = train.matrix()
    scaler = Scaler.train(x)
    x = scaler.transform(x)
    new = scaler.transform(other.matrix())
    predictions = {"last": current.copy(), "median": other.labs("median").copy()}

    def fitted(name, center, offset):
        target = (outcome - center) / s
        p = learn(name, x, target, new)
        return project(p * s + offset, current)

    for name in LEARNERS:
        center = np.nanmedian(outcome, 0) if name == "mlp" else 0.0
        predictions[name] = fitted(name, center, center)
        predictions[name + "_change"] = fitted(name, last, current)
    population = np.nanmedian(last, 0)
    mid = (last + population) / 2
    midpoint = (current + population) / 2
    predictions["midpoint"] = midpoint
    predictions["midpoint_boost"] = fitted("boost", mid, midpoint)
    if rules is not None:
        for key, (p, q) in rules.items():
            if key in predictions:
                raise ValueError("Duplicate model")
            project(p, last)
            predictions[key] = project(q, current)
        predictions["rule_boost"] = fitted(
            "boost", rules["rule"][0], predictions["rule"]
        )
    return predictions
