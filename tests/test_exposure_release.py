"""Mass, transit, timing and data separation in the fed comparison."""

import json
from math import exp

import numpy as np
import pytest

from tools.evidence import exposure_duration as d
from tools.evidence import exposure_release as m

INFO = json.loads(d.OUT.read_text())
CLOCK = (0.0, 0.1, 0.5, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 8.0, 12.0, 24.0, 72.0)


def test_integral_survives_singular_generator_and_repetition():
    for key, p, w in m.w.prior("fed", 1):
        k = m.accelerated(p, INFO["speed"])
        assert k.disposition() == p.disposition()
        v, held = m.solve(k, CLOCK, 1)
        assert v.shape == (4, len(CLOCK), len(m.STATES))
        assert v.min() >= 0
        np.testing.assert_allclose(v.sum(axis=-1), 1.0, rtol=2e-9)
        assert np.all(v[:, :, 0] >= held)
        np.testing.assert_allclose(v[0], m.w.paths(k, 1.0, 1, CLOCK), atol=2e-10)
        for i, a in enumerate(m.DURATIONS, 1):
            for j, t in enumerate(CLOCK):
                # Independent first-state balance for zero-order release.
                active = min(a, t)
                available = -np.expm1(-k.transit * active) / (k.transit * a)
                expected = available * exp(-k.transit * (t - active))
                assert v[i, j, 0] - held[i, j] == pytest.approx(expected, abs=3e-11)
        times = (0.0, 1.0, 2.0, 4.0, 24.0)
        rep, h = m.solve(k, times, 5)
        assert (rep[:, :, 0] >= h).all()
        assert np.all(np.diff(rep[:, :, m.URINE], axis=-1) >= 0.0)
        assert np.all(rep[:, 0, m.VEIN] > 0.0)
        np.testing.assert_allclose(rep.sum(axis=-1), 5.0, rtol=2e-9)
        np.testing.assert_allclose(rep[0], m.w.paths(k, 1.0, 5, times), atol=8e-10)
        np.testing.assert_allclose(
            rep[:, -1] - rep[:, 0] + np.eye(len(m.STATES))[0],
            (rep[:, 0] - np.eye(len(m.STATES))[0]) @ m.regional.matrix(k, 24)
            - rep[:, 0]
            + np.eye(len(m.STATES))[0]
            + v[:, CLOCK.index(24)],
            atol=1e-9,
        )


def test_held_input_does_not_create_exposure():
    direct = m.bank(CLOCK, 1, 1, "direct", 1)
    a = m.bank(CLOCK, 1, 4, "release", 1)
    b = m.bank(CLOCK, 1, 4, "pulse", 1)
    assert a.weights.sum() == pytest.approx(1.0)
    assert len(a.weights) == 18
    for n in (a, b):
        y = n.forecast(25, [])
        assert y["area"] == pytest.approx(direct.forecast(25, [])["area"])
        assert y["holding"][0] == pytest.approx(18.75)
        assert y["holding"][3] > 0
        assert np.all(y["holding"][5:] == 0)
        with np.errstate(divide="raise"):
            z = n.forecast(25, [50.0, 150.0, 250.0])
        assert 1 <= z["effective"] <= 18
        assert (z["low"] <= z["high"]).all()
        assert (z["plasma"] >= 0).all()
        assert z["parent"][0] == 0.0
        assert np.diff(z["parent"]).min() >= 0
        assert z["error"] < 1.0e-7


def test_reproduces_full_trajectory_and_cannot_see_held_out_means():
    item = INFO["development"]["li_fed"]["rows"]["4"]["release"]
    obs = dict(zip(m.w.CLOCK, item["history"], strict=True))
    obs.update(zip(item["time"], item["observed"], strict=True))
    a = m.bank(tuple(obs))
    assert len(a.weights) == 1458
    v = d.group(a, 25, obs, 4, True)
    other = d.group(
        a, 25, {k: y * (1 if k <= 4 else 1000) for k, y in obs.items()}, 4, True
    )
    for k in ("plasma", "high", "low", "cumulative_parent", "unreleased"):
        np.testing.assert_allclose(v[k], item[k], atol=1.0e-8)
        np.testing.assert_array_equal(v[k], other[k])
    assert other["matched"]["mae"] > 1000 * v["matched"]["mae"]
    assert v["effective"] < 5
    assert v["plasma"][0] == pytest.approx(227.07, abs=0.01)


def test_selection_and_ablations_recover_omissions():
    assert INFO["speed"] == 4 and INFO["origin"] == d.src.COMMIT
    sensitivity = INFO["sensitivity"]
    assert min(sensitivity, key=lambda k: sensitivity[k]["loss"]) == "release4"
    assert [v["speed"] for v in INFO["leave_one_out"].values()] == [4, 6, 4, 4]
    rows = d.combine(INFO["development"])
    for cut, scores in rows.items():
        for k, v in scores.items():
            assert v == pytest.approx(INFO["matched"][cut][k])
    assert rows["4"]["regional"]["inside"] == 3
    assert rows["4"]["release"]["inside"] == 17
    assert rows["4"]["release"]["n"] == 20
    assert sensitivity["pulse4"]["4"]["normalized"] < rows["4"]["release"]["normalized"]
    assert sensitivity["pulse4"]["2"]["normalized"] > rows["2"]["release"]["normalized"]
    assert INFO["pooled"]["2"]["normalized"] > rows["2"]["release"]["normalized"]


def test_clock_eligibility_and_no_unvalidated_repetition():
    p = next(m.w.prior("fed", 1))[1]
    for k in (-1, 0, True, 7, np.inf, np.nan):
        with pytest.raises(ValueError):
            m.accelerated(p, k)
    for v in (0, 2, 4, 6, True):
        with pytest.raises(ValueError):
            m.solve(p, CLOCK, v)
    for t in ((0, 1.003), (1, 1), (1, np.nan), (0, 73)):
        with pytest.raises(ValueError):
            m.solve(p, t, 1)
    with pytest.raises(ValueError):
        d.inputs({1: 8, 4: 2}, 4)
    with pytest.raises(ValueError):
        m.bank(CLOCK, mode="custom")
    b = m.bank(CLOCK, order=1)
    for q in (0, 51, np.nan, True):
        with pytest.raises(ValueError):
            b.forecast(q, [])
    for h in ([0.0], [8.0, np.nan], [3.0, 4.0, 5.0, 6.0]):
        with pytest.raises(ValueError):
            b.forecast(10, h)
