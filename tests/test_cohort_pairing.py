"""Verify the paired perturbation with artificial scores and independent enumeration."""

import itertools

import numpy as np
import pytest

from tools.evidence import cohort_pairing as pairing


def oracle(a):
    n, _, d = a.shape
    exact = np.full((n + 1, d), -np.inf)
    for perm in itertools.permutations(range(n)):
        k = sum(i != j for i, j in enumerate(perm))
        exact[k] = np.maximum(exact[k], a[np.arange(n), perm, :].sum(axis=0))
    return exact


def test_exact_costs_and_pooling_over_separate_panels():
    rng = np.random.default_rng(105)
    a, b = [rng.normal(size=(n, n, 4)) for n in (5, 3)]
    da, db = map(pairing.best_by_changes, (a, b))
    xa, xb = map(oracle, (a, b))
    np.testing.assert_allclose(da, xa)
    np.testing.assert_allclose(db, xb)
    assert np.isneginf(da[1]).all()
    pooled = pairing.combine([da, db])
    for m, row in enumerate(pooled):
        candidates = [
            x + y for i, x in enumerate(xa) for j, y in enumerate(xb) if i + j <= m
        ]
        np.testing.assert_allclose(row, np.max(candidates, axis=0))
    np.testing.assert_array_equal(pooled[0], pooled[1])
    with pytest.raises(ValueError):
        pairing.best_by_changes(a[:2])
    with pytest.raises(ValueError):
        pairing.best_by_changes(np.zeros((16, 16, 1)))
    a[0, 0, 0] = np.nan
    with pytest.raises(ValueError):
        pairing.best_by_changes(a)


def test_paired_loss_on_the_same_grid_and_fixed_control():
    rng = np.random.default_rng(14)
    grid = rng.uniform(105, 245, (15, 8))
    g = pairing.score.frozen()
    z = pairing.cost_for(grid, g)
    np.testing.assert_allclose(z[:, :, :5], -z[:, :, 5:])
    order = rng.permutation(15)
    re = grid.copy()
    re[:, 6:] = grid[order, 6:]
    scored = pairing.score.score(re, g)
    target = [
        scored["methods"]["offset"]["both"]["mae"],
        *(c["mae_difference"] for c in scored["vs"].values()),
    ]
    np.testing.assert_allclose(z[np.arange(15), order, :5].mean(axis=0), target)


def test_recorded_failure_order_bounds_and_exact_tipping_points():
    results = pairing.score.read()
    bounds = pairing.read()
    assert not results["area_check"] and not results["passes"]
    assert sum(x["net"]["within"] for x in results["checks"].values()) == 13
    assert sum(x["net"]["n"] for x in results["checks"].values()) == 43
    assert results["pooled"]["offset"]["outside"] == 3
    assert results["pooled"]["group"]["mae"] == pytest.approx(41 + 1 / 3)
    assert results["pooled"]["offset"]["median_curve_mae"] == 12.5

    def check(envelope, methods, n):
        main = methods["offset"]
        for k, b in envelope.items():
            x = main["mae"] - (0 if k == "offset" else methods[k]["mae"])
            assert len(b["min"]) == len(b["max"]) == n + 1
            assert b["min"][0] == b["min"][1] == b["max"][0] == b["max"][1]
            assert b["min"][0] == pytest.approx(x, abs=2e-7)
            assert np.all(np.diff(b["min"]) <= 0) and np.all(np.diff(b["max"]) >= 0)
            assert b["first_nonnegative"] == next(
                (i for i, v in enumerate(b["max"]) if v >= 0), None
            )
        assert main["minimum"] <= envelope["offset"]["min"][-1] + 1e-6
        assert main["maximum"] >= envelope["offset"]["max"][-1] - 1e-6
        for side in ("min", "max"):
            np.testing.assert_allclose(
                np.asarray(envelope["offset"][side]) - methods["group"]["mae"],
                envelope["group"][side],
                atol=2e-7,
            )

    check(bounds["pooled"], results["pooled"], 45)
    for key, row in results["periods"].items():
        check(
            bounds["periods"][key],
            {k: v["both"] for k, v in row["methods"].items()},
            15,
        )
    assert {k: b["first_nonnegative"] for k, b in bounds["pooled"].items()} == {
        "offset": 0,
        "straight": 5,
        "restart": 4,
        "group": 6,
        "hold": None,
    }
