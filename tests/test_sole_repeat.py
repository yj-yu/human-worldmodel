"""The repeat rule uses within-person source variance and counts only."""

import json

import numpy as np
import pytest

from tools.evidence import sole_repeat as fit


def repeated():
    base = np.arange(10, dtype=float)[:, None, None] * np.ones((1, 81, 2))
    noise = np.array([-2, -1, 1, 2])[:, None, None]
    return [p + noise for p in base], base * 0.6 + 10.0


def test_pooled_noise_changes_fraction_and_reproduces_the_fixed_slope_at_the_source_count():
    x, y = repeated()
    p = fit.coefficients(x, y)
    assert p["degrees"] == 30
    assert p["B"] == pytest.approx(2 * np.var(np.arange(10), ddof=1))
    assert p["W"] == pytest.approx(2 * (4 + 1 + 1 + 4) / 3)
    assert p["C"] == pytest.approx(0.6 * p["B"])
    assert p["V"] == pytest.approx(p["B"] - p["W"] / 4)
    assert p["fixed"] == pytest.approx(0.6)
    assert p["C"] / (p["V"] + p["W"] / 4) == pytest.approx(p["fixed"])
    assert p["adaptive"]["1"] < p["fixed"] < p["adaptive"]["8"]
    assert p["comfortable"][0] == pytest.approx([4.5] * 2)
    x[1] = np.ones((1, 81, 2))
    z = fit.coefficients(x, y)
    assert z["W"] == pytest.approx(p["W"])
    assert z["fixed"] == pytest.approx(p["fixed"])
    assert z["meanInverse"] == pytest.approx((1 + 9 / 4) / 10)


def test_degenerate_counts_clipping_and_incomplete_input():
    x, y = repeated()
    with pytest.raises(ValueError, match="10"):
        fit.coefficients(x[:9], y[:9])
    with pytest.raises(ValueError, match="No repeat"):
        fit.coefficients([r[:1] for r in x], y)
    with pytest.raises(ValueError, match="variance"):
        fit.coefficients([x[0]] * 10, y)
    assert fit.coefficients(x, -y)["fixed"] == 0.0
    assert fit.coefficients(x, y * 5)["fixed"] == 1.0
    assert fit.coefficients([a + np.arange(4)[:, None, None] * 100 for a in x], y)["V"] == 0.0
    with pytest.raises(ValueError, match="slower"):
        fit.coefficients(x, y[:, :-1])
    x[0][1, 60, 0] = np.nan
    with pytest.raises(ValueError, match="comfortable"):
        fit.coefficients(x, y)


def test_aggregate_source_parameters_match_the_locked_formula():
    report = json.loads(fit.MODEL.read_text(encoding="utf-8"))
    assert report["plan"] == fit.PLAN
    assert set(report) == {"plan", "reference", "plates", "parameters"}
    for tag in fit.SCREENS:
        for side in "RL":
            p = report["parameters"][tag][side]
            assert p["people"] >= 10
            assert p["degrees"] == p["passes"][0] - p["people"]
            assert set(p["adaptive"]) == set(map(str, fit.BUDGETS))
            assert 0 < p["meanInverse"] <= 1
            assert 0 <= p["fixed"] <= 1
            assert p["V"] == pytest.approx(max(0, p["B"] - p["W"] * p["meanInverse"]))
            for k in fit.BUDGETS:
                assert p["adaptive"][str(k)] == pytest.approx(np.clip(p["C"] / (p["V"] + p["W"] / k), 0, 1))
            assert np.asarray(p["comfortable"]).shape == np.asarray(p["slower"]).shape == (81, 2)
            for j, k in enumerate(fit.CONDITIONS):
                assert p["passes"][j] + p["excluded"][j] <= report["plates"][side + "/" + k]["accepted"]
