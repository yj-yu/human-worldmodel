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


def test_reassignment_effect_equals_all_pairings_and_cancels_mean_shift():
    from itertools import permutations

    from tools.evidence import sway_speed_sensitivity as sensitivity

    forecast = np.array([1.0, 2.0, 3.0, 5.0, 7.0])
    y = np.array([-0.5, 3.2, 2.0, 4.6, 9.0])
    result = sensitivity.decompose(-3.0, forecast, y)
    matched = np.mean((forecast - y) ** 2)
    shuffled = np.mean([(forecast - v) ** 2 for v in permutations(y)])
    assert result["matching_gain"] == pytest.approx(shuffled - matched)
    assert result["overall_gain"] == pytest.approx(np.mean((-3.0 - y) ** 2) - matched)
    assert result["gain_after_mean"] == pytest.approx(
        np.mean((forecast.mean() - y) ** 2) - matched
    )
    assert sensitivity.paired_gain(forecast - 7, y + 9) == pytest.approx(
        result["gain_after_mean"]
    )
    assert sensitivity.holm_two(0.004, 0.008) == [0.008, 0.008]
    assert sensitivity.holm_two(0.004, 0.5) == [0.008, 0.5]
    assert sensitivity.holm_two(0.43, 0.06) == [0.43, 0.12]
    assert sensitivity.assignment(forecast, y, 4000) == sensitivity.assignment(
        forecast, -y, 4000
    )


def test_alternative_minute_is_a_distinct_trial_with_required_support():
    from tools.evidence import sway_speed_sensitivity as sensitivity

    many = trace(20, 0, 6000)
    assert sensitivity.doubles({2: many}) is None
    assert sensitivity.doubles(
        {1: np.full_like(many, np.nan), 3: trace(12), 2: many}
    ) == [20, 12]


def test_amplitude_uses_generator_moments_and_preserves_joint_residuals():
    from tools.evidence import sway_profiles as p

    # Isotropic covariance has a Rayleigh radius with a known mean.
    assert p.norm_of_normal(9 * np.eye(2)) == pytest.approx(3 * np.sqrt(np.pi / 2))
    assert p.norm_of_normal(np.zeros((2, 2))) == 0
    rng = np.random.default_rng(882)
    x = rng.normal(size=52)
    common = rng.normal(size=len(x))
    y = {k: common + 3 * x + rng.normal(size=len(x)) for k in study.TASKS}
    models = {k: study.coefficients(x, y[k]) for k in y}
    factor = p.factors(x, y, models)
    design = np.column_stack([x, np.ones_like(x)])
    response = np.column_stack(list(y.values()))
    errors = response - design @ np.linalg.lstsq(design, response, rcond=None)[0]
    np.testing.assert_allclose(factor @ factor.T, errors.T @ errors / 50)
    np.testing.assert_array_equal(factor, np.tril(factor))


def test_standing_profile_matches_frozen_speed_fit_and_spectral_assets():
    import hashlib
    import json

    from tools.evidence import sway_profiles as p

    data = p.asset(p.BROWSER)
    report = json.loads(p.REPORT.read_text())
    assert (
        report.pop("speed_fit_sha256")
        == hashlib.sha256(study.FIT.read_bytes()).hexdigest()
    )
    assert (
        report.pop("asset_sha256") == hashlib.sha256(p.BROWSER.read_bytes()).hexdigest()
    )
    assert report == data
    assert data["people"] == 38
    assert data["regression"] == json.loads(study.FIT.read_text())["models"]
    source = {**p.asset(p.tasks.BROWSER)["conditions"], "OR": p.asset(p.fit.BROWSER)}
    for condition, expected in data["expected"].items():
        assert expected == pytest.approx(
            p.expected_speed(source[condition]["modes"]), abs=5e-10
        )
