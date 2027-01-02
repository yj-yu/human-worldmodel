# SPDX-License-Identifier: MIT
"""Independent checks of shuffled and cross-bank agreement."""

from __future__ import annotations

import json
from itertools import permutations
from pathlib import Path

import numpy as np

import null_control
import order_control as oc


def test_between():
    # Enumerate all 2x2 independent choices of the bank at each of
    # two recipients. Verify the interpretation of each component.
    rng = np.random.default_rng(6263)
    x = rng.dirichlet(np.ones(3), size=(2, 2))
    y = rng.dirichlet(np.ones(3), size=(2, 2))
    indices = np.array([[a, b] for a in range(2) for b in range(2)])
    stats = null_control.permutation_draws(np.arange(2), 16, 93)
    terms = []
    for i in indices:
        for j in indices:
            a = x[np.arange(2), i]
            b = y[np.arange(2), i]
            c = x[np.arange(2), j]
            d = y[np.arange(2), j]
            _, v = oc.cross(((a, b), (c, d)), stats)
            terms.append(v[0])
            brute = [
                ((a * d[list(p)]).sum() + (c * b[list(p)]).sum()) / 4
                for p in permutations(range(2))
            ]
            np.testing.assert_allclose(v[0, 2], np.mean(brute), atol=1e-12)
    q = np.mean(terms, axis=0)
    u = x.mean(axis=1)
    w = y.mean(axis=1)
    target = (u * w).sum() / 2
    expected = (x * y).sum() / 4
    null = u.mean(axis=0) @ w.mean(axis=0)
    np.testing.assert_allclose(
        q[:5], [expected, target, null, expected - target, target - null], atol=1e-12
    )
    for k, t in ((5, u), (6, w)):
        np.testing.assert_allclose(
            q[k], np.sum((t - t.mean(axis=0)) ** 2) / 2, atol=1e-12
        )
    assert q[4] ** 2 <= q[5] * q[6] + 1e-12


def test_same_inputs():
    # No between-person information with identical laws for all participants.
    p = np.array([[0.5, 0, 0.5], [0.5, 0, 0.5]])
    q = np.array([[0.0, 1, 0], [0.0, 1, 0]])
    stats = null_control.permutation_draws([1, 2], 24, 78)
    _, v = oc.cross(((p, p), (p, p)), stats)
    assert (v[:, :3] == 0.5).all() and not v[:, 3:].any()
    _, v = oc.cross(((p, p), (q, q)), stats)
    assert (v[:, 3] == 0.75).all() and not v[:, 4:].any()


def read(key):
    return json.loads((Path(__file__).parent / "report" / f"{key}.json").read_bytes())


def test_reports():
    null = read("null")
    seeds = ("731421", "4753802")
    for model in ("e5", "full", "mini"):
        pos = read("positions-" + model)
        doc = read("order-" + model)
        assert doc["model"] == model and doc["positions"] == pos["vectors"]
        assert doc["vectors"] == null["vectors"][model]
        split = doc["split"]
        for name, row in split.items():

            def val(t, s=row):
                return s[t]["mean"]

            assert abs(val("same") - val("cross") - val("bank")) < 1e-8
            assert abs(val("cross") - val("shuffled") - val("recipient")) < 1e-8
            if name.endswith(".change"):
                continue
            assert all(
                -1e-9 <= val(k) <= 1 + 1e-9 for k in ("same", "cross", "shuffled")
            )
            if name == "uniform":
                assert abs(val("en_self") - val("recipient")) < 1e-9
                assert abs(val("ko_self") - val("recipient")) < 1e-9
            elif name in ("forward", "centered"):
                label = "original" if name == "forward" else name
                reference = [
                    null[s][model]["pairs"]["full_forward"][label]["matched"]["mean"]
                    for s in seeds
                ]
                assert abs(val("same") - np.mean(reference)) < 1e-8
            else:
                style, policy = name.split(".")
                expected = [
                    doc[s]["pairs"][style][policy]["matched"]["mean"] for s in seeds
                ]
                assert abs(val("same") - np.mean(expected)) < 1e-8
        for seed in seeds:
            sample = doc[seed]
            assert sample["n"] == pos[seed]["n"] == 6051
            for style in ("full", "status"):
                items = sample["pairs"][style]
                for key in ("matched", "shuffled", "gap"):
                    assert (
                        abs(
                            items["change"][key]["mean"]
                            - items["average"][key]["mean"]
                            + items["single"][key]["mean"]
                        )
                        < 1e-8
                    )
                for tag, key in (("single", "language"), ("average", "mean_kernel")):
                    entry = items[tag]
                    matched = entry["matched"]["mean"]
                    assert (
                        abs(entry["gap"]["mean"] - matched + entry["shuffled"]["mean"])
                        < 1e-8
                    )
                    tv = pos[seed]["estimates"][style + "." + key + ".tv"]["mean"]
                    ties = sum(
                        sample["estimates"][f"{style}.{tag}.{l}.tie"]["mean"]
                        for l in ("en", "ko")
                    )
                    assert -1e-8 <= 1 - tv - matched <= ties + 1e-8
                    assert (
                        0
                        <= sample["estimates"][style + "." + tag + ".both_zero"]["mean"]
                        <= matched + 1e-8
                    )
