"""Clock alignment, site separation and equal-weight checks with synthetic signals."""

import json

import numpy as np
import pytest

from tools.evidence import room_transfer as r
from tools.evidence import room_transfer_data as source


def traces(n=600):
    i = np.arange(n, dtype=np.int64)
    return i * r.DELTA_NS, 500 + i.astype(float), 800 + 2 * i.astype(float)


def test_origins_have_exact_lags_and_the_future_is_only_a_target():
    ns, l, b = traces()
    base, a = r.samples(ns, l, b)
    assert a["origins"] == 100 and a["incomplete_clock"] == 3
    assert base.times[0] == 12 and base.times[-1] == 588
    np.testing.assert_allclose(base.x[0, :6], [512, 511, 510, 509, 506, 500])
    assert base.x[0, 8] == 824 - 512 and base.y[0] == 6
    l[18] += 100
    b[18] += 50
    alt, _ = r.samples(ns, l, b)
    np.testing.assert_array_equal(base.x[0], alt.x[0])
    assert alt.y[0] == 106
    matched, c = r.samples(ns, l, b, True)
    assert matched.times[0] == 288 and c["missing_prior"] == 46
    assert matched.x[0, -1] == b[0] - l[288]


@pytest.mark.parametrize("fault", ["reversed", "gap", "repeated", "boundary_duplicate"])
def test_window_ignores_ambiguous_clocks(fault):
    ns, l, b = traces(36)
    if fault == "reversed":
        ns[[8, 9]] = ns[[9, 8]]
    if fault == "gap":
        ns[8] += 123
    if fault == "repeated":
        ns[8] = ns[9]
    if fault == "boundary_duplicate":
        ns[19] = ns[18]
    data, _ = r.samples(ns, l, b)
    assert 12 not in data.times


def test_identical_mask_and_nonrequired_readings():
    t, l, b = traces()
    l[10] = 250
    b[12] = 5000
    b[11] = np.nan
    assert 12 in r.samples(t, l, b)[0].times
    b[12] = np.inf
    assert 12 not in r.samples(t, l, b)[0].times
    l[18] = 249
    b[12] = 400
    assert 12 not in r.samples(t, l, b)[0].times
    with pytest.raises(ValueError, match="lengths"):
        r.samples(t, l, b[1:])


def synthetic(n, shift=0):
    i = np.arange(n)
    x = np.column_stack(
        [np.full(n, 500.0)] * 6 + [np.sin(i), np.cos(i), i.astype(float)]
    )
    y = shift + i.astype(float)
    return r.Samples(x, y, i)


def test_equal_home_weights_and_degenerate_features():
    a, b = synthetic(45), synthetic(54, 300)

    def duplicated(s):
        return r.Samples(np.tile(s.x, (3, 1)), np.tile(s.y, 3), np.tile(s.times, 3))

    before = r.fit([a, b], "both")
    assert np.all(before[1:7] == 0)
    np.testing.assert_allclose(before, r.fit([duplicated(a), b], "both"), atol=1e-9)
    # Exact ridge shrinkage on one varying feature plus an intercept.
    a.x[:, 6:8] = 0
    np.testing.assert_allclose(r.fit([a], "both")[-1], 1 / 1.01, atol=1e-11)


def test_held_targets_do_not_affect_fitted_parameters():
    homes = {i: synthetic(50, i * 2) for i in range(1, 7)}
    before = r.evaluate(homes, False)
    homes[1].y += 500
    after = r.evaluate(homes, False)
    assert before["folds"][1]["coefficients"] == after["folds"][1]["coefficients"]
    assert before["folds"][2]["coefficients"] != after["folds"][2]["coefficients"]
    assert before["comparison"]["avg_gain"] != after["comparison"]["avg_gain"]
    assert "comparison" not in r.evaluate({1: homes[1], 2: homes[2]}, False)


def test_release_guard_and_report_consistency():
    row = json.loads(source.MANIFEST.read_text())[0]
    with pytest.raises(ValueError, match="release"):
        source.checked(b"invalid", row)
    report = json.loads(r.OUTPUT.read_text())
    for case, n in [("paired", 84795), ("matched", 84425)]:
        part = report[case]
        assert sum(v["used"] for v in part["coverage"].values()) == n
        assert len(part["folds"]) == 7
        for v in part["coverage"].values():
            assert v["origins"] == sum(
                v[k]
                for k in ["incomplete_clock", "invalid_paired", "missing_prior", "used"]
            )
        calc = r.summary(part["folds"])
        assert calc["avg_gain"] == pytest.approx(
            part["comparison"]["avg_gain"], abs=2e-7
        )
        assert calc["positive"] == 3 and not calc["consistent"]
    assert r.summary(report["matched"]["folds"], "prior_day")["avg_gain"] < 0
