"""Weighted categorical forecasts with an elapsed-time model for changes of state."""

from __future__ import annotations

from typing import NamedTuple

import numpy as np

if __package__:
    from .time_use_data import BINS, SLOTS, Grid, N
else:
    from time_use_data import BINS, SLOTS, Grid, N

SHRINK = 24
RIDGE = 25
SHAPE = (N, SLOTS * 2, BINS, N)


def counts(g: Grid) -> np.ndarray:
    """Joint weighted frequencies. Keep just sufficient statistics across training years."""
    j = np.ravel_multi_index((g.current, g.clock, g.age, g.future), SHAPE)
    return np.bincount(
        j.ravel(), weights=np.repeat(g.weight, j.shape[1]), minlength=np.prod(SHAPE)
    ).reshape(SHAPE)


def sigmoid(x: np.ndarray) -> np.ndarray:
    return 1 / (1 + np.exp(-x))


def duration(
    total: np.ndarray, change: np.ndarray, prior: float
) -> tuple[np.ndarray, np.ndarray]:
    """Logistic time-cell intercepts plus six duration effects, one current class at a time.

    The prior adds 24 trials at each clock cell with *no* duration offset.
    Solve the block Newton system by eliminating the diagonal intercept block.
    """
    events = change.sum(axis=1) + SHRINK * prior
    intercept = np.log(events / (total.sum(axis=1) + SHRINK - events))
    effects = np.zeros(total.shape[1])
    for _ in range(50):
        p = sigmoid(intercept[:, None] + effects)
        p0 = sigmoid(intercept)
        residual = total * p - change
        a = residual.sum(axis=1) + SHRINK * (p0 - prior)
        b = residual.sum(axis=0) + RIDGE * effects
        w = total * p * (1 - p)
        diagonal = w.sum(axis=1) + SHRINK * p0 * (1 - p0)
        cross = w.T / diagonal
        small = np.diag(w.sum(axis=0) + RIDGE) - cross @ w
        de = np.linalg.solve(small, b - cross @ a)
        di = (a - w @ de) / diagonal
        step = max(abs(di).max(), abs(de).max())
        if step < 1e-10:
            return intercept, effects
        scale = min(1, 2 / step)
        intercept -= di * scale
        effects -= de * scale
    raise ValueError("Duration fit did not converge")


def distribution(x: np.ndarray) -> np.ndarray:
    return x / x.sum(axis=-1, keepdims=True)


class Fit(NamedTuple):
    clock: np.ndarray
    current: np.ndarray
    joint: np.ndarray
    intercept: np.ndarray
    effects: np.ndarray

    def probabilities(self) -> np.ndarray:
        """P(destination | origin class, clock cell, elapsed bucket)."""
        switch = self.joint.copy()
        row = np.arange(N)
        switch[row, :, row] = 0
        q = sigmoid(self.intercept[:, :, None] + self.effects[:, None, :])
        destinations = distribution(switch)[:, :, None, :] * q[:, :, :, None]
        destinations[row, :, :, row] = 1 - q
        return destinations

    def compact(self) -> dict:
        # Store negative log probabilities to preserve small nonzero cells.
        def encode(x):
            return np.rint(x * 10000).astype(np.int32).ravel().tolist()

        return {
            "clock": encode(-np.log(self.clock)),
            "joint": encode(-np.log(self.joint)),
            "change": encode(self.intercept),
            "age": encode(self.effects),
        }


def fit(t: np.ndarray) -> Fit:
    clock = distribution(t.sum(axis=(0, 2)) + 1)
    current = distribution(t.sum(axis=(1, 2)) + 1)
    joint = distribution(t.sum(axis=2) + SHRINK * current[:, None, :])
    terms = []
    for i, class_table in enumerate(t):
        total = class_table.sum(axis=-1)
        terms.append(duration(total, total - class_table[:, :, i], 1 - current[i, i]))
    intercept, effects = map(np.stack, zip(*terms, strict=True))
    return Fit(clock, current, joint, intercept, effects)
