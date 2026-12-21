"""Test the assignment null, paired jackknife and plasma forecast cutoffs."""

import itertools
import json

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import humet_assignment as stats
from tools.evidence import humet_assignment_study as study
from tools.evidence import humet_visits


def test_cost_moments_and_exact_derangement_average_agree_with_enumeration():
    rng = np.random.default_rng(55)
    for n in range(3, 8):
        forecast = rng.normal(size=n)
        truth = rng.normal(size=n)
        matrix = stats.costs(truth, forecast)
        perms = np.array(list(itertools.permutations(range(n))))
        mae = matrix[np.arange(n), perms].mean(1)
        assert stats.moments(matrix) == pytest.approx((mae.mean(), mae.std()))
        actual, others, gain, dropped = stats.measure(matrix)
        deranged = mae[np.all(perms != np.arange(n), axis=1)]
        assert actual == pytest.approx(mae[0])
        assert others == pytest.approx(deranged.mean())
        assert gain == pytest.approx(others - actual)
        for j, val in enumerate(dropped):
            kept = np.delete(np.delete(matrix, j, 0), j, 1)
            equivalent = kept[~np.eye(n - 1, dtype=bool)].mean() - np.diag(kept).mean()
            assert val == pytest.approx(equivalent)
        assert stats.measure(stats.costs(truth, np.ones(n)))[2] == pytest.approx(0)


def test_correction_exchange_precedes_floor_and_keeps_visits_together():
    before = np.array([[-3.0, 4.0], [12.0, 15.0], [9.0, 5.0], [19.0, 20.0]])
    change = np.array([[1.0, -13.0], [-4.0, 2.0], [-30.0, 20.0], [13.0, 4.0]])
    y = np.arange(4)
    cost = stats.correction_cost(before, change, y)
    for i, j in itertools.product(range(4), repeat=2):
        treated = np.maximum(before[i] + change[j], 0)
        assert cost[i, j] == abs(treated[1] - treated[0] - y[i])
    with pytest.raises(ValueError):
        stats.measure(np.zeros((2, 2)))
    with pytest.raises(ValueError):
        stats.correction_cost(before, change[1:], y)


def test_permutation_ties_are_included(monkeypatch):
    monkeypatch.setattr(stats, "DRAWS", 4011)
    assert stats.reassign(np.ones((3, 3)))["tail"] == 1
    x = np.zeros((5, 5)) + 1 - np.eye(5)
    v = stats.reassign(x)
    assert v == stats.reassign(x)
    assert 0 < v["tail"] < 0.02
    assert abs(v["exact_mean"] - v["simulated_mean"]) < 0.03


def test_only_earlier_assays_affect_the_new_visit_forecast():
    data = np.random.default_rng(772).uniform([72, 1], [172, 80], size=(10, 2, 3, 2))
    model = study.fixed()["trajectory"]
    result = study.challenge(model, data[:, :, :2])
    altered = data.copy()
    altered[:, :, 2] += 110
    with pytest.raises(ValueError):
        study.challenge(model, altered)
    other = study.challenge(model, altered[:, :, :2])
    for k in study.o.POLICIES:
        assert np.array_equal(result.final(k), other.final(k))
    altered[:, 0, :2] += 20
    final = study.challenge(model, altered[:, :, :2])
    assert np.array_equal(result.final("correct")[:, 1], final.final("correct")[:, 1])
    assert not np.array_equal(
        result.final("correct")[:, 0], final.final("correct")[:, 0]
    )


def test_validation_checks_both_homa_conventions_and_duplicate_sensitivity():
    x = np.ones((67, 16))
    x[:, 0] = np.arange(1, 68)
    x[-1, 0] = x[2, 0]
    x[:28, 1] = 0
    x[:, 2:4] = 1 / 22.5
    x[23:, 15] = np.nan
    x[28:, 10:] = np.nan
    pairs, mask, quality = humet_visits.validate(x)
    assert pairs.shape == (23, 2, 3, 2)
    assert mask.sum() == 22 and not mask[2]
    assert quality["attended"] == 28
    x[0, 3] *= 6
    with pytest.raises(ValueError, match="Insulin convention"):
        humet_visits.validate(x)


def test_frozen_results_include_difficult_comparators():
    report = json.loads(study.OUTPUT.read_bytes())
    assert report["plan"] == study.PLAN
    p = report["primary"]
    assert p["advantage"] == pytest.approx(4.02323264)
    assert p["permutation"]["tail"] == pytest.approx(0.00074)
    assert report["visits"]["controls"]["hour"]["glucose"]["own"] < p["own"]
    for model in [*report["visits"]["models"].values(), *report["earlier"].values()]:
        for item in model["from_replace"].values():
            assert item["mae_drop"] == pytest.approx(
                item["off_diagonal_drop"] + item["alignment_change"], abs=2e-8
            )
