"""Analytic first moment, subset bounds and locked aggregation results."""

from itertools import product
import json
from math import exp, fsum

import pytest

from tools.evidence import meal_resolution as m


def test_constant_pool_has_a_closed_form_first_moment():
    # A unit enters continuously. Half of what leaves is credited to the cup.
    # The probability of recovery at t is (1 - exp(t - end)) / 2.
    for n in (1, 3, 7):
        steps = [(1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 0.5)] * n
        mass = (n - 1 + exp(-n)) / 2
        moment = (n * n / 2 - n + 1 - exp(-n)) / 2
        assert m.reverse(n, steps, 64) == pytest.approx((mass, moment), abs=3e-9)
        assert m.forward(1.0, steps, 64) == pytest.approx(moment, abs=3e-9)
        assert m.reverse(n, steps, 64)[1] == pytest.approx(m.forward(1.0, steps, 64), abs=3e-9)
    with pytest.raises(ValueError, match="Discontinuous"):
        m.forward(0.96, steps)
    with pytest.raises(ValueError, match="Incomplete"):
        m.reverse(n + 1, steps)


def test_time_bounds_move_each_retained_unit_in_both_means():
    inputs = [1, 2, 0, 0, 1, 3, 2]
    kept = [0, 1, 0, 0, 0, 2, 1]
    # Sufficiently small to enumerate all possible extreme time assignments.
    points = [(0, 5, True)] + [(0, 5, False)] * 3 + [(5, 7, True)] * 3 + [(5, 7, False)] * 2
    values = []
    for sides in product([0, 1], repeat=len(points)):
        all_times = [p[k] for p, k in zip(points, sides)]
        retained = [t for p, t in zip(points, all_times) if p[2]]
        values.append(fsum(retained) / 4 - fsum(all_times) / 9)
    assert m.limits(inputs, kept, 5) == pytest.approx([min(values), max(values)], abs=1e-12)
    assert m.limits(inputs, inputs, 5) == pytest.approx([0, 0])
    assert m.limits(inputs, [0] * len(inputs), 1) is None
    with pytest.raises(ValueError, match="subset"):
        m.limits(kept, inputs, 5)
    with pytest.raises(ValueError, match="Inconsistent"):
        m.limits(inputs, kept[:-1], 5)
    lo, hi = m.limits(inputs, kept, 1)
    assert hi - lo == pytest.approx(2 * (1 - 4 / 9))
    a, b = m.limits(inputs, kept, 60)
    assert (a, b) == pytest.approx((-7 * 5 / 9, 7 * 5 / 9))


def test_original_pairs_and_clock_checks_remain_reproducible():
    d = json.loads(m.REPORT.read_text())
    assert d["minute_audit"]["primary"]["earlier"] == d["design"]["negative"] == 96
    r = d["comparison"]
    assert r["n"] == 256 and r["undefined"] == r["different_strict"] == 0
    assert r["minute_zero"] == r["continuous_zero"] == 168
    assert r["minute_strict"] == r["continuous_strict"] == 149
    assert [(x["width"], x["negative"], x["reversals"]) for x in d["grouped"]] == [
        (1, 96, 149),
        (5, 92, 106),
        (15, 6, 11),
        (30, 0, 0),
        (60, 0, 0),
    ]
    assert all(x["reversals"] == x["strict_subset"] for x in d["grouped"])
    assert max(d["checks"].values()) < 1e-8
    assert d["design"]["max_abs_min"] * 60 < 0.34
    a, b = d["before"], d["after"]
    assert a["input_mg"] == b["input_mg"]
    for v in (a, b):
        grid = v["grid"]
        assert grid["step"] == 5 and len(grid["w"]) == grid["count"] ** 2
        assert all(w >= 0 for w in grid["w"])
        assert fsum(grid["w"]) == pytest.approx(v["marked"], abs=1e-12)
        lo, hi = v["bounds"]
        assert lo <= v["continuous"] <= hi
    for k in ["discrete", "continuous"]:
        x, y = a["marked"] * a[k], b["marked"] * b[k]
        assert d["crossing"][k] == pytest.approx(x / (x - y), abs=1e-12)
    for side, f in zip([1, -1], d["crossing"]["limits"]):
        mass = (1 - f) * a["marked"] + f * b["marked"]
        delta = ((1 - f) * a["marked"] * a["discrete"] + f * b["marked"] * b["discrete"]) / mass
        assert delta + side * (1 - mass / a["input_mg"]) == pytest.approx(0, abs=1e-10)
