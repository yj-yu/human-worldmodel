"""Transfer functions and locked predictions, without the test brain curve."""

import json
import math
import numpy as np
import pytest

from tools.evidence import occipital as model


def test_lock_uses_one_group_and_keeps_the_raw_scale():
    locked = json.loads(model.LOCK.read_text(encoding="utf8"))
    assert locked == model.make_lock()
    raw = model.read()
    assert raw["sr22"]["nPaired"] == 8 and raw["hwang17"]["lean"]["n"] == 9
    assert raw["sr22"]["plasmaAxis"]["max"] == 1.5
    assert all("brainY" not in raw["sr22"][g] for g in model.GROUPS[3:])
    assert 60 not in model.inputs(raw, "t2d")[0]
    for clock, d in locked["clocks"].items():
        assert d["lag"]["minutes"] == {"windows": 15.75, "endpoints": 21.25}[clock]
        assert d["lag"]["gain"] > 0
        for name, v in d.items():
            for week in model.GROUPS[3:]:
                assert v[week + "Times10"] == pytest.approx(10 * np.array(v[week]), abs=1e-9)
                assert len(v[week]) == 12
            assert v["minutes"] in model.GRID[name]
            assert v["gain"] >= 0


def fine(times, p, kind, delay, clock, rate=100):
    """Independent midpoint steps on a uniform grid, no ramp formula."""
    dt = 1 / rate
    t = np.arange(120 * rate + 1, dtype=float) * dt

    def curve(at):
        return np.interp(at, times, p) - p[0]

    if kind == "zero":
        return np.zeros(12)
    if kind == "lag":
        mid = curve(t[1:] - dt / 2)
        b = 0.0
        path = [b]
        f = 1 - math.exp(-dt / delay)
        for x in mid:
            b += f * (x - b)
            path.append(b)
        path = np.array(path)
    else:
        path = curve(t - delay)
    if clock == "endpoints":
        return path[10 * rate :: 10 * rate]
    return ((path[:-1] + path[1:]) * 0.5).reshape(12, -1).mean(axis=1)


@pytest.mark.parametrize("clock", model.CLOCKS)
def test_integrated_predictions_match_fine_steps_even_with_missing_input_points(clock):
    raw = model.read()
    data = model.make_lock()["clocks"][clock]
    for name, row in data.items():
        for group in model.GROUPS:
            t, p = model.inputs(raw, group)
            r = fine(t, p, name, row["minutes"], clock)
            assert row[group] == pytest.approx(r * row["gain"], abs=2e-7)


@pytest.mark.parametrize("clock", model.CLOCKS)
def test_transform_is_offset_invariant_and_causal_on_the_test_grid(clock):
    raw = model.read()
    for group in ("lean", "week0", "week12"):
        t, p = model.inputs(raw, group)
        for name in model.GRID:
            a = model.transfer(t, name, clock)
            assert np.max(np.abs(a.sum(axis=-1))) < 2e-12
            for j, at in enumerate(model.ENDS):
                assert not a[:, j, np.array(t) > at].any()
            if name == "instant":
                np.testing.assert_allclose(a[0], model.transfer(t, "shift", clock)[0])


def test_nonnegative_gain_and_shortest_tie():
    t, p, y = model.training(model.read())
    for name in model.GRID:
        i, g = model.fit(t, p, -y, name, "windows")
        assert i.item() == 0 and g.item() == 0
    with pytest.raises(ValueError):
        model.transfer(t[:-1], "lag", "windows")
