"""Transition features and frozen parameter inference, NumPy only.

All forecasts are made before updating state. A real or a sampled label
moves the model forward by the same half-minute step. See NIGHT_PROTOCOL.md.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np

OUT = Path(__file__).with_name("night_fit.json")
METHODS = ("clock", "chain", "duration", "memory", "recurrent")
HOT = np.eye(5)
LAST = np.vstack([HOT, np.zeros(5)])  # -1 = no previous distinct stage
DECAY = np.exp(-0.5 / np.array([2.0, 15.0, 60.0]))
DURATION = 14
MEMORY = DURATION + 15
CELLS = 12
T = 960


def clocks():
    x = np.arange(T, dtype=float)
    return np.stack(
        (np.ones_like(x), x / T, (x / T) ** 2, np.exp(-x / 60), np.exp(-x / 180)),
        axis=1,
    )


CLOCK = clocks()


class State:
    def __init__(self, size):
        self.stage = np.zeros(size, dtype=np.intp)
        self.last = np.full(size, -1, dtype=np.intp)
        self.run = np.ones(size, dtype=np.int32)
        self.trace = np.zeros((size, 3, 5))
        self.trace[:, :, 0] = 1
        self.hidden = np.zeros((size, CELLS))

    def features(self, t, remember=True):
        n = len(self.stage)
        x = np.empty((n, MEMORY if remember else DURATION))
        x[:, :5] = CLOCK[t]
        x[:, 5] = np.log1p(self.run.astype(float)) / 4
        x[:, 6] = self.run == 1
        x[:, 7] = self.run <= 4
        x[:, 8] = self.run <= 20
        x[:, 9:14] = LAST[self.last]
        if remember:
            x[:, 14:] = self.trace.reshape(n, 15)
        return x

    def ingest(self, label, reset=None, remember=True):
        changed = label != self.stage
        self.last[changed] = self.stage[changed]
        self.run += 1
        self.run[changed] = 1
        self.stage[:] = label
        if remember:
            self.trace *= DECAY[None, :, None]
            self.trace += HOT[label, None, :] * (1 - DECAY)[None, :, None]
        if reset is not None:
            self.last[reset] = -1
            self.run[reset] = 1
            self.trace[reset] = HOT[label[reset], None, :]
            self.hidden[reset] = 0


@dataclass(frozen=True)
class Observed:
    current: np.ndarray
    features: np.ndarray
    label: np.ndarray
    valid: np.ndarray

    def pairs(self):
        # time-major shape [epoch, night], pooled only during training
        time, night = np.nonzero(self.valid)
        idx = time, night
        return time, self.current[idx], self.features[idx], self.label[idx]


def design(nights, width=T):
    y = np.stack([n.stages[:width] for n in nights], axis=1).astype(np.intp)
    if (
        y.shape != (width, len(nights))
        or not 0 < width <= T
        or np.any((y < -1) | (y > 4))
    ):
        raise ValueError("Wrong label grid")
    known = y >= 0
    valid = known.copy()
    valid[1:] &= known[:-1]
    state = State(len(nights))
    x = np.empty((*valid.shape, MEMORY))
    current = np.empty_like(y)
    for t, row in enumerate(y):
        x[t] = state.features(t)
        current[t] = state.stage
        state.ingest(np.maximum(row, 0), ~valid[t])
    return Observed(current, x, y, valid)


def softmax(z):
    p = np.exp(z - z.max(axis=1, keepdims=True))
    return p / p.sum(axis=1, keepdims=True)


def neural(x, c, h, weights):
    """The PyTorch GRU convention gates the candidate *after* multiplication."""
    data = np.column_stack((HOT[c], x[:, :DURATION]))
    a = data @ weights["weight_ih_l0"].T + weights["bias_ih_l0"]
    b = h @ weights["weight_hh_l0"].T + weights["bias_hh_l0"]
    reset, update = np.split(
        1 / (1 + np.exp(-(a[:, : 2 * CELLS] + b[:, : 2 * CELLS]))), 2, axis=1
    )
    next_h = np.tanh(a[:, 2 * CELLS :] + reset * b[:, 2 * CELLS :])
    result = update * h + (1 - update) * next_h
    return result @ weights["weight"].T + weights["bias"], result


class Predictor:
    def __init__(self, data):
        self.clock = np.asarray(data["clock"], float)
        self.chain = np.asarray(data["chain"], float)
        self.offset = np.log(self.chain)
        self.linear = {m: np.asarray(data[m], float) for m in ("duration", "memory")}
        self.recurrent = {k: np.asarray(v, float) for k, v in data["recurrent"].items()}

    def conditional(self, method, t, state):
        """Consumes the current state once. Pass its next label to state.ingest."""
        c = state.stage
        if method == "clock":
            return np.broadcast_to(self.clock[t // 30], (c.size, 5))
        if method == "chain":
            return self.chain[c]
        x = state.features(t, remember=method == "memory")
        if method == "recurrent":
            z, state.hidden = neural(x, c, state.hidden, self.recurrent)
        else:
            w = self.linear[method]
            z = np.empty((len(c), 5))
            for k in range(5):
                sel = np.flatnonzero(c == k)
                z[sel] = x[sel] @ w[k]
        return softmax(self.offset[c] + z)

    def draws(self, method, u):
        """Sample paths sharing the caller's chosen uniforms across models."""
        if (
            u.ndim != 2
            or not 0 < len(u) <= T
            or not 0 < u.shape[1]
            or not np.all((u >= 0) & (u < 1))
        ):
            raise ValueError("Invalid draw grid")
        state = State(u.shape[1])
        path = np.empty(u.shape, dtype=np.int8)
        for t, row in enumerate(u):
            p = self.conditional(method, t, state)
            path[t] = (row[:, None] >= np.cumsum(p[:, :4], axis=1)).sum(axis=1)
            state.ingest(path[t], remember=method == "memory")
        return path

    def observe(self, method, obs):
        # The same forecast path is used with known labels, including resets.
        state = State(obs.label.shape[1])
        out = np.empty((*obs.label.shape, 5))
        for t, row in enumerate(obs.label):
            out[t] = self.conditional(method, t, state)
            state.ingest(np.maximum(row, 0), ~obs.valid[t], remember=method == "memory")
        return out
