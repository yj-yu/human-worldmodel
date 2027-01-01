"""Use artificial inputs to test every split and rank check."""

import itertools

import numpy as np
import pytest

from tools.evidence import cohort_recalibration as c


def test_exact_learning_curve_matches_exhaustive_combination_losses():
    residual = np.random.default_rng(240).normal(size=(7, 3))
    exact = c.learning(residual)
    for k in range(1, len(residual)):
        brute = []
        for i, row in enumerate(residual):
            others = np.delete(residual, i, axis=0)
            for subset in itertools.combinations(others, k):
                brute.append((row - np.mean(subset, axis=0)) ** 2)
        np.testing.assert_allclose(exact[k - 1], np.mean(brute, axis=0), atol=1e-12)
    assert np.all(np.diff(exact, axis=0) <= 0)
    np.testing.assert_allclose(c.learning(residual + np.arange(3)), exact)
    for invalid in [residual[0], residual[:2], residual * np.nan]:
        with pytest.raises(ValueError):
            c.learning(invalid)


def test_leave_one_cannot_see_the_held_targets():
    rng = np.random.default_rng(132)
    x = rng.normal(size=(16, 2))
    y = rng.normal(size=(16, 4))
    bases = rng.normal(size=(16, 4))
    a, limits = c.leave_one(bases, y)
    b = c.slopes(x, y)
    assert c.interval_score(limits, y)["covered"] == 48
    for i in range(len(y)):
        other = y.copy()
        other[i, :] += rng.normal(5, 2, size=4)
        changed, interval = c.leave_one(bases, other)
        np.testing.assert_allclose(changed[i], a[i])
        np.testing.assert_allclose(interval[i], limits[i])
        np.testing.assert_allclose(c.slopes(x, other)[i], b[i])
    weights = rng.normal(size=4)
    shifted, limits2 = c.leave_one(bases + weights, y)
    np.testing.assert_allclose(shifted, a)
    np.testing.assert_allclose(limits2, limits)
    np.testing.assert_allclose(c.slopes(x + [1, 3], y), b)
    expected = []
    for i, row in enumerate(y):
        intercept = np.delete(y - x[:, 0:1], i, axis=0).mean(axis=0)
        expected.extend(
            [(row - x[j, 0] - intercept) ** 2 for j in range(len(y)) if i != j]
        )
    assert c.displaced(x[:, 0:1], y) == pytest.approx(np.sqrt(np.mean(expected)))


def test_arms_have_equal_weight_inside_studies_and_no_time_imputation():
    rows = {
        "A": [{6: 20, 8: 10, 12: 3, 24: 2}, {6: 10, 8: 8, 12: 3, 24: 0.5}],
        "B": [{6: 50, 8: 40, 10: 30, 12: 25, 24: 12}],
    }
    shapes = c.study_shapes(rows)
    assert 10 not in shapes["A"]
    assert np.exp(shapes["A"][8]) == pytest.approx(np.sqrt(0.4))
    assert np.exp(shapes["B"][24]) == pytest.approx(0.24)


def test_archive_preserves_different_settings_and_small_sample_scope():
    record = c.read()
    q = record["pooled"]
    previous = c.archive()
    assert previous["passes"] is False
    assert q["last_share"] == pytest.approx(0.83, abs=0.001)
    assert q["fixed"]["healthy6"] == previous["point"]["healthy6"]
    assert set(record["reference"]["studies"]) == set(c.PUBLICATIONS)
    assert set(record["stability"]) == {"1245", "4937", "2103"}
    assert set(q["ranges"]) == {"anchor", "constant", "latest", "both"}
    for v in q["ranges"].values():
        assert v["covered"] == 96 and v["n"] == 128
    for split in (*record["periods"].values(), q):
        assert set(split["by_hour"]) == {"8", "10", "12", "24"}
        for k, path in split["rms_curve"].items():
            assert len(path) == 15 and np.all(np.diff(path) < 0)
            assert split["all"][k]["rms_log"] == path[-1]
        assert split["all"]["anchor"]["rms_log"] < split["another_input"]
    assert q["all"]["anchor"]["mae"] == pytest.approx(2.63687)
    assert q["first_win"]["anchor"]["both_shapes"] == 2
    assert q["first_win"]["average"]["both_shapes"] is None
