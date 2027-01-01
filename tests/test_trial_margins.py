"""Independent checks for transported populations and KL sensitivity."""

from __future__ import annotations

import math

import numpy as np
import pytest

from human_worldmodel.trials import generator, margins, response, transport


def test_exact_two_by_two_table_both_margins_fixed():
    x = np.array([-1, -1, 1, 1])
    y = np.array([-1, 1, -1, 1])
    table = np.column_stack([x, y])
    fit = margins.fit(table, prior=[2, 6, 1, 3])
    assert fit.weights == pytest.approx([0.25] * 4)
    assert not fit.weights.flags.writeable
    # There is one free coordinate. Symmetry forces opposite cells equal.
    # Each corner has weight p/2, where the radius is KL(Ber(p)||Ber(.5)).
    for p in [0.51, 0.7, 0.91, 0.99]:
        rad = p * math.log(2 * p) + (1 - p) * math.log(2 - 2 * p)
        sol = fit.extreme(x * y, rad)
        assert sol.weights == pytest.approx(
            [p / 2, (1 - p) / 2, (1 - p) / 2, p / 2], abs=2e-8
        )
        assert sol.divergence == pytest.approx(rad, abs=1e-9)
        assert sol.dual == pytest.approx(2 * p - 1, abs=2e-8)
        assert sol.mean == pytest.approx(sol.dual, abs=2e-8)
        # Scores in the affine span of fixed margins have zero sensitivity.
        same = fit.extreme(13 + 3 * x - 7 * y, rad)
        assert same.mean == pytest.approx(13)
        assert same.divergence == 0
        shifted = fit.extreme(13 + 3 * x - 7 * y + x * y, rad)
        assert shifted.mean == pytest.approx(13 + sol.mean)
    assert fit.extreme(x * y, 0).weights == pytest.approx(fit.weights)


def test_kl_envelope_for_nonuniform_priors_units_and_row_permutations():
    rng = np.random.default_rng(334)
    x = rng.normal(size=(77, 3))
    a = np.exp(rng.normal(size=77))
    y = rng.normal(size=77)
    mu = np.array([0.5, 0.15, -0.2])
    fit = margins.fit(x - mu, prior=a)
    assert fit.weights @ x == pytest.approx(mu)
    idx = rng.permutation(len(a))
    ref = margins.fit(((x - mu) * [1e6, 0.0001, 12])[idx], prior=10 * a[idx])
    assert fit.weights[idx] == pytest.approx(ref.weights)
    for sign in (-1, 1):
        last = sign * (fit.weights @ y)
        for radius in (0.001, 0.01, 0.05):
            sol = fit.extreme(sign * y, radius)
            new = ref.extreme(sign * y[idx], radius)
            assert new.weights == pytest.approx(sol.weights[idx])
            assert sol.weights @ x == pytest.approx(mu)
            assert sol.mean == pytest.approx(sign * sol.weights @ y)
            assert sol.mean > last
            last = sol.mean
            assert sol.divergence == pytest.approx(
                sol.weights @ np.log(sol.weights / fit.weights)
            )
            assert sol.divergence == pytest.approx(radius)
            assert sol.dual == pytest.approx(sol.mean)


def test_no_silent_fallback_for_unsupported_targets_and_malformed_inputs():
    x = np.array([[-1], [0], [1]])
    for a in (
        [],
        [[0], [1]],
        [[1, 0], [0, 1]],
        np.column_stack((x, x)),
        [[1], [float("nan")]],
        [[True], [False]],
        [[-0.1, 0.8], [0.5, -0.2], [0.3, 0.3]],
    ):
        with pytest.raises(ValueError):
            margins.fit(a)
    for a in ([1, 0, 1], [1, 1], ["1", "1", "1"], [-1, -1, -1]):
        with pytest.raises(ValueError):
            margins.fit(x, prior=a)
    fit = margins.fit(x)
    for r in (-0.01, np.nan, True, ".5", None):
        with pytest.raises(ValueError):
            fit.extreme([0.1, 0.5, 0.8], r)
    with pytest.raises(ValueError):
        fit.extreme([2, 3], 0.01)


def test_monotone_univariate_transport_and_finite_sample_sd():
    grid = np.arange(10.0, 30.5, 0.5)
    law = transport.fit(grid, mean=19.2, sd=4.9, n=150, below=[(16, 0.24), (23, 0.78)])
    w = np.diff(law.cdf, prepend=0.0)
    assert w @ grid == pytest.approx(19.2)
    assert w @ ((grid - 19.2) ** 2) * 150 / 149 == pytest.approx(4.9**2)
    assert w @ (grid < 16) == pytest.approx(0.24)
    assert w @ (grid < 23) == pytest.approx(0.78)
    ranks = np.random.default_rng(9).normal(size=5001)
    v = law.transport(ranks)
    assert np.all(np.diff(v[np.argsort(ranks)]) >= 0)
    assert v.mean() == pytest.approx(19.2, abs=0.01)
    assert np.mean(v < 16) == pytest.approx(0.24, abs=1 / len(v))
    assert not law.grid.flags.writeable
    assert not law.cdf.flags.writeable
    assert transport.fit([1, 2, 3, 4]).inverse(
        [0.0, 0.25, 0.6, 0.999]
    ) == pytest.approx([1, 2, 3, 4])
    for bad in ([], [2, 2, 3], [3, 1, 2], [np.nan, 1.0]):
        with pytest.raises(ValueError):
            transport.fit(bad)
    with pytest.raises(ValueError):
        transport.fit(grid, sd=1, n=5)
    for u in ([], [1], [-0.01], [np.inf]):
        with pytest.raises(ValueError):
            law.inverse(u)


def test_transport_is_seeded_and_never_requires_a_country_to_survey_mapping():
    settings = {
        "ages": transport.fit(np.arange(20, 61)),
        "laws": {"a1c": transport.fit([8.0, 9.0, 10.0])},
        "female_share": 0.6,
    }
    q = transport.cohort(3000, seed=29, **settings)
    raw = transport.cohort(3000, seed=29, independent=True, **settings)
    assert "group" not in q
    assert set(q) == set(generator.TRAITS) | {"effects", "age", "female", "weight"}
    for k in ("age", "female", "effects"):
        np.testing.assert_array_equal(q[k], raw[k])
    for v in (q, raw):
        assert v["weight"] == pytest.approx(v["bmi"] * (v["height"] * 0.01) ** 2)
        assert np.all(v["duration"] <= v["age"] - 20)
        assert np.sum(v["a1c"] == 10) == 1000
        assert np.isfinite(response.parameters(v)["cl"]).all()
    assert np.sum(q["a1c"] != raw["a1c"]) > 200
    for invalid in (
        {"ages": transport.fit([19, 20, 21])},
        {"laws": {"a1c": transport.fit([9, 11])}},
        {"laws": {"race": settings["ages"]}},
        {"female_share": 1.2},
    ):
        with pytest.raises(ValueError):
            transport.cohort(10, seed=5, **(settings | invalid))


@pytest.mark.parametrize("mode", ["pooled", "independent"])
def test_without_new_margins_transport_inverts_the_frozen_visit_generator(mode):
    n, seed = 2027, 9713
    q = transport.cohort(
        n,
        seed=seed,
        independent=mode == "independent",
        ages=transport.fit(np.arange(20, 80)),
        female_share=0.53,
        laws={},
    )
    z = generator.normals(generator.uniforms(seed, n))
    expected = generator.traits(
        generator._model(),
        q["age"],
        q["female"],
        np.arange(n) % len(generator.GROUPS),
        z[:, : len(generator.TRAITS)],
        mode,
    )
    for key in (*generator.TRAITS, "weight"):
        np.testing.assert_array_equal(q[key], expected[key])
