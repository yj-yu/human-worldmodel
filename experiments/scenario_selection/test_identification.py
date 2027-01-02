# SPDX-License-Identifier: MIT
"""Check sharp set estimates by enumeration and in direct probability coordinates."""

from itertools import combinations

import numpy as np
from scipy.optimize import linprog

import bounded_weights as bw
import forecast_bounds as fb


def vertices(x, h):
    """List all affine bases, keeping only nonnegative solutions."""
    n = len(x)
    g = np.column_stack([np.ones(n), x])
    rank = np.linalg.matrix_rank(g)
    answers = []
    for cells in combinations(range(n), rank):
        a = g[list(cells)].T
        q, _, r, _ = np.linalg.lstsq(a, g.mean(axis=0), rcond=None)
        if (
            r == rank
            and q.min() >= -1e-10
            and abs(a @ q - g.mean(axis=0)).max() < 1e-10
        ):
            answers.append(q @ h[list(cells)])
    y = np.stack(answers)
    return np.vstack([y.min(axis=0), y.max(axis=0)])


def test_bounds():
    rng = np.random.default_rng(6197)
    checks = 0
    for k in (1, 3, 5, 8):
        for case in range(6):
            p = rng.integers(17, size=k) / 16
            if case == 0:
                p.fill(0.1)
            h = rng.integers(2, size=(k, 4)).astype(float)
            x = np.column_stack([p, 1 - p, rng.random((k, 2))])
            for data in (p[:, None], x):
                exact = vertices(data, h)
                got, res = fb.bounds(data, h)
                np.testing.assert_allclose(got, exact, atol=1e-8, rtol=0.0)
                assert res <= 1e-7
                checks += h.shape[1]
                if data.shape[1] == 1:
                    np.testing.assert_allclose(
                        fb.scalar(p, h), got, atol=1e-9, rtol=0.0
                    )
            # Any affine score is identified by the observations.
            g = x @ rng.normal(size=x.shape[1]) + 0.75
            same, _ = fb.bounds(x, g[:, None])
            np.testing.assert_allclose(same, g.mean(), atol=1e-9)
    return checks


def explicit(gain, x, rho):
    """Optimize candidate masses and simultaneous gain, without whitening."""
    n = len(x)
    base = gain.mean(axis=1)
    t = np.vstack([np.ones(n), x.T])
    ans = linprog(
        np.r_[np.zeros(n), -1.0],
        A_ub=np.column_stack([-gain, np.ones(len(gain))]),
        b_ub=-base,
        A_eq=np.column_stack([t, np.zeros(len(t))]),
        b_eq=t.mean(axis=1),
        bounds=[((1 - rho) / n, (1 + rho) / n)] * n + [(None, None)],
        method="highs-ipm",
    )
    if not ans.success:
        raise AssertionError(ans.message)
    return -ans.fun


def test_bounded():
    rng = np.random.default_rng(75721)
    checked = 0
    for n in (1, 3, 7, 15):
        for t in range(6):
            x = rng.integers(2, size=(n, 2)).astype(float)
            if t == 0:
                x.fill(1.0)
            g = fb.design(x)
            for rows in (1, 2, 3):
                score = rng.normal(size=(rows, n))
                radius, b, gap = bw.radius(score, x)
                shifted, _, err = bw._direction(score, g, 1, "highs-ds")
                np.testing.assert_allclose(shifted, radius, atol=1e-8, rtol=0.0)
                assert max(gap, err) < 1e-7
                for rho in (0.0, 0.2, 0.5, 1.0):
                    q = (1 + rho * b) / n
                    assert q.min() >= 0 and abs(q.sum() - 1) < 1e-7
                    np.testing.assert_allclose(q @ x, x.mean(axis=0), atol=1e-7)
                    np.testing.assert_allclose(
                        (score @ q - score.mean(axis=1)).min(), rho * radius, atol=1e-7
                    )
                    np.testing.assert_allclose(
                        explicit(score, x, rho), rho * radius, atol=1e-7
                    )
                    checked += 1
    return checked


def test_control():
    x = np.array([[0, 0], [0, 1], [1, 0], [1, 1]])
    equal = (x[:, 0] == x[:, 1]).astype(float)
    v, _, _ = bw.radius(equal[None, :], x)
    assert abs(v - 0.5) < 1e-12
    # Opposed scores are individually nonlinear in x. An equal
    # mixture is constant. No simultaneous improvement is possible.
    for a in (x.T, np.stack([equal, 1 - equal])):
        v, _, _ = bw.radius(a, x)
        assert abs(v) < 1e-12
    joint = np.column_stack([x, x.prod(axis=1)])
    assert abs(bw.radius(equal[None, :], joint)[0]) < 1e-12


def test_vector_reports():
    import json
    from pathlib import Path

    import note_selection as ns

    root = Path(__file__).parent / "report"
    doc = json.loads((root / "vector.json").read_bytes())
    ref = json.loads((root / "reversal.json").read_bytes())
    assert set(doc) == {"731421", "4753802"}
    for seed, item in doc.items():
        audit = ref["stroke" if seed == "731421" else "stroke_secondary"]
        v = item["estimates"]
        n = item["n"]
        assert n == audit["n"] == 6051 and item["seed"] == int(seed)
        assert 0 <= item["max_residual"] < 1e-7

        def avg(k, v=v):
            return v[k]["mean"]

        for field in ns.FIELDS:
            bank = avg(field + ".bank")
            assert (
                abs(
                    avg(field + ".reduction")
                    - (
                        avg("scalar." + field + ".width")
                        - avg("vector." + field + ".width")
                    )
                )
                < 1e-9
            )
            for target in ("scalar", "vector"):
                key = target + "." + field + "."
                lo, hi = avg(key + "lower"), avg(key + "upper")
                assert -1e-8 <= lo <= bank + 1e-8 and bank - 1e-8 <= hi <= 1 + 1e-8
                assert abs(hi - lo - avg(key + "width")) < 1e-9
                counts = [item["counts"][key + str(t)] for t in (1e-9, 1e-7, 1e-5)]
                assert 0 <= counts[0] <= counts[1] <= counts[2] <= n
                assert counts[1] == round(n * avg(key + "both"))
            assert (
                avg("scalar." + field + ".lower")
                <= avg("vector." + field + ".lower") + 1e-8
            )
            assert (
                avg("scalar." + field + ".upper")
                >= avg("vector." + field + ".upper") - 1e-8
            )
            assert (
                avg("scalar." + field + ".both")
                >= avg("vector." + field + ".both") - 1e-8
            )
            if field + ".strict" in audit["counts"]:
                assert (
                    n * avg("scalar." + field + ".both")
                    >= audit["counts"][field + ".strict"] - 1e-6
                )


def test_balance_reports():
    """Bounded perturbations must use the same people, vectors and constraints."""
    import json
    from pathlib import Path

    import note_selection as ns

    root = Path(__file__).parent / "report"
    data = json.loads((root / "balance.json").read_bytes())
    full = json.loads((root / "vector.json").read_bytes())
    assert set(data) == set(full) == {"731421", "4753802"}
    for seed, item in data.items():
        assert item["seed"] == int(seed) and item["n"] == full[seed]["n"] == 6051
        assert 0 <= item["max_residual"] <= 1e-7
        assert sum(item["checked_by"].values()) == 28 * item["n"]
        v = item["estimates"]
        broad = full[seed]["estimates"]
        tol = 1e-7
        for field in ns.FIELDS:
            un, one, many, diff = (
                v[field + "." + k]["mean"]
                for k in ("none", "scalar", "vector", "difference")
            )
            assert -tol <= many <= one + tol <= un + 2 * tol <= 0.5 + 3 * tol
            assert abs(one - many - diff) < tol
            for name, width in (("scalar", one), ("vector", many)):
                key = name + "." + field + "."
                f = broad[field + ".bank"]["mean"]
                assert broad[key + "lower"]["mean"] - tol <= f - width / 2
                assert f + width / 2 <= broad[key + "upper"]["mean"] + tol
        for model in ("e5", "mini", "full"):
            ref = json.loads((root / f"wording-{model}.json").read_bytes())
            assert item["vectors"][model] == ref["vectors"]
            assert v[model + ".active"]["mean"] == 2
            un, five, first, second, drop = (
                v[model + "." + k]["mean"]
                for k in ("none", "vector", "first", "second", "drop")
            )
            assert -tol <= five <= un + tol <= 1 + 2 * tol
            assert -tol <= second <= first + tol <= un + 2 * tol
            assert abs(first - second - drop) < tol
            for check, gain in (
                ("common.mixture.cost", un),
                ("common.preserve.cost", first),
                ("extended.pairs", second),
            ):
                assert 1 - gain / 2 + tol >= ref[seed]["statistics"][check]["mean"]
