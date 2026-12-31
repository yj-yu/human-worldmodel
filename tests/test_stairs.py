"""Synthetic triplets and clocks. No source recordings in the checkout."""

import io
import json

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import effort_archive as cache
from tools.evidence import stairs_cadence as cadence
from tools.evidence import stairs_motion as m
from tools.evidence import stairs_verify as independent


def population():
    rng = np.random.default_rng(120)
    return rng.normal(size=(10, 2, 4, 3, 150))


def test_source_contract_checks_every_joint_on_the_same_stride():
    g = {
        f"jointAngles/{name}Angles": np.arange(4 * 3 * 150, dtype=float).reshape(
            4, 3, 150
        )
        for name in m.JOINTS
    }
    g["events/StrideDetails"] = np.array(
        [[0, 5, 5, 1], [12, 18, 6, 1], [2, 9, 7, 2], [3, 8, 5, 2]]
    ).T
    g["jointAngles/KneeAngles"][1, 0, 37] = np.nan
    g["jointAngles/HipAngles"][0, 1, 23] = np.nan
    g["jointAngles/AnkleAngles"][3, 0, 5] = np.inf
    mask, x, meta = m.steps(g)
    assert mask.tolist() == [True, False, True, False]
    assert x.shape == (2, 3, 150)
    assert meta[:, 2].tolist() == [5, 7]
    n, median = independent.triplet(g)
    assert n == 2 and np.array_equal(median, np.median(x, axis=0))
    g["events/StrideDetails"][2, 0] = 4
    with pytest.raises(ValueError):
        m.steps(g)


def test_endpoint_interpolation_and_phase_convention():
    a = np.arange(150 * 6, dtype=float).reshape(2, 3, 150)
    expected = np.array([1, 0, 149])
    b = m.reversed_at(a, expected)
    for row in range(2):
        for i, k in enumerate(expected):
            assert b[row, i].tolist() == independent.rolled(a[row, i], int(k))
    assert m.offsets(a, b).tolist() == expected.tolist()
    assert m.offsets(a, b, False).tolist() == [expected.tolist()] * 2
    assert (m.offsets(a * 0, b * 0) == 0).all()
    pred, shift = m.predict(np.tile(np.array([a, b])[None], (4, 1, 1, 1, 1)))
    assert np.array_equal(shift, expected)
    assert np.allclose(pred["aligned"], pred["separate"])
    assert np.allclose(pred["separate"][0], b[0] + (23 / 65) * (b[1] - b[0]))
    assert np.allclose(pred["separate"][1], b[0] + (49 / 65) * (b[1] - b[0]))
    assert np.array_equal(pred["nearest"], b)


def test_person_and_both_middle_heights_are_excluded_before_alignment():
    x = population()
    y, before, k = m.fold(x, 5)
    revised = x.copy()
    revised[5] = 1e6
    revised[:, :, 1:3] *= -1
    z, after, other = m.fold(revised, 5)
    assert not np.array_equal(y, z)
    assert np.array_equal(k, other)
    for name in before:
        if name != "oracle":
            assert np.array_equal(before[name], after[name])
    assert not np.array_equal(before["oracle"], after["oracle"])
    with pytest.raises(ValueError):
        m.predict(x)
    with pytest.raises(ValueError):
        m.fold(x, -1)


def test_report_is_participant_paired_and_accounts_for_every_segment():
    report = json.loads(m.RESULT.read_text())
    assert report["plan"] == m.PLAN
    assert report["sha256"] == m.DIGEST
    count = np.array(report["strides"])
    assert count.shape == (2, 4, 5) and count.min() >= 10
    assert count.sum() == report["n"] == 1902
    assert count[:, :, 3].sum() == report["analysisStrides"] == 351
    assert count[1, 1:3, 3].sum() == report["testStrides"] == 101
    for row in report["joints"].values():
        scores = row["mae"]
        for values in scores.values():
            assert values["mae"] == pytest.approx(np.mean(values["byRiser"]), abs=1e-6)
        assert scores["oracle"]["mae"] <= scores["aligned"]["mae"]
        result = row["separateMinusAligned"]
        assert result["delta"] == pytest.approx(
            scores["separate"]["mae"] - scores["aligned"]["mae"], abs=1.1e-6
        )
        assert result["improved"] == 9
        assert result["interval"][0] < result["delta"] < result["interval"][1] < 0
    assert report["joints"]["Knee"]["mae"]["separate"]["mae"] == 6.005204


def axes():
    t = np.arange(360 * 128 + 2) / (128.005)
    x = np.zeros((14, len(t)))
    x[0] = t
    x[1] = 19
    x[8] = 10 + np.sin(np.pi * t)
    x[11] = 10 - np.sin(np.pi * t)
    return x


def test_difference_detects_one_leg_period_without_future_or_other_devices():
    x = axes()
    measured, n, diagnostics = cadence.cadence(x, 19)
    assert n == 2 and len(diagnostics) == 4
    assert measured == pytest.approx(60, abs=0.12)
    assert min(a[2] for a in diagnostics) > 0.99
    x[2:8] = np.nan
    x[8:, x[0] > 330] = np.nan
    assert cadence.cadence(x, 19)[0] == measured
    assert cadence.window(x, 20, 60) is None
    x[8, 80 * 128] = np.nan
    assert np.isnan(cadence.cadence(x, 19)[0])
    x = axes()
    x[1, 100 * 128] = 18
    assert cadence.window(x, 19, 60) is None
    x = axes()
    x[0, 100 * 128 :] += 0.02
    assert cadence.window(x, 19, 60) is None
    x = axes()
    x[8:] = 0
    assert np.isnan(cadence.cadence(x, 19)[0])


def test_rotation_is_lost_in_magnitude_and_preserved_by_axis_power():
    t = np.arange(120 * 128) / 128
    x = np.array([np.cos(np.pi * t), np.sin(np.pi * t), np.zeros_like(t)])
    assert np.allclose(np.linalg.norm(x, axis=0), 1)
    assert cadence.axis_peak(x) == pytest.approx(60)
    assert np.isnan(cadence.axis_peak(x * 0))


def test_workload_key_stays_unresolved_after_the_secondary_analysis():
    data = json.loads(cadence.RESULT.read_text())
    assert data["plan"] == m.PLAN
    assert data["source"] == cache.DOI
    assert data["windows"] == 54 and data["usableByCode"] == [6, 7, 8]
    assert data["complete"] == 3 and data["strictlyIncreasing"] == 2
    assert "cadenceQuartiles" not in data
    assert not data["supportsOrder"]
    assert data["exploratory"]["agreeBothAnkles"] == 54
    assert data["exploratory"]["completeConsistent"] == 7
    assert data["exploratory"]["increasingInFullSample"] == 9
    rows = [[(v, 2, []) for v in (36, 45, 54)] for _ in range(9)]
    assert cadence.summarize(rows)["supportsOrder"]
    rows[0][0] = rows[1][0] = (45, 2, [])
    assert not cadence.summarize(rows)["supportsOrder"]
    with pytest.raises(ValueError):
        cadence.summarize(rows[1:])


def test_numeric_cache_respects_source_boundaries_and_fails_closed(tmp_path):
    assert len(set(cache.FILES)) == 10
    assert sum(n for _, n, _ in cache.FILES) == 8590850306
    with pytest.raises(ValueError):
        cache.slot(m.ROOT, 1)
    with pytest.raises(ValueError):
        cache.slot(tmp_path, 0)
    with pytest.raises(ValueError):
        cache.checked(io.BytesIO(b"invalid"), 1)
    dest, stamp = cache.slot(tmp_path, 1)
    stamp.write_text("stale")
    with pytest.raises(ValueError):
        cache.open_cache(tmp_path, 1)
    dest.symlink_to(m.ROOT / "README.md")
    with pytest.raises(ValueError):
        cache.slot(tmp_path, 1)


def test_envelopes_reset_on_missing_segments_and_only_use_observed_samples():
    pytest.importorskip("scipy")
    t = np.arange(2000) / 1000
    a = np.zeros((18, len(t)))
    a[0] = t
    a[1] = 20
    a[2:] = np.sin(2 * np.pi * 71 * t)
    a[3, 300:444] = np.nan
    stable = cache.prepare_emg(a)
    a[2:, 1000:] *= 3
    b = cache.prepare_emg(a)
    assert stable.shape == (18, 100)
    assert np.array_equal(b[:, :50], stable[:, :50], equal_nan=True)
    assert np.isnan(b[3, 15:23]).all()
    assert np.array_equal(b[0], t[19::20])
    assert b[2, -1] > 2.5 * stable[2, -1] > 0
