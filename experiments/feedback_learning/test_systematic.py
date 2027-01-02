# SPDX-License-Identifier: MIT
"""Exact integration versus enumeration of every phase interval."""

from itertools import permutations

import numpy as np

import held_profiles as hp
import systematic as sm


def integral(codes):
    # All discontinuities are multiples of 1/(3*K). Evaluate each open cell.
    k = len(codes)
    cells = np.arange(3 * k)[:, None] + k * np.arange(3)
    ranks = (cells // 3) % k
    for col in ranks.T:
        np.testing.assert_array_equal(np.bincount(col), np.full(k, 3))
    bits = hp.PATTERNS[codes]
    freq = bits[ranks].mean(1)
    return np.mean((freq - bits.mean(0)) ** 2)


def test_systematic():
    assert sm.ORDERS.shape == (720, 64)
    assert len(np.unique(sm.ORDERS, axis=0)) == 720
    gen = np.random.default_rng(450)
    for k in (3, 4, 5, 8, 128):
        row = gen.integers(0, 64, k, dtype=np.uint8)
        one = hp.PATTERNS[row].var(0).mean()
        np.testing.assert_allclose(sm.variance3(row, one), integral(row), atol=1e-13)
        rules = sm.sorted_rules(row)
        keys = hp.PATTERNS[row]
        given = np.lexsort(keys[:, ::-1].T)
        by_count = np.lexsort(np.column_stack((keys[:, ::-1], keys.sum(1))).T)
        np.testing.assert_allclose(
            rules[1:],
            [integral(row[given]), integral(row[by_count]), integral(row), one / 8],
            atol=1e-13,
        )
    row = gen.integers(0, 64, 15, dtype=np.uint8)
    bits = hp.PATTERNS[row]
    expected = min(
        integral(row[np.lexsort(bits[:, list(order)].T)])
        for order in permutations(range(6))
    )
    np.testing.assert_allclose(sm.sorted_rules(row)[0], expected, atol=1e-13)


def test_systematic_records():
    import json

    import aggregate

    original = json.loads(aggregate.reference("budget").read_text())
    ref = json.loads(aggregate.reference("systematic").read_text())
    assert ref["baseline"] == sm.FROZEN == aggregate.digest(original)
    assert ref["orders"] == 720 and ref["bootstrap"] == original["bootstrap"]
    for source, variants in ref["cohorts"].items():
        for scheme, report in variants.items():
            initial = original["cohorts"][source][scheme]
            assert report["n"] == initial["n"]
            curves = initial["budget"]["curves"]
            assert report["coupled"] == curves["coupled"]["variance"][2]
            assert report["lower_bound"] == curves["lower_bound"]["variance"][2]
            for name, k in report["contrasts"].items():
                if name == "independent_8":
                    assert k["variance"] == curves["independent"]["variance"][7]
                assert (
                    k["tied"] + k["coupled_better"] + k["other_better"] == report["n"]
                )
                np.testing.assert_allclose(
                    k["coupled_minus_method"],
                    report["coupled"] - k["variance"],
                    atol=2e-10,
                )
                np.testing.assert_allclose(
                    np.mean(k["simultaneous"]), k["coupled_minus_method"], atol=2e-10
                )
