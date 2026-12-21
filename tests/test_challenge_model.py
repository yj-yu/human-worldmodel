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
