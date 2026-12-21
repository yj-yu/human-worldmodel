"""Scheduled co-exposures, multi-branch input masks and nested estimands."""

from __future__ import annotations

import json

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import composition_review as review
from tools.evidence import composition_score as score
from tools.evidence import composition_train as train

d, m = train.d, train.m


def mini(n=24):
    ids = np.arange(n) // 4
    logs = np.zeros((n, 48, 16), np.float32)
    logs[:, :, 12:] = 1
    logs[:, 3, 11] = 1
    logs[:, 28, 11] = 1
    logs[::4, 9, 2:6] = [1, 0.45, 0.2, 0.4]
    logs[::4, 33, 6] = 0.01
    logs[1::4, 26, 2] = 1
    logs[1::4, 26, 13] = 0
    logs[1::4, 28, 10] = 0.45
    logs[2::4, 23:26, 7] = 1
    logs[3::4, 26, 2:6] = [1, 1, 0.3, 0.45]
    readings = np.full((n, 48, 2), 80, np.float32)
    readings[:, 0:3, 1] = np.nan
    readings[:, 5, 0] = 96
    readings[:, 6:10, 0] = np.nan
    readings[:, 24:, 1] = 100
    return d.Windows(ids, logs, readings)


def test_train_filters_operate_on_whole_windows_and_keep_person_counts():
    w = mini()
    apart = train.selection(w, train.APART)
    assert apart.tolist() == [False, False, True, True] * 6
    assert train.selection(w, train.FUTURES).tolist() == [True, False, True, True] * 6
    assert train.selection(w, train.ALL).all()
    sampled = train.selection(w, train.RANDOM)
    assert np.array_equal(sampled, train.selection(w, train.RANDOM))
    assert not np.array_equal(apart, sampled)
    assert np.array_equal(np.bincount(w.people[apart]), np.bincount(w.people[sampled]))
    assert (
        np.flatnonzero(train.selection(w.subset(w.people == 4), train.RANDOM)).tolist()
        == (np.flatnonzero(sampled & (w.people == 4)) - 16).tolist()
    )
    assert train.counts(train.restrict(w, train.APART))["four_hours"]["both"] == 0
    with pytest.raises(ValueError):
        train.selection(w, "drop")


def test_four_inputs_keep_real_history_and_sleep_with_known_empty_dose():
    w = mini(4)
    x = m.assemble(w)
    for key in score.TRAJECTORIES:
        y = score.edit(x, key)
        np.testing.assert_equal(y[:, :24], x[:, :24])
        np.testing.assert_equal(y[:, :, 11:13], x[:, :, 11:13])
        np.testing.assert_equal(y[:, :, 14:], x[:, :, 14:])
        np.testing.assert_equal(y[:, :, :2], x[:, :, :2])
        if key in ("Z", "A"):
            assert (y[:, 24:, 2:6] == 0).all() and (y[:, 24:, 13] == 1).all()
        else:
            assert y[1, 26, 2] == 1 and y[1, 26, 13] == 0
            assert y[3, 26, 3] == 1
        assert bool(y[0, 33, 6]) == (key in ("A", "J"))
    np.testing.assert_equal(m.assemble(w), x)
    x[0, 25, 14] = 0
    with pytest.raises(ValueError):
        score.edit(x, "Z")


def test_bin_entry_order_missing_actions_ongoing_ties_and_walking():
    w = mini(4)
    w.logs[0, 33, 2] = 1
    w.logs[2, 28, 2] = 1
    masks = score.gates(w)
    assert masks["joint"].sum(1).tolist() == [15, 20, 20, 0]
    assert masks["meal_first"].sum(1).tolist() == [0, 20, 0, 0]
    assert masks["movement_first"].sum(1).tolist() == [0, 0, 20, 0]
    assert masks["same_bin"].sum(1).tolist() == [15, 0, 0, 0]
    assert masks["delayed"].sum(1).tolist() == [12, 17, 17, 0]
    assert masks["walking"].sum(1).tolist() == [15, 0, 0, 0]
    assert masks["no_previous_motion"].sum(1).tolist() == [15, 20, 0, 0]


def test_average_pairs_per_origin_then_origins_per_person_then_people():
    w = mini()
    w.readings[0, 24, 1] = np.nan
    gates = np.zeros((24, 24), bool)
    gates[::4, -1] = True
    gates[1, :] = True
    gates[0, 0] = True
    target = np.nan_to_num(w.future).astype(float)
    pred = target.copy()
    pred[0, -1, 0] += 20
    pred[1, 0, 0] += 20 * 24 * 3
    out = {"J": pred, "D": target}
    row, costs = score.cell(w, out, gates)
    assert (row["origins"], row["people"], row["pairs"]) == (7, 6, 30)
    np.testing.assert_allclose(costs["J"][0], [40, 0, 1])
    assert row["joint_minus"]["D"]["normalized"]["change"] == pytest.approx(1 / 6)
    assert row["joint_minus"]["D"]["normalized"]["tie"] == 5
    assert row["joint_minus"]["D"]["normalized"]["omission"] == pytest.approx([0, 0.2])
    gates[16:] = False
    summary, costs = score.cell(w, out, gates)
    assert "mae" not in summary and costs is None


def test_causal_reconstruction_matches_encoder_and_checks_interaction_support():
    w = mini(4)
    x = m.assemble(w)
    independent = review.features(w)
    np.testing.assert_allclose(independent, x, rtol=0, atol=1e-6)
    w.readings[:, 24:] = 125
    np.testing.assert_equal(review.features(w), independent)
    net, linear = train.base.restore(json.loads(train.base.FIT.read_bytes()))
    out = review.replay(net, w)
    difference = out["J"] - out["D"]
    assert np.max(np.abs(difference[~score.gates(w)["joint"]])) < 1e-9
    assert np.max(np.abs(difference[1, 4:])) > 0.01
    for key in score.TRAJECTORIES:
        val = score.edit(x, key)
        outputs = np.mean([m.numpy_predict(weights, val) for weights in net], axis=0)
        np.testing.assert_allclose(outputs, out[key], atol=1e-5)
    lm = {
        key: m.linear_predict(linear["F"], score.edit(x, key))
        for key in score.TRAJECTORIES
    }
    np.testing.assert_allclose(lm["J"], score.additive(lm), atol=1e-9)
