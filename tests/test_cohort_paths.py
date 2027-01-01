"""Analytical checks with artificial trajectories and no source workbook."""

import itertools

import numpy as np
import pytest

from tools.evidence import cohort_paths as path


def test_unordered_area_support_and_negative_excursions():
    # Ramp from 100 to 140 over four hours. Last block ends at 60 instead.
    grid = np.tile(100 + np.array(path.TIMES) / 6, (15, 1))
    grid[-1] = 200 - grid[-1]
    y = np.array([-80] + [80] * 14)
    check = path.compare_areas(grid, y)
    assert check["net"]["within"] == 15
    assert check["positive_at_knots"]["within"] == 14
    assert check["positive_at_knots"]["worst"] == pytest.approx(80)
    assert path.compare_areas(grid, y[1:])["net"]["worst"] == pytest.approx(0)
    with pytest.raises(ValueError):
        path.compare_areas(grid, y[:13])


def test_pairing_extrema_are_attained():
    x = np.array([[7, 4, 1, 9, 15.0]]).T
    y = np.array([[5, 10, 12, 12, 8.0]]).T
    errors = [np.mean(np.abs(x[:, 0] - v)) for v in itertools.permutations(y[:, 0])]
    r = path.rearrange(x, y)
    assert r["minimum"] == pytest.approx(min(errors))
    assert r["maximum"] == pytest.approx(max(errors))
    assert r["random"] == pytest.approx(np.mean(errors))


def test_valueless_group_order_and_early_input_only():
    gains = path.frozen()
    q = np.random.default_rng(41).uniform(100, 210, size=(15, 8))
    forecast = path.predict(q[:, [0, 4, 5]], gains)
    with pytest.raises(ValueError):
        path.predict(q, gains)
    expected = q[:, [5]] + (q[:, [0]] - q[:, [4]]) * np.array([[0.25, 0.75]])
    np.testing.assert_allclose(forecast["offset"], expected)
    chk = path.score(q, gains)
    flip = q.copy()
    flip[:, 6:] = q[::-1, 6:]
    other = path.score(flip, gains)
    for k in forecast:
        a, b = chk["methods"][k]["both"], other["methods"][k]["both"]
        assert a["minimum"] <= a["mae"] + 1e-10 and a["mae"] <= a["maximum"] + 1e-10
        for name in ("minimum", "maximum", "random", "median_curve_mae"):
            assert a[name] == pytest.approx(b[name])
    assert chk["methods"]["offset"]["both"]["mae"] != pytest.approx(
        other["methods"]["offset"]["both"]["mae"]
    )
    g = chk["methods"]["group"]["both"]
    assert g["minimum"] == pytest.approx(g["maximum"]) and g["mae"] == pytest.approx(
        g["maximum"]
    )


def test_failure_of_order_check_cannot_be_overruled_by_mae():
    q = np.random.default_rng(7).uniform(140, 180, size=(15, 8))
    q[:, 6:] = path.predict(q[:, [0, 4, 5]], path.frozen())["offset"]

    def check(v):
        return path.evaluate(
            {lab: (q, {"net": {"worst": v}}) for lab in path.PERIODS}, path.frozen()
        )

    assert check(0.5)["passes"] is True
    assert check(0.501)["passes"] is False
