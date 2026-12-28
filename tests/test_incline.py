"""Test the locked incline comparison without needing the motion capture file."""

import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest

from tools.evidence import incline


def test_midpoint_templates_do_not_use_the_test_slope_or_the_test_person():
    x = np.random.default_rng(55).normal(size=(10, 3, 3, 5, 150))
    p = incline.forecasts(x)
    x[:, :, 1] += 200
    for key, values in incline.forecasts(x).items():
        np.testing.assert_array_equal(p[key], values)
    x[1] += 371
    out = incline.forecasts(x)
    for key in ("level", "midpoint"):
        np.testing.assert_array_equal(p[key][1], out[key][1])
    np.testing.assert_allclose(out["personal"][1], p["personal"][1] + 371)


def test_exact_angle_ramp_and_known_level_trace():
    x = np.broadcast_to(np.array([0.0, 5.0, 10.0])[None, None, :, None, None], (10, 3, 3, 5, 150)).copy()
    y = incline.score(x)
    for k in ("independent", "personal"):
        assert y[k]["Knee"]["prediction"] == 0
        assert y[k]["Knee"]["difference"] == -5
        assert y[k]["Knee"]["improved"] == 10
    x += np.arange(10)[:, None, None, None, None]
    y = incline.score(x)
    assert y["independent"]["Hip"]["prediction"] > 0
    assert y["personal"]["Hip"]["prediction"] == 0


def test_display_is_pooled_and_independent_of_the_frozen_scores():
    result = json.loads(incline.RESULT.read_text())
    assert result["people"] == 10 and sum(map(sum, result["strides"])) == 4291
    knee = result["tests"]["independent"]["Knee"]
    assert knee["improved"] == 8
    assert knee["interval"][1] < 0 and max(knee["by_speed"]) < 0
    data = json.loads(incline.ASSET.read_text().split("InclineData = ", 1)[1].split(";", 1)[0])
    assert len(data["groups"]) == 9
    assert sum(r["strides"] for r in data["groups"]) == 4291
    assert sum(10 - r["forcePeople"] for r in data["groups"]) == 3
    for i, r in enumerate(data["groups"]):
        assert r["degrees"] == incline.ANGLES[i % 3]
        assert r["speed"] == pytest.approx(list(incline.SPEEDS.values())[i // 3] * 3.6)
        series = np.asarray(r["series"])
        assert series.shape == (5, 100) and np.isfinite(series).all()
        assert np.max(abs(series[:, -1] - series[:, 0])) < 12


@pytest.mark.skipif(not shutil.which("node"), reason="Node required for the browser model")
def test_original_day_and_added_walks_share_one_schedule_and_sample_clock():
    subprocess.run(["node", str(Path(__file__).with_name("world_walk_day.cjs"))], check=True, timeout=90)


@pytest.mark.skipif(not shutil.which("node"), reason="Node required for the 3D rig")
def test_articulated_breaks_in_belt_and_world_coordinates():
    subprocess.run(
        ["node", str(Path(__file__).with_name("world_meal_breaks.cjs"))], check=True, timeout=120
    )
