"""Analytic, numerical and evidentiary checks on the interaction experiment."""

import itertools
import json
import math

import numpy as np
import pytest

from tools.evidence import exposure_median as v
from tools.evidence import exposure_ogtt as m
from tools.evidence import exposure_ogtt_check as verify
from tools.evidence import exposure_ogtt_data as d


def test_shift_preserves_fraction_and_hits_area_with_periodic_input():
    p = m.c.setup()[0]
    for r in (m.LOW, m.RATIO, 1.0, m.HIGH):
        q = m.adjust(p, r)
        for key in ("availability", "urine"):
            assert p.disposition()[key] == pytest.approx(q.disposition()[key])
        assert p.disposition()["auc"] * r == pytest.approx(q.disposition()["auc"])
        for shape in m.WHICH:
            cp, fit = m.exposure(r, shape)
            assert len(cp) == 1440 and min(cp) > 0
            assert fit["area"] == pytest.approx(m.PK["area"][0] * r)
            assert fit["mean_area"] == pytest.approx(fit["area"], rel=1e-7)
            assert fit["periodic_error"] < 1e-8
    assert m.exposure(m.RATIO, "clearance")[1]["peak"] > m.exposure(m.RATIO)[1]["peak"]
    # Measured geometric means and covariate-adjusted treatment contrast differ.
    assert d.PK["empagliflozin"]["area"][1] != pytest.approx(m.RATIO * 3102.0)
    assert d.PD["glucose"]["n"][:2] == [15, 14]
    with pytest.raises(ValueError):
        m.exposure(-1)
    with pytest.raises(ValueError):
        m.simulate(m.Protocol(), math.nan)


def test_no_combined_endpoint_in_exposure_only(monkeypatch):
    a = m.Protocol()
    z = m.predict(a)
    monkeypatch.setattr(m, "GLU", [465.1, 800.0, 1.0])
    monkeypatch.setattr(m, "INS", [800.0, 1.0, 100.0])
    assert z == m.predict(a)
    assert z["area"] == pytest.approx(465.156779, abs=1e-5)
    assert m.solve(lambda x: x, -1.0) is None
    with pytest.raises(ValueError):
        m.Protocol(volume=0)
    with pytest.raises(ValueError):
        m.Protocol(wait=31)


def test_different_curves_match_one_area_and_balance_each_minute():
    a = m.Protocol()
    rows = m.panel(a, 1)
    saved = json.loads(m.OUT.read_text())
    for k, path in rows.items():
        for field in (
            "area",
            "appearance",
            "k",
            "fraction",
            "other",
            "renal",
            "retained",
        ):
            assert path[field] == pytest.approx(saved["history"][k][field], abs=1e-6)
        arr = np.array(path["rows"])
        assert arr.shape == (241, 8)
        np.testing.assert_allclose(arr[:, 4], np.sum(arr[:, 5:], axis=1), atol=1e-8)
        np.testing.assert_allclose(arr[:, 2], a.fasting + 100 * arr[:, 5] / a.volume)
        assert np.all(np.diff(arr[:, 3]) >= 0)
        assert min(arr[:, 2]) >= a.fasting
    s, t = rows["sink"], rows["appearance"]
    assert s["area"] == pytest.approx(t["area"], abs=1e-6)
    assert s["k"] > 2.0 * t["k"] and t["fraction"] < s["fraction"]
    gap = np.subtract(s["rows"], t["rows"])[:, 2]
    assert np.argmax(abs(gap)) == 47 and gap[47] > 34 and gap[192] < -20
    assert gap[109] * gap[110] < 0
    r = json.loads(verify.OUT.read_text())
    for record in r.values():
        assert record["maximum"]["glucose"] < 0.007
        assert record["maximum"]["area"] < 0.005
        assert record["mass_error_mg"] < 1e-8


def test_stress_box_and_changes_of_clock():
    saved = json.loads(m.OUT.read_text())
    v = saved["sensitivity"]
    assert len(v["corners"]) == 64 and not v["infeasible"]
    assert (
        len(
            {
                tuple(
                    row[k]
                    for k in (
                        "volume",
                        "fraction",
                        "fasting",
                        "filtration",
                        "rate",
                        "ratio",
                    )
                )
                for row in v["corners"]
            }
        )
        == 64
    )
    assert all(465.0 < r["area"] < 466.0 and r["error"] > 174.0 for r in v["corners"])
    assert all(abs(c["area"] - 465.1) < 0.2 for c in v["extra"].values())
    assert max(row["area"] for row in saved["halving"].values()) < 0.0001
    assert saved["plan"] == d.PLAN


def test_bounds_use_shared_baseline():
    a, b = [-2.0, -1, 1, 3], [0.0, 0, 0, 0]
    w = 1.0
    differences = [
        np.mean(
            [
                abs(x + offset - u) - abs(y + offset - u)
                for x, y, u in zip(a, b, shifts, strict=True)
            ]
        )
        for offset in (-1, 0, 1)
        for shifts in itertools.product((-1, 1), repeat=4)
    ]
    assert v.bounds(a, b, [0] * 4, w) == pytest.approx(
        [min(differences), max(differences)]
    )


def test_median_cross_check_distinguishes_timing_and_error_metrics():
    result = v.evaluate()
    for key, y in result["pixel_minus_source"].items():
        assert max(map(abs, y)) < result["allowance"][key]
    a = result["source"]
    assert 210 not in a["times"] and 210 in result["line"]["times"]
    assert [x["peak_min"] for x in a["observed"].values()] == [120, 90]
    assert a["observed"]["combined"]["area"] == pytest.approx(349.5)
    assert a["bounds"]["absolute"][0] > 0.0
    assert (
        result["line"]["bounds"]["absolute"][0]
        < 0
        < result["line"]["bounds"]["absolute"][1]
    )
    for name in ("line", "source"):
        assert result[name]["bounds"]["effect"][1] < 0
        assert result[name]["bounds"]["change"][1] < 0
        assert result[name]["scenarios"]["appearance"]["increments"][-1] > 0
        z = result[name]["observed"]["combined"]["values"]
        assert z[-1] < z[0]
