# SPDX-License-Identifier: MIT
"""Independent full pair LP checks for preservation of all profile rates."""

from itertools import combinations

import numpy as np
from scipy.optimize import linprog

import profile_law as law


def direct(p, labels, floor):
    mean = p.mean() if p.min() != p.max() else p[0]
    # Each column carries the frequencies of a single permitted pair.
    pairs = [(i, i) for i, x in enumerate(p) if x == mean]
    for i, j in combinations(range(len(p)), 2):
        a, b = sorted((p[i], p[j]))
        if a < mean < b and min(mean - a, b - mean) >= floor * (b - a):
            pairs.append((i, j))
    if not pairs:
        return None
    _, group = np.unique(labels, return_inverse=True)
    hit = np.eye(group.max() + 1)[group]
    i, j = np.array(pairs).T
    s = (hit[i] + hit[j]).T / 2
    m, k = s.shape
    # TV is the sum of positive excesses over the profile frequencies.
    result = linprog(
        np.r_[np.zeros(k), np.ones(m)],
        A_ub=np.column_stack((s, -np.eye(m))),
        b_ub=hit.mean(axis=0),
        A_eq=np.r_[np.ones(k), np.zeros(m)][None, :],
        b_eq=[1.0],
        method="highs-ipm",
    )
    if not result.success:
        raise AssertionError(result.message)
    return result.fun


def test_profiles():
    rng = np.random.default_rng(65563)
    n = 0
    found = 0
    for k in (1, 2, 4, 8, 16):
        for t in range(8):
            p = rng.integers(0, 17, size=k) / 16 if t % 2 == 0 else rng.random(k)
            if t == 7:
                p.fill(0.1)
            groups = (np.arange(k), rng.integers(-2, 2, size=k), np.zeros(k))
            for floor in (0.0, 0.25, 0.45, 0.5):
                bound = 1.0
                for labels in groups:
                    reference = direct(p, labels, floor)
                    actual = law.nearest(p, labels, floor=floor)
                    n += 1
                    assert (reference is None) == (actual.plan is None)
                    if reference is None:
                        assert actual.tv is None
                        continue
                    assert abs(actual.tv - reference) < 1e-9
                    assert actual.tv <= bound + 1e-9
                    bound = actual.tv
                    assert (
                        abs(actual.tv - max(actual.isolated, actual.unmatched / 2))
                        < 1e-9
                    )
                    w = actual.plan
                    assert (
                        w.probability.min() > 0 and abs(w.probability.sum() - 1) < 1e-10
                    )
                    assert (
                        np.minimum(w.left_weight, 1 - w.left_weight).min()
                        >= floor - 1e-12
                    )
                    assert actual.residual < 1e-10
                    found += 1
    return n, found


def test_examples():
    # One side holds 3 of 4 candidates. Profile grouping restores feasibility.
    p = [0.0, 0.0, 0.0, 1.0]
    assert law.nearest(p).tv == 0.25
    assert law.nearest(p, ["A", "B", "C", "C"]).tv == 0
    assert law.nearest(p, floor=0.45).tv is None
    # One isolated index. All legal pairs use the other two.
    p = [4 / 16, 7 / 16, 13 / 16]
    assert law.nearest(p, floor=0.25).tv == 1 / 3
    assert law.nearest([0.5, 0.5]).tv == 0
    for floor in (-1.0, 0.6, np.nan):
        with np.testing.assert_raises(ValueError):
            law.nearest([0.5], floor=floor)
    for labels in ([1.0], [[2, 3]], [0, np.nan]):
        with np.testing.assert_raises(ValueError):
            law.nearest([0.1, 0.9], labels)


def test_reports():
    import json
    from pathlib import Path

    root = Path(__file__).parent / "report"
    d = json.loads((root / "profiles.json").read_bytes())
    slack = json.loads((root / "slack.json").read_bytes())
    assert set(d) == set(slack) == {"731421", "4753802"}
    for key, s in d.items():
        assert s["seed"] == int(key)
        for source, table in s["sources"].items():
            assert table["n"] == 6051 and 0 <= table["max_residual"] <= 1e-10
            last = np.full(3, 6051)
            prev = 6051
            for floor in ("positive", "quarter", "close"):
                item = table["floors"][floor]
                n = item["n"]
                assert 0 < n <= prev and n + item["empty"] == 6051
                prev = n
                v = item["estimates"]
                exact = []
                low = 0.0
                for res in ("bits", "status", "index"):
                    count = item["exact"][res]
                    assert round(n * v[res + ".exact"]["mean"]) == count
                    tv = v[res + ".tv"]["mean"]
                    assert low <= tv <= item["maximum"][res] + 1e-8
                    assert -1e-9 <= v[res + ".isolated"]["mean"] <= tv + 1e-9
                    assert tv - 1e-9 <= v[res + ".unmatched"]["mean"] <= 2 * tv + 1e-9
                    low = tv
                    exact.append(count)
                assert (
                    exact == sorted(exact, reverse=True)
                    and (np.array(exact) <= last).all()
                )
                last = exact
                if source == "age_sex" and floor == "quarter":
                    # Any law matching all 256 profiles also matches
                    # every one of the 36 individual and pair rates.
                    assert exact[0] <= slack[key]["coverage"]["0"]
