# SPDX-License-Identifier: MIT
"""Choose a fixed display size for one bank, without observing the outcome."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy.optimize import LinearConstraint, milp

import paired_display
import small_display as sd

TARGET = 8


@dataclass(frozen=True)
class Choice:
    size: int
    lower: int
    method: str
    design: sd.Screen | None

    @property
    def certified(self):
        return self.size == self.lower


def rare_bound(counts, n):
    """Smallest m passing the separate integer lower bounds for eight draws.

    Disregard deterministic fields. For each remaining field use its smaller
    count a. The most restrictive requirement is m*(n+7*a) >= 8*n.
    """
    counts = np.asarray(counts)
    if not (
        1 <= n <= 10000
        and counts.ndim == 1
        and counts.size
        and np.issubdtype(counts.dtype, np.integer)
        and counts.min() >= 0
        and counts.max() <= n
    ):
        raise ValueError("Expected integer event counts")
    active = counts[(counts > 0) & (counts < n)].astype(np.int64)
    if not len(active):
        return 1
    a = int(np.minimum(active, n - active).min())
    divisor = n + 7 * a
    return (8 * n + divisor - 1) // divisor


def integer_slack(c, n, m):
    """A negative entry rules out a guarantee for this field even with random designs."""
    remainder = (m * c) % n
    return m * m * c * (n - c) - TARGET * remainder * (n - remainder)


def slack(counts, c, n, m):
    """Positive means that squared error is below the benchmark in expectation."""
    if not np.array_equal(counts.sum(axis=0), m * c):
        raise ArithmeticError("Biased frequency")
    return m * m * c * (n + (TARGET - 1) * c) - TARGET * n * np.square(counts).sum(
        axis=0
    )


def verify(screen, x, m):
    n = len(x)
    if (
        screen.indices.shape != (n, m)
        or not np.all(np.sort(screen.indices, axis=0) == np.arange(n)[:, None])
        or not np.array_equal(x[screen.indices].sum(axis=1), screen.counts)
    ):
        raise ArithmeticError("Uniformity or counts changed")


def match_types(a, b, budget):
    """Return integer match counts with fixed margins, or None if infeasible.

    The transportation constraints act on counts of identical half screens.
    A bounded product per coordinate limits their squared sums on joining.
    """
    left, li, ls = np.unique(a, axis=0, return_inverse=True, return_counts=True)
    right, ri, rs = np.unique(b, axis=0, return_inverse=True, return_counts=True)
    u, v, d = len(ls), len(rs), len(budget)
    costs = (left[:, None, :] * right[None, :, :]).reshape(u * v, d)
    if np.any(budget < 0):
        return None
    # Every term is nonnegative, so a single excessive arc can be excluded.
    keep = np.flatnonzero(np.all(costs <= budget, axis=1))
    if not len(keep):
        return None
    marginal = np.zeros((u + v, len(keep)))
    marginal[keep // v, np.arange(len(keep))] = 1
    marginal[u + keep % v, np.arange(len(keep))] = 1
    constraint = np.vstack((marginal, costs[keep].T))
    result = milp(
        costs[keep].sum(1),
        integrality=1,
        constraints=LinearConstraint(
            constraint, np.r_[ls, rs, np.full(d, -np.inf)], np.r_[ls, rs, budget]
        ),
        options={"mip_rel_gap": 0.0},
    )
    if result.status == 2:
        return None
    if not result.success:
        raise ArithmeticError("No definitive answer from the matching solver")
    matches = np.zeros(u * v, dtype=np.int64)
    matches[keep] = np.rint(result.x).astype(np.int64)
    matrix = matches.reshape(u, v)
    if (
        matches.min() < 0
        or not np.array_equal(matrix.sum(1), ls)
        or not np.array_equal(matrix.sum(0), rs)
        or np.any(matches @ costs > budget)
    ):
        raise ArithmeticError("Inexact integer match")
    # Repeat arcs by integer multiplicity and consume equal-type rows in order.
    arcs = np.repeat(np.arange(u * v), matches)
    if not np.array_equal(np.sort(li), arcs // v):
        raise ArithmeticError("Half screen assignment failed")
    order = np.empty(len(a), dtype=np.int64)
    order[np.argsort(li, kind="stable")[np.argsort(arcs % v, kind="stable")]] = (
        np.argsort(ri, kind="stable")
    )
    if not np.array_equal(ri[order[np.argsort(li, kind="stable")]], arcs % v):
        raise ArithmeticError("Counts do not lift to a permutation")
    return order


def rejoin(x, c, m, table):
    """Change only the final match. Failure does not prove a global lower bound."""
    left, right = table[m // 2], table[m - m // 2]
    n = len(x)
    cap = m * m * c * (n + (TARGET - 1) * c) // (TARGET * n)
    a, b = left.counts, right.counts
    budget = (cap - (a * a).sum(0) - (b * b).sum(0)) // 2
    order = match_types(a, b, budget)
    if order is None:
        return None
    screen = sd.Screen(
        np.column_stack([left.indices, right.indices[order]]), a + b[order]
    )
    verify(screen, x, m)
    if np.any(slack(screen.counts, c, n, m) < 0):
        raise ArithmeticError("Claimed per-field guarantee failed")
    return screen


def choose(bits, table=None):
    """Find the first certified or successfully constructed screen in each class.

    For 'mean', average the squared errors across the binary signs.
    For 'each', require the bound separately, including rare signs.
    A None design denotes independent sampling with replacement.
    """
    x = paired_display.prepare(bits)
    n = len(x)
    if not TARGET <= n <= 10000:
        raise ValueError("Require 8 to 10000 candidates for exact integer accounting")
    c = x.sum(axis=0)
    if table is None:
        table = sd.screens(x)
    lower = {}
    result = {}
    for m in range(1, TARGET + 1):
        screen = table[m]
        verify(screen, x, m)
        needed = integer_slack(c, n, m)
        actual = slack(screen.counts, c, n, m)
        if np.any(actual > needed):
            raise ArithmeticError("Variance below the integer bound")
        for name, ok in (
            ("mean", lambda z: z.sum() >= 0),
            ("each", lambda z: z.min() >= 0),
        ):
            if name in result or not ok(needed):
                continue
            if name == "each" and name not in lower and m != rare_bound(c, n):
                raise ArithmeticError("Disagreement with the closed-form lower bound")
            lower.setdefault(name, m)
            if ok(actual):
                result[name] = Choice(m, lower[name], "recursive", screen)
            elif name == "each" and m >= 2:
                matched = rejoin(x, c, m, table)
                if matched is not None:
                    result[name] = Choice(m, lower[name], "reassigned", matched)
        if len(result) == 2:
            return result
    for name in ("mean", "each"):
        if name not in result:
            result[name] = Choice(TARGET, lower[name], "independent", None)
    return result


def draw(choice, n, rng):
    """Draw a single display. A column never favors a particular candidate."""
    if choice.design is None:
        return rng.integers(n, size=TARGET)
    if len(choice.design.indices) != n:
        raise ValueError("Different bank size")
    return choice.design.indices[rng.integers(n)].copy()
