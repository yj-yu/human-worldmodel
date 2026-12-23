"""Cross-task head speed uses a single open trial and keeps repeats separate."""

import numpy as np
import pytest

from tools.evidence import sway_speed as study


def trace(mm_per_s, offset=0.0, n=1200):
    values = np.zeros((n, 6))
    values[:, 4] = offset + np.arange(n) * mm_per_s / 20
    return values


def test_no_cross_trial_steps_or_gaps_and_only_one_minute_of_input():
    a = trace(20, 0, 6000)
    a[1200:] = 1e9
    np.testing.assert_allclose(study.minute_speed(a), (20, 1199))
    assert study.minute_speed(a[:1199])[0] is None
    a[200:220, 3] = np.nan
    np.testing.assert_allclose(study.minute_speed(a), (20, 1178))
    assert study.evaluation_input({4: trace(40), 2: a, 1: np.full_like(a, np.nan)}) == (
        20,
        1178,
    )
    left = trace(20)
    left[301:801, 0] = np.nan
    right = trace(40, 1e4, 600)
    counts = np.array([698, 599])
    y, m = study.pooled_speed([left, right])
    assert m == sum(counts)
    assert y == pytest.approx(np.average([20, 40], weights=counts))
    assert study.pooled_speed([left])[0] is None


def test_alignment_uses_person_keys_and_has_no_input_from_held_tasks():
    original = {i: [trace(i), trace(1e7)] for i in (1, 2, 3, 4, 5)}
    others = {
        c: {i: [trace(10 * i), trace(20 * i)] for i in [3, 2, 5, 1, 4]}
        for c in study.TASKS
    }
    del others["CF"][3]
    x, y = study.align(original, others)
    np.testing.assert_allclose(np.exp(x), [1, 2, 4, 5])
    np.testing.assert_allclose(np.exp(y["OF"]), [15, 30, 60, 75])
    others["CF"][4] = [trace(259)]
    new, response = study.align(original, others)
    np.testing.assert_array_equal(x, new)
    assert response["CF"][2] != y["CF"][2]
    np.testing.assert_array_equal(response["OF"], y["OF"])


def test_fitted_predictions_and_stronger_comparators():
    rng = np.random.default_rng(83)
    x = rng.normal(1.0, 0.3, 20)
    y = 1.2 + 0.8 * x + rng.normal(0, 0.2, len(x))
    c = study.coefficients(x, y)
    a, b = np.linalg.lstsq(np.column_stack([x, np.ones(len(x))]), y, rcond=None)[0]
    test = np.array([1.0, 1.4, 2.0])
    v = study.predictions(c, test)
    assert c["slope"] == pytest.approx(a)
    np.testing.assert_allclose(v["regression"], a * test + b)
    np.testing.assert_array_equal(v["persistence"], test)
    np.testing.assert_allclose(v["ratio"], test + (y - x).mean())
    np.testing.assert_allclose(v["population"], y.mean())
    with pytest.raises(ValueError):
        study.coefficients(x * 0, y)
    with pytest.raises(ValueError):
        study.logarithm([0, 4, 5])
    with pytest.raises(ValueError):
        study.logarithm([np.nan])
    assert study.paired(np.ones(6))["interval"] == [1, 1]
    assert "interval" not in study.paired(np.ones(4))
    z = study.score(c, test, 0.0 * test + 1.4)
    assert z["delta_mse_log"]["population"]["mean"] == pytest.approx(
        np.mean((a * test + b - 1.4) ** 2) - (y.mean() - 1.4) ** 2
    )
