"""Test study weighting, conditional contrasts and sensitivity to source ambiguity."""

from __future__ import annotations

import copy
import json
from dataclasses import replace

import numpy as np
import pytest

from tools.evidence import exposure_fetch as source
from tools.evidence import exposure_model as m
from tools.evidence import exposure_outcomes as raw
from tools.evidence import exposure_transfer as check


def result():
    data = json.loads(check.OUTPUT.read_text())
    assert data["fit"] == check.FIT
    return data


def test_metrics_rebuilt_from_trial_level_ratios():
    report = result()["primary"]
    scored = check.summary(report["arms"])
    for method, metrics in scored.items():
        for name, values in metrics.items():
            saved = report["scores"][method][name]
            assert values == pytest.approx(saved, abs=1e-6)
    assert scored["exchange"]["peak"]["n"] == 7
    assert scored["exchange"]["auc"]["n"] == 8
    assert "peak" not in report["arms"]["NCT01276301"]["exchange"]
    assert scored["exchange"]["auc"]["aafe"] < scored["rule"]["auc"]["aafe"]
    assert scored["exchange"]["peak"]["aafe"] > scored["rule"]["peak"]["aafe"]


def test_study_weighting_differs_from_pooling_ratios():
    entries = [("a", 1.0), ("b", 1.5), ("b", 2.0)]
    out = check.collapse({"test": entries})["test"]
    assert out["mape_pct"] == pytest.approx(37.5)
    assert out["aafe"] == pytest.approx(3**0.25)
    assert out["studies"] == 2 and out["contrasts"] == 3


def test_early_zero_counts_for_mae_without_forging_assay_limits():
    t = np.array([0.25, 0.5, 1.0, 4.0, 24.0])
    observed = np.array([1.0, 2.0, 4.0, 2.0, 1.0])
    fitted = observed.copy()
    fitted[0] = 0.0
    row = check.trace_scores(t, observed, fitted)
    assert row["log_mae"] == 0.0
    assert row["mae"] == pytest.approx(0.2)
    assert row["normalized"] == pytest.approx(0.05)
    fitted[1] = 0.0
    with pytest.raises(ValueError):
        check.trace_scores(t, observed, fitted)


def test_interaction_auc_input_blinds_peaks_and_aligns_regimens():
    data, models = m.load()
    pairs = result()["ddi"]["rows"]

    def mask(rows):
        return [
            {
                k: v
                for k, v in pair.items()
                if k in {"trial", "doses", "agent", "mg", "peak", "auc"}
            }
            for pair in rows
        ]

    pred = check.interaction(mask(pairs), models)
    alt = copy.deepcopy(mask(pairs))
    for v in alt:
        v["peak"] = [2.0, 1.9, 2.1]
    edited = check.interaction(alt, models)
    assert pred["all"] != edited["all"]
    for x, y in zip(pred["rows"], edited["rows"], strict=True):
        assert x["paths"] == y["paths"]
        for k, v in x["paths"].items():
            ref = models[k].fast
            mod = replace(ref, clearance=ref.clearance * v["clearance"])
            n = x["doses"]
            if n == 1:
                ratio = ref.clearance / mod.clearance
            else:
                ratio = mod.interval_auc(doses=n) / ref.interval_auc(doses=n)
            assert ratio == pytest.approx(x["auc"][0])
            assert v["peak"] == pytest.approx(
                mod.peak(doses=n)[1] / ref.peak(doses=n)[1]
            )
    assert pred["all"]["exchange"]["studies"] == 6
    assert pred["strict"]["exchange"]["studies"] == 5
    assert pred["strict"]["exchange"]["contrasts"] == 6
    assert (
        data["models"]["exchange"]["response"]
        == data["models"]["alternate"]["response"]
    )


def test_urinary_endpoint_units_and_two_negative_results():
    data, models = m.load()
    y = check.glucose_path(models["exchange"], [0.0, 1.0, 10.0], data["reference"], 72)
    assert y[0, 24 * m.STEPS - 1] == pytest.approx(data["reference"]["background24"])
    assert y[0, -1] == pytest.approx(data["reference"]["background72"])
    assert (np.diff(y, axis=1) >= 0).all()
    assert (np.diff(y, axis=0) >= 0).all()
    r = result()["glucose"]
    assert r["balanced"]["exchange"] < r["balanced"]["rule"]
    assert r["balanced"]["exchange"] > r["balanced"]["single"]
    assert r["egypt"]["exchange"]["mae"] == r["egypt"]["rule"]["mae"]
    assert r["egypt_interval_sum"]["exchange"]["mae"] > 50
    assert r["extended"]["error"] > 50


def test_finite_exposure_bounds_and_interaction_peak_time_invariance():
    _, models = m.load()
    for n in (1, 5):
        paths = check.conditional(models, 1.0, n)
        for a in paths.values():
            assert a["peak"] == pytest.approx(1.0)
            assert a["time_shift"] == pytest.approx(0.0, abs=1e-6)
    p = result()["ddi"]
    for f, limit in p["bounds"].items():
        share = models["exchange"].urine_oral / float(f)
        assert limit["auc_max"] == pytest.approx(1 / (1 - share))
    cap = p["bounds"]["0.75"]["auc_max"]
    assert {r["agent"] for r in p["rows"] if r["auc"][1] > cap} == {
        "gemfibrozil",
        "probenecid",
    }


def test_registry_units_and_contrast_direction_checked():
    row = {
        "unitOfMeasure": "nmol/L",
        "groups": [{"id": "b"}, {"id": "a"}],
        "classes": [
            {
                "categories": [
                    {
                        "measurements": [
                            {"groupId": "a", "value": "150"},
                            {"groupId": "b", "value": "100"},
                        ]
                    }
                ]
            }
        ],
        "analyses": [
            {
                "groupIds": ["a", "b"],
                "paramType": "Geometric mean ratio",
                "paramValue": "150",
                "ciPctValue": "90",
                "ciLowerLimit": "140",
                "ciUpperLimit": "160",
            }
        ],
    }
    np.testing.assert_array_equal(raw.values(row, "nmol/L"), [100, 150])
    np.testing.assert_allclose(raw.ratio(row, 1), [1.5, 1.4, 1.6])
    with pytest.raises(ValueError):
        raw.values(row, "nmol")
    row["groups"].reverse()
    with pytest.raises(ValueError):
        raw.ratio(row, 1)
    assert raw.number("76.2 ± 18.6") == 76.2
    with pytest.raises(ValueError):
        raw.number("BQL")


def test_public_inputs_reject_changed_identity_version_or_checkout():
    refs = list(source.requests())
    assert len({q[0] for q in refs}) == len(refs) == 20
    assert all(u.startswith("https://") for _, u, _ in refs)
    with pytest.raises(ValueError):
        source.check("fgJapan.pdf", b"wrong", source.JAPAN_SHA)
    with pytest.raises(ValueError):
        source.fetch(source.ROOT)
    row = {
        "protocolSection": {"identificationModule": {"nctId": "NCT01451775"}},
        "resultsSection": {"outcomeMeasuresModule": {"outcomeMeasures": [{}]}},
    }
    blob = json.dumps(row).encode()
    assert len(source.check("NCT01451775.json", blob, None)) == 64
    with pytest.raises(ValueError):
        source.check("NCT01111331.json", blob, None)
