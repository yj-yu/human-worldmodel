# SPDX-License-Identifier: MIT
"""Exhaustive small tests independent of any clinical outcomes."""

import json
from itertools import permutations, product

import numpy as np

import aggregate
import screen_report as sr
import screen_size as size
import small_display as sd


def test_integer_equivalence():
    rng = np.random.default_rng(81917)
    for n in (8, 19, 128):
        for _ in range(4):
            x = (rng.random((n, 6)) < rng.random(6)).astype(int)
            c = x.sum(0)
            p = c / n
            bank = sd.screens(x)
            for m, row in bank.items():
                residual = size.slack(row.counts, c, n, m)
                observed = np.var(row.counts / m, axis=0)
                truth = p * (1 - p) / 8 - observed
                np.testing.assert_allclose(
                    residual / (8 * m * m * n * n), truth, rtol=0, atol=1e-14
                )
                r = (m * p) % 1
                limit = p * (1 - p) / 8 - r * (1 - r) / (m * m)
                np.testing.assert_allclose(
                    size.integer_slack(c, n, m) / (8 * m * m * n * n),
                    limit,
                    rtol=0,
                    atol=1e-14,
                )
            options = size.choose(x, bank)
            for key, choice in options.items():
                assert 1 <= choice.lower <= choice.size <= 8
                assert size.draw(choice, n, rng).shape == (choice.size,)
                if choice.design is None:
                    assert choice.method == "independent" and choice.size == 8
                    continue
                visible = x[choice.design.indices].mean(1)
                for bits in product((0.0, 1.0), repeat=6):
                    y = np.array(bits)
                    e = ((visible - y) ** 2).mean(0)
                    reference = (p - y) ** 2 + p * (1 - p) / 8
                    if key == "each":
                        assert np.all(e <= reference + 1e-12)
                    else:
                        assert e.mean() <= reference.mean() + 1e-12


def test_terminal_assignment():
    # All 40320 permutations are small enough to check the exact objective.
    orders = np.array(list(permutations(range(8))))
    rng = np.random.default_rng(7193)
    success = 0
    failure = 0
    for _ in range(9):
        a = rng.integers(0, 3, size=(8, 3))
        b = rng.integers(0, 4, size=(8, 3))
        terms = (a[None] * b[orders]).sum(axis=1)
        budget = terms[rng.integers(len(orders))]
        for cap in (budget, np.zeros_like(budget)):
            feasible = (terms <= cap).all(axis=1)
            order = size.match_types(a, b, cap)
            if order is None:
                failure += 1
                assert not feasible.any()
            else:
                success += 1
                assert np.array_equal(np.sort(order), np.arange(8))
                cost = (a * b[order]).sum(axis=0)
                assert np.all(cost <= cap)
                assert cost.sum() == terms[feasible].sum(axis=1).min()
    assert success >= 9 and failure >= 1


def test_rarity_and_fixed_points():
    x = np.zeros((128, 6))
    for value in (0.0, 1.0):
        x.fill(value)
        for c in size.choose(x).values():
            assert c.certified and c.size == 1
    x[:64] = 0
    for c in size.choose(x).values():
        assert c.certified and c.size == 2
    x[:, 0] = 0
    x[0, 0] = 1
    choices = size.choose(x)
    assert choices["each"].size == 8 and choices["each"].certified
    assert choices["mean"].size == 2 and choices["mean"].certified


def test_repeatable_aggregate():
    rng = np.random.default_rng(418)
    rows = []
    for _ in range(16):
        x = rng.integers(2, size=(12, 6))
        rows.append(sr.assess(x, sd.variances(x)))
    values = sr.summarize(rows, repeats=250)
    for name, summary in values.items():
        assert sum(summary["achieved_histogram"]) == len(rows)
        assert sum(summary["lower_bound_histogram"]) == len(rows)
        assert sum(summary["method_counts"].values()) == len(rows)
        assert summary["three_failed"] >= summary["three_impossible"]
        assert np.isclose(
            summary["mean_gap"],
            np.mean([row[0][name].size - row[0][name].lower for row in rows]),
        )
        assert 0 <= summary["fraction_certified"] <= 1


def test_closed_size_formula():
    for n in range(1, 257):
        c = np.arange(n + 1)
        qualifies = np.stack([size.integer_slack(c, n, m) >= 0 for m in range(1, 9)])
        for count, threshold in enumerate(np.argmax(qualifies, axis=0) + 1):
            assert threshold == size.rare_bound(c[count : count + 1], n)
            assert np.array_equal(qualifies[:, count], np.arange(1, 9) >= threshold)
    assert size.rare_bound([0, 128, 0, 128], 128) == 1
    assert size.rare_bound([0, 1, 64, 128], 128) == 8
    assert size.rare_bound([0, 126, 64, 128], 128) == 8
    assert size.rare_bound([0, 125, 64, 128], 128) == 7
    assert size.rare_bound([0, 30, 64, 128], 128) == 4
    assert size.rare_bound([0, 31, 64, 128], 128) == 3


def test_marginal_floor_is_not_a_theorem_of_attainment():
    # Equal marginals, but a triple is needed for a uniform even parity law.
    x = np.repeat([[0, 0, 0], [0, 1, 1], [1, 0, 1], [1, 1, 0]], 32, axis=0)
    out = size.choose(x)
    assert out["each"].lower == 2 and out["each"].size == 3
    assert out["mean"].lower == 2 and out["mean"].size == 3
    assert np.min((x[:, None, :] == x[None, :, :]).sum(2)) == 1


def test_report_sizes():
    baseline = json.loads(aggregate.reference("budget").read_text())
    sizes = json.loads(aggregate.reference("screen_size").read_text())
    assert sizes["baseline"] == aggregate.digest(baseline)
    for cohort, variants in sizes["cohorts"].items():
        for scheme, record in variants.items():
            n = record["n"]
            assert n == baseline["cohorts"][cohort][scheme]["n"]
            for mode in ("each", "mean"):
                row = record[mode]
                a = np.array(row["achieved_histogram"])
                b = np.array(row["lower_bound_histogram"])
                assert a.sum() == b.sum() == n
                assert np.all(np.cumsum(a) <= np.cumsum(b))
                assert sum(row["method_counts"].values()) == n
                assert row["three_impossible"] <= row["three_failed"]
                np.testing.assert_allclose(
                    a @ np.arange(1, 9) / n, row["mean_size"], atol=1e-9, rtol=0
                )
                np.testing.assert_allclose(
                    b @ np.arange(1, 9) / n, row["mean_lower"], atol=1e-9, rtol=0
                )
                assert 0 <= row["certified"] <= n
            assert record["each"]["certified"] == n
            assert record["each"]["three_impossible"] == n - sum(
                record["each"]["achieved_histogram"][:3]
            )
