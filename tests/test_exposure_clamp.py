import csv
import itertools
import json
import math

import numpy as np
import pytest

from human_worldmodel.biology.exposure import GlucoseLoss
from human_worldmodel.biology.glycosuria import GlucoseTransport, loss_concentration
from tools.evidence import exposure_clamp as c
from tools.evidence import exposure_clamp_data as d


def test_reference_preserves_every_venous_concentration():
    _, models, bg = c.setup()
    for model in models:
        assert model.glucose(0, model.reference, 100)["excreted"] == pytest.approx(bg)
        for conc in [0, 1e-15, *np.geomspace(1e-8, 1e8, 50).tolist()]:
            ref = c.rates("base", conc, model.reference, 100)
            assert model.glucose(conc, model.reference, 100) == pytest.approx(
                ref, abs=2e-11
            )
    # The fractional Hill calculation may round to exactly one.
    limiting = GlucoseTransport(GlucoseLoss(1, 1, 4), 220, 100, 0.1)
    assert limiting.glucose(1e8, 100, 100)["recovered"] == pytest.approx(0, abs=1e-11)


def test_mass_and_marginal_recovery_are_bounded_at_every_step():
    for k in c.RULES:
        for g, flow in itertools.product(
            (0.0, 1.0, 5.0, 98.0, 285.0, 430.0, 1000.0), (0.0, 1.0, 85.0, 190.0, 300.0)
        ):
            previous = 0.0
            for concentration in [0, 1e-12, 0.002, 1, 10, 100, 500, 2000, 1e8]:
                r = c.rates(k, concentration, g, flow)
                assert r["filtered"] == pytest.approx(flow * g * 0.0006)
                assert r["recovered"] + r["excreted"] == pytest.approx(r["filtered"])
                assert min(r.values()) >= -1e-11
                assert r["excreted"] >= previous - 1e-11
                previous = r["excreted"]
    for t, s in itertools.product(
        (-300.0, 0.0, 5.0, 150.0, 300.0), (0.0001, 1.0, 20.0, 400.0)
    ):
        values = [loss_concentration(x, t, s) for x in range(1001)]
        assert values[0] == 0
        assert min(np.diff(values)) >= -1e-11
        assert max(np.diff(values)) <= 1.0 + 1e-11
        assert values[-1] <= 1000


@pytest.mark.parametrize("invalid", [True, math.nan, -1, math.inf, 1001])
def test_reject_invalid_rates(invalid):
    main = c.setup()[1][0]
    with pytest.raises(ValueError):
        main.glucose(0, invalid, 100)
    with pytest.raises(ValueError):
        main.glucose(1, 150, invalid)
    with pytest.raises(ValueError):
        loss_concentration(0, 0, 0)
    with pytest.raises(ValueError):
        c.curve(invalid)


def test_actual_collection_and_nominal_clocks():
    a = c.clamp("base", "MODY")
    u = a["steps"][0]
    assert u["minutes"] == 67
    assert u["glucose"] == pytest.approx(c.UNIT * (15 * 6.4 + 52 * 10) / 67)
    assert a["steps"][-1]["glucose"] == pytest.approx(c.UNIT * (8 * 14 + 52 * 18) / 60)
    assert a["total_g"][2] == pytest.approx(
        sum(r["minutes"] * r["difference"] / 1000 for r in a["steps"])
    )
    assert a["total_g"][2] == pytest.approx(a["total_g"][1] - a["total_g"][0])
    shift = c.clamp("capacity", "MODY", "lag")
    assert shift["steps"][0]["glucose"] == pytest.approx(
        c.UNIT * (20 * 6.4 + 47 * 10) / 67
    )
    assert c.clamp("base", "MODY", "nominal")["steps"][0]["glucose"] == pytest.approx(
        c.UNIT * 10.0
    )
    with pytest.raises(ValueError):
        c.clamp("base", "MODY", "other")


def test_no_urine_outcomes_in_forecasts(monkeypatch):
    a = c.clamp("capacity", "MODY")
    b = c.study("base", 1, True)
    monkeypatch.setitem(d.TABLE["MODY"], "total_g", [500, 200, 300])
    monkeypatch.setitem(d.TABLE["MODY"], "recovered_mg_min", [-800, 11])
    monkeypatch.setitem(d.CENTERS["MODY"], "active", [400] * 5)
    monkeypatch.setitem(d.JAPAN, "adjusted", [900] * 4)
    monkeypatch.setitem(d.JAPAN, "post_glucose", [600] * 4)
    assert c.clamp("capacity", "MODY") == a
    assert [r["change"] for r in c.study("base", 1, True)["rows"]] == [
        r["change"] for r in b["rows"]
    ]


def test_independent_marker_intervals_are_sharp():
    a = [(2, 5), (4.4, 3), (3, 2)]
    b = [(4, 5), (1, 3), (4, 2)]
    low, high = c.interval(a, b, 1.2)
    differences = [
        np.mean(
            [
                abs(x[0] - x[1] - e) - abs(y[0] - y[1] - e)
                for x, y, e in zip(a, b, z, strict=True)
            ]
        )
        for z in itertools.product((-1.2, 0.0, 1.2), repeat=3)
    ]
    assert (low, high) == pytest.approx((min(differences), max(differences)))
    with pytest.raises(ValueError):
        c.interval(a, [(0, 0)] * 3, 2)


def test_collection_replay_failure_and_independent_renal_check(tmp_path):
    record = c.run()
    ref = json.loads(c.OUT.read_text())
    assert record["plan"] == d.ID == ref["plan"]
    assert record["halving"]["rate_mg_min"] < 1e-5
    assert record["halving"]["total_g"] < 1e-6
    assert record["halving"]["renal_g"] < 3e-6
    d.check()
    assert d.readings()["T2D"]["placebo"][0] is None
    for schedule, v in record["clamp"].items():
        check = v["primary"]
        assert not check["pass"] and not check["robust_pass"]
        assert check["delta_mae"]["total"] > 0.5
        for key in d.GROUPS:
            assert check["bounds"][key][0] > 0
        for k, w in v["scores"].items():
            assert w == pytest.approx(ref["clamp"][schedule]["scores"][k], abs=1e-6)
    assert record["clamp"]["collection"]["primary"]["bounds"]["gross"][1] < 0
    for label, rules in record["japan"].items():
        for k, stats in rules.items():
            w = ref["japan"][label][k]
            for r, s in zip(stats["rows"], w["rows"], strict=True):
                assert r["group"] == s["group"]
                for field in ("pre", "post", "change", "error"):
                    assert r[field] == pytest.approx(s[field], abs=1e-6)
    c.save(record, tmp_path / "check.json")
    with (tmp_path / "check.csv").open() as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == 96
    assert sum(not r["observed_placebo_mg_min"] for r in rows) == 12
    assert all(
        not r["observed_difference_mg_min"]
        for r in rows
        if not r["observed_placebo_mg_min"]
    )
