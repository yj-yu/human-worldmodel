"""Offline synthetic checks for the annotated next-beat estimate."""

from dataclasses import replace

import numpy as np
import pytest

from tools.evidence import beat_model as m
from tools.evidence import beat_study as study


def series(fs=250):
    signal = np.sin(np.arange(300 * fs) * (2 * np.pi / (4 * fs)))
    gap = np.rint(fs * (0.9 + np.cos(np.arange(420) * 1.4) / 16)).astype(int)
    beats = np.cumsum(gap)
    return signal, beats[beats < len(signal)], fs


def test_native_lag_excludes_current_and_future_samples():
    for fs, n in ((250, 63), (333, 83), (5000, 1250)):
        t = fs * 20
        signal = np.zeros(t + 1)
        signal[t - n :] = 5
        assert not np.any(m.respiratory_history(signal, [t], fs))
        signal[t - n - 1] = 17
        expected = 17 / n - 17 / (fs * 6)
        actual = m.respiratory_history(signal, [t], fs)
        assert actual[0, 0] == pytest.approx(expected)
        assert not np.any(actual[0, 1:])


def test_features_ignore_the_next_interval_and_next_respiratory_sample():
    signal, beats, fs = series()
    fit, test = m.rows(signal, beats, fs)
    i = 17
    t = test.samples[i]
    hit = int(np.searchsorted(beats, t))
    assert np.array_equal(test.history[i], np.diff(beats[hit - 12 : hit + 1])[::-1] * 4)
    assert test.target[i] == 4 * (beats[hit + 1] - t)
    assert fit.samples[-1] + fit.target[-1] / 4 < 120 * fs <= test.samples[0]
    later = signal.copy()
    later[t - 63 :] = 1337
    times = beats.copy()
    times[hit + 1] += 8
    refit, revised = m.rows(later, times, fs)
    model = m.calibrate(fit, 4, 0.1, "fresh")
    shadow = m.calibrate(refit, 4, 0.1, "fresh")
    np.testing.assert_array_equal(model.slopes, shadow.slopes)
    np.testing.assert_array_equal(model.predict(test)[: i + 1], shadow.predict(revised)[: i + 1])
    assert revised.target[i] - test.target[i] == 32
    assert revised.last[i + 1] != test.last[i + 1]
    assert np.any(revised.fresh[i + 1] != test.fresh[i + 1])


def test_score_boundary_and_missing_coverage():
    signal = np.zeros(120 * 250 + 1)
    beats = np.arange(0, len(signal), 250)
    train, test = m.rows(signal, beats, 250)
    assert (train.triggers, train.available, len(train)) == (100, 99, 99)
    assert (test.triggers, test.available, len(test)) == (1, 0, 0)
    assert study.eligibility(train, test) == "few_test"
    assert study.eligibility(test, train) == "few_calibration"
    signal[50 * 250] = np.nan
    dropped, _ = m.rows(signal, beats, 250)
    absent = np.setdiff1d(train.samples, dropped.samples) // 250
    np.testing.assert_array_equal(absent, [*range(51, 58), *range(61, 68)])
    np.testing.assert_array_equal(dropped.fresh, np.zeros_like(dropped.fresh))
    with pytest.raises(ValueError):
        m.rows(signal, np.r_[beats, beats[-1]], 250)
    with pytest.raises(ValueError):
        m.rows(signal, beats + 1, 250)


def test_ridge_minimizes_mean_loss_and_uses_only_calibration_statistics():
    signal, beats, fs = series()
    train, test = m.rows(signal, beats, fs)
    penalty = 0.1
    fit = m.calibrate(train, 8, penalty, "fresh")
    z = (train.features(8, "fresh") - fit.center) / fit.scale
    residual = fit.predict(train) - train.target
    assert abs(residual.mean()) < 1e-10
    np.testing.assert_allclose(z.T @ residual / len(z) + penalty * fit.slopes, 0, atol=1e-10)
    base = fit.predict(test)
    for scale in [7.0, -0.2]:
        altered = m.rows(14 + scale * signal, beats, fs)
        changed = m.calibrate(altered[0], 8, penalty, "fresh").predict(altered[1])
        np.testing.assert_allclose(base, changed, rtol=0, atol=1e-7)
    flat, other = m.rows(np.full_like(signal, 7.3), beats, fs)
    no_resp = m.calibrate(flat, 8, penalty, "fresh")
    np.testing.assert_array_equal(no_resp.slopes[-4:], 0)
    np.testing.assert_allclose(
        no_resp.predict(other), m.calibrate(train, 8, penalty, "history").predict(test)
    )


def test_constant_series_ties_and_retrospective_mask():
    ticks = np.arange(0, 300 * 250, 250)
    fit, test = m.rows(np.zeros(300 * 250), ticks, 250)
    best, grid = m.tune([(fit, test)], "fresh")
    assert len(grid) == 20 and best == {"k": 2, "penalty": 10}
    output = study.score([(fit, test)], {"history": best, "augmented": best, "comparator": "persistence"})
    assert output["all"] == output["restricted"]
    assert output["all"]["difference_ms"]["tie"] == 1
    edited = replace(test, target=np.where(np.arange(len(test)) == 1, 2345, test.target))
    before = m.calibrate(fit, 2, 10, "fresh")
    np.testing.assert_array_equal(before.predict(test), before.predict(edited))
    assert int(edited.regular().sum()) == len(test) - 1
    after = study.score([(fit, edited)], {"history": best, "augmented": best, "comparator": "persistence"})
    assert after["all"]["mae_ms"]["fresh"] > 0
    assert after["restricted"]["mae_ms"]["fresh"] == 0


def test_equal_person_weights_paired_bootstrap_and_strict_gate():
    rows = [
        {"fresh": np.zeros(500), "persistence": np.ones(500)},
        {"fresh": np.full(50, 3), "persistence": np.ones(50)},
    ]
    result = study.aggregate(rows, "persistence")
    assert result["rows"] == 550 and result["mae_ms"] == {"fresh": 1.5, "persistence": 1.0}
    assert result["difference_ms"] == {
        "mean": 0.5,
        "median": 0.5,
        "ci95": [-1, 2],
        "win": 1,
        "loss": 1,
        "tie": 0,
    }
    row = {
        "fresh": np.zeros(51),
        "history": np.ones(51),
        "persistence": np.full(51, 2),
        "delayed": np.full(51, 3),
    }
    good = study.aggregate([row] * 18, "history")
    assert all(study.gates(good).values())
    assert not all(study.gates({**good, "people": 17}).values())
    for edit in ({"mean": -0.99}, {"ci95": [-2, 0]}, {"win": 11}):
        changed = {**good, "difference_ms": {**good["difference_ms"], **edit}}
        assert not all(study.gates(changed).values())
    for method in ("persistence", "delayed"):
        tied = {**good, "mae_ms": {**good["mae_ms"], method: 0.0}}
        assert not all(study.gates(tied).values())


@pytest.mark.parametrize("fs", [250, 333])
def test_measurement_of_a_known_calibration_oscillation(fs):
    pytest.importorskip("scipy.signal")
    signal = np.cos(np.arange(300 * fs) * 2 * np.pi / (5 * fs))
    beats = np.arange(0, 300 * fs, fs)
    fit, _ = m.rows(signal, beats, fs)
    hist = fit.history.copy()
    hist[:, 0] = 1000 / (1 + 0.06 * signal[fit.samples])
    fit = replace(fit, history=hist)
    measured = m.descriptive_modulation(signal, fs, fit)
    assert measured == pytest.approx(0.06, abs=0.001)
    signal[fs * 120 :] = np.nan
    assert m.descriptive_modulation(signal, fs, fit) == measured
    assert m.descriptive_modulation(np.ones_like(signal), fs, fit) is None
    signal[0] = np.nan
    assert m.descriptive_modulation(signal, fs, fit) is None


def test_lock_and_transfer_without_tuning(monkeypatch, tmp_path):
    import hashlib
    import json

    raw = study.DEVELOPMENT.read_text()
    assert hashlib.sha256(raw.encode()).hexdigest() == study.DEVELOPMENT_DIGEST
    lock = json.loads(raw)
    assert lock["settings"] == {
        "history": {"k": 8, "penalty": 0.1},
        "augmented": {"k": 4, "penalty": 0.1},
        "comparator": "history",
    }
    block = series()
    later = (block[0], block[1][::2], block[2])
    first, test = m.rows(*block)
    again, later_test = m.rows(*later)

    def data(folder, name, fetch, lead):
        assert name == "cebsdb" and not fetch
        if lead == 1:
            return ["b001", "p001"], {"b001": later, "p001": block}.__getitem__
        assert lead == 0
        return ["b001", "p001"], {"b001": block, "p001": later}.__getitem__

    monkeypatch.setattr(study.beat_source, "release", data)
    monkeypatch.setattr(m, "tune", lambda *a: pytest.fail("tuning on test"))
    out = study.transfer(tmp_path, lock)
    assert out["basal"] == study.score([(first, test)], lock["settings"])
    assert out["later"] == study.score([(first, later_test)], lock["settings"])
    assert out["later"] != study.score([(again, later_test)], lock["settings"])
    assert out["primary_lead"] == "I"
    assert out["lead_ii"]["later"] == study.score([(again, test)], lock["settings"])
    assert not out["encouraging"]
    with pytest.raises(ValueError):
        study.transfer(tmp_path, {**lock, "plan": "different"})


def test_split_annotated_leads_before_strict_time_checks():
    split = study.beat_source.beat_times
    samples, tags = [10, 11, 20, 20, 29, 31], [1, 0, 0, 1, 0, 1]
    np.testing.assert_array_equal(split(samples, tags, 32, 2, 0), [11, 20, 29])
    np.testing.assert_array_equal(split(samples, tags, 32, 2, 1), [10, 20, 31])
    for args in (
        ([10, 10], [0, 0], 32, 1, 0),
        ([11, 10, 9, 20], [0, 1, 0, 1], 32, 2, 1),
        (samples, tags, 31, 2, 0),
        (samples, tags, 32, 2, 2),
        (samples, tags, 32, 1, 0),
        (samples[:-1], tags[:-1], 32, 2, 0),
    ):
        with pytest.raises(ValueError):
            split(*args)


def test_bad_manifest_prevents_loading_waveforms(tmp_path):
    bad = tmp_path / "fantasia"
    bad.mkdir()
    (bad / "SHA256SUMS.txt").write_text("wrong\n")
    from tools.evidence.night_pulse_data import fetch_file

    with pytest.raises(ValueError, match="PhysioNet"):
        fetch_file(bad, "SHA256SUMS.txt", study.beat_source.MANIFESTS["fantasia"], False)


def test_transfer_summary_preserves_all_checks_and_negative_result():
    import hashlib
    import json

    raw = study.TRANSFER.read_bytes()
    assert (
        hashlib.sha256(raw).hexdigest()
        == "46883d39f8b2b7fb74942ddc66f4ad77d6ca97106a6672758c5dc91eb19c9956"
    )
    transfer = json.loads(raw)
    assert transfer["plan"] == study.PLAN
    assert transfer["manifest"] == study.beat_source.MANIFESTS["cebsdb"]
    assert transfer["settings"] == json.loads(study.DEVELOPMENT.read_text())["settings"]
    assert transfer["primary_lead"] == "I"
    assert transfer["criteria"] == study.gates(transfer["basal"]["all"])
    assert {key for key, passed in transfer["criteria"].items() if not passed} == {
        "at_least_one_ms",
        "upper_below_zero",
        "win_at_least_twelve",
    }
    assert not transfer["encouraging"]
    for report in (transfer, transfer["lead_ii"]):
        for key, count in (("basal", 3305), ("later", 3230)):
            entry = report[key]
            assert entry["coverage"]["status"] == {"eligible": 20}
            assert entry["coverage"]["test"]["complete"] == count
            block = entry["all"]
            assert block == entry["restricted"]
            assert block["people"] == 20 and block["rows"] == count
            assert block["comparator"] == "history"
            d = block["difference_ms"]
            assert d["win"] + d["loss"] + d["tie"] == 20
            assert d["ci95"][0] < 0 < d["mean"] < d["ci95"][1]
            assert d["mean"] == pytest.approx(block["mae_ms"]["fresh"] - block["mae_ms"]["history"])


def test_in_browser_training_and_single_lead_file_round_trip():
    from tools.evidence import beat_browser
    import subprocess

    subprocess.run(
        ["node", str(beat_browser.HERE.parents[1] / "tests/world_beat_fit.cjs")], check=True, timeout=50
    )
    for fs in (250, 333):
        first = series(fs)
        after = (first[0][::-1], first[1][::2], fs)
        result = beat_browser.compare(first, after)
        assert len(result) == 2
        assert all(n >= 50 and diff < 1e-7 for n, diff in result)
