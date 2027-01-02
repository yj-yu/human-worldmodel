# SPDX-License-Identifier: MIT
"""Validate the probability recursion by enumerating every occupied subset."""

import numpy as np

import poisson_pairs as pp


def brute(d, p, rates, floors):
    n = len(p)
    bits = (np.arange(2**n)[:, None] >> np.arange(n)) & 1
    hit = -np.expm1(-p[None, :] * rates[:, None])
    prob = np.prod(np.where(bits[:, None, :], hit, 1 - hit), axis=2)
    chance = np.zeros((len(floors), len(rates)))
    for i, x in enumerate(bits):
        a = -d[(x > 0) & (d < 0)]
        b = d[(x > 0) & (d > 0)]
        if not len(a) or not len(b):
            continue
        z = np.minimum(a[:, None], b) / (a[:, None] + b)
        chance[z.max() >= floors] += prob[i]
    return chance


def test_probability():
    rng = np.random.default_rng(13792)
    rates = np.array([0.0, 0.01, 1.0, 7.0, 75.0, 300.0])
    floors = np.array([0.0, 0.1, 0.25, 0.45, 0.5])
    count = 0
    for k in (1, 2, 4, 6, 9):
        d = rng.integers(-8, 9, size=(12, k)).astype(float)
        d[:4] = rng.uniform(-1, 1, size=(4, k))
        d[4] = 0
        d[5] = d[5, :1]
        p = rng.dirichlet(np.ones(k + 1), size=len(d))[:, :k]
        p[-1] = 0
        actual = pp.edge_probability(d, p, rates, floors)
        for observed, x, y in zip(actual, d, p, strict=True):
            np.testing.assert_allclose(
                observed, brute(x, y, rates, floors), rtol=0, atol=1e-12
            )
            count += observed.size
    return count


def test_groups():
    # Four distinct states must be seen. One compatible pair of profiles
    # is enough. With a second disjoint comparison take a union.
    d = np.array([[-1.0, 1.0, -2.0, 2.0, -3.0, 3.0, -1.0, 1.0]])
    p = np.arange(1.0, 9.0)[None, :] / 100
    groups = np.full((2, 128, 18), -1)
    groups[0, 0, :2] = [0, 1]
    groups[1, 0, :2] = [2, 3]
    groups[0, 1, :2] = [4, 5]
    groups[1, 1, :2] = [6, 7]
    possible, prob = pp.matched(d, p, groups)
    hit = -np.expm1(-pp.RATES[:, None] * p)
    yes = 1 - (1 - hit[:, :4].prod(axis=1)) * (1 - hit[:, 4:].prod(axis=1))
    assert possible.all()
    np.testing.assert_allclose(
        prob[0], np.broadcast_to(yes, prob[0].shape), rtol=0, atol=1e-12
    )
    possible, prob = pp.matched(abs(d), p, groups)
    assert not possible.any() and not prob.any()
    for a, b in (
        ([[1, 2]], [[0.5, 0.6]]),
        ([[1]], [[np.nan]]),
        ([[np.inf]], [[0.0]]),
        ([1], [1]),
    ):
        with np.testing.assert_raises(ValueError):
            pp.edge_probability(a, b)


def test_integration():
    import json
    from pathlib import Path

    root = Path(__file__).parent / "report"
    d = json.loads((root / "integrated.json").read_bytes())
    ref = json.loads((root / "explicit.json").read_bytes())
    src = json.loads((root / "sources.json").read_bytes())
    n = d["n"]
    assert n == 6051 and d["states"] == 3**10 and d["assessed"] == 3 * 2 * 2**6 * 3**2
    assert 0 <= d["max_residual"] < 1e-10
    e = d["integrated"]
    v = e["estimates"]
    table = []
    for q in ("strict", "quarter", "close"):
        count = e["counts"][q + ".possible"]
        assert count == round(n * v[q + ".possible"]["mean"])
        table.append(
            [v[q + "." + str(rate)]["mean"] for rate in pp.RATES] + [count / n]
        )
    assert (np.diff(table, axis=1) >= -1e-9).all() and (
        np.diff(table, axis=0) <= 1e-9
    ).all()
    for seed in ("731421", "4753802"):
        item = d[seed]
        w = item["estimates"]
        orig = src[seed]["estimates"]["history"]
        mask = ref[seed]["estimates"]["history"]
        assert abs(w["brier"]["mean"] - orig["brier"]["mean"]) < 1e-9
        assert (
            abs(w["brier"]["mean"] - v["brier"]["mean"] - w["brier_shift"]["mean"])
            < 1e-9
        )
        assert (
            abs(w["error"]["mean"])
            <= w["abs_error"]["mean"] + 1e-10
            <= w["five_tv"]["mean"] + 2e-10
        )
        assert w["squared_error"]["mean"] >= w["abs_error"]["mean"] ** 2 - 1e-9
        assert abs(w["complete"]["mean"] - mask["complete"]["mean"]) < 1e-9
        for q in ("strict", "quarter", "close"):
            assert item["counts"][q + ".own.possible"] == round(
                n * mask["language.matched." + q]["mean"]
            )
            assert item["counts"][q + ".possible"] <= e["counts"][q + ".possible"]
