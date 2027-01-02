# SPDX-License-Identifier: MIT
"""Masked joint regression for eight ICU measurements. NumPy and CPU only."""

from itertools import pairwise

import numpy as np


def initialize(rng, nin, nout):
    dims = (nin, 64, 32, nout)
    params = []
    for i, (a, b) in enumerate(pairwise(dims)):
        sigma = np.sqrt(2 / a) if i < 2 else 0.03
        params.extend((rng.normal(0, sigma, (a, b)), np.zeros(b)))
    return params


def forward(params, x):
    a, c, b, d, w, e = params
    h1 = np.maximum(x @ a + c, 0)
    h2 = np.maximum(h1 @ b + d, 0)
    return h2 @ w + e, h1, h2


def objective(params, x, y, frequency):
    """Weights are fit once on training labels. Missing entries have zero gradient."""
    _, _, b, _, w, _ = params
    prediction, h1, h2 = forward(params, x)
    mask = np.isfinite(y)
    diff = np.where(mask, prediction - y, 0)
    energy = np.sqrt(diff**2 + 0.01)
    norm = y.size * frequency
    loss = np.sum(mask * energy / norm)
    delta = diff / (energy * norm)
    g2 = (delta @ w.T) * (h2 > 0)
    g1 = (g2 @ b.T) * (h1 > 0)
    return loss, (x.T @ g1, g1.sum(0), h1.T @ g2, g2.sum(0), h2.T @ delta, delta.sum(0))


def fit(x, y, seed, epochs=24):
    """Adam with bias correction, 0.9/0.999 moments and epsilon 1e-8."""
    rng = np.random.Generator(np.random.PCG64(seed))
    freq = np.isfinite(y).mean(0)
    if not (freq > 0).all() or not np.isfinite(x).all() or len(x) != len(y):
        raise ValueError("Invalid training sample")
    params = initialize(rng, x.shape[1], y.shape[1])
    m = [np.zeros_like(p) for p in params]
    v = [np.zeros_like(p) for p in params]
    step = 0
    for epoch in range(epochs):
        rate = 0.002 if epoch < 16 else 0.0005
        order = rng.permutation(len(y))
        for start in range(0, len(y), 128):
            batch = order[start : start + 128]
            step += 1
            _, grad = objective(params, x[batch], y[batch], freq)
            for p, a, b, g in zip(params, m, v, grad, strict=True):
                a *= 0.9
                a += 0.1 * g
                b *= 0.999
                b += 0.001 * g * g
                p -= (
                    rate
                    * (a / (1 - 0.9**step))
                    / (np.sqrt(b / (1 - 0.999**step)) + 1e-8)
                )
    if not all(np.isfinite(p).all() for p in params):
        raise ArithmeticError("Non-finite network parameter")
    return params


def ensemble(x, y, other):
    return np.mean(
        [forward(fit(x, y, s), other)[0] for s in (9001, 9002, 9003)], axis=0
    )
