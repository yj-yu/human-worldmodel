"""Disjoint calibration uses complete peers, never the subject's late assay."""

from __future__ import annotations

import json
from itertools import combinations

import pytest

np = pytest.importorskip("numpy")

from human_worldmodel.learning.blood_response import METHODS, Response, changes
from human_worldmodel.learning.blood_transfer import ErrorMoments, recalibrate
from tools.evidence import blood_transfer as study


def panels(n=6):
    rng = np.random.default_rng(5178)
    train = np.exp(rng.normal(1, 0.4, (17, 3, 2)))
    target = np.exp(rng.normal(1.5, 0.6, (n, 3, 2)))
    return train, target


def test_offsets_reproduce_simple_controls_and_exclude_person():
    train, target = panels()
    fit = Response.fit(train)
    x, y = changes(target)
    predictions = recalibrate(fit, target[1:], target[0, :2])
    np.testing.assert_allclose(predictions["common"], y[1:].mean(axis=0))
    np.testing.assert_allclose(
        predictions["carry"], x[0] + (y[1:] - x[1:]).mean(axis=0)
    )
    progress = study.all_others(fit, target)
    target[0, 2, 1] *= 7
    changed = study.all_others(fit, target)
    for key in progress:
        np.testing.assert_array_equal(progress[key][0], changed[key][0])
        assert not np.allclose(progress[key][1:], changed[key][1:])
        if key in predictions:
            np.testing.assert_array_equal(progress[key][0], predictions[key])
    with pytest.raises(ValueError, match="only"):
        recalibrate(fit, target[1:], target[0])


@pytest.mark.parametrize("fraction", [0, 0.33, 0.5, 1])
def test_formula_equals_explicit_forecasts_for_every_disjoint_subset(fraction):
    train, target = panels()
    source = Response.fit(train)
    x, y = changes(target)
    errors = {k: f - y for k, f in source.predict_log(x).items()}
    n = len(target)
    for k in range(1, n):
        loss = {method: [] for method in METHODS}
        for i in range(n):
            for batch in combinations([j for j in range(n) if j != i], k):
                row = recalibrate(source, target[list(batch)], target[i, :2], fraction)
                for method in METHODS:
                    loss[method].append((row[method] - y[i]) ** 2)
        for method, values in loss.items():
            direct = np.mean(values, axis=0)
            d = errors[method]
            formula = ErrorMoments.from_errors(d).expected_loss(k, fraction)
            np.testing.assert_allclose(direct, formula, rtol=1e-12)
            np.testing.assert_allclose(direct, study.enumerate_loss(d, k, fraction))


def test_reference_cost_and_constant_shift():
    m = ErrorMoments.from_errors([[3.0, 1], [3.0, 3], [3.0, 5]])
    for k in [1, 2]:
        np.testing.assert_allclose(m.expected_loss(k), [0, 4 * (1 + 1 / k)])
        np.testing.assert_allclose(m.expected_loss(k, 0), [9, 35 / 3])
    for k in [None, 0, -1, 3, 2.5, True]:
        with pytest.raises(ValueError, match="Reference count"):
            m.expected_loss(k)
    for fraction in [-0.01, 1.1, np.nan, None]:
        with pytest.raises(ValueError, match="fraction"):
            m.expected_loss(1, fraction)
    for empty in [[], [1, 2], [[], []], [[1]], [[1], [np.nan]]]:
        with pytest.raises(ValueError, match="finite"):
            ErrorMoments.from_errors(empty)
    train, target = panels()
    fit = Response.fit(train)
    with pytest.raises(ValueError, match="at least one"):
        recalibrate(fit, target[:0], target[0, :2])
    with pytest.raises(ValueError, match="finite"):
        recalibrate(fit, target[1:], target[0, :2] * 0)


def test_independent_unit_conversions_and_row_order_cancel_in_all_contrasts():
    train, panel = panels(11)
    a = study.route(train, panel)
    b = study.route(
        train[::-1] * [18.0156, 1 / 6], np.roll(panel, 2, axis=0) * [0.001, 37]
    )
    assert study.previous.rounded(a) == study.previous.rounded(b)
    with pytest.raises(ValueError, match="small"):
        study.route(train, panel, verify_all=True)


def test_saved_results_are_aggregate_and_preserve_adverse_comparisons():
    saved = json.loads(study.OUTPUT.read_bytes())
    assert saved["plan"] == study.PLAN
    assert saved["k"] == 8
    assert saved["score_order"] == ["joint", "glucose", "insulin"]
    routes = saved["routes"]
    assert len(routes) == 6
    original = json.loads(study.previous.OUTPUT.read_bytes())["transfer"]
    for method in METHODS:
        assert (
            routes["sugar_to_isaksen"]["mae"]["frozen"][method][0]
            == original["joint"]["mae"][method]
        )
    for name, r in routes.items():
        assert set(r) == {
            "source_n",
            "target_n",
            "mse",
            "change",
            "errors",
            "omit_one_range",
            "mae",
        }
        n = r["target_n"]
        for key, values in r["errors"].items():
            assert set(values) == {"bias", "variance"}
            moment = ErrorMoments(
                n, np.array(values["bias"]), np.array(values["variance"])
            )
            for group, fraction in saved["fractions"].items():
                loss = moment.expected_loss(8, fraction)
                np.testing.assert_allclose(
                    r["mse"][group][key], [loss.mean(), *loss], atol=3e-10
                )
        for v in r["mae"]["vs"].values():
            assert max(np.add(v["better"], v["ties"])) <= n
        delta = r["change"]["local_common"]
        if name == "sugar_to_isaksen":
            assert n == 57 and max(delta) < 0
            assert r["omit_one_range"]["local_common"][1][0] < 0
            assert r["change"]["local_carry"][1] > 0
        elif name == "isaksen_to_sugar":
            assert n == 93 and delta[1] < 0 < delta[2]
            low, high = r["omit_one_range"]["local_common"]
            assert low[0] < 0 < high[0]
        else:
            assert n == 10 and min(delta) > 0
