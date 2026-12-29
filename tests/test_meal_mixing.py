"""The mixing restriction and the support-only failure use constructed masses."""

from itertools import combinations_with_replacement, product

import numpy as np
import pytest

from tools.evidence import meal_mixing as mixing
from tools.evidence.meal_dwell import classify, distribution
from tools.evidence.meal_dwell_reconstruction import rebuild


def test_small_mixing_extremes_and_interior_against_direct_tail_sums():
    # Every distinct marginal pair from 1, 2 or 3 labeled atoms in four
    # bins. Check the corners and the midpoint of its diagonal box.
    bins = 4
    seen = set()
    visited = 0
    cells = list(combinations_with_replacement(range(bins), 2))
    for total in range(1, 4):
        for atoms in combinations_with_replacement(cells, total):
            a, b = [np.bincount(t, minlength=bins) for t in zip(*atoms, strict=True)]
            key = (*a, *b)
            if key in seen:
                continue
            seen.add(key)
            q, floor, radius = mixing.envelope(a, b)
            m = q.diagonal()
            assert radius >= 0
            j, i = np.tril_indices(bins)
            reference = q[i, j] / total
            for diagonal in product(
                *(sorted({l0, m0, (l0 + m0) * 0.5}) for l0, m0 in zip(floor, m, strict=True))
            ):
                p = rebuild(a, b, diagonal)
                metrics, t, u = mixing.audit(p)
                delta = reference - p[i, j] / total
                errors = []
                for d in range(1, bins + 1):
                    errors.append(abs(delta[j - i >= d].sum()))
                    assert errors[-1] == pytest.approx(abs(t[d] - u[d]))
                    assert delta @ np.maximum(0, j - i - d) >= -1e-12
                assert max(errors) == pytest.approx(metrics["diagonal_gap"])
                assert max(errors) <= radius + 1e-12
                visited += 1
    assert visited > len(seen) > 150


def test_tight_constants_and_unequal_atom_weights():
    # A single bin can vary. Moving 1/4 probability to zero delay
    # moves another 1/4 to delay two and preserves the mean.
    pairs = np.array([[0, 1, 0], [0, 0, 1], [0, 0, 0]], float)
    stats, t, u = mixing.audit(pairs)
    assert stats["diagonal_gap"] == stats["radius"] == 0.25
    assert stats["joint_tv"] == stats["delay_tv"] == 0.5
    np.testing.assert_array_equal(t, [1, 1, 0, 0])
    np.testing.assert_array_equal(u, [1, 0.75, 0.25, 0])
    pairs[0, 1] = 3.2
    pairs[1, 2] = 0.07
    stats, _, _ = mixing.audit(pairs)
    assert stats["max_tail_error"] == pytest.approx(0.07 * 3.2 / 3.27**2)


def test_a_history_dependent_cohort_can_change_the_half_decision_outside_the_interval():
    p = np.zeros((4, 4))
    p[0, 3] = p[1, 2] = 1
    q, _, radius = mixing.envelope(p.sum(axis=1), p.sum(axis=0))
    query = distribution(q)[3] / 2
    actual = distribution(p)[3] / 2
    assert radius == 0 and query == 0.25 and actual == 0.5
    assert classify(*mixing.interval(radius, query, 0, 0.5)) == "below_half"
    assert classify(actual, actual) == "at_least_half"
    with pytest.raises(ValueError, match="proportional"):
        mixing.audit(p)


def test_invalid_diagonal_or_empty_mass():
    matrix = np.zeros((3, 3))
    matrix[0, 2] = matrix[1, 1] = 1
    with pytest.raises(ValueError, match="Same-bin"):
        mixing.audit(matrix)
    with pytest.raises(ValueError):
        mixing.envelope([0], [0])
    with pytest.raises(ValueError):
        mixing.interval(-0.2, 0.5, 0, 1)
    with pytest.raises(ArithmeticError):
        mixing.interval(0.05, 0.2, 0.5, 0.6)
