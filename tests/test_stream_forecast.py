"""Streaming checkpoints, forecast independence and horizon-specific support."""

from __future__ import annotations

from collections import Counter

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import stream_data as s
from tools.evidence import stream_forward as f
from tools.evidence import stream_review as review
from tools.evidence import stream_score as score
from tools.evidence import stream_study as study


def sample(n=432, person=0):
    clock = 232 + person
    values = np.random.default_rng(person).normal(size=(n, 2)) * [21.0, 11.0] + [
        102.0,
        75.0,
    ]
    logs = s.d.logs(clock, n, [], [], Counter())
    logs[301, 2:6] = [1, 0.91, 0.56, 0.36]
    logs[311:317, 7] = 1
    return s.replay.Session(person, clock, values.astype(np.float32), logs)


def random_nets():
    torch = pytest.importorskip("torch")
    torch.manual_seed(901)
    # Ensure every summary has a nonzero input weight.
    result = []
    for _ in range(2):
        net = s.m.torch_model(6)
        with torch.no_grad():
            net.state.weight_ih_l0[:, 22:].normal_(std=0.25)
        result.append({k: v.detach().numpy() for k, v in net.state_dict().items()})
    return result


def test_score_counts_missing_targets_by_channel_then_people_once():
    ids = np.repeat(np.arange(7), np.arange(2, 9))
    observed = np.zeros((len(ids), 3, 2))
    observed[ids == 5, 1, 0] = np.nan
    a = np.broadcast_to(ids[:, None, None] + 1, observed.shape) * [20, 15.0]
    b = np.zeros_like(a)
    observed[-1, -1, 0] = np.nan
    result = score.summary(ids, observed, {"stream": a, "window": b}, ids < 7)
    assert result["people"] == 6 and result["people_issued"] == 7
    assert result["available"][1, 0] == len(ids) - 7
    assert result["used"][2, 0] == len(ids) - 8
    assert result["mae"]["stream"]["scaled"] == pytest.approx(
        np.mean([1, 2, 3, 4, 5, 7])
    )
    assert result["changes"]["stream_minus_window"]["scaled"]["improved"] == 0
    tiny = score.summary(ids, observed, {"stream": a, "window": b}, ids <= 3)
    assert tiny["people"] == 4 and "mae" not in tiny and "changes" not in tiny
    with pytest.raises(ValueError):
        score.summary(ids, observed, {"stream": observed}, ids < 7)


@pytest.mark.parametrize("arm", ["window", "stream"])
def test_every_state_and_trajectory_agrees_with_separate_numpy_loop(arm):
    sessions = [sample(), sample(527, 1)]
    sessions[0].series[132:204, 1] = np.nan
    sessions[0].series[3:5, 0] = np.nan
    index = s.locations(sessions, False)
    checks = {arm: {}}
    runs = study.grouped_fit(sessions, index, arm, random_nets(), checks)
    assert checks[arm]["state"]["scalars"] == len(index) * 2 * 32
    assert checks[arm]["forecast"]["scalars"] == len(index) * 2 * 24 * 2
    last = f.recoverable(sessions, index)
    np.testing.assert_allclose(runs["restore_12"], runs["hidden"][last], atol=2e-5)
    assert np.max(abs(runs["restore_0"] - runs["restore_12"])) > 0.1
    np.testing.assert_allclose((runs["1701"] + runs["2903"]) / 2, runs["hidden"])


def test_future_values_diary_availability_and_sibling_branches():
    ss = sample()
    index = s.Locations(np.array([0]), np.array([0]), np.array([300]))
    nets = f.models(random_nets(), s.STREAM)

    def encode():
        return f.normal([ss], index, nets, s.STREAM, "H")

    def forecast(checkpoint, mode="H"):
        return f.predict([ss], index, nets, s.STREAM, checkpoint, mode)

    original = encode()
    hidden = original.hidden.copy()
    memory = original.memory.copy()
    first = forecast(original)
    reveal = forecast(original, "F")
    assert np.max(abs(first - reveal)) > 0.1
    ss.series[300:] = np.nan
    np.testing.assert_equal(forecast(encode(), "F"), reveal)
    ss.diary[310:317, 7] = 0
    changed = forecast(original, "F")
    np.testing.assert_equal(changed[:, :, :11], reveal[:, :, :11])
    assert np.max(abs(changed - reveal)) > 0.01
    ss.diary[:, 2:] = 0.0
    np.testing.assert_equal(forecast(encode()), first)
    np.testing.assert_equal(original.hidden, hidden)
    np.testing.assert_equal(original.memory, memory)
    assert np.all(original.memory[:, 2:4] == 0)
    ss.series[:245, 0] += 15
    assert np.max(abs(forecast(encode()) - first)) > 0.01


def test_independent_aggregate_separates_recordings_and_ignores_partial_endpoints():
    sessions = [sample(420 + i, i % 6) for i in range(9)]
    sessions[0].series[-28:, 0] = np.nan
    index = s.locations(sessions, False)
    y = s.gather(sessions, index, 0, 24)[:, score.END].astype(float)
    forecasts = {"stream": np.full_like(y, 98.0), "window": np.full_like(y, 91.0)}
    select = score.strata(sessions, index)
    assert np.array_equal(select["primary"], select["night"] | select["day"])
    assert np.array_equal(select["primary"], select["recent_gap"] | select["no_gap"])
    root = review.aggregate(sessions, index, forecasts)
    counts, errors = score.person_errors(index.people, y, forecasts, select["primary"])
    assert counts["people"] == len(root) == 6
    np.testing.assert_allclose(
        root, ((errors["stream"] - errors["window"]) / s.d.SCALE).mean((1, 2))
    )
