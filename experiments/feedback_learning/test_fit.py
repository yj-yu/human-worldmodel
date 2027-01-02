# SPDX-License-Identifier: MIT
"""Checks on artificial examples only. Run in the locked environment."""

import numpy as np

import combine
import models
import net


def test_mask_and_gradient():
    rng = np.random.default_rng(187)
    params = net.initialize(rng, 3, 2)
    x = rng.normal(size=(20, 3))
    y = rng.normal(size=(20, 2))
    y[0::2, 1] = np.nan
    rate = np.array([1.0, 0.5])
    loss, g = net.objective(params, x, y, rate)
    errors = net.forward(params, x)[0] - y
    expected = np.nanmean(np.sqrt(errors**2 + 0.01), axis=0).mean()
    np.testing.assert_allclose(loss, expected)
    for p, grad in zip(params, g, strict=True):
        # Check the largest derivative in each tensor and one random direction.
        unit = np.zeros_like(p)
        unit.flat[np.abs(grad).argmax()] = 1.0
        for v in [unit, rng.normal(size=p.shape)]:
            v /= np.linalg.norm(v)
            orig = p.copy()
            h = 1e-6
            p[:] = orig + h * v
            hi = net.objective(params, x, y, rate)[0]
            p[:] = orig - h * v
            lo = net.objective(params, x, y, rate)[0]
            p[:] = orig
            np.testing.assert_allclose(
                np.sum(grad * v), (hi - lo) / (2 * h), rtol=1e-5, atol=1e-8
            )
    _, g = net.objective(params, x[::2], y[::2], rate)
    assert np.all(g[-2][:, 1] == 0) and g[-1][1] == 0
    a = net.fit(x, y, 99, epochs=3)
    b = net.fit(x, y, 99, epochs=3)
    for u, v in zip(a, b, strict=True):
        np.testing.assert_array_equal(u, v)
    assert (
        net.objective(a, x, y, rate)[0]
        < net.objective(net.initialize(np.random.default_rng(99), 3, 2), x, y, rate)[0]
    )


def test_training_only():
    x = np.array(
        [[0.5, np.nan, 5], [2.0, np.nan, 5], [np.nan, np.nan, 5], [2.0, np.nan, 5]]
    )
    scaler = models.Scaler.train(x)
    transform = scaler.transform(x)
    assert transform.shape == (4, 6) and np.isfinite(transform).all()
    np.testing.assert_array_equal(transform[:, 3:], np.isnan(x))
    out = scaler.transform(np.array([[900.0, 21.0, 3.0], [2.0, np.nan, 5.0]]))
    assert np.all(out[0, :3] == out[1, :3]) and out[0, 4] != out[1, 4]
    np.testing.assert_array_equal(scaler.transform(x), transform)
    q = models.project(np.array([-0.7, 5.0, 8.0]), np.array([1.0, 2.0, np.nan]))
    np.testing.assert_array_equal(q, [0.0, 5.0, np.nan])
    with np.testing.assert_raises(ArithmeticError):
        models.project(np.array([np.nan]), np.array([1.0]))


def test_simplex():
    x = np.array([[0.1, 1.0], [1.0, 0.1], [1.5, 0.3], [0.4, 0.7]])
    y = x @ np.array([0.3, 0.7])
    np.testing.assert_allclose(combine.simplex(x, y), [0.3, 0.7])
    np.testing.assert_allclose(combine.simplex(x, x[:, 0]), [1.0, 0.0])
    # Unobserved feedback targets and missing first-day tests do not affect weights.
    preds = {
        "last": np.array([[0.0, 1.0], [1.0, 1.0], [np.nan, 1.0], [2.0, 2.0]]),
        "other": np.array([[2.0, 2.0], [2.0, 2.0], [np.nan, 2.0], [5.0, 5.0]]),
    }
    y = np.array([[1.0, 1.0], [1.5, 1.0], [900.0, 1.0], [np.nan, np.nan]])
    a = combine.Mixture.fit(("last", "other"), preds, y, np.array([1.3, 2.0]))
    np.testing.assert_allclose(a.weights, [[0.5, 0.5], [1.0, 0.0]])
    np.testing.assert_allclose(
        a.predict(preds), [[1.0, 1.0], [1.5, 1.0], [np.nan, 1.0], [3.5, 2.0]]
    )
    with np.testing.assert_raises(ValueError):
        combine.simplex(np.array([[np.nan, 4.0]]), np.array([2.0]))


def test_fitters():
    rng = np.random.default_rng(333)
    x = rng.normal(size=(220, 3))
    y = x[:, :2].copy()
    y[::5, 0] = np.nan
    for method in models.LEARNERS:
        predicted = models.learn(method, x, y, x[:6])
        assert predicted.shape == (6, 2) and np.isfinite(predicted).all()
        assert (np.abs(predicted - x[:6, :2])).mean() < 0.6
