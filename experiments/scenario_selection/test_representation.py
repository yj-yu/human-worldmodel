# SPDX-License-Identifier: MIT
"""Independent checks using small fictional banks and enumerated loss."""

import numpy as np

from representation import compare, consensus, frequencies, independent_banks


def test_visible():
    rng = np.random.default_rng(8481)
    for k in (1, 2, 3, 5, 8, 13, 23):
        p = rng.integers(0, 17, (29, k)) / 16
        for categorical in (False, True):
            if categorical:
                x = np.eye(6)[rng.integers(6, size=p.shape)]
                y = np.eye(6)[rng.integers(6, size=len(x))]
            else:
                x = rng.integers(2, size=(*p.shape, 6))
                y = rng.integers(2, size=(len(x), 6))
            pairwise = (x[:, :, None, :] != x[:, None, :, :]).sum(axis=(2, 3))
            winners = pairwise == pairwise.min(axis=1, keepdims=True)
            expected = winners / winners.sum(axis=1, keepdims=True)
            np.testing.assert_array_equal(consensus(x), expected)
            # Explicitly enumerate all mismatches, including ties.
            freq, extra = frequencies(p, x)
            ref = freq["bank"]
            np.testing.assert_allclose(ref, x.mean(axis=1))
            for name, w in [("consensus", expected), ("bank", np.full(p.shape, 1 / k))]:
                delta = (x != y[:, None, :]).sum(axis=2)
                div = 2 if categorical else x.shape[-1]
                losses = compare(freq[name], ref, y, categorical=categorical)
                np.testing.assert_allclose(
                    losses["mismatch"], (w * delta).sum(axis=1) / div, atol=3e-13
                )
                np.testing.assert_allclose(
                    losses["score"], ((freq[name] - y) ** 2).sum(axis=1) / div
                )
            # One indicator can choose a case. Score a different indicator.
            proj, signal = frequencies(p, x, content=x[:, :, :1])
            np.testing.assert_allclose(
                proj["consensus"], (consensus(x[:, :, :1])[:, :, None] * x).sum(axis=1)
            )
            np.testing.assert_allclose(proj["nearest"], freq["nearest"])
            np.testing.assert_allclose(
                signal["nearest.slot_mse"], extra["nearest.slot_mse"]
            )
            for radius in (1, 5):
                d = np.abs(p - p.mean(axis=1)[:, None])
                tag = f"band_{radius}"
                for i, row in enumerate(d):
                    chosen = row <= radius / 100
                    assert bool(extra[tag + ".empty"][i]) == (not chosen.any())
                    if not chosen.any():
                        chosen = row == row.min()
                    np.testing.assert_allclose(freq[tag][i], x[i, chosen].mean(axis=0))
                    np.testing.assert_allclose(
                        extra[tag + ".slot_mse"][i], np.mean(row[chosen] ** 2)
                    )


def test_reference():
    # A constant prediction can have perfect marginal agreement and still err.
    y = np.array([[0], [1]])
    base = np.full_like(y, 0.5, dtype=float)
    for prob, score in [(base, 0.25), (y, 0), (1 - y, 1)]:
        out = compare(prob, base, y)
        assert out["score"].mean() == score
        assert out["loss_change"].mean() == score - 0.25
    # Malformed attributes, invalid categorical distributions and empty banks.
    for invalid in (
        lambda: consensus(np.zeros((2, 0, 1))),
        lambda: frequencies([[0.5, 0.8]], [[[1], [2]]]),
        lambda: frequencies([[0.5]], [[[1], [0]]]),
        lambda: frequencies([[1.01]], [[[1]]]),
        lambda: frequencies([[0.5]], [[[1]]], content=[[[1], [0]]]),
        lambda: compare(base, base, base),
        lambda: compare(base, base, y, categorical=True),
        lambda: compare(base + 1, base, y),
    ):
        with np.testing.assert_raises(ValueError):
            invalid()


def test_regeneration():
    # Enumerate all pairs from independent random banks. One attribute,
    # three possible bank frequencies and two possible values of the record.
    prob = np.array([0.0, 0.4, 0.8])
    mass = np.array([0.2, 0.1, 0.7])
    for y in (0, 1):
        a, b = np.meshgrid(prob, prob)
        u, v = np.meshgrid(mass, mass)
        truth = np.full((9, 1), y)
        first = a.reshape(-1, 1)
        second = b.reshape(-1, 1)
        p, var = independent_banks(first, second, truth)
        w = (u * v).ravel()
        assert np.isclose(w @ p, (prob @ mass - y) ** 2)
        assert np.isclose(w @ var, mass @ ((prob - prob @ mass) ** 2))
        # Equivalent evaluation by two independent calls using 0/1 draws.
        for a_value in prob:
            for b_value in prob:
                average = 0
                for h in (0, 1):
                    for g in (0, 1):
                        weight = (a_value if h else 1 - a_value) * (
                            b_value if g else 1 - b_value
                        )
                        average += weight * (abs(y - h) + abs(y - g) - abs(h - g)) / 2
                assert np.isclose(average, (a_value - y) * (b_value - y))
    with np.testing.assert_raises(ValueError):
        independent_banks(first, second[:-1], truth)
