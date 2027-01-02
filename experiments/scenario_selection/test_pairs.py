"""Unit tests of compression, display fidelity and Monte Carlo expectations."""

from __future__ import annotations

import numpy as np

import pairs


def literal(p):
    n = len(p)
    d = p - np.mean(p)
    m = np.zeros(n)
    z = np.zeros(n)
    ignored = []
    for i in range(n):
        ref = np.maximum(-np.sign(d[i]) * d, 0)
        if ref.sum() == 0:
            ref[i] = 1
        ref /= ref.sum()
        for j in np.flatnonzero(ref):
            a = ref[j] / n
            w = 1.0 if i == j else abs(d[j]) / (abs(d[i]) + abs(d[j]))
            y = w * p[i] + (1 - w) * p[j]
            assert abs(y - np.mean(p)) < 2e-15
            m[i] += a * w
            m[j] += a * (1 - w)
            z[i] += a / 2
            z[j] += a / 2
            ignored.append([a, (p[i] + p[j]) / 2])
    return m, z, np.array(ignored).T


def test_contracts():
    rng = np.random.default_rng(189)
    for bank in [
        np.array([0.3]),
        np.repeat(0.3, 9),
        np.arange(11) / 10,
        np.array([0.1, 0.3, 0.5, 0.5, 0.5, 0.6, 1]),
        np.array([0, 0.5, 1.0]),
        np.array([1, 1, 1, 1, 0, 0], float),
        *[rng.random(k) for k in range(2, 52)],
    ]:
        m, z, (a, p) = literal(bank)
        assert np.abs(m - 1 / len(bank)).max() < 1e-13
        assert max(pairs.check_marginals(bank)) < 1e-13
        out = pairs.exact(bank[None, :])
        assert np.allclose(out["appearance_weight"][0], z, rtol=0, atol=1e-13)
        assert out["mirror_var"][0] <= bank.var() / 2 + 1e-14
        for y in [1.0, 0.0]:
            stats = pairs.losses(out, y)
            assert abs(stats["ignore_weights"][0] - a @ (p - y) ** 2) < 1e-12
            assert abs(stats["single"][0] - np.mean((bank - y) ** 2)) < 1e-14
            assert abs(stats["anchor_pair"][0] - (bank.mean() - y) ** 2) < 1e-14
            assert (
                abs(
                    stats["mirror_pair"][0]
                    - np.mean(((np.sort(bank) + np.sort(bank)[::-1]) * 0.5 - y) ** 2)
                )
                < 1e-14
            )
        i, j, w = pairs.two_points(bank[None, :], rng)
        assert max(abs(w * bank[i] + (1 - w) * bank[j] - bank.mean())) < 1e-14


def test_mask_and_budget():
    p = np.array(
        [[0.2, 0.3, 0.7, 0.9], [0.1, 0.3, 1, np.nan], [0.5, np.nan, np.nan, np.nan]]
    )
    a = pairs.exact(p, np.isfinite(p))
    for k, b in enumerate(p):
        v = pairs.exact(b[np.isfinite(b)][None, :])
        for key in v:
            if v[key].ndim == 1:
                assert abs(v[key][0] - a[key][k]) < 1e-14
    for f in [0.1, 0.25, 0.5, 0.75]:
        assert np.allclose(pairs.selection(np.ones(13), f), f, rtol=0, atol=1e-14)
        assert (
            abs(pairs.selection(np.array([1, 2, 3, 1, 3, 4, 5]), f).mean() - f) < 1e-14
        )


if __name__ == "__main__":
    test_contracts()
    test_mask_and_budget()
    print("enumeration, masking and ties passed")
