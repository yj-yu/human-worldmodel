"""Conditional PK calculations and split integrity on invented traces."""

from __future__ import annotations

import json
from hashlib import sha256
from pathlib import Path

import numpy as np
import pytest

from human_worldmodel.trials import kinetic_update as update
from tools.evidence import cohort_kinetic_methods as methods
from tools.evidence import cohort_kinetic_plan as plan


def test_likelihood_normalization_and_inverse_cdf():
    y = np.array([[1, 4], [2, 3], [3, 1]])
    obs = np.array([0.7, 2.4])
    fit = update.condition(y, obs, relative=0.2, additive=0.3)
    sd = np.sqrt(0.3**2 + (0.2 * y) ** 2)
    p = np.prod(np.exp(-0.5 * ((obs - y) / sd) ** 2) / sd, axis=1)
    p /= p.sum()
    assert fit.probabilities == pytest.approx(p)
    assert fit.effective_n == pytest.approx(1 / sum(p**2))
    assert fit.max_share == pytest.approx(p.max())
    with pytest.raises(ValueError):
        fit.probabilities[0] = 1
    q = update.condition([[2], [2], [2], [2]], [2])
    assert q.effective_n == 4
    x = np.array([[9, 1], [4, 3], [21, 4], [7, 2]])
    np.testing.assert_array_equal(q.quantiles(x), [[4, 1], [7, 2], [21, 4]])


def test_no_silent_population_fallback_for_implausible_measurements():
    bank = np.arange(1.0, 101.0)[:, None]
    fit = update.condition(bank, [1e6])
    assert fit.effective_n == 1 and fit.max_share == 1
    assert fit.quantiles(bank)[1, 0] == 100
    for bad in ([-1], [np.nan], [2, 3], [[2]], ["3"], [True], [], [2e30]):
        with pytest.raises(ValueError):
            update.condition(bank, bad)
    for bad in (0, -1, False, 1e-16, np.nan, np.inf):
        with pytest.raises(ValueError):
            update.condition(bank, [3], relative=bad)
    for y in ([1], [[-2]], [[np.nan]], [[]], [[True]]):
        with pytest.raises(ValueError):
            update.condition(y, [3])
    with pytest.raises(ValueError):
        fit.quantiles(bank[:5])
    with pytest.raises(ValueError):
        fit.quantiles(bank, [1])


def test_time_split_is_exact_and_no_future_input_is_possible():
    design = json.loads(plan.FILE.read_bytes())
    for module in (plan, update, plan.pk, plan.numeric):
        p = Path(module.__file__)
        assert design["sha256"][p.name] == sha256(p.read_bytes()).hexdigest()
    assert design["early_hours"] == [0, 0.5, 1, 1.5, 2]
    assert design["target_hours"] == [2.5, 3, 3.5, 4]
    assert design["regimen_hours"] == list(range(-984, 1, 24))
    assert len(design["git_blobs"]) == 6 and all(
        "DAP_S" in k for k in design["git_blobs"]
    )
    assert design["population"]["n"] == 65536
    curves = np.outer(
        np.arange(1.0, 31.0), [1.0, 10.0, 12.0, 9.0, 7.0, 6.0, 5.0, 4.0, 3.0]
    )
    obs = curves[np.arange(3, 9), :5]
    with pytest.raises(ValueError):
        methods.predict(curves, np.c_[obs, curves[:6, 5:]])
    result = methods.predict(curves, obs)
    assert result["all_five"].median.shape == (6, 4)
    assert result["prior"].median[0, 0] == 15 * 6
    assert len(np.unique(result["all_five"].median[:, 0])) > 1
    assert np.all(result["all_five"].low <= result["all_five"].median)
    np.testing.assert_array_equal(result["carry"].median[:, 0], obs[:, -1])
    altered = obs.copy()
    altered[:, 1] *= 1.8
    more = methods.predict(curves, altered)
    for method in ("prior", "carry", "scale", "latest", "trough"):
        np.testing.assert_array_equal(result[method].median, more[method].median)
    assert not np.array_equal(result["all_five"].median, more["all_five"].median)
    assert "mean_ng_ml" in methods.describe(result)["all_five"]


def test_compare_subjects_and_permute_whole_histories():
    y = np.outer(np.arange(1.0, 7.0), np.arange(1.0, 5.0))
    f = methods.Forecast(y)
    other = methods.Forecast(y + 2)
    u = methods.score({"all_five": f, "prior": other, "scale": f}, y)
    assert u["summary"]["prior"]["mae"] == 2
    assert u["differences"]["all_five-prior"]["drop_one"] == [-2, -2]
    assert u["differences"]["all_five-prior"]["better"] == 6
    g = u["linkage"]["all_five"]
    assert g["actual"] == 0 and g["no_higher"] == 1 and g["permutations"] == 720
    assert g["mean"] == pytest.approx(np.mean(np.abs(y[:, None] - y[None, :])))
    q = methods.loss_table(np.ones_like(y), y)
    assert q["no_higher"] == 720 and q["excess"] == pytest.approx(0)
    with pytest.raises(ValueError):
        methods.loss_table(y[:4], y)


def test_synthetic_replay_keeps_random_effects_across_visits():
    pytest.importorskip("scipy")
    x = plan.bank(44, 19, batch=13)
    q = plan.bank(44, 19, batch=15)
    np.testing.assert_allclose(x, q)
    assert x.shape == (44, 9) and np.all(x > 0)
    assert np.std(x[:, 5]) > 0
    z = plan.bank(44, 19, batch=9, history=(0,))
    assert np.all(x > z)
    assert not np.array_equal(x, plan.bank(44, 18))
