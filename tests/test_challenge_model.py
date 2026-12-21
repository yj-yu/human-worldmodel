"""Full-participant hold-outs, units, forecast cutoffs and constrained outputs."""

from __future__ import annotations

import json

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import challenge_fit as f

m = f.m


def fake(n=12):
    return np.random.default_rng(87).uniform([65, 1], [203, 92], size=(n, 5, 2))


def test_full_exclusion_and_forecast_cutoff():
    data = fake()
    changed = data.copy()
    changed[3, 3:] += 91
    for key in m.METHODS:
        a = m.held_forecasts(data, key, 1)[2]
        b = m.held_forecasts(changed, key, 1)[2]
        np.testing.assert_allclose(a[3], b[3], atol=0, rtol=0)
        assert not np.allclose(a[4], b[4])
        fitted = m.fit(np.delete(data, 3, 0), key, 1)
        y = fitted.predict(data[3:4, :3])[0]
        np.testing.assert_allclose(y[0], a[3], atol=1e-9, rtol=0)
        with pytest.raises(ValueError):
            fitted.predict(data)
    with pytest.raises(ValueError):
        m.fit(data, "direct", 1).predict(data[:, :4])


def test_no_insulin_and_no_velocity_are_distinct_models():
    panel = fake()
    fit = m.fit(panel, "glucose", 0.1)
    other = panel.copy()
    other[..., 1] += 120
    altered = m.fit(other, "glucose", 0.1)
    assert np.array_equal(fit.weights, altered.weights)
    assert np.array_equal(fit.predict(panel[:, :3])[0], fit.predict(other[:, :3])[0])
    levels = m.fit(panel, "levels", 0.1)
    other = panel.copy()
    other[:, 1] += 40
    assert np.array_equal(
        levels.predict(panel[:, :3])[0], levels.predict(other[:, :3])[0]
    )
    full = m.fit(panel, "full", 0.1)
    assert not np.allclose(full.predict(panel[:, :3])[0], full.predict(other[:, :3])[0])


def test_feedback_is_clipped_before_the_next_velocity_is_formed():
    panel = fake()
    np.testing.assert_allclose(m.decode(m.encode(panel)), panel)
    w = np.zeros((10, 2))
    w[2, :] = -10
    w[8:, :] = 0.1 * np.eye(2)
    model = m.Model("full", 1, w)
    fc, raw = model.predict(panel[:, :3])
    assert (raw[:, 0] < 0).all()
    assert not fc[:, 0].any()
    again = model.predict(np.concatenate([panel[:, :3], fc[:, :1]], axis=1))[0]
    np.testing.assert_allclose(again, fc[:, 1:])


def test_larger_penalty_breaks_ties_and_calibration_uses_prediction_errors():
    assert m.choose({0.1: 12, 1: 12, 10: 12 + 1e-11, 100: 13}) == 10
    panel = fake()
    result = m.train(panel, "full")
    chosen = result["penalty"]
    assert chosen == m.PENALTIES[int(np.argmin(result["development_mae"]))]
    held = m.held_forecasts(panel, "full", chosen)
    for j, samples in held.items():
        sorted_abs = np.sort(np.abs(samples - panel[:, j + 1 :]), axis=0)
        # ceil(0.80 × (12 + 1)) = 11
        np.testing.assert_allclose(
            result["half_width"][j], sorted_abs[10], atol=1e-8, rtol=0
        )


def test_fit_has_no_external_data_and_pinned_sizes():
    record = json.loads(f.OUTPUT.read_bytes())
    assert f.d.TEST not in json.dumps(record)
    assert set(f.models(record)) == {*m.METHODS, "consistent"}
    for key in m.METHODS:
        model = record["main"][key]
        expected = m.PENALTIES[int(np.argmin(model["development_mae"]))]
        assert model["penalty"] == expected
    assert len(record["main"]["full"]["weights"]) == 10
    assert record["n"] == 57 and record["checked_n"] == 52


def test_missing_measurement_input_is_forecasted_from_earlier_draws():
    from tools.evidence import challenge_study as s

    record, models = s.frozen()
    assert record["n"] == 57
    v = fake()
    model = models["full"]
    a = s.after_hour(model, v[:, :3], (True, False))
    altered = v[:, :3].copy()
    altered[:, 2, 1] = np.nan
    np.testing.assert_array_equal(a, s.after_hour(model, altered, (True, False)))
    altered[:, 2, 0] = np.nan
    np.testing.assert_allclose(
        s.after_hour(model, altered, (False, False)), model.predict(v[:, :2])[0][:, -1]
    )
    with pytest.raises(ValueError):
        s.after_hour(model, v)
    with pytest.raises(ValueError):
        s.after_hour(model, altered)


def test_primary_matches_independent_scalar_solver_and_controls():
    from tools.evidence import challenge_check as c
    from tools.evidence import challenge_study as s

    record, models = s.frozen()
    v = fake()
    w = record["main"]["full"]["weights"]
    scalar = np.array([c.run(w, row[:3].reshape(-1)) for row in v])
    np.testing.assert_allclose(
        scalar, s.after_hour(models["full"], v[:, :3])[:, 0], atol=1e-9, rtol=0
    )
    out = json.loads(s.OUTPUT.read_bytes())
    assert out["fit"] == s.FREEZE and out["plan"] == s.f.d.PLAN
    p = out["primary"]
    assert p["n"] == 95 and p["better"] + p["ties"] + p["worse"] == 95
    assert p["change"] == pytest.approx(p["mae"] - p["last"])
    assert p["better"] == 72
    assert out["by_issue"]["60"]["full"]["contained"][1] == [77, 79]
    assert out["control_60_120"]["levels"]["mae"][0] < p["mae"]
    assert (
        out["control_60_120"]["no_updates"]["mae"]
        == out["by_issue"]["30"]["full"]["mae"][-1]
    )
    assert out["strata"]["below60"]["n"] == 56


def test_against_brute_force_development_splits_and_penalized_fit():
    data = fake()
    fit = m.fit(data, "full", 10)
    x, y = m.arrays(data, "full")
    design = x.reshape(-1, 10)
    response = y.reshape(-1, 2)
    residual = design.T @ (design @ fit.weights - response)
    np.testing.assert_allclose(residual[:4], 0, atol=1e-9)
    np.testing.assert_allclose(residual[4:] + 10 * fit.weights[4:], 0, atol=1e-9)
    for i in (0, 1, 2, 3):
        assert x[:, i, :4].argmax(1).tolist() == [i] * len(data)
        altered = data.copy()
        altered[:, i + 1 :] += 150
        xo, yo = m.arrays(altered, "full")
        assert np.array_equal(x[:, i], xo[:, i])
        assert not np.array_equal(y[:, i], yo[:, i])
