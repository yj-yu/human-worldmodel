# SPDX-License-Identifier: MIT
"""Test exact three-position certificates by a second route."""

import json
import random
from fractions import Fraction
from itertools import permutations, product

import numpy as np

import aggregate
import screen_exact as se


def test_all_equal_or_rare():
    a = np.ones((128, 6), dtype=int)
    assert se.adjudicate(a) == "attained"
    a[0] = 0
    assert se.adjudicate(a) == "impossible"
    a[:64] = 0
    assert se.adjudicate(a) == "attained"
    # Reducing the number of agreeing signs per pair makes triples useful.
    x = np.repeat([[0, 0, 0], [0, 1, 1], [1, 0, 1], [1, 1, 0]], 32, axis=0)
    assert se.adjudicate(x) == "attained"
    _, counts = np.unique(x, axis=0, return_counts=True)
    law, lower = se.solve(x)
    law.verify(counts)
    assert law.cost() == Fraction(15, 2) and lower > 7


def test_exhaustive_three():
    # For a bank of three, always show all three. This gives an exact
    # empirical mean. Enumerate all competing permutation tables too.
    for pool in product(range(4), repeat=3):
        bits = np.column_stack((np.array(pool) % 2, np.array(pool) // 2))
        best = min(
            np.square(bits + bits[list(a)] + bits[list(b)]).sum()
            for a in permutations(range(3))
            for b in permutations(range(3))
        )
        law, dual = se.solve(bits)
        assert law.cost() == Fraction(int(best), 3)
        assert dual <= law.cost() <= se.reference(bits)


def test_lift_from_orbits():
    rng = np.random.default_rng(199)
    for _ in range(10):
        bits = rng.integers(2, size=(14, 5))
        profiles, counts = np.unique(bits, axis=0, return_counts=True)
        law, _ = se.solve(bits)
        assert np.array_equal(law.profiles, profiles)
        for j in range(3):
            probability = [Fraction(0)] * len(profiles)
            for row, q in zip(law.indices, law.probabilities, strict=True):
                for order in permutations(row):
                    probability[order[j]] += q / 6
            for q, a in zip(probability, counts, strict=True):
                assert q / int(a) == Fraction(1, len(bits))


def test_example_draw():
    x = np.repeat([[0, 0], [0, 1], [1, 0]], 8, axis=0)
    solution, _ = se.solve(x)
    rng = random.Random(431)
    for _ in range(256):
        selected = solution.draw(x, rng)
        assert len(selected) == 3
        assert np.array_equal(x[selected].sum(0), [1, 1])


def test_triples_aggregate():
    previous = json.loads(aggregate.reference("screen_size").read_text())
    check = json.loads(aggregate.reference("screen_triples").read_text())
    assert check["baseline"] == aggregate.digest(previous)
    for site, schemes in check["cohorts"].items():
        for scheme, row in schemes.items():
            before = previous["cohorts"][site][scheme]["mean"]
            assert row["certified"] == row["n"]
            assert row["examined"] == row["n"] - before["certified"]
            assert row["achieved_histogram"] == before["lower_bound_histogram"]
            assert row["mean_size"] == before["mean_lower"]
            assert row["examined"] == row["status"].get("attained", 0)
