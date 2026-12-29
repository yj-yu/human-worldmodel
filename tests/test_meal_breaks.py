"""Paired, participant-level checks using fictitious records only."""

import json
import math
import shutil

import numpy as np
import pytest

from tools.evidence import meal_breaks as mb


def cohort():
    return [
        dict(
            id=i,
            intervention=arm,
            order=(i + arm) % 3 + 1,
            age=21 + i,
            height=175,
            mass=62,
            weight=68 + i,
            total_counts=900 + i,
            total_auc=(11 + i) * (1 + arm / 100),
            insulin_auc=(21 + i) * (1 - arm / 10),
        )
        for i in range(5, 0, -1)
        for arm in (1, 2, 0)
    ]


def test_link_requires_all_arms_and_shared_covariates():
    rows = cohort()
    pairs = mb.link(rows, expected=5)
    assert pairs[0]["profile"] == {"age": 22, "height": 175, "mass": 69}
    assert "id" not in pairs[0]
    assert [p["early"] for p in pairs] == [True, True, False, True, True]
    for bad in [
        rows[:-1],
        rows + [rows[0]],
        [{**rows[0], "weight": 80}, *rows[1:]],
        [{**rows[0], "order": rows[1]["order"]}, *rows[1:]],
    ]:
        with pytest.raises(ValueError):
            mb.link(bad, expected=5)
    with pytest.raises(ValueError, match="condition codes"):
        mb.scale_check(pairs)


def test_all_bootstrap_copies_leave_together_and_scores_are_paired():
    y = np.array([-9, 0, 6, 11], dtype=float)
    m = np.array([1, 3, 4, -7], dtype=float)
    w = np.array([[2, 0, 1, 1], [0, 2, 0, 2], [1, 1, 1, 1]])
    out = mb.estimate(y, m, w)
    for r, row in enumerate(w):
        indices = np.repeat(np.arange(4), row)

        def error(model):
            errors = []
            for i in indices:
                other = indices[indices != i]
                errors.append(abs(y[i] - model[i] - np.mean((y - model)[other])))
            return np.mean(errors)

        assert out["calibrated_minus_mean"][r] == pytest.approx(error(m) - error(m * 0))
    np.testing.assert_allclose(mb.estimate(y, m + 75, w)["calibrated_mae"], out["calibrated_mae"])
    assert np.all(mb.estimate(y, m * 0, w)["calibrated_minus_mean"] == 0)
    with pytest.raises(ValueError):
        mb.estimate(y, m, np.array([[4, 0, 0, 0]]))
    ww = mb.weights(2, 20)
    assert ww.shape == (20, 2) and (ww == 1).all()


def test_exact_personal_effects_and_unit_invariance():
    y = np.array([2, 5, 8, 12, -10], dtype=float)
    r = mb.report(y, np.array([True, True, False, False, False]), {"primary": y}, reps=90)
    assert r["metrics"]["calibrated_mae"] == [0, 0, 0]
    assert r["metrics"]["calibrated_minus_mean"][0] < 0
    assert r["metrics"]["observed_percent"][0] == pytest.approx(100 * math.expm1(y.mean() / 100))
    draws = np.array([[[2.0, 4.0, 6.0], [1.0, 2.0, 3.0]]])
    assert mb.integrated([0, 1, 2], draws * 42, "linear")[0] == pytest.approx(100 * math.log(0.5))


@pytest.mark.skipif(not shutil.which("node"), reason="Browser model requires node")
def test_browser_forecasts_are_blind_to_held_outcomes_and_repeatable(monkeypatch):
    pairs = mb.link(cohort(), expected=5)
    first = mb.simulate(pairs)
    assert first["engine"] == json.loads(mb.RESULT.read_text())["engine"]
    pairs[1]["insulin"][2] = 0
    pairs[2]["glucose"][0] = float("nan")
    pairs[4]["glucose"][1] = None
    assert first == mb.simulate(pairs)
    # The full reproduction adds SciPy spline checks. CI uses only the linear rule.
    integrate = mb.integrated
    monkeypatch.setattr(mb, "integrated", lambda grid, values, kind: integrate(grid, values, "linear"))
    for endpoint, ratio in (("glucose", 1.02), ("insulin", 0.8)):
        y, early, choices = mb.contrasts(pairs, first, endpoint)
        np.testing.assert_allclose(y, np.repeat(100 * np.log(ratio), 4))
        assert len(early) == 4
        assert len(choices) == 12
        assert np.all(choices["primary"] < 0)
        assert np.all(choices["primary"] < choices["level"])
    assert first["grid"] == mb.DRAWS


def test_checked_in_summary_has_aggregates_only():
    result = json.loads(mb.RESULT.read_text())
    assert result["people"] == 18 and result["replicates"] == 20_000
    for key, data in result["endpoints"].items():
        assert data["n"] == 18 and data["excluded"] == 0
        assert data["order"]["breaks_first"]["n"] == 8
        assert data["order"]["sitting_first"]["n"] == 10
        vals = data["metrics"]
        assert vals["calibrated_minus_mean"][1] < 0 < vals["calibrated_minus_mean"][2]
        assert vals["model_percent"][0] == pytest.approx(mb.percent(vals["model"][0]), abs=1e-7)
        assert (vals["observed_percent"][2] < 0) == (key == "insulin")
        assert len(data["checks"]) == 12
        assert data["checks"]["primary"]["calibrated_minus_mean"] == vals["calibrated_minus_mean"][0]

    def inspect(obj):
        if isinstance(obj, dict):
            assert not {"id", "predictions", "profile", "sample", "participants", "raw"}.intersection(obj)
            for v in obj.values():
                inspect(v)
        if isinstance(obj, list):
            assert len(obj) <= len(mb.DRAWS)
            for v in obj:
                inspect(v)

    inspect(result)
