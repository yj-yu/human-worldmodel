"""Older state controls across forced outages, folding and scoring."""

from __future__ import annotations

from collections import Counter

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import state_study as study

s, h, q, f = study.s, study.h, study.q, study.f


def records():
    rows = []
    for i, n in enumerate((380, 329)):
        y = np.random.default_rng(i).uniform((60, 50), (180, 115), size=(n, 2))
        y[60:74, 0] = np.nan
        y[86:101, 1] = np.nan
        diary = s.d.logs(252, n, [], [], Counter())
        diary[:, 2:] = 0.7
        rows.append(s.replay.Session(i, 252, y.astype("float32"), diary))
    return rows


def weights():
    torch = pytest.importorskip("torch")
    torch.manual_seed(197)
    nets = []
    for _ in range(2):
        net = s.m.torch_model(6)
        with torch.no_grad():
            net.state.weight_ih_l0[:, 22:].normal_(std=0.2)
        nets.append({k: v.detach().numpy().copy() for k, v in net.state_dict().items()})
    return nets


@pytest.mark.parametrize("key", [s.STREAM, s.WINDOW])
def test_window_branch_reproduces_ordinary_and_outage_endpoints(key):
    rows = records()
    idx = s.locations(rows, False)
    w = h.window(rows, idx)
    enc = q.encoder(rows, idx, key, weights())
    if key == s.STREAM:
        assert (idx.step == 24).sum() == len(rows)
        assert (enc.before[:, idx.step == 24] == 0).all()
    predicted = enc.branch(rows, idx, w)
    old = f.normal(rows, idx, enc.nets, key, "H")
    control = f.predict(rows, idx, enc.nets, key, old, "H")
    np.testing.assert_allclose(predicted, control, rtol=0, atol=3e-5)
    support = f.recoverable(rows, idx)
    subset = idx.subset(support)
    cut = q.subset(w, support)
    test = enc.subset(support)
    for n, actual, _ in f.outages(rows, subset, enc.nets, key):
        value = test.branch(rows, subset, cut, n).mean(0)
        np.testing.assert_allclose(value, actual, rtol=0, atol=3e-5)
    np.testing.assert_equal(predicted, enc.branch(rows, idx, w))


def test_held_out_hour_future_readings_and_diary_are_invisible_to_all_models():
    rows = records()
    idx = s.Locations(np.arange(2), np.arange(2), np.array([300, 300]))
    nets = weights()

    def branch(key):
        w = h.window(rows, idx)
        enc = q.encoder(rows, idx, key, nets)
        return enc.branch(rows, idx, w, 0)

    old = {key: branch(key) for key in q.ARMS}
    for item in rows:
        item.series[288:] = [146.7, 99.0]
        item.diary[:, 2:] = -1.0
    for key, expected in old.items():
        np.testing.assert_equal(expected, branch(key))
    assert not np.allclose(old["summary"], old["stream"])
    with pytest.raises(ValueError):
        branch("unknown")


def test_person_weights_and_reported_contrast_directions():
    ids = np.repeat(np.arange(10), np.arange(1, 11))
    truth = np.zeros((len(ids), 3, 2))
    truth[ids == 8, 1, 1] = np.nan
    paths = {
        key: np.ones_like(truth) * (10 - i + ids[:, None, None]) * s.d.SCALE
        for i, key in enumerate(q.ARMS)
    }
    row = study.summarize(ids, truth, paths)
    assert row["people"] == 9 and row["people_issued"] == 10
    assert row["mae"]["window"]["scaled"] == pytest.approx(10 + (45 - 8) / 9)
    for a, b in zip(q.ARMS[1:], q.ARMS[:-1], strict=True):
        delta = row["changes"][a + "_minus_" + b]
        assert delta["scaled"]["improved"] == 9
        assert delta["scaled"]["change"] == -1
        assert delta["glucose"]["change"] == -20
        assert delta["pulse"]["change"] == -15
    assert row["changes"]["mean_minus_window"]["scaled"]["change"] == -2
    assert row["changes"]["stream_minus_window"]["scaled"]["change"] == -6
    per_seed = study.summarize(ids, truth, {k: paths[k] for k in ("stream", "summary")})
    assert list(per_seed["changes"]) == [study.PRIMARY]
    assert per_seed["changes"][study.PRIMARY]["scaled"]["change"] == -1
    with pytest.raises(ValueError):
        study.summarize(ids, truth, {"stream": paths["stream"]})
