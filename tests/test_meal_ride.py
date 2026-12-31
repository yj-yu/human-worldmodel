"""Group post-meal cycling. Validate dynamics, fits, aggregation and study isolation."""

import json

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import meal_ride_fit as fit

m, w, c = fit.m, fit.w, fit.c


def test_clocks_and_caption_reversals():
    assert set(c.PANELS) == set(c.PRINTED) == set(c.AXES)
    for k, panel in c.PANELS.items():
        ref = c.PANELS[k[0]]
        assert list(panel.time) == list(ref.time)
        assert panel.delta[0] == 0
        # The legend colors reverse in the appendix, but exercise is row 0 throughout.
        assert panel.arms[0, panel.time == 60] < panel.arms[1, panel.time == 60]
        y = panel.check()
        tr = getattr(np, "trapezoid", None) or np.trapz
        area = tr(panel.arms[0], panel.time) - tr(panel.arms[1], panel.time)
        assert y["area"] == pytest.approx(area)
    assert c.PANELS["C"].check()["at_60"] == pytest.approx(-1.5)
    assert c.PANELS["G"].check()["at_60"] == pytest.approx(-0.90, abs=0.01)
    # Public discrepancies are preserved, including non-equivalence of the A2 means.
    assert c.audit()["C"]["minute"] == 35
    assert abs(c.PANELS["C2"].check()["difference_60"]) > 0.45
    assert c.PANELS["G2"].check()["area"] > 0


def test_each_stage_uses_the_previous_minute_and_the_rest_branch_only():
    cost = np.zeros(100)
    cost[4:14] = m.COST
    rest = np.full(100, 120.0)
    x = m.design(rest, cost)
    np.testing.assert_array_equal(x[:5], 0)
    for i, bound in enumerate((5, 6, 8, 10, 12)):
        assert np.flatnonzero(x[:, i])[0] == bound
    assert x[5, 0] == pytest.approx(1 - np.exp(-0.25))
    assert x[6, 1] == pytest.approx((1 - np.exp(-0.125)) ** 2)
    assert x[65, 4] > x[14, 4] and x[65, 0] < x[14, 0]
    np.testing.assert_allclose(0.75 * x, m.design(rest * 0.75, cost))
    np.testing.assert_allclose(0.5 * x, m.design(rest / 12, cost))
    np.testing.assert_allclose(2.25 * x, m.design(rest * 2, cost * 2))
    rest[12:] = 90
    cost[12:] = 7
    np.testing.assert_array_equal(x[:13], m.design(rest, cost)[:13])
    assert not np.array_equal(x[13:], m.design(rest, cost)[13:])
    with pytest.raises(ValueError):
        m.design(rest, -cost)
    with pytest.raises(ValueError):
        m.design(rest[:-1], cost)
    with pytest.raises(ValueError):
        m.low_pass(rest, 0)


def test_simulator_excludes_unloaded_bouts_and_switches_dublin_units():
    clocks = w.simulate()
    for k in ("light", "heavy", "short", "dublin"):
        cur = clocks[k]
        assert cur.condition.drive().sum() == pytest.approx(m.COST * 30)
        assert np.all(cur.effect[:31] == 0)
        assert cur.effect[31] < 0
    for k, onset in [("early", 15), ("late", 45)]:
        cur = clocks[k]
        assert cur.effect is None and cur.condition.offset == 0
        assert cur.condition.drive()[onset] == 3.5
        assert np.flatnonzero(cur.design()[:, 0])[0] == onset + 1
        assert cur.condition.drive(0.0000076 * 40**3)[onset] == pytest.approx(0.4864)
    immediate = clocks["immediate"]
    for k in ("delayed", "breaks", "breaks_25"):
        cur = clocks[k]
        np.testing.assert_array_equal(cur.rest, immediate.rest)
        assert cur.condition.drive().sum() == pytest.approx(
            immediate.condition.drive().sum()
        )
        assert cur.effect.shape == cur.rest.shape
    assert immediate.condition.offset == 15
    with pytest.raises(ValueError):
        w.Clock(immediate.condition, immediate.rest, None)


def test_fit_matches_normal_equations_and_does_not_pool_measures():
    x = w.simulate()["dublin"].design()
    for variant in ("primary", "centered", "appendix", "1", "2"):
        b = m.train(x, variant)
        for signal, k in zip(m.SIGNALS, "CG", strict=True):
            time, y = m.readings(k, variant)
            assert time[0] == 35 and time[-1] == 120
            design = x[time]
            expected = np.linalg.solve(
                design.T @ design + 0.1 * np.eye(5), design.T @ y
            )
            np.testing.assert_allclose(b[signal], expected, atol=1e-11)
    assert not np.allclose(*b.values())
    with pytest.raises(ValueError):
        m.train(w.simulate()["immediate"].design())


def test_two_hour_blocks_are_integrals_and_freeze_all_requested_forecasts():
    ramp = np.arange(121.0)
    np.testing.assert_array_equal(fit.block_means(ramp), [15, 45, 75, 105])
    spike = np.zeros(121)
    spike[[0, 30, 120]] = 30
    np.testing.assert_array_equal(fit.block_means(spike), [1, 0.5, 0, 0.5])
    np.testing.assert_array_equal(
        fit.block_means(np.c_[spike, ramp])[:, 1], [15, 45, 75, 105]
    )
    with pytest.raises(ValueError):
        fit.block_means(ramp[:120])
    model, forecasts = fit.fit_all()
    assert (
        m.digest(m.FIT)
        == "6ec25e3e3ac2e137f3d81dd61cc5c7a3cb8c48098fbebc9bc8ad98f120c376f0"
    )
    assert (
        m.digest(m.PREDICTIONS)
        == "bfd8fd9272de475f07581a02ffc504d5428fdec0c48edbaff7cb66298b049346"
    )
    assert model == json.loads(m.FIT.read_text())
    assert forecasts == json.loads(m.PREDICTIONS.read_text())
    assert set(forecasts["primary"]["late"]) == {"capillary", "minutes"}
    assert forecasts["primary"]["early"]["minutes"] == [30, 45, 60, 90, 120]
    assert forecasts["primary"]["late"]["minutes"] == [60, 90, 120]
    assert forecasts["primary"]["breaks"] != forecasts["breaks_25"]["breaks"]
    assert forecasts["primary"]["early"] == forecasts["breaks_25"]["early"]
    assert (
        forecasts["primary"]["immediate"]["sensor"]
        == forecasts["lag5"]["immediate"]["sensor"]
    )
    assert (
        forecasts["primary"]["immediate"]["filtered_capillary"]
        != forecasts["lag5"]["immediate"]["filtered_capillary"]
    )
