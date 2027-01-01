"""Compare closed forms to all assignments of small synthetic records."""

import itertools

import numpy as np
import pytest

from human_worldmodel.trials import linkage as ll
from tools.evidence import cohort_chicago_linkage as tests


def _all(o, s, x, y, blocks):
    groups = [np.flatnonzero(blocks == b) for b in np.unique(blocks)]
    rows = []
    for group in itertools.product(*(itertools.permutations(i) for i in groups)):
        take = np.arange(len(y))
        for idx, arr in zip(groups, group, strict=True):
            take[idx] = arr
        rows.append(
            [
                np.nanmean(abs(o + s * x[take] - y)),
                np.mean(take != np.arange(len(y))),
                np.mean(x[take] != x),
            ]
        )
    return np.array(rows)


def test_column_and_row_offsets_cancel_in_assignment_variance():
    rng = np.random.default_rng(863)
    for n in range(1, 7):
        c = rng.normal(size=(n, n))
        sums = [c[np.arange(n), m].sum() for m in itertools.permutations(range(n))]
        reference = np.var(sums)
        assert ll.variance(c) == pytest.approx(reference)
        assert ll.variance(c + rng.random(n) + rng.random((n, 1))) == pytest.approx(
            reference
        )
    for m in [np.array([[np.nan]]), np.ones((2, 3)), ["NaN"], np.arange(4)]:
        with pytest.raises(ValueError):
            ll.variance(m)


def test_exact_moments_for_ties_singletons_and_negative_slopes():
    rng = np.random.default_rng(931)
    for z in (np.arange(6), np.zeros(6, int), np.array([1, 0, 0, 3, 3, 3])):
        o, s, y = rng.normal(size=(3, 6))
        x = np.array([5.0, 5.0, 8.0, 8.0, 7.0, 7.0])
        data = ll.Affine(o, s, x)
        summary = ll.summarize(data, y, z)
        table = _all(o, s, x, y, z)
        assert summary["linked_mae"] == pytest.approx(table[0, 0])
        assert summary["shuffled_mae"] == pytest.approx(table[:, 0].mean())
        assert summary["shuffle_sd"] == pytest.approx(table[:, 0].std())
        assert summary["moved_fraction"] == pytest.approx(table[:, 1].mean())
        assert summary["different_reading_fraction"] == pytest.approx(
            table[:, 2].mean()
        )
        assert summary["low"] == summary["high"]
        assert summary["jensen"] >= -1e-12
        assert summary["shuffled_minus_linked"] == pytest.approx(
            summary["jensen"] + summary["centroid_minus_linked"]
        )


def test_sharp_bounds_include_all_assignments_in_expectation_and_are_attained():
    rng = np.random.default_rng(8744)
    o, s, x, y = rng.normal(size=(4, 6))
    z = np.array([1, 0, 1, 0, 1, 0])
    y[[2, 3]] = np.nan
    data = ll.Affine(o, s, x)
    result = ll.summarize(data, y, z)
    table = _all(o, s, x, y, z)
    assert table[:, 0].std() == pytest.approx(result["shuffle_sd"])
    assert result["shuffled_mae"] == pytest.approx(table[:, 0].mean())
    extreme = []
    for u, v in itertools.product((-99.0, 0.0, 99.0, 4.2), repeat=2):
        t = y.copy()
        t[[2, 3]] = (o + s * x)[[2, 3]] + [u, v]
        costs = _all(o, s, x, t, z)[:, 0]
        extreme.append(costs.mean() - costs[0])
    assert result["low"] == pytest.approx(min(extreme))
    assert result["high"] == pytest.approx(max(extreme))


def test_block_labels_are_discrete_and_cannot_use_a_final_outcome():
    z = np.arange(4)
    s = np.ones(4)
    for data, y, groups in [
        (ll.Affine(s, s, s), s, s),
        (ll.Affine(s, s, s), [np.nan] * 4, z),
        (ll.Affine(s, s, s[:-1]), s, z),
        (ll.Affine(s, s, s * np.inf), s, z),
    ]:
        with pytest.raises(ValueError):
            ll.summarize(data, y, groups)

    class Study:
        program = np.array([True, True, False, False, True])
        start = np.array([7.0, 8.0, 9.0, 10.0, 12.0])

    d = {
        "age": np.array([25, 59, 64, 67, 42]),
        "female": np.array([True, False, False, False, True]),
        "latino": np.array([False, False, True, False, False]),
    }
    m = tests.blocks(d, Study())
    assert m["start"].tolist() == [4, 5, 2, 3, 7]
    assert m["demographic"][0] == m["demographic"][4]
    assert len(set(m["combined"])) == 5


def test_zero_slope_and_clinical_summary_decomposition():
    import json

    z = np.zeros(9)
    r = ll.summarize(ll.Affine(z, z, np.arange(9)), np.arange(9), z.astype(int))
    assert r["shuffle_sd"] == r["jensen"] == r["shuffled_minus_linked"] == 0.0
    data = json.loads(tests.FILE.read_bytes())
    for pool in ("available", "complete"):
        for name in ("update", "latest"):
            for row in data[pool][name].values():
                assert row["scored"] == 156
                assert row["pool"] == (156 if pool == "complete" else 172)
                assert (
                    0 <= row["different_reading_fraction"] <= row["moved_fraction"] <= 1
                )
                assert row["blocks"] <= 64
                assert row["linked_mae"] == pytest.approx(
                    0.9517565 if name == "update" else 0.9737179, abs=1.0e-7
                )
                assert row["jensen"] >= 0
                assert row["shuffled_minus_linked"] == pytest.approx(
                    row["jensen"] + row["centroid_minus_linked"], abs=2e-7
                )
                assert row["low"] > 0
                if pool == "complete":
                    assert row["low"] == row["high"] == row["shuffled_minus_linked"]
    assert data["complete"]["update"]["combined"]["shuffle_sd"] == pytest.approx(
        0.044046, abs=1e-6
    )
