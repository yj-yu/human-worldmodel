"""Matching controls and training exposure identities without private data."""

from __future__ import annotations

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import log_pairing_study as study
from tools.evidence import log_pairing_train as t


def synthetic(groups=7):
    n = groups * 7
    ids = np.repeat(np.arange(groups), 7)
    logs = np.zeros((n, 48, 16), dtype=np.float32)
    logs[:, :, 12:] = 1
    logs[:, 6:8, 11] = 1
    for s in [0, 1, 2, 3, 4, 5]:
        logs[s::7, s, 2:6] = [1, 0.9, 0.6, 0.7]
    for s in [0, 1, 2]:
        logs[s::7, s + 31, 6] = 0.5
    values = np.full((n, 48, 2), 87, dtype=np.float32)
    values[:, :, 1] = 72
    values[:, 1:4, 0] = np.nan
    return t.d.Windows(ids, logs, values)


def test_control_match_preserves_person_and_fold_even_when_empty_rows_run_out():
    w = synthetic()
    partner, role = t.allocation(w)
    assert t.support(w) == {
        "people": 7,
        "windows": 49,
        "joint": 21,
        "controls_empty": 7,
        "controls_single": 14,
        "unmatched": 7,
    }
    np.testing.assert_equal(w.people, w.people[partner])
    np.testing.assert_equal(partner[partner[role == 1]], np.flatnonzero(role == 1))
    for k in range(7):
        train = t.m.split(w.people, k)[0]
        sub = w.subset(train)
        other, which = t.allocation(sub)
        np.testing.assert_equal(which, role[train])
        np.testing.assert_equal(np.flatnonzero(train)[other], partner[train])
    with pytest.raises(ValueError, match="match"):
        t.allocation(w.subset(role == 1))


def test_every_sample_keeps_sensor_inputs_and_exposure_in_both_arms_for_all_policies():
    w = synthetic(1)
    partner, role = t.allocation(w)
    x = t.m.assemble(w)
    t.verify_masks()
    a, b, c = [t.bank(arm) for arm in t.ARMS]
    logs = t.MEALS + t.MOTION
    keep = np.setdiff1d(np.arange(x.shape[-1]), logs)
    for policy in range(len(t.POLICIES)):
        normal = x * t.m.policy(*t.POLICIES[policy])
        joint, split, plain = [
            x[:, None] * table[role + 1, policy] for table in [a, b, c]
        ]
        np.testing.assert_equal(plain[:, 0], normal)
        np.testing.assert_equal(plain[:, 1], normal)
        np.testing.assert_equal(joint.sum(1), split.sum(1))
        for result in (joint, split):
            np.testing.assert_equal(result[..., keep], plain[..., keep])
            for i in np.flatnonzero(role):
                np.testing.assert_equal(result[i].sum(0)[:, logs], normal[i][:, logs])
        assert not (
            t.source.categories(split.reshape(-1, 48, len(t.d.INPUTS))) == 3
        ).any()
        for i in np.flatnonzero(role == 1):
            pair = [i, partner[i]]
            held = joint[pair][:, :, :, [12, 14]]
            other = split[pair[::-1]][:, :, :, [12, 14]]
            np.testing.assert_equal(held, other)
    assert t.bank(t.TOGETHER)[2, 0, 0, :, 12].all()
    assert t.bank(t.TOGETHER)[2, 0, 0, :, 14].all()


def test_shared_draws_and_odd_epoch_size():
    w = synthetic()
    partner, _ = t.allocation(w)
    idx, mode = t.draws(np.random.default_rng(83), w.weights(), partner)
    assert len(idx) == 50
    np.testing.assert_equal(idx[1::2], partner[idx[::2]])
    np.testing.assert_equal(mode[::2], mode[1::2])
    np.testing.assert_equal(
        mode, t.draws(np.random.default_rng(83), w.weights(), partner)[1]
    )
    with pytest.raises(ValueError):
        t.bank("mixed")


def test_person_paired_contrast_direction_on_synthetic_traces():
    w = synthetic()
    mask = np.ones_like(w.future[:, :, 0], dtype=bool)
    y = {
        arm: {"J": w.future + delta, "D": w.future}
        for arm, delta in zip(t.ARMS, [5, 8, 7], strict=True)
    }
    cell = study.cell(w, y, mask)
    assert cell["change"]["pulse"]["change"] == pytest.approx(-3)
    assert cell["change"]["glucose"]["improved"] == 7
    assert cell["change"]["normalized"]["limits"] == pytest.approx([-0.175, -0.175])
