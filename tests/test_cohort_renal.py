"""No source files needed for the masked kidney-function experiment."""

from __future__ import annotations

import copy
import json

import numpy as np
import pytest

from human_worldmodel.trials import renal as fit
from tools.evidence import cohort_quantiles as q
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


def test_two_period_scores_are_complete_and_nonidentifying():
    from hashlib import sha256

    assert (
        sha256(score.OUT.read_bytes()).hexdigest()
        == "32053588e3829c6366a74cfd7d02745170acf45b69b2f273860f953fc666f1f1"
    )
    data = score.read()
    assert data["qualifies"] is True
    for era, block in data["evaluations"].items():
        earlier = era == "earlier"
        w = block["weighted"]
        n, excluded, df = (619, 15, 32) if earlier else (392, 9, 15)
        assert block["missing_bun"] == 0 and w["n"] == n and w["outside"] == excluded
        assert block["unbridged"]["n"] == n
        assert tuple(w["scores"]) == score.MODELS
        assert set(block["comparisons"]) == {a + "-" + b for a, b in score.PAIRED}
        for v in w["scores"].values():
            assert 0 < abs(v["bias"]) <= v["mae"] <= v["rmse"]
            assert 3 * v["mql"] == pytest.approx(
                0.5 * v["mae"] + 0.1 * v["interval_score"], abs=3e-7
            )
            assert v["lower_miss"] + v["upper_miss"] + v["coverage"] == pytest.approx(
                1.0, abs=2e-7
            )
        for left, right in score.PAIRED:
            for metric, d in block["comparisons"][left + "-" + right].items():
                expected = w["scores"][left][metric] - w["scores"][right][metric]
                assert d["delta"] == pytest.approx(expected, abs=2e-7)
                assert d["df"] == df and d["lo"] < d["delta"] < d["hi"]
                if right != "bun":
                    assert d["hi"] < 0
        assert (block["comparisons"]["full-bun"]["mql"]["delta"] < 0) == earlier
        for group in block["groups"].values():
            assert set(group) == {"n", "effective", "scores"}
            assert group["n"] >= 30 and 20 <= group["effective"] <= group["n"]
        low = block["groups"]["below_60"]["scores"]["full"]
        assert low["coverage"] < 0.65 and low["bias"] > 16.0
        if earlier:
            assert not set(score.g.GROUPS).intersection(block["groups"])
        else:
            assert "asian" not in block["groups"]
            assert block["groups"]["black"]["scores"]["full"]["bias"] > 8.0
            assert block["groups"]["hispanic"]["scores"]["full"]["bias"] < -7.0


def test_scenarios_omit_original_assay_and_never_clip_or_fill_unsupported_values():
    from human_worldmodel.trials import generator, variation

    q0 = generator.generate(n=1, seed=1245)

    class Protected(dict):
        def __getitem__(self, k):
            assert k not in ("egfr", "group", "creatinine", "scr")
            return super().__getitem__(k)

    profile = Protected(q0)
    example = variation.renal_scenarios(profile, 15)
    assert [v["egfr"] for v in example] == pytest.approx(
        [65.896, 89.132, 100.297], abs=0.001
    )
    assert [v["response"]["auc"] for v in example] == pytest.approx(
        [1918.432, 1734.859, 1668.002], abs=0.001
    )
    for row in example:
        assert row["response"]["cl"] * row["response"]["auc"] == pytest.approx(10000)
    weak = variation.renal_scenarios(profile, 40)
    assert (
        weak[0]["egfr"] == pytest.approx(28.217, abs=0.001)
        and weak[0]["response"] is None
    )
    assert weak[1]["response"] is not None and weak[2]["response"] is not None
    for item in [True, 0, 1.99, 75.1, float("nan"), float("inf"), "13"]:
        with pytest.raises(ValueError):
            variation.renal_scenarios(profile, item)
    assert q0["egfr"][0] == pytest.approx(99.91535, abs=1e-5)
    assert variation.renal_scenarios(profile, 15) == example


def test_linked_auc_calculation_preserves_support_and_group_suppression():
    from hashlib import sha256

    from tools.evidence import cohort_renal_impact as d

    assert (
        sha256(d.OUT.read_bytes()).hexdigest()
        == "142d1a11cb2104634b3a66587a169dc5e3854b35bed9652c91d2fa838f2a9fd3"
    )
    data = d.read()
    assert len(data["training"]) == len(data["lower"]) == 6
    for era, n, fast, bands in (("later", 382, 201, 4), ("earlier", 602, 269, 4)):
        cells = data[era]["bands"]
        assert (
            len(cells) == 6
            and cells[-1] is None
            and sum(x is not None for x in cells) == bands
        )
        for cell in cells:
            if cell:
                assert cell["n"] >= 30 and cell["effective"] >= 20
        result = data[era]["propagation"]
        auc = result["auc_relative_percent"]
        assert auc["n"] == n and 4 < auc["full"]["mae"] < 5
        assert sum(v["n"] for v in result["by_reference"].values()) == n
        assert result["by_reference"]["below_60"]["full"]["bias"] < -8
        for report in (auc, *result["fasting_difference"].values()):
            assert report["paired"]["hi"] < 0
            assert report["full"]["mae"] - report["profile"]["mae"] == pytest.approx(
                report["paired"]["delta"], abs=2e-7
            )
        assert result["fasting_difference"]["delta_a1c"]["n"] == fast


def test_known_filtration_change_matches_closed_form_exposure_ratio():
    from human_worldmodel.trials import response

    for bmi in (21.0, 37.0):
        true = response.profile(bmi=bmi, age=68, egfr=42)
        estimated = response.profile(bmi=bmi, age=68, egfr=76)
        for mg in (10, 25):
            a, b = (
                response.area(response.parameters(profile), mg)
                for profile in (true, estimated)
            )
            assert b[0] / a[0] == pytest.approx((42 / 76) ** 0.333)
