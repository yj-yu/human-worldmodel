"""Check forecasting and grouped refits with independent synthetic reference fits."""

from __future__ import annotations

import json

import pytest

np = pytest.importorskip("numpy")

from human_worldmodel.learning.blood_curve import (
    MARKERS,
    METHODS,
    ORIGINS,
    TIMES,
    BloodCurve,
    LogFit,
    with_baseline,
)
from tools.evidence import blood_curve as study


def sample(n=15):
    return np.random.default_rng(812).lognormal(size=(n, 7, 3)) * [95, 10, 7]


def direct(x, y, test):
    # Independent augmented least squares with an unpenalized intercept.
    mean = x.mean(0)
    sd = x.std(0)
    p = x.shape[1]
    features = np.column_stack((np.ones(len(x)), (x - mean) / sd))
    extra = np.column_stack((np.zeros(p), np.eye(p) * np.sqrt(0.1 * len(x))))
    aug = np.concatenate((features, extra))
    target = np.concatenate((y, np.zeros((p, y.shape[1]))))
    z = np.column_stack((np.ones(len(test)), (test - mean) / sd))
    return z @ np.linalg.lstsq(aug, target, rcond=None)[0]


def test_three_fasting_samples_are_averaged_before_logs():
    data = sample()
    initial = data.copy()
    baseline = with_baseline(data)
    np.testing.assert_allclose(baseline[:, 0], data[:, :3].mean(1))
    np.testing.assert_array_equal(baseline[:, 1:], data[:, 3:])
    np.testing.assert_array_equal(with_baseline(data, baseline="zero"), data[:, 2:])
    baseline[0] *= 2
    np.testing.assert_array_equal(data, initial)
    with pytest.raises(ValueError):
        with_baseline(data, baseline="any")


@pytest.mark.parametrize("origin", ORIGINS)
def test_all_log_level_fits_equal_augmented_regression(origin):
    levels = with_baseline(sample())
    k = TIMES.index(origin) + 1
    train, other = np.log(levels[:-3]), np.log(levels[-3:, :k])
    n = len(train)
    y = train[:, k:].reshape(n, -1)
    fit = BloodCurve.fit(levels[:-3], origin)
    result = fit.predict_log(levels[-3:, :k])
    assert tuple(result) == METHODS
    for key in METHODS:
        if key == "carry":
            expected = np.broadcast_to(other[:, -1:], result[key].shape)
        elif key == "median":
            expected = np.broadcast_to(np.median(y, axis=0), (3, y.shape[1]))
        elif key == "own":
            expected = np.stack(
                [
                    direct(train[:, :k, j], train[:, k:, j], other[:, :, j])
                    for j in range(3)
                ],
                axis=-1,
            )
        elif key == "change":
            x = train[:, 1:k] - train[:, :1]
            t = other[:, 1:k] - other[:, :1]
            a = direct(
                x.reshape(n, -1),
                (train[:, k:] - train[:, :1]).reshape(n, -1),
                t.reshape(3, -1),
            )
            expected = a.reshape(3, -1, 3) + other[:, :1]
        else:
            features = {"joint": list(range(k)), "latest": [k - 1], "fasting": [0]}[key]
            expected = direct(
                train[:, features].reshape(n, -1), y, other[:, features].reshape(3, -1)
            )
        np.testing.assert_allclose(
            result[key], expected.reshape(3, 5 - k, 3), rtol=0, atol=1e-12
        )
        np.testing.assert_allclose(
            np.exp(result[key]), fit.predict(levels[-3:, :k])[key]
        )


@pytest.mark.parametrize("origin", ORIGINS)
def test_no_future_observation_or_constant_channel_is_used(origin):
    k = TIMES.index(origin) + 1
    levels = with_baseline(sample(9))
    row = 2
    before = study.heldout(levels, origin)
    levels[row, k:] *= 100
    after = study.heldout(levels, origin)
    for method in METHODS:
        np.testing.assert_array_equal(before[method][row], after[method][row])
    fit = BloodCurve.fit(levels, origin)
    for bad in (
        levels,
        levels[:, : k - 1],
        levels[:, :k, :2],
        levels[:0, :k],
        levels[0, :k],
    ):
        with pytest.raises(ValueError):
            fit.predict(bad)
    constant = BloodCurve.fit(np.full_like(levels, 25), origin)
    estimates = constant.predict(levels[:, :k])
    for method in METHODS:
        if method not in ("carry", "change"):
            np.testing.assert_allclose(estimates[method], 25)
    np.testing.assert_allclose(estimates["change"][:, 0], levels[:, 0])


def test_prefix_fits_respect_marker_units_and_permutation():
    levels = with_baseline(sample())
    factor = np.array([1 / 18.0156, 3, 7])
    order = [2, 0, 1]
    changed = (levels * factor)[:, :, order]
    for origin in ORIGINS:
        k = TIMES.index(origin) + 1
        a = BloodCurve.fit(levels, origin).predict(levels[:, :k])
        b = BloodCurve.fit(changed, origin).predict(changed[:, :k])
        for name in METHODS:
            np.testing.assert_allclose(
                (a[name] * factor)[:, :, order], b[name], rtol=1e-12
            )


def test_multiplicities_never_share_a_person_across_train_and_test():
    rng = np.random.default_rng(150)
    count = rng.multinomial(21, [1 / 12] * 12, size=13)
    count[0] = [12, 0, 0, 0, 0, 0, 0, 0, 1, 0, 8, 0]
    for kind in ("mean", "zero"):
        levels = with_baseline(sample(12), baseline=kind)
        levels[:, 0, 2] = 4
        expected = [study.expanded_losses(levels, row) for row in count]
        np.testing.assert_allclose(
            study.grouped_losses(levels, count), expected, atol=1e-12, rtol=0
        )
        for bad in (count - 1, count.astype(float), count[:, :2], np.zeros_like(count)):
            with pytest.raises(ValueError):
                study.grouped_losses(levels, bad)


def test_external_glucose_is_frozen_and_uses_insulin_only_as_a_ratio():
    levels = with_baseline(sample(), baseline="zero")
    train, test = levels[:-3], levels[-3:, :, :2]
    a = study.external(train, test)
    expect = study.transfer(train, test[:, :2])
    changed = test.copy()
    changed[:, 2:] *= 3
    changed[:, :, 1] *= 5
    perturbed = study.transfer(train, changed[:, :2])
    for k, v in expect.items():
        np.testing.assert_allclose(v, perturbed[k], rtol=1e-12)
        assert a["methods"][k]["mean"] == pytest.approx(
            np.abs(v - np.log(test[:, 2:, :1])).mean()
        )
    with pytest.raises(ValueError):
        study.transfer(train, test)


@pytest.mark.parametrize("value", [0, -1, np.nan, np.inf])
def test_invalid_panels_and_cutoffs_are_rejected(value):
    a = sample()
    with pytest.raises(ValueError):
        BloodCurve.fit(a)
    with pytest.raises(ValueError):
        BloodCurve.fit(a[:1, 2:])
    with pytest.raises(ValueError):
        BloodCurve.fit(a[:, 2:], 120)
    fit = BloodCurve.fit(a[:, 2:])
    a[-1, 3, 1] = value
    with pytest.raises(ValueError):
        with_baseline(a)
    with pytest.raises(ValueError):
        fit.predict(a[:, 2:4])
    with pytest.raises(ValueError):
        LogFit.fit(np.ones((2, 5)), np.ones((2, 3)), separate=True)


def test_aggregate_check_is_strict_about_labels_counts_and_missing_cells():
    target = {"arm": "mean", "n": 91, "scores": [0.28]}
    assert study.compatible(dict(target, scores=[0.28 + 1e-14]), target)
    for mismatch in (
        {"arm": "median"},
        {"n": 91.0},
        {"scores": []},
        {"scores": [0.28001]},
        {"scores": [float("nan")]},
        {"other": None},
    ):
        assert not study.compatible(target | mismatch, target)


def test_aggregate_reproduction_and_scope():
    results = json.loads(study.OUTPUT.read_text())
    assert results["markers"] == list(MARKERS)
    assert results["plan"] == study.PLAN
    assert results["penalty"] == 0.1
    assert results["sensitivity"]["refits"] == 5000
    held = results["held_out"]["mean"]["30"]
    assert held["n"] == 91
    primary = results["sensitivity"]["contrasts"]["joint_minus_own"]
    assert primary["better"] + primary["worse"] + primary["ties"] == held["n"]
    assert primary["delta"] == pytest.approx(
        held["methods"]["joint"]["mean"] - held["methods"]["own"]["mean"]
    )
    assert primary["percentile_95"][0] < 0 < primary["percentile_95"][1]
    assert results["external_glucose"]["n"] == 57
    assert results["external_glucose"]["joint_minus_own"]["delta"] > 0
    assert results["posthoc_source_glucose"]["joint_minus_own"]["delta"] < 0
    for cohort in results["held_out"].values():
        for origin, table in cohort.items():
            assert table["times"] == [x for x in TIMES if x > int(origin)]
            for row in table["methods"].values():
                values = np.array(row["log_mae"])
                assert abs(row["mean"] - values.mean()) < 1e-12
                assert values.shape == (len(table["times"]), len(MARKERS))
                assert np.isfinite(values).all()
