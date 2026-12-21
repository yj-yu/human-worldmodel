"""Synthetic chronology, partial observation and weight checks for a trained observer."""

from __future__ import annotations

from math import exp

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import arrival_train as train

a = train.a
s = a.stream


@pytest.fixture
def single_thread():
    torch = pytest.importorskip("torch")
    threads = torch.get_num_threads()
    try:
        torch.set_num_threads(1)
        yield torch
    finally:
        torch.set_num_threads(threads)


def timeline(n=120, people=3):
    times = np.arange(n)
    logs = np.zeros((people, n, 16), np.float32)
    logs[:, :, :2] = np.stack((np.sin(times / 24), np.cos(times / 24)), axis=-1)
    logs[:, :, 12:] = 1
    logs[:, 21, 2:6] = (1, 1.5, 0.6, 0.3)
    logs[:, 23, 2:6] = (1, 0.9, 1.2, 0.6)
    logs[:, 29:32, 6] = [1, 1, 0.5]
    logs[:, 37:45, 7] = 1
    obs = np.stack((98 + times / 6, 70 + np.sin(times / 8) * 20), axis=1)
    sensors = np.repeat(obs[None].astype(np.float32), people, axis=0)
    sensors[:, 18, 0] = np.nan
    sensors[:, 39, 1] = np.nan
    return logs, sensors


def test_exact_two_stage_response_with_overlap_and_unknown_future():
    raw, _ = timeline(60, 1)
    event = a.inputs(raw, "F")
    event[:, 24:] = a.inputs(raw[:, 24:], "H")
    x, mem = a.features(event, checkpoints=True)
    np.testing.assert_allclose(x[0, 21:26, 2], [0.5, 0.5, 0.8, 0.3, 0.3])
    np.testing.assert_allclose(x[0, :, 2:5].sum(0), [2.4, 1.8, 0.9], atol=1e-6)
    assert not x[0, 24:, 26:28].any()
    assert not x[0, 24:, 14:26].any()
    for peak, tau in enumerate(a.TAU):

        def primitive(t, tau=tau):
            z = max(t, 0) / tau
            return tau * (1 - exp(-z) * (1 + z))

        for j in range(21, len(x[0])):
            for col in range(3):
                expected = 0.0
                for i in (21, 23):
                    dt = (j + 1 - i) * 5
                    expected += (
                        float(event[0, i, 2 + col])
                        * (primitive(dt) - primitive(dt - 15))
                        / 15
                    )
                assert x[0, j, 5 + 3 * peak + col] == pytest.approx(
                    exp(1) * expected, abs=2e-7
                )
    assert not mem[0, 26, :6].any()
    assert mem[0, 25, 0] == pytest.approx(0.3)


def test_masks_update_each_signal_only_after_observation():
    logs, pairs = timeline()
    pairs[:, 24:, 1] = np.nan
    logs[:, 21, 13] = 0
    logs[:, 42, 14] = 0
    events = a.inputs(logs, "F")
    assert not events[:, 21, 2:5].any()
    assert not events[:, 42, 5:11].any()
    for p in ("H", "M"):
        assert not a.inputs(logs, p)[:, :, 5:11].any()
    x, h = a.features(events, a.normalize(pairs), checkpoints=True)
    assert not x[:, 0, a.LEVELS].any()
    assert (x[:, 0, a.AGE] == 1).all()
    assert (h[:, 19, -2:] == [1, 0]).all()
    assert (h[:, 26, -2:] == [0, 2]).all()
    assert (h[:, -1, -2:] == [0, 24]).all()
    assert np.array_equal(x[:, 24, 29], x[:, -1, 29])
    assert np.array_equal(x[:, 24, 31], x[:, -1, 31])
    changed = a.normalize(pairs)
    changed[:, 38:] = 0
    z, _ = a.features(events, changed)
    assert np.array_equal(x[:, :39], z[:, :39])
    assert not np.array_equal(x[:, 39], z[:, 39])


def test_open_loop_with_and_without_missing_observation_frames(single_thread):
    torch = single_thread
    logs, pairs = timeline()
    y = a.normalize(pairs)
    event = a.inputs(logs, "F")
    x, h = a.features(event, y, checkpoints=True)
    origin = h[:, 24].copy()
    branch, _ = a.features(event[:, 24:], initial=h[:, 24])
    copy, _ = a.features(event[:, 24:], np.full_like(y[:, 24:], np.nan), h[:, 24])
    assert np.array_equal(branch, copy)
    assert np.array_equal(origin, h[:, 24])
    net = a.model().eval()
    with torch.no_grad():
        _, _, states = net(torch.from_numpy(x[:, :24]), torch.from_numpy(y[:, :24]))
        bc = torch.from_numpy(branch)
        p = net(bc, None, states[:, -1])
        q = net(bc, torch.full((*bc.shape[:2], 2), torch.nan), states[:, -1])
        for u, v in zip(p, q, strict=True):
            torch.testing.assert_close(u, v, rtol=0, atol=0)
        # A new reading at +5 cannot change the distribution issued for that bin.
        z = net(bc[:, :1], torch.zeros((3, 1, 2)), states[:, -1])
        for u, v in zip(p[:2], z[:2], strict=True):
            torch.testing.assert_close(u[:, :1], v, rtol=0, atol=0)
        assert not torch.equal(z[2], p[2][:, :1])


def test_poisoning_future_sensors_changes_targets_only_at_that_fork(single_thread):
    torch = single_thread
    logs, pairs = timeline(180)

    def build():
        return train.Dataset(
            [s.replay.Session(i % 2, 0, pairs[i], logs[i]) for i in range(len(logs))]
        )

    d = build()
    pairs[:, 24:] = 180
    other = build()
    at = d.index.step == 24
    assert at.sum() == 3
    assert torch.equal(d.prefix[:, :, :24], other.prefix[:, :, :24])
    assert torch.equal(d.branches[:, :, at], other.branches[:, :, at])
    assert not torch.equal(d.targets[at], other.targets[at])
    assert not torch.equal(d.branches[0, 0, at], d.branches[1, 0, at])
    assert d.weight[d.index.people == 0].sum().item() == pytest.approx(0.5)
    assert d.weight[d.index.people == 1].sum().item() == pytest.approx(0.5)
    net = a.model()
    h = None
    masks = d.draw(np.random.default_rng(14))
    for b in d.blocks:
        loss, h = d.loss(net, b, masks, h)
        assert torch.isfinite(loss)
        assert not h.requires_grad
        loss.backward()
        for p in net.parameters():
            assert p.grad.isfinite().all()


def test_session_splitting_and_guards():
    logs, pairs = timeline()
    group = [
        s.replay.Session(i, 0, pairs[0], logs[0]) for i in [0, 1, 1, 2, 3, 0, 4, 5, 6]
    ]
    for k in range(7):
        assert {z.person for z in train.prev.membership(group, k)} == set(range(7)) - {
            k,
            (k + 1) % 7,
        }
    assert train.prev.membership(group, 7) == group
    with pytest.raises(ValueError):
        a.inputs(logs, "unknown")
    with pytest.raises(ValueError):
        a.features(a.inputs(logs, "H"), pairs[:, 1:])
    with pytest.raises(ValueError):
        a.normalize(np.array([[1, np.inf]]))
    with pytest.raises(ValueError):
        a.tick(a.blank(1), np.zeros((2, 13)))
