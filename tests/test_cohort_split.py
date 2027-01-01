"""Twice-daily plasma, apparent oral-equivalent mass and delay kernels."""

from __future__ import annotations

from hashlib import sha256

import numpy as np
import pytest

from human_worldmodel.trials import pioneer, response, split
from tools.evidence import cohort_split as check


@pytest.fixture
def p():
    q = [
        response.profile(age=age, bmi=bmi, egfr=egfr, female=f, duration=0.0)
        for age, bmi, egfr, f in (
            (20, 18.0, 30.0, False),
            (38, 23.3, 100.0, True),
            (79, 48.0, 135.0, True),
        )
    ]
    return response.parameters(
        {k: np.concatenate([x[k] for x in q]) for k in q[0]}, variable=False
    )


@pytest.mark.parametrize("day", [0, 1, 4, 20, None])
def test_one_daily_input_matches_separate_kernels(p, day):
    t = [0, 0.33, 0.5, 1.0, 5.0, 11.99, 12.0, 24.0]
    a = split.plasma(p, t, day=day, split=False)
    b = (
        response.plasma(p, 10, t)
        if day is None
        else pioneer.plasma_day(p, day, t, switch=False)
    )
    for k in ("central", "depot", "peripheral", "plasma", "eliminated", "auc"):
        np.testing.assert_allclose(a[k], b[k], atol=1e-10)
    assert not a["added"].any()


@pytest.mark.parametrize("day", [0, 4, None])
def test_closed_day_including_second_input_and_mass_integral(p, day):
    h = np.linspace(0.0, 24.0, 2881)
    y = split.plasma(p, h, day=day)
    total = y["central"] + y["peripheral"] + y["depot"] + y["eliminated"]
    np.testing.assert_allclose(total, y["opening"] + 5 * (h >= 12), atol=1e-11)
    for a in y.values():
        assert np.isfinite(a).all() and a.min() >= -1e-9
    assert not y["added"][:, 1439].any()
    assert np.all(y["added"][:, 1440] == 5.0)
    np.testing.assert_allclose(
        y["auc"][:, -1], np.trapezoid(y["plasma"], h, axis=1), rtol=2e-5
    )
    next_d = None if day is None else day + 1
    z = split.plasma(p, [0], day=next_d)
    np.testing.assert_allclose(z["plasma"][:, 0], y["plasma"][:, -1], atol=1e-10)
    np.testing.assert_allclose(z["depot"][:, 0], 5 + y["depot"][:, -1], atol=1e-10)
    if day is None:
        np.testing.assert_allclose(y["auc"][:, -1], response.area(p, 10), rtol=1e-10)
        np.testing.assert_allclose(
            y["plasma"][:, :1441], y["plasma"][:, 1440:], atol=1e-10
        )
    if day == 0:
        assert np.all(y["plasma"][:, :61] == 0)
        c = split.plasma(p, [12, 12.5, 12.6], day=day)
        one = split.plasma(p, [12, 12.5, 12.6], split=False, day=day)
        np.testing.assert_allclose(c["plasma"][:, :2], 0.5 * one["plasma"][:, :2])
        assert np.all(c["plasma"][:, 2] > 0.5 * one["plasma"][:, 2])


def test_finite_history_equals_two_offset_sequences(p):
    h = np.array([11.9, 0.0, 12.0, 17.0, 2.0, 24.0, 0.25])
    x = split.plasma(p, h, day=4)
    morning = pioneer.plasma_day(p, 4, h, switch=False)
    for mask, d in ((h < 12.0, 3), (h >= 12.0, 4)):
        series = pioneer.plasma_day(
            p, d, h[mask] + (12 if d == 3 else -12), switch=False
        )
        for key in ("central", "peripheral", "depot", "plasma"):
            np.testing.assert_allclose(
                x[key][:, mask], 0.5 * (morning[key][:, mask] + series[key]), atol=1e-10
            )


def test_invalid_times_or_history(p):
    for v in ([], [25.0], [np.nan], [True], ["0"], [[0.0]], [1.0, -1.0]):
        with pytest.raises(ValueError):
            split.plasma(p, v)
    for d in (-1, False, 1.3, 364):
        with pytest.raises(ValueError):
            split.plasma(p, [0], day=d)
    with pytest.raises(TypeError):
        split.plasma(p, [0], split=1)
    with pytest.raises(ValueError):
        split.plasma(p, np.arange(2000) / 100, day=363)


def test_delay_periodic_solution_conserves_area_and_respects_constant_inputs():
    fit = check.inputs()
    t = np.linspace(0.0, 24.0, 1441)
    a = check.Delay([0, 24], [5, 5], fit["slow"])
    np.testing.assert_allclose(a.sample(t)[1], 5.0)
    x = np.array([[0.0, 2.0, 5.0, 12.0, 24.0], [4.0, 24.0, 11.0, 3.0, 4.0]])
    b = check.Delay(*x, fit["slow"])
    assert b.sample(0.0)[1] == pytest.approx(b.sample(24.0)[1])
    y = check.at(t, x, fit)
    assert y["delay"].min() > 0
    assert not np.allclose(y["periodic"], y["delay"])
    ref = np.trapezoid(y["qd"], t)
    for k in ("periodic", "delay"):
        assert np.trapezoid(y[k], t) == pytest.approx(ref, rel=1e-8)
    assert np.trapezoid(y["delay_extent"], t) == pytest.approx(
        0.5 * (1 + fit["extent"]) * ref, rel=1e-8
    )
    assert y["periodic"][0] == y["periodic"][-1]
    with pytest.raises(ValueError):
        check.Delay([1, 24], [2, 3], 0.4)
    with pytest.raises(ValueError):
        b.sample([-1.0])


def test_prediction_archive_and_supplied_model_are_fixed():
    assert (
        sha256(check.FILE.read_bytes()).hexdigest()
        == "1e0da62fe6c8b02066bdd0c1006eaa853a6c35c6f64491bd8c7e20757415a54e"
    )
    a = check.read()
    m = check.mechanistic(np.asarray(a["hours"]))
    assert a["fit"]["slow"] < a["fit"]["fast"]
    for name, values in m.items():
        np.testing.assert_allclose(values, a["forecasts"][name], atol=1e-8)
    assert a["summaries"]["delay"]["second"]["peak"] == pytest.approx(52.92, abs=0.005)
