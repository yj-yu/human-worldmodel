"""The calibrated meal response learns when an input can matter."""

from __future__ import annotations

from itertools import combinations_with_replacement

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import meal_clock_fit as fit

d = fit.data


def synthetic():
    people = np.array([10, 10, 10, 20, 30, 30])
    n = len(people)
    first = np.array([1, 1, 2, 3, 4, 6])
    elapsed = d.STEPS - first[:, None] + 1
    zero = np.full((n, 12), 100.0)
    full = np.where(elapsed > 0, zero + 10, zero)
    glucose = np.where(elapsed > 3, full, zero)
    w = d.Examples(people, first, first > 0, first > 0, glucose, zero, zero, full, zero)
    w.validate()
    return w


def test_exposure_clock_finds_response_and_never_changes_the_past():
    w = synthetic()
    m = fit.Calibration(w)
    params = m.fit()
    assert params["elapsed"].tolist() == [0] * 3 + [1] * 9
    assert np.ptp(params["shared"]) == 0
    out = fit.predict(w, params)
    for y in out.values():
        np.testing.assert_array_equal(y[~w.valid], w.empty[~w.valid])
    loss = fit.risks(w, out)
    assert loss["elapsed"] == 0 < loss["issue"] <= loss["shared"]
    assert sum(m.support["elapsed"]["steps"]) == w.valid.sum()
    w.full[-1, 0] += 1
    with pytest.raises(ValueError, match="before"):
        fit.Calibration(w)


def test_mass_is_shared_by_people_then_origins_then_targets():
    w = synthetic()
    x = fit.masses(w.person, w.valid)
    np.testing.assert_allclose(x.sum(1), [1 / 9, 1 / 9, 1 / 9, 1 / 3, 1 / 6, 1 / 6])
    np.testing.assert_allclose(x[-1, -7:], np.full(7, 1 / 42))
    assert not x[~w.valid].any()
    u = w.valid.copy()
    u[:3] = False
    np.testing.assert_allclose(
        fit.masses(w.person, u).sum(1), [0, 0, 0, 0.5, 0.25, 0.25]
    )


def test_pooled_medians_minimize_bounded_absolute_loss():
    rng = np.random.default_rng(115)
    for _ in range(80):
        x = np.sort(rng.integers(-2, 6, 14) / 3.0)
        y = np.clip(x, 0, 1)
        t = rng.integers(1, 5, len(x))
        weights = rng.integers(0, 5, len(x))
        a = fit.isotonic(y, weights, t, 4)
        assert np.all(np.diff(a) >= 0) and a[0] >= 0 and a[-1] <= 1
        candidates = np.array(
            list(combinations_with_replacement([0.0, 1 / 3, 2 / 3, 1.0], 4))
        )
        best = np.min((np.abs(candidates[:, t - 1] - x) * weights).sum(1))
        assert np.sum(weights * abs(a[t - 1] - x)) == pytest.approx(best)
    tied = fit.median(np.array([0.0, 1.0]), np.array([1.0, 1.0]))
    assert tied == 0
    sparse = fit.isotonic(np.array([0.5, 0.8]), np.ones(2), np.array([2, 4]), 5)
    assert sparse.tolist() == [0.0, 0.5, 0.5, 0.8, 0.8]


def test_selection_matches_observable_channels_and_future_glucose_only():
    n = 7
    readings = np.zeros((n, 24, 4))
    readings[:, :, 2:] = np.nan
    readings[:, 12:, 1] = np.nan
    readings[0, 10, 1] = np.nan
    readings[1, 10, 0] = np.nan
    readings[2, -1, 0] = np.nan
    logs = np.zeros((n, 24, 6))
    logs[:, :, 4:] = 1
    logs[:6, 17, 0] = 1
    logs[6, 18, 0] = 1
    w = d.d.Windows(np.arange(n), np.arange(n), readings, logs)
    out = d.select(w)
    assert out.person.tolist() == [3, 4, 5]


def test_quantile_weighting_handles_negative_differences_and_unusable_profiles():
    w = synthetic()
    w.full[:] = 200 - w.full
    w.glucose[:] = 200 - w.glucose
    m = fit.Calibration(w)
    assert (m.fit(np.array([1, 0, 2]))["elapsed"] == [0] * 3 + [1] * 9).all()
    with pytest.raises(ValueError):
        m.fit(np.array([1, 2]))
    with pytest.raises(ValueError):
        fit.predict(w, {**m.fit(), "elapsed": np.arange(12)})
    w.full[:] = w.empty
    with pytest.raises(ValueError, match="support"):
        fit.Calibration(w)


def test_scoring_omits_pre_start_and_matches_three_level_weighting():
    from tools.evidence import meal_clock_score as score

    w = synthetic()
    w.person[:] = np.arange(len(w.first))
    p = fit.predict(w, fit.Calibration(w).fit())
    main = score.evaluate(w, p, w.valid)
    assert main["origins"] == main["people"] == 6 and main["pre_start"] == 0
    assert main["mae"] == pytest.approx(fit.risks(w, p))
    sub = score.evaluate(w, p, score.subsets(w)["issue_15"])
    assert sub["pre_start"] == 2
    assert sub["steps"] == 6
    a = score.refits(w, w, 80)
    assert a["elapsed_minus95"]["shared"][1] <= 1e-12
    assert a["elapsed_minus95"]["issue"][1] <= 1e-12
    assert a == score.refits(w, w, 80)
