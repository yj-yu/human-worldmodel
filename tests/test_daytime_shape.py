"""Verify the published sensitivity analysis, area filter and finite-step bound."""

import itertools
import json
import math
import shutil

import pytest

from tools.evidence import daytime_shape as shape

data = json.loads(shape.OUT.read_text())
q = data["shape"]


def test_one_family_uses_its_unseen_coefficients_in_all_replays():
    primary = json.loads(shape.ds.OUTPUT.read_text())
    cases = data["replays"]
    for method in ["shipped", "both"]:
        for signal in shape.ds.GROUPS:
            assert (
                cases["plan"][method]["all"][signal]
                == primary["scores"][method][signal]["mae"]
            )
    for case in cases.values():
        assert case["folds"]["Gibbs 2015"] == primary["fits"]["Gibbs 2015"]["both"]
        assert case["both"]["all"]["insulin"] > case["shipped"]["all"]["insulin"]
        assert case["both"]["all"]["glucose"] < case["shipped"]["all"]["glucose"]
    assert cases["both"]["both"]["held_out_pair"]["gibbs_lo"]["insulin"] > 0


def test_contraction_filter_for_early_late_and_distributed_release():
    r = sum((-0.12) ** j / math.factorial(j) for j in range(5))
    assert r == pytest.approx(q["retention"])
    assert shape.weight(0, r) == 0.5
    for n in (3, 31, 120):
        for signal in (
            [0] * (n - 1) + [1],
            [1] + [0] * (n - 1),
            [i % 5 for i in range(n)],
        ):
            states = [0.0]
            for u in signal:
                states.append(states[-1] * r + u)
            area = sum(states) - 0.5 * states[-1]
            assert sum(
                u * shape.weight(n - m - 1, r) for m, u in enumerate(signal)
            ) == pytest.approx(area)
            late = sum(signal[-2:]) / sum(signal)
            assert (
                shape.envelope(2, n, r, late, 1)
                <= area / sum(signal) / shape.weight(n - 1, r) + 1.0e-10
            )


def test_grid_bound_and_flat_insulin_are_distinct_from_uncertainty():
    assert q["target"] == pytest.approx((1077 / 1356) / (309 / 142))
    assert q["equal_insulin_target"] == pytest.approx(142 / 309)
    assert q["n"] == len(q["grid"]) == 63
    assert {(r["a"], r["b"]) for r in q["grid"]} == set(
        itertools.product(
            [round(0.055 * i, 3) for i in range(7)],
            [round(0.055 * i, 3) for i in range(-4, 5)],
        )
    )
    assert q["max_kernel_relative"] < 0.00007
    assert q["minimum_gain"] == min(r["gain"] for r in q["grid"])
    for j, bound in enumerate(q["late"]):
        for r in q["grid"]:
            assert bound["max_input_tail"] >= r["night_input_tail"][j]
            assert bound["max_glucose_tail"] >= r["night_glucose_tail"][j]
            lower = shape.envelope(
                bound["minutes"],
                120,
                q["retention"],
                r["night_input_tail"][j],
                r["gain"],
            )
            assert bound["grid_lower_bound"] <= lower + 2e-6
            assert lower <= r["q"] + 2e-6
            assert bound["min_continuous_tail"][-1] == pytest.approx(
                shape.continuous(q["target"], 0.22, bound["minutes"]), abs=2e-6
            )
    half_hour = q["late"][1]
    assert half_hour["minutes"] == 30
    assert half_hour["min_continuous_tail_flat_insulin"] > half_hour["max_glucose_tail"]
    assert (
        q["target"]
        < q["equal_insulin_target"]
        < half_hour["grid_lower_bound"]
        < q["simulation_range"][0]
    )


def test_shipped_area_and_terminal_fraction_recomputed_from_minute_traces():
    for x in q["shipped"]:

        def area(key, tail=120, run=x):
            y = run[key]
            assert len(y) == 121
            return sum(
                (a + b) / 2 - y[0]
                for a, b in zip(y[-tail - 1 : -1], y[-tail:], strict=True)
            )

        assert area("hormone") == pytest.approx(x["insulin"])
        assert area("glucose") == pytest.approx(x["total"])
        assert area("glucose", 30) / x["total"] == pytest.approx(x["tail"][1], abs=2e-7)


@pytest.mark.skipif(
    not shutil.which("node"), reason="Run the archived studio solver with Node"
)
def test_alternative_windows_and_grid_replay():
    actual = shape.run()
    assert actual["shape"]["max_abs_grid_identity"] < 1e-8
    assert actual["shape"]["max_abs_insulin_balance"] < 1e-8
    replay = shape.ds.clean(actual)
    for trial, stored in zip(replay["shape"]["grid"], q["grid"], strict=True):
        assert trial["q"] == pytest.approx(stored["q"], abs=2e-7)
        assert trial["night_glucose_tail"] == pytest.approx(
            stored["night_glucose_tail"], abs=2e-7
        )
    assert replay["replays"] == data["replays"]
