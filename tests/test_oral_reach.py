"""Exact small-path checks independent of the Bath observations."""

from itertools import product
import json
import shutil

import numpy as np
import pytest

from tools.evidence import oral_reach as r


def propagate(bounds, rates, times):
    out = []
    v = 0
    for t, u in enumerate(rates):
        a, b = (1 - u) * bounds[0, t] + u * bounds[1, t]
        v = a * v + b
        if t + 1 in times:
            out.append(v)
    return np.array(out)


def test_one_switch_extrema_are_global_on_small_reachability_problems():
    rng = np.random.default_rng(21)
    for n in (1, 3, 6, 8):
        for _ in range(4):
            times = list(range(1, n, 2)) + [n]
            bounds = rng.uniform(0.04, 0.48, size=(2, n, 2))
            bounds = np.sort(bounds, axis=0)[::-1]
            (early, _, first), (late, _, last) = r.switches(bounds, times)
            ce = [r.center(propagate(bounds, u, times), times) for u in product([0, 0.35, 1], repeat=n)]
            assert early == pytest.approx(min(ce))
            assert late == pytest.approx(max(ce))
            assert early == pytest.approx(r.center(first, times))
            assert late == pytest.approx(r.center(last, times))
            for gain in (0.001, 10.0, 65):
                y = propagate(bounds, rng.random(n), times) * gain
                result = r.best(y, r.blocks(bounds, times))
                assert result["error"] < 1e-10
                np.testing.assert_allclose(result["fit"], y, atol=1e-11)


def test_minimum_discrepancy_and_witness_with_forced_and_free_rates():
    # f1=.25 and f2=.5 under either endpoint. The observation 2,2
    # is fit by 4/3,8/3 for an unavoidable max deviation of 2/3.
    same = np.array([[[0.5, 0.25], [0.5, 0.375]]] * 2)
    y = np.array([2.0, 2.0])
    fixed = r.best(y, r.blocks(same, [1, 2]))
    assert fixed["error"] == pytest.approx(2 / 3)
    np.testing.assert_allclose(fixed["fit"], [4 / 3, 8 / 3])
    assert r.constant(y, np.array([[0.25, 0.5]]))[0] == pytest.approx(2 / 3)
    free = same.copy()
    free[1, 1] = [0.4, 0.1]
    assert r.best(y, r.blocks(free, [1, 2]))["error"] == pytest.approx(0.0)
    with pytest.raises(ValueError):
        r.blocks(free[::-1], [1, 2])
    with pytest.raises(ValueError):
        r.blocks(free, [2, 1])
    with pytest.raises(ValueError):
        r.best(y * 0, r.blocks(free, [1, 2]))


@pytest.mark.skipif(not shutil.which("node"), reason="Node required")
def test_production_reachability_matches_published_aggregates_and_scale_free_gap():
    result = json.loads(r.OUTPUT.read_text(encoding="utf-8"))
    data = json.loads(r.m.OUTPUT.read_text(encoding="utf-8"))["experiments"]["nominal"]["curves"][
        "observed"
    ]
    grid = r.m.curves()[0]
    bounds = r.endpoints()
    times = r.m.TIMES
    for j, key in enumerate(r.m.ARMS):
        record = result["histories"][key]
        y = np.array(data[key])
        table = r.blocks(bounds[j], times)
        observed = record["mean_curve"]
        np.testing.assert_array_equal(y, observed["observed"])
        early, late = r.switches(bounds[j], times)
        for point, name in ((early, "earliest"), (late, "latest")):
            assert point[0] == pytest.approx(record["center"][name])
        for k in [0, 100]:
            preds = propagate(bounds[j], np.full(120, k / 100), times)
            np.testing.assert_allclose(preds, grid[k, j], atol=2e-14)
        for gain in [0.002, 1, 25.0]:
            witness = r.best(y * gain, table)
            assert witness["error"] / gain == pytest.approx(observed["max_abs_error"])
            assert 100 * witness["error"] / (gain * y.max()) == pytest.approx(observed["variable_pct"])
            assert 100 * r.constant(y * gain, grid[:, j])[0] / (gain * y.max()) == pytest.approx(
                observed["grid_pct"]
            )
        # Check both active constraints and every bracket on the
        # reconstructed path without using the optimizer's recurrence.
        assert observed["active_pairs_min"][0] == [0, 10]
        x = 0.0
        for i, target in enumerate(observed["witness"]):
            possible = np.array([x, x])
            for step in range(10 * i, 10 * i + 10):
                possible = possible * bounds[j, :, step, 0] + bounds[j, :, step, 1]
            x = target / observed["gain"]
            assert possible[1] - 1e-8 <= x <= possible[0] + 1e-8
    assert result["overall"]["variable"]["exceeds_pct"] == {"5": 36, "10": 26, "20": 5}
    assert sum(c["center"]["visits_earlier"] for c in result["histories"].values()) == 21
