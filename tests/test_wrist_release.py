"""Check the identity, composition and direction of the published wrist experiment."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import pytest

from tools.evidence import wrist_assets as a

HERE = Path(__file__).resolve().parents[1] / "tools/evidence"


def test_external_forecasts_match_the_immutable_fit_and_scoring_order():
    group = a.stored()
    assert group["sha256"] == {
        "fit": "eab8f230562094fa45afb95258ce2269c56f844f2c1e21b3f3d77e357a0b046e",
        "fits": "fb45a83b2d3ee1389a27fbc953446de36a023efdf787ca2456b7980d317f41ba",
        "results": "e3364e6364b7de27bf937b75585c0f356a9c52afae22eebd24e911c15552274e",
    }
    assert a.render() == a.DEST.read_text()
    assert (
        hashlib.sha256(a.render().encode()).hexdigest()
        == "c8fe7eb534675534ae608dcb2b729d9db9da22a76f110287af69992adb81110a"
    )
    assert group["model"]["fit"]["n"] == 8628
    assert group["model"]["features"][-2:] == ["diary_known", "dose_known"]
    assert len(group["model"]["features"]) == 18
    assert group["model"]["hidden"] == 24
    assert group["model"]["horizon"] == group["model"]["history"] == 12
    data = json.loads((HERE / "wrist_results.json").read_bytes())
    assert data["exam"]["quality"]["quality"]["sessions"] == 30
    for key, expected in zip(("15", "30", "60"), (358, 328, 268), strict=True):
        result = group["scores"]["exam"]["pulse"][key]
        assert (result["n"], result["sessions"], result["origins"]) == (
            10,
            30,
            expected,
        )
    primary = group["scores"]["exam"]["pulse"]["15"]
    assert primary["signals"] == ["pulse", "temperature", "conductance"]
    assert primary["contrasts"]["skin-masked"]["fixed_95"] == [-0.41396858, 0.84763427]
    assert primary["contrasts"]["skin-masked"]["better"] == 3
    assert primary["contrasts"]["temperature-masked"]["better"] == 10
    assert primary["contrasts"]["eda-masked"]["better"] == 1
    assert (
        primary["mae"]["masked"][0]
        < primary["mae"]["skin"][0]
        < primary["mae"]["last"][0]
    )


def test_all_disclosed_deltas_are_person_weighted_paired_error_changes():
    for cohorts in a.stored()["scores"].values():
        for horizons in cohorts.values():
            for r in horizons.values():
                assert set(r) == {
                    "n",
                    "sessions",
                    "origins",
                    "mae",
                    "projected",
                    "signals",
                    "contrasts",
                }
                assert r["n"] <= r["sessions"] <= r["origins"]
                for lhs_rhs, value in r["contrasts"].items():
                    lhs, rhs = lhs_rhs.split("-")
                    delta = r["mae"][lhs][0] - r["mae"][rhs][0]
                    assert value["difference"] == pytest.approx(delta, abs=2.0e-8)
                    assert value["forecast_displacement"] >= abs(delta) - 2.0e-8
                    assert value["better"] + value["ties"] <= r["n"]
                    assert value["omit_one"][0] <= delta <= value["omit_one"][1]
    meal = a.stored()["scores"]["duke"]["meal"]
    assert meal["15"]["contrasts"]["both-skin"]["difference"] > 0
    assert meal["60"]["contrasts"]["both-skin"]["difference"] < 0
