# SPDX-License-Identifier: MIT
"""Small exhaustive checks for a sampler constrained to existing candidates."""

import itertools

import numpy as np

import display
import held_profiles as hp
import held_time as ht


def enumerated(v, p):
    """Independent oracle. Minimize over every face with nonnegative weights."""
    minimum = np.inf
    for n in range(1, min(len(v), len(p) + 1) + 1):
        for subset in itertools.combinations(range(len(v)), n):
            u = v[list(subset)]
            system = np.ones((n + 1, n + 1))
            system[:-1, :-1] = u @ u.T
            system[n, n] = 0
            try:
                w = np.linalg.solve(system, np.r_[u @ p, 1.0])[:-1]
            except np.linalg.LinAlgError:
                continue
            if np.min(w) >= -1e-10 and abs(w.sum() - 1) < 1e-9:
                minimum = min(minimum, np.sum((w @ u - p) ** 2))
    return minimum


def test_numerical_projection():
    rng = np.random.default_rng(993)
    for length in range(1, 9):
        for _ in range(5):
            vertices = hp.PATTERNS[rng.choice(hp.N, length, replace=False)]
            target = rng.uniform(size=ht.D)
            weights = hp.projection(vertices, target)
            assert weights.min() >= 0 and abs(weights.sum() - 1) < 1e-11
            fitted = weights @ vertices
            cost = np.sum((fitted - target) ** 2)
            np.testing.assert_allclose(
                cost, enumerated(vertices, target), rtol=0, atol=1e-10
            )
            improvement = ((vertices - target) ** 2 - (vertices - fitted) ** 2).sum(1)
            assert np.all(improvement >= cost - 1e-10)


def test_full_cube_and_impossible_frequencies():
    # 00 and 11 can only convey two equal marginal probabilities.
    np.testing.assert_allclose(hp.projection([[0, 0], [1, 1]], [0.4, 0.8]), [0.4, 0.6])
    for target in [np.linspace(0, 1, ht.D), np.full(ht.D, 0.5), hp.PATTERNS[13]]:
        w = hp.projection(hp.PATTERNS, target)
        np.testing.assert_allclose(w @ hp.PATTERNS, target, rtol=0, atol=1e-11)
        assert np.count_nonzero(w) <= ht.D + 1
    dist = np.zeros((1, hp.N))
    dist[0, [0, -1]] = [0.125, 0.875]
    law = hp.supported(dist, np.full((1, ht.D), 0.25))
    np.testing.assert_allclose(law[0, [0, -1]], [0.75, 0.25])
    assert not law[dist == 0].any()


def test_six_field_multiplicity():
    # Codes 0 (twice), 3 and 5 are tied at the maximum utility.
    q = display.ns.distribution([[0, 0, 3, 5]], profiles=64)
    v = np.ones((64, 4))
    tied, _ = display.ns.select(q, display.ns.kernel(v, profiles=64), profiles=64)
    np.testing.assert_array_equal(tied, q)
    unit = np.eye(64)
    best, _ = display.ns.select(q, unit, profiles=64)
    assert best[0, 0] == 1 and best.sum() == 1
    with np.testing.assert_raises(ValueError):
        display.ns.distribution([[64]], profiles=64)
    with np.testing.assert_raises(ValueError):
        display.ns.select(q, unit)
