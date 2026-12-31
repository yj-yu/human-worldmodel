"""Reproducible synthetic checks for the immediate and delayed readings."""

import json
from dataclasses import replace
from hashlib import sha256

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import effort_onset_data as d
from tools.evidence import effort_onset_model as m
from tools.evidence import effort_onset_score as s
from tools.evidence import effort_onset_verify as verify


def device(hz, n):
    times = np.arange(70 * hz, dtype=float) / hz
    wave = 2 + np.sin(2 * np.pi * times)
    values = np.outer(1 + np.arange(n), wave * np.where(times >= 35, 2, 1))
    return d.grid.Signal(times, values)


def test_time_bounds_for_both_decisions_and_per_channel_gain_invariance():
    emg, imu = device(50, 16), device(128, 12)
    now, counts = d.sequence(emg, imu, 30, "now")
    later, counts2 = d.sequence(emg, imu, 30, "later")
    assert not counts.any() and not counts2.any()
    np.testing.assert_allclose(now[:7], 0, atol=1e-12)
    np.testing.assert_allclose(later[7:], 1, atol=1e-12)
    np.testing.assert_array_equal(now, later[:9])
    fit = json.loads(m.PATH.read_text())
    predictions = m.issue(fit, now[None], "now")
    for x in (emg, imu):
        x.values[:, 45 * x.t.size // 70 :] = np.nan
    current, _ = d.sequence(emg, imu, 30, "now")
    np.testing.assert_array_equal(current, now)
    check = m.issue(fit, current[None], "now")
    for key in m.METHODS:
        np.testing.assert_array_equal(predictions[key], check[key])
    delayed, loss = d.sequence(emg, imu, 30, "later")
    np.testing.assert_array_equal(loss[9:, :2], np.tile([16, 4], (3, 1)))
    assert not np.array_equal(delayed, later)
    for x in (emg, imu):
        x.values[:, np.searchsorted(x.t, 60) :] = 1e11
    np.testing.assert_array_equal(delayed, d.sequence(emg, imu, 30, "later")[0])
    for x in (emg, imu):
        x.values[:] *= np.linspace(0.02, 4, len(x.values))[:, None]
    np.testing.assert_allclose(d.sequence(emg, imu, 30, "now")[0], now, atol=1e-12)
    for mode, block in (("now", later), ("later", now), ("unknown", now)):
        with pytest.raises(ValueError):
            m.issue(fit, block[None], mode)


def test_invalid_baselines_clipping_and_one_sided_observations():
    raw = np.ones((9, 20))
    raw[:3, 0] = 0
    raw[:2, 1] = np.nan
    raw[:4, 8] = np.inf
    raw[7, 8:10] = [0.125, 4]
    raw[7, 1] = 16
    raw[7, 10] = 1 / 32
    raw[8, 16] = 1 / 32
    raw[7, 18] = 0
    z, checks = d.normalize(raw)
    assert z[7, 0] == 0 and z[7, 1] == 2.5 and z[7, 2] == -1.5
    assert z[8, 8] == -3 and z[7, 10] == 0
    assert checks[7].tolist() == [2, 1, 2, 0, 0, 1]
    assert checks[0].tolist() == [3, 0, 0, 0, 1, 1]
    assert checks[8].tolist() == [2, 0, 0, 1, 0, 1]
    with pytest.raises(ValueError):
        d.normalize(raw[:8])
    with pytest.raises(ValueError):
        m.inputs((z * 3)[None], "now")


def synthetic():
    rng = np.random.default_rng(67102)
    owners = np.repeat(np.arange(10), np.arange(14, 24))
    n = len(owners)
    label = np.arange(n) % 5 == 1
    series = rng.normal(0, 0.15, size=(n, 12, 12))
    series[label, 7:] += rng.normal(0.25, 0.1, size=(label.sum(), 5, 1))
    ratio = series[:, 6:9].mean(axis=1)
    index = np.zeros((n, 5), dtype=int)
    index[:, 0] = owners
    index[:, 2] = np.arange(n)
    return d.Samples(owners, label, label * 7.0, ratio, series, index)


def test_fit_does_not_read_future_bins_or_held_out_people():
    data = synthetic()
    for mode, n in d.STEPS.items():
        z = data.series[:, :n]
        inputs = m.inputs(z, mode)
        assert inputs["both"].shape == (len(z), 64 if mode == "now" else 96)
        for k, x in verify.reference_inputs(z).items():
            np.testing.assert_allclose(inputs[k], x, atol=1e-13)
    params = m.train(data, 5)
    held = data.person == 5
    y = data.event ^ held
    altered = replace(
        data,
        event=y,
        delay=y * 4.0,
        ratios=np.where(held[:, None], 3, data.ratios),
        series=np.where(held[:, None, None], -1.2, data.series),
    )
    assert params == m.train(altered, 5)
    changed = data.series.copy()
    changed[:, 9:] = 0
    late = m.train(replace(data, series=changed), 5)
    assert params["now"] == late["now"]
    assert params["later"] != late["later"]
    with pytest.raises(ValueError):
        m.train(data, 11)


def test_weighted_gradient_ties_and_lag_accounting():
    data = synthetic()
    y = data.event.astype(float)
    x = m.inputs(data.series[:, :9], "now")["waist"]
    w = d.grid.d.weights(data.person) / len(data)
    params = m.start_network(x.shape[1], m.logit(y, w), 6701)
    g = m.gradient(x, y, w, params)

    def loss():
        _, u = m.hidden(x, params)
        return w @ (np.logaddexp(0, u) - y * u) + 0.002 * sum(
            np.square(params[j]).sum() for j in (0, 2)
        )

    for j, k in enumerate(((2, 4), 3, 0, 0)):
        v = params[j]
        old = v[k]
        v[k] = old + 1e-6
        plus = loss()
        v[k] = old - 1e-6
        minus = loss()
        v[k] = old
        assert g[j][k] == pytest.approx((plus - minus) / 2e-6, abs=1e-9)
    assert s.ap(np.ones(len(y)), data.event) == pytest.approx(y.mean())
    tp = s.decision(data, np.full(len(y), 0.5), 15, 0.5)
    assert tp["tp"] == y.sum() and tp["fn"] == 0
    assert tp["latency"]["quartiles"] == [22] * 3
    assert s.latency(data, data.event & (data.person < 4), 0)["quartiles"] is None


def test_published_detections_keep_both_clocks_and_the_unsuccessful_baseline():
    table = json.loads(m.RESULT.read_bytes())
    model = json.loads(m.PATH.read_bytes())
    assert table["plan"] == model["plan"] == d.PLAN
    assert table["digest"] == sha256(m.PATH.read_bytes()).hexdigest()
    assert model["bins"] == {"now": 9, "later": 12}
    assert set(model["now"]) == set(model["later"]) == set(m.VIEWS)
    for grid, counts in {
        "base": [(0, 4), (54, 11), (65, 16), (73, 22)],
        "shifted": [(2, 3), (50, 13), (65, 17), (72, 25)],
    }.items():
        q = table[grid]
        assert q["n"] == 3515 and q["events"] == 123 and q["people"] == 10
        items = q["methods"]
        assert set(items) == set(s.SCORES)
        assert items["now_both"]["vs_original"]["high"] < 0
        for key, (tp, fp) in zip(
            ("original", "now_both", "later_both", "later_network"), counts, strict=True
        ):
            call = items[key]["calls"][0]
            assert (call["tp"], call["fp"]) == (tp, fp)
        for row in items.values():
            assert all(b["people"] >= 5 for b in row["calibration"])
            assert sum(b["n"] for b in row["calibration"]) == 3515
    assert table["base"]["methods"]["later_both"]["vs_now_both"]["high"] > 0


def test_groups_match_previous_cases_and_fitted_scores():
    from tools.evidence import effort_onset_assets as assets

    assert assets.ASSET.read_text(encoding="utf-8") == assets.packed()
    replay = json.loads(assets.REPLAY.read_bytes())
    assert len(replay) == 10 and sum(v["n"] for v in replay.values()) == 54
    assert all(len(v["frames"]) == 16 for v in replay.values())
