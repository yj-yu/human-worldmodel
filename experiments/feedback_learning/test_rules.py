# SPDX-License-Identifier: MIT
"""Elementary checks for rule proposals."""

import numpy as np

import records
import rules
from features import DESCRIPTORS, History


def dummy(n=100):
    return History(
        np.ones((n, len(records.STATIC))),
        np.ones((n, len(records.SERIES), len(DESCRIPTORS))),
    )


def test_levels():
    x = np.repeat(np.arange(5.0), 40)
    y = x * 2
    y[-1] = np.nan
    np.testing.assert_allclose(
        rules.level_map(x, y, np.array([0.0, 1.5, 3.0, 90.0, np.nan])),
        [0.0, 3.0, 6.0, 8.0, np.nan],
    )
    a = dummy()
    b = dummy(2)
    b.get("Creatinine")[:] = 0.75
    b.get("K")[0] = np.nan
    p = rules.levels(a, a.labs() * 2, a.labs(), b, b.labs())
    np.testing.assert_allclose(p[:, 0], 0.75)
    np.testing.assert_allclose(p[:, 4], [np.nan, 2.0])
    np.testing.assert_allclose(b.get("Glucose"), 1.0)


def test_decision():
    def mock(gain, worst):
        return {
            "loss": 1.0 - gain,
            "scaled": np.array([1.0 + worst, 1.0 - worst - 2 * gain]),
        }

    assert rules.decide(mock(0, 0), mock(0.0025, 0.02))
    assert not rules.decide(mock(0, 0), mock(0.00249, 0))
    assert not rules.decide(mock(0, 0), mock(0.03, 0.0201))


def test_renal():
    a = dummy(8)
    a.get("Weight")[:] = 70
    a.get("Urine", "count")[:] = 24
    a.get("Urine", "span")[:] = 23
    a.get("Urine", "sum")[:] = (
        24 * 70 * np.array([0.4, 0.5, 1.0, 2.0, 0.0, 0.0, 0.0, 0.0])
    )
    a.get("Weight")[4] = 0
    a.get("Weight")[5] = np.nan
    a.get("Urine", "count")[6] = 4
    a.get("Urine", "span")[7] = 11
    np.testing.assert_allclose(
        rules.output(a), [0, 1, 2, 2, np.nan, np.nan, np.nan, np.nan]
    )
    a.get("BUN", "count")[:] = [2, 2, 2, 2, 2, 1, 0, 3]
    a.get("BUN", "change")[:] = [-8, -4, 0, 4, 7, 0, np.nan, 0]
    np.testing.assert_array_equal(rules.drift(a, "BUN"), [0, 1, 2, 3, 4, -1, -1, 2])
    g = np.repeat([0.0, 1.0], [50, 49])
    np.testing.assert_allclose(
        rules.correction(np.ones(99), g, np.array([0.0, 1.0, np.nan])), [0.5, 0.0, 0.0]
    )


def test_unit():
    a, b = dummy(200), dummy(3)
    a.get("ICUType")[:100] = 2
    b.get("ICUType")[:] = [1, 2, np.nan]
    y = np.full_like(a.labs(), 4.0)
    y[:100] = 7
    result = rules.ward(a, y, a.labs(), b, b.labs())
    np.testing.assert_allclose(result[:, rules.lab("Platelets")], [3.0, 5.0, 1.0])
    np.testing.assert_allclose(result[:, rules.lab("K")], 1.0)


def test_movement():
    a = dummy(6)
    a.get("Glucose", "delta")[:] = [-60.0, -25.0, 0.0, 25.0, 60.0, np.nan]
    np.testing.assert_allclose(
        rules.movement(a, "Glucose", 30.0), [0, 1, 2, 3, 4, np.nan]
    )


def test_lag():
    a = dummy(6)
    a.get("BUN", "lag")[:] = [1 / 60, 3.0, 9.0, 16.0, 22.0, 24.0]
    np.testing.assert_array_equal(rules.timing(a, "BUN"), [0, 0, 1, 2, 3, 3])
