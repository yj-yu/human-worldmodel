# SPDX-License-Identifier: MIT
"""Synthetic controls for the 24-hour change comparison."""

import numpy as np
from sklearn.linear_model import Ridge

import change_fit as fit
import change_score as score


def test_split_and_imputation():
    labels = fit.folds(31)
    assert (np.bincount(labels) == [11, 10, 10]).all()
    assert np.array_equal(fit.folds(31), labels)
    x = np.array([[1, 4, np.nan], [np.nan, 4, np.nan], [3, 4, np.nan]])
    a = np.array([[np.nan, 3, 10], [1e12, 1e12, np.nan]])
    z, q = fit.design(x, a)
    assert np.isfinite(z).all() and np.isfinite(q).all()
    assert np.allclose(z.mean(0), 0)
    assert np.allclose(z.std(0), [1, 0, 0, 1, 0, 0])
    assert q[0, 0] == 0 and q[0, 3] > 0
    v, w = fit.design(x, a[:1])
    np.testing.assert_array_equal(z, v)
    np.testing.assert_array_equal(q[:1], w)


def test_change_ridge_reference():
    rng = np.random.default_rng(837)
    x = rng.normal(size=(109, 12))
    x[::3, 0] = np.nan
    x[:, 3] += 6
    y = rng.uniform(3, 7, size=len(x))
    z, new = fit.design(x[:100], x[100:])
    p, _ = fit.candidates(x[:100], y[:100], 0, x[100:])
    for h in range(2):
        for k, value in enumerate(fit.PENALTY):
            target = y[:100] - h * x[:100, 3]
            model = Ridge(alpha=len(z) * value, solver="svd").fit(z, target)
            expected = np.maximum(0, model.predict(new) + h * x[100:, 3])
            np.testing.assert_allclose(p[:, h, k], expected, atol=1e-9)


def test_change_anchor_and_weight():
    x = np.zeros((96, 12))
    x[:, 3] = np.linspace(1, 10, len(x))
    y = x[:, 3] + 3
    new = x[:3].copy()
    new[:, 3] = [2, 20, np.nan]
    p, meta = fit.train(x, y, 0, new)
    assert p.shape == (3, 8) and np.isnan(p[2]).all()
    # An exact increment extrapolates beyond the range of training levels.
    assert meta.weights[1] == 1
    np.testing.assert_allclose(p[:2, -1], [5, 23])
    np.testing.assert_allclose(p[:2, 1], [5, 23])
    assert p[1, 4] < 20
    for j in range(2):
        np.testing.assert_allclose(
            p[:2, 6 + j], p[:2, 0] + meta.weights[j] * (p[:2, 4 + j] - p[:2, 0])
        )
    np.testing.assert_allclose(fit.regress(np.ones(3), np.arange(3), np.zeros(2)), 1)


def test_resample_whole_stays():
    gen = np.random.default_rng(134480)
    mask = gen.random((123, 4)) > 0.3
    mask[:, 0] = True
    diffs = gen.normal(size=(123, 4, 7))
    diffs[~mask] = np.nan
    sample = np.random.default_rng(381626).integers(123, size=(133, 123))
    literal = np.array([np.nanmean(diffs[rows], axis=0).mean(0) for rows in sample])
    got = score.bootstrap(diffs, mask, len(sample))
    np.testing.assert_allclose(got, literal, atol=1e-13)
    point = np.nanmean(diffs, axis=0).mean(0)
    interval = score.simultaneous(diffs, mask, point, len(sample))
    sd = literal.std(0, ddof=1)
    largest = np.max(abs(literal - point) / sd, axis=1)
    assert np.allclose(interval.mean(1), point)
    assert np.allclose((interval[:, 1] - point) / sd, np.quantile(largest, 0.95))


def test_losses_precede_averaging():
    truth = np.full((112, 2), 10.0)
    mask = np.ones_like(truth, dtype=bool)
    mask[:11, 0] = False
    scales = np.array([1.0, 2.0])
    pred = np.full((2, 112, 2, 8), 13.0)
    pred[0, :, :, -1] = 8
    pred[1, :, :, -1] = 12
    pred[:, ~mask] = np.nan

    def run():
        return score.comparison({250: pred}, truth, mask, scales, repeats=100)

    r = run()
    assert r["lower_than_direct_at_250"]
    block = r["budgets"]["250"]
    assert block["scores"]["discounted_change"]["loss"] == 1.5
    for pair in block["proposal_minus"].values():
        assert pair["lower"] == 2 and pair["difference"] == -0.75
        assert np.allclose(pair["simultaneous95"], [-0.75, -0.75])
    pred[:, :, :, 2] = 10
    assert not run()["lower_than_direct_at_250"]
    mask[11:13, 0] = False
    assert not run()["eligible"] and "budgets" not in run()
