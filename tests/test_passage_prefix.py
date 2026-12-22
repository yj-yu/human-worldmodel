"""Conditional event probabilities and discrete hazards, synthetic controls."""

from __future__ import annotations

from dataclasses import replace
from math import asin, pi

import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("scipy", minversion="1.11")
from tools.evidence import prefix_gaussian as g
from tools.evidence import prefix_hazard as h


@pytest.fixture(scope="module")
def design():
    return g.Net.sample(*g.DESIGNS[-1])


@pytest.mark.parametrize("rho", [-0.85, 0, 0.7])
def test_past_upper_bound_recovers_known_bivariate_normal_quadrant(rho, design):
    matrix = np.eye(12)
    matrix[0, 3] = matrix[3, 0] = rho
    mean = np.full((1, 12), 20.0)
    seen = np.array([[19.0, 12.0, 10.0]])
    p, _ = g.evaluate(mean, matrix, seen, design)
    answer = 0.5 - asin(rho) / pi
    assert p["endpoint"][0, 0] == pytest.approx(answer, abs=0.0007)
    assert p["recent"][0, 0] == pytest.approx(answer, abs=0.0007)
    assert p["naive"][0, 0] == pytest.approx(0.5, abs=1e-12)
    np.testing.assert_allclose(p["early"], p["full"], atol=1e-12)


def test_exact_last_value_suffices_for_markov_process(design):
    k = np.fromfunction(lambda i, j: 100 * 0.84 ** abs(i - j), (12, 12))
    values = np.asarray([[8.0, 3.0, 11.0]])
    p, f = g.evaluate(np.zeros((1, 12)), k, values, design)
    for name in ("endpoint", "early", "recent", "naive"):
        np.testing.assert_allclose(p[name], p["full"], atol=2e-4)
    assert all(0 < v <= 1 for v in f.values())


def test_unrevealed_values_have_no_effect_and_tiny_survival_is_stable(design):
    k = np.fromfunction(
        lambda i, j: 70 * 0.5 ** abs(i - j) + 30 * 0.94 ** abs(i - j), (12, 12)
    )
    a = np.asarray([[19.0, 18.0, 17.0]])
    b = np.asarray([[-20.0, -7.0, 17.0]])
    mu = np.zeros((1, 12))
    p, _ = g.evaluate(mu, k, a, design)
    q, _ = g.evaluate(mu, k, b, design)
    for name in ("naive", "endpoint", "survival"):
        np.testing.assert_array_equal(p[name], q[name])
    assert abs(p["full"][0, -1] - q["full"][0, -1]) > 0.005
    mu[0, :3] = 1000.0
    cdf, ratio = g.Conditional.build(np.eye(12), ()).predict(
        mu, np.empty((1, 0)), design
    )
    assert ratio == pytest.approx(1.0)
    assert np.isfinite(cdf).all()
    with pytest.raises(ValueError):
        g.evaluate(mu, k, np.array([[0.0, 20.0, 0.0]]), design)
    with pytest.raises(ValueError):
        g.Conditional.build(k, (1, 3))
    with pytest.raises(ValueError):
        g.Conditional.build(k, (2,)).predict(mu, a, design)


def test_later_observations_and_omitted_subject_do_not_enter_fit():
    rng = np.random.default_rng(42)
    people = np.repeat(np.arange(4), 40)
    x = rng.normal(size=(len(people), 13))
    x[:, 0] = 1
    y = np.zeros((len(people), 12))
    for j in range(len(y)):
        # Every participant supplies four starts in every bin and four nonvisits.
        if j % 10 < 9:
            y[j, 3 + j % 10] = 25.0
    records = h.Data(people, np.zeros((len(people), 12, 21)), x, y)
    model = h.estimate(records, omit=0)
    other = replace(records, terms=x.copy(), delta=y.copy())
    other.terms[:40] = 99
    other.delta[:40, 3:] = 0
    repeat = h.estimate(other, omit=0)
    np.testing.assert_allclose(model.frequency, np.arange(1, 10) / 10)
    for name in h.MODELS:
        np.testing.assert_array_equal(
            model.coefficients[name], repeat.coefficients[name]
        )
    p = model.forecasts(x)
    short = x.copy()
    short[:, 11:] = 15
    q = model.forecasts(short)
    for name in ("frequency", "hazard_origin", "hazard_endpoint"):
        np.testing.assert_array_equal(p[name], q[name])
    for values in p.values():
        assert (np.diff(values, axis=1) >= 0).all()
    assert not np.allclose(p["hazard_full"], q["hazard_full"])
