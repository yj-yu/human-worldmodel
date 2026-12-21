"""Participant matching for paired outcomes with a fixed fitted model.

A loss matrix has observed people along rows and assigned forecasts in columns.
The jackknife drops both row and column, never an isolated visit or measurement.
"""

from __future__ import annotations

import numpy as np

SEED = 122122
DRAWS = 99_999


def costs(observed, predicted):
    if predicted.ndim != 1 or observed.shape != predicted.shape:
        raise ValueError("Expected two equally sized vectors")
    return np.abs(observed[:, None] - predicted[None, :])


def measure(matrix):
    """Off-diagonal MAE minus the paired MAE, plus every leave-one-out value."""
    n = len(matrix)
    if n < 3 or matrix.shape != (n, n) or not np.isfinite(matrix).all():
        raise ValueError("Need a finite square matrix of at least three records")
    paired = np.diag(matrix)
    total = matrix.sum()
    matched = paired.mean()
    others = (total - paired.sum()) / (n * (n - 1))
    kept = total - matrix.sum(0) - matrix.sum(1) + paired
    diag = paired.sum() - paired
    deleted = (kept - diag) / ((n - 1) * (n - 2)) - diag / (n - 1)
    return matched, others, others - matched, deleted


def summary(matrix, *, interval=False):
    match, other, advantage, deleted = measure(matrix)
    info = {"own": match, "other": other, "advantage": advantage}
    if interval:
        from scipy.stats import t

        n = len(matrix)
        se = np.sqrt((n - 1) * np.mean((deleted - deleted.mean()) ** 2))
        limit = t.ppf(0.975, n - 1) * se
        info.update(
            se=se,
            interval=[advantage - limit, advantage + limit],
            omit=[min(deleted), max(deleted)],
        )
    return info


def moments(c):
    """Uniform permutations, including fixed points.

    Subtract row and column means. For the centered sum each diagonal term
    contributes 1/n of its row sum of squares. The distinct-row terms together
    add 1/(n(n-1)) of the total sum of squares. Divide by n² for a mean.
    """
    n = len(c)
    r = c - c.mean(0, keepdims=True) - c.mean(1, keepdims=True) + c.mean()
    return c.mean(), np.sqrt(np.square(r).sum() / (n - 1)) / n


def reassign(matrix):
    n = len(matrix)
    mean, sd = moments(matrix)
    generator = np.random.default_rng(SEED)
    index = np.arange(n)
    tests = np.empty(DRAWS)
    for start in range(0, DRAWS, 1000):
        report = tests[start : start + 1000]
        order = generator.permuted(np.broadcast_to(index, (len(report), n)), axis=1)
        report[:] = matrix[index, order].mean(1)
    actual = np.diag(matrix).mean()
    hits = (tests <= actual + 1e-10).sum()
    return {
        "seed": SEED,
        "reassignments": DRAWS,
        "at_most": hits,
        "tail": (1 + hits) / (DRAWS + 1),
        "exact_mean": mean,
        "exact_sd": sd,
        "simulated_mean": tests.mean(),
        "simulated_sd": tests.std(),
    }


def correction_cost(initial, change, truth):
    """Keep own initial two-visit forecasts and exchange whole correction pairs."""
    if (
        initial.shape != (len(truth), 2)
        or change.shape != initial.shape
        or truth.shape != (len(truth),)
    ):
        raise ValueError("Expected two raw columns and one observed difference")
    swapped = np.maximum(0, initial[:, None, :] + change[None, :, :])
    return np.abs(truth[:, None] - (swapped[..., 1] - swapped[..., 0]))
