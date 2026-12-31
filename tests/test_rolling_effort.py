"""Time cutoffs, causal windows, label isolation and held-person release checks."""

import json
from collections import Counter
from dataclasses import replace
from hashlib import sha256

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import rolling_effort_data as d
from tools.evidence import rolling_effort_model as m
from tools.evidence import rolling_effort_score as s
from tools.evidence import rolling_effort_verify as other


def recording(drift=1):
    def device(rate, n, period):
        t = np.arange(int(256 * rate)) / rate * period
        label = np.where(t >= 120.5, 3, 1)
        scale = np.where(t >= 120.5, 2, 1)
        x = (2 + np.sin(t * 2 * np.pi)) * np.arange(1, n + 1)[:, None] * scale
        return np.vstack((t, label, x))

    imu = device(128, 12, drift)
    emg = device(50, 16, 1.0)
    t = np.arange(0.5, 256, 2.0)
    gas = np.vstack((t, np.ones_like(t), np.outer(np.arange(1, 8), 1 + 0.01 * t)))
    return imu, gas, emg


def collect(signals):
    audit = Counter()
    counts = np.zeros((2, 5), dtype=int)
    delays = []
    rows = list(d.session_windows(*signals, 0, 0, 0, 0, audit, counts, delays))
    return rows, audit, counts, delays


def test_actual_device_period_clock_phase_and_exclusions():
    assert d.origins(0, 256, 0, 0, 0).tolist() == [120.5, 135.5]
    assert d.origins(4, 259, 1, 3, 7.5).tolist() == [136]
    assert d.origins(0, 239, 0, 0, 0).size == 0
    with pytest.raises(ValueError):
        d.origins(0, 256, 1, 3, 3)
    imu, gas, emg = recording(0.9999609)
    rows, audit, counts, delays = collect((imu, gas, emg))
    assert len(rows) == audit["candidates"] == audit["eligible"] == 2
    assert audit["withinActive"] == 1 and 14.99 < delays[0] <= 15
    assert [r[2] for r in rows] == [0, 2]
    assert not counts.any()
    assert ((imu[0] >= 0.5) & (imu[0] < 240.5)).sum() > 240 * 128
    missing = np.delete(imu, 76 * 128, axis=1)
    assert collect((missing, gas, emg))[1]["clock"] == 2
    missing = imu.copy()
    missing[1, 76 * 128] = 23
    assert collect((missing, gas, emg))[1]["outside"] == 2
    missing = gas.copy()
    missing[6, gas[0] < 51] = np.nan
    assert collect((imu, missing, emg))[1]["missingHistory"] == 2
    missing = gas.copy()
    missing[8, gas[0] >= 205] = np.nan
    assert collect((imu, missing, emg))[1]["missingOutcome"] == 2
    with pytest.raises(ValueError, match="increasing"):
        d.streams(imu, gas, emg[:, ::-1])


@pytest.mark.parametrize(
    ("jumps", "bucket", "events"),
    [
        ([], 3, []),
        ([0], 3, []),
        ([0.001], 2, []),
        ([120], 0, [120]),
        ([119, 125, 134.9, 136], 0, [125, 134.9]),
        ([110, 135], 1, []),
        ([239.99], 1, []),
        ([240], 3, []),
    ],
)
def test_endpoint_and_priority(jumps, bucket, events):
    a, b = d.label(np.asarray(jumps), 120.0)
    assert a == bucket and b.tolist() == events


def test_sensor_ratios_without_action_labels_and_no_future_values():
    raw, gas, env = recording()
    at = 120.5
    row = collect((raw, gas, env))[0][0]
    before, after, recent, placebo = row[3:]
    np.testing.assert_allclose(before, other.breath(gas, 0.5, 4))
    np.testing.assert_allclose(after, other.breath(gas, 180.5, 2))
    np.testing.assert_allclose(recent, 1, atol=1e-12)
    np.testing.assert_allclose(placebo, 0, atol=1e-12)
    np.testing.assert_allclose(
        recent, other.sensors(env, raw, at, -60, 0, 15, Counter()), atol=1e-12
    )
    raw[1] = 1
    gas[1] = np.nan
    env[1] = -1
    gas[2:, gas[0] >= at] = 1e9
    for signal in [raw, env]:
        signal[2:, signal[0] >= at + 15] = np.nan
    updated = collect((raw, gas, env))[0][0]
    assert row[2] == 0 and updated[2] == 3
    assert (updated[4] > after).all()
    for k in (3, 5, 6):
        np.testing.assert_array_equal(row[k], updated[k])
    for signal in [raw, env]:
        signal[2:, signal[0] >= at] = np.nan
    alt, _, counts, _ = collect((raw, gas, env))
    np.testing.assert_array_equal(alt[0][5], np.zeros(12))
    np.testing.assert_array_equal(alt[0][6], placebo)
    assert counts[0, 0] == 16 and counts[0, 3] == 8


def fake():
    rng = np.random.default_rng(442)
    who = np.repeat(np.arange(10), np.arange(10, 20))
    n = len(who)
    state = np.arange(n) % 4
    past = np.array([940, 870, 30, 20, 100]) * rng.uniform(0.85, 1.15, (n, 4, 5))
    future = past[:, -2:] + 2.0
    sensor = rng.uniform(-1, 1, (n, 12))
    sensor[state == 0, :3] *= 2.9
    return d.Samples(who, who % 6, state, past, future, sensor, 0.2 * sensor)


def test_ridge_and_detector_exclude_held_person_and_future_labels():
    rows = fake()
    held = 3
    fit = m.train(rows, held, network=False)
    use = rows.person == held
    future = rows.target.copy()
    future[use] *= 100
    code = rows.stratum.copy()
    code[use] = 3
    changed = replace(rows, target=future, task=rows.task * 0, stratum=code)
    assert m.train(changed, held, network=False) == fit
    assert m.train(changed, 0, network=False) != m.train(rows, 0, network=False)
    x = rows.select(use)
    with pytest.raises(ValueError, match="bounded"):
        m.issue(fit, x.history, x.current + 7)
    with pytest.raises(ValueError, match="positive"):
        m.issue(fit, x.history[:, :, 1:], x.current)
    with pytest.raises(ValueError, match="Both"):
        m.fit(replace(x, stratum=x.stratum * 0), network=False)
    p = m.sigmoid(m.detect(fit, x.current)["fusion"])
    np.testing.assert_array_equal(p, m.sigmoid(m.detect(fit, -x.current)["fusion"]))
    assert ((p > 0) & (p < 1)).all()
    a = m.issue(fit, x.history, x.current)
    assert set(a) == {"mean", "last", "history", "fusion", "motion", "emg"}
    b = m.issue(fit, x.history, -x.current)
    assert not np.array_equal(a["fusion"], b["fusion"])
    for k in ("history", "last", "mean"):
        np.testing.assert_array_equal(a[k], b[k])
    training = rows.select(~use)
    mass = other.balanced(training.person)
    np.testing.assert_allclose(mass, d.d.weights(training.person))
    _, cols, obs, _ = other.inputs(tuple(vars(training).values()))
    w = other.least_squares(cols["fusion"], obs, mass)
    np.testing.assert_allclose(w, fit["coefficients"]["fusion"], atol=1e-9)


def test_balancing_merges_sparse_bands_and_keeps_zero_call_precision_missing():
    who = np.repeat(np.arange(10), [1] * 5 + [2] * 5)
    low = np.array(
        [
            0.005,
            0.01,
            0.02,
            0.07,
            0.15,
            0.1,
            0.14,
            0.15,
            0.3,
            0.5,
            0.6,
            0.7,
            0.72,
            0.85,
            0.99,
        ]
    )
    event = low > 0.2
    bins = s.calibration(low, event, who)
    assert sum(k["n"] for k in bins) == 15
    assert sum(k["mass"] for k in bins) == pytest.approx(1)
    assert all(k["people"] >= 5 for k in bins)
    assert sum(k["mass"] * k["observed"] for k in bins) == pytest.approx(
        other.macro(event, who).mean()
    )
    decisions = s.decision(low, event, who, 0.5)
    assert (decisions["tp"], decisions["fn"], decisions["fp"]) == (6, 1, 0)
    assert s.decision(low, event, who, 1.0)["pooledPrecision"] is None
    with pytest.raises(ValueError):
        s.calibration(low[:4], event[:4], who[:4])


def test_frozen_release_preserves_failure_and_no_trajectories():
    payload = m.WEIGHTS.read_bytes()
    fit = json.loads(payload)
    summary = json.loads(m.RESULT.read_text())
    assert summary["digest"] == sha256(payload).hexdigest()
    assert fit["plan"] == d.PLAN == summary["plan"]
    assert fit["issue"] == 15 and fit["target"] == [60, 90, 120]
    assert set(fit["coefficients"]) == {"history", "fusion", "motion", "emg"}
    assert len(fit["net"]) == 3 and all(
        np.shape(y[0]["w"]) == (27, 16) for y in fit["net"]
    )
    assert all(
        k not in fit for k in ("person", "task", "outcome", "trajectory", "cases")
    )
    rows = fake()
    assert (
        m.issue(fit, rows.history, rows.current)["network"].shape == rows.target.shape
    )
    for grid in ("base", "shifted"):
        row = summary[grid]
        n = row["forecast"]["n"]
        assert n == 3515 == sum(z["n"] for z in row["state"].values())
        assert n == sum(z["n"] for z in row["activity"].values())
        assert row["state"]["recent"]["n"] == 123 == row["audit"]["transitions"]
        assert row["forecast"]["methods"]["fusion"]["paired"]["high"][0] < 0
        assert row["state"]["later"]["methods"]["fusion"]["paired"]["delta"][0] > 0
        for det in row["detectors"].values():
            assert sum(b["n"] for b in det["calibration"]) == n
            assert all(b["people"] >= 5 for b in det["calibration"])
            for c in det["calls"]:
                assert sum(c[k] for k in ("tp", "fp", "tn", "fn")) == n
    first = summary["base"]["detectors"]["fusion"]["calls"][0]
    assert first["tp"] == 0 and first["fp"] == 4 and first["fn"] == 123


def test_only_complete_group_replays_enter_the_public_browser_bundle():
    from tools.evidence import rolling_effort_assets as assets

    assert assets.ASSET.read_text() == assets.packed()
    groups = json.loads(assets.REPLAY.read_text())
    assert len(groups) == 10
    assert sum(g["n"] for g in groups.values()) == 54
    for group in groups.values():
        frames = group["frames"]
        assert group["n"] >= 5
        assert [x["issued"] for x in frames] == list(range(-105, 121, 15))
        for i, record in enumerate(frames):
            assert set(record) == {"issued", "ratios", "history", "target", "forecasts"}
            assert len(record["ratios"]) == 12
            observed = np.asarray(record["target"])
            if i >= 2:
                assert frames[i - 2]["target"][1] == record["target"][0]
            for row in record["forecasts"].values():
                assert np.all(
                    np.abs(np.asarray(row["mean"]) - observed)
                    <= np.asarray(row["mae"]) + 2e-6
                )
