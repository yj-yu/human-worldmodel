"""Regularised conditional destination forecasts for ATUS activity changes."""

from __future__ import annotations

from pathlib import Path
from typing import NamedTuple

import numpy as np

if __package__:
    from . import time_use_data as data
    from . import time_use_model as base
else:
    import time_use_data as data
    import time_use_model as base

TRANSFER = (2018, 2019)
N = data.N
K = data.SLOTS * 2
A = data.BINS - 1  # uncensored age buckets
J = N - 1  # alternatives
SHAPE = (N, K, A, N, N)


def changed_counts(g: data.Grid, previous: np.ndarray) -> np.ndarray:
    """Weighted transitions indexed by class, clock, elapsed, previous and target."""
    if (
        g.current.shape != previous.shape
        or np.any((previous == N) != (g.age == A))
        or np.any(previous == g.current)
    ):
        raise ValueError("Previous activity and onset do not agree")
    keep = (g.current != g.future) & (previous != N)
    indices = np.ravel_multi_index(
        tuple(v[keep] for v in (g.current, g.clock, g.age, previous, g.future)), SHAPE
    )
    w = np.broadcast_to(g.weight[:, None], keep.shape)
    return np.bincount(indices, weights=w[keep], minlength=np.prod(SHAPE)).reshape(
        SHAPE
    )


def design(history: bool) -> np.ndarray:
    """One block of J destination rows per (age, previous) pair."""
    age, prior, dest = np.indices((A, J, J))
    b = np.eye(A * J)[age * J + dest]
    if not history:
        return b.reshape(A * J, J, -1)
    g = np.eye(J * J)[prior * J + dest]
    d = np.eye(A)[age] * (dest == prior)[..., None]
    return np.concatenate((b, g, d), axis=-1).reshape(A * J, J, -1)


def solve(x: np.ndarray, counts: np.ndarray, reference: np.ndarray) -> np.ndarray:
    """Damped Newton updates for one origin class.

    The scores vary by clock, but each design block is independent of
    clock. Sum residuals and multinomial covariance over clock cells
    before multiplying by the design. The ridge also fixes the common
    shift of the logits.
    """
    if counts.shape != (K, A, J, J) or reference.shape != (K, J):
        raise ValueError("Inconsistent destination grid")
    targets = counts.reshape(K, A * J, J)
    total = targets.sum(axis=-1, keepdims=True)
    z0 = np.log(reference[:, None, :])
    parameters = x.shape[-1]
    flat = x.reshape(-1, parameters)
    theta = np.zeros(parameters)
    penalty = base.RIDGE * np.eye(parameters)
    for _ in range(60):
        score = z0 + x @ theta
        p = base.distribution(np.exp(score - score.max(axis=-1, keepdims=True)))
        fitted = total * p
        residual = (fitted - targets).sum(axis=0)
        gradient = flat.T @ residual.ravel() + base.RIDGE * theta
        covariance = -np.einsum("kaj,kal->ajl", fitted, p)
        k = np.arange(J)
        covariance[:, k, k] += fitted.sum(axis=0)
        hessian = flat.T @ (covariance @ x).reshape(-1, parameters) + penalty
        step = np.linalg.solve(hessian, gradient)
        size = np.max(np.abs(step))
        if size < 1e-10:
            return theta
        theta -= min(1, 2 / size) * step
    raise ValueError("Conditional destination fit did not converge")


class Offsets(NamedTuple):
    age: np.ndarray
    prior: np.ndarray
    back: np.ndarray

    def compact(self) -> dict:
        return {
            name: np.rint(10000 * v).astype(np.int32).ravel().tolist()
            for name, v in self._asdict().items()
        }

    def shifts(self) -> np.ndarray:
        """Return additive logits for each (origin, age, previous, destination)."""
        # The extra row and column preserve the baseline if left censored.
        delta = np.zeros((N, A + 1, N + 1, N))
        delta[:, :A, :N, :] = (
            self.age[:, :, None, :]
            + self.prior[:, None, :, :]
            + self.back[:, :, None, None] * np.eye(N)
        )
        return delta


def estimate(model: base.Fit, table: np.ndarray, history: bool) -> Offsets:
    """Fit the observed alternatives, keeping labels in original class order."""
    b = np.zeros((N, A, N))
    g = np.zeros((N, N, N))
    d = np.zeros((N, A))
    x = design(history)
    for i in range(N):
        others = np.flatnonzero(np.arange(N) != i)
        reference = base.distribution(model.joint[i][:, others])
        counts = table[i][:, :, others, :][:, :, :, others]
        theta = solve(x, counts, reference)
        b[i][:, others] = theta[: A * J].reshape(A, J)
        if history:
            g[i][np.ix_(others, others)] = theta[A * J : -A].reshape(J, J)
            d[i] = theta[-A:]
    return Offsets(b, g, d)


class Models(NamedTuple):
    clock: base.Fit
    elapsed: Offsets
    history: Offsets


def learn(directory: Path) -> tuple[Models, list[dict]]:
    all_counts = np.zeros(base.SHAPE)
    changes = np.zeros(SHAPE)
    reports = []
    for year in data.TRAIN:
        diaries, report = data.read(directory, year)
        g, previous = data.with_history(diaries)
        all_counts += base.counts(g)
        changes += changed_counts(g, previous)
        reports.append(report)
    clock = base.fit(all_counts)
    return Models(
        clock, estimate(clock, changes, False), estimate(clock, changes, True)
    ), reports
