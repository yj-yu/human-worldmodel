"""Post hoc floor for a fixed pair of pulse estimates. No new rates learned."""

import itertools
import json

import numpy as np
import pytest

from tools.evidence import optical_limits as limits
from tools.evidence import optical_model as model


def test_floor_is_the_exact_minimum_over_all_two_peak_choices():
    # Different record lengths, one person with two records, and an exact tie.
    p = model.Peaks(
        np.array([90, 80, 79, 91, 101]),
        np.array([85, 98, 120, 121, 99]),
        np.zeros((5, 7)),
    )
    s = model.Series(
        np.array([85, 90, 90, 102, 100]),
        np.array([1, 1, 1, 1, 2]),
        np.array([1, 1, 1, 2, 3]),
        np.zeros(5),
        p,
    )
    estimates = {
        "optical": p.optical,
        "discount": p.discount,
        "constant": np.full(5, 90),
        "learned": np.array([90, 98, 79, 91, 101]),
    }
    w = np.array([1 / 12, 1 / 12, 1 / 12, 1 / 4, 1 / 2])
    possible = []
    constrained = []
    for v in itertools.product([False, True], repeat=5):
        cost = w @ np.abs(np.where(v, p.discount, p.optical) - s.y)
        possible.append(cost)
        if not (v[0] or v[4]):
            constrained.append(cost)
    a = limits.bounds(s, estimates)
    assert a["minimum_mae"] == pytest.approx(min(possible))
    assert a["threshold_minimum_mae"] == pytest.approx(min(constrained))
    assert a["threshold_minimum_mae"] > a["minimum_mae"]
    assert a["both_miss"] == 2
    assert a["both_miss_rate"] == pytest.approx(1 / 12 + 1 / 4)
    assert a["both_hit_rate"] == pytest.approx(1 / 2 + 1 / 6)
    for i, invalid in [(0, 85), (3, 105)]:
        alternative = estimates["learned"].copy()
        alternative[i] = invalid
        with pytest.raises(ValueError, match="assumed class"):
            limits.bounds(s, {**estimates, "learned": alternative})


def test_floor_decomposition_matches_all_published_error_rates():
    data = json.loads(limits.OUTPUT.read_text())
    for key, report in (
        ("exercise", json.loads(limits.fit.OUTPUT.read_text())["shifts"]["0"]),
        ("daily", json.loads(limits.daily.OUTPUT.read_text())),
    ):
        group = data[key]
        assert set(report["activities"]) == set(group["activities"])
        assert group["overall"]["both_miss"] == sum(
            z["both_miss"] for z in group["activities"].values()
        )
        for part, ref in [
            (group["overall"], report),
            *((a, report["activities"][tag]) for tag, a in group["activities"].items()),
        ]:
            methods = ref["methods"]
            assert part["windows"] == ref["windows"]
            assert part["minimum_mae"] <= min(
                methods[k]["mae"] for k in ("optical", "discount")
            )
            assert (
                part["minimum_mae"]
                <= part["threshold_minimum_mae"]
                <= methods["learned"]["mae"]
            )
            assert part["threshold_minimum_mae"] + part[
                "learned_excess_mae"
            ] == pytest.approx(methods["learned"]["mae"], abs=2e-10)
            miss = part["both_miss_rate"]
            for left, right in [("optical", "discount"), ("discount", "optical")]:
                assert miss + part["only_" + left + "_hit_rate"] == pytest.approx(
                    methods[right]["above_10"], abs=2e-10
                )
            assert sum(
                n for k, n in part.items() if k.endswith("_rate")
            ) == pytest.approx(1, abs=3e-10)
    assert data["exercise"]["overall"]["people_constant_beats_minimum"] == 6
    assert data["daily"]["overall"]["both_miss"] == 19272
