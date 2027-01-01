"""Day-one landmarks, retention of failed comparisons and mass checks."""

from __future__ import annotations

import json

import numpy as np
import pytest

from tools.evidence import exposure_monitor as m


def test_same_dynamics_as_the_full_release_solver():
    for g in (20.8, 100.0, 109.1):
        core = m.a.pool(g, 1)
        for _, path, _ in core:
            baseline = path.disposition()
            for triple in m.TRIPLES:
                variant = m.a.scale_disposition(path, *triple)
                y = variant.disposition()
                assert y["availability"] == pytest.approx(baseline["availability"])
                assert y["urine"] == pytest.approx(baseline["urine"])
                assert y["auc"] * triple[0] == pytest.approx(baseline["auc"])
            fast = m.propagate(path)
            original, _ = m.p.model.solve(path, m.CLOCK, 1, (1,), limit=96)
            np.testing.assert_allclose(fast, original[0], rtol=1e-8, atol=1e-10)
            np.testing.assert_allclose(fast.sum(axis=1), 1.0, atol=1.0e-8)
            assert fast.min() >= 0
            for args in [(-1, 1, 1), (5000, 1, 1), (np.inf, 1, 1)]:
                with pytest.raises(ValueError):
                    m.a.scale_disposition(path, *args)
            for hours in [(0, 1, 3, 2), (0, 1, 2, 120), (0, 0.5, 3), (1, 4)]:
                with pytest.raises(ValueError):
                    m.propagate(path, hours)


def test_only_supplied_means_can_change_a_prediction():
    net = m.bank("fed", 100, 1)
    early = {1: 55.0, 2: 98.0, 6: 78.0, 8: 55.0, 12: 34.0, 23: 10.0}
    fs = m.forecast(net, 10, early)
    assert set(fs) == set(m.REPORT)
    alt = m.forecast(net, 10, {**early, 8: 500.0})
    for k, (c, u) in fs.items():
        np.testing.assert_array_equal(alt[k][0], c)
        if k in m.MECHANISTIC:
            np.testing.assert_array_equal(alt[k][1], u)
            assert np.all(np.diff(u) >= -1e-8) and max(u) < 100
        else:
            assert u is None
    for h, keys in [(23, ("six", "noon")), (12, ("six", "last"))]:
        alt = m.forecast(net, 10, {**early, h: early[h] * 1.5})
        for k in keys:
            np.testing.assert_array_equal(fs["wide_" + k][0], alt["wide_" + k][0])
        assert not np.allclose(fs[m.MAIN][0], alt[m.MAIN][0])
    old = m.p.e.update(net.central(), 10, m.PREFIX, [55.0, 98.0, 78.0], *m.p.SIX)
    np.testing.assert_allclose(
        (10 * old.mean * old.prob) @ net.central().plasma, fs[m.BASE][0]
    )
    assert m.panel("both", 23) == (1, 2, 6, 12, 23)
    assert m.panel("last", 24) == (1, 2, 6, 24)
    for k in ("scale", "hold", "slope"):
        assert fs[k + "_both"][0][m.CLOCK.index(23)] == pytest.approx(10.0)
    with pytest.raises(ValueError):
        m.forecast(net, 10, {**early, 36: 5.0})
    with pytest.raises(ValueError):
        m.observe(net, 10, (1, 2, 6, 36), [55.0, 98.0, 78.0, 5.0])
    with pytest.raises(ValueError):
        m.observe(net, 10, m.PREFIX, [55.0, 98.0, 0.0])
    with pytest.raises(ValueError):
        m.bank("fed", 45, 1)
    with pytest.raises(ValueError):
        m.p.e.condition(net, np.ones((len(net.weights), 1)), np.array([0.0]), 0.08)


@pytest.mark.parametrize("order", [3, 5])
def test_rescore_archive_across_trials_and_common_interaction_clocks(order):
    path = m.OUT if order == 3 else m.OUT.with_name("exposure_monitor_refined.json")
    records = json.loads(path.read_text())
    assert records["plan"] == m.PLAN and records["order"] == order
    assert records["max_mass_error"] < 1.0e-7
    rows = records["groups"]
    data = m.inputs()
    assert set(rows) == set(data)
    for k, v in rows.items():
        assert v["study"] == data[k]["study"]
        for values in v["fit"].values():
            values["later"] = {float(t): x for t, x in values["later"].items()}
    result = m.summary(data, rows)
    assert result["verdict"] == records["verdict"]
    assert result["verdict"]["passed"] and result["verdict"]["wins"] == 8
    for k, q in result["overall"].items():
        assert q == pytest.approx(records["overall"][k], abs=1e-7)
    for test in ["shared", "interactions"]:
        assert result[test]["factor"] == pytest.approx(
            records[test]["factor"], abs=1e-7
        )
        assert result[test]["pairs"]["gem"]["hours"] == [36, 47]
    for key, agent in m.b.AGENTS.items():
        v = result["interactions"]["pairs"][key]
        assert v["ref"] == key + "0" and agent
        h = max(data[key]["early"])
        hold = data[key]["early"][h] / data[key + "0"]["early"][h]
        np.testing.assert_allclose(v["estimates"]["hold_both"], hold)
    assert result["shared"]["pairs"]["rif"]["ref"] == "shared"
    # Retain negative comparisons when the main rule passes.
    z = result["trials"]["Li2020"]
    assert z[m.MAIN]["mae"] > z[m.BASE]["mae"]
    assert result["recovery"]["96"][m.MAIN] > result["recovery"]["96"][m.BASE]
    factors = result["interactions"]["factor"]
    assert factors["hold_both"] < factors[m.MAIN] < factors[m.BASE]
    assert result["overall"]["wide_last"]["mae"] < result["overall"][m.MAIN]["mae"]
