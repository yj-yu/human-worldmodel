"""Causal updates from available pulse summaries. See MEAL_INNOVATION_PLAN.md.

Only training folds enter fit(). Inference receives an explicit prefix with
one to three observations. Everything is expressed as change from baseline.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass

import numpy as np

from . import meal_heart_model as learner
from .meal_heart_transfer import apply

PLAN = "bf43d371c36344ce2dbc752d861c702362357e1b"
PENALTY = 0.1
ITERATIONS = 3000


@dataclass(frozen=True)
class Batch:
    person: np.ndarray
    x: np.ndarray
    y: np.ndarray

    def subset(self, idx):
        return Batch(self.person[idx], self.x[idx], self.y[idx])

    def prefix(self, count):
        return Batch(
            self.person, np.column_stack((self.x, self.y[:, :count])), self.y[:, count:]
        )

    @classmethod
    def from_panel(cls, d):
        return cls(d.person, d.x, d.y)


def residuals(train):
    if len(np.unique(train.person)) < 3:
        raise ValueError("At least three training participants")
    result = {
        "food": np.empty_like(train.y, dtype=float),
        "context": np.empty_like(train.y, dtype=float),
    }
    for inner, held in learner.folds(train):
        for name, values in result.items():
            model = learner.ridge(inner, context=name == "context")
            values[held] = train.y[held] - model.predict(train.x[held])
    return result


def gains(person, errors, count):
    if count not in (1, 2, 3) or errors.shape != (len(person), 4):
        raise ValueError("Prefix size")
    w = learner.weights(person)
    c = errors.T @ (w[:, None] * errors)
    penalty = PENALTY * np.diag(np.maximum(c.diagonal()[:count], 1e-9))
    return np.linalg.solve(c[:count, :count] + penalty, c[:count, count:])


def radius(person, errors):
    w = learner.weights(person)
    mass = w.sum()

    def quantile(x):
        idx = np.argsort(x)
        coverage = np.cumsum(w[idx])
        return x[idx[np.searchsorted(coverage, 0.9 * mass - 1e-14)]]

    return np.apply_along_axis(quantile, 0, abs(errors))


def bands(person, errors):
    corrected = np.empty_like(errors[:, 1:])
    for who in np.unique(person):
        mask = person == who
        gain = gains(person[~mask], errors[~mask], 1)
        corrected[mask] = errors[mask, 1:] - errors[mask, :1] @ gain
    return {
        "ridge": radius(person, errors[:, 1:]),
        "updated": radius(person, corrected),
    }


def ensemble(x, params):
    z = (x - params["center"]) / params["scale"]
    values = [np.tanh(z @ a + b) @ c + d for a, b, c, d in params["networks"]]
    return np.mean(values, axis=0) * params["sigma"] + params["mean"]


def fit(train, *, net=True):
    if not np.isfinite(train.y).all() or not np.isfinite(train.x).all():
        raise ValueError("Missing training data")
    r = residuals(train)
    model = {
        "ridge": asdict(learner.ridge(train)),
        "context": asdict(learner.ridge(train, context=True)),
        "bands": bands(train.person, r["food"]),
        "updates": {},
    }
    for k in (1, 2, 3):
        model["updates"][str(k)] = {
            "food": gains(train.person, r["food"], k),
            "context": gains(train.person, r["context"], k),
            "direct": asdict(learner.ridge(train.prefix(k))),
        }
    stats = []
    if net:
        early = train.prefix(1)
        params = {}
        estimates, stats = learner.neural(
            early, early.x, iterations=ITERATIONS, capture=params
        )
        np.testing.assert_allclose(
            ensemble(early.x, params), estimates, rtol=0, atol=1e-9
        )
        model["neural"] = params
    return model, stats


def predict(model, x, observations):
    n, k = observations.shape
    if not n or k not in (1, 2, 3) or x.shape != (n, 7):
        raise ValueError("Forecast inputs")
    if not np.isfinite(x).all() or not np.isfinite(observations).all():
        raise ValueError("Missing observation or feature")
    matrices = model["updates"][str(k)]
    food = apply(x, model["ridge"])
    context = apply(x, model["context"])
    residual = observations - food[:, :k]
    before = food[:, k:]
    last = np.broadcast_to(observations[:, k - 1 : k], before.shape)
    full = np.column_stack((x, observations))
    predictions = {
        "ridge": before,
        "carry": np.zeros_like(before),
        "last": last,
        "average": 0.5 * last,
        "half": before + 0.5 * residual[:, -1:],
        "updated": before + residual @ matrices["food"],
        "context": context[:, k:],
        "noFood": context[:, k:]
        + (observations - context[:, :k]) @ matrices["context"],
        "direct": apply(full, matrices["direct"]),
    }
    if k == 1 and "neural" in model:
        predictions["neural"] = ensemble(full, model["neural"])
    return predictions
