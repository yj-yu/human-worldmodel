# SPDX-License-Identifier: MIT
"""Direct LP checks on tiny banks, including ties and empty sets."""

from itertools import combinations

import numpy as np
from scipy.optimize import linprog

import shared_pairs as sp


def direct_pairs(p, r, h, floor):
    """A variable for every permissible pair, with no ordering shortcut."""
    mu = p[0] if p.max() == p.min() else p.mean()
    cols = []
    for i in range(len(p)):
        if p[i] == mu:
            cols.append((i, i))
    for i, j in combinations(range(len(p)), 2):
        x, y = sorted([p[i], p[j]])
        # Both weights clear the floor iff both distances clear the
        # same fraction of the total interval length.
        if x < mu < y and min(mu - x, y - mu) >= floor * (y - x):
            cols.append((i, j))
    if not cols:
        return None
    left, right = np.array(cols).T
    u = (r[:, left] + r[:, right]) / 2
    g = (h[left] + h[right]).T / 2
    a = np.vstack([np.ones(len(cols)), g])
    res = linprog(
        np.r_[np.zeros(len(cols)), 1.0],
        A_ub=np.column_stack([u, -np.ones(len(r))]),
        b_ub=np.zeros(len(r)),
        A_eq=np.column_stack([a, np.zeros(len(a))]),
        b_eq=np.r_[1.0, h.mean(axis=0)],
        method="highs-ipm",
    )
    if res.status == 2:
        return None
    if not res.success:
        raise AssertionError(res.message)
    return float(res.fun)


def test_direct():
    rng = np.random.default_rng(87502)
    trials = 0
    feasible = 0
    separated = 0
    for k in (1, 2, 4, 8, 16):
        for t in range(8):
            p = rng.random(k) if t < 3 else rng.integers(17, size=k) / 16
            if t == 7:
                p.fill(0.1)
            r = rng.random((1 + t % 3, k))
            if t == 4:
                r.fill(0.0)
            h = rng.integers(2, size=(k, 3)).astype(float)
            bank = sp.Bank(p)
            for floor in (0.0, 0.25, 0.45, 0.5):
                for fields in (h[:, :0], h[:, :1], h):
                    direct = direct_pairs(p, r, fields, floor)
                    answer = bank.optimize(r, fields, floor=floor)
                    trials += 1
                    assert (answer.plan is None) == (direct is None)
                    if direct is None:
                        if answer.separation is not None:
                            assert answer.separation > 1e-8
                            separated += 1
                        continue
                    feasible += 1
                    assert abs(direct - answer.cost) < 1e-7
                    plan = answer.plan
                    q = plan.positions()
                    assert abs(q.sum() - 1) < 1e-12 and q.min() >= 0
                    assert len(plan.left) <= k
                    assert min(plan.left_weight) >= floor - 1e-12
                    assert max(plan.left_weight) <= 1 - floor + 1e-12
                    assert abs(plan.influence() @ p - bank.mean) < 1e-12
                    np.testing.assert_allclose(
                        q @ fields, fields.mean(axis=0), atol=1e-7
                    )
                    np.testing.assert_allclose((r @ q).max(), direct, atol=1e-7)
    assert feasible > 0 and separated > 0 and trials > feasible + separated
    return trials, feasible, separated


def test_thresholds():
    # Two below, two above. Equal mass on each side is enough at zero
    # floor, but the closest negative has no admissible partner at .25.
    p = np.array([0.4375, 0.0625, 0.75, 0.75])
    bank = sp.Bank(p)
    h = np.eye(4)
    r = np.zeros((2, 4))
    assert bank.optimize(r, h).cost == 0
    fail = bank.optimize(r, h, floor=0.25)
    assert fail.plan is None and fail.separation > 0
    # One central case is a permissible singleton. A numerical equality
    # at 1/4 must be retained, including a duplicate case on either side.
    p = np.array([0.125, 0.625, 0.625, 0.625, 0.5])
    result = sp.Bank(p).optimize(np.array([[0.0, 0.0, 0.0, 0.0, 1.0]]), floor=0.25)
    assert result.cost == 0
    assert np.allclose(result.plan.left_weight, 0.25)
    strict = sp.Bank(p).optimize(np.array([[0.0, 0.0, 0.0, 0.0, 1.0]]), floor=0.26)
    assert strict.cost == 1 and strict.plan.positions()[4] == 1
    # Equal expected numerical mass and equal expected visible mass
    # impose different linear constraints, even with the same mean.
    assert not np.allclose(result.plan.influence(), result.plan.positions())


def test_reports():
    import json
    from pathlib import Path

    root = Path(__file__).parent / "report"
    masks = {}
    for model in ("e5", "full", "mini"):
        ref = json.loads((root / f"wording-{model}.json").read_bytes())
        doc = json.loads((root / f"joint-{model}.json").read_bytes())
        assert set(doc) == {"731421", "4753802"}
        for key, item in doc.items():
            assert item["digest"] == ref["vectors"] and item["seed"] == int(key)
            assert item["model"] == model
            assert (
                item["banks"] == ref[key]["n"] == 6051 and item["max_residual"] <= 1e-7
            )
            v = item["estimates"]
            for group, control in (
                ("free", "common.mixture.cost"),
                ("first", "common.preserve.cost"),
                ("second", "extended.pairs"),
            ):
                baseline = ref[key]["statistics"][control]
                for metric in ("mean", "low", "high"):
                    assert abs(v[group + ".common"][metric] - baseline[metric]) < 2e-8
                previous = 1.0
                for tag in ("strict", "quarter"):
                    prefix = group + "." + tag + "."
                    fraction = v[prefix + "feasible"]["mean"]
                    assert 0 <= fraction <= previous
                    previous = fraction
                    entry = v[prefix + "cost"]
                    assert entry["n"] == round(item["banks"] * fraction)
                    assert entry["replicates"] == 4000
                    assert (
                        v[prefix + "base"]["n"]
                        == v[prefix + "added"]["n"]
                        == entry["n"]
                    )
                    assert (
                        abs(
                            entry["mean"]
                            - v[prefix + "base"]["mean"]
                            - v[prefix + "added"]["mean"]
                        )
                        < 1e-8
                    )
                    assert v[prefix + "added"]["mean"] >= -1e-8
                    assert masks.setdefault((key, prefix), entry["n"]) == entry["n"]
                assert v[group + ".quarter.vs_strict"]["mean"] >= -1e-8

    slack = json.loads((root / "slack.json").read_bytes())
    assert set(slack) == {"731421", "4753802"}
    for key, item in slack.items():
        assert item["seed"] == int(key) and item["banks"] == 6051
        assert 0 <= item["max_residual"] <= 1e-7
        covered = [item["coverage"][str(x)] for x in (0, 0.0001, 0.001, 0.005, 0.01)]
        assert covered == sorted(covered) and covered[-1] <= item["banks"]
        assert covered[0] == item["banks"] - item["infeasible"]
        assert covered[0] == masks[key, "second.quarter."]
        if item["infeasible"]:
            r = item["relaxation"]
            assert 1e-7 < r["min"] <= r["median"] <= r["max"] <= 1
            assert all(
                (covered[i] == item["banks"]) == (x + 1e-7 >= r["max"])
                for i, x in enumerate((0, 0.0001, 0.001, 0.005, 0.01))
            )


def test_slack():
    import pair_slack

    p = np.array([0.25, 0.5, 0.75, 0.5])
    # For this symmetric bank the mean is attainable with both extreme and
    # central pairs. Giving all candidates equal probability suffices.
    assert pair_slack.solve(p, np.arange(4))[0] < 1e-7
    # Mean 8/16. A deviation of 1/16 cannot match a deviation of 5/16.
    # Only the unique case at 7/16 is excluded and it carries its own code.
    p = np.array([4, 7, 13]) / 16
    assert abs(pair_slack.solve(p, np.array([0, 1, 0]))[0] - 1 / 3) < 1e-7
    # Check feasibility by direct enumeration too, including exact ties.
    rng = np.random.default_rng(48211)
    checked = 0
    for k in (3, 7, 13):
        for _ in range(10):
            p = rng.integers(0, 17, size=k) / 16
            codes = rng.integers(0, 256, size=k)
            bank = sp.Bank(p)
            if len(bank.eligible(0.25)[0]) == 0:
                continue
            slack, err = pair_slack.solve(p, codes)
            h = pair_slack.ns.PROFILES[codes]
            i, j = np.triu_indices(h.shape[1], 1)
            g = np.column_stack((h, h[:, i] * h[:, j]))
            assert err <= 1e-7
            assert abs(pair_slack.direct(bank, g, 0.25) - slack) <= 1e-7
            checked += 1
    assert checked >= 20


def test_bad_inputs():
    from numpy.testing import assert_raises

    for p in ([], [1.5, 1], [[0.5, 0.5]], [np.nan]):
        with assert_raises(ValueError):
            sp.Bank(p)
    bank = sp.Bank([0.1, 0.7])
    for floor in (-0.1, np.nan, 0.51):
        with assert_raises(ValueError):
            bank.optimize([[0, 0]], floor=floor)
    for loss in ([1, 0], [[1]], [[0, -1]], [[0, np.inf]]):
        with assert_raises(ValueError):
            bank.optimize(loss)
