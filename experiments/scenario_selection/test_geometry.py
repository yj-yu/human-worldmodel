# SPDX-License-Identifier: MIT
"""Finite, data-free checks of template centering and its negative control."""

import json
from itertools import permutations
from pathlib import Path

import numpy as np

import note_selection as ns
import null_control as nc
import score_geometry as geo


def test_factorial():
    x = (ns.PROFILES * 2 - 1).T
    v = np.stack(
        [np.ones(ns.N), x[0], x[0] * x[1], x[0] * x[1] * x[3], x[2] + 3 * x[5] * x[7]]
    )
    answer = geo.decompose(v)
    np.testing.assert_allclose(
        answer, [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [0.1, 0.9, 0]], atol=1e-11
    )
    # A positive inner product after subtracting the grid mean is
    # equivalent in ranking to centering both sets of embeddings.
    rng = np.random.default_rng(490)
    z = rng.normal(size=(ns.N, 9))
    z /= np.linalg.norm(z, axis=1, keepdims=True)
    k = z @ z.T
    u = z - z.mean(axis=0)
    banks = np.vstack([np.full(ns.N, 1 / ns.N), rng.dirichlet(np.ones(ns.N), size=3)])
    a, r = ns.select(banks, k - k.mean(axis=1, keepdims=True))
    b, t = ns.select(banks, u @ u.T)
    np.testing.assert_array_equal(a, b)
    np.testing.assert_allclose(t, r, atol=1e-11)
    np.testing.assert_array_equal(a[0], banks[0])


def test_dispersion():
    rng = np.random.default_rng(1157)
    for dim in (2, 4, 16):
        z = rng.normal(size=(ns.N, dim))
        z /= np.linalg.norm(z, axis=1, keepdims=True)
        s = z @ z.T
        p = rng.dirichlet(np.ones(ns.N), size=24)
        top, _ = ns.select(p, s)
        scores = p @ s.T
        for target in (0.0, 0.1, 0.8, 1.0):
            q = (1 - target) * p + target * top
            old = (p * (1 - scores)).sum(axis=1)
            new = (q * (1 - q @ s.T)).sum(axis=1)
            diff = 2 * ((q - p) * scores).sum(axis=1)
            shift = np.sum(((q - p) @ z) ** 2, axis=1)
            np.testing.assert_allclose(old - new, diff + shift, atol=2e-12)
            assert np.all(
                (old - new) / old + 1e-11 >= geo.contraction(p, scores, target)
            )


def test_shuffle():
    rng = np.random.default_rng(929)
    for n in (2, 3, 4, 5):
        for k in (1, 3, 9):
            pair = {tag: rng.dirichlet(np.ones(k), size=(2, n)) for tag in nc.METHODS}
            stats = nc.permutation(pair, np.arange(n), 125, 3)
            for tag, (x, y) in pair.items():
                expected = np.mean(
                    [(x * y[list(perm)]).sum() / n for perm in permutations(range(n))]
                )
                assert abs(stats[tag]["shuffled"]["mean"] - expected) < 1e-12
                assert abs(stats[tag]["matched"]["mean"] - (x * y).sum() / n) < 1e-12
    e = np.eye(2)
    out = nc.permutation(
        {"original": (e, e[:, ::-1]), "centered": (e, np.ones((2, 2)) / 2)},
        [1, 1],
        50,
        2,
    )
    assert out["centered"]["gap"]["mean"] == 0.0


def test_reports():
    folder = Path(__file__).parent / "report"
    g = json.loads((folder / "geometry.json").read_bytes())
    u = json.loads((folder / "null.json").read_bytes())
    assert g["vectors"] == u["vectors"]
    for key, digest in g["vectors"].items():
        doc = json.loads((folder / ("wording-" + key + ".json")).read_bytes())
        assert digest == doc["vectors"]
        for seed in ("731421", "4753802"):
            item = u[seed][key]
            basic = g[seed][key]
            for suffix, pair in item["pairs"].items():
                reference = doc[seed]["statistics"]["language." + suffix + ".tv"][
                    "mean"
                ]
                assert (
                    abs(basic["language." + suffix + ".original"]["mean"] - reference)
                    < 1e-9
                )
                for tag in nc.METHODS:
                    row = pair[tag]
                    actual = row["matched"]["mean"]
                    assert (
                        abs(actual - row["shuffled"]["mean"] - row["gap"]["mean"])
                        < 1e-9
                    )
                    assert (
                        item["estimates"][suffix + "." + tag + ".both_zero"]["mean"]
                        <= actual
                    )
                    forms = [lang + "_" + suffix + "." + tag for lang in ("en", "ko")]
                    if all(item["profiles"][k]["ties"] == 0 for k in forms):
                        assert (
                            abs(
                                actual
                                + basic["language." + suffix + "." + tag]["mean"]
                                - 1
                            )
                            < 1e-9
                        )
                    for form in forms:
                        assert (
                            item["estimates"][form + ".zero"]["mean"]
                            <= u[seed]["bank"]["available"]["mean"]
                        )
                        total = sum(
                            basic[form + "." + s]["mean"]
                            for s in ("single", "pair", "higher")
                        )
                        assert abs(total - 1) < 1e-9
