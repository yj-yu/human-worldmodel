# SPDX-License-Identifier: MIT
"""Independent checks for opposite displays and risk-constrained common choices."""

import json
from pathlib import Path

import numpy as np
from scipy.optimize import linprog

import case_tolerance as ct
import exhaustive
import reversal


def test_limits():
    rng = np.random.default_rng(2079)
    examined = 0
    for k in (1, 2, 4, 8, 19):
        p = np.concatenate([rng.random((32, k)), rng.integers(9, size=(32, k)) / 8])
        pos = rng.integers(2, size=p.shape).astype(bool)
        direct, count, err = exhaustive.independent(p, {"h": pos})
        fast = reversal.balance_limits(p, pos)
        assert err < 1e-12
        np.testing.assert_allclose(direct[:, 0], fast, atol=1e-12, rtol=0.0)
        examined += count
    p = np.array([[0.12, 0.22, 0.39, 0.55, 0.72], [0.1, 0.1, 0.1, 0.1, 0.1]])
    h = np.array([[1, 1, 0, 0, 1], [1, 1, 0, 0, 1]])
    np.testing.assert_allclose(
        reversal.balance_limits(p, h), [[7 / 15, 1 / 16], [0, 0]]
    )
    return examined


def test_tolerance():
    """For every band solve a fresh feasibility problem over candidate masses."""
    rng = np.random.default_rng(17176)
    checked = 0
    for k in (1, 3, 6, 10):
        p = rng.integers(17, size=(16, k)) / 16
        loss = rng.integers(9, size=(2, 16, k)) / 8
        p[:4] = rng.random((4, k))
        loss[:, :4] = rng.random((2, 4, k))
        for budget in (0.0, 0.375, 0.625):
            mix, det = ct.first_feasible(p, loss, budget)
            for j, bank in enumerate(p):
                d = abs(bank - bank.mean())
                for width in np.unique(d):
                    allowed = d <= width
                    r = loss[:, j, allowed]
                    n = r.shape[1]
                    ans = linprog(
                        np.zeros(n),
                        A_ub=r,
                        b_ub=np.full(2, budget),
                        A_eq=np.ones((1, n)),
                        b_eq=[1.0],
                    )
                    assert ans.status in (0, 2)
                    assert (mix[j] <= width) == ans.success
                    assert (det[j] <= width) == np.any((r <= budget).all(axis=0))
                    checked += 1
    # Two draws have opposite costs. They agree with the budget at equality
    # only if each draw is used half the time.
    mix, det = ct.first_feasible([[0, 0.5, 1]], [[[0.25, 1, 0]], [[0, 1, 0.25]]], 0.125)
    assert mix[0] == 0.5 and np.isposinf(det[0])
    return checked


def test_reports():
    folder = Path(__file__).parent / "report"
    d = json.loads((folder / "reversal.json").read_bytes())
    for r in (d["stroke"], d["stroke_secondary"], *d["support"].values()):
        for key, v in r["counts"].items():
            assert abs(v / r["n"] - r["estimates"][key]["mean"]) < 1e-9
            field, policy = key.rsplit(".", 1)
            if policy != "strict":
                other = "quarter" if policy == "close" else "strict"
                assert v <= r["counts"][field + "." + other]
    t = json.loads((folder / "tolerance.json").read_bytes())
    for seed in ("731421", "4753802"):
        r = t[seed]
        for model in t["vectors"]:

            def rates(key, r=r):
                return np.array(
                    [r[key + "." + str(q)]["mean"] for q in t["tolerance_pp"]]
                )

            fixed = rates(model + ".fixed")
            mixed = rates(model + ".random")
            assert np.all(fixed <= mixed) and np.all(mixed <= rates("any"))
            assert np.all(np.diff(fixed) >= 0) and np.all(np.diff(mixed) >= 0)
            np.testing.assert_allclose(
                mixed - fixed, rates(model + ".difference"), atol=2e-10
            )
            raw = json.loads((folder / ("wording-" + model + ".json")).read_bytes())
            assert raw["vectors"] == t["vectors"][model]
            out = raw[seed]["statistics"]["common.outside_pct.10"]
            assert abs(1 - out["mean"] - fixed[-1]) < 2e-9
