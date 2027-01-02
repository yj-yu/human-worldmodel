# SPDX-License-Identifier: MIT
"""Checks on synthetic states for the development-only examination screen."""

from itertools import combinations, product

import numpy as np

import precedent as pc


def test_sites():
    one = np.zeros((5, 10))
    one[1, 7] = 1
    one[3, 4] = 2
    one[4, 1] = -1
    keys = pc.lookup(one)
    assert keys.tolist() == [0, 9, 0, 2 * 3**5, pc.N]
    assert pc.references(one, [1, 2, 1, 3, 4]).sum() == 3
    assert pc.references(one, [1, 2, 3, 3, 4])[0] == 2
    with np.testing.assert_raises(ValueError):
        pc.lookup(one[:, :9])
    invalid = one.copy()
    invalid[0, 2] = np.inf
    with np.testing.assert_raises(ValueError):
        pc.lookup(invalid)
    states = np.zeros((8, 18))
    states[:, 8] = [1, 2, 1, 2, 1, 1, 2, 1]
    flags = np.array([1, 1, 33, 33, 129, 161, 161, 1])
    observed = np.ones(8, bool)
    observed[-1] = False

    def members(level):
        ix = pc.strata(states, flags, observed, level)
        return {tuple(tuple(b[b >= 0].tolist()) for b in q) for q in ix}

    assert members(False) == {((0, 1), (2, 3)), ((4,), (5, 6))}
    assert members(True) == {((0,), (2,)), ((1,), (3,)), ((4,), (5,)), ((), (6,))}


def test_bottleneck():
    rng = np.random.default_rng(968211)
    tested = 0
    for width in (1, 2, 4, 7):
        shape = (44, 3, 2, width)
        d = rng.integers(-7, 8, shape)
        p = rng.integers(0, 6, shape) / (30 * width)
        ok, rarest = pc.direct(d, p)
        for row in range(len(d)):
            want = np.zeros(3, bool)
            high = 0.0
            for g in range(d.shape[1]):
                for first, second in product(combinations(range(width), 2), repeat=2):
                    a, b = d[row, g, 0, list(first)]
                    c, e = d[row, g, 1, list(second)]
                    z = min(
                        p[row, g, 0, list(first)].min(),
                        p[row, g, 1, list(second)].min(),
                    )
                    if a * b >= 0 or c * e >= 0 or z <= 0:
                        continue
                    low = min(abs(a), abs(b)) / abs(a - b)
                    other = min(abs(c), abs(e)) / abs(c - e)
                    weights = min(low, other)
                    want |= weights >= np.array([0.0, 0.25, 0.45])
                    if weights >= 0.45:
                        high = max(high, z)
            assert np.array_equal(want, ok[row])
            assert high == rarest[row]
            tested += 1
    return tested


def test_precedent_report():
    import json
    from pathlib import Path

    root = Path(__file__).parent / "report"

    def read(name):
        return json.loads((root / (name + ".json")).read_bytes())

    d = read("precedent")
    original = read("integrated")
    fixed = read("counts")
    assert d["n"] == fixed["n"] == original["n"] == 6051
    assert d["development"] == 13321
    records = d["rules"]
    for i, level in enumerate(pc.LEVELS):
        for j, screen in enumerate(pc.SCREENS):
            rule = records[level + "." + screen]
            cnt = rule["counts"]
            est = rule["estimates"]
            assert 0 < rule["states"] <= 3456
            for k, v in cnt.items():
                assert 0 <= v <= d["n"] and abs(v / d["n"] - est[k]["mean"]) < 1e-12
            assert (
                cnt["strict"]
                >= cnt["quarter"]
                >= cnt["close"]
                >= cnt["at_65536"]
                >= cnt["at_4096"]
                >= cnt["at_256"]
            )
            for k in ("close", "chance_close"):
                total = records["eight.any"]["estimates"][k]["mean"]
                assert abs(total - est[k]["mean"] - est[k + "_lost"]["mean"]) < 1e-12
            assert (
                abs(
                    est["mass"]["mean"]
                    - est["held"]["mean"]
                    - est["mass_minus_held"]["mean"]
                )
                < 1e-12
            )
            for a, b in ((i - 1, j), (i, j - 1)):
                if a < 0 or b < 0:
                    continue
                upper = records[pc.LEVELS[a] + "." + pc.SCREENS[b]]
                assert all(cnt[k] <= upper["counts"][k] for k in cnt)
                assert rule["states"] <= upper["states"]
                assert (
                    est["chance_close"]["mean"]
                    <= upper["estimates"]["chance_close"]["mean"] + 1e-12
                )
    ref = records["eight.any"]
    assert ref["states"] == original["assessed"]
    for k in pc.FLOORS:
        assert ref["counts"][k] == original["integrated"]["counts"][k + ".possible"]
        for metric in ("mean", "low", "high"):
            assert (
                abs(
                    ref["estimates"]["chance_" + k][metric]
                    - fixed["estimates"][k + ".256"][metric]
                )
                < 1e-12
            )
