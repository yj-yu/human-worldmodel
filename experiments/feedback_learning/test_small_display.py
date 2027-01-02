# SPDX-License-Identifier: MIT
"""No patients. Check all positions, integrated scores and the assignment bounds."""

from itertools import permutations, product

import numpy as np

import budget_forecast as bf
import budget_score as bs
import held_profiles as hp
import paired_display as pd
import small_display as sd


def test_small_screens():
    rng = np.random.default_rng(87)
    for n, d in ((8, 1), (13, 3), (128, 6), (19, 8)):
        bits = rng.integers(2, size=(n, d))
        result = sd.screens(bits)
        curve = sd.variances(bits)
        base = bits.mean(0)
        np.testing.assert_allclose(curve[3, 1], pd.rounding(base).mean())
        assert np.all(curve[2] <= curve[0] + 1e-12)
        for m, screen in result.items():
            assert screen.indices.shape == (n, m)
            np.testing.assert_array_equal(
                np.sort(screen.indices, axis=0), np.tile(np.arange(n)[:, None], (1, m))
            )
            np.testing.assert_array_equal(bits[screen.indices].sum(1), screen.counts)
            assert curve[2, m - 1] >= curve[3, m - 1] - 1e-12
            for truth in (bits[0], 1 - bits[0], bits[-1]):
                empirical = ((bits[screen.indices].mean(1) - truth) ** 2).mean()
                np.testing.assert_allclose(
                    empirical - ((base - truth) ** 2).mean(),
                    curve[2, m - 1],
                    atol=1e-12,
                )
        np.testing.assert_array_equal(result[2].indices[:, 1], pd.partner(bits))
    assert not sd.variances(np.ones((10, 3))).any()


def test_minimum_two_and_impossible_grid():
    # Even parity support. Each coordinate could be exactly half, but the
    # complement of every row has odd parity and is absent from this bank.
    x = np.array([[0, 0, 0], [0, 1, 1], [1, 0, 1], [1, 1, 0]])
    v = sd.variances(x, 4)
    assert v[3, 1] == 0 and v[2, 1] > 0
    p = x.mean(0)
    brute = [
        (((x + x[list(order)]) / 2 - p) ** 2).mean() for order in permutations(range(4))
    ]
    np.testing.assert_allclose(v[2, 1], min(brute))
    for m in range(1, 5):
        for j, options in enumerate(
            (product(range(4), repeat=m), permutations(range(4), m))
        ):
            vals = x[np.asarray(list(options))].mean(1)
            np.testing.assert_allclose(
                ((vals - p) ** 2).mean(), v[j, m - 1], atol=1e-12
            )


def test_forecast_event_and_language_scores():
    base = np.array([[1, 2, 3, 4, 5, 6]], float)
    shift = np.zeros((1, 8, 6))
    shift[0, 0] = [0, 1, 1, -5, 3, 0]
    _, laws, v, _ = bf.build(base, base.copy(), shift, {"en": np.eye(hp.N)}, 24)
    np.testing.assert_allclose(laws["uniform"], [[0, 1 / 8, 1 / 8, 0, 1 / 8, 0]])
    assert v.shape == (1, len(sd.CURVES), 8)
    data = {"en": base * 0, "ko": base * 0 + 1}
    scored = bs.losses({**data, **{k + "_mean": x for k, x in data.items()}}, base * 0)
    np.testing.assert_allclose(scored["balanced"], 0.5)
    assert bs.first([0.0, 0.1, -0.02]) == 3
    assert bs.first([0.0, 0.01]) is None


def test_display_bands():
    gen = np.random.default_rng(145)
    x = gen.normal(size=(90, 4, 8))
    x[:, 3, 0] = -0.1
    ci, sim, q = bs.bands(x, 300)
    assert ci.shape == sim.shape == (2, 4, 8)
    assert q > 2 and np.all(sim[0] <= x.mean(0)) and np.all(sim[1] >= x.mean(0))
    np.testing.assert_allclose(sim[:, 3, 0], -0.1)
    _, bands, threshold = bs.bands(np.zeros((8, 4, 8)), 100)
    assert not bands.any() and threshold == 0
