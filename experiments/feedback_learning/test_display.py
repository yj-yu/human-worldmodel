# SPDX-License-Identifier: MIT
"""Brute-force checks against synthetic neighbors and individual positions."""

import numpy as np

import display as d
import display_scores as ds
import prepare
import scoring


def test_neighbor():
    # Equal distances retain input order. Same keys for both methods.
    x = np.array([[2.0, 30.0]])
    ref = np.array([[1.0, 30.0], [2.0, 50.0], [4.0, 30.0], [3.0, 30.0]])
    ii = d.neighbors(x, ref, np.array([1.0, 20.0]), k=3)
    np.testing.assert_array_equal(ii, [[0, 1, 3]])
    ref[0, 1] = np.nan
    with np.testing.assert_raises(ValueError):
        d.neighbors(x, ref, np.ones(2), k=1)
    prepare.disjoint(np.arange(4), np.arange(4, 7))
    with np.testing.assert_raises(ValueError):
        prepare.disjoint(np.arange(4), np.arange(3, 7))


def test_projection():
    zero = np.zeros((1, 8))
    residual = np.vstack(
        [np.array([-1.0, 2.0, 4.0, 0.0, 0.0, 1.0, 0.0, 0.0]), np.zeros(8)]
    )
    indices = np.array([[0, 1, 1]])
    bits = d.signs(zero, zero, residual, indices)
    np.testing.assert_array_equal(bits, [[38, 0, 0]])


def kernels():
    x = d.ns.PROFILES
    h = 1 - np.abs(x[:, None, :] - x[None, :, :]).mean(2)
    return dict.fromkeys(("hamming", "en", "ko", "en_mean", "ko_mean"), h)


def test_positions():
    rng = np.random.default_rng(776)
    table = np.vstack(
        (
            np.array([[0, 0, 1, 2, 3, 3], [0, 0, 0, 1, 1, 1]]),
            rng.integers(0, 256, size=(29, 6)),
        )
    )
    result = d.laws(table, kernels())
    for i, codes in enumerate(table):
        cost = np.array([sum(int(a ^ b).bit_count() for b in codes) for a in codes])
        opt = codes[cost == cost.min()]
        np.testing.assert_allclose(
            result["hamming"][i], np.bincount(opt, minlength=256) / len(opt)
        )
    # 0/1/2/3 have equal loss but 0 and 3 have two winning positions each.
    np.testing.assert_allclose(result["hamming"][0, :4], [2 / 6, 1 / 6, 1 / 6, 2 / 6])


def test_exchange():
    a = np.array([[0.5, 0.5], [1.0, 0.0], [0.25, 0.75]])
    b = np.array([[0.25, 0.75], [1.0, 0.0], [1.0, 0.0]])
    out = ds.exchange(a, b)
    dot = a @ b.T
    np.testing.assert_allclose(out["same"], np.diag(dot).mean())
    np.testing.assert_allclose(out["different"], dot[~np.eye(3, dtype=bool)].mean())


def test_scores():
    n = 80
    rng = np.random.default_rng(101)
    # Two methods see exactly the same artificial bank.
    codes = rng.integers(0, 256, (n, 6))
    draws = d.laws(codes, kernels())
    y = rng.integers(0, 2, (n, 8)).astype(float)
    f, b, m = ds.terms(draws["uniform"], y)
    profiles = d.ns.PROFILES[codes]
    np.testing.assert_allclose(f, profiles.mean(1))
    np.testing.assert_allclose(
        m, np.abs(profiles - y[:, None, :]).mean(1), rtol=0, atol=3e-16
    )
    np.testing.assert_allclose(m - b, np.var(profiles, axis=1), atol=1e-15)
    baseline = np.zeros((n + 1, 8))
    recipients = np.arange(n + 1) > 0
    outcomes = np.vstack([np.full(8, 300.0), y])
    outcomes[2:6, 0] = np.nan
    report = ds.evaluate(
        dict.fromkeys(d.METHODS, draws), recipients, baseline, outcomes, repeats=115
    )
    assert report["complete"] == n - 4
    np.testing.assert_array_equal(
        report["paired"]["hybrid-last/hamming"]["ci95"], np.zeros((2, 3))
    )
    np.testing.assert_allclose(
        report["last"]["displays"]["uniform"]["brier"], b[[0, *range(5, n)]].mean()
    )
    complete = recipients & np.isfinite(outcomes).all(1)
    data = b[[0, *range(5, n)]]
    ref = np.full((n + 1, 8), np.nan)
    ref[complete] = data
    order = np.random.default_rng(scoring.SEED).integers(0, n + 1, size=(115, n + 1))
    np.testing.assert_allclose(
        ds.resample(data, complete, 115), np.nanmean(ref[order], axis=1)
    )


def test_end_to_end():
    rng = np.random.default_rng(839)
    reference = np.full((132, 8), 10.0)
    y = np.where(rng.integers(0, 2, reference.shape), 12.0, 8.0)
    y[[1, 9], 3] = np.nan
    last = np.full((5, 8), 10.0)
    last[0, 3] = np.nan
    x = {"last": last, "hybrid": last + 1}
    r = {"last": reference, "hybrid": reference + 1}
    audit, ok, q = d.generate(x, np.ones(8), r, y, kernels())
    np.testing.assert_array_equal(ok, [False, True, True, True, True])
    assert audit["recipients"] == 4 and audit["references"] == 130
    assert audit["last"] == audit["hybrid"]
    # The same +1 on reference and recipient forecasts cancels in every panel.
    bits = (y[np.isfinite(y).all(1)][:128] > 10) @ d.ns.BITS
    expected = np.bincount(bits, minlength=256) / 128
    np.testing.assert_allclose(q["last"]["uniform"], np.tile(expected, (4, 1)))
    for a in q["last"].values():
        np.testing.assert_allclose(a.sum(1), 1.0)
