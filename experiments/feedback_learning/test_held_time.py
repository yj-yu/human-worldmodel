# SPDX-License-Identifier: MIT
"""Synthetic bedside clocks and a guard against use of the second period."""

import io
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import numpy as np

import aggregate
import held
import held_time as ht


def simulated(hours=48, wrong=None):
    lines = ["|".join((*ht.COLUMNS, "Age", "Gender", "ICULOS", "SepsisLabel"))]
    for i in range(1, hours + 1):
        line = [str(i), "nan", "-0.2", "Inf", str(150 - i), "NaN"]
        # Deliberately nonnumeric values in unused fields and times.
        line += [
            "19" if i == 1 else "ignored",
            "3" if i == 1 else "ignored",
            str(i if wrong != i else i + 1),
            "never_decoded",
        ]
        lines.append("|".join(line))
    return ("\n".join(lines) + "\n").encode()


def test_prefix_limit():
    a = simulated(24) + b"bad_input\n"
    ok, values = ht.read_period(io.BytesIO(a), 0)
    assert ok == "ok" and values.shape == (62,)
    np.testing.assert_equal(values[:2], [19, np.nan])
    np.testing.assert_equal(values[2:12], [1, 24, 12.5, 1, 24, 24, 23, 23, 0, 1])
    np.testing.assert_equal(
        ht.last(values[None, :])[0], [24, np.nan, np.nan, np.nan, 126, np.nan]
    )
    assert values[17] == 0 and values[27] == 0 and values[37] == 0
    ok, truth = ht.read_period(io.BytesIO(simulated() + b"bad_input\n"), 1)
    assert ok == "ok"
    np.testing.assert_equal(truth, [36.5, np.nan, np.nan, np.nan, 113.5, np.nan])
    for day, offset in enumerate([0, 24]):
        status, _ = ht.read_period(io.BytesIO(simulated(offset + 23)), day)
        assert status == "short"
        status, _ = ht.read_period(io.BytesIO(simulated(wrong=offset + 1)), day)
        assert status == "clock"
        status, _ = ht.read_period(io.BytesIO(simulated(wrong=offset + 24)), day)
        assert status == "clock"
    assert ht.read_period(io.BytesIO(simulated(wrong=25)), 0)[0] == "ok"


def test_two_day_edges():
    events = {
        "Creatinine": [
            (0, 1),
            (27, 3),
            (59, 2),
            (60, 9),
            (1439, 1),
            (1440, 4),
            (2879, 2),
            (2880, 35),
        ],
        "Glucose": [(379, 45)],
    }
    a, b = ht.hourly(events, 0), ht.hourly(events, 1)
    np.testing.assert_equal(a[[0, 1, 23], 0], [2, 9, 1])
    assert ht.targets(b)[0] == 3
    f = ht.features(82, 1, a)
    np.testing.assert_equal(f[2:12], [2, 1, 2, 1, 9, 3, -1, 23, 0, -8])
    np.testing.assert_equal(f[22:32], [45, 45, 45, 45, 45, 1, 0, 0, 17, np.nan])
    assert ht.last(f[None, :])[0, ht.GLUCOSE] == 45


def test_no_day_two_without_verified_lock():
    with TemporaryDirectory() as folder:
        root = Path(folder)
        lock = root / "held_forecast.json"
        with (
            patch.object(aggregate, "reference", return_value=lock),
            patch.object(ht, "outcomes") as later,
            patch.object(
                held, "frozen", side_effect=ValueError("Different forecast")
            ) as frozen,
        ):
            with np.testing.assert_raises_regex(ValueError, "Prediction lock missing"):
                held.score(root, root, root, root)
            frozen.assert_not_called()
            lock.write_text("different")
            with np.testing.assert_raises_regex(ValueError, "Different forecast"):
                held.score(root, root, root, root)
            frozen.assert_called_once_with(root, root, root, None)
            later.assert_not_called()
            assert lock.read_text() == "different"
