"""Independent checks of a fixed-dose dapagliflozin challenge."""

import math

import numpy as np
import pytest

from human_worldmodel.trials import dapagliflozin as d


def test_input_mass_area_trough_steady_state_and_restart():
    p = d.simulate(
        [30, 77, 240], [5, 8, 14], [0, 1, 24, 24 + 1.0e-7, 48, 83 * 24, 84 * 24]
    )
    assert p.central_mg.shape == (3, 7)
    np.testing.assert_array_equal(p.doses, [1, 1, 1, 2, 2, 83, 84])
    np.testing.assert_allclose(
        p.depot_mg + p.central_mg + p.removed_mg,
        np.tile(10 * p.doses, (3, 1)),
        atol=1.0e-12,
    )
    assert np.all(p.removed_mg >= 0)
    assert np.all((p.depot_mg >= 0) & (p.central_mg >= 0))
    np.testing.assert_allclose(p.removed_mg[:, 0], 0.0)
    np.testing.assert_allclose(p.depot_mg[:, 3] - p.depot_mg[:, 2], 10, atol=3.0e-6)
    np.testing.assert_allclose(p.plasma_ng_ml[:, 3], p.plasma_ng_ml[:, 2], atol=4.0e-5)
    np.testing.assert_allclose(
        p.auc_ng_h_ml[:, -1] - p.auc_ng_h_ml[:, -2],
        240000 / p.clearance_l_day,
        rtol=1.0e-12,
    )
    np.testing.assert_array_equal(p.hba1c_pct[0], np.full(7, 5))
    assert p.clearance_l_day[1] == pytest.approx(229.3)
    assert np.all(np.diff(p.plasma_ng_ml[:, -1]) < 0)


def test_single_event_bateman_and_numerical_area():
    t = np.linspace(0, 24, 4001)
    p = d.simulate(77, 8, t)
    ka, ke = 57.4 / 24, 229.3 / (73.9 * 24)
    independent = 10000 / 73.9 * ka / (ka - ke) * (np.exp(-ke * t) - np.exp(-ka * t))
    np.testing.assert_allclose(p.plasma_ng_ml[0], independent, atol=1.0e-11)
    assert p.auc_ng_h_ml[0, -1] == pytest.approx(
        np.trapezoid(independent, t), abs=0.0011
    )
    assert t[independent.argmax()] == pytest.approx(
        math.log(ka / ke) / (ka - ke), abs=0.003
    )


def _rk4(mass, h0, n):
    # Separate scalar ODE with explicit daily jumps. Units days and mg.
    k = math.log(2) / 16.1
    rate = 229.3 * (mass / 77) ** 0.41 / 73.9
    dt = 1 / 480

    def derivative(u):
        a, b, h = u
        c = 1000 * b / 73.9
        return (
            -57.4 * a,
            57.4 * a - rate * b,
            k * h0 - k * h - 0.034 * (h0 - 5) / 3 * c / (23.7 + c),
        )

    def step(u, k, f):
        return tuple(a + dt * f * b for a, b in zip(u, k, strict=True))

    u = (0.0, 0.0, h0)
    for i in range(n):
        a, b, h = u
        u = a + 10, b, h
        for _ in range(480):
            p = derivative(u)
            q = derivative(step(u, p, 0.5))
            r = derivative(step(u, q, 0.5))
            s = derivative(step(u, r, 1))
            u = tuple(
                a + dt * (b + 2 * c + 2 * d + e) / 6
                for a, b, c, d, e in zip(u, p, q, r, s, strict=True)
            )
    return 1000 * u[1] / 73.9, u[2]


def test_turnover_against_scalar_runge_kutta_and_grid_doubling():
    c, h = _rk4(83, 8.2, 84)
    p = d.simulate(83, 8.2, 84 * 24)
    assert p.plasma_ng_ml.item() == pytest.approx(c, abs=2.0e-8)
    assert p.hba1c_pct.item() == pytest.approx(h, abs=6.0e-6)
    args = [30, 77, 240], [14, 8, 5.5], [84 * 24, 2.7, 8649.35, 173, 41, 0.001, 24, 24]
    q = d.simulate(*args)
    np.testing.assert_allclose(
        q.hba1c_pct, d.simulate(*args, order=96).hba1c_pct, rtol=0, atol=1.0e-11
    )
    for i in range(3):
        np.testing.assert_allclose(
            d.simulate(args[0][i], args[1][i], args[2]).hba1c_pct[0], q.hba1c_pct[i]
        )


def test_no_drug_is_stationary_and_response_saturates():
    args = 77, 8, [0, 1, 24, 24 * 84, 24 * 365]
    p, q, r = (d.simulate(*args, mg=mg) for mg in (0, 5, 10))
    np.testing.assert_array_equal(p.hba1c_pct, np.full((1, 5), 8.0))
    assert not np.any(p.plasma_ng_ml)
    np.testing.assert_allclose(r.plasma_ng_ml, 2 * q.plasma_ng_ml)
    assert np.all(r.hba1c_pct[0, 1:] < q.hba1c_pct[0, 1:])
    assert np.all(8 - r.hba1c_pct[0, 1:] < 2 * (8 - q.hba1c_pct[0, 1:]))
    assert r.hba1c_pct[0, -2] == pytest.approx(7.57414744)
    assert r.plasma_ng_ml[0, -2] == pytest.approx(6.7278, abs=0.0005)


def test_random_effects_are_integrated_before_observation_noise():
    m = d.week12_mixture([77, 77], [5, 8])
    assert m.weights.sum() == pytest.approx(1.0)
    assert m.mean()[0] == pytest.approx(5.0)
    assert m.sd()[0] == pytest.approx(0.24)
    assert m.cdf([5, 7])[0] == pytest.approx(0.5, abs=1.0e-7)
    assert m.mean()[1] == pytest.approx(7.516525, abs=0.00001)
    assert m.sd()[1] > 0.24
    n = d.week12_mixture(77, 8, nodes=21)
    assert m.cdf(7)[1] == pytest.approx(n.cdf(7)[0], abs=0.0003)
    assert n.cdf(7)[0] < n.cdf(7.5)[0]
    assert n.sd()[0] < d.week12_mixture(77, 8, log_sd=True).sd()[0]


@pytest.mark.parametrize(
    "args",
    [
        (True, 8, 0),
        (29, 8, 0),
        ([77, 90], 8, 0),
        (77, 4.9, 0),
        (77, 15, 0),
        (77, "7", 1),
        (77, 8, np.nan),
        (77, 8, -0.01),
        (77, 8, []),
        (77, 8, [24 * 366]),
        (77, 8, [[1, 2]]),
    ],
)
def test_bad_inputs(args):
    with pytest.raises(ValueError):
        d.simulate(*args)


def test_fixed_protocols_and_bounds():
    for invalid in ({"mg": 1}, {"mg": True}, {"mg": 15}, {"order": 7}):
        with pytest.raises(ValueError):
            d.simulate(77, 8, 0, **invalid)
    with pytest.raises(ValueError):
        d.week12_mixture(77, 8, log_sd=1)
    with pytest.raises(ValueError):
        d.week12_mixture(77, 8).cdf([6, 7])
