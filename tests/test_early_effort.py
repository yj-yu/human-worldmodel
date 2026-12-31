"""Signal availability, sensor time boundaries and held-person fits."""

import hashlib
import json
from dataclasses import replace

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import early_data as e
from tools.evidence import early_effort as model
from tools.evidence import early_verify as independent

d = e.d


def recording(rate, change):
    t = np.arange(0, 100 * rate) / rate
    before = t < 60
    amp = np.where(before, 1.0, change)
    if rate == 50:
        x = (1 + np.sin(2 * np.pi * t) * 0.6) * amp
        z = x * np.arange(1, 17)[:, None]
    else:
        z = (
            np.tile(
                np.stack(
                    [np.sin(4 * np.pi * t), np.cos(4 * np.pi * t), np.zeros_like(t)]
                ),
                (4, 1),
            )
            * amp
        )
        z += np.arange(12)[:, None]
    return np.vstack((t, np.where(before, 1, 3), z))


def test_extract_only_uses_completed_samples_of_the_intended_activity():
    emg = recording(50, 2.0)
    acc = recording(128, 0.5)
    assert np.all(e.alignment(acc, emg) == 0)
    row = e.features(emg, acc, 60, 1, 3)
    np.testing.assert_allclose(row["emg"], 1)
    np.testing.assert_allclose(row["motion"], -1)
    np.testing.assert_allclose(row["placebo"], 0, atol=1e-12)
    assert np.all(row["sides"] == 2)
    np.testing.assert_allclose(independent.legs(emg, 60, 1, 3, -60, 0, 15), row["emg"])
    np.testing.assert_allclose(independent.accelerometers(acc, 60, 1, 3), row["motion"])
    for signal in [emg, acc]:
        signal[2:, signal[0] >= 75] = 1e45
        # A single transition sample tagged as rest must not enter.
        at = np.flatnonzero(signal[0] == 60)
        signal[1, at] = 23
        signal[2:, at] = 1e45
    before = e.extract(emg, acc, 60, 1, 3)
    assert np.max(np.abs(before["emg"] - 1)) < 0.002
    assert np.max(np.abs(before["motion"] + 1)) < 0.002
    for signal in (emg, acc):
        signal[2:, signal[0] >= 75] = np.nan
    after = e.extract(emg, acc, 60, 1, 3)
    for name in before:
        np.testing.assert_array_equal(before[name], after[name])
    with pytest.raises(ValueError):
        e.extract(emg, acc, 60, 1, 3, span=16)


def test_coverage_excludes_dead_and_sparse_electrodes_before_combining_sides():
    emg = recording(50, 4)
    emg[2, :] = np.nan
    emg[3, :] = 1.5
    emg[11, :] = 0
    emg[4, 3000:3037] = np.nan
    emg[5, 3000:3038] = np.nan
    row = e.extract(emg, recording(128, 2.0), 60, 1, 3)
    assert row["sides"].tolist() == [1, 0, 2, 1, 2, 2, 2, 2]
    assert row["emg"][0] == pytest.approx(2)
    assert row["emg"][1] == 0
    assert row["emg"][3] == pytest.approx(2)
    np.testing.assert_allclose(independent.legs(emg, 60, 1, 3, -60, 0, 15), row["emg"])
    # Clip each channel first. A large outlier on one side can no
    # longer pull the other beyond the bound.
    ratio, sides, clipped = e.legs(np.ones((2, 8)), np.array([[64] * 8, [0.25] * 8]))
    assert np.all(ratio == 0.5) and np.all(sides == 2) and np.all(clipped == 1)
    acc = recording(128, 1)
    acc[2:5] = 8
    acc[5, 7680:7777] = np.nan
    assert np.isnan(e.movement(acc, 60, 75, 3)[:2]).all()
    assert np.isfinite(e.movement(acc, 60, 75, 3)[2:]).all()
    with pytest.raises(ValueError, match="sequence"):
        e.alignment(acc, emg[:, :2999])


def population():
    rng = np.random.default_rng(784)
    who = np.repeat(np.arange(10), [2, 3] * 5)
    task = np.arange(len(who)) % 2
    start = task * 3 + 1
    n = len(who)
    emg = rng.uniform(-2, 2, (n, 8))
    motion = rng.uniform(-1, 1, (n, 4))
    old = rng.uniform(0.8, 1.2, (n, 4, 5)) * model.m.CENTER
    new = rng.uniform(1, 1.4, (n, 4, 5)) * model.m.CENTER
    ref = rng.uniform(0.7, 1.35, (10, 22, 5)) * model.m.CENTER
    trials = d.Cases(who, task, start, start + 1, old, new)
    data = d.Data(trials, replace(trials, after=start), ref, {})
    observations = e.Readings(
        trials,
        {
            "emg": emg,
            "motion": motion,
            "placebo": emg * 0,
            "emg5": emg * 0.9,
            "emg30": emg * 1.05,
        },
    )
    return data, observations


def test_held_trajectories_cannot_affect_anchors_or_training():
    data, r = population()
    table, fit = model.train(data, r, held=2)
    mask = r.cases.who == 2
    for x in [r.cases.x, r.cases.y, *r.channels.values()]:
        x[mask] *= 99
    data.references[2] *= 99
    new_table, new_fit = model.train(data, r, held=2)
    np.testing.assert_array_equal(table, new_table)
    assert fit == new_fit
    with pytest.raises(ValueError, match="Missing test person"):
        model.train(data, r, held=11)
    # An unseen task is removed from model fitting. Its code means
    # from other participants remain available to the model.
    data, r = population()
    _, excluded = model.train(data, r, held=2, omit=1)
    r.cases.y[r.cases.task == 1] *= 100
    assert model.train(data, r, held=2, omit=1)[1] == excluded


def test_hidden_activity_and_exported_weights_respect_feature_boundaries():
    data, r = population()
    c = r.cases
    table, fit = model.train(data, r)
    a, b = table[c.before], table[c.after]
    initial = model.predict(c.x, a, b, r.channels, fit)
    blinded = model.predict(c.x, a, b * 10, r.channels, fit)
    extra = model.predict(c.x, a, b, r.channels, model.export(data, r)["weights"])
    for key in extra:
        assert extra[key].shape == (len(c), 2, 5)
        np.testing.assert_allclose(extra[key], initial[key], atol=1e-10)
    for key in model.HIDDEN:
        np.testing.assert_array_equal(initial[key], blinded[key])
    assert not np.allclose(initial["emg"], blinded["emg"])
    r.channels["emg30"][:] = np.nan
    np.testing.assert_array_equal(
        model.predict(c.x, a, b, r.channels, {"emg": fit["emg"]})["emg"], initial["emg"]
    )
    with pytest.raises(ValueError, match="Invalid sensor"):
        model.predict(c.x, a, b, r.channels, fit)


def test_published_scores_preserve_the_primary_failure_and_information_control():
    stats = json.loads(model.RESULT.read_text())
    raw = model.FIT.read_bytes()
    fit = json.loads(raw)
    assert hashlib.sha256(raw).hexdigest() == stats["digest"]
    assert stats["plan"] == fit["plan"] == e.PLAN
    assert set(fit["weights"]) == set(model.CORE + model.HIDDEN)
    assert fit["targets"] == [[60, 90], [90, 120]]
    assert not {"people", "cases", "readings", "who", "sessions"}.intersection(fit)
    for key in ("switch", "transfer", "steady"):
        report = stats[key]
        assert report["n"] == (194 if key == "steady" else 122)
        assert report["people"] == 10
        assert sum(x["n"] for x in report["byTask"].values()) == report["n"]
        for record in report["methods"].values():
            assert np.asarray(record["time"]).shape == (2, 5)
            np.testing.assert_allclose(
                np.mean(record["time"], axis=0), record["mae"], atol=1.1e-6
            )
    assert not stats["consistent"]
    known = stats["switch"]["methods"]["emg"]["paired"]
    assert known["improved"][0] == 5 and known["low"][0] < 0 < known["high"][0]
    hidden = stats["switch"]["extra"]["blindEmgMinusBlindRidge"]
    assert hidden["improved"][0] == 10 and hidden["high"][0] < -120
    assert stats["audit"]["switch"]["sides"] == [0, 6, 970]
    assert stats["audit"]["maxClockMs"] < 17


def test_activation_timeline_never_uses_future_seconds():
    from tools.evidence import early_assets as release

    emg = recording(50, 1.5)
    trace = release.timeline(emg, 60, 1, 3)
    assert trace.shape == (15, 8)
    np.testing.assert_allclose(trace, np.log2(1.5))
    emg[2:, emg[0] >= 62] *= 2
    changed = release.timeline(emg, 60, 1, 3)
    np.testing.assert_array_equal(trace[:2], changed[:2])
    np.testing.assert_allclose(trace[2:] + 1, changed[2:])
    emg[2:, emg[0] >= 75] *= 0.1
    np.testing.assert_array_equal(changed, release.timeline(emg, 60, 1, 3))


def test_early_artifact_has_group_traces_and_population_weights_only():
    from tools.evidence import early_assets as release

    packed = release.packed()
    assert release.ASSET.read_text() == release.script()
    assert packed["fit"] == json.loads(model.FIT.read_text())
    assert len(packed["replay"]) == 10
    assert sum(g["count"] for g in packed["replay"].values()) == 54
    for group in packed["replay"].values():
        assert set(group) == {"n", "count", "trace", "emg", "motion", "forecasts"}
        assert group["count"] >= group["n"] >= 5
        assert np.array(group["trace"]).shape == (15, 8)
        assert np.max(np.abs(group["trace"])) <= 3
        assert np.max(np.abs(group["emg"])) <= 3
        assert len(group["motion"]) == 4 and len(group["emg"]) == 8
        for name in group["forecasts"].values():
            assert np.array(name["mean"]).shape == (2, 5)
            assert np.min(name["mae"]) >= 0


def test_early_response_in_javascript():
    import shutil
    import subprocess
    from pathlib import Path

    if not shutil.which("node"):
        pytest.skip("Node is required for browser model parity")
    subprocess.run(
        ["node", Path(__file__).with_name("world_early.cjs")], check=True, timeout=30
    )
