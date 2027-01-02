# SPDX-License-Identifier: MIT
"""Sharp distance between the bank law and the law of a uniformly chosen
position in a pair. Each admissible pair reproduces the scalar forecast.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import maximum_bipartite_matching

import shared_pairs as sp


@dataclass(frozen=True)
class Result:
    plan: sp.Plan | None
    tv: float | None
    unmatched: float
    isolated: float
    residual: float


def _check_cover(graph, match):
    """Reachability yields a vertex cover as large as the matching."""
    rows = np.flatnonzero(match >= 0)
    if len(np.unique(match[rows])) != len(rows) or not graph[rows, match[rows]].all():
        raise ArithmeticError("Invalid matching")
    # Start at every unmatched left copy, cross to any right neighbor,
    # then follow its matched edge back to the left.
    left = match < 0
    frontier = left.copy()
    right = np.zeros(len(match), bool)
    while frontier.any():
        right |= graph[frontier].any(axis=0)
        frontier = ~left & right[match]
        left |= frontier
    # Left outside the search and right inside it cover every edge.
    if graph[left][:, ~right].any() or (~left).sum() + right.sum() != len(rows):
        raise ArithmeticError("Missing optimality certificate")


def _project(bank, edges, labels, floor):
    a, b = edges
    n = bank.n
    if not len(a):
        return Result(None, None, 1.0, 1.0, 0.0)
    # An edge of the profile graph stores an actual pair of bank indices.
    # Lift to one vertex per candidate to represent the target multiplicities.
    size = labels.max() + 1
    lookup = np.full((size, size), -1, dtype=int)
    i, j = labels[a], labels[b]
    lookup[i, j] = lookup[j, i] = np.arange(len(a))
    graph = lookup[labels[:, None], labels] >= 0
    match = maximum_bipartite_matching(csr_matrix(graph), perm_type="column")
    _check_cover(graph, match)
    active = graph.any(axis=1)
    isolated = int((~active).sum())
    left = np.flatnonzero(match >= 0)
    missing = n - len(left)
    pairs = np.empty(n, dtype=int)
    pairs[: len(left)] = lookup[labels[left], labels[match[left]]]
    if missing:
        # Each unmatched copy supplies at most one missing slot.
        # Use the free slots of nonisolated profiles first. An arbitrary
        # eligible pair can fill any remaining budget.
        free = active.copy()
        free[match[left]] = False
        requested = np.r_[np.flatnonzero(active & (match < 0)), np.flatnonzero(free)][
            :missing
        ]
        pairs[len(left) :] = 0
        neighbor = graph[requested].argmax(axis=1)
        pairs[len(left) : len(left) + len(requested)] = lookup[
            labels[requested], labels[neighbor]
        ]
    if (pairs < 0).any():
        raise ArithmeticError("Unavailable pair")
    u, count = np.unique(pairs, return_counts=True)
    lo, hi = a[u], b[u]
    da, db = bank.mean - bank.p[lo], bank.p[hi] - bank.mean
    weight = np.divide(db, da + db, out=np.full(len(db), 0.5), where=(da + db) > 0)
    plan = sp.Plan(lo, hi, weight, count / n, n)
    tv = max(isolated / n, missing / (2 * n))
    positions = np.bincount(labels, weights=plan.positions(), minlength=size)
    original = np.bincount(labels, minlength=size) / n
    actual = abs(positions - original).sum() / 2
    risk = weight * bank.p[lo] + (1 - weight) * bank.p[hi]
    residual = max(
        abs(tv - actual),
        abs(positions.sum() - 1),
        abs(risk - bank.mean).max(),
        floor - weight.min(),
        floor - (1 - weight).min(),
    )
    if residual > 1e-10:
        raise ArithmeticError("Construction failed")
    return Result(plan, tv, missing / n, isolated / n, residual)


def nearest(risks, labels=None, *, floor=0.0):
    """Minimize TV to the original group frequencies over all exact pairs.

    With no labels, track every index separately. Repeated labels allow
    any two cases with that label to stand for the same displayed profile.
    A positive floor limits the smaller of the two numerical weights.
    An empty set of legal pairs has no defined optimum.
    """
    bank = sp.Bank(risks)
    if not 0 <= floor <= 0.5:
        raise ValueError("Expected a floor between zero and one half")
    if labels is None:
        labels = np.arange(bank.n)
    labels = np.asarray(labels)
    if labels.shape != (bank.n,):
        raise ValueError("Provide one group label per risk")
    if labels.dtype.kind in "fc" and not np.isfinite(labels).all():
        raise ValueError("Missing label")
    _, compact = np.unique(labels, return_inverse=True)
    return _project(bank, bank.eligible(floor), compact, floor)
