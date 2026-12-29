"""Retrospective time bins in the single-pool model, with no participant data."""

from __future__ import annotations

import numpy as np
import pytest

from tools.evidence import meal_dwell as dwell
from tools.evidence.meal_dwell_reconstruction import coarsen, rebuild


def test_matching_same_bin_totals_do_not_identify_age_dependent_loss():
    # The oldest cohort can leave first or last. No transfer goes
    # backward in either record. Both diagonals vanish identically.
    first = np.zeros((4, 4))
    first[0, 2] = first[1, 3] = 1.0
    last = first[[1, 0, 2, 3]]
    check = []
    for z in (first, last):
        assert np.array_equal(z.diagonal(), np.zeros(4))
        check.append(rebuild(z.sum(axis=1), z.sum(axis=0), z.diagonal()))
    np.testing.assert_array_equal(check[0], check[1])
    np.testing.assert_allclose(check[0], (first + last) / 2)
    np.testing.assert_allclose(dwell.distribution(first), [0, 0, 2, 0])
    np.testing.assert_allclose(dwell.distribution(last), [0, 1, 0, 1])
    np.testing.assert_allclose(dwell.distribution(check[0]), [0, 0.5, 1, 0.5])


def test_same_bin_path_recovers_three_old_cohorts_and_partial_final_group():
    # The upper triangle has multiplicatively separable off-diagonal
    # entries and a separately timed same-bin term.
    a = np.array([4, 2, 3, 9, 0, 0.4, 0.018], dtype=float)
    b = np.array([1, 0.1, 2, 0, 3, 0.1, 7], dtype=float)
    z = np.triu(np.outer(a, b), 1)
    np.fill_diagonal(z, [0, 0.2, 0, 0.1, 0, 0.2, 0.001])
    for width in [1, 2, 3, 5, 6, 7, 9]:
        p = coarsen(z, width)
        assert p.sum() == pytest.approx(z.sum())
        approx = rebuild(p.sum(axis=1), p.sum(axis=0), p.diagonal())
        np.testing.assert_allclose(approx, p, atol=1e-12)
        np.testing.assert_allclose(dwell.distribution(approx), dwell.distribution(p), atol=1e-12)


def test_waiting_pool_resets_at_an_empty_prefix_and_includes_ties():
    m = rebuild([1, 1, 0, 2, 2], [0, 1, 1, 1, 3])
    np.testing.assert_array_equal(
        m, [[0, 0.5, 0.5, 0, 0], [0, 0.5, 0.5, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 1, 1], [0, 0, 0, 0, 2]]
    )
    assert dwell.lower_median(np.array([0.1, 0.4, 0.5])) == 1
    assert dwell.classify(0.5, 0.6) == "at_least_half"
    assert dwell.classify(0.4, 0.5) == "ambiguous"


@pytest.mark.parametrize(
    "args",
    [
        ([], []),
        ([1], [0, 1]),
        ([1], [0.5]),
        ([0, 1], [1, 0]),
        ([1, -1], [0, 0]),
        ([1], [np.nan]),
        ([1], [1], [-0.1]),
        ([1], [1], [0]),
        ([1], [1], [1.1]),
    ],
)
def test_invalid_residence_records_are_rejected(args):
    with pytest.raises(ValueError):
        rebuild(*args)
