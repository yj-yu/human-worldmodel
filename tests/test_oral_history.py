"""Group reporting, information boundaries and independent numerical checks."""

import json

import numpy as np
import pytest

from tools.evidence import oral_history as h
from tools.evidence import oral_history_audit as audit


def random_visits():
    rng = np.random.default_rng(87321)
    subject = rng.normal(0, 0.52, (12, 1, 12))
    return 5 + subject + rng.normal(0, 0.46, (12, 3, 12))


def equal_predictions(a, b):
    (w, first), (v, second) = a, b
    assert v == w and second.keys() == first.keys()
    for k in first:
        np.testing.assert_array_equal(first[k], second[k])


def test_changing_any_held_outcome_leaves_all_predictions_and_weights_untouched():
    y = random_visits()
    for i in range(12):
        for j in range(3):
            alternative = y.copy()
            alternative[i, j] = np.arange(12) * 200 - 30
            equal_predictions(h.visit_fold(y, j, i), h.visit_fold(alternative, j, i))
        for name, (a, b, c) in h.CONTRASTS.items():
            assert len({a, b, c}) == 3
            for omit in (a, b):
                alternative = y.copy()
                alternative[i, h.ARMS.index(omit)] = np.arange(12) * 200 - 30
                equal_predictions(h.held_contrast(y, name, i), h.held_contrast(alternative, name, i))


def test_known_transfer_slope_clipping_and_flat_calibration():
    y = np.empty((12, 3, 12))
    u = np.arange(12) - 5.5
    center = np.arange(1, 13) * 0.25
    for slope in (-2, 0.25, 1.7):
        y[:, 0] = 11 + u[:, None]
        y[:, 1] = 14 + u[:, None]
        y[:, 2] = 16 + center + slope * u[:, None]
        for j in range(12):
            w, batch = h.visit_fold(y, 2, j)
            assert w == pytest.approx(np.clip(slope, 0, 1))
            if slope == 0.25:
                np.testing.assert_allclose(batch["learned"][j], y[j, 2])
        # Centered differences vary by (slope - 1) x calibration.
        for k in h.CONTRASTS:
            w, _ = h.held_contrast(y, k, 4)
            assert w == pytest.approx(np.clip(slope - 1, -1, 1))
    y.fill(4.0)
    summary = h.analyze(y)
    row = summary["histories"]["BE"]
    assert row["weight"] == [0] * 3 and not row["calibration_gain"]
    assert row["comparison"]["mean"]["ties"] == 12
    assert row["matching"]["pair_ties"] == 66
    assert row["matching"]["mean_rank"] == 6.5
    for r in summary["contrasts"].values():
        assert not r["contrast_gain"] and r["weight"] == [0] * 3
        assert set(r["sign_matches"].values()) == {12}


def test_known_scale_and_the_undefined_center_rule():
    y = random_visits()
    fitted = h.Calibration.fit(y, h.K)
    pred = fitted.predict(2 * fitted.sources)
    np.testing.assert_allclose(pred["scale"], fitted.target * 2)
    measurements = np.ones((3, 12))
    measurements[1] = np.arange(12) + 1
    nonpositive = measurements.copy()
    nonpositive[0, 0] = -11
    nonpositive[2, 1] = -12
    ts = h.time_error(measurements, nonpositive)
    assert ts == dict(negative_predictions=2, nonpositive_sums=2, available=1, undefined=2, mae_min=None)
    assert h.time_error(measurements, 3 * measurements)["mae_min"] == pytest.approx(0)
    with pytest.raises(ValueError):
        h.analyze(y[:11])
    with pytest.raises(ValueError):
        fitted.predict(y[1])
    y[1, 2, 1] = np.nan
    with pytest.raises(ValueError):
        h.analyze(y)


def test_person_order_invariance_including_swaps_and_matched_resamples():
    y = random_visits()
    g = np.random.default_rng(3)
    p = g.permutation(12)
    idx = g.integers(0, 12, size=(700, 12))
    shifted = np.argsort(p)[idx]
    for fn, tasks in [(h.reconstruct, range(3)), (h.contrast, h.CONTRASTS)]:
        for task in tasks:
            first = fn(y, task, idx)
            second = fn(y[p], task, shifted)
            assert h.clean(first) == h.clean(second)


def test_independent_predictions_lstsq_swaps_losses_and_participant_bootstrap():
    y = random_visits()
    report = h.clean(h.analyze(y))
    audit.check(report, y)


def test_no_participant_rows_and_aggregate_gates_follow_prior_design():
    d = json.loads(h.OUTPUT.read_text())
    assert d["plan"] == "0a05c2ce950dd15a55a8c1c20fc0088990f9b0a7"
    assert d["primary"] == "BE" and d["points"] == 432
    assert set(d["histories"]) == set(h.ARMS)
    assert set(d["contrasts"]) == set(h.CONTRASTS)
    for row in d["histories"].values():
        assert row["folds"] == 12
        assert set(row["mae"]) == set(h.METHODS)
        assert row["mae"]["copy"] < row["mae"]["learned"] < row["mae"]["mean"]
        assert row["calibration_gain"] and not row["learned_gain"]
        assert len(row["observed_mean"]) == 12
        for k, model in row["mean_prediction"].items():
            assert len(model) == 12 and all(isinstance(v, (float, int)) for v in model)
            # Across-person means can conceal large participant-level error.
            if k in ("transfer", "mean"):
                np.testing.assert_allclose(model, row["observed_mean"], atol=1e-9)
            scores = row["center"][k]
            assert scores["available"] == 12 and scores["negative_predictions"] == scores["undefined"] == 0
        compare = row["comparison"]["mean"]
        assert compare["improved"] >= 7
        assert compare["delta"] == pytest.approx(row["mae"]["learned"] - row["mae"]["mean"])
    primary = d["histories"]["BE"]
    assert primary["comparison"]["mean"]["improved"] == 10
    assert primary["mae"]["learned"] == pytest.approx(0.6701398864)
    assert primary["mae"]["copy"] == pytest.approx(0.5309672071)
    matched = primary["matching"]
    assert matched["mismatches"] == 132 and matched["pairs"] == 66 and matched["pair_wins"] == 52
    assert matched["pair_gap"] == pytest.approx(-0.5443454044)
    assert len(primary["omit_one_mean_deltas_sorted"]) == 12
    for name, row in d["contrasts"].items():
        assert row["calibration"] not in row["held"]
        assert row["comparison"]["mean"]["improved"] == 4 and not row["contrast_gain"]
        assert row["mae"]["learned"] > row["mae"]["mean"] > row["mae"]["zero"]
        assert row["sign_matches"] == dict(learned=6, mean=7, zero=0)
