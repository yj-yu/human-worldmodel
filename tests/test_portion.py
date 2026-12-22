"""Time of delivery, state conservation and single-start estimation."""

import json
from dataclasses import replace

import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("scipy")
from tools.evidence import portion_state as p

m = p.m


def food(t=2, minutes=20, scale=1):
    return m.Intake(t, minutes, tuple(scale * v for v in (80, 31, 17)))


def sample(i=1):
    return p.data.Episode(
        i,
        540,
        np.linspace(89, 91, 24),
        np.linspace(94, 121, 24),
        (food(1.3, 15),),
        True,
        12.5,
    )


def test_same_rate_prefix_then_stop_or_restart():
    mid = [food(minutes=7, scale=0.35)]
    schedules = [
        [food()],
        mid,
        mid + [food(t=9, minutes=13, scale=0.65)],
        mid + [food(t=39, minutes=13, scale=0.65)],
    ]
    full, halt, joined, later = p.paths(schedules, "running", every=1)
    np.testing.assert_allclose(full, joined, atol=1e-12, rtol=0)
    np.testing.assert_allclose(full[:9], halt[:9], atol=1e-12, rtol=0)
    np.testing.assert_allclose(later[:39], halt[:39], atol=1e-12, rtol=0)
    assert np.max(abs(later - halt)) > 0.01
    a, b, *_ = p.paths(schedules, "planned", every=1)
    assert np.max(abs(a[:9] - b[:9])) > 1e-4


@pytest.mark.parametrize("kind", p.KINETIC)
def test_all_columns_balance_even_under_overlapping_inputs(kind):
    trace = []

    def check(t, states, total, carry):
        assert states.min() >= 0
        np.testing.assert_allclose(states.sum(1), total, atol=2e-12, rtol=0)
        trace.append(carry.copy())

    a = p.paths(
        [[food(t=0, scale=4), food(t=2, scale=0.5), food(t=18, scale=0.05)]],
        kind,
        audit=check,
    )
    assert a.shape == (1, 24, 9)
    if kind == "running":
        assert trace[19] > 2 and trace[80] < trace[19]


def test_rounding_preserves_distinct_origins_and_timing():
    e = sample()
    merged = replace(e, items=(*e.items, food(1.3, 15), food(1.9, 15)))
    assert p.inputs(merged) == (food(1, 15, 2), food(1, 15))
    assert p.inputs(e, reported=True) == (food(1, 13),)
    with pytest.raises(ValueError):
        p.inputs(replace(e, reported=None), reported=True)
    with pytest.raises(ValueError):
        p.paths([[food(1.7)]], "running")


def test_fit_matches_augmented_least_squares_and_holds_out_whole_people():
    cases = [
        sample(),
        replace(sample(), minute=795),
        replace(sample(2), target=np.linspace(89, 90, 24)),
        sample(3),
    ]
    x = p.design(cases)
    weights = p.training(cases, x)
    for k, model in weights.items():
        a = x[k].reshape(-1, m.N)
        y = np.concatenate([(e.target - e.history[-1]) / 25 for e in cases])
        rows = np.sqrt(np.repeat([0.5, 0.5, 1, 1], 24) / (3 * 24))
        expected = np.linalg.lstsq(
            np.vstack([a * rows[:, None], np.eye(m.N) * np.sqrt(m.PENALTY)]),
            np.r_[y * rows, np.zeros(m.N)],
            rcond=None,
        )[0]
        np.testing.assert_allclose(model.solve(), expected, atol=1e-12, rtol=0)
        alt = p.training(cases[2:], {key: v[2:] for key, v in x.items()})
        np.testing.assert_allclose(
            model.held_out(1), alt[k].solve(), atol=1e-12, rtol=0
        )
    with pytest.raises(ValueError):
        p.training([replace(sample(), quiet=False)], x)


def test_no_future_sensors_in_features_or_public_fit():
    a = sample()
    b = replace(a, target=a.target + 50)
    for values in p.design([a, b]).values():
        np.testing.assert_array_equal(*values)
    q = json.loads(p.FIT.read_text())
    assert q["protocol"] == p.PLAN and q["population"]["bins"] == 19812
    assert set(q["readout"]) == set(p.MODELS)
    assert all(len(w) == m.N for w in q["readout"].values())
    assert q["readout"]["context"][-9:] == [0] * 9
