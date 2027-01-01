"""Post hoc S3 comparisons, interval mass and sensitivity to location."""

from statistics import NormalDist

import numpy as np
import pytest

from tools.evidence import cohort_korea_diagnostics as d


def test_maximum_fraction_between_two_targets_attained_at_center():
    for sd in (0.39, 0.60, 1.1):
        expected = d.ceiling(sd)
        for center in np.linspace(5, 8.5, 29):
            law = NormalDist(center, sd)
            share = 100 * (law.cdf(7) - law.cdf(6.5))
            if center == 6.75:
                assert share == pytest.approx(expected)
            else:
                assert share < expected
    for bad in (0, -1, np.inf, np.nan):
        with pytest.raises(ValueError):
            d.ceiling(bad)


def test_pooled_table_zero_arm_wrong_cut_and_nonmatching_total_fail():
    archive = d.archive()
    rows = [[""] * 5 for i in range(41)]
    rows[0] = ["", "E10 + E25", "Placebo", "E10 + E25", "Placebo"]
    for name, (i, title, left, right) in d.S3.items():
        rows[i] = [title, left, "", right, ""]
        rows[i + 1][0] = "N"
        rows[i + 3][0] = "Week 24"
        rows[i + 6][0] = "LS mean difference [95% CI]"
        for g, j in zip(archive["s3"][name], (1, 3), strict=True):
            rows[i + 1][j : j + 2] = map(str, (g["active"], g["control"]))
            rows[i + 6][j] = (
                f"{g['estimate']:.2f} [{g['ci95'][0]:.2f}, {g['ci95'][1]:.2f}]".replace(
                    "-", "–"
                )
            )
    assert d.read_s3(rows) == archive["s3"]
    for i, j, v in (
        (2, 1, "0"),
        (2, 2, "32"),
        (17, 3, ">65"),
        (1, 1, "Female"),
        (4, 0, "Week 52"),
    ):
        orig = rows[i][j]
        rows[i][j] = v
        with pytest.raises(ValueError):
            d.read_s3(rows)
        rows[i][j] = orig


def test_each_feasible_allocation_preserves_total_dose_counts():
    archive = d.archive()
    for name, pair in archive["s3"].items():
        n, m = [v["active"] for v in pair]
        mix = d.shares(pair)
        assert len(mix) == min(n, 76) - max(0, 76 - m) + 1
        assert all(
            0 <= a <= 1 and 0 <= b <= 1 and abs(n * a + m * b - 76) < 1e-9
            for a, b in mix
        )
        r = archive["subgroup_pp"][name]
        l, h = r["allocation_range"]
        assert l <= r["second_minus_first"]["predicted"] <= h
        assert sum(z["weight"] for z in r["cells"]) == pytest.approx(1)
        for dose in ("10", "25"):
            total = sum(z["weight"] * z[dose] for z in r["cells"])
            baseline = d.scores.locked()["studies"][d.src.LIM]["primary"]["active"][
                dose
            ]
            assert total == pytest.approx(baseline["delta_a1c"], abs=3e-8)


def test_actual_mean_fails_to_repair_both_thresholds_with_fixed_spread():
    a = d.archive()
    assert a["exploratory"] is True
    assert d.m.same(d.analyze(a["s3"]), a)
    bands = a["band_percent"][d.src.LIM]
    assert bands["25"]["observed"] == 41.9
    assert bands["25"]["original"] == pytest.approx(21.45833013)
    assert (
        bands["25"]["observed"]
        > bands["10"]["observed"]
        > a["max_expected_band_percent"]
    )
    high = a["lim_location_percent"]["25"]
    assert abs(high["arm_change"]["7.0"]["error"]) < 1
    assert high["arm_change"]["6.5"]["error"] > 20
    rows = a["subgroup_pp"]
    assert rows["sex"]["second_minus_first"]["error"] > 0.08
    assert rows["age"]["second_minus_first"]["observed"] == 0.16
    assert rows["bmi"]["second_minus_first"]["observed"] == -0.02
    assert a["gradient_mae_pp"]["linked"] < a["gradient_mae_pp"]["no_interaction"]
