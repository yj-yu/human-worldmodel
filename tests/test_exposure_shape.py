"""Curvature, visit firewalls and the failure to transfer in both directions."""

import json

import numpy as np
import pytest

from human_worldmodel.biology.glycosuria import GradedRecovery, graded_recovery
from tools.evidence import exposure_drift as u
from tools.evidence import exposure_shape as s

d = s.d


def test_inhibited_recovery_slope_and_limits():
    for h in (0, 0.01, 0.5, 0.99, 1.0):
        for b in (0.0, 1e-12, 0.03, 1.0, 3.0, 4.0):
            values = [graded_recovery(x, 103.0, h, b) for x in range(1001)]
            assert min(values) >= 0.0
            assert max(np.diff(values)) <= 1.0 + 1e-11
            assert min(np.diff(values)) >= -1e-11
            assert values[103] == pytest.approx(103.0 * (1 - h))
            if b < 1e-10:
                np.testing.assert_allclose(
                    values, np.arange(1001) * (1.0 - h), atol=1e-8
                )
    for x in (-1, 5, True, float("inf")):
        with pytest.raises(ValueError):
            graded_recovery(150.0, 103.0, 0.55, x)


def test_preserve_previously_anchored_curve_and_zero_limit():
    main = s.c.setup()[1][0]
    for power in (0.0, 0.03, 0.5, 4.0):
        rule = GradedRecovery(main, power)
        for drug in (0.0, 1.0, 20.0, 200.0, 900.0):
            assert rule.glucose(drug, main.reference, 100.0) == pytest.approx(
                main.glucose(drug, main.reference, 100.0)
            )
            for g in (0, 50, 200, 300, 955):
                r = rule.glucose(drug, g, 135.0)
                assert r["filtered"] == pytest.approx(r["excreted"] + r["recovered"])
                if power == 0.0:
                    assert r == pytest.approx(s.c.rates("fraction", drug, g, 135.0))


def test_figure_visit_roles_and_unchanged_estimates():
    ref = json.loads(s.OUT.read_text())
    assert ref["plan"] == d.PLAN and ref["figure_sha256"] == d.IMAGE
    assert 1.5 / d.SCALE["no_diabetes"] == pytest.approx(0.9)
    assert 1.5 / d.SCALE["T2D"] == 0.75
    for t in d.VISITS:
        for k, r in d.readings(t).items():
            assert len(r) == 9 and min(r) >= 0 and max(r) <= 100
            assert r == pytest.approx(ref["observed"][t][k])
    assert ref["learner"]["fits"]["graded"]["power"] == pytest.approx(0.03)
    paths = s.forecasts(ref["learner"], d.readings("hours48"))
    final = s.assess(paths, d.readings("day14"))
    assert not final["pass"] and final["blocked_even_at_best_bounds"]
    assert final["pooled"] == pytest.approx(ref["temporal"]["pooled"], abs=1e-5)
    assert max(final["group"]["T2D"]["graded"]["error"]) < 0
    assert final["group"]["no_diabetes"]["hold"]["change"][0] > 0
    for mode in ["fixed_t0", "group_t0"]:
        replay = s.replay(ref["learner"], mode == "group_t0")
        assert not replay["compare"]["pass"]
        assert replay["score"] == pytest.approx(ref[mode]["score"], abs=1e-5)
    assert ref["group_t0"]["score"]["pooled"] < 10
    assert ref["group_t0"]["compare"]["delta_mae"]["total"] > 0.5


def test_both_directions_are_reported():
    ref = json.loads(u.OUT.read_text())
    assert ref["plan"] == u.PLAN
    assert (
        not ref["passed"]
        and not ref["beats_simple_each"]
        and not ref["beats_simple_pooled"]
    )
    for k, row in ref["outcomes"].items():
        assert row["update"]["target"] == k != row["update"]["source"]
        assert not row["update"]["clipped"]
        a = row["audit"]
        assert len(a["omit_mae"]) == 9 and len(a["shift_mae"]) == 2
        assert a["scores"]["updated"]["bounds"] == [0.0, 0.0]
        assert a["scores"]["constant"]["bounds"][0] > 0
        if k == "T2D":
            assert max(a["omit_mae"]) < a["scores"]["graded"]["mae"]
        else:
            assert min(a["omit_mae"]) > a["scores"]["graded"]["mae"]


def test_learning_and_out_of_group_firewall(monkeypatch):
    pytest.importorskip("scipy")
    original = json.loads(s.OUT.read_text())
    reference = json.loads(u.OUT.read_text())
    pre = d.readings("baseline")
    early = d.readings("hours48")
    target = d.readings("day14")
    monkeypatch.setattr(d, "readings", lambda _: pytest.fail("Unexpected data lookup"))
    learned = s.learn(pre, early)
    assert learned["baseline"] == pytest.approx(
        original["learner"]["baseline"], abs=1e-4
    )
    for name, a in learned["fits"].items():
        assert a["optimization"]["delta_sse"] < 1e-6
        assert a["inhibition"] == pytest.approx(
            original["learner"]["fits"][name]["inhibition"], abs=1e-5
        )
    for donor in d.GROUPS:
        forecast = u.predict(learned, early, donor, target[donor])
        group = forecast["update"]["target"]
        assert group != donor
        y = reference["outcomes"][group]
        np.testing.assert_allclose(
            forecast["curves"]["updated"], y["curves"]["updated"], atol=1e-4
        )
        for key, v in u.audit(learned, forecast, target[group])["scores"].items():
            assert v["mae"] == pytest.approx(y["audit"]["scores"][key]["mae"], abs=1e-4)
    with pytest.raises(ValueError):
        u.single(learned, "T2D", target["T2D"], -1)
