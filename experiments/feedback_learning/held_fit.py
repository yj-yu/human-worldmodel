# SPDX-License-Identifier: MIT
"""Fit the six hourly models on A and calibrate strict-rise logits on feedback B."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from sklearn.ensemble import (
    HistGradientBoostingClassifier,
    HistGradientBoostingRegressor,
)
from sklearn.linear_model import LogisticRegression

import aggregate
import held_time as ht
import training

PARAMS = {
    "learning_rate": 0.055,
    "max_iter": 125,
    "max_leaf_nodes": 12,
    "min_samples_leaf": 48,
    "l2_regularization": 2.0,
    "max_bins": 127,
    "early_stopping": False,
    "random_state": 17617,
}


def eligible(dataset):
    return np.isfinite(ht.last(dataset.x)) & np.isfinite(dataset.y)


@dataclass(frozen=True)
class Predictions:
    last: np.ndarray
    median: np.ndarray
    rise: np.ndarray
    glucose_mean: np.ndarray

    def hashes(self):
        return {name: aggregate.numeric(x) for name, x in vars(self).items()}


@dataclass(frozen=True)
class Estimates:
    scales: np.ndarray
    cuts: np.ndarray
    levels: tuple
    classifiers: tuple
    links: tuple
    glucose: HistGradientBoostingRegressor

    def predict(self, x):
        baseline = ht.last(x)
        median, rise = (np.full_like(baseline, np.nan) for _ in range(2))
        mean = np.full(len(x), np.nan)
        for j, rows in enumerate(np.isfinite(baseline).T):
            if not rows.any():
                continue
            data = x[rows]
            median[rows, j] = np.maximum(
                0, self.scales[j] * self.levels[j].predict(data)
            )
            logits = self.classifiers[j].decision_function(data)
            rise[rows, j] = self.links[j].predict_proba(logits[:, None])[:, 1]
            if j == ht.GLUCOSE:
                mean[rows] = np.maximum(0, self.scales[j] * self.glucose.predict(data))
        for y, mask in (
            (median, baseline),
            (rise, baseline),
            (mean, baseline[:, ht.GLUCOSE]),
        ):
            if np.isinf(y).any() or not np.array_equal(
                np.isfinite(y), np.isfinite(mask)
            ):
                raise ArithmeticError("Missing prediction")
        return Predictions(baseline, median, rise, mean)


def fit(train, feedback):
    """No calibration-bank labels are used to fit a classifier or a link."""
    first, second = ht.last(train.x), ht.last(feedback.x)
    scales = np.nanmean(np.abs(train.y - first), axis=0)
    if not np.isfinite(scales).all() or np.any(scales <= 0):
        raise ValueError("Invalid scales")
    levels, models, links = [], [], []
    for j, (a, b) in enumerate(
        zip(eligible(train).T, eligible(feedback).T, strict=True)
    ):
        target = train.y[a, j] / scales[j]
        levels.append(
            HistGradientBoostingRegressor(loss="absolute_error", **PARAMS).fit(
                train.x[a], target
            )
        )
        if j == ht.GLUCOSE:
            glucose = HistGradientBoostingRegressor(loss="squared_error", **PARAMS).fit(
                train.x[a], target
            )
            cuts = np.quantile(first[a, j], [0.25, 0.5, 0.75], method="linear")
        clf = HistGradientBoostingClassifier(loss="log_loss", **PARAMS)
        clf.fit(train.x[a], train.y[a, j] > first[a, j])
        logits = clf.decision_function(feedback.x[b])
        calibrator = LogisticRegression(alpha=1, solver="lbfgs", tol=1e-9, max_iter=400)
        calibrator.fit(logits[:, None], feedback.y[b, j] > second[b, j])
        if (
            not np.array_equal(calibrator.classes_, [False, True])
            or calibrator.n_iter_[0] >= 400
        ):
            raise ArithmeticError("Invalid calibration fit")
        models.append(clf)
        links.append(calibrator)
    return Estimates(scales, cuts, tuple(levels), tuple(models), tuple(links), glucose)


def prepare(folder):
    """Reconstruct the training data and all frozen source predictions."""
    train, feedback, calibration = ht.training(folder)
    model = fit(train, feedback)
    source = {"a": train, "feedback": feedback, "calibration": calibration}
    predictions = {k: model.predict(v.x) for k, v in source.items()}
    report = {
        "labs": ht.LABS,
        "units": ht.UNITS,
        "scale": model.scales,
        "glucose_quartiles": model.cuts,
        "slopes": [link.coef_[0, 0] for link in model.links],
        "intercepts": [link.intercept_[0] for link in model.links],
        "panels": {k: training.panel(ht.last(v.x), v.y) for k, v in source.items()},
        "source": {
            k: {
                "features": aggregate.numeric(v.x),
                "outcomes": aggregate.numeric(v.y),
                "predictions": predictions[k].hashes(),
            }
            for k, v in source.items()
        },
    }
    return report, model, predictions["calibration"], calibration.y
