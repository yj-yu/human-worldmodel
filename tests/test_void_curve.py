"""Offline checks using constructed data and the derived Fig. 5 summaries."""

import json
import math
from statistics import fmean, median

import numpy as np
import pytest

from tools.evidence import void_curve as c
from tools.evidence import void_curve_source as s


def test_ramp_pause_and_monotone_reading():
    np.testing.assert_allclose(c.integrate([0, 2, 2, 0]), [0, 1, 3, 4])
    assert c.crossing(np.array([0, 2, 2, 4]), 2) == 1
    assert c.crossing(np.array([0, 2, 2, 4]), 3) == 2.5
    np.testing.assert_allclose(s.monotone([5, 4, 0, 5, 6, 5]), [3, 3, 3, 5, 5.5, 5.5])
    curve = c.profile(np.arange(21) * 11.0)
    assert (curve.start, curve.end, curve.duration) == pytest.approx((1, 19, 18))
    np.testing.assert_allclose(curve.fractions, 0.05 + 0.9 * c.PHASE)
    for row in ([0, 0], [1, 2], [0, 2, 1], [0, -1], [0, float("nan")]):
        with pytest.raises(ValueError):
            c.profile(row)
    with pytest.raises(ValueError):
        c.integrate([0, -1, 3])
    with pytest.raises(ValueError):
        c.integrate([0, float("inf")])


def test_smudges_at_the_axis_do_not_extend_a_visible_pulse():
    x0, x70, y0, y60, _ = s.A
    times = np.r_[np.arange(0.0, 30, 0.25), np.arange(45.0, 48.0, 0.25)]
    rates = np.where(times < 22, 10.0, 1.0)
    xy = np.array([x0 + times * (x70 - x0) / 70, y0 - rates * (y0 - y60) / 60])
    fixed = s.trace(xy, s.A, "lime")
    previous = s.trace(xy, s.A, "lime", bridge_tail=True)
    assert fixed[29] == pytest.approx(1)
    assert previous[40] == pytest.approx(1)
    assert not np.any(fixed[30:])
    assert np.all(np.diff(s.trace(xy, s.B, "blue")) >= 0)


def test_reference_conserves_sample_and_uses_active_time():
    total = 215 / 11.47
    ref = c.reference(215)
    assert c.cosine(ref.start / total) == pytest.approx(0.05)
    assert c.cosine(ref.end / total) == pytest.approx(0.95)
    # Direct numerical integration of the rate, independently of the inverse.
    t = np.linspace(0.0, total, 50001)
    rise = np.minimum(t / (total * 0.35), (total - t) / (total * 0.65))
    rate = 11.47 * (1 - np.cos(np.pi * rise))
    v = c.integrate(rate) * (t[1] - t[0])
    assert v[-1] == pytest.approx(215)
    np.testing.assert_allclose(
        np.interp(ref.start + c.PHASE * ref.duration, t, v), 215 * ref.fractions, atol=1e-5
    )


def test_left_out_color_and_clock_cannot_enter_prediction():
    a = {k: c.profile(np.arange(n + 1) * 10.0) for k, n in enumerate([5, 12, 17, 32])}
    b = {k: c.profile(np.arange(n + 1) * 8.0) for k, n in enumerate([9, 11, 22, 34])}
    before = c.score(a, b, list(a))["sessions"][0]
    a[0] = c.profile(np.arange(120) ** 2)
    after = c.score(a, b, list(a))["sessions"][0]
    assert after == before
    # Same held-out volume, different time and different shape.
    b[0] = c.profile(np.array([0, 1, 72.0]))
    changed = c.score(a, b, list(a))["sessions"][0]
    assert changed["predicted_s"] == before["predicted_s"]
    assert changed["absolute_s"] != before["absolute_s"]
    assert changed["shape_pp"] != before["shape_pp"]


def test_all_published_summaries_and_browser_data_agree():
    report = json.loads(c.RESULTS.read_text())
    assert report["source"] == dict(
        doi="10.3390/jcm13102857", panels="5A, 5B", people=1, license="CC BY 4.0", sha256=s.PDF_SHA256
    )
    assert c.ASSET.read_text() == c.asset(report)
    result = report["held_out"]
    pairs = report["cross_check"]
    assert len(pairs) == result["n"] == 9 and all(not r["flag"] for r in pairs.values())
    assert report["at_least_150_ml"]["n"] == 8
    assert len(report["zero_shift_pixels"]) == 8
    assert all(v["difference_s"] < 0 for v in report["zero_shift_pixels"].values())
    assert report["bridged_tails_first_reading"]["shape_difference_pp"] < 0 < result["shape_difference_pp"]
    for key, row in result["sessions"].items():
        ref = pairs[key]
        assert abs(ref["integrated_ml"] - ref["plateau_ml"]) <= max(10, 0.05 * ref["plateau_ml"])
        assert ref["plateau_ml"] == row["volume_ml"] and ref["d90_b_s"] == row["d90_s"]
        others = [item for k, item in pairs.items() if k != key]
        expected = median(p["d90_a_s"] / math.sqrt(p["integrated_ml"]) for p in others) * math.sqrt(
            row["volume_ml"]
        )
        assert row["predicted_s"]["root"] == pytest.approx(expected)
    for model, mae in result["timing_mae_s"].items():
        errors = [r["predicted_s"][model] - r["d90_s"] for r in result["sessions"].values()]
        assert mae == pytest.approx(fmean(map(abs, errors)))
        assert result["bias_s"][model] == pytest.approx(fmean(errors))
    assert (
        result["timing_mae_s"]["constant"] < result["timing_mae_s"]["root"] < result["timing_mae_s"]["cosine"]
    )
    fractions = report["pooled"]["fractions"]
    assert len(fractions) == 101 and fractions[0] == 0.05 and fractions[-1] == 0.95
    assert np.all(np.diff(fractions) > 0)
