"""Synthetic controls and frozen aggregate checks for mouth-level gas exchange."""

import json
import math

import numpy as np
import pytest

from tools.evidence import gas_source as src
from tools.evidence import mouth_gas as gas


def constant(end=180, step=5):
    t = np.arange(0, end + 1, step, dtype=float)
    return np.column_stack([t, *[np.full(len(t), a) for a in (300, 250, 9, 16, 4)]])


def series(codes=8):
    data = []
    for code in range(codes):
        for f in range(code % 3 + 1):
            for k in range(code % 4 + 2):
                u0 = 291 + 14 * code + f * 6 + k
                u = 261 + 100 * k + f * 17
                c = 0.68 * u + 0.2 * u0
                data.append((code, 10 * code + f, u0, 240 + 10 * k, u, c, 15, 15, 4))
    return np.array(data, dtype=src.FIELDS)


def test_right_endpoint_no_reuse_of_late_breath_or_first_value():
    x = constant(end=240)
    x[0, 1:3] = 1e8
    x[x[:, 0] == 60, 1:3] = [600, 130]
    x[x[:, 0] > 120, 1:3] = 1e6
    x = np.insert(x, 13, [60, 56000, 76000, 98, 4, 3], axis=0)
    output, counts = src.reduce_files([(2, x)])
    assert counts["tied"] == 1 and counts["pairs"] == 3
    first = output[0]
    assert first["u0"] == 325 and first["c0"] == 240
    assert first["u"] == 300 and first["c"] == 250
    restarted, stats = src.reduce_files([(2, np.vstack([x, x]))])
    assert stats["restarts"] == 1
    assert len(restarted) == 6
    np.testing.assert_array_equal(restarted[:3], restarted[3:])


def test_cross_boundary_truncates_and_coverage_count_and_gap_are_distinct():
    x = constant()
    x[x[:, 0] == 60, 0] = 59
    x[x[:, 0] == 65, 1] = 420
    d, _ = src.reduce_files([(1, x)])
    # The six-second interval ending at 65 contributes only five seconds.
    assert d[0]["u"] == pytest.approx((420 * 5 + 300 * 55) / 60)
    x = constant(end=240)
    x[13:17, 1] = np.nan
    d, counts = src.reduce_files([(1, x)])
    assert len(d) == 1 and counts["short"] == 1 and counts["missing_flux"] == 4
    d, counts = src.reduce_files([(1, constant(step=10))])
    assert not len(d) and counts["few"] == 3
    d, counts = src.reduce_files([(1, constant(step=20))])
    assert not len(d) and counts["gap"] == 9
    d, counts = src.reduce_files([(1, constant(end=60)), (1, constant(end=60))])
    assert counts["pairs"] == 0 and counts["files"] == 2
    with pytest.raises(ValueError):
        src.reduce_files([(1, constant())], offset=-1)
    with pytest.raises(ValueError):
        src.seconds("no clock")


def test_duration_weighting_and_expired_volume_weighting():
    x = constant()
    mask = (x[:, 0] > 60) & (x[:, 0] <= 90)
    x[mask, 3] = 27
    x[mask, 5] = 2
    x[mask, 2] = 100
    x = x[x[:, 0] != 70]
    d, _ = src.reduce_files([(7, x)], expired=True)
    assert d[0]["c"] == 175
    assert d[0]["ve"] == 18
    assert d[0]["co2"] == 2.5
    equal, _ = src.reduce_files([(7, x)], equal=True)
    assert equal[0]["c"] == pytest.approx((5 * 100 + 6 * 250) / 11)
    x[:, 5] = 0
    assert not len(src.reduce_files([(7, x)], expired=True)[0])
    assert len(src.reduce_files([(7, x)])[0]) == 2


def test_no_group_dominates_and_nonnegative_boundary_optimum():
    d = series()
    w = gas.weights(d)
    assert sum(w) == pytest.approx(1)
    for k in np.unique(d["code"]):
        same = d["code"] == k
        assert sum(w[same]) == pytest.approx(1 / 8)
        files = np.unique(d["file"][same])
        for f in files:
            assert sum(w[d["file"] == f]) == pytest.approx(1 / (8 * len(files)))
    assert gas.fit(d)["lag"] == pytest.approx([0.68, 0.2])
    # y = 3*a - b. Removing b changes the optimum slope for a.
    x = np.array([[1, 1], [2, 3], [3, 4]], dtype=float)
    y = x[:, 0] * 3 - x[:, 1]
    assert gas.solve(x, y, np.ones(3)) == pytest.approx([float(x[:, 0] @ y) / 14, 0])
    assert gas.solve(x, -y, np.ones(3)) == pytest.approx([0, 0])
    with pytest.raises(ValueError):
        gas.solve(x, y, [1, 0, 1])
    d["file"] = 0
    with pytest.raises(ValueError):
        gas.weights(d)


def test_hold_out_repeated_files_and_never_refit_external_or_look_ahead():
    d = series()
    external = series(6)
    fit, pred, test = gas.held_out(d, external)
    mask = d["code"] == 5
    perturbed = d.copy()
    perturbed["c"][mask] += 600
    external["c"] *= 3
    _, other, _ = gas.held_out(perturbed, external)
    for k in gas.RULES:
        np.testing.assert_equal(pred[k][mask], other[k][mask])
    assert gas.held_out(d, external)[0] == fit
    old = gas.held_out(d, external)[2]
    for k in gas.RULES:
        np.testing.assert_equal(old[k], test[k])
    external["u"] *= 3
    future = gas.held_out(d, external)[2]
    for k in ("carry", "prior_c", "forecast"):
        np.testing.assert_equal(test[k], future[k])
    assert not np.array_equal(test["lag"], future["lag"])
    assert gas.evaluate(d[mask], {k: v[mask] for k, v in pred.items()})["suppressed"]


def test_volume_balance_preserves_each_gas_including_inert_fraction():
    u = np.array([260, 355, 1100, 3700])
    c = np.array([220, 330, 880, 4000])
    ve = np.array([7, 8, 28, 105])
    valid, o, co = gas.balance(ve, u, c)
    assert np.all(valid)
    dry = ve * 1000 * (760 - 47) / 760 * 273.15 / 310.15
    iv = dry + u - c
    np.testing.assert_allclose(iv * 0.2093 - o / 100 * dry, u)
    np.testing.assert_allclose(co / 100 * dry - iv * 0.0004, c)
    np.testing.assert_allclose((1 - (o + co) / 100) * dry, iv * (1 - 0.2093 - 0.0004))
    assert not gas.balance(1, 2000, 1500)[0]


def test_display_bounds_use_measured_expired_values_and_give_each_code_one_vote():
    d = series()
    assert gas.display_bands(d)["o2"] == [15, 15]
    # Duplicating all rows for a short recording must not make its code dominant.
    first = d[d["code"] == 0]
    repeated = np.concatenate((d, np.tile(first, 1000)))
    assert gas.display_bands(repeated) == gas.display_bands(d)
    with pytest.raises(ValueError):
        gas.display_bands(first)
    d["ve"][0] = 0
    with pytest.raises(ValueError):
        gas.display_bands(d)


def test_frozen_transfer_cannot_silently_set_the_default_or_include_session_rows():
    result = json.loads(gas.OUT.read_text())
    assert gas.browser_data(result) == gas.ASSET.read_text()
    assert not result["main"]["use_lag"]
    assert "subject_id" not in gas.ASSET.read_text()
    for key, n, pairs in (("held_out", 24, 1804), ("transfer", 17, 349)):
        data = result["main"][key]["all"]
        assert data["codes"] == n and data["pairs"] == pairs
        assert sum(result["main"][key][k]["pairs"] for k in ("rise", "fall", "middle")) == pairs
        for name, first, other in [
            ("lag_minus_ratio", "lag", "ratio"),
            ("forecast_minus_carry", "forecast", "carry"),
        ]:
            delta = data["errors"][first]["mae"] - data["errors"][other]["mae"]
            assert math.isclose(data[name]["mean"], delta, abs_tol=2e-9)
            assert (delta < 0) == (key == "held_out")
        for audit in result["expired"][key]["fractions_pp"].values():
            assert audit["invalid"] == 0
        for variant in ("offset30", "equal"):
            change = result[variant][key]["all"]["lag_minus_ratio"]["mean"]
            assert (change < 0) == (key == "held_out")
