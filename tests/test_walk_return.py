"""Synthetic timing, information-boundary and mixture checks for post-walk return."""

from collections import Counter
import json

import numpy as np
import pytest

from tools.evidence import walk_return as study
from tools.evidence import walk_return_data as source
from tools.evidence import walk_return_bound as curve


def record():
    clock = np.arange(0, 398, 2.0)
    signals = np.zeros((len(clock), 4))
    signals[:, 0] = clock
    signals[:, 2:] = [68, 4.4]
    signals[(clock > 60) & (clock <= 260), 1:] = [110, 102, 15.0]
    signals[(clock > 260) & (clock <= 336), 2:] = [85, 7.0]
    marks = [None] * len(clock)
    marks[30] = source.marker("IIzqvel1.2")
    marks[63] = source.marker("Marker")
    marks[130] = source.marker("f_izqv1,2")
    return signals, marks


def test_markers_do_not_link_different_sides_or_bridge_specific_unknowns_or_clock_resets():
    x, tags = record()
    history = Counter()
    events = list(source.extract(0, x, tags, history))
    assert len(events) == 1 and events[0].cadence_ok
    # The interval ending at 336 contributes only the second after 335.
    overlap = [(85 + 28 * 68) / 29, (7 + 28 * 4.4) / 29]
    np.testing.assert_allclose(events[0].means, [[68, 4.4], [102, 15], [85, 7], overlap, [68, 4.4]])
    assert history["120_eligible"] == 1
    assert source.marker("end 1.5 km/h Right")[1] == source.marker("begin 1.5 km/h Right")[1]
    assert source.marker("fincomun 3.5kmh")[1] == source.marker("inicio comun")[1]
    for index, name in [(130, "fdervel1.2"), (130, "fizqvel2.1"), (31, "unrecognized"), (130, "")]:
        changed = tags.copy()
        changed[index] = source.marker(name)
        assert not list(source.extract(0, x, changed, Counter()))
    cut = x.copy()
    cut[50:, 0] -= 40
    assert not list(source.extract(0, cut, tags, Counter()))
    more = tags.copy()
    more[170] = source.marker("new episode")
    [short] = source.extract(0, x, more, Counter())
    assert len(short.means) == 3
    x[151:169, 1] = np.nan
    [missing] = source.extract(0, x, tags, Counter())
    assert not missing.cadence_ok
    np.testing.assert_array_equal(events[0].means, missing.means)


def test_joint_interval_support_excludes_ties_future_samples_and_long_intervals():
    x = np.array(
        [
            [2, 0, 50, 5],
            [10, 0, 100, 6],
            [15, 0, 70, 8],
            [15, 0, 200, 50],
            [24, 0, 75, 10],
            [26, 0, 220, 26],
        ],
        float,
    )
    mean, equal, moving = source.window(x, 5, 25)
    np.testing.assert_allclose(mean, (5 * x[1, 2:] + 5 * x[2, 2:] + 9 * x[4, 2:]) / 19)
    np.testing.assert_allclose(equal, x[[1, 2, 4], 2:].mean(0))
    assert moving == 0
    x[-1, 2] = np.nan
    assert np.array_equal(mean, source.window(x, 5, 25)[0])
    x[4, 3] = np.nan
    assert source.window(x, 5, 25) is None
    assert source.window(np.array([[0, 1, 70, 4], [18, 1, 190, 12], [20, 0, 40, 9]], float), 0, 20) is None


def test_fit_weights_codes_then_excursion_and_ignores_negative_excursions():
    groups = np.array([0] * 10 + [1, 2])
    w = study.weights(groups)
    np.testing.assert_allclose(np.bincount(groups, weights=w), np.ones(3) / 3)
    train = np.array(
        [[[65, 3], [85, 13], [83, 12]]] * 10
        + [[[65, 3], [95, 23], [74, 7]], [[95, 13], [65, 3], [250, 150]]],
        float,
    )
    model = study.fit(train, w)
    np.testing.assert_allclose(model["separate"], [0.3, 0.2])
    np.testing.assert_allclose(model["shared"], [0.2, 0.2])
    assert study.quantile(np.array([5.0, 1.0]), np.ones(2)) == 1
    reversed_ = study.predict(train[-1:, :2], 60, model)
    np.testing.assert_allclose(reversed_["fixed"], reversed_["separate"])
    with pytest.raises(ValueError, match="anchors"):
        study.predict(train, 60, model)
    rng = np.random.default_rng(126)
    boot = study.weights(groups, 64, rng)
    np.testing.assert_allclose(boot.sum(axis=1), 1)
    np.testing.assert_array_equal(boot[:, 0], boot[:, 9])
    for i in range(len(boot)):
        if boot[i, 11] < 1 - 1e-12:
            assert study.fit(train, boot[i])["separate"].shape == (2,)


def test_every_recording_of_a_held_code_is_excluded():
    train = np.array([[[50, 4], [100, 14], [y, v]] for y, v in ((60, 5), (70, 6), (80, 7), (90, 8))], float)
    groups = np.array([9, 9, 4, 10])
    original = (train, groups, {})
    expected = study.blocked(original, original, 90)
    changed = train.copy()
    changed[:2, 2] = [192, 40]
    actual = study.blocked((changed, groups, {}), original, 90)
    for key in study.MODELS:
        np.testing.assert_allclose(actual[key][:2], expected[key][:2])
    assert not np.array_equal(actual["shared"][2:], expected["shared"][2:])


def test_first_window_integral_inversion_and_continuation():
    z = np.array([0, 0.001, 0.1, 0.213, 0.75, 0.99, 1 - 1e-10, 1.0])
    r = curve.average(z)
    np.testing.assert_allclose(curve.inverse(r), z, atol=1e-14)
    t = 30 * np.arange(20000) / 20000 + 0.00075
    for center in source.CENTERS:
        numeric = np.mean(z[:, None] ** ((center - 15 + t) / 30), axis=1)
        np.testing.assert_allclose(study.fractions(r, center), numeric, atol=1e-9)
    for invalid in (np.inf, -0.1, np.nan, 1.01):
        with pytest.raises(ValueError):
            curve.inverse(invalid)
    np.testing.assert_allclose(study.seconds(curve.average(np.exp(-30 / study.DECAY))), study.DECAY)
    assert study.seconds([0, 1]) == [0, None]


def test_recovery_corrections_respect_passive_bounds_and_both_signs():
    z = np.array([0.12, 0.35, 0.9, 0, 1.0])
    u = curve.average(z)
    v = u * z
    rng = np.random.default_rng(304)
    mixes = rng.dirichlet(np.ones(5), 13)
    b, e = 52, 109
    y = b + (e - b) * np.r_[u, mixes @ u, 0.4, 0.9]
    t = b + (e - b) * np.r_[v, mixes @ v, 0.6, 0.1]
    result = curve.bounds(b, e, y, t)
    np.testing.assert_allclose(result["single"][:5], 0, atol=1e-10)
    assert np.all(result["single"][5:-2] > 0)
    np.testing.assert_allclose(result["mixture"][:-2], 0, atol=1e-10)
    assert result["mixture"][-2] == pytest.approx(0.1 * (e - b))
    assert result["mixture"][-1] > 0
    assert np.all(result["movable"] <= result["mixture"] + 1e-12)
    reversed_ = curve.bounds(200 - b, 200 - e, 200 - y, 200 - t)
    for key, vec in result.items():
        np.testing.assert_allclose(reversed_[key], vec, atol=1e-10)
    equal = curve.bounds(70.0, 70.0, 68.0, 75.0)
    assert equal["single"] == equal["mixture"] == 5.0
    assert curve.bounds(50.0, 100.0, 55.0, 50.0)["mixture"] > 0
    with pytest.raises(ValueError):
        curve.bounds(70.0, np.nan, 68.0, 75.0)


def test_locked_summary_includes_all_failures_cadence_and_late_followup():
    result = json.loads(study.OUT.read_text(encoding="utf8"))
    assert result["plan"] == study.PLAN
    assert not result["promising"]
    assert result["channels"] == list(source.SIGNALS)
    assert result["bootstrap"]["n"] == 2000
    for panel, n in [("held_out", [125, 90, 65]), ("transfer", [12, 12, 9])]:
        for horizon, count in zip(source.CENTERS, n, strict=True):
            r = result[panel][str(horizon)]
            assert r["bouts"] == count == sum(r["tasks"].values())
            assert set(r["mae"]) == set(study.MODELS)
            for key in study.MODELS:
                assert np.all(np.abs(r["bias"][key]) <= np.array(r["mae"][key]) + 1e-8)
    assert result["sensitivity"]["cadence"]["codes"] == 11
    for col in range(2):
        ci = result["bootstrap"]["separate_minus"]["60"]["fixed"]
        assert ci[0][col] < 0 < ci[1][col]
    for name, stats in result["flow"].items():
        remaining = stats["duration_ok"]
        for gate in ("reference", "end", "60", "90", "120"):
            remaining -= stats.get(gate + "_short", 0) + stats.get(gate + "_coverage", 0)
            assert remaining == stats[gate + "_eligible"]
        assert result["limits"][name]["bouts"] == stats["90_eligible"]
