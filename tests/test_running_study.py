"""Running signals, held-out speeds, reconstruction and summary weighting."""

from __future__ import annotations

import json

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import run_data as data
from tools.evidence import run_model as M


def examples(n=6):
    phase = np.arange(100) * np.pi / 50
    return [
        data.Trial(
            person,
            speed,
            np.stack(
                [
                    30 + 13 * np.sin(phase) + (speed - 3.5) * 10 + person,
                    44 + 25 * np.cos(2 * phase) + person * np.sin(phase),
                    12 * np.cos(phase) + (speed - 3.5) * np.cos(3 * phase) - person,
                ]
            ),
            contact_first=np.array([150 + 8 * speed, 0.39 - 0.01 * speed]),
        )
        for person in range(n)
        for speed in data.SPEEDS
    ]


def test_partial_contacts_and_short_force_excursions():
    # A 3-sample excursion follows each valid toe-off. Pairing each
    # stance with that blip underestimates the true period of 100 frames.
    signal = np.zeros(3100)
    signal[:18] = 23
    for frame in range(50, len(signal), 100):
        signal[frame : frame + 60] = 800
        signal[frame + 80 : frame + 83] = 25
    assert data.timing(signal)[0] == pytest.approx(225)
    np.testing.assert_allclose(data.timing(signal, 40), [180, 0.30])
    np.testing.assert_allclose(data.timing(signal, contact_first=True), [180, 0.30])
    assert data.timing(signal[:1100], contact_first=True) is None
    assert data.timing(np.ones(300) * 900) is None
    pytest.importorskip("scipy")
    assert data.peaks(signal) == 180


def test_sagittal_angle_axes_and_endpoint():
    labels = ["PercGcycle"] + [
        f"{side}{joint}AngZ25" for side in "RL" for joint in data.JOINTS
    ]
    table = np.zeros(101, dtype=[(k, float) for k in labels])
    table["PercGcycle"] = np.arange(101)
    for i, k in enumerate(labels[1:]):
        table[k] = i
        table[k][-1] = np.nan
    assert data.curves(table, 2.5).shape == (3, 100)
    np.testing.assert_allclose(data.curves(table, 2.5)[:, 50], [1.5, 2.5, 3.5])
    table["RankleAngZ25"][66] = np.nan
    assert data.curves(table, 2.5) is None
    assert data.curves(table, 4.5) is None


def test_whole_person_and_speed_never_reach_the_fit():
    source = examples()
    fit = M.training(source, 1, 3.5)
    assert len(fit) == 10
    assert not any(r.person == 1 or r.speed == 3.5 for r in fit)
    model = M.fit(fit)
    np.testing.assert_allclose(model.mean @ M.BASIS, model.curve(3.5), atol=1e-10)
    np.testing.assert_allclose(
        model.curve(4.5) - model.curve(2.5),
        source[2].angles - source[0].angles,
        atol=1e-10,
    )
    result = M.evaluate(source, drop_speed=True)
    assert result["pooled"]["trials"] == len(source)
    assert result["pooled"]["speed_minus_phase"]["difference"] < 0
    mid = result["speed_m_s"]["3.5"]["mae"]
    assert mid["degrees.phase.all"] == pytest.approx(mid["degrees.speed.all"])


def test_posterior_uses_only_18_angles_and_respects_a_null_residual():
    model = M.fit(examples())
    prior = model.curve(3.5)
    idx = M.PREFIX
    np.testing.assert_allclose(model.posterior(3.5, prior[:, idx]), prior)
    probe = examples()[1].angles.copy()
    forecast = model.posterior(3.5, probe[:, idx])
    assert not np.allclose(forecast, prior)
    probe[:, 26:] += 500
    probe[:, 1:25:5] -= 200
    np.testing.assert_array_equal(model.posterior(3.5, probe[:, idx]), forecast)
    with pytest.raises(ValueError, match="Expected hip"):
        model.posterior(3.5, probe)
    probe[1, 25] = np.nan
    with pytest.raises(ValueError, match="Expected hip"):
        model.posterior(3.5, probe[:, idx])


def test_periodic_projection_ignores_high_frequency_harmonics():
    x = np.arange(100) * 2 * np.pi / 100
    wave = 3 * np.cos(8 * x) - np.sin(5 * x)
    np.testing.assert_allclose(
        M.project(wave + np.cos(9 * x)) @ M.BASIS, wave, atol=1e-12
    )


def test_extension_weights_people_and_recomputes_only_the_training_model():
    train = examples()
    a = data.Trial(41, 2.5, np.full((3, 100), 25.0))
    b = data.Trial(43, 4.5, np.full((3, 100), 15.0))
    c = data.Trial(43, 3.5, np.full((3, 100), 14.0))
    result = M.evaluate(train, extension=[a, b, c])["pooled"]
    expected = [M.score(M.fit(train), item)["degrees.speed.all"] for item in [a, b, c]]
    assert result["n_people"] == 2
    assert result["mae"]["degrees.speed.all"] == pytest.approx(
        expected[0] / 2 + sum(expected[1:]) / 4
    )


def test_frozen_counts_and_trial_integrity(tmp_path):
    files = data.sources(data.HERE / "run_dev.txt")
    assert len(files) == 108
    model = json.loads(M.FIT.read_text())
    assert not any(k.startswith("RBDS001") for k in files)
    assert model["people"] == 27 and model["trials"] == 81
    assert np.array(model["speed"]).shape == (2, 3, 17)
    assert np.array(model["gain"]).shape == (300, 18)
    f = next(iter(files))
    (tmp_path / f).write_bytes(b"invalid")
    with pytest.raises(ValueError, match="Figshare"):
        data.fetch(tmp_path, f, files)


def test_native_force_audit_never_counts_a_sentinel_or_mixed_belts():
    from tools.evidence import run_audit as audit

    load = np.linspace(0, 1300, 150)
    data = np.vstack([load, np.full_like(load, 123456.0), np.linspace(-11, 8, 150)])
    np.testing.assert_array_equal(audit.vertical(data), load)
    with pytest.raises(ValueError, match="loaded treadmill"):
        audit.vertical(data[1:])
    with pytest.raises(ValueError, match="loaded treadmill"):
        audit.vertical(np.vstack([data, 1.25 * load]))


def test_signal_anomalies_remain_visible_in_the_frozen_extension():
    from tools.evidence import run_audit as audit

    dev = data.sources(data.HERE / "run_dev.txt")
    extra = data.sources(data.HERE / "run_extra.txt")
    assert not audit.duplicates(dev)
    groups = audit.duplicates(extra)
    assert len(groups) == 3 and all(len(g) == 3 for g in groups)
    report = json.loads(audit.REPORT.read_text())
    assert report["sha256_duplicate_groups"] == groups
    assert report["unique_native_vertical_signals"] == 17
    assert report["comparisons"]["2.5"]["rms_difference_N_range"][1] < 0.003
    assert report["comparisons"]["4.5"]["rms_difference_N_range"][0] > 900
    assert report["excluding_all_affected_people"]["n_people"] == 8
    extension = json.loads(M.EVAL.read_text())
    assert extension["audit"]["people"] == 11
    assert extension["extension"]["speed_m_s"]["4.5"]["n_people"] == 3
    original = extension["extension"]["pooled"]["mae"][
        "contact_first.speed.cadence_spm"
    ]
    assert original > 8
    assert report["native_errors"]["contact_first.speed.cadence_spm"] < 6.4


def test_marker_clusters_follow_rotations_and_mask_missing_points():
    from tools.evidence import run_motion as motion

    t = np.array([[0, 0, 0], [0, 90, 0], [0, 0, 60], [100, 10, 0]], float)
    rotate = np.array([[0, -1, 0], [1, 0, 0], [0, 0, 1]])
    shift = [30, 500, -200]
    frames = np.repeat((t @ rotate + shift)[None], 3, axis=0)
    frames[1, 0] = np.nan
    frames[2, :2] = np.nan
    markers = np.array([[10, 20, 5], [5, 50, 100]])
    estimated = motion.rigid(t, frames, markers)
    for idx in (0, 1):
        np.testing.assert_allclose(
            estimated[:, idx], markers @ rotate + shift, atol=1e-10
        )
    assert np.isnan(estimated[:, 2]).all()


def test_native_marker_fit_keeps_holdout_out_and_mirrors_one_stride():
    from tools.evidence import run_motion as motion

    codes = {
        name.split("run")[0].split("static")[0]
        for name in data.sources(motion.MANIFEST)
    }
    assert len(codes) == 27
    assert {int(k.removeprefix("RBDS")) for k in codes} == set(data.DEVELOPMENT)
    p = json.loads(motion.OUTPUT.read_text())
    assert p["order"] == list(motion.ORDER)
    assert p["people"] == 27 and p["trials"] == 81
    assert p["candidates"] >= p["usable_cycles"] == 6754
    assert p["filtered_force_correlation_range"][0] > 0.9999
    for speed in data.SPEEDS:
        y = M.predict(np.array(p["motion"]), speed) @ M.BASIS
        for i, sign in enumerate([1, 1, -1, -1, -1, 1]):
            np.testing.assert_allclose(y[i, :50], sign * y[i, 50:], atol=1e-7)
        assert 65 < np.ptp(y[1]) < 120
        assert np.isfinite(y).all()
    signal = np.zeros(310)
    for i in [12, 118, 226]:
        signal[i : i + 58] = 800
        signal[i + 63 : i + 66] = 32
    np.testing.assert_array_equal(motion.strikes(signal), [12, 118, 226])


def test_support_normalization_and_packaged_models():
    from tools.evidence import run_assets
    from tools.evidence import run_motion as motion

    assert run_assets.build() == run_assets.OUT.read_text()
    p = json.loads(motion.OUTPUT.read_text())
    assert p["contacts"] == 6916
    for v in data.SPEEDS:
        force = M.predict(np.array(p["support"]), v)
        assert force.shape == (2, 101)
        assert np.min(force[0]) >= 0
        assert np.allclose(force[:, [0, -1]], 0)
        np.testing.assert_allclose(force.sum(axis=1), [100.0, 0.0], atol=1e-6)
        assert force[1, 25] < 0 < force[1, 75]
