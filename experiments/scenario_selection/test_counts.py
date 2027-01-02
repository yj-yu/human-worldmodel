# SPDX-License-Identifier: MIT
"""Independent checks of conditioning on the exact number of draws."""

from itertools import product

import numpy as np

import count_pairs as cp


def test_enumeration():
    # Exactly four atoms and one unused category, with repetition.
    p = np.array([0.04, 0.22, 0.17, 0.31, 0.26])
    d = np.array([[[[-1.0, 1.0], [-0.5, 1.0]]]])
    count = 0
    for k in range(1, 8):
        exact = sum(
            p[list(q)].prod()
            for q in product(range(5), repeat=k)
            if {0, 1, 2, 3} <= set(q)
        )
        for floor in (0.0, 0.25, 0.45):
            x, _, b = cp.probability(d, p[:4].reshape(d.shape), k, floor)
            np.testing.assert_allclose(
                x[0], exact if floor < 0.4 else 0.0, rtol=0, atol=1e-12
            )
            assert b < 1e-13
            count += 1
    return count


def test_occupied_subsets():
    # Direct recursion on the entire occupied subset of a small alphabet.
    rng = np.random.default_rng(453991)
    n = 12
    count = 0
    for i in range(5):
        p = rng.dirichlet(np.full(n + 1, 0.7))
        d = rng.integers(-5, 6, size=n)
        if i == 0:
            d = np.array([-1, 1, 2] * 4)
        dist = np.zeros(2**n)
        dist[0] = 1
        states = np.arange(len(dist))
        occupied = ((states[:, None] >> np.arange(n)) & 1).reshape(-1, 2, 2, 3)
        x = d.reshape(1, 2, 2, 3)
        mass = p[:-1].reshape(x.shape)
        floors = (0.0, 0.25, 0.45, 0.5)
        ok = []
        for floor in floors:
            allowed = np.where(occupied, x, 0)
            lo = np.where(allowed < 0, -allowed, 0)[..., None]
            hi = np.where(allowed > 0, allowed, 0)[..., None, :]
            links = (lo > 0) & (hi > 0) & (np.minimum(lo, hi) >= floor * (lo + hi))
            ok.append(links.any(axis=(-1, -2)).all(axis=2).any(axis=1))
        for k in range(1, 65):
            new = dist * p[-1]
            for j, v in enumerate(p[:-1]):
                new += v * np.bincount(
                    states | (1 << j), weights=dist, minlength=len(dist)
                )
            dist = new
            if k not in (4, 5, 8, 16, 64):
                continue
            for floor, valid in zip(floors, ok, strict=True):
                value, _, b = cp.probability(x, mass, k, floor)
                assert b < 1e-13
                np.testing.assert_allclose(
                    value[0], dist[valid].sum(), rtol=0, atol=2e-12
                )
                count += 1
    return count


def test_filters():
    # A single qualifying four-atom set. Inclusion-exclusion with
    # repeated categories is independent of the complex recursion.
    p = np.array([0.01, 0.04, 0.02, 0.03])
    x = np.array([[[[-2.0, 2.0], [-3.0, 3.0]]]])
    for k in (64, 256, 1024, 4096):
        answer = sum(
            (-1) ** sum(q) * (1 - p @ q) ** k for q in product(range(2), repeat=4)
        )
        for spacing in (16.0, 21.0):
            got, other, bound = cp.probability(
                x, p.reshape(x.shape), k, 0.45, spacing=spacing
            )
            assert bound < 1e-13
            assert abs(got[0] - answer) < 5e-11
            assert abs(other[0] - np.prod(-np.expm1(-p * k))) < 1e-13
    for k in (-1.0, 0, 1.2):
        with np.testing.assert_raises(ValueError):
            cp.nodes(k, 0.5)


def test_count_report():
    import json
    from pathlib import Path

    folder = Path(__file__).parent / "report"
    data = json.loads((folder / "counts.json").read_bytes())
    ref = json.loads((folder / "integrated.json").read_bytes())
    r = ref["integrated"]["estimates"]
    n = data["n"]
    assert ref["n"] == n == 6051
    assert 0 < data["rechecked"] < n
    assert 0 <= data["max_filter_bound"] < 1e-11
    assert 0 <= data["max_recheck_error"] < 1e-9
    assert 0 <= data["max_poisson_error"] < 1e-9
    base = data["estimates"]
    grid = []
    for label in ("strict", "quarter", "close"):
        row = []
        for size in (64, 256, 1024, 4096):
            name = label + "." + str(size)
            assert all(
                abs(base[name + ".poisson"][t] - r[name][t]) < 1e-10
                for t in ("mean", "low", "high")
            )
            value = base[name]["mean"]
            assert (
                abs(
                    value
                    - base[name + ".poisson"]["mean"]
                    - base[name + ".change"]["mean"]
                )
                < 1e-11
            )
            assert 0 <= value <= r[label + ".possible"]["mean"] + 1e-10
            s = data["distribution"][name]
            assert abs(s["expected"] - value * n) < 1e-9
            assert 0 <= s["variance"] <= s["expected"] + 1e-10
            assert (
                max(0, 1 - s["expected"]) - 1e-9 <= s["none"] <= (1 - value) ** n + 1e-9
            )
            assert sorted(s["quantiles"]) == s["quantiles"]
            row.append(value)
        grid.append(row)
    assert (np.diff(grid, axis=1) >= -1e-10).all()
    assert (np.diff(grid, axis=0) <= 1e-10).all()
