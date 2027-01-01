"""Later curves must not select their own time scale or elimination route."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_tail as t


def test_exchange_does_not_change_systemic_fate_and_one_event_matters():
    for _, p, _ in t.p.model.w.prior("fast", 1):
        for pair in t.PAIRS:
            other = t.change(p, pair)
            assert other.disposition() == p.disposition()
            assert (other.slow, other.ps) == (p.slow * pair[0], p.ps * pair[1])
            assert other.capacity()["kidney"] == p.capacity()["kidney"]
        with pytest.raises(ValueError):
            t.change(p, (1, 1.6))
    net = t.support(46.0, (2, 1), 1)
    assert net.events == 1 and net.error < 1e-8
    assert tuple(net.clock) == t.CLOCK
    assert 34 in net.clock and 36 in net.clock and 96 in net.clock
    a = t.predict(net, 50, [154.0, 210.0, 110.0], 24)
    b = t.predict(net, 50, [154.0, 210.0, 110.0], 96)
    np.testing.assert_array_equal(a["c"], b["c"])
    assert a["area"] == b["area"] and 0 < a["percent"] < b["percent"] < 100
    with pytest.raises(ValueError):
        t.predict(net, 50, [154.0, 210.0, 110.0, 40.0], 96)


def test_held_study_can_be_erased_before_selection():
    groups = {}
    exp = {}
    for j, study in enumerate(t.STUDIES):
        k = f"study_{j}"
        groups[k] = {
            "study": study,
            "early": {6: 9.0, 24: 5.0},
            "later": {36: 2.0, 72: 1.0},
        }
        exp[k] = {}
        for pair in t.PAIRS:
            c = np.ones(len(t.CLOCK))
            c[t.CLOCK.index(36.0)] = pair[0]
            c[t.CLOCK.index(72.0)] = pair[1]
            exp[k][t.label(pair)] = {"c": c}
    trial = "study_0"
    study = groups[trial]["study"]
    fold = t.choose(groups, exp, study)
    assert fold["exchange"] == "2x1" and study not in fold["training"]
    groups[trial]["later"][36] = 0.002
    del exp[trial]
    assert fold == t.choose(groups, exp, study)
    del groups[trial]
    assert fold == t.choose(groups, exp, study)
    with pytest.raises(ValueError):
        t.choose(groups, exp, "unknown")
    del groups["study_1"]
    with pytest.raises(ValueError):
        t.choose(groups, exp, study)


def test_weighting_and_handling_of_non_detects():
    groups = {"a": {"study": "A"}, "b": {"study": "A"}, "c": {"study": "B"}}
    assert t.group_mean(groups, {"a": 1, "b": 3, "c": 10}) == 6
    values = {"early": {6: 2.0, 24: 1.0}, "later": {34: 0.0, 48: 0.5}}
    score = t.score(values, {"c": np.ones(len(t.CLOCK))})
    assert score["mae"] == 0.75
    assert score["malr"] == pytest.approx(np.log(2))
    assert score["first"] == 0


def test_omitted_folds_preserve_the_first_day_failure_and_timing():
    data = json.loads(t.OUT.read_text())
    refined = json.loads(t.OUT.with_name("exposure_tail_refined.json").read_text())
    for tab in [data, refined]:
        assert tab["protocol"] == t.PROTOCOL
        assert len(tab["groups"]) == 17
        assert sum(len(v["later"]) for v in tab["groups"].values()) == 58
        for v in tab["groups"].values():
            assert set(map(float, v["later"])).issubset({34, 36, 48, 72, 96})
            for fit in v["fit"].values():
                assert set(fit["later"]) == set(v["later"])
                obs = np.array(list(v["later"].values()))
                pred = np.array([fit["later"][x] for x in v["later"]])
                np.testing.assert_allclose(
                    fit["mae"], np.mean(abs(pred - obs)), atol=1e-9
                )
                np.testing.assert_allclose(
                    fit["malr"], np.mean(abs(np.log(pred / obs))), atol=1e-9
                )
            assert abs(v["fit"]["base"]["percent"] - v["measured"]) == pytest.approx(
                v["fit"]["base"]["recovery"]
            )
        for field in ("factor", "mae", "first", "recovery"):
            for k in ("base", "exchange"):
                mean = np.mean(
                    [
                        r[k]["malr" if field == "factor" else field]
                        for r in tab["trials"].values()
                    ]
                )
                assert tab["overall"][k][field] == pytest.approx(
                    np.exp(mean) if field == "factor" else mean
                )
        assert tab["verdict"] == t.verdict(tab["overall"], tab["trials"])
    for k, v in data["folds"].items():
        assert set(v["training"]) == set(t.STUDIES) - {k}
        assert v["exchange"] == min(v["scores"], key=v["scores"].get) == "2x1"
    assert data["zeros"] == 0
    assert data["by_time"]["34"]["n"] == 3 and data["by_time"]["96"]["n"] == 9
    assert data["verdict"]["wins"] == 4
    assert not data["verdict"]["passed"]
    assert not data["verdict"]["rules"]["first"]
    assert (
        data["trials"][t.SINGLE]["exchange"]["mae"]
        > data["trials"][t.SINGLE]["base"]["mae"]
    )
    assert data["omit_last"]["base"]["mae"] < data["omit_last"]["exchange"]["mae"]
    for v in data["groups"].values():
        assert v["fit"]["base"]["c24"] > 0
        for k in ("offset", "scale6"):
            assert "percent" not in v["fit"][k]
