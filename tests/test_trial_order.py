"""Relative future measurement checks. Only synthetic forecasts in fixtures."""

import math

import numpy as np
import pytest

from human_worldmodel.trials import levels, order


def direct(a, b):
    # Brute force product of two discrete mixtures and both reading errors.
    erf = np.vectorize(math.erf)
    delta = a.logs[:, None, :] - b.logs[None, :, :]
    raw = 0.5 + 0.5 * erf(delta / (2 * a.sigma))
    return (raw * a.weights[:, None, None] * b.weights[None, :, None]).sum(axis=(0, 1))


def draws(n, rng, sd, scale=1):
    grid = np.exp(rng.normal(1.0, 0.55, (n, 4)))
    z = rng.exponential(size=n)
    return levels.Forecast(np.log(grid * scale), z / z.sum(), sd)


@pytest.mark.parametrize("sd", [np.sqrt(0.0281), 0.3, 1.0, 0.05])
def test_mixture_order_matches_brute_force_and_is_symmetric(sd):
    rng = np.random.default_rng(33)
    fs = [draws(n, rng, sd) for n in (1, 7, 130, 210)]
    p = order.probabilities(fs)
    assert np.isfinite(p).all() and ((p >= 0) & (p <= 1)).all()
    for i, a in enumerate(fs):
        assert np.all(p[i, i] == 0.5)
        for j, b in enumerate(fs):
            assert np.max(abs(direct(a, b) - p[i, j])) < 3e-6
    np.testing.assert_allclose(p + p.transpose((1, 0, 2)), 1.0)
    assert p.shape == (4, 4, 4)
    # A common shift at each target cannot change the order.
    shifted = [
        levels.Forecast(f.logs + np.log([0.5, 1, 2.0, 20]), f.weights, f.sigma)
        for f in fs
    ]
    np.testing.assert_allclose(order.probabilities(shifted), p, atol=1e-10)


def test_ratio_with_point_masses_uses_both_reading_variances():
    sd = np.sqrt(0.0281)

    def fixed(x):
        return levels.Forecast(np.log([[x]]), np.ones(1), sd)

    a, b = fixed(1.2), fixed(1.0)
    d = order.ratio(a, b)
    expected = 1.2 * np.exp(1.2815515655 * sd * np.sqrt(2))
    np.testing.assert_allclose(d["p90"], expected, rtol=3e-6)
    np.testing.assert_allclose(d["p10"], 1.2**2 / expected, rtol=3e-6)
    np.testing.assert_allclose(d["ratio"], 1.2)
    np.testing.assert_allclose(d["p_above"], direct(a, b), atol=2e-6)
    tied = order.ratio(a, a)
    assert tied["p_above"].item() == 0.5 and tied["p10"].item() < 1 < tied["p90"].item()


def test_ratios_reverse_and_ignore_permutation():
    rng = np.random.default_rng(7723)
    a, b = draws(211, rng, 0.168), draws(141, rng, 0.168)
    actual = order.ratio(a, b)
    opposite = order.ratio(b, levels.Forecast(a.logs[::-1], a.weights[::-1], a.sigma))
    for u, v in (("p10", "p90"), ("p90", "p10"), ("ratio", "ratio")):
        np.testing.assert_allclose(actual[u] * opposite[v], 1.0, atol=1.0e-6)
    np.testing.assert_allclose(
        actual["p_above"] + opposite["p_above"], 1.0, atol=1.0e-10
    )
    for k in range(4):
        for key, goal in (("p10", 0.1), ("p90", 0.9)):
            scale = np.log(actual[key][k])
            z = (scale - (a.logs[:, k, None] - b.logs[:, k])) / (2 * a.sigma)
            exact = a.weights @ (0.5 + 0.5 * np.vectorize(math.erf)(z)) @ b.weights
            assert abs(exact - goal) < 3.0e-6


def test_order_guardrails():
    fs = levels.Forecast
    a = fs(np.zeros((2, 1)), np.array([0.2, 0.8]), 0.2)
    with pytest.raises(ValueError):
        order.probabilities([])
    for b in (
        fs(a.logs, a.weights, 0.3),
        fs(a.logs, a.weights, 0),
        fs(a.logs, np.array([0.3, 0.2]), 0.2),
        fs(a.logs, np.array([-1.0, 2.0]), 0.2),
        fs(np.array([[np.inf], [2]]), a.weights, 0.2),
        fs(np.zeros((2, 2)), a.weights, 0.2),
        fs(np.array([[-100.0], [100.0]]), a.weights, 0.2),
    ):
        with pytest.raises(ValueError):
            order.ratio(a, b)
