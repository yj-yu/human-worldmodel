"""The arm reader and score must match the public forecast lock."""

import json
import math
from copy import deepcopy

import pytest

from tools.evidence import cohort_score as s


def test_all_comparisons_and_trial_balanced_metrics():
    frozen = s.locked()
    report = s.score(s.read())
    assert report == json.loads(s.OUT.read_bytes())
    assert report["passes"] and report["stable"] and report["advantage"]
    assert len(report["primary"]) == 10 and s.b.STEP not in report["primary"]
    assert sum(map(len, report["primary"].values())) == 17
    for label, scores in report["summary"].items():
        terms = []
        for k in s.b.PRIMARY:
            truth = report["observed"][k]["arms"]
            pred = frozen["studies"][k]["arms"]
            for m, arm in pred.items():
                contrast = truth[m]["change"] - truth["0"]["change"]
                err = arm["predicted"][label] - contrast
                assert report["primary"][k][m]["truth"] == pytest.approx(contrast)
                terms.append((err, 1 / len(pred) / 10))
        assert sum(abs(x) * wt for x, wt in terms) == pytest.approx(scores["mae"])
        assert sum(x * wt for x, wt in terms) == pytest.approx(scores["bias"])
        assert math.sqrt(sum(x * x * wt for x, wt in terms)) == pytest.approx(
            scores["rmse"]
        )
    assert report["summary"]["matched"]["mae"] == pytest.approx(0.18117334)
    assert report["bootstrap"]["figure"]["p025_p975"][1] > 0
    assert report["direct_check"] == {"count": 17, "largest_gap": 0.01}


def test_amendment_to_later_outcomes_cannot_train_early_offset():
    data = s.read()
    first = s.score(data)
    assert (
        first["calibration"]["after"]["mae"]
        > first["calibration"]["before"]["matched"]["mae"]
    )
    for k in s.b.PRIMARY[5:]:
        data[k]["arms"]["0"]["change"] += 1.0
    changed = s.score(data)
    assert changed["calibration"]["adjustment"] == first["calibration"]["adjustment"]
    assert changed["calibration"]["after"] != first["calibration"]["after"]
    assert changed["step"] == first["step"]


def test_stepped_protocol_units_and_discordant_two_amounts():
    z = s.score(s.read())
    assert z["step"]["truth"] == pytest.approx(-0.78)
    assert len(z["two_amounts"]) == 7
    assert z["two_amounts"]["NCT01734785"]["25-10"]["truth"] == pytest.approx(0.09)
    assert z["observed"]["NCT01370005"]["spread"] == "Standard Deviation"
    assert z["observed"]["NCT01306214"]["direct"]["10"]["level"] == 97.5
    assert z["observed"]["NCT03351478"]["direct"] == {}
    assert z["observed"]["NCT02453555"]["arms"]["0"]["title"].startswith("Linagliptin")


def test_malformed_arm_and_registry_data_fail():
    data = s.read()
    corrupted = deepcopy(data)
    corrupted["NCT01649297"]["arms"]["25"]["title"] = "Empa 12.5mg BID"
    with pytest.raises(ValueError, match="label"):
        s.score(corrupted)
    bad = {
        "type": "PRIMARY",
        "timeFrame": "16 weeks",
        "title": "HbA1c change",
        "unitOfMeasure": "mg/dL",
    }
    with pytest.raises(ValueError, match="field"):
        s.extract("NCT01649297", bad)
    del data[s.b.STEP]
    with pytest.raises(ValueError, match="Study set"):
        s.score(data)
