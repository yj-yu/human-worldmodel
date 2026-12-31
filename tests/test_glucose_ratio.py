"""Synthetic and aggregate checks only. The original figures are not shipped."""

import json
from pathlib import Path

import numpy as np
import pytest

from tools.evidence import glucose_ratio as model
from tools.evidence import glucose_ratio_source as source
from tools.evidence import glucose_ratio_study as study


def test_transform_tick_spacing():
    g, _ = source.units(np.column_stack((source.X, np.zeros(len(source.X)))))
    np.testing.assert_allclose(g, 18.0156 * 3 * np.arange(len(g)), atol=0.97)
    _, y = source.units(np.column_stack((np.ones(len(source.Y)) * 309, source.Y)))
    np.testing.assert_allclose(y, 500 * np.arange(len(y)), atol=2.2)
    assert source.units(np.array([342.0, 1347.0]))[1] == 0


def test_conditional_ridge_uses_one_observed_value():
    rng = np.random.default_rng(1102)
    g = rng.uniform(90, 211, (34, 5))
    fit = model.train(g)
    inputs = np.array([80.0, 130.0, 200.0, 260.0])
    summary = fit.predict(inputs)
    np.testing.assert_array_equal(summary[:, 2], inputs)
    x = g[:, 2]
    avg, sd = x.mean(), x.std()
    design = np.vstack(
        [
            np.column_stack([np.ones(len(x)), (x - avg) / sd]),
            [0.0, np.sqrt(0.1 * len(g))],
        ]
    )
    targets = np.vstack((g, np.zeros(5)))
    coefficients = np.linalg.lstsq(design, targets, rcond=None)[0]
    alt = coefficients[0] + coefficients[1] * (inputs[:, None] - avg) / sd
    np.testing.assert_allclose(summary[:, model.HIDDEN], alt[:, model.HIDDEN])
    assert np.all(
        fit.expected(inputs, 4) + 1e-8 >= model.s.mass(np.maximum(0, summary))
    )
    with pytest.raises(ValueError):
        fit.predict([-5])
    with pytest.raises(ValueError):
        model.train(np.ones((11, 5)))


def test_held_out_target_never_sets_its_multiplier():
    rng = np.random.default_rng(809)
    g = rng.uniform(2, 19, (3, 11))
    y = rng.uniform(1, 6, g.shape)
    g[:, 0] = 0
    p = model.gain_prediction(g, y)
    for j in range(g.shape[1]):
        altered = y.copy()
        altered[:, j] = 1e9
        np.testing.assert_allclose(p[:, j], model.gain_prediction(g, altered)[:, j])
        for a, b, c in zip(g, y, p, strict=True):
            assert c[j] == pytest.approx(a[j] * study_direct(a, b, j))
    assert not model.gain_prediction(np.zeros_like(g), y).any()
    with pytest.raises(ValueError):
        model.gain_prediction(g, y, np.zeros((11, 11)))
    flags = np.eye(11, dtype=bool)
    flags[1:5, 1:5] = True
    altered = y.copy()
    altered[:, 1:5] = 7e8
    np.testing.assert_allclose(
        model.gain_prediction(g, y, flags)[:, 1:5],
        model.gain_prediction(g, altered, flags)[:, 1:5],
    )


def study_direct(x, y, j):
    a, b = np.delete(x, j), np.delete(y, j)
    slopes = np.unique(np.r_[0.0, b[a > 0] / a[a > 0]])
    return min(slopes, key=lambda c: abs(c * a - b).sum())


def test_multiple_equal_inputs_and_tied_predictions():
    g = np.arange(5, dtype=float)
    assert model.gain_prediction(np.ones(5), g)[1] == 2
    r = [4.0, 4.0, 4.0, 4.0, 4.0]
    assert model.gain_prediction(np.array(r), np.array(r))[1] == 4.0
    x = np.array([1, 2, 2, 3, 4, 5])
    y = np.array([2, 8, 6, 5, 4, 6])
    assert model.monotone(x, y, 0) == 2.0
    assert model.monotone(x, y, 2) == 5.75
    assert model.monotone(x, y, 7) == 6
    assert model.nearest(np.arange(6), np.arange(6), 2.5) == 2.5


def test_aggregate_ratio_and_duplicate_diagnostic():
    a = json.loads(study.OUTPUT.read_text())
    b = json.loads(
        Path(study.OUTPUT).with_name("glucose_ratio_sensitivity.json").read_text()
    )
    assert a["plan"] == study.PLAN and a["source"] == source.SOURCE
    assert a["resolution"]["components"] == b["simpleN"]
    assert (
        sum((i + 1) * n for i, n in enumerate(a["resolution"]["byCount"]))
        == a["visible"]["n"]
        == 42
    )
    for key in ("visible", "isolated"):
        v = a[key]
        for z in v["scores"].values():
            assert z["better"] + z["worse"] + z["tied"] == v["n"]
            assert z["change"] == pytest.approx(
                z["mae"] - v["scores"]["constant"]["mae"], abs=1.1e-5
            )
    assert a["criterion"]
    assert a["checks"]["jitter"]["better"] == 2000
    assert a["checks"]["duplicatesHeldTogether"]["span"][-1] > 0
    assert a["checks"]["duplicates"]["span"][-1] < 0
    assert b["omissionMgDl"]["20"]["renal"] > b["omissionMgDl"]["20"]["constant"]
