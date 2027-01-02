# SPDX-License-Identifier: MIT
"""Exact witnesses for three-position displays or a separating lower bound.

A witness uses rational probabilities on unordered triples with repetition.
A random permutation of each triple restores equal position marginals.
"""

from __future__ import annotations

from dataclasses import dataclass
from fractions import Fraction
from itertools import combinations_with_replacement
from math import lcm

import numpy as np
from scipy.optimize import linprog
from scipy.sparse import coo_matrix

import paired_display


@dataclass(frozen=True)
class TripleLaw:
    profiles: np.ndarray
    indices: np.ndarray
    probabilities: tuple[Fraction, ...]

    def draw(self, bits, rng):
        """Draw candidate indices exactly using a local random.Random source."""
        x = paired_display.prepare(bits)
        profiles, labels, counts = np.unique(
            x, axis=0, return_inverse=True, return_counts=True
        )
        if not np.array_equal(profiles, self.profiles):
            raise ValueError("Different support")
        self.verify(counts)
        scale = lcm(*(w.denominator for w in self.probabilities))
        t = rng.randrange(scale)
        for row, w in zip(self.indices, self.probabilities, strict=True):
            t -= int(w * scale)
            if t < 0:
                positions = list(row)
                rng.shuffle(positions)
                return np.array(
                    [rng.choice(np.flatnonzero(labels == j)) for j in positions]
                )
        raise ArithmeticError("Missing probability mass")

    def cost(self):
        """Sum of expected squared counts across signs, before centering."""
        rows = self.profiles[self.indices].sum(axis=1)
        return sum(
            int(x @ x) * p for x, p in zip(rows, self.probabilities, strict=True)
        )

    def verify(self, counts):
        usage = [Fraction(0)] * len(counts)
        if sum(self.probabilities) != 1 or min(self.probabilities) < 0:
            raise ArithmeticError("Invalid mixture")
        for row, mass in zip(self.indices, self.probabilities, strict=True):
            for value in row:
                usage[value] += mass
        if usage != [Fraction(3 * int(x), int(sum(counts))) for x in counts]:
            raise ArithmeticError("Changed profile frequencies")


def recover(vertices, rhs):
    """Solve a full-column-rank linear system over the rationals."""
    n, m = vertices.shape
    if not 0 < m <= n:
        raise ArithmeticError("Expected a basic solution")
    rows = [[Fraction(int(z)) for z in row] for row in np.column_stack([vertices, rhs])]
    for i in range(m):
        pivot = next((j for j in range(i, n) if rows[j][i]), None)
        if pivot is None:
            raise ArithmeticError("Dependent active columns")
        rows[i], rows[pivot] = rows[pivot], rows[i]
        val = rows[i][i]
        rows[i] = [z / val for z in rows[i]]
        for j in range(n):
            if j != i and rows[j][i]:
                v = rows[j][i]
                rows[j] = [z - v * y for z, y in zip(rows[j], rows[i], strict=True)]
    if any(any(row) for row in rows[m:]):
        raise ArithmeticError("Inconsistent support")
    return tuple(row[-1] for row in rows[:m])


def solve(bits):
    """Minimize total squared count. Certify primal and dual independently."""
    x = paired_display.prepare(bits)
    profiles, counts = np.unique(x, axis=0, return_counts=True)
    h = len(counts)
    if h > 64:
        raise ValueError("Up to 64 distinct profiles")
    triples = np.array(list(combinations_with_replacement(range(h), 3)))
    fields = profiles[triples].sum(axis=1)
    cost = np.square(fields).sum(1)
    usage = coo_matrix(
        (
            np.ones(triples.size, dtype=int),
            (triples.ravel(), np.repeat(np.arange(len(triples)), 3)),
        ),
        shape=(h, len(triples)),
    ).tocsc()
    # Probabilities multiplied by n. Sum of all equality rows implies total mass n.
    rhs = 3 * counts
    result = linprog(cost, A_eq=usage, b_eq=rhs, bounds=(0, None), method="highs-ds")
    if not result.success:
        raise ArithmeticError("No optimum for triple mixture")
    selected = result.x > 1e-10
    values = recover(usage[:, selected].toarray(), rhs)
    law = TripleLaw(profiles, triples[selected], tuple(w / len(x) for w in values))
    law.verify(counts)

    # Round the dual downward and repair any positive residual. Recheck
    # every possible triple including repetitions with exact arithmetic.
    denominator = 10**10
    dual = [int(np.floor(v * denominator)) for v in result.eqlin.marginals]
    inequalities = [
        (int(i), int(j), int(k), int(c) * denominator)
        for (i, j, k), c in zip(triples, cost, strict=True)
    ]
    maximum = max(dual[i] + dual[j] + dual[k] - c for i, j, k, c in inequalities)
    dual = [u - max(0, (maximum + 2) // 3) for u in dual]
    if any(dual[i] + dual[j] + dual[k] > c for i, j, k, c in inequalities):
        raise ArithmeticError("Infeasible supporting inequality")
    lower = Fraction(
        sum(int(x) * y for x, y in zip(rhs, dual, strict=True)), len(x) * denominator
    )
    if not 0 <= law.cost() - lower < Fraction(1, 10**6):
        raise ArithmeticError("Primal and dual bounds disagree")
    return law, lower


def reference(bits):
    """Convert the iid-eight cap into a bound on total expected squared count."""
    x = paired_display.prepare(bits)
    n = len(x)
    return sum(Fraction(9 * int(k) * (n + 7 * int(k)), 8 * n * n) for k in x.sum(0))


def adjudicate(bits):
    bound = reference(bits)
    law, lower = solve(bits)
    if law.cost() <= bound:
        return "attained"
    if lower > bound:
        return "impossible"
    return "unresolved"
