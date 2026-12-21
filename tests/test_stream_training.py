"""Causality, recording boundaries, visibility and matched optimization."""

from __future__ import annotations

from collections import Counter

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import stream_data as s
from tools.evidence import stream_train as t


def sample(person=0, start=258, n=358):
    y = np.random.default_rng(person).normal(size=(n, 2)) * [15.0, 12.0] + [100.0, 75.0]
    y[np.arange(19, n, 27), 1] = np.nan
    diary = s.d.logs(start, n, [], [], Counter())
    diary[70, 2:6] = [1, 0.8, 0.5, 0.7]
    diary[89:103, 7] = 0.6
    return s.replay.Session(person, start, y.astype("float32"), diary)


def test_observation_updates_agree_across_midnight_and_chunk_boundaries():
    ss = sample()
    row = ss.series[None].copy()
    row[0, 40:81] = np.nan
    full, m = s.observe(row, states=True)
    prefix, last = s.observe(row[:, :53])
    before = last.copy()
    suffix, end = s.observe(row[:, 53:], last)
    np.testing.assert_array_equal(last, before)
    np.testing.assert_array_equal(np.concatenate([prefix, suffix], 1), full)
    np.testing.assert_array_equal(m[:, -1], end)
    assert np.all(full[0, 80, 2:4] == 0)
    np.testing.assert_equal(full[0, 80, :2], full[0, 39, :2])
    np.testing.assert_equal(full[0, 80, 4:6], [1, 1])
    np.testing.assert_allclose(m[0, 80, 4:], m[0, 39, 4:] * s.DECAY**41)
    np.testing.assert_equal(full[0, 81, 4:6], [0, 0])
    np.testing.assert_allclose(ss.diary[30, :2], [0, 1], atol=1e-7)
    history = np.array([[[200.0, np.nan]]])
    first, state = s.observe(history)
    np.testing.assert_allclose(
        first[0, 0], [5, 0, 1, 0, 0, 1, 3 / 25, 0, 9 / 25, 0, 1 / 25, 0]
    )
    _, after = s.observe(np.full((1, 144, 2), np.nan), state)
    np.testing.assert_allclose(after[:, 4:], state[:, 4:] / 2)
    with pytest.raises(ValueError):
        s.observe(np.empty((3, 3)))
    with pytest.raises(ValueError):
        s.observe(np.full((2, 3, 2), np.inf))


def test_only_fit_selection_checks_future_and_only_target_arrays_include_it():
    ss = sample()
    ss.series[:] = [102.0, 79.0]
    start = 84
    assert start in s.eligible(ss, False) and start in s.eligible(ss, True)
    subset = s.Locations(np.array([0]), np.array([0]), np.array([start]))

    def forecast_inputs():
        x, last = s.history([ss], subset, True)
        y = s.future([ss], subset, last)
        return x[:, :start], last, y

    past = forecast_inputs()
    ss.series[start:] = np.nan
    assert start in s.eligible(ss, False) and start not in s.eligible(ss, True)
    for a, b in zip(past, forecast_inputs(), strict=True):
        np.testing.assert_array_equal(a, b)
    assert s.eligible(ss, False).max() == start
    assert s.eligible(ss, True).max() <= start - 24
    edge = s.Locations(np.array([0]), np.array([0]), np.array([len(ss.series)]))
    assert np.isnan(s.gather([ss], edge, 0, 24)).all()
    outside = s.gather([ss], edge, 0, 24, diary=True)
    assert not np.any(outside[:, :, 2:])
    np.testing.assert_allclose(np.square(outside[:, :, :2]).sum(2), 1, atol=2e-7)


def test_both_visit_and_sensor_history_stay_in_the_correct_fold():
    sessions = [sample(i, n=116 + 4 * i) for i in range(14)] + [
        sample(1, start=2000, n=183)
    ]
    for k in range(7):
        group = t.membership(sessions, k)
        assert all(z.person % 7 not in {k, (k + 1) % 7} for z in group)
        assert sum(z.person == 1 for z in group) in {0, 2}
    idx = s.locations(sessions, True)
    np.testing.assert_allclose(np.bincount(idx.people, t.weights(idx)), 1 / 14)
    blocks = t.blocks(idx)
    for z in blocks:
        np.testing.assert_array_equal(idx.step[z.ids], z.left + z.final + 1)
        assert (z.final >= 0).all() and (z.final < 48).all()
        np.testing.assert_array_equal(idx.session[z.ids], z.rows)
    _, all_states = s.history(sessions, idx, True)
    for i in (1, len(sessions) - 1):
        part = s.locations([sessions[i]], True)
        _, only = s.history([sessions[i]], part, True)
        np.testing.assert_array_equal(all_states[idx.session == i], only)


def test_window_inputs_agree_with_fixed_model_and_hidden_values_are_erased():
    sessions = [sample()]
    idx = s.locations(sessions, True)
    recent, last = s.history(sessions, idx, False)
    future = s.future(sessions, idx, last)
    w = s.d.Windows(
        idx.people,
        s.gather(sessions, idx, -24, 24, diary=True),
        s.gather(sessions, idx, -24, 24),
    )
    np.testing.assert_array_equal(
        np.concatenate([recent, future], 1)[:, :, :22], s.m.assemble(w)
    )
    for mode in s.MODE:
        mask = s.visibility(mode)
        np.testing.assert_equal(mask[:22], s.m.policy(mode)[-1])
        assert (mask[16:] == 1).all()
    assert not (recent * s.visibility("H"))[:, :, 2:16].any()
    assert not (future * s.visibility("H"))[:, :, 2:16].any()
    assert not future[:, :, 18:20].any()
    with pytest.raises(ValueError):
        s.visibility("none")


def test_chronological_states_at_issue_and_loss_weights_are_paired():
    torch = pytest.importorskip("torch")
    torch.set_num_threads(1)
    group = [sample(3), sample(5, n=128), sample(5, n=257)]
    reference = None
    for arm in s.ARMS:
        dataset = t.Dataset(group, arm)
        rng = np.random.default_rng(200)
        past, future = dataset.masks(rng)
        summary = (
            dataset.index.step,
            dataset.index.session,
            past[:, :, :22].numpy(),
            future[:, :, :22].numpy(),
            dataset.weight.numpy(),
        )
        if reference is not None:
            for a, b in zip(reference, summary, strict=True):
                np.testing.assert_equal(a, b)
        reference = summary
        assert dataset.updates == sum(bool(len(x.ids)) for x in dataset.parts)
        assert dataset.weight.sum().item() == pytest.approx(1)
        assert dataset.weight[dataset.index.people == 3].sum().item() == pytest.approx(
            0.5
        )
        torch.manual_seed(1701)
        net = s.m.torch_model(len(s.columns(arm)) - 22)
        state = None
        with torch.no_grad():
            if dataset.long:
                expected = net.state(dataset.past * past)[0]
            else:
                expected = net.state(dataset.past * past[dataset.index.session])[1][0]
            for block in dataset.parts:
                z, state = dataset.encode(net, block, past, state)
                if len(block.ids):
                    target = (
                        expected[block.rows, block.left + block.final]
                        if dataset.long
                        else expected[block.ids]
                    )
                    torch.testing.assert_close(z[0], target)
                if state is not None:
                    assert not state.requires_grad
