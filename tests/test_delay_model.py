"""Synthetic, independent checks for DELAY_PROTOCOL.md."""

from __future__ import annotations

import json
import shutil
from collections import Counter
from datetime import timedelta

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import delay_assets as assets
from tools.evidence import delay_model as lag
from tools.evidence import delay_plot
from tools.evidence import delay_score as s
from tools.evidence import delay_verify as verify

d, b = s.data, s.base


def group():
    # Same participant in two recordings. Rows 0-1 and 2-3 overlap.
    record = np.repeat([0, 1, 2, 3, 4, 5], 6)
    people = np.maximum(0, record - 1)
    steps = np.tile([0, 18, 42, 54, 84, 108], 6)
    x = np.zeros((len(record), 48, 16), np.float32)
    x[:, :, 12:] = 1
    x[:, 29, 2:6] = [1, 1, 0.3, 0.1]
    x[0, 29, 3] = 2
    x[0, 29, 7] = 0.25
    x[1, 29, 3:6] = 0
    x[1, 29, 13] = 0
    x[5, 29, 2:6] = 0
    x[5, 18, 2:6] = [1, 0.7, 1, 0.6]
    x[8, 29, 2:6] = 0
    x[8, 30, 2:6] = [1, 0.3, 0.6, 0.9]
    r = np.ones((len(record), 48, 2), np.float32) * np.array([99, 60], np.float32)
    return s.Group(d.Windows(people, x, r), record, steps)


def test_inclusive_origin_and_exclusive_30_no_skipping_adjacent_meals():
    g = group()
    chosen = g.selection()
    assert chosen["meal"].sum() == 34
    np.testing.assert_array_equal(np.flatnonzero(chosen["other"]), [5, 8])
    np.testing.assert_array_equal(np.flatnonzero(chosen["carry"]), [5])
    assert np.all(chosen["all"])
    np.testing.assert_array_equal(
        g.pairs()[:6], [[1, 2], [3, 4], [7, 9], [9, 10], [10, 11], [13, 14]]
    )
    assert len(g.pairs()) == 17
    with pytest.raises(ValueError):
        s.Group(g.w, g.recording, g.step[::-1])
    with pytest.raises(ValueError):
        s.Group(g.w, g.recording[:-1], g.step)


def test_policy_applies_before_convolution_and_keeps_a_partial_pulse():
    g = group()
    x = b.assemble(g.w)[:1]
    x[:, 23, 2:6] = [1, 0.6, 1.3, 0.5]
    x[:, 24, 2:6] = [1, 0.1, 0.1, 0.8]
    x[:, 29, 2:6] = 0
    full = lag.augment(x)
    hidden = lag.augment(x * b.policy("H"))
    time = lag.augment(x * b.policy("T"))
    assert np.array_equal(full[:, :24], hidden[:, :24])
    assert np.array_equal(full[:, :, 22:25], time[:, :, 22:25])
    assert np.array_equal(hidden[:, :, 25:], time[:, :, 25:])
    # Independently sum the left-edge minute inputs through the bin boundary.
    times = np.arange(1, 26) * 5
    dose = np.exp(-0.5 * ((np.arange(46) + 0.5 - 8) / 6) ** 2)
    expected = []
    for minute in times:
        lagged = np.maximum(minute - np.arange(46), 0)[:, None] / np.array(
            [20, 50, 105]
        )
        kernel = (dose / dose.sum()) @ (lagged**2 * np.exp(2 - 2 * lagged))
        expected.append(np.outer([1, 0.6, 1.3, 0.5], kernel).ravel())
    np.testing.assert_allclose(hidden[0, 23:, 22:], expected, atol=2e-7)
    np.testing.assert_allclose(
        full[0, 24:, 22:25],
        np.array(expected)[1:, :3] + np.array(expected)[:-1, :3],
        atol=2e-7,
    )
    assert np.any(hidden[:, 24:, 22:] > 0)
    assert np.array_equal(lag.augment(x * b.policy("A"))[:, :, 22:], hidden[:, :, 22:])
    assert np.array_equal(lag.augment(x * b.policy("M"))[:, :, 22:], full[:, :, 22:])
    assert not lag.augment(x, "zero")[:, :, 22:].any()
    response = lag.augment(x, "instant")[:, :, 22:]
    np.testing.assert_allclose(
        (response**2).sum(axis=2), (x[:, :, 2:6] ** 2).sum(axis=2), atol=5e-7
    )
    for wrong in [x[:, :0], x[:, :, -1], x * np.nan]:
        with pytest.raises(ValueError):
            lag.augment(wrong)


def test_switch_future_meal_flags_only_and_respect_shared_prefix():
    g = group()
    x = b.assemble(g.w)
    saved = x.copy()
    cross = s.swap(x, np.array([[0, 1]]))
    assert np.array_equal(x, saved)
    assert np.array_equal(cross[:, :24], x[:2, :24])
    assert np.array_equal(cross[:, :, 6:12], x[:2, :, 6:12])
    assert np.array_equal(cross[:, :, 14:], x[:2, :, 14:])
    assert cross[0, 29, 13] == 0 and cross[1, 29, 3] == 2
    assert cross[0, 29, 2] == 1 and not cross[0, 29, 3:6].any()
    np.testing.assert_array_equal(
        lag.augment(x[:2])[:, :29], lag.augment(cross)[:, :29]
    )
    np.testing.assert_array_equal(
        lag.augment(cross[:, :22]), lag.augment(x[:2])[:, :22]
    )
    np.testing.assert_array_equal(
        lag.augment(x[:2] * b.policy("H")), lag.augment(cross * b.policy("H"))
    )


def test_estimates_cancel_level_keep_motion_and_balance_participants():
    last = np.array([[[80.0, 70.0], [98.0, 53.0]]])
    future = np.full((1, 2, 3, 2), [92.0, 70.0])
    crossed = future.copy()
    crossed[0, 0] += np.array([4, 2])
    crossed[0, 1] += np.array([6, -2])
    p, signs = s.branches(future, crossed, last)
    assert p["actual"][0, 0].tolist() == [-18, 17]
    assert p["swapped"][0, 0].tolist() == [-16, 13]
    assert p["shared"][0, 0].tolist() == [-1, 2]
    assert signs.tolist() == [[-1.0, 1.0]]
    n = np.array([0, 0, 0, 0, 1, 2, 3, 4])
    estimates = {"all": np.repeat(n[:, None, None], 6, axis=1).reshape(len(n), 3, 2)}
    zero = np.zeros_like(estimates["all"])
    a = s.summarize(n, s.errors(estimates, zero), [("all", "all")])
    assert a["people"] == 5 and a["windows"] == 8
    assert a["pulse"]["mae"]["all"] == 2
    assert a["pulse"]["changes"]["all-all"]["tied"] == 5
    assert "omitted" in s.summarize(n[:3], {}, [])
    with pytest.raises(ValueError):
        s.errors(estimates, zero[:, :2])


def test_frozen_summary_provenance_and_adapter():
    fit = assets.model()
    report = json.loads((assets.HERE / "delay_results.json").read_text())
    assert delay_plot.render(report) == delay_plot.PLOT.read_text()
    assert report["plan"] == fit["protocol"] == lag.PLAN
    assert report["fit"] == assets.LOCK
    assert fit["train"] == {"people": 56, "windows": 22006}
    assert fit["channels"] == list(d.INPUTS + lag.EXTRA)
    assert fit["filter"]["peak_minutes"] == list(lag.food.PEAKS)
    assert fit["filter"]["minute_count"] == len(lag.food.pulse())
    assert assets.render() == assets.ASSET.read_text()
    for site in ["brno", "duke"]:
        data = report[site]
        assert (
            data["meal"]["windows"] + data["other"]["windows"] == data["all"]["windows"]
        )
        for j in s.TASKS:
            for k in s.MODELS:
                assert sum(data["pairs"][j]["directions"][k].values()) == pytest.approx(
                    1, abs=2e-6
                )
    summary = assets.evidence()
    assert (summary["people"], summary["windows"]) == (14, 422)
    assert summary["glucose"]["limits"][0] < 0 < summary["glucose"]["limits"][1]
    assert summary["glucose"]["delay"] > summary["glucose"]["original"]
    assert report["duke"]["pairs"]["pairs"] == 284


def test_sensor_and_input_masks_match_javascript_across_midnight():
    if not shutil.which("node"):
        pytest.skip("Node required")
    meals = [
        ("2000-01-01 23:38:00", 76, 10, 30),
        ("2000-01-01 23:58:00", 40, 8, 10),
        ("2000-01-02 00:01:00", None, 2, 10),
        ("2000-01-02 00:13:00", 315, 72, 25),
        ("2000-01-02 00:37:00", 61, 19, 2),
    ]
    steps = [
        ("walk", d.EPOCH + timedelta(minutes=1434), d.EPOCH + timedelta(minutes=1458))
    ]
    logs = np.stack(
        [d.logs(264, 48, meals, steps, Counter(), movement=k) for k in (True, False)]
    )
    assert logs[0, :, 6].sum() > 0 and not logs[1, :, 6:12].any()
    assert not logs[1, :, 14:16].any()
    r = group().w.readings[:2].copy()
    r[:, 9:12, 0] = np.nan
    r[:, 16, 1] = np.nan
    r[0, 18:21, 0] = 137.0
    r[1, 20:24, 1] = 113.0
    x = np.concatenate([logs, b.sensors(r[:, :24])], axis=-1)
    checked = verify.compare(x, torch=False)
    assert checked["features"] < 1e-6 and checked["numpy"] < 1e-5


def test_identical_seeded_transition_before_learning():
    torch = pytest.importorskip("torch")
    torch.set_num_threads(1)
    x = b.assemble(group().w)
    for seed in b.SEEDS:
        torch.manual_seed(seed)
        ref = b.torch_model()
        torch.manual_seed(seed)
        new = b.torch_model(12)
        assert not new.state.weight_ih_l0[:, 22:].detach().numpy().any()
        for policy in b.MODES:
            u = torch.from_numpy(x * b.policy(policy))
            for kind in lag.KINDS:
                z = lag.Training(kind)(u)
                np.testing.assert_allclose(
                    z.numpy(), lag.augment(u.numpy(), kind), atol=2e-7
                )
                torch.testing.assert_close(ref(u), new(z), atol=2e-6, rtol=0)
