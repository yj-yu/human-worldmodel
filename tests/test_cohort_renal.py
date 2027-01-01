"""No source files needed for the masked kidney-function experiment."""

from __future__ import annotations

import copy
import json

import numpy as np
import pytest

from tools.evidence import cohort_quantiles as q
from tools.evidence import cohort_renal_model as fit
from tools.evidence import cohort_renal_score as score

EXAMPLE = {
    "age": [38, 65],
    "female": [True, False],
    "duration": [3.0, 12.0],
    "height": [157.0, 168.0],
    "bmi": [23.0, 30.0],
    "a1c": [7.0, 8.0],
    "bun": [12.0, 25.0],
}


def test_frozen_fit_and_permitted_fields_only():
    score.verify()
    info = fit.model()["training"]
    assert info["cycles"] == ["G", "H", "I", "P"]
    assert info["n"] == 1598 and info["outside"] == 51
    assert info["effective_n"] == pytest.approx(674.84)
    assert set(EXAMPLE) == set(fit.FEATURES)

    class Restricted(dict):
        def __getitem__(self, k):
            assert k in EXAMPLE
            return super().__getitem__(k)

    got = score.predict(Restricted(EXAMPLE))
    assert tuple(got) == score.MODELS
    np.testing.assert_allclose(
        got["full"],
        [
            [85.987492, 113.00072736, 126.9252852],
            [48.23858181, 69.24648274, 93.86214609],
        ],
        atol=1e-6,
    )
    altered = dict(
        EXAMPLE,
        egfr=[99, 31],
        scr=[9, 1],
        group=[3, 4],
        effects=[12],
        fpg=[89, 110],
        fast=[5],
        weight=None,
    )
    for k, v in score.predict(altered).items():
        np.testing.assert_array_equal(v, got[k])
    np.testing.assert_array_equal(
        fit.raw({"age": [38, 65], "female": [True, False]}, "demographic"),
        got["demographic"],
    )
    changed = score.predict(dict(EXAMPLE, bun=[24.0, 15.0]))
    for k, v in got.items():
        if k in ("bun", "full"):
            assert changed[k][0, 1] < v[0, 1] and changed[k][1, 1] > v[1, 1]
        else:
            np.testing.assert_array_equal(changed[k], v)
    # An unsupported value must remain visible before any drug simulation.
    very_high = fit.quantiles(dict(EXAMPLE, bun=[12.0, 70.0]))
    assert very_high[1, 0] < 30
    assert np.all(np.diff(very_high, axis=1) >= 0)


@pytest.mark.parametrize(
    "key,value",
    [
        ("age", [18, 65]),
        ("age", [21.1, 65.0]),
        ("age", [True, False]),
        ("duration", [19, 1]),
        ("duration", [0, -1]),
        ("a1c", [11.0, 8.0]),
        ("height", [180]),
        ("bmi", ["28", "30"]),
        ("female", [1, 0]),
        ("bun", [0.0, 11.0]),
        ("bun", ["5", "7"]),
        ("bun", [np.nan, 25]),
        ("bun", [[14], [21]]),
        ("bun", False),
        ("bun", [np.inf, 19.0]),
        ("bun", [24]),
        ("bun", [-12.0, 18.0]),
    ],
)
def test_invalid_inputs(key, value):
    with pytest.raises(ValueError):
        fit.raw(dict(EXAMPLE, **{key: value}))


def test_study_decision_cannot_trade_a_period_or_loss_for_another():
    baseline = {"mae": 1.2, "mql": 0.72}
    scores = {
        "full": {"coverage": 0.8, "mae": 1.1, "mql": 0.69},
        "demographic": baseline.copy(),
        "profile": baseline.copy(),
    }
    result = {k: {"weighted": {"scores": copy.deepcopy(scores)}} for k in score.PERIODS}
    assert score.qualifies(result)
    for era in score.PERIODS:
        full = result[era]["weighted"]["scores"]["full"]
        for value in (0.7, 0.9):
            full["coverage"] = value
            assert score.qualifies(result)
        for value in (0.699, 0.901):
            full["coverage"] = value
            assert not score.qualifies(result)
        full["coverage"] = 0.8
        for m in score.PRIMARY:
            for k in ("profile", "demographic"):
                result[era]["weighted"]["scores"][k][m] = full[m]
                assert not score.qualifies(result)
                result[era]["weighted"]["scores"][k][m] = baseline[m]
    assert score.qualifies(result)


def test_assay_units_and_boundaries():
    pytest.importorskip("pandas")
    from tools.evidence import cohort_survey as survey

    for era in ("E", "F", "G", "H", "I"):
        assert survey.bun_bridge(era, 20) == pytest.approx(19.5356)
    assert survey.bun_bridge("P", 20) == 20
    assert survey.bun_bridge("L", 20) == pytest.approx(20.51386)
    with pytest.raises(ValueError):
        survey.bun_bridge("A", 20)
    y = np.array([15.0, 30.0, 135.0, 150.0])
    losses = q.losses(y, np.repeat(y[:, None], 3, axis=1), fit.BOUNDS)
    summary = q.metrics(y, {"full": losses}, np.ones(len(y)), fit.BOUNDS)
    assert summary["outside"] == 2 and summary["share_outside"] == 0.5
    assert summary["scores"]["full"]["scenario_outside"] == 0.5


def test_synthetic_scores_suppress_small_and_low_effective_subgroups():
    pd = pytest.importorskip("pandas")
    pytest.importorskip("scipy")
    toy = pd.DataFrame({k: np.repeat(v, 48) for k, v in EXAMPLE.items()})
    toy["group"] = np.repeat([0, 1, 2], [14, 34, 48])
    toy["egfr"] = np.resize([12, 55, 78, 139], len(toy))
    toy["main"] = 1.0
    toy.loc[15, "main"] = 50.0
    toy["cycle"] = "L"
    toy["stratum"] = np.arange(len(toy)) // 2
    toy["psu"] = 1 + np.arange(len(toy)) % 2
    units = toy[["cycle", "stratum", "psu"]]
    public = score.block(toy, units, 0, later=True)
    assert public["weighted"]["n"] == 96 and public["weighted"]["outside"] == 48
    groups = public["groups"]
    assert "black" in groups and "M" in groups
    assert not {"white", "hispanic", "F"} & set(groups)
    assert not set(score.g.GROUPS) & set(
        score.block(toy, units, 0, later=False)["groups"]
    )

    # No row arrays or sampling keys escape.
    def check(entry):
        for k, v in entry.items():
            assert k not in ("stratum", "psu", "scr", "egfr", "SEQN", "age")
            if isinstance(v, dict):
                check(v)
            else:
                assert isinstance(v, (int, float))

    check(json.loads(json.dumps(public, allow_nan=False)))
