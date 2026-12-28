"""Check the plotted-line transfer calculation with synthetic controls."""

from itertools import product
import json
from math import log, sqrt
from statistics import fmean
import numpy as np
import pytest

from tools.evidence import void_repeat as r
from tools.evidence import void_repeat_source as s


def trajectory(beta, ratios=(2,)):
    return np.array([[10 * ratio ** (1 - beta), 200 * ratio] for ratio in (1, *ratios)])


def test_training_lines_have_equal_weight_and_the_test_line_is_excluded():
    a, b = trajectory(0.2), trajectory(0.8, (2,) * 9)
    assert r.fit([a, b]) == pytest.approx(0.5)
    # In a two-line example each line receives the other line's exponent.
    checks = r.summarize([a, b])
    difference = 20 * (2**0.8 - 2**0.2)
    assert checks["mae_s"]["fit"] == pytest.approx(difference)
    assert checks["bias_s"]["fit"] == pytest.approx(0, abs=1e-11)
    assert checks["training_exponents"] == pytest.approx([0.2, 0.8])
    assert checks["mean_abs_log_ratio"]["fit"] == pytest.approx(0.6 * log(2))
    # A common, exactly generated power law should have zero error.
    for beta, key in [(0, "time"), (0.5, "root"), (1, "rate")]:
        lines = [trajectory(beta, (0.5, 3)), trajectory(beta, (0.6, 0.4, 0.85)), trajectory(beta, (0.75,))]
        report = r.summarize(lines)
        assert report["mae_s"][key] == pytest.approx(0)
        assert report["rate_mae_ml_s"]["fit"] == pytest.approx(0)


def test_delta_matches_direct_visit_by_visit_calculation():
    lines = [trajectory(-0.1, (0.4, 1.5, 0.3)), trajectory(0.8, (4,)), trajectory(0.45, (0.9, 2))]
    t = r.summarize(lines)
    diffs = []
    for line in lines:
        q0, v0 = line[0]
        diffs.append(fmean(abs(sqrt(v * v0) / q0 - v / q) - abs(v0 / q0 - v / q) for q, v in line[1:]))
    assert t["root_minus_time_s"] == pytest.approx(fmean(diffs))
    assert t["lines_improved"] == sum(d < 0 for d in diffs)
    assert t["lines"] == 3 and t["targets"] == 6
    assert t["omit_one_range_s"] == pytest.approx(
        [(sum(diffs) - max(diffs)) / 2, (sum(diffs) - min(diffs)) / 2]
    )


def test_volume_filter_never_moves_the_calibration():
    a = trajectory(0.1, (0.7, 0.8, 1.7))
    b = trajectory(0.2, (0.5, 0.4))
    c = trajectory(0.7, (1.2, 1.4, 2.5))
    c[0, 1] = 149
    kept = r.eligible([a, b, c], 150)
    assert len(kept) == 1
    np.testing.assert_equal(kept[0], a[[0, 2, 3]])
    assert r.study([a, b, c], s.SCALES["female"])["omitted"]
    assert r.study([a] * 4 + [c], s.SCALES["female"])["both_ge150"] == {"lines": 4, "omitted": True}
    for points in ([[0.0, 1], [2.0, 1]], [[1, 1]], [[2, 2], [1, float("inf")]], [-1, 2]):
        with pytest.raises(ValueError):
            r.validate(points)
    with pytest.raises(ValueError):
        r.fit([trajectory(0.5, (1,))])


def test_axes_and_independent_pixel_bounds_include_all_corners_and_midpoints():
    for group, axes in s.SCALES.items():
        xy = np.zeros((2, 2, 2))
        for k, axis in enumerate(axes):
            xy[:, k, 1] = axis[:2]
        np.testing.assert_allclose(s.convert(xy, group), np.array(axes)[:, 2:].T)
        step = np.array(list(map(s.scale, axes)))
        for beta in [-1, 0, 0.23, 0.5, 0.8, 1]:
            a = trajectory(beta, (0.38,))
            low, high = r.bound_line(a, step)
            for changes in product((-1, 0, 1), repeat=4):
                (q0, v0), (q, v) = a + step * np.array(changes).reshape(2, 2)
                diff = abs(sqrt(v * v0) / q0 - v / q) - abs(v0 / q0 - v / q)
                assert low - 1e-12 <= diff <= high + 1e-12
        with pytest.raises(ValueError):
            r.bound_line(trajectory(1), np.array([1.0, 200.0]))


def test_outputs_have_both_signs_and_no_trajectory_rows(tmp_path):
    data = json.loads(r.RESULTS.read_text())
    assert data["source"]["supplement_pdf_sha256"] == s.PAPER_SHA
    for group, n, m in (("female", 19, 38), ("male", 6, 15)):
        row = data[group]
        t = row["all"]
        assert (t["lines"], t["targets"]) == (n, m)
        assert row["second"]["targets"] == n
        assert len(row["grid_shifts"]) == 9
        assert row["grid_shifts"][4]["mae_s"] == t["mae_s"]
        assert set(t["mae_s"]) == set(r.METHODS)
        assert "sessions" not in t and "predictions" not in t
        assert t["root_minus_time_s"] == pytest.approx(t["mae_s"]["root"] - t["mae_s"]["time"])
    assert data["female"]["marker_outer_bounds_s"][1] < 0
    assert data["male"]["all"]["root_minus_time_s"] > 0
    assert data["male"]["both_ge150"]["omitted"]
    unknown = tmp_path / "unknown.zip"
    unknown.write_bytes(b"unverified")
    with pytest.raises(ValueError):
        s.images(unknown)
