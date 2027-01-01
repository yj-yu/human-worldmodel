"""Second transfer checks must preserve a failed comparator and its units."""

import json
import math
from pathlib import Path

import numpy as np
import pytest

from tools.evidence import exposure_combination as read
from tools.evidence import exposure_comparison as score
from tools.evidence import exposure_fetch as fetch
from tools.evidence import exposure_marks as marks
from tools.evidence import exposure_repair as repair


def result():
    return json.loads(score.TARGET.read_text())


def test_held_arms_population_and_dose_units():
    data = result()
    assert data["fit"].startswith("16aead43")
    assert len(read.TRIALS) == 12
    urls = list(fetch.combination_requests())
    assert len({u for _, u, _ in urls}) == 15
    assert all(
        u.startswith("https://") and not Path(k).is_absolute() for k, u, _ in urls
    )
    assert "NCT02028767" not in data["arms"]
    assert len(data["arms"]) == 16
    assert sum(len(data["arms"]["NCT" + k]) for k in read.IR) == 21
    assert sum(len(data["arms"]["NCT" + k]) for k in read.XR) == 16
    assert all(r["meal"] is None for r in data["arms"]["NCT02102932"])
    assert data["arms"]["NCT02577315"][0]["mg"] == 25.0
    assert data["arms"]["NCT02577315"][0]["auc"] == pytest.approx(6280 * 0.45091)
    assert data["arms"]["NCT05083949"][1]["auc"] == pytest.approx(117.64 * 12.5)
    assert data["arms"]["NCT05083949"][0]["peak"] == pytest.approx(13.42 * 10.0)
    assert data["arms"]["NCT01811953"][4]["mg"] == 5.0
    assert data["arms"]["MX25"][0]["auc"] == 4368.04
    assert data["arms"]["MX_C"][0]["peak"] == 194.62
    assert data["metformin"]["MX_C"]["peak"] == 1681.17


def test_trial_weighting_and_absolute_errors():
    data = result()
    lock = repair.load()[0]
    for tests, ids, weights in [
        ("primary", read.STUDIES, [4.0, 1.0, 1.0, 1.0, 1.0]),
        ("immediate", ["NCT" + k for k in read.IR], None),
        ("extended", ["NCT" + k for k in read.XR], None),
    ]:
        rows = {k: data["arms"][k] for k in ids}
        for method in score.METHODS:
            for endpoint in ("auc", "peak"):
                logs = []
                for trials in rows.values():
                    logs.append(
                        np.mean(
                            [
                                abs(
                                    math.log(
                                        lock["arms"][r["meal"]]["per_mg"][method][
                                            endpoint
                                        ]
                                        * r["mg"]
                                        / r[endpoint]
                                    )
                                )
                                for r in trials
                            ]
                        )
                    )
                assert math.exp(np.average(logs, weights=weights)) == pytest.approx(
                    data["experiments"][tests][method][endpoint], abs=1e-7
                )
        checks = data["experiments"][tests]
        # A better peak than first exchange, worse than the simple rule.
        assert (
            checks["rule"]["peak"]
            < checks["summary"]["peak"]
            < checks["exchange"]["peak"]
        )
        assert checks["summary"]["auc"] > checks["exchange"]["auc"] + 0.02
    assert data["experiments"]["primary"]["summary"][
        "peak_given_auc_pct"
    ] == pytest.approx(3.38614237)
    trial = rows[ids[0]]
    assert score.endpoints(lock, {"trial": trial})["curve"]["peak"] == pytest.approx(
        score.endpoints(lock, {"trial": trial * 2})["curve"]["peak"]
    )


def test_graph_reading_blind_and_reference_sensitivities():
    r = result()
    assert sum(x["reference_points"] for x in r["times"].values()) == 76
    assert sum(x["early_points"] for x in r["times"].values()) == 17
    assert sum(x["log_points"] for x in r["times"].values()) == 68
    for i, k in enumerate(read.STUDIES):
        points = marks.decode(i)
        assert all(np.diff(points[:, 0]) > 0)
        assert np.all(points[:, 3:] >= 0)
        assert points.shape == (22 if i else 20, 5)
        area = r["test_areas"][k]
        assert area["linear"] > area["mixed"] > 0.0
        if i:
            # Published TEST AUC through last draw, not reference or AUC∞.
            assert area["linear"] == pytest.approx(
                [0.0, 602.45, 1624.79, 1733.41, 1651.53][i], rel=0.04
            )
        else:
            assert area["mixed"] == pytest.approx(4370.88, rel=0.01)
    for v in [*r["trajectories"].values(), r["equal_trial"]]:
        for s in ("early", "normalized"):
            assert v["curve"][s] > v["alternate"][s] > v["exchange"][s]


def test_registry_unit_and_identification_are_not_guessed():
    def entry(key, unit, value):
        return {
            "title": key + " for Empagliflozin",
            "unitOfMeasure": unit,
            "paramType": "GEOMETRIC_MEAN",
            "groups": [{"title": "arm", "id": "OG000"}],
            "classes": [
                {
                    "categories": [
                        {"measurements": [{"groupId": "OG000", "value": value}]}
                    ]
                }
            ],
        }

    spec = {"demo": (0, 1, "N", "R", [10.0])}
    trial = [entry("AUC0-infinity", "nmol*h/L", 2100.0), entry("Cmax", "nmol/L", 301.0)]
    assert read.registry({"demo": trial}, spec)["NCTdemo"][0]["peak"] == pytest.approx(
        301.0 * 0.45091
    )
    trial[1]["unitOfMeasure"] = "nmol"
    with pytest.raises(ValueError):
        read.registry({"demo": trial}, spec)
    trial[1]["unitOfMeasure"] = "nmol/L"
    trial[0]["title"] = "AUC0-infinity for Metformin"
    with pytest.raises(ValueError):
        read.registry({"demo": trial}, spec)
    trial[0]["title"] = "AUC0-infinity for Empagliflozin"
    trial[1]["groups"][0]["title"] = "second arm"
    with pytest.raises(ValueError):
        read.registry({"demo": trial}, spec)
