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
