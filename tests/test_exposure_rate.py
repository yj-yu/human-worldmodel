"""Retain whole-study separation between renal clearance calibration and testing."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_rate as r

s = r.s


@pytest.mark.parametrize("held", s.PRIMARY)
def test_one_trial_can_be_removed_without_affecting_its_own_rate(held, monkeypatch):
    (train,) = [k for k in s.PRIMARY if k != held]
    model = r.train(train)
    monkeypatch.delitem(r.audit.REFERENCES, held)
    assert r.train(train) == model
    # b=1 is a geometric mean of rate/g. Check control and leave-one-group-out.
    g = np.array(r.t.p.kidney.EGFR[train]) / 100
    ratio = np.array(r.audit.REFERENCES[train])[:, 1] / g
    assert model["linear"].center == pytest.approx(np.prod(ratio) ** 0.25)
    assert model["control"].center == pytest.approx(ratio[0])
    for k in s.STRATA:
        idx = s.STRATA.index(k)
        a = r.train(train, k)
        egfr = float(np.array(r.t.p.kidney.EGFR[train])[idx])
        assert a["power"](egfr) > 0
    with pytest.raises(ValueError):
        model["power"](75, unbound=0.18)
    with pytest.raises(ValueError):
        model["binding"](75)
    with pytest.raises(ValueError):
        r.replay(held, held, {}, {})
    with pytest.raises(ValueError):
        r.train(train, "esrd")
    with pytest.raises(ValueError):
        r.train(s.HEPATIC)


def test_early_calibration_does_not_require_held_urine_values_or_late_plasma():
    k = r.train(s.JP)["power"]
    stub = {
        "mg": 50,
        "egfr": 46.0,
        "plasma": {1: 198.0, 2: 231.0, 6: 122.0, 10: 89.0, 24: 35.0},
        "through": 96,
    }
    first = r.predict(stub, "power", k, order=1)
    again = r.predict(
        {**stub, "plasma": {**stub["plasma"], 10: 92.0, 24: 38.0}, "urine": {96: 41.0}},
        "power",
        k,
        order=1,
    )
    assert first["plasma_mae"] != again["plasma_mae"]
    for key in ("area", "percent", "interval", "target", "rate", "earlier"):
        assert first[key] == again[key]
    assert first["rate"] == pytest.approx(k(46.0))
    with pytest.raises(ValueError):
        r.predict(stub, "power", r.train(s.JP)["binding"], order=1, unbound=0.175)


def test_study_omissions_and_counterexamples_survive_roundtrip():
    d = json.loads(r.OUT.read_text())
    assert d["protocol"] == r.PROTOCOL
    all_rows = []
    for held, f in d["folds"].items():
        assert f["training"] != held
        expected = r.train(f["training"])
        rows = list(f["groups"].values())
        for row in rows:
            ref = row["reference"]
            for key in ("linear", "control", "power"):
                est = row["fit"][key]
                assert est["rate"] == pytest.approx(expected[key](ref["egfr"]))
                assert est["capped"] == 0
        assert r.outcomes(rows)["passed"] == d["by_held"][held]["passed"]
        all_rows.extend(rows)
    assert len(all_rows) == 6 and d["overall"]["passed"]
    assert not d["by_held"][s.JP]["passed"] and d["by_held"][s.KIDNEY]["passed"]
    raw = r.outcomes(all_rows)["scores"]
    for k, stored in d["overall"]["scores"].items():
        for col in ("rate", "percent"):
            assert stored[col] == pytest.approx(raw[k][col], abs=5e-9)
    assert (
        raw["linear"]["percent"]["mae"]
        < raw["power"]["percent"]["mae"]
        < raw["renal"]["percent"]["mae"]
    )
    assert (
        raw["linear"]["rate"]["mae"]
        < raw["power"]["rate"]["mae"]
        < raw["linked"]["rate"]["mae"]
    )
    assert (
        d["by_held"][s.JP]["scores"]["power"]["percent"]["mae"]
        > d["by_held"][s.JP]["scores"]["linked"]["percent"]["mae"]
    )
    assert r.reached(raw)
    raw["power"]["peak_error"] = raw["linked"]["peak_error"] + 0.00101
    assert not r.reached(raw)
    a = r.uncertainty(d["folds"], d["overall"])
    np.testing.assert_allclose(a["rate_mae"], d["uncertainty"]["rate_mae"], atol=1e-8)
