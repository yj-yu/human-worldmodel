"""Nested fitting of the weight given to newly arrived lab measurements.

The forecasts, observation and updated state remain separate. This experiment
uses fixed study clocks. See HUMET_UPDATE_PROTOCOL.md for the split rules.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import humet_trajectory as engine
    from . import humet_trajectory_study as study
else:
    import humet_trajectory as engine
    import humet_trajectory_study as study

m = engine.m
LUNCHES = study.TARGETS
METHODS = ("trajectory", "hourly", "restart")


def restarts(a):
    """A future target h has h possible starts. Give each weight 1/h."""
    n = len(a)
    xx = np.zeros((n, engine.STEPS, m.DIM, m.DIM))
    xy = np.zeros((n, engine.STEPS, m.DIM, 3))
    yy = np.zeros((n, engine.STEPS))
    for name, ep in m.data.EPISODES.items():
        x, y = m.training(a, name)
        for start in range(ep.steps):
            z = x[:, start]
            for age in range(ep.steps - start):
                target = y[:, start + age]
                weight = 1 / (1 + start + age)
                xx[:, age] += weight * z[:, :, None] * z[:, None]
                xy[:, age] += weight * z[:, :, None] * target[:, None]
                yy[:, age] += weight * (target**2).sum(1)
    return engine.Episodes(m.statistics(a), xx, xy, yy)


def estimate(changes, residuals):
    """Leftmost optimum on the closed interval for a convex absolute loss."""
    x = np.asarray(changes, dtype=float).ravel()
    y = np.asarray(residuals, dtype=float).ravel()
    if x.shape != y.shape or not np.isfinite(x).all() or not np.isfinite(y).all():
        raise ValueError("Invalid adjustment targets")
    nonzero = x != 0
    if not nonzero.any():
        return 0.0
    d = y[nonzero] / x[nonzero]
    order = np.argsort(d, kind="stable")
    weight = np.abs(x[nonzero][order])
    j = np.searchsorted(weight.cumsum(), weight.sum() / 2, side="left")
    return float(np.clip(d[order[j]], 0.0, 1.0))


def truth(a):
    return np.stack([m.truth(a, k)[:, 1:] for k in LUNCHES], axis=1)


def gap(pair):
    return pair[:, 1] - pair[:, 0]


@dataclass(frozen=True)
class Update:
    first: np.ndarray
    reading: np.ndarray
    original: np.ndarray
    state: np.ndarray
    raw: np.ndarray

    @property
    def corrected(self):
        return np.maximum(self.raw, 0.0)


def reissue(a, w, gain):
    """One estimate per visit. No input in this function is later than +1."""
    k = np.asarray(gain, dtype=float)
    if k.ndim == 2 and k.shape[1] == 1:
        k = np.broadcast_to(k, (len(a), 3))
    elif k.ndim == 0:
        k = np.full((len(a), 3), k)
    if k.shape != (len(a), 3) or not np.isfinite(k).all() or k.min() < 0 or k.max() > 1:
        raise ValueError("Invalid correction fraction")
    if w.shape != (len(a), m.DIM, 3) or not np.isfinite(w).all():
        raise ValueError("Invalid transition matrices")
    tables = []
    for name in LUNCHES:
        ep = m.data.EPISODES[name]
        origin, memory = m.observe(a[:, : ep.points[0]], name)
        future = m.predict(w, origin, memory, ep)[0]
        first = future[:, 0]
        reading = a[:, ep.points[1] - 1]
        updated = first + k * (reading - first)
        raw = study.project(w, origin, memory, name, observed=updated)[:, 1:]
        tables.append((first, reading, future[:, 1:], updated, raw))
    return Update(*(np.stack(v, axis=1) for v in zip(*tables, strict=True)))


def calibrate(reference, updated, observed):
    delta = (updated - reference)[..., 0]
    error = (observed - reference)[..., 0]
    return {"paired": estimate(gap(delta), gap(error)), "level": estimate(delta, error)}


@dataclass(frozen=True)
class Bank:
    direct: engine.Episodes
    resets: engine.Episodes

    @classmethod
    def from_data(cls, a):
        return cls(engine.collect(a), restarts(a))

    def train(self, excluded):
        n = len(self.direct.xx)
        if (
            len(set(excluded)) != len(excluded)
            or not excluded
            or min(excluded) < 0
            or max(excluded) >= n
        ):
            raise ValueError("Invalid holdout")
        counts = np.ones(n)
        counts[list(excluded)] = 0
        original, uninterrupted = study.fitted(self.direct, counts)
        multi, restarted = study.fitted(self.resets, counts)
        return {**original, "restart": multi["trajectory"]}, {
            "trajectory": uninterrupted,
            "restart": restarted,
        }


@dataclass(frozen=True)
class Fold:
    weights: dict
    gains: dict
    logs: dict


def outer(a, held, fit):
    """Estimate two scalars without any measurement of the outer test person."""
    included = np.array([i for i in range(len(a)) if i != held])
    inner = [fit(tuple(sorted((held, int(j)))))[0] for j in included]
    w, logs = fit((held,))
    gains = {}
    for key in METHODS:
        predictions = reissue(a[included], np.stack([r[key] for r in inner]), 1.0)
        gains[key] = calibrate(
            predictions.original, predictions.corrected, truth(a[included])
        )
    return Fold(w, gains, logs)
