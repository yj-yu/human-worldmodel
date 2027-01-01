"""Lock the signal, order bound, time alignment and unsuccessful composite."""

import json
from xml.etree import ElementTree as et

import numpy as np
import pytest

from tools.evidence import exposure_transient as t


def test_external_driver_readings_and_assumptions():
    h = np.asarray(t.HOURS)
    for k, v in [("linear", t.MORI), ("inset", t.INSET), ("log", t.MORI)]:
        actual = t.forcing(k, h)
        np.testing.assert_allclose(actual, v, atol=1e-9, rtol=0)
        assert t.cumtrap(actual, h)[-1] == pytest.approx(141, abs=0.5)
        assert t.forcing(k, 36) == pytest.approx(v[-1] ** 2 / v[-2])
    assert t.forcing("log", 6) == pytest.approx(np.sqrt(t.MORI[4] * t.MORI[5]))
    assert t.forcing("linear", 6) == pytest.approx((t.MORI[4] + t.MORI[5]) / 2)
    assert t.activity("matched_min", 1) == pytest.approx(0.35)
    assert t.activity("transient", 0) == 1
    assert 0.999 < t.activity("transient", 48) < 1
    clock = np.linspace(0, 130, 130001)
    v = t.forcing("lag", clock)
    assert max(v[:402]) == 0
    assert clock[np.argmax(v)] == pytest.approx(t.LAG + t.WIDTH)
    assert t.cumtrap(v, clock)[-1] == pytest.approx(
        600 * 1000 / (822.95 * 6.35), rel=1e-5
    )
    for b in (-1, np.nan, np.inf):
        with pytest.raises(ValueError):
            t.forcing("linear", b)
    with pytest.raises(ValueError):
        t.forcing("unknown", 3)


def test_one_assignment_and_no_time_unit_change():
    xml = '<model timeUnits="min"><parameter id="LI__f_oatp" constant="true"/><listOfRules></listOfRules><ci>LI__f_oatp</ci></model>'
    for k in t.DRIVERS:
        edited = t.replace_activity(xml, k)
        row = et.fromstring(edited)
        assert row.find("parameter").get("constant") == "false"
        (rule,) = row.findall("listOfRules/assignmentRule")
        assert rule.get("variable") == t.DRUG
        assert {c.text for c in rule.iter() if c.tag.endswith("csymbol")} == {"time"}
        with pytest.raises(ValueError):
            t.replace_activity(edited, k)
    with pytest.raises(ValueError):
        t.replace_activity(xml.replace("min", "h"), t.PRIMARY)


def test_order_conservation_and_sensitivity():
    s = t.read_profiles()
    t.check_replay(s)
    p = s["profiles"]
    grid = np.linspace(0, 240, 10001)
    for k, v in p.items():
        a = t.activity(k, grid)
        assert np.all((0 <= a) & (a <= 1))
        assert v["mass_error"] < 1e-7 and v["driver_error"] < 1e-9
        assert v["refinement"]["retained"] < 0.0001
        assert 0 < v["residual_auc"] / v["auc"] < 0.0001
        assert v.get("bound_violation", 0) < 0.0001
        if k in t.TRACES:
            m = v["mg_equivalent"]
            assert m["oral"][0] == 10 and m["plasma"][0] == 0
            for j in ("urine", "urine_conjugate", "feces"):
                assert min(np.diff(m[j])) >= -1e-7
            calc = v["cumulative"]
            np.testing.assert_allclose(
                m["urine"], calc["KI__EMPEX"], atol=0.0001, rtol=0
            )
            np.testing.assert_allclose(
                np.add(m["urine_conjugate"], m["conjugate"]),
                np.add(calc["LI__EMP2EG"], calc["KI__EMP2EG"]),
                atol=0.0001,
                rtol=0,
            )
            np.testing.assert_allclose(
                np.add(m["oral"], m["feces"]) + calc["GU__EMPABS"],
                10,
                atol=0.0001,
                rtol=0,
            )
    assert max(p["zero"]["cumulative"]["LI__EMP2EG"]) == 0
    assert (
        p["transient"]["mg_equivalent"]["deep"][t.RETAIN.index(24)]
        > p["control"]["mg_equivalent"]["deep"][t.RETAIN.index(24)]
    )
    s["profiles"]["total_rsv"]["plasma"][3] = 0
    with pytest.raises(ValueError):
        t.check_replay(s)


def test_all_endpoints_and_nested_ratios_recomputed():
    s = t.analyze(t.read_profiles())
    assert s == json.loads(t.OUT.read_text())
    assert s["hours"] == list(t.SAMPLE)
    assert s["primary"] == {"peak": True, "auc": False, "day": True, "later": True}
    assert not s["all_passed"]
    a = s["paired"]
    assert a["outside_above_zero"] == list(t.SAMPLE[:9])
    assert a["below_control"] == [24, 48]
    ctr = a["scores"]["control"]
    assert ctr["ratio"] == [1] * len(t.SAMPLE)
    assert a["carry"] == ctr["anchored"]
    for k, score in a["scores"].items():
        r = np.array(score["ratio"])
        target = np.array(a["observed"])
        late = r[-2:] * target[-3] / r[-3]
        assert score["from24"] == pytest.approx(late)
        for name, pred, y in [
            ("day", r[:-2], target[:-2]),
            ("later", r[-2:], target[-2:]),
            ("anchored", late, target[-2:]),
        ]:
            assert score[name]["factor"] == pytest.approx(
                np.exp(np.abs(np.log(pred / y)).mean())
            )
        assert s["registry"][k]["ratios"]["peak"] < s["endpoints"]["peak"][1]
    assert s["registry"]["zero"]["ratios"]["peak"] == pytest.approx(1.1323, abs=0.0001)
    assert a["scores"]["transient"]["later"]["factor"] == pytest.approx(
        1.3961, abs=0.0001
    )
    assert a["scores"]["transient"]["anchored"]["factor"] > a["carry"]["factor"]
    assert len(s["sensitivity"]) == 5
    for m in s["sensitivity"].values():
        f = m["factors"]
        assert f["transient"][0] < f["released"][0]
        assert f["transient"][1] < f["released"][1]
    z = s["sensitivity"]["original_prob0"]
    assert z["factors"]["transient"][2] < z["carry"]


def test_reject_misaligned_clock_hash_and_missing_case(tmp_path):
    f = tmp_path / "wrong.json"
    s = t.read_profiles()
    for v in (
        {**s, "plan": "other"},
        {**s, "hours": s["hours"][::-1]},
        {**s, "profiles": {}},
    ):
        f.write_text(json.dumps(v))
        with pytest.raises(ValueError):
            t.read_profiles(f)
    with pytest.raises(ValueError):
        t.positions(np.array([0, 1, 2]), [1.5])
