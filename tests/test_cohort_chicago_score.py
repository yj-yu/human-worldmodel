"""Synthetic mixed-model, sharp missingness bounds and released aggregate checks."""

import hashlib
import itertools
import json

import numpy as np
import pytest

from tools.evidence import cohort_chicago as audit
from tools.evidence import cohort_chicago_cases as check
from tools.evidence import cohort_chicago_replication as rep
from tools.evidence import cohort_chicago_score as scoring


def test_trial_aggregate_and_locked_forecasts_match():
    d = json.loads(scoring.FILE.read_bytes())
    assert d["lock_sha256"] == hashlib.sha256(audit.LOCK.read_bytes()).hexdigest()
    assert (
        d["year1"]["complete"]["n"],
        d["year2"]["complete"]["n"],
        d["complete_both"],
    ) == (174, 156, 150)
    p = d["year2"]["complete"]
    assert p["mae_differences"]["update-entry"] == {
        "difference": -0.1951799,
        "low": -0.319617,
        "high": -0.083394,
    }
    for y in ("year1", "year2"):
        result = d[y]
        h = result["complete"]
        for k, entry in h["mae_differences"].items():
            a, b = k.split("-")
            assert entry["difference"] == pytest.approx(
                h["models"][a]["mae"] - h["models"][b]["mae"], abs=2e-7
            )
        assert all(s["complete"] >= 15 for s in result["strata"].values())
        for k, delta in result["incremental_error_gaps"].items():
            a, b = (result["strata"][key] for key in k.split("-"))
            assert a["complete"] + b["complete"] == h["n"]
            assert a["baseline_n"] + b["baseline_n"] == 221
            assert delta["difference"] == pytest.approx(
                a["update_minus_entry"]["difference"]
                - b["update_minus_entry"]["difference"],
                abs=2.0e-7,
            )
    assert (
        p["mae_differences"]["update-latest"]["low"]
        < 0
        < p["mae_differences"]["update-latest"]["high"]
    )
    assert p["coverage"] == pytest.approx(139 / 156)


def test_missing_endpoint_bounds_are_sharp_in_both_directions():
    rng = np.random.default_rng(53)
    p, q, y = rng.uniform(3, 12, size=(3, 21))
    y[16:] = np.nan
    b = check.bound(p, q, y)
    values = []
    for z in itertools.product((3, 12), repeat=5):
        v = np.r_[y[:16], z]
        values.append(np.mean(abs(p - v) - abs(q - v)))
    assert b["low"] == pytest.approx(min(values), abs=1e-7)
    assert b["high"] == pytest.approx(max(values), abs=1e-7)
    assert check.bound(q, p, y)["low"] == -b["high"]
    with pytest.raises(ValueError):
        check.bound(p[:8], q[:8], y[:8])


def test_compound_symmetry_gls_against_full_covariance():
    idx = np.repeat(np.arange(40), np.tile([1, 3, 2, 4], 10))
    rng = np.random.default_rng(556)
    n = len(idx)
    x = np.column_stack([np.ones(n), idx % 2, rng.normal(size=n)])
    y = (
        x @ np.array([8.0, -0.3, 0.2])
        + rng.normal(size=40)[idx]
        + rng.normal(size=n) * 0.7
    )
    beta, cov, rho = rep.reml(x, y, idx)

    def fit(r):
        mat = np.eye(n) * (1 - r) + r * (idx[:, None] == idx[None, :])
        w = np.linalg.inv(mat)
        h = x.T @ w @ x
        z = np.linalg.solve(h, x.T @ w @ y)
        res = y - x @ z
        var = res @ w @ res / (n - 3)
        objective = (
            (n - 3) * np.log(var) + np.linalg.slogdet(mat)[1] + np.linalg.slogdet(h)[1]
        )
        return z, var * np.linalg.inv(h), objective

    b, v, ll = fit(rho)
    np.testing.assert_allclose(beta, b, atol=1e-10)
    np.testing.assert_allclose(cov, v, atol=1e-10)
    assert ll < min(fit(rho + s * 0.001)[2] for s in (-1, 1))
    with pytest.raises(ValueError):
        rep.reml(x, y, np.arange(n))


def test_trial_means_and_missing_bounds_consistent_with_frozen_comparisons():
    doc = json.loads(check.FILE.read_bytes())
    assert doc["score_sha256"] == hashlib.sha256(scoring.FILE.read_bytes()).hexdigest()
    for k, (means, delta) in check.ARTICLE.items():
        d = doc["publication"][k]
        if means:
            np.testing.assert_array_equal(np.round(d["means_se"], 2), means)
        assert round(d["program_minus_usual"], 2) == delta
    assert doc["publication"]["pooled"]["measurements"] == 731
    m = doc["missing_bounds"]
    assert m["entry"]["high"] < 0 and m["latest"]["high"] > 0
    assert m["latest"]["better"] == m["latest"]["worse"] == 78
    d = doc["error_shape"]
    for k in d["all"]["absolute"]:
        values = [d[j] for j in ("swing_ge1", "swing_lt1")]
        assert sum(
            q["absolute"][k]["mae"] * q["n"] for q in values
        ) / 156 == pytest.approx(d["all"]["absolute"][k]["mae"], abs=2e-7)
