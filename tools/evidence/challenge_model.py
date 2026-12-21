"""A four-step blood-assay transition after a fixed oral glucose load.

Use participant splits. A forecast may receive only its available prefix.
Store the fitted population coefficients, never the originating records.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

METHODS = ("full", "levels", "glucose", "direct")
PENALTIES = (0.01, 0.1, 1.0, 10.0, 100.0)


def encode(values):
    x = np.asarray(values, dtype=float).copy()
    if x.shape[-1] not in (1, 2) or not np.isfinite(x).all() or (x < 0).any():
        raise ValueError("Invalid assay value")
    x[..., 0] = (x[..., 0] - 100) / 40
    if x.shape[-1] == 2:
        x[..., 1] = np.log((1 + x[..., 1]) / 11)
    return x


def decode(values):
    v = values.copy()
    v[..., 0] = values[..., 0] * 40 + 100
    if v.shape[-1] == 2:
        v[..., 1] = 11 * np.exp(values[..., 1]) - 1
    if not np.isfinite(v).all():
        raise ArithmeticError("Inversion overflow")
    return v


def features(x, key):
    """One feature row evaluated strictly at the end of the supplied prefix."""
    b = x[:, 0]
    if key not in METHODS or not 1 <= x.shape[1] <= 4:
        raise ValueError("Unknown method or issue time")
    if key == "direct":
        if x.shape[1] != 3:
            raise ValueError("Direct model issues only at 60 minutes")
        return np.column_stack((np.ones(len(x)), b, x[:, 1] - b, x[:, 2] - b))
    clock = np.zeros((len(x), 4))
    clock[:, x.shape[1] - 1] = 1
    current = x[:, -1]
    z = [clock, b, current - b]
    if key != "levels":
        z.append(current - x[:, -2] if x.shape[1] > 1 else np.zeros_like(b))
    return np.column_stack(z)


def arrays(panel, key):
    if panel.shape != (len(panel), 5, 2):
        raise ValueError("Training requires five paired samples")
    channels = 1 if key == "glucose" else 2
    x = encode(panel[..., :channels])
    if key == "direct":
        return features(x[:, :3], key)[:, None], (x[:, 4] - x[:, 0])[:, None]
    return np.stack([features(x[:, : t + 1], key) for t in range(4)], axis=1), x[
        :, 1:
    ] - x[:, :1]


@dataclass(frozen=True)
class Model:
    key: str
    penalty: float
    weights: np.ndarray

    def __post_init__(self):
        shape = {
            "full": (10, 2),
            "levels": (8, 2),
            "glucose": (7, 1),
            "direct": (7, 2),
        }.get(self.key)
        if (
            self.weights.shape != shape
            or self.penalty not in PENALTIES
            or not np.isfinite(self.weights).all()
        ):
            raise ValueError("Invalid transition")

    def predict(self, prefix):
        """Return forecasts after issue. Never silently discard later observations."""
        if prefix.ndim != 3 or prefix.shape[-1] != 2 or not 1 <= prefix.shape[1] <= 4:
            raise ValueError("Expected observed prefix up to minute 90")
        x = encode(prefix[..., : self.weights.shape[1]])
        b = x[:, 0]
        future = []
        while x.shape[1] < 5:
            v = features(x, self.key)
            raw = decode(b + v @ self.weights)
            future.append(raw)
            if self.key == "direct":
                break
            # Project to the nonnegative domain before forming a subsequent slope.
            x = np.concatenate([x, encode(np.maximum(raw, 0))[:, None]], axis=1)
        values = np.stack(future, axis=1)
        return np.maximum(values, 0), values

    def record(self):
        return {"penalty": self.penalty, "weights": self.weights.round(11).tolist()}


def fit(panel, key, penalty):
    x, y = arrays(panel, key)
    x = x.reshape(-1, x.shape[-1])
    y = y.reshape(-1, y.shape[-1])
    if not len(x):
        raise ValueError("Empty training set")
    k = 1 if key == "direct" else 4
    ridge = np.eye(x.shape[1])
    ridge[:k, :k] = 0
    return Model(key, penalty, np.linalg.solve(x.T @ x + penalty * ridge, x.T @ y))


def held_forecasts(panel, key, penalty):
    """Single physical exclusion per fit. All issues in a fold use that one fit."""
    issues = (2,) if key == "direct" else range(4)
    forecasts = {i: [] for i in issues}
    for i in range(len(panel)):
        model = fit(np.delete(panel, i, axis=0), key, penalty)
        for start in issues:
            pred, _ = model.predict(panel[i : i + 1, : start + 1])
            forecasts[start].append(pred[0])
    return {t: np.stack(values) for t, values in forecasts.items()}


def choose(loss):
    minimum = min(loss.values())
    return max(p for p, v in loss.items() if v <= minimum + 1e-10)


def train(panel, key):
    records = {p: held_forecasts(panel, key, p) for p in PENALTIES}
    losses = {
        p: np.abs(tables[2][:, -1, 0] - panel[:, 4, 0]).mean()
        for p, tables in records.items()
    }
    penalty = choose(losses)
    result = fit(panel, key, penalty).record()
    result["development_mae"] = [round(float(losses[p]), 9) for p in PENALTIES]
    if key == "full":
        index = int(np.ceil(0.8 * (len(panel) + 1))) - 1
        bands = []
        for t, pred in records[penalty].items():
            errors = np.abs(pred - panel[:, t + 1 :])
            bands.append(np.sort(errors, axis=0)[index].round(9).tolist())
        result["half_width"] = bands
    return result
