"""Only aggregate numbers and the existing simulator are needed for CI."""

import json
import subprocess

import pytest

from tools.evidence import meal_stairs as m


def test_frozen_workloads_before_publication_outcome_readout():
    subprocess.run(
        ["node", m.HERE / "meal_stairs_prior.cjs", "--check", "--live"], check=True, timeout=60
    )
    report = m.build()
    for path, data in m.render(report).items():
        assert path.read_text(encoding="utf-8") == data
    assert m.tidy(report) == json.loads(m.REPORT.read_text())
    assert report["plan"] == m.PLAN
    main = report["variants"][0]
    assert main["spm"] == 100 and main["eating"] == 15
    assert main["glucose"]["mae"] == pytest.approx(8.704418)
    assert main["insulin"]["mae"] == pytest.approx(2.742969)
    assert len(report["variants"]) == 6
    for r in report["variants"]:
        assert r["glucose"]["pass"] and r["glucose"]["better"] == 3
        assert not r["insulin"]["pass"] and r["insulin"]["better"] == 2
        for k in m.SCALES:
            assert r[k]["roundingStable"]
            assert r[k]["maeRange"][0] < r[k]["mae"] < r[k]["maeRange"][1]


def test_reference_is_shared_and_absolute_glucose_direction_is_wrong():
    report = m.build()
    values = report["variants"][0]
    for k, study in report["study"].items():
        for i, (v, (a, b)) in enumerate(
            zip(study["absolute"], study["barRange"], strict=True)
        ):
            assert a < v < b
            if i != 0:
                x, y = study["differenceRange"][i - 1]
                r = study["printed"][i - 1]
                assert x <= r + 0.05 and y >= r - 0.05
                assert values[k]["forecast"][i - 1] == pytest.approx(
                    values["changes"][k][i] - values["changes"][k][0], abs=1.1e-6
                )
                if k == "glucose":
                    assert b < 0 < values["changes"][k][i]
    assert report["study"]["glucose"]["missing"] == 10
    assert report["study"]["insulin"]["missing"] == 7


def test_trial_preserves_the_primary_verdict_and_rejects_drift(tmp_path):
    assert m.metric([0, 0, 0], [-1, -2, -3])["pass"] is False
    assert not m.metric([-1, -2, -9], [-1, -2, -3])["pass"]
    with pytest.raises(ValueError):
        m.metric([0, 0, float("nan")], [0, 0, 0])
    with pytest.raises(ValueError):
        m.metric([0], [0, 0, 0])
    (tmp_path / "gr1.jpg").write_bytes(b"wrong")
    with pytest.raises(ValueError):
        m.locked(tmp_path, "gr1.jpg")
    prior = json.loads((m.HERE / "meal_stairs_prior.json").read_text())["variants"][0][
        "cells"
    ]
    prior[2]["glucose"] += 1
    with pytest.raises(ValueError):
        m.score(prior, "contrastG")
