"""Causal, multi-horizon ridge estimators for the frozen expiration study.

The individual history is a ten-bin vector in litres. Survey data and
future measurements are deliberately absent from the prediction interface.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

PENALTIES = (0.00001, 0.0001, 0.001, 0.01, 0.1, 1.0)
FRACTIONS = (0.0, 0.25, 0.5, 0.75, 1.0)
KINDS = ("summary", "history")


def design(x, kind):
    a = np.asarray(x, dtype=float)
    if kind not in KINDS or a.ndim != 2 or a.shape[1] != 10 or not np.all(np.isfinite(a)):
        raise ValueError("Expected ten finite 100 ms increments in litres")
    cols = [a.sum(axis=1), a.max(axis=1), a[:, 8], a[:, 9]]
    if kind == "history":
        cols.extend(a[:, :7].T)
    b = np.column_stack(cols)
    i, j = np.triu_indices(b.shape[1])
    return np.hstack((b, b[:, i] * b[:, j]))


def constrain(y):
    return np.maximum.accumulate(np.maximum(y, 0), axis=-1)


def remember(estimate, previous, observed, alpha):
    if not 0 <= alpha <= 1:
        raise ValueError("Memory gain must be in [0,1]")
    return constrain(estimate + alpha * (observed - previous))


def average(values, w):
    return np.average(values, weights=w, axis=0)


def errors(y, pred):
    if y.shape != pred.shape or y.ndim != 2 or y.shape[1] != 50:
        raise ValueError("Expected the same 50 horizons per row")
    return 1000 * np.abs(y - pred).mean(axis=1)


def score(y, pred, w):
    return float(average(errors(y, pred), w))


@dataclass(frozen=True)
class Model:
    kind: str
    penalty: float
    indices: np.ndarray
    mean: np.ndarray
    scale: np.ndarray
    bias: np.ndarray
    slopes: np.ndarray

    def raw(self, x):
        features = design(x, self.kind)[:, self.indices]
        return self.linear(features)

    def linear(self, features):
        return self.bias + (features - self.mean) / self.scale @ self.slopes

    def predict(self, x):
        return constrain(self.raw(x))


@dataclass(frozen=True)
class Moments:
    """Sufficient statistics for re-fitting at another ridge strength."""

    kind: str
    indices: np.ndarray
    mean: np.ndarray
    scale: np.ndarray
    bias: np.ndarray
    gram: np.ndarray
    rhs: np.ndarray

    def fit(self, penalty):
        if not np.isfinite(penalty) or penalty <= 0:
            raise ValueError("Positive penalty required")
        beta = np.linalg.solve(self.gram + penalty * np.eye(len(self.indices)), self.rhs)
        return Model(self.kind, penalty, self.indices, self.mean, self.scale, self.bias, beta)


def moments(x, y, weight, kind):
    return linear_moments(design(x, kind), y, weight, kind)


def linear_moments(a, y, weight, kind):
    if a.ndim != 2 or not np.isfinite(a).all():
        raise ValueError("Invalid feature matrix")
    y = np.asarray(y, dtype=float)
    w = np.asarray(weight, dtype=float)
    if w.shape != (len(a),) or not len(w) or not np.all(np.isfinite(w) & (w > 0)):
        raise ValueError("One positive weight per row")
    if y.shape != (len(a), 50) or not np.isfinite(y).all():
        raise ValueError("Expected 50 finite future increments per row")
    keep = np.flatnonzero(np.ptp(a, axis=0) > 0)
    w = w / w.sum()
    a = a[:, keep]
    mean = w @ a
    scale = np.sqrt(w @ (a - mean) ** 2)
    b = (a - mean) / scale
    bias = w @ y
    return Moments(kind, keep, mean, scale, bias, (b.T * w) @ b, (b.T * w) @ (y - bias))


@dataclass(frozen=True)
class Calibration:
    models: dict[str, Model]
    alpha: float
    blend: float
    grid: dict


def tune(stats, current, previous):
    """One tuning cycle, no refit and no use of final evaluation subjects."""
    models = {}
    grid = {}

    def loss(pred):
        return score(current.y, pred, current.weight)

    for kind in KINDS:
        candidates = [stats[kind].fit(value) for value in PENALTIES]
        scores = [loss(m.predict(current.x)) for m in candidates]
        grid[kind] = scores
        at = min(range(len(scores)), key=lambda i: (scores[i], -PENALTIES[i]))
        models[kind] = candidates[at]
    h = models["history"]
    a, b = h.predict(previous.x), h.predict(current.x)
    direct = constrain(previous.y)
    grid["memory"] = [loss(remember(b, a, previous.y, x)) for x in FRACTIONS]
    grid["blend"] = [loss((1 - x) * b + x * direct) for x in FRACTIONS]

    def smallest(key):
        return FRACTIONS[int(np.argmin(grid[key]))]

    return Calibration(models, smallest("memory"), smallest("blend"), grid)


def forecasts(fit: Calibration, x, prior_x, prior_y):
    """Make all paired predictions without access to the current target."""
    h = fit.models["history"]
    current = h.predict(x)
    previous = h.predict(prior_x)
    replay = constrain(prior_y)
    if not current.shape == previous.shape == prior_y.shape:
        raise ValueError("Expected matched current and prior efforts")
    return {
        "zero": np.zeros_like(current),
        "summary": fit.models["summary"].predict(x),
        "history": current,
        "memory": remember(current, previous, prior_y, fit.alpha),
        "replay": replay,
        "blend": (1 - fit.blend) * current + fit.blend * replay,
        # Negative control only. Rows are ordered by survey ID.
        "rotated": constrain(current + fit.alpha * np.roll(prior_y - previous, -1, axis=0)),
    }
