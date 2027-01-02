"""Optimal one-case displays under a per-bank constraint on category frequencies.

Each row is a uniform bank. Columns are candidates, assigned exactly one
integer category per partition (a binary finding, a joint state, etc.).
The objective is squared distance from the *bank mean*. No outcomes enter.
"""

from __future__ import annotations

import numpy as np


def _inputs(probabilities, categories):
    p = np.asarray(probabilities, dtype=float)
    g = np.asarray(categories)
    if (
        p.ndim != 2
        or not p.size
        or p.shape != g.shape
        or g.dtype.kind not in "biu"
        or not np.all((p >= 0) & (p <= 1))
    ):
        raise ValueError(
            "Use nonempty probability rows and equally shaped integer labels"
        )
    n, k = p.shape
    # Compact (bank, category) keys without assuming consecutive or small labels.
    _, codes = np.unique(g.ravel(), return_inverse=True)
    cell = codes.reshape(n, k) + np.arange(n)[:, None] * (int(codes.max()) + 1)
    _, ix = np.unique(cell.ravel(), return_inverse=True)
    error = np.abs(p - p.mean(axis=1, keepdims=True))
    best = np.full(int(ix.max()) + 1, np.inf)
    np.minimum.at(best, ix, error.ravel())
    cost = np.square(best[ix].reshape(n, k))
    return ix, error == best[ix].reshape(n, k), cost


def _tolerances(tolerances):
    eps = np.asarray(tolerances, dtype=float)
    if eps.ndim != 1 or not eps.size or not np.all((eps >= 0) & (eps <= 1)):
        raise ValueError("Use one or more total variation budgets in [0, 1]")
    return eps


def minimum(probabilities, categories, tolerances=(0.0, 1.0)):
    """Sharp lower bound on expected squared risk discrepancy for each row and budget.

    Distance is total variation between category laws, separately for each bank.
    The bound is attained by weights(). A budget of 0 preserves every category
    mass. A budget of 1 allows the unconstrained nearest example.
    """
    eps = _tolerances(tolerances)
    _, _, cost = _inputs(probabilities, categories)
    n, k = cost.shape
    # One copy of a category's minimum cost for each unit of original mass.
    # Keep the cheapest 1-epsilon of that mass. Give the rest to any minimizer.
    values = np.sort(cost, axis=1)
    length = (1.0 - eps) * k
    full = np.floor(length).astype(int)
    cut = np.minimum(full, k - 1)
    partial = length - full
    prefix = np.column_stack((np.zeros(n), np.cumsum(values, axis=1)))
    return (prefix[:, full] + partial * values[:, cut]) / k + eps * values[:, [0]]


def weights(probabilities, categories, tolerance=0.0):
    """Selection probabilities attaining the bound, with uniform within-category ties.

    At a tie between category costs a stable sort breaks the cutoff tie.
    Any mass added back is spread uniformly over global minimizers.
    """
    eps = _tolerances([tolerance])
    if len(eps) != 1:
        raise ValueError("Use a scalar tolerance")
    e = float(eps[0])
    cell, winner, cost = _inputs(probabilities, categories)
    n, k = cost.shape
    index = np.argsort(cost, kind="stable", axis=1)
    keep = np.clip((1.0 - e) * k - np.arange(k), 0, 1) / k
    kept = np.zeros((n, k))
    np.put_along_axis(kept, index, np.broadcast_to(keep, (n, k)), axis=1)
    mass = np.bincount(cell, weights=kept.ravel())
    ties = np.bincount(cell, weights=winner.ravel())
    result = winner * (mass / ties)[cell].reshape(n, k)
    best = winner & (cost == cost.min(axis=1, keepdims=True))
    result += e * best / best.sum(axis=1, keepdims=True)
    return result
