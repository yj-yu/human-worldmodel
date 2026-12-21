"""The installed model can consume arbitrary five-minute delivered quantities."""

from __future__ import annotations

import json
from hashlib import sha256

import pytest

np = pytest.importorskip("numpy")

from human_worldmodel.learning.observer import PUBLIC_SHA256, Memory, Observer
from tools.evidence import arrival_export as release


def test_bundled_population_fingerprint_and_credit(tmp_path):
    raw = release.PUBLIC.read_bytes()
    info = json.loads(raw)
    manifest = json.loads(release.RECEIPT.read_text())
    assert sha256(raw).hexdigest() == PUBLIC_SHA256
    assert info["plan"] == manifest["plan"]
    assert info["source_sha256"] == manifest["fits"][7]["sha256"]
    assert info["credit"] == release.CREDIT
    assert set(info) == {"format", "plan", "receipt", "source_sha256", "credit", "net"}
    with pytest.raises(ValueError, match="full development"):
        altered = tmp_path / "not-the-original.json"
        altered.write_bytes(raw)
        release.export(altered)


def test_start_from_the_same_saved_memory_and_replay():
    model = Observer.public()
    initial = Memory.blank()
    state = initial
    for t in range(0, 120, 5):
        state, _ = model.advance(state, t, observed=[97, 71])
    assert not initial.hidden.any()
    assert np.array_equal(initial.age, [[24, 24]])
    blank = state.hidden.copy()
    a, p = model.advance(state, 120, grams=(10, 3, 1))
    b, q = model.advance(state, 120, grams=(10, 3, 1), observed=[130, np.nan])
    assert np.array_equal(p.location, q.location)
    assert np.array_equal(p.scale, q.scale)
    assert not np.array_equal(a.hidden, b.hidden)
    assert np.array_equal(a.age, [[1, 1]])
    assert np.array_equal(b.age, [[0, 1]])
    assert np.array_equal(state.hidden, blank)
    next_a, after_a = model.advance(a, 125)
    next_b, after_b = model.advance(b, 125)
    assert not np.array_equal(after_a.location, after_b.location)
    assert not np.shares_memory(next_a.hidden, next_b.hidden)
    repeat, _ = model.advance(state, 120, grams=(10, 3, 1))
    assert np.array_equal(a.hidden, repeat.hidden)


def test_batched_streams_equal_independent_streams():
    net = Observer.public()
    states = [Memory.blank(), Memory.blank()]
    many = Memory.blank(2)
    for t in range(0, 180, 5):
        incoming = (
            np.array([[11, 1, 2], [0, 0, 0]]) if 35 <= t < 50 else np.zeros((2, 3))
        )
        movement = np.zeros((2, 6))
        movement[1, 0] = 0.6 if 25 <= t < 100 else 0
        sensor = (
            np.array([[112 + t / 20, 67], [86, 90]])
            if t < 120
            else np.full((2, 2), np.nan)
        )
        clock = np.array([1380 + t, 90 + t])
        many, y = net.advance(
            many, clock, grams=incoming, activity=movement, observed=sensor
        )
        for j, state in enumerate(states):
            states[j], est = net.advance(
                state,
                clock[j],
                grams=incoming[j],
                activity=movement[j],
                observed=sensor[j],
            )
            np.testing.assert_allclose(est.mean[0], y.mean[j], atol=1e-10, rtol=0)
            np.testing.assert_allclose(est.radius[0], y.radius[j], atol=1e-10, rtol=0)
    assert not np.array_equal(y.mean[0], y.mean[1])


@pytest.mark.parametrize(
    "fields",
    [
        {"observed": [26, 66]},
        {"observed": [np.inf, 57]},
        {"known": [0, 2]},
        {"activity": [0, 0, 0, 1.1, 0, 0]},
        {"grams": [10, 10, -1]},
        {"grams": [np.nan, 1, 1]},
        {"grams": [1, 1]},
    ],
)
def test_unusable_readings_and_doses_are_not_silently_rewritten(fields):
    with pytest.raises(ValueError):
        Observer.public().advance(Memory.blank(), 0, **fields)
