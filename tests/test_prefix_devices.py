"""Sensor selection, information barriers and loss identities. No real records."""

from __future__ import annotations

from collections import Counter
from dataclasses import replace

import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("scipy", minversion="1.11")
from tools.evidence import prefix_devices as d


def window():
    times = 60 * (np.arange(-120, 60) + 8 * 60)
    n = len(times)
    values = np.column_stack(
        [np.linspace(100, 130, n), np.linspace(130, 110, n), np.ones(n) * 76]
    )
    food = np.zeros(n, bool)
    food[120] = True
    return d.a.Series(times, values, food, [(120, d.a.source.RECIPES[1], 100.0)])


def take(item):
    return list(d.windows(item, 7, Counter()))


def test_guard_and_later_food_do_not_alter_input():
    a = window()
    b = window()
    b.values[135:150, :] = np.nan
    b.values[150:, :2] = 206.0
    b.values[:, 2] = np.nan
    b.food[154] = True
    first, second = take(a)[0], take(b)[0]
    assert first.history.shape == (2, 24) and first.prefix.shape == (2, 3)
    assert first.minute == 480 and first.recipe == 1
    assert tuple(d.a.DOSES[1]) == (66, 10.5, 66)
    assert np.array_equal(first.prefix[:, 2], a.values[132, :2])
    assert np.allclose(first.change[:, 0], a.values[152, :2] - a.values[132, :2])
    assert not np.array_equal(first.change, second.change)
    a, before = d.Sensor(), d.forecasts([first, second], d.Sensor())
    for v in before.values():
        assert np.array_equal(v[0], v[1])
    past = first.history[0]
    p = first.prefix[0].copy()

    def forecast():
        return a.predict(past, first.minute, d.a.DOSES[first.recipe], p)

    initial = forecast()
    p[0] += 22
    change = forecast()
    assert np.array_equal(initial["recent"], change["recent"])
    assert not np.array_equal(initial["full"], change["full"])
    p[1] -= 8
    final = forecast()
    assert np.array_equal(initial["endpoint"], final["endpoint"])
    assert not np.array_equal(initial["recent"], final["recent"])


def test_only_selected_device_and_its_own_baseline_enter_forecasts():
    a = window()
    (first,) = take(a)
    a.values[:, 0] += 30
    a.values[125:135, 0] += 60  # allow large rises without selecting on the event
    (raised,) = take(a)
    a.values[:, 0] += 20
    (again,) = take(a)
    assert np.allclose(raised.change, again.change)
    swapped = replace(
        first,
        history=first.history[::-1],
        prefix=first.prefix[::-1],
        change=first.change[::-1],
    )
    p = d.forecasts([first, raised, swapped], d.Sensor())
    for method, v in p.items():
        if method != "zero":
            assert not np.array_equal(v[0, 0], v[1, 0])
        assert np.array_equal(v[0, 1], v[1, 1])
        assert np.array_equal(v[0], v[2, ::-1])
    a.values[120:125, 0] = np.nan
    assert take(a) == []
    a = window()
    a.food[149] = True
    assert take(a) == []
    assert not take(replace(window(), breakfasts=[(120, d.a.source.RECIPES[0], 50)]))


def test_squared_loss_identity_after_swapping_devices_and_repeating_starts():
    rng = np.random.default_rng(38)
    y = rng.normal(size=(4, 2, 6))
    pred = {k: rng.normal(size=y.shape) for k in d.METHODS}
    ids = np.array([10, 10, 11, 12])
    mae, mse, residual = d.errors(pred, y)
    assert residual < 1e-11
    summary = d.summarize(ids, mae, mse)
    swap = {k: v[:, ::-1, :] for k, v in pred.items()}
    reverse = d.summarize(ids, *d.errors(swap, y[:, ::-1, :])[:2])
    assert summary["DL"] == reverse["LD"] and summary["cross"] == reverse["cross"]
    assert summary["interaction"]["mean"] == pytest.approx(
        summary["cross"]["increment"]["mean"] - summary["same"]["increment"]["mean"]
    )
    indexes = [0, 1, 0, 1, 2, 3]
    repeated = d.summarize(
        ids[indexes],
        *d.errors({k: v[indexes] for k, v in pred.items()}, y[indexes])[:2],
    )
    assert repeated["cross"]["increment"]["mean"] == pytest.approx(
        summary["cross"]["increment"]["mean"]
    )
    r = summary["cross"]["loss"]["recent"]
    assert r["rmse"] ** 2 == pytest.approx(r["mse"])


def test_error_decomposition_and_held_out_recalibration():
    from tools.evidence import prefix_adapt as adapt

    rng = np.random.default_rng(408)
    s = take(window())[0]
    records = []
    for j in range(7):
        for k in range(4):
            m = replace(
                s,
                person=j,
                recipe=k,
                change=rng.normal(size=(2, 6)),
                prefix=rng.uniform(80, 125, (2, 3)),
            )
            records.append(m)
    records.append(records[-1])
    frozen = d.forecasts(records, d.Sensor())
    channel = adapt.Channel.make(records, frozen, 0)
    expected = adapt.predict(channel)
    # Change one person's targets or the entire other channel.
    later = replace(channel, actual=channel.actual.copy())
    later.actual[:4] += 800
    changed = adapt.predict(later)
    for k in changed:
        np.testing.assert_array_equal(expected[k][:4], changed[k][:4])
    pair = [replace(m, change=m.change.copy(), prefix=m.prefix.copy()) for m in records]
    for m in pair:
        m.change[1] += 10
        m.prefix[1] += 40
    unseen = adapt.Channel.make(pair, d.forecasts(pair, d.Sensor()), 0)
    for k, r in adapt.predict(unseen).items():
        np.testing.assert_array_equal(expected[k], r)
    vote = d.fit.equal_weight(channel.ids)
    terms = adapt.dissect(channel.recent, channel.actual, vote)
    loss = vote @ ((channel.recent - channel.actual) ** 2).mean(axis=1)
    assert terms["squared_mean_error"] + terms["centered_error"] == pytest.approx(loss)
    # When the input varies only with recipe, re-centering reproduces the
    # training recipe mean and penalized slopes cannot improve a constant.
    same = replace(
        channel,
        endpoint=np.zeros_like(channel.actual),
        recent=np.ones_like(channel.actual),
        design=channel.design.copy(),
    )
    same.design[:, 4:] = 0
    result = adapt.predict(same)
    for k in ["center_endpoint", "center_recent", "direct_level", "direct_trend"]:
        np.testing.assert_allclose(result[k], result["recipe"], atol=1e-12)


def test_unseen_person_and_meal_are_both_excluded_from_learning():
    from tools.evidence import prefix_unseen as u

    rng = np.random.default_rng(65)
    rows = []
    s = take(window())[0]
    for visit in range(2):
        for owner in range(7):
            for k in range(4):
                rows.append(
                    replace(
                        s,
                        person=owner,
                        recipe=k,
                        prefix=rng.uniform(75, 150, (2, 3)),
                        change=rng.normal(size=(2, 6)),
                    )
                )
    channel = u.Input.make(rows, 0)
    first, second = u.pairs(channel.ids, channel.group)
    assert len(first) == 28 and np.array_equal(first + 28, second)
    x = u.features(channel)
    assert x.shape == (56, 7)
    result = u.predict(channel)
    x2 = replace(channel, outcome=channel.outcome.copy())
    x2.outcome[(x2.ids == 0) | (x2.group == 0)] += 500
    changed = u.predict(x2)
    for key, value in result.items():
        np.testing.assert_array_equal(value[[0, 28]], changed[key][[0, 28]])
    assert not np.allclose(result["joint"][1], changed["joint"][1])
    for key in ["meal", "average"]:
        np.testing.assert_array_equal(result[key][first], result[key][second])
    assert not np.allclose(result["joint"][first], result["joint"][second])
    for train, held in u.folds(channel.ids, channel.group):
        assert not set(channel.ids[train]) & set(channel.ids[held])
        assert not set(channel.group[train]) & set(channel.group[held])
        assert len(held) == 2
        w = u.ridge(x[train], channel.outcome[train], channel.ids[train])
        if channel.group[held[0]] == 1:
            np.testing.assert_allclose(w[3], 0, atol=1e-10)
        if channel.group[held[0]] == 2:
            np.testing.assert_allclose(w[2], 0, atol=1e-10)
        if channel.group[held[0]] == 3:
            np.testing.assert_allclose(w[1], 0, atol=1e-10)


def test_repeat_matching_and_weighted_comparison():
    from tools.evidence import prefix_unseen as u

    ids = np.array([0, 1, 2, 2, 0, 0, 2, 1])
    meal = np.array([2, 2, 2, 2, 2, 1, 2, 2])
    assert u.pairs(ids, meal).tolist() == [[0, 1], [4, 7]]
    truth = np.ones((len(ids), 2, 6))
    pred = {k: np.zeros_like(truth) for k in u.TERMS}
    pred["joint"][ids == 2] = 1.0
    r = u.score(pred, truth, ids)
    assert r["people"] == 3 and r["cases"] == 8
    assert r["cross"]["comparisons"]["joint_minus_meal"]["delta"] == pytest.approx(
        -1 / 3
    )
    assert r["same"]["models"]["joint"]["mae"] == pytest.approx(2 / 3)


def test_paired_readout_changes_sign_and_excludes_same_drink_and_person():
    from tools.evidence import prefix_within as p

    rng = np.random.default_rng(62)
    s = take(window())[0]
    rows = [
        replace(
            s,
            person=j,
            recipe=k,
            prefix=rng.uniform(60, 160, (2, 3)),
            change=rng.normal(size=(2, 6)),
        )
        for _ in range(2)
        for k in range(4)
        for j in range(4)
    ]
    channel = p.u.Input.make(rows, 0)
    first, second = p.u.pairs(channel.ids, channel.group)
    _, est = p.predict(channel, first, second)
    _, reversed_visits = p.predict(channel, second, first)
    c = replace(channel, outcome=channel.outcome.copy())
    c.outcome[(c.ids == 0) | (c.group == 0), :] += rng.uniform(0, 100, (14, 6))
    _, hidden = p.predict(c, first, second)
    for key, q in est.items():
        np.testing.assert_allclose(reversed_visits[key], -q, atol=1e-11)
        np.testing.assert_array_equal(hidden[key][0], q[0])
    no_change = replace(channel, outcome=np.zeros_like(channel.outcome))
    _, expect_zero = p.predict(no_change, first, second)
    for values in expect_zero.values():
        assert not values.any()
    ids = channel.ids[first]
    x = rng.normal(size=(len(ids), 3))
    y = rng.normal(size=(len(ids), 6))
    reg = p.direct(x, y, ids)
    np.testing.assert_allclose(p.direct(-x, -y, ids), reg)
    np.testing.assert_allclose(p.direct(x, 4 * y, ids), 4 * reg)
    np.testing.assert_allclose(p.direct(np.zeros_like(x), y, ids), np.zeros_like(reg))
    weights = d.fit.equal_weight(ids)
    normal = x.T @ (weights[:, None] * (25 * x @ reg - y)) + 0.01 * 25 * reg
    np.testing.assert_allclose(normal, 0.0, atol=1e-12)


def test_pair_identity_separates_mean_and_contrast():
    from tools.evidence import prefix_within as p

    x = np.array([-20.0, 4.0, 18.0])
    same = p.decompose(x, x)
    np.testing.assert_allclose(same["mean"], x * x)
    assert not same["quarter_difference"].any()
    opposite = p.decompose(-x, x)
    assert not opposite["mean"].any()
    np.testing.assert_allclose(opposite["individual"], opposite["quarter_difference"])
    a = p.decompose(x, 1 - x)
    np.testing.assert_allclose(a["individual"], a["mean"] + a["quarter_difference"])
