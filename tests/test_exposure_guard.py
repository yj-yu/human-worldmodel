"""Unit-sum mixtures of physically coherent trajectories across publications."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_guard as a


def test_multipliers_preserve_availability_and_eventual_renal_share():
    assert len(a.GRID) == 48
    for g in (20.8, 100.0, 109.1):
        for _, v, _ in a.pool(g, 1):
            old = v.disposition()
            for key in a.GRID:
                new = a.adjust(v, key)
                d = new.disposition()
                assert old["availability"] == pytest.approx(d["availability"])
                assert old["urine"] == pytest.approx(d["urine"])
                assert old["auc"] == pytest.approx(key[0] * d["auc"])
                assert new.ps == pytest.approx(v.ps * key[2])
            with pytest.raises(ValueError):
                a.adjust(v, ("bad", 0, 0))
    with pytest.raises(ValueError):
        a.subset("guess")


def test_conditioning_and_holding_out_a_study_within_a_toy_grid():
    pytest.importorskip("scipy")
    trials = a.t.STUDIES
    rows = {}
    obs = {}
    for j, study in enumerate(trials[1:]):
        rows[j] = {
            "study": study,
            "through": 24,
            "early": {6: 2.0, 8: 2.0, 24: 2.0},
            "later": {36: 1.25, 48: 1.25},
            "measured": 1.0,
        }
        obs[j] = {}
        for key in a.GRID:
            c = np.full(len(a.CLOCK), 2.0)
            eligible = key == a.SLOW
            c[a.CLOCK.index(36) :] = 1.0 if eligible else 1.5
            obs[j][a.code(key)] = {"c": c, "area": 20.0 * key[0], "percent": 1.0}
    study = trials[0]
    model = a.train(rows, obs, study)
    assert study not in model["training"]
    weights = model["exchange"]["weights"]
    assert weights == pytest.approx({a.code(a.BASE): 0.5, a.code(a.SLOW): 0.5})
    # Completely missing hidden data and extreme observations in that
    # publication must give exactly the same training rows and weights.
    rows[999] = {
        "study": study,
        "through": 24,
        "early": {6: 99.0, 8: 300.0, 24: 400.0},
        "later": {36: 777.0},
        "measured": 0.0,
    }
    assert model == a.train(rows, obs, study)
    out = a.mix(obs[0], weights)
    assert out["c"][a.CLOCK.index(36)] == pytest.approx(1.25)
    with pytest.raises(ValueError):
        a.mix(obs[0], {a.code(a.BASE): 1.1, a.code(a.SLOW): -0.1})
    with pytest.raises(ValueError):
        a.train(rows, obs, study, study)
    with pytest.raises(ValueError):
        a.train(rows, obs, "fake")


def test_frozen_weights_for_additional_publications():
    frozen = json.loads(a.OUT.with_name("exposure_tail_test_weights.json").read_text())
    for key, method in frozen.items():
        assert method["first"][0] >= method["first"][1] - 1.0e-8
        assert method["recovery"][0] >= method["recovery"][1] - 1.0e-8
        v = method["weights"]
        assert min(v.values()) > 0 and sum(v.values()) == pytest.approx(1.0)
        assert set(v).issubset({a.code(x) for x in a.subset(key)})


def test_fitted_publication_weights_and_locked_transfer_agree():
    fit = json.loads(a.OUT.read_text())
    assert fit["plan"] == a.PLAN
    older = json.loads(a.t.OUT.read_text())
    frozen = json.loads(a.OUT.with_name("exposure_tail_test_weights.json").read_text())
    assert set(frozen) == {"exchange", "fixed_clearance"}
    for key, method in frozen.items():
        assert method == fit["pooled"][key]
    for omitted, model in fit["folds"].items():
        assert set(model["training"]) == set(a.t.STUDIES) - {omitted}
        for name in a.TRAINED:
            weights = model[name]["weights"]
            assert sum(weights.values()) == pytest.approx(1.0)
            assert min(weights.values()) > 0
            assert set(weights).issubset({a.code(x) for x in a.subset(name)})
        for other, info in fit["drop"][omitted]["folds"].items():
            assert other != omitted
            assert set(info["training"]) == set(a.t.STUDIES) - {omitted, other}
    assert len(fit["groups"]) == 17
    for k, v in fit["groups"].items():
        for method, ref in (("base", "base"), ("double", "exchange")):
            assert v["fit"][method]["later"] == pytest.approx(
                older["groups"][k]["fit"][ref]["later"]
            )


def test_internal_gains_do_not_mask_failures():
    for path in (a.OUT, a.OUT.with_name("exposure_guard_refined.json")):
        fit = json.loads(path.read_text())
        assert fit["plan"] == a.PLAN
        summaries = a.outcomes(fit["groups"], tuple(fit["overall"]))
        assert summaries["verdict"] == fit["verdict"]
        for method, v in fit["overall"].items():
            assert summaries["overall"][method] == pytest.approx(v, abs=1e-8)
        assert fit["verdict"]["passed"] and fit["verdict"]["wins"] == 4
        seman = fit["trials"]["Seman2013"]
        assert seman["exchange"]["mae"] > seman["base"]["mae"]
    trial = json.loads(a.OUT.read_text())
    k = trial["impaired"]
    assert k["exchange"]["recovery"] > k["base"]["recovery"]
    o = trial["overall"]
    assert o["fixed_clearance"]["mae"] < o["exchange"]["mae"]
    assert (
        trial["by_time"]["36"]["exchange"]["mae"]
        > trial["by_time"]["36"]["base"]["mae"]
    )
