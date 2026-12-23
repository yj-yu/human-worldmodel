"""Independent geometry, time-integration and end-to-end transfer checks."""

import json
import shutil

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import bed_motion as bed
from tools.evidence import bed_render as render
from tools.evidence import bed_study as study


def test_shift_crossings_tails_and_equal_centroids():
    # Uniform: unequal duration at a common start. One CDF has a long tail.
    assert render.distances([0, 2], [0, 1], [0, 6], [0, 1]) == pytest.approx([2, 2])
    # The CDFs cross inside the central interval at t=2. Their centroids
    # coincide, while their W1 is 1/2. Each has one nonzero slope.
    args = ([0, 4], [0, 1], [0, 1, 3, 4], [0, 0, 1, 1])
    assert render.distances(*args) == pytest.approx([0.5, 0])
    assert render.distances(*args[2:], *args[:2]) == pytest.approx([0.5, 0])
    # Sign change at a common knot, plus sections of equal slope.
    assert render.distances([0, 2, 4], [0, 0.5, 1], *args[2:]) == pytest.approx(
        [0.5, 0]
    )
    assert render.distances(
        [0, 4], [0, 1], [0, 1, 2, 4], [0, 0.25, 0.5, 1]
    ) == pytest.approx([0, 0])


def test_w1_matches_time_spent_at_each_quantile():
    # Independently integrate inverse CDF differences by dense midpoint
    # quadrature, with unequal grids, slopes and end times.
    x = np.array([0, 0.6, 1.5, 3.3, 4.8])
    f = np.array([0, 0.02, 0.51, 0.54, 1])
    y = np.array([0, 0.4, 1, 2, 3.8])
    g = np.array([0, 0.05, 0.13, 0.86, 1])
    q = (np.arange(100000) + 0.5) / 100000
    delta = np.interp(q, f, x) - np.interp(q, g, y)
    assert render.distances(x, f, y, g) == pytest.approx(
        [np.mean(abs(delta)), abs(delta.mean())], abs=1e-8
    )


def test_great_circle_handles_rotation_axis_change_and_reversal():
    I = np.eye(3)
    R = np.array([[0.0, -1, 0], [1, 0, 0], [0, 0, 1]])
    S = np.diag([-1.0, 1, -1])
    frames = np.stack([I, R, R @ S, I])
    cdf, length = render.angles(frames)
    assert length == pytest.approx(2.5 * np.pi)
    assert cdf == pytest.approx([0, 0.2, 0.6, 1])
    assert render.angles(frames[::-1])[0] == pytest.approx(1 - cdf[::-1])
    assert render.angles((R @ frames) @ S)[0] == pytest.approx(cdf)
    with pytest.raises(ValueError, match="frame"):
        render.angles([I, -I])
    with pytest.raises(ValueError, match="path"):
        render.angles([I, I])


def test_repeat_weighting_and_revealing_duration():
    train = {(p, a): [(bed.TIMES, 2)] for p in [1, 2] for a in study.ACTIONS}
    models = study.clocks(train)
    test = [
        bed.Clip(p, a, np.ones((samples + 2, 3)))
        for a in study.ACTIONS
        for p, samples in ((5, 200), (6, 50), (6, 150))
    ]
    losses = render.score(models, test, False)
    assert losses["separate"].shape == (2, 2, 2)
    assert losses["linear"][:, 0, 0] == pytest.approx([1, 0.5])
    assert np.max(render.score(models, test, True)["separate"]) < 1e-12


def test_held_out_comparison_uses_revised_as_reference():
    data = json.loads(render.OUTPUT.read_text())
    typical = data["typical"]
    raw = typical["input_minus_others"]
    assert data["test"]["both"] == 9
    assert data["test"]["lie"]["bouts"] + data["test"]["sit"]["bouts"] == 36
    change = typical["revised_minus_direct"]["both_minus_baseline"]
    assert change["delta"] == pytest.approx(
        raw["revised"]["both"] - raw["direct"]["both"]
    )
    assert change["wins"] == 8
    assert change["interval"][1] < 0
    assert raw["pooled"]["both_minus_baseline"]["interval"][1] > 0
    for key in ["typical", "known"]:
        entries = data[key]["input_minus_others"]
        for k, r in entries.items():
            assert data[key]["centroid_s"][k]["both"] <= r["both"] + 1e-8
        shifts = data[key]["boundary"]
        assert len(shifts) == 9
        assert shifts[4]["w1_s"] == {k: v["both"] for k, v in entries.items()}
        assert all(d["w1_s"]["revised"] < d["w1_s"]["direct"] for d in shifts)


@pytest.mark.skipif(shutil.which("node") is None, reason="Node draws the scene")
def test_release_transform_remains_close_to_frozen_traces():
    models = {
        k: {"phase": {"separate": v["phase"]}, "seconds": {"separate": v["seconds"]}}
        for k, v in json.loads(
            bed.ASSET.read_text().split("BedMotion = ")[1].rstrip(";\n")
        ).items()
    }
    ref = json.loads(render.OUTPUT.read_text())["trunk"]
    for stage, row in render.render(models).items():
        for key in ["direct", "revised"]:
            metrics = row[key]
            assert metrics["phase_101"] == pytest.approx(
                ref[stage][key]["phase_101"], abs=2e-6
            )
            assert metrics["half_grid_max_pp"] < 0.003
        assert row["revised"]["max_pp"] < 0.45
        assert row["direct"]["mean_pp"] > 7
