"""A shared one-hour plasma state transition for the HuMet protocol.

The fit needs only sums of outer products from training participants.
Forecasting accepts an onset and its past, never a future measurement.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import humet_data as data
else:
    import humet_data as data

CENTER = np.array([90.0, 10.0, 10.0])
SCALE = np.array([20.0, 40.0, 6.0])
DECAY = np.tile([0.2, 0.7], len(data.EVENTS))
HALF = np.sqrt(0.5)
DIM = 1 + len(CENTER) + len(DECAY) + len(CENTER)


def scale(values):
    return (values - CENTER) / SCALE


def trace(ep):
    signal = np.zeros_like(DECAY)
    for lag, event in ep.onsets:
        j = 2 * data.EVENTS.index(event)
        signal[j : j + 2] += DECAY[j : j + 2] ** lag
    return signal


def observe(a, name):
    """Extract a forecast input. The time axis may end at issue."""
    ep = data.EPISODES[name]
    level = a[:, ep.points[0] - 1]
    m = np.zeros_like(level)
    if ep.past:
        m = (a[:, np.array(ep.past) - 1].mean(1) - level) / SCALE
    return level, m


def truth(a, name):
    return a[:, np.array(data.EPISODES[name].points[1:]) - 1]


def predictors(x, traces, memory):
    shape = x.shape[:-1]
    return np.concatenate(
        [
            np.ones((*shape, 1)),
            x,
            np.broadcast_to(traces, (*shape, len(DECAY))),
            memory,
        ],
        axis=-1,
    )


def training(a, name):
    """Teacher forcing is restricted to training pairs."""
    ep = data.EPISODES[name]
    _, m = observe(a, name)
    h = np.arange(ep.steps).reshape(-1, 1)
    sequence = scale(a[:, np.array(ep.points) - 1])
    x = predictors(sequence[:, :-1], trace(ep) * DECAY**h, m[:, None, :] * HALF**h)
    return x, sequence[:, 1:]


@dataclass(frozen=True)
class Sums:
    xx: np.ndarray
    xy: np.ndarray

    def weighted(self, weight):
        """The last axis of weight indexes people. No test people may contribute."""
        if weight.shape[-1] != len(self.xx) or np.any(weight < 0):
            raise ValueError("Invalid participant multiplicities")
        if np.any(weight.sum(-1) == 0):
            raise ValueError("No training participants")
        return Sums(
            *(np.tensordot(weight, s, axes=([-1], [0])) for s in (self.xx, self.xy))
        )


def statistics(a, exclude=()):
    pairs = [training(a, name) for name in data.EPISODES if name not in exclude]
    x, y = (np.concatenate(v, axis=1) for v in zip(*pairs, strict=True))
    return Sums(x.swapaxes(-1, -2) @ x, x.swapaxes(-1, -2) @ y)


def fit(sums, memory=True):
    """One slope matrix per split. Last three rows stay zero in the refit."""
    k = DIM if memory else DIM - 3
    eye = np.eye(k)
    eye[0, 0] = 0
    w = np.linalg.solve(sums.xx[..., :k, :k] + eye, sums.xy[..., :k, :])
    if memory:
        return w
    return np.concatenate([w, np.zeros_like(w[..., :3, :])], axis=-2)


def held_out(counts):
    """Remove every copy of the tested participant in each resample."""
    return counts[..., None, :] * (1 - np.eye(counts.shape[-1]))


def predict(w, level, memory, ep):
    """Roll out with predicted, nonnegative feedback. Also return raw forecasts."""
    y = np.broadcast_to(level, np.broadcast_shapes(level.shape, w.shape[:-2] + (3,)))
    forecasts = []
    for h in range(ep.steps):
        x = predictors(
            scale(y), trace(ep) * DECAY**h, np.broadcast_to(memory * HALF**h, y.shape)
        )
        raw = (x[..., None, :] @ w)[..., 0, :] * SCALE + CENTER
        forecasts.append(raw)
        y = np.maximum(raw, 0.0)
    raw = np.stack(forecasts, axis=-2)
    return np.maximum(raw, 0.0), raw


def validate(a, exclude=(), names=None):
    n = len(a)
    counts = held_out(np.ones(n))
    sums = statistics(a, exclude).weighted(counts)
    w, refit = fit(sums), fit(sums, False)
    masked = w.copy()
    masked[:, -3:] = 0
    predictions = {}
    pooled = (truth(a, "A") + truth(a, "B")) / 2 if not exclude else None
    for name in names or data.EPISODES:
        ep = data.EPISODES[name]
        start, m = observe(a, name)
        paths = {}
        for key, matrix in (("memory", w), ("refit", refit), ("masked", masked)):
            _, paths[key] = predict(matrix, start, m, ep)
        paths["hold"] = np.repeat(start[:, None, :], ep.steps, axis=1)
        if name in exclude:
            other = "A" if name == "B" else "B"
            if other in exclude:
                raise ValueError("Missing transfer reference")
            paths["other_lunch"] = mean_held(counts, truth(a, other))
        else:
            paths["mean"] = mean_held(counts, truth(a, name))
            if name in ("A", "B") and pooled is not None:
                paths["pooled"] = mean_held(counts, pooled)
        predictions[name] = paths
    return predictions, {"memory": w, "refit": refit}


def mean_held(counts, y):
    return np.tensordot(counts / counts.sum(1, keepdims=True), y, axes=1)
