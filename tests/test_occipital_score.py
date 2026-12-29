"""Checks on the table of paired comparisons and sampling of readout error."""

import json
import numpy as np
import pytest
from tools.evidence import occipital as m, occipital_score as score


def test_reproducible_results_keep_both_visits_both_scales_and_all_readings():
    result = json.loads(score.RESULTS.read_text(encoding="utf8"))
    assert score.rounded(score.calculate()) == result
    target = json.loads(score.TARGETS.read_text(encoding="utf8"))
    for week in score.VISITS:
        aligned = score.visit_curves(target, week)
        assert set(aligned) == set(score.ALIGNMENTS)
        np.testing.assert_allclose(aligned["ordinal"][1:], aligned["ticks"][:-1])
        np.testing.assert_allclose(aligned["ticks"][1:], aligned["first"][1:])
        assert aligned["split"][0] == pytest.approx((aligned["ticks"][0] + aligned["first"][0]) / 2)
    for clock in m.CLOCKS:
        for align in score.ALIGNMENTS:
            for scale in m.SCALE:
                c = result["clock"][clock]["paired"][align][scale]
                values = c["visits"]
                assert set(values) == set(score.VISITS)
                for name in m.GRID:
                    a, b = [v[name] for v in values.values()]
                    assert c["mean"][name]["mae"] == pytest.approx((a["mae"] + b["mae"]) / 2, abs=2e-8)
                    for visit in (a, b):
                        assert abs(visit["bias"]) <= visit["mae"] + 1e-8
                        assert visit["mae"] == pytest.approx((visit["early"] + visit["late"]) / 2, abs=2e-8)
                assert c["contrast"] == pytest.approx(
                    c["mean"]["lag"]["mae"] - c["mean"]["instant"]["mae"], abs=2e-8
                )


def test_timing_and_scaling_change_the_comparison():
    result = json.loads(score.RESULTS.read_text(encoding="utf8"))
    windows = result["clock"]["windows"]
    assert windows["sameStudy"]["lean"]["lag"]["mae"] < windows["sameStudy"]["lean"]["instant"]["mae"]
    for k in ("obesity", "t2d"):
        assert windows["sameStudy"][k]["lag"]["mae"] > windows["sameStudy"][k]["instant"]["mae"]
    paired = windows["paired"]
    assert paired["ordinal"]["printed"]["contrast"] == pytest.approx(0.00379489)
    assert paired["ordinal"]["times10"]["contrast"] > 0
    assert result["clock"]["endpoints"]["paired"]["ordinal"]["times10"]["contrast"] < 0
    assert paired["ticks"]["times10"]["contrast"] > 0.09
    readings = result["digitization"]
    assert readings["draws"] == 1000
    for k in m.CLOCKS:
        for row in readings["results"][k]["contrasts"].values():
            for stats in row.values():
                assert 0 <= stats["belowZero"] <= 1 and stats["p025"] < stats["p975"]


def test_supplement_isolated_from_fitting_and_reused_controls():
    from tools.evidence import occipital_extra

    doc = occipital_extra.calculate()
    assert doc == json.loads(occipital_extra.OUT.read_text(encoding="utf8"))
    source = doc["source"]
    assert source["n"] == 14 and source["group"] == "type 1 diabetes"
    assert source["brainMin"] == source["plasmaMin"][1:]
    for values in doc["clocks"].values():
        assert values["lag"]["early"] < values["instant"]["early"]
        assert values["lag"]["late"] > values["instant"]["late"]
        for name in m.GRID:
            t = values[name]
            assert t["mae"] == pytest.approx(np.mean(np.abs(np.array(doc["change"]) - t["prediction"])))

def test_component_experiment_reproduces_the_locked_models_on_the_diagonal():
    from tools.evidence import occipital_components as components, occipital_extra

    experiment = components.calculate()
    assert experiment == json.loads(components.OUTPUT.read_text(encoding="utf8"))
    original = json.loads(score.RESULTS.read_text(encoding="utf8"))
    third = occipital_extra.calculate()
    for clock,groups in experiment["clock"].items():
        c = original["clock"][clock]
        for key in ("lean","obesity","t2d","t1d","week0","week12","week0Times10","week12Times10"):
            source = (third["clocks"][clock] if key=="t1d" else
                      c["paired"]["ticks"]["times10" if key.endswith("Times10") else "printed"]["visits"][key.removesuffix("Times10")] if key.startswith("week") else c["sameStudy"][key])
            for model in ("instant","lag"):
                for metric,value in groups[key][model+"_"+model].items():
                    assert value==pytest.approx(source[model][metric],abs=2e-8)
        for group in ("obesity","t2d","t1d"):
            row=groups[group]
            assert row["lag_instant"]["mae"]<row["instant_instant"]["mae"]
            assert row["lag_instant"]["late"]<row["lag_lag"]["late"]
