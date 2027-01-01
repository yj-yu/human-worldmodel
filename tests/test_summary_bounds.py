"""Test arithmetic constraints without treating a pass as data verification."""

import json
import math
import random

import pytest

from tools.evidence import summary_bounds as s


def test_range_survives_rounding_and_denominator():
    source = json.loads(s.OUT.read_text())
    result = s.assess(source)
    assert result == source and len(result["checks"]) == 20
    failed = {name for name, z in result["checks"].items() if z["hold_variance"]}
    assert failed == {
        "urine_glucose_followup",
        "urine_glucose_baseline",
        "acr_baseline",
    }
    for name in failed:
        value = source["values"][name]
        with pytest.raises(ValueError):
            s.variance(17, *value)
        assert bool(s.bounds(17, *value, ddof=0)["flags"]) == (
            name == "urine_glucose_followup"
        )
    row = source["values"]["urine_glucose_followup"]
    assert row == ["155", "7", "41", "269"]
    for n in (17, 20):
        for ddof in (0, 1):
            x = s.bounds(n, *row, ddof=ddof)
            assert x["min_sd"] == pytest.approx(227 / math.sqrt(2 * (n - ddof)))
            assert x["flags"] == ["sd_too_small"]
    assert s.variance(17, *source["values"]["blood_glucose_baseline"]) == pytest.approx(
        1.8**2
    )


def test_consistent_observations_are_never_rejected():
    rng = random.Random(341)
    for n in [2, 3, 9, 17, 65]:
        for i in range(43):
            xs = [rng.uniform(-10, 21) for _ in range(n)]
            if i % 3 == 0:
                xs[1:] = [2.75] * (n - 1)
            if i % 7 == 0:
                xs = [3.37] * n
            m = sum(xs) / n
            for ddof in (0, 1):
                sd = (sum((v - m) ** 2 for v in xs) / (n - ddof)) ** 0.5
                fields = [
                    format(v, "." + str(rng.randint(0, 3)) + "f")
                    for v in [m, sd, min(xs), max(xs)]
                ]
                x = s.bounds(n, *fields, ddof=ddof)
                assert x["flags"] == []
                assert x["min_sd"] - 1e-10 <= sd <= x["max_sd"] + 1e-10


def test_invalid_moments_are_distinct_from_missing_precision():
    assert s.interval("1.00") == (0.995, 1.005)
    assert "sd_too_large" in s.bounds(8, "5", "30", "0", "10")["flags"]
    assert (
        "mean_outside_possible_range" in s.bounds(10, "0.0", "1.0", "0", "100")["flags"]
    )
    for a in (
        (1, "1", "1", "0", "10"),
        (2, "1", "-5", "0", "2"),
        (9, "2", "1", "9", "3"),
    ):
        with pytest.raises(ValueError):
            s.bounds(*a)
    for s0 in ["nan", "inf", "", 3.42]:
        with pytest.raises(ValueError):
            s.interval(s0)
