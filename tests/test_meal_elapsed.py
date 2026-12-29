"""Independently enumerate quarter- and three-quarter-minute placements."""

from itertools import combinations_with_replacement, product

import numpy as np
import pytest

from tools.evidence import meal_elapsed as clocks


def test_every_placement_for_small_tables_including_diagonal_masses():
    n = 4
    cells = list(combinations_with_replacement(range(n), 2))
    for atoms in combinations_with_replacement(cells, 3):
        table = np.zeros((n, n))
        phases = []
        for (i, j), w in zip(atoms, (1.0, 0.27, 0.05), strict=True):
            table[i, j] += w
            phases.append(
                [((j + t) - (i + s), w) for s, t in product((0.25, 0.75), repeat=2) if i + s <= j + t]
            )
        m = table.sum()
        grid = np.arange(n + 2)

        def observed(placement):
            return sum(w * (elapsed >= grid) for elapsed, w in placement) / m

        tails = np.array([observed(points) for points in product(*phases)])
        a, b = table.sum(axis=1), table.sum(axis=0)
        for d in grid:
            lower = np.triu(table, d + int(d > 0)).sum() / m
            upper = np.triu(table, d).sum() / m
            assert abs(tails[:, d].min() - lower) < 1e-12
            assert abs(tails[:, d].max() - upper) < 1e-12
            clocks.certify(a, b, table, d, False, lower)
            clocks.certify(a, b, table, d, True, upper)


def test_elapsed_clock_can_change_a_step_verdict_with_fixed_minute_pairs():
    p = np.zeros((18, 18))
    p[0, 15], p[1, 17], p[2, 2] = 0.25, 0.4, 0.35
    a, b = p.sum(axis=1), p.sum(axis=0)
    clocks.certify(a, b, p, 15, False, 0.4)
    clocks.certify(a, b, p, 15, True, 0.65)
    with pytest.raises(ArithmeticError):
        clocks.certify(a, b, p, 15, False, 0.65)
    with pytest.raises(ArithmeticError):
        clocks.certify(b, a, p.T, 15, False, 0.0)
