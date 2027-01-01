"""Verify the four rate endpoints without network, outcomes or user records at runtime."""

from __future__ import annotations

import json
from copy import deepcopy
from statistics import mean

import pytest

from tools.evidence import cohort_threshold_score as s


def fixture(k):
    spec = s.b.STUDIES[k]
    data = s.read()[k]
    group = s.prior.GROUPS[k]
    return {
        "type": "SECONDARY",
        "title": "Proportion with HbA1c <7.0%",
        "unitOfMeasure": data["unit"],
        "timeFrame": f"Week {spec.weeks}",
        "reportingStatus": "POSTED",
        "paramType": "NUMBER",
        "groups": [{"id": "x" + str(d), "title": v} for d, v in group.items()],
        "populationDescription": data["population"],
        "denoms": [
            {
                "units": "Participants",
                "counts": [
                    {"groupId": "x" + d, "value": str(x["n"])}
                    for d, x in reversed(list(data["arms"].items()))
                ],
            }
        ],
        "classes": [
            {
                "categories": [
                    {
                        "measurements": [
                            {"groupId": "x" + d, "value": x["printed"]}
                            for d, x in data["arms"].items()
                        ]
                    }
                ]
            }
        ],
    }


def test_counts_and_printed_rates_stay_distinct_and_use_their_own_denominators():
    obs = s.read()
    assert (
        sum(arm["n"] for record in obs.values() for arm in record["arms"].values())
        == 1770
    )
    for k in s.t.SELECT:
        record = s.extract(k, fixture(k))
        for d, x in record["arms"].items():
            assert x["fraction"] == obs[k]["arms"][d]["fraction"]
            assert x["n"] == obs[k]["arms"][d]["n"]
    counted = obs[s.COUNTS]["arms"]
    assert counted["0"]["fraction"] == 18 / 252
    assert counted["10"]["fraction"] == 79 / 256
    assert counted["25"]["fraction"] == 79 / 264
    assert obs["NCT03351478"]["arms"]["0"]["fraction"] == pytest.approx(0.156)
    assert obs["NCT01193218"]["arms"]["10"]["printed_95_percent"] == [12.0, 27.9]


def test_changed_metadata_or_impossible_measurements_stop_extraction():
    k = s.COUNTS
    case = fixture(k)
    for key, value in (
        ("unitOfMeasure", "percentage of participants"),
        ("timeFrame", "Week 24"),
        ("title", "HbA1c <=7%"),
        ("title", "HbA1c <6.5%"),
        ("type", "PRIMARY"),
        ("paramType", "MEAN"),
        ("populationDescription", ""),
        ("classes", case["classes"] * 2),
        ("denoms", case["denoms"] * 2),
        ("groups", case["groups"][:-1]),
    ):
        with pytest.raises(ValueError):
            s.extract(k, {**case, key: value})
    for value in ["1.0", "NaN", "-1", "253"]:
        x = deepcopy(case)
        x["classes"][0]["categories"][0]["measurements"][0]["value"] = value
        with pytest.raises(ValueError):
            s.extract(k, x)
    case["denoms"][0]["counts"][0]["value"] = "0"
    with pytest.raises(ValueError):
        s.extract(k, case)
    k = "NCT03351478"
    z = fixture(k)
    z["classes"][0]["categories"][0]["measurements"][0]["value"] = "101"
    with pytest.raises(ValueError):
        s.extract(k, z)


def test_every_method_and_omission_uses_the_study_as_the_unit():
    result = s.score(s.read())
    assert result == json.loads(s.OUT.read_bytes())
    primary = result["scenarios"]["primary"]
    assert not primary["decision"]["consistent"]
    assert result["max_gap_seed_change"] == pytest.approx(0.135189629)
    for m, entries in result["primary"].items():
        metrics = primary["summary"][m]
        per_study = {}
        absolute = []
        for k, x in entries.items():
            arms = result["observed"][k]["arms"]
            cases = x["contrasts"]
            for d, c in cases.items():
                assert c["observed"] == pytest.approx(
                    (arms[d]["fraction"] - arms["0"]["fraction"]) * 100
                )
                assert c["active"] - x["control"] == pytest.approx(c["error"], abs=2e-9)
            per_study[k] = mean(abs(c["error"]) for c in cases.values())
            absolute.append(
                mean([abs(x["control"]), *[abs(c["active"]) for c in cases.values()]])
            )
        assert mean(per_study.values()) == pytest.approx(
            metrics["contrast"]["mae"], abs=1e-8
        )
        assert mean(absolute) == pytest.approx(metrics["arms"]["mae"], abs=1e-8)
        for drop in entries:
            assert mean(y for k, y in per_study.items() if k != drop) == pytest.approx(
                metrics["drop_mae"][drop], abs=1e-8
            )
    for c in primary["decision"]["mae_change"].values():
        assert c["all"] < 0
        assert {k for k, x in c.items() if x > 0} == {"NCT03351478"}
    for key, mae in [("linked", 4.16921), ("mean", 4.54192), ("independent", 4.40097)]:
        assert primary["summary"][key]["contrast"]["mae"] == pytest.approx(
            mae, abs=1e-5
        )


def test_forecasts_are_locked_and_missing_outcomes_cannot_pass(monkeypatch, tmp_path):
    obs = s.read()
    obs.pop(s.COUNTS)
    with pytest.raises(ValueError):
        s.score(obs)
    f = tmp_path / "changed.json"
    f.write_bytes(s.t.OUT.read_bytes() + b" ")
    monkeypatch.setattr(s.t, "OUT", f)
    with pytest.raises(ValueError, match="predictions changed"):
        s.read()
