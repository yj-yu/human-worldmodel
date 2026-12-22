"""Unobserved states, order symmetry, held-out selection and independent RK4."""

import shutil

import pytest

np = pytest.importorskip("numpy")

from human_worldmodel.learning import liquid as liq
from tools.evidence.liquid_parity import discrepancy

P = liq.Profile(63.58)
R = liq.Rates.scaled(1)


def bank():
    rates = tuple(map(liq.Rates.scaled, liq.SCALES))
    return rates + tuple(r.swap() for r in rates)


def protocol(schedule, profile=P):
    u = np.zeros(180)
    for start, grams, minutes in schedule:
        u[start : start + minutes] = grams / minutes
    return liq.simulate(u, bank(), profile)


def gap(series):
    a, b = np.split(series, 2)
    return np.max(np.abs(a - b))


@pytest.mark.parametrize(
    "schedule", [[(0, 10, 2)], [(0, 4, 12), (15, 1, 4), (45, 4, 9)]]
)
def test_order_is_invisible_for_every_uncapped_input(schedule):
    h = protocol(schedule)
    assert gap(h.stomach) > 0.1
    assert gap(h.intestine) > 0.1
    for y in h.glucose, h.insulin, h.appearance, h.absorbed:
        assert gap(y) < 1e-10
    assert np.allclose(
        h.consumed, h.absorbed + h.stomach + h.intestine, atol=1e-10, rtol=0
    )
    assert np.all(np.diff(h.absorbed) >= -1e-12)


@pytest.mark.skipif(shutil.which("node") is None, reason="Node required")
@pytest.mark.parametrize(
    "schedule",
    [[(0, 75, 1)], [(0, 4, 12), (15, 1, 4), (45, 4, 9)], [(0, 50, 60), (60, 15, 18)]],
)
def test_both_solvers_reproduce_arbitrary_intake_schedules(schedule):
    p = liq.Profile(112.132, 97, 1380, 2.5) if len(schedule) == 2 else P
    assert discrepancy(protocol(schedule, p), schedule) < 1e-8


def test_a_cap_can_split_the_observed_futures_but_need_not():
    high = protocol([(0, 75, 1)])
    assert gap(high.appearance) > 0.03 and gap(high.glucose) > 5
    slow = protocol([(0, 75, 120)])
    assert gap(slow.glucose) < 1e-10
    assert gap(protocol([(0, 10, 2)], liq.Profile(63.58, capacity=2.5)).glucose) > 0.1


def test_branching_at_a_new_minute_preserves_every_prefix_state():
    h = liq.simulate(liq.feed(75, 20), (R, R.swap()), P)
    v = h.fork(7, np.zeros(173))
    assert np.array_equal(v.state[:, :, :8], h.state[:, :, :8])
    assert v.consumed[-1] == pytest.approx(26.25)
    assert h.consumed[-1] == pytest.approx(75)
    assert np.array_equal(h.fork(7, h.inputs[7:]).state, h.state)
    assert np.array_equal(v.fork(7, h.inputs[7:]).state, h.state)
    assert np.array_equal(v.state, liq.simulate(v.inputs, h.rates, P).state)
    assert v.changes(insulin=True).shape == (2, 7)
    for values in v.stomach, v.appearance, v.absorbed, v.state, v.consumed, v.inputs:
        assert not values.flags.writeable
    with pytest.raises(ValueError):
        h.fork(7, [360])
    with pytest.raises(ValueError):
        h.fork(181, [0])
    with pytest.raises(ValueError):
        v.changes([0.2, 1])


def test_fit_one_scale_without_using_the_challenge_visit():
    planted = liq.Rates.scaled(0.91)
    x = liq.simulate(liq.feed(10), (planted, planted.swap()), P).changes()
    model = liq.fit_10g(x + np.array([[1.0], [-1.0]]), P)
    assert model.scale == 0.91 and model.visits == 2
    assert model.rmse == pytest.approx(1)
    challenge = model.forecast(liq.feed(25)).changes()
    assert model.select_order(challenge[0]) == "F"
    assert model.select_order(challenge[1]) == "S"
    assert model.select_order(challenge) == "tie"
    future = model.forecast(liq.feed(75)).changes()
    assert np.array_equal(liq.predict_order(future, "S"), future[1])
    assert np.array_equal(liq.predict_order(future), future.mean(axis=0))
    assert model.scale == 0.91


def test_exact_ties_and_invalid_inputs():
    nearly = np.full(7, 1.0e-11)
    zeros = np.zeros(7)
    assert liq.fit_index([nearly, zeros], zeros) == 0
    assert liq.order_by_mae([nearly, zeros], zeros) == "tie"
    for values in [], [None], [np.nan], [-1], [[1, 2]], ["1"], [361], [True]:
        with pytest.raises(ValueError):
            liq.simulate(values, (R,))
    for rows in (
        [1, 2, 3],
        [[1] * 7] * 0,
        [np.inf] * 7,
        np.zeros((3, 6)),
        np.zeros((3, 7, 1)),
        ["9"] * 7,
    ):
        with pytest.raises(ValueError):
            liq.fit_10g(rows)
    with pytest.raises(ValueError):
        liq.fit_10g([0] * 7, liq.Profile(capacity=2.5))
    with pytest.raises(ValueError):
        liq.Profile(mass_kg=True)
    with pytest.raises(ValueError):
        liq.Rates(0.0149, 0.04)
    with pytest.raises(ValueError):
        liq.feed(10, minutes=0)
    with pytest.raises(ValueError):
        liq.predict_order([1, 2], "wrong")


def test_fold_has_no_access_to_outcomes_or_held_person_training_data():
    from tools.evidence.liquid_order_study import forecast_fold

    a = np.full(7, 5.0)
    b = -a
    visits = {
        (0, 10): a,
        (1, 10): b,
        (2, 10): b,
        (3, 10): a,
        (0, 25): a,
        (1, 25): b,
        (3, 25): b,
    }
    # Person 2 has 10 g only. Dropping that visit or including person
    # 0's own 10 g visit would incorrectly select the first candidate.
    forecasts = {10: np.array([[a, b], [a, b]]), 25: np.array([[b, a], [a, b]])}
    assert forecast_fold(forecasts, visits, 0) == (1, "F", "S", 3)
    visits[0, 10] = np.full(7, np.nan)
    visits[0, 75] = b
    assert forecast_fold(forecasts, visits, 0) == (1, "F", "S", 3)
    visits[0, 25] = b
    assert forecast_fold(forecasts, visits, 0) == (1, "S", "S", 3)


def test_public_summaries_follow_the_locked_split_and_simulator():
    from tools.evidence import liquid_assets
    from tools.evidence import liquid_order_plot as plot
    from tools.evidence import liquid_order_study as study

    assert liquid_assets.render() == liquid_assets.DEST.read_text(encoding="utf8")
    d = plot.read()
    assert tuple(d["minutes"]) == liq.MINUTES
    assert plot.render(d) == plot.FIG.read_text(encoding="utf-8")
    assert study.half_time([0, 1, 5, 3, 1]) == pytest.approx(1.25)
    for key, n in [("first", 12), ("second", 11)]:
        row = d[key]
        group = liq.Profile(row["profile"]["mass"])
        fit = liq.fit_10g(row["glucose"]["10"]["change"], group)
        assert fit.scale == row["fullFit"]["scale"]
        assert row["fullFit"]["visits"] == 12
        for grid, bank in study.grids().items():
            s = row[grid]
            assert len(bank) == s["candidates"] == (96 if grid == "fixed" else 171)
            assert s["trainingRange"] == [11, 11]
            assert sum(s["choices"].values()) == sum(s["othersChoices"].values()) == n
            assert s["diagonal"] == (0 if grid == "fixed" else n)
            if grid == "free":
                assert s["fastRange"] == s["slowRange"] == [0.1, 0.1]
            for field in "glucose", "glucoseDifference", "insulin":
                m = s[field]
                assert m["people"] == n == m["better"] + m["same"] + m["worse"]
                assert m["mae"]["selected"] - m["mae"]["blend"] == pytest.approx(
                    m["selectedMinusBlend"]
                )
            for ch in s["audit"].values():
                assert max(ch["jsMax"], ch["balanceMax"]) <= 1e-8
    assert d["first"]["fixed"]["glucose"]["better"] == 6
    assert d["second"]["fixed"]["glucose"]["better"] == 8
    assert d["first"]["control"]["massHalfTime"]["F"] == pytest.approx(24.08333333)
    assert study.paired([0, 1, -1])["selectedMinusBlend"] == 0
