"""Check the sequential prediction sets without using any participant files."""

from __future__ import annotations

import json
import math

import pytest

np = pytest.importorskip("numpy")

from human_worldmodel.learning.blood_bands import (
    BLOCKS,
    METHODS,
    ORIGINS,
    SCOPES,
    SLOTS,
    BloodBands,
    block,
    radii,
    rank,
    residuals,
)
from tools.evidence import blood_bands as study
from tools.evidence.check_blood_bands import independent


def panel(n=40):
    return np.random.default_rng(8206).lognormal(size=(n, 5, 3)) * [110, 13, 9]


def test_complete_prediction_schedule_and_finite_calibration_ranks():
    assert len(SLOTS) == len(set(SLOTS)) == 18
    assert [len(SLOTS[w]) for w in BLOCKS] == [9, 6, 3]
    assert all(o < t for o, t, _ in SLOTS)
    for origin in ORIGINS:
        assert all(t[0] == origin for t in SLOTS[block(origin)])
    assert [rank(n) for n in (4, 5, 6, 10, 30, 31)] == [4, 5, 6, 9, 25, 26]
    for n in (3, 4.5, True):
        with pytest.raises(ValueError):
            rank(n)
    with pytest.raises(ValueError):
        block(120)


def test_order_statistic_ties_plus_an_extreme_value():
    scale = np.arange(1, 19, dtype=float) * np.ones((len(METHODS), 1))
    err = np.zeros((9, len(METHODS), len(SLOTS)))
    err[:, :, 0] = np.array([1, 2, 2, 3, 3, 3, 4, 4, 1000])[:, None]
    err[:, :, 9] = 70
    r = radii(scale, err)
    np.testing.assert_array_equal(r[:, 0, 0], 4)
    np.testing.assert_array_equal(r[:, 0, 1], 0)
    np.testing.assert_array_equal(r[:, 1, 1], 8)
    np.testing.assert_array_equal(r[:, 1, 9], 70)
    np.testing.assert_array_equal(r[:, 1, -1], 0)
    np.testing.assert_array_equal(r[:, 2], 7 * scale)
    # The large errors fall on different people. Taking a max after a
    # quantile would drop both, instead of retaining the second largest.
    err[0, :, 9] = 250
    changed = radii(scale, err)
    np.testing.assert_array_equal(changed[:, :2], r[:, :2])
    np.testing.assert_array_equal(changed[:, 2], 25 * scale)
    for wrong in (err[:3], err[:, :, :2], -err, np.full_like(err, np.nan)):
        with pytest.raises(ValueError):
            radii(scale, wrong)
    with pytest.raises(ValueError):
        radii(scale * 0, err)


def test_update_never_conditions_on_later_draws_or_calibration_while_fitting():
    train, cal, test = np.split(panel(), [21, 37])
    fitted = BloodBands.fit(train, cal)
    alternative = BloodBands.fit(train, cal * 3)
    np.testing.assert_array_equal(fitted.scale, alternative.scale)
    assert not np.allclose(fitted.radius, alternative.radius)
    assert np.all(np.diff(fitted.radius, axis=1) >= 0)
    for i, origin in enumerate(ORIGINS, 2):
        changed = test.copy()
        changed[:, i:] *= 100
        for k, name in enumerate(METHODS):
            for s, scope in enumerate(SCOPES):
                args = {"scope": scope, "method": name}
                a, low, high = fitted.predict_log(test[:, :i], origin, **args)
                b = alternative.predict_log(test[:, :i], origin, **args)
                np.testing.assert_array_equal(a, b[0])
                for x, y in zip(
                    (a, low, high),
                    fitted.predict_log(changed[:, :i], origin, **args),
                    strict=True,
                ):
                    np.testing.assert_array_equal(x, y)
                assert a.shape == (len(test), 5 - i, 3)
                assert np.all((low <= a) & (a <= high))
                np.testing.assert_allclose(
                    (high[0] - low[0]).ravel(), 2 * fitted.radius[k, s, block(origin)]
                )
        with pytest.raises(ValueError):
            fitted.predict_log(test[:, : i + 1], origin)
    for args in ({"scope": "reveal"}, {"method": "zero"}):
        with pytest.raises(ValueError):
            fitted.predict_log(test[:, :2], 30, **args)
    with pytest.raises(ValueError):
        residuals(fitted.models[::-1], test)


def test_constant_panel_can_have_zero_width_and_full_coverage():
    data = np.ones((18, 5, 3))
    f = BloodBands.fit(data[:9], data[9:16])
    np.testing.assert_array_equal(f.radius, 0)
    np.testing.assert_array_equal(f.scale, 1e-6)
    hits, widths = study.replay(data, study.orders(18, 2), train=11)
    assert hits.all()
    result = study.summary(hits[:, :, 0, 0], widths[:, :, 0, 0])
    assert result["first_miss"] == [0, 0, 0]
    assert result["upper_over_lower"] == result["series_coverage"] == 1


def test_cyclic_sampling_and_separate_reference_calculation():
    rows = panel(91)
    order = study.orders(len(rows), 1)[0]
    fit, cal, held = next(study.folds(order))
    assert len(fit) == 60 and len(cal) == 30 and held == order[0]
    assert not set(fit) & set(cal)
    assert held not in set(fit) | set(cal)
    for role in [0, 1, 2]:
        selections = [np.atleast_1d(x[role]) for x in study.folds(order)]
        assert np.all(np.bincount(np.concatenate(selections)) == [60, 30, 1][role])
    for wrong in ([0] * 91, order[:62]):
        with pytest.raises(ValueError):
            list(study.folds(wrong))
    example = study.example(rows)
    assert example.n_calibration == 31
    actual = BloodBands.fit(rows[fit], rows[cal])
    reference, reference_widths = independent(np.log(rows[np.r_[fit, cal, held]]))
    test = residuals(actual.models, rows[[held]])[0]
    np.testing.assert_array_equal(test[:, None, :] <= actual.radius, reference)
    np.testing.assert_allclose(actual.radius * 2, reference_widths, atol=1e-11)


def test_published_series_denominators_misses_and_paired_changes():
    data = json.loads(study.OUTPUT.read_text())
    assert data["plan"] == study.PLAN
    assert data["people"] == 91 and data["permutations"] == 24
    assert data["rank"] == rank(data["calibrate"]) == 25
    for analysis in data["baseline"].values():
        joint = analysis["methods"]["joint"]
        for report in analysis["methods"].values():
            assert list(report) == list(SCOPES)
            for row in report.values():
                assert row["people"] == 91
                assert len(row["slot_coverage"]) == 18
                assert row["point_coverage"] == pytest.approx(
                    np.mean(row["slot_coverage"])
                )
                assert row["series_coverage"] + sum(row["first_miss"]) == pytest.approx(
                    1
                )
                assert row["upper_over_lower"] == pytest.approx(
                    math.exp(row["log_width"])
                )
                assert min(row["visit_coverage"]) >= row["series_coverage"] - 1e-12
            for key in ("series_coverage", "point_coverage", "log_width"):
                assert (
                    report["point"][key]
                    <= report["visit"][key]
                    <= report["series"][key]
                )
        for scope in SCOPES:
            sub = [g[scope] for g in analysis["joint_by_filtration"].values()]
            for key in ("series_coverage", "point_coverage", "log_width"):
                assert joint[scope][key] == pytest.approx(
                    sum(r[key] * r["people"] for r in sub) / 91
                )
        delta = analysis["joint_series_minus"]["joint_point"]["coverage_difference"]
        assert delta == pytest.approx(
            joint["series"]["series_coverage"] - joint["point"]["series_coverage"]
        )
    primary = data["baseline"]["mean"]["methods"]["joint"]
    assert primary["point"]["series_coverage"] == pytest.approx(0.20833, abs=1e-5)
    assert primary["series"]["series_coverage"] == pytest.approx(0.80952, abs=1e-5)
