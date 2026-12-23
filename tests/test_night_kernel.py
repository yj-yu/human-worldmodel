"""Numerical and data boundary checks that do not need the recordings."""

import json

import numpy as np
import pytest

from tools.evidence import night_data as data
from tools.evidence import night_kernel as k
from tools.evidence import night_train as train
from tools.evidence import sleep


def fake_file(events):
    b = bytearray(b" " * 512)
    b[176:184] = b"23.50.00"
    b[184:192] = b"512     "
    b[192:197] = b"EDF+C"
    b[252:256] = b"1   "
    buf = bytearray(b"+0\x14\x14\x00")
    for t, d, label in events:
        buf.extend(f"+{t}\x15{d}\x14{label}\x14\x00".encode("ascii"))
    buf.extend(b"\0" * (len(buf) % 2))
    b[472:480] = str(len(buf) // 2).ljust(8).encode("ascii")
    return bytes(b + buf)


def test_lights_off_alignment_without_interpolating_gaps():
    blob = fake_file(
        [
            (30, 30, "Sleep stage 4"),
            (60, 30, "Sleep stage 3"),
            (120, 30, "Movement time"),
            (150, 60, "Sleep stage R"),
        ]
    )
    with pytest.raises(ValueError, match="Non-contiguous"):
        sleep.annotations(blob)
    assert sleep.annotations(blob, allow_gaps=True) == "?43?MRR"
    lights = (23 * 60 + 50) * 60
    labels = data.align(blob, lights - 30, True)
    assert labels[:9].tolist() == [-1, -1, 3, 3, -1, -1, 4, 4, -1]
    assert labels.shape == (data.EPOCHS,)
    with pytest.raises(ValueError, match="grid"):
        data.align(blob, lights - 5, True)
    late = data.align(
        fake_file([(0, 600, "Sleep stage W"), (600, 30, "Sleep stage 2")]), 0, False
    )
    assert late[0] == 2 and (late[1:] == -1).all()


@pytest.mark.parametrize("second", [15, 30, 75])
def test_gaps_cannot_hide_overlap_or_wrong_grid(second):
    f = fake_file([(0, 60, "Sleep stage 1"), (second, 60, "Sleep stage W")])
    with pytest.raises(ValueError, match="Non-contiguous"):
        sleep.annotations(f, allow_gaps=True)


def series(values):
    return data.Night(0, np.array(values, dtype=np.int8))


def test_only_adjacent_scored_labels_enter_targets_and_memory():
    a = series([1, 1, 2, 3, -1, 4, 2, 4])
    b = series([0, 2, 2, 4, -1, 4, 2, 4])
    obs = k.design([a, b], 8)
    assert obs.valid[:, 0].tolist() == [True] * 4 + [False] * 2 + [True] * 2
    assert [(s.start, s.stop, j) for s, j in train.segments(obs)] == [
        (0, 4, 0),
        (6, 8, 0),
        (0, 4, 1),
        (6, 8, 1),
    ]
    assert len(obs.pairs()[0]) == 12
    np.testing.assert_equal(obs.features[6:, 0], obs.features[6:, 1])
    np.testing.assert_equal(obs.features[6, 0, 14:], np.tile(k.HOT[4], 3))
    np.testing.assert_equal(obs.features[7, 0, 9:14], k.HOT[4])
    assert obs.features[6, 0, 1] == 6 / 960
    # The current run at t=2 has lasted two epochs. Its predecessor is W.
    assert obs.features[2, 0, 5] == pytest.approx(np.log(3) / 4)
    assert obs.features[2, 0, 9] == 1
    expected = np.exp(-1 / np.array([2, 15, 60]))
    np.testing.assert_allclose(obs.features[2, 0, 14::5], expected)
    np.testing.assert_allclose(obs.features[2, 0, 15::5], 1 - expected)
    for method in k.METHODS:
        predictor = k.Predictor(json.loads(k.OUT.read_text()))
        p = predictor.observe(method, obs)
        np.testing.assert_allclose(p[6:, 0], p[6:, 1], atol=1e-13)
        np.testing.assert_equal(p[0, 0], p[0, 1])


def test_offset_gradient_with_large_logits():
    rng = np.random.default_rng(313)
    x = rng.normal(size=(51, 6))
    y = k.HOT[rng.integers(0, 5, size=51)]
    base = np.log([0.9, 0.01, 0.04, 0.02, 0.03])
    w = rng.normal(size=30) * 12
    value, grad = train.objective(w, x, y, base)
    assert np.isfinite(value)
    delta = rng.normal(size=30)
    step = 1e-5
    slope = (
        train.objective(w + step * delta, x, y, base)[0]
        - train.objective(w - step * delta, x, y, base)[0]
    ) / (2 * step)
    assert slope == pytest.approx(delta @ grad, abs=1e-6)
    smooth = train.table(np.array([0, 0, 2]), np.array([1, 1, 2]), 3)
    np.testing.assert_allclose(smooth[1], [0.2] * 5)
    assert smooth[0, 1] == pytest.approx(2.5 / 4.5)


@pytest.mark.parametrize("method", k.METHODS)
def test_free_draws_are_observed_forecasts_of_their_own_past(method):
    fit = json.loads(k.OUT.read_text())
    assert fit["plan"] == train.PLAN and fit["stages"] == list(data.STAGES)
    pred = k.Predictor(fit)
    u = np.random.default_rng(2520).random((960, 4))
    path = pred.draws(method, u)
    obs = k.design([series(row) for row in path.T])
    p = pred.observe(method, obs)
    np.testing.assert_allclose(p.sum(axis=-1), 1.0, atol=2e-15)
    assert (p > 0).all() and np.isfinite(p).all()
    assert np.array_equal(
        (np.cumsum(p[:, :, :4], axis=2) <= u[:, :, None]).sum(axis=2), path
    )
    # Later draws cannot alter the simulated prefix, even across batch sizes.
    np.testing.assert_equal(path[:110, :2], pred.draws(method, u[:110, :2]))
    if method in pred.linear:
        _, c, x, _ = obs.pairs()
        w = pred.linear[method]
        z = np.einsum("ij,ijk->ik", x[:, : w.shape[1]], w[c])
        np.testing.assert_allclose(
            p.reshape(-1, 5), k.softmax(z + pred.offset[c]), atol=1e-12
        )


def test_numpy_gru_matches_pytorch_if_available():
    torch = pytest.importorskip("torch")
    net = k.Predictor(json.loads(k.OUT.read_text()))
    cell = torch.nn.GRU(5 + k.DURATION, k.CELLS, dtype=torch.float64)
    cell.load_state_dict(
        {name: torch.from_numpy(net.recurrent[name]) for name in cell.state_dict()}
    )
    x = k.design([series([0, 1, 2, 2, 3, 2, 4])], 7)
    v = np.concatenate((k.HOT[x.current], x.features[:, :, : k.DURATION]), axis=2)
    with torch.no_grad():
        h, _ = cell(torch.from_numpy(v))
    z = h.numpy() @ net.recurrent["weight"].T + net.recurrent["bias"]
    expected = k.softmax(z[:, 0, :] + net.offset[x.current[:, 0]])
    np.testing.assert_allclose(
        net.observe("recurrent", x)[:, 0, :], expected, atol=1e-13
    )
