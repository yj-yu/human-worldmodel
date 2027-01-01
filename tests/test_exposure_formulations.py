"""Checks on clinical study aggregates, with no FDA download required."""

import json
from dataclasses import replace

import numpy as np
import pytest

from tools.evidence import exposure_formulation_inputs as f
from tools.evidence import exposure_formulations as q
from tools.evidence import exposure_stack_fit as fit


def test_each_raster_uses_its_own_clock_and_calibration():
    assert len(f.ARMS) == 7
    for arm in f.ARMS.values():
        arm.check_clock()
        assert arm.read()[24] > 0
        assert arm.read() == arm.read((0, 0, 0, 0))
        with pytest.raises(ValueError, match="registered time"):
            replace(arm, x=tuple(x + 3 for x in arm.x)).check_clock()
        with pytest.raises(ValueError, match="displacement"):
            arm.read((1, 2, 3, 6))
    assert 4 not in f.ARMS["three10R"].read()
    assert f.ARMS["xr10"].read()[2] == pytest.approx(452 / 2.315 * 0.45091)
    assert f.ARMS["xr25"].mg == 25
    assert f.ARMS["three10T"].mg == 10
    red = f.ARMS["lina"]
    assert red.read()[2] == pytest.approx((1041 - 883) / 0.349 * 0.45091)
    shifted = red.read((1, -2, 2, 1))
    assert shifted[3] == red.read()[3]
    assert shifted[2] > red.read()[2]
    assert shifted[1] < red.read()[1]
    assert shifted[6] < red.read()[6]


def test_white_pixels_cannot_pass_registration():
    image = np.full((48, 48, 3), 255.0)
    for arm in f.ARMS.values():
        assert not f.visible(image, arm, 23, 24)
    image[20:29, 20:29] = [193, 73, 73]
    assert f.visible(image, f.ARMS["lina"], 24, 24)
    assert not f.visible(image, f.ARMS["xr10"], 24, 24)


def test_new_studies_keep_missing_inputs_outside_prediction_and_average_trials():
    trial = json.loads(fit.OUT.read_text())
    frozen = json.loads(q.OUT.read_text())
    for cut in (4, 2):
        report = q.battery(trial, cut, False)
        expected = frozen[str(cut)]
        assert not report["passes"] and not expected["passes"]
        assert ("three10R" in report["cases"]) == (cut == 2)
        assert ("1361.11" in report["ratios"]) == (cut == 2)
        assert len(report["cases"]) == 6 + (cut == 2)
        assert len(report["comparisons"]["primary"]["trials"]) == 2
        assert q.decision(report["comparisons"]["linagliptin"]["trials"]) is None
        for name, row in report["cases"].items():
            assert row["events"] == 1 and min(row["hours"]) > 4
            assert row["balance_error"] < 1e-6
            assert np.all(np.diff(row["urinary"]) > 0)
            assert row["urinary"][-1] < row["mg"]
            assert len(row["inputs"]) == 2 + (cut == 4)
            for key in q.NAMES:
                np.testing.assert_allclose(
                    row["forecast"][key],
                    expected["cases"][name]["forecast"][key],
                    rtol=1e-7,
                )
        data = report["comparisons"]["primary"]["mean"]
        assert data["blend"]["n"] == 14
        assert data["blend"]["normalized"] == pytest.approx(
            0.038646 if cut == 4 else 0.063008, abs=1e-6
        )
        assert data["blend"]["bias"] == pytest.approx(-data["blend"]["mae"])
        assert data["blend"]["factor"] > data["release"]["factor"]
        assert data["blend"]["inside"] == 14
        sensitivity = expected["sensitivity"]
        assert sensitivity["primary_bounds"]["normalized_vs_release"][0] > 0
        assert sensitivity["primary_joint_cases"] == (6561 if cut == 4 else 729)
        r = report["comparisons"]["geometric"]
        assert set(r["trials"]) == {"1361.3", "1361.11"}
        assert r["mean"]["regional"]["mae"] == pytest.approx(
            np.mean([v["regional"]["mae"] for v in r["trials"].values()])
        )
        pair = report["ratios"]["1361.3"]
        assert pair["factor"]["equal"] < pair["factor"]["blend"]
        assert pair["forecast"]["blend"][-1] < 1 < pair["ratio"][-1]


def test_replace_late_readings_does_not_move_the_forecast():
    trial = json.loads(fit.OUT.read_text())
    arm = f.ARMS["xr25"]
    for cut in (2, 4):
        alt = replace(
            arm,
            y=tuple(
                y - 10 if t > cut else y for t, y in zip(arm.t, arm.y, strict=True)
            ),
        )
        one, two = (q.evaluate(trial, g, cut) for g in (arm, alt))
        assert one["scores"] != two["scores"]
        for key in q.NAMES:
            np.testing.assert_array_equal(one["forecast"][key], two["forecast"][key])
        for key in ("urinary", "area", "weights"):
            np.testing.assert_array_equal(one[key], two[key])
        with pytest.raises(ValueError, match="Unmatched"):
            q.ratio(one, {**two, "study": "1276.28"})
