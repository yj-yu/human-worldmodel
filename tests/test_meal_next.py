"""One-step forecasts, on-device updating and participant-held-out calibration."""

import json
from hashlib import sha256

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import meal_next_data as data
from tools.evidence import meal_next_fit as fit
from tools.evidence import meal_next_model as m
from tools.evidence import meal_next_score as score


def toy(n=30):
    rng = np.random.default_rng(3487)
    days = np.clip(115 + rng.normal(0, 18, (n, 95)), 25, 500)
    days[:, 8:12] = np.nan
    values = rng.uniform(70, 165, (n, 7))
    offset = values[:, :6] - 3
    offset[0] = np.nan
    return data.Meals(np.arange(n) % 12, m.summarize(days), values, offset), days


def design(a, b, c, ref):
    return np.clip([(c - b) / 20, (b - a) / 20, (c - ref) / 40], -3, 3)


def solve(x, y, mass, ridge, prior):
    """Augmented observations and least squares, without normal equations."""
    penalty = np.sqrt(ridge)
    features = np.vstack((np.sqrt(mass)[:, None] * x, np.eye(3) * penalty))
    labels = np.r_[np.sqrt(mass) * y, penalty * np.asarray(prior)]
    return np.linalg.lstsq(features, labels, rcond=None)[0]


def test_population_and_local_ridge_match_independent_augmented_solves():
    panel, days = toy()
    population = fit.train(panel)
    x, y, weights = [], [], []
    n = len(set(panel.ids))
    for who, row, series in zip(panel.ids, days, panel.levels, strict=True):
        for offset in range(4):
            a, b, c, d = series[offset : offset + 4]
            x.append(design(a, b, c, np.nanmedian(row)))
            y.append(np.clip((d - c) / 20, -3, 3))
            weights.append(1 / (4 * n * np.sum(panel.ids == who)))
    ref = solve(x, y, np.asarray(weights), 0.05, np.zeros(3))
    np.testing.assert_allclose(population, ref, atol=6e-11, rtol=0)
    local = panel.past.adapt(population)
    for row, v, count in zip(days, local, panel.past.count, strict=True):
        xx, yy = [], []
        for start in range(92):
            a, b, c, d = row[start : start + 4]
            if np.isnan([a, b, c, d]).any():
                continue
            xx.append(design(a, b, c, np.nanmedian(row)))
            yy.append(np.clip((d - c) / 20, -3, 3))
        assert count == len(xx) == 85
        expected = solve(xx, yy, np.full(len(yy), 1 / len(yy)), 0.1, population)
        np.testing.assert_allclose(v, expected, atol=1e-12)


def test_earlier_day_gaps_and_time_bounds_are_respected():
    points = [(t, 105.0) for t in range(-1440, 0, 5)]
    base, day = data.profile(points)
    assert base == 105 and (day == 105).all()
    assert data.profile(points[:12] + points[-3:]) is None
    with pytest.raises(ValueError):
        data.profile(points + [(0, 490.0)])
    fragmented = day.copy()
    fragmented[4::5] = np.nan
    assert np.isfinite(fragmented).sum() == 76
    with pytest.raises(ValueError, match="windows"):
        m.summarize([fragmented])
    trace = np.array([[t, t / 2] for t in range(1, 121)])
    native = data.readings(trace, 95)
    np.testing.assert_array_equal(native, 95 + np.arange(30, 121, 15) / 2)
    np.testing.assert_array_equal(data.readings(trace, 95, 5), native[:-1] - 2.5)
    missing = trace[(trace[:, 0] <= 40) | (trace[:, 0] > 45)]
    assert data.readings(missing, 95) is None
    assert data.readings(missing, 95, 5) is not None


def test_observations_only_affect_later_issues():
    panel, _ = toy()
    pooled = fit.train(panel)
    first = m.predict(panel.past, panel.previous, pooled)
    recursive = m.recursive(panel.past, panel.previous[:, 0], pooled)
    np.testing.assert_allclose(recursive[:, 0], first["local"][:, 0])
    for j in range(4):
        other, _ = toy()
        other.levels[:, j + 3 :] += 32
        live = m.predict(other.past, other.previous, pooled)
        for k in m.METHODS:
            np.testing.assert_array_equal(live[k][:, : j + 1], first[k][:, : j + 1])
        np.testing.assert_array_equal(
            m.recursive(other.past, other.previous[:, 0], pooled), recursive
        )
        if j < 3:
            np.testing.assert_allclose(
                live["hold"][:, j + 1] - first["hold"][:, j + 1], 32
            )


def test_other_people_control_excludes_all_rows_from_recipient():
    panel, _ = toy()
    pooled = fit.train(panel)
    recipient = panel.ids == 0
    expected = score.others(panel, pooled)
    panel.past.rhs[recipient] += 8
    changed = score.others(panel, pooled)
    np.testing.assert_allclose(expected[recipient], changed[recipient], atol=1e-10)
    assert not np.allclose(expected[~recipient], changed[~recipient])


def test_rotation_weights_bands_and_held_out_labels():
    panel, _ = toy()
    seen = np.zeros(len(panel.ids), dtype=int)
    for train, cal, test in fit.path.splits(panel.ids):
        assert not set(panel.ids[train]) & set(panel.ids[cal])
        assert not set(panel.ids[test]) & set(panel.ids[train | cal])
        seen += test
    assert np.all(seen == 1)
    _, result = fit.develop(panel)
    assert result["all"]["series"] == 30 and result["earlier"]["series"] == 29
    np.testing.assert_allclose(
        result["all"]["methods"]["hold"]["mae"],
        np.mean(
            [
                np.mean(abs(np.diff(panel.levels[panel.ids == p, 2:], axis=-1)))
                for p in np.unique(panel.ids)
            ]
        ),
    )
    pred = {k: np.zeros((11, 4)) for k in m.METHODS}
    y = np.zeros((11, 4))
    y[:10] = 2
    y[10] = 10
    # The last person has half of the mass despite having a single meal.
    radii = m.calibrate(np.r_[np.zeros(10), 1], pred, y, np.ones(11))
    assert set(radii.values()) == {10}
    stats = score.values(
        np.arange(2),
        np.array([[108], [95]]),
        np.full((2, 1), 100),
        np.full((2, 1), 100),
        np.array([6, 5]),
    )
    assert stats["coverage"].tolist() == [0.0, 1.0]
    assert stats["interval_score"].tolist() == [52.0, 10.0]
    assert stats["direction_error"].tolist() == [1.0, 0.0]


def test_person_held_out_study_is_reproducible_and_aggregate_only():
    assert (
        sha256(m.FIT.read_bytes()).hexdigest()
        == "93013dec4558fbca7704b55c1f871a5e825f5235324d0323e6b79c0d1549fc22"
    )
    assert (
        sha256(m.DEV.read_bytes()).hexdigest()
        == "6f84074ba58d131730c81cf840cd7f793935f3060acadfb18484be227b3c3726"
    )
    saved = json.loads(m.FIT.read_bytes())
    dev = json.loads(m.DEV.read_bytes())
    assert set(saved) == set(m.SPEC) | {
        "pooled",
        "factor",
        "people",
        "meals",
        "manifest",
    }
    assert all(saved[k] == dev[k] == v for k, v in m.SPEC.items())
    assert len(saved["pooled"]) == 3 and set(saved["factor"]) == set(m.METHODS)
    assert (saved["people"], saved["meals"], dev["all"]["forecasts"]) == (58, 578, 2312)
    assert dev["flow"]["matched_shift"] == 566
    assert dev["all"]["paired"]["local_vs_pooled"]["mae"]["interval"][1] > 0
