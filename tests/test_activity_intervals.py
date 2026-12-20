"""Synthetic checks of the Italian parser and person-separated scale model."""

from __future__ import annotations

from collections import Counter

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import activity_check as study
from tools.evidence import activity_intervals as bands
from tools.evidence import activity_mmash as italy


def test_clock_repeated_beats_and_midnight():
    pytest.importorskip("pandas")
    t = italy.clock(["23:59:59", "23:59:59", "00:00:00", "00:03:00"])
    assert t.tolist() == [86399, 86399, 86400, 86580]
    for stamps in (
        ["15:00:00", "14:00:00"],
        ["22:30:00", "00:01:00", "23:30:00", "01:30:00"],
        ["00:00:00.5"],
    ):
        with pytest.raises(ValueError):
            italy.clock(stamps)


def test_pulse_median_and_three_second_margin():
    times = np.arange(208, 298)
    seconds = np.full(90, 0.8)
    assert italy.pulse(times, seconds, Counter(), 0) == {0: 75}
    assert italy.pulse(times, seconds, Counter(), 3) == {}
    assert italy.pulse(times - 1, seconds, Counter(), 3) == {0: 75}
    seconds[-1] = 0.1
    assert italy.pulse(times, seconds, Counter(), 0) == {}


def test_wrist_drops_sparse_invalid_and_duplicate_bins():
    t = np.r_[
        np.arange(210),
        300 + np.arange(209),
        600 + np.arange(211),
        810,
        900 + np.arange(210),
        1200 + np.arange(211),
    ]
    s = np.ones(len(t))
    s[t == 900] = np.nan
    s[t == 1200] = -2.0
    c = Counter()
    assert italy.wrist(t, s, c) == {0: (210, 210), 4: (210, 210)}
    assert c["wrist_bad_rows"] == 2 and c["wrist_duplicate_bins"] == 1


def test_fixed_horizons_and_half_hour_grid():
    rates = {i: 60.0 + i for i in range(49)}
    steps = {i: (5 * i, 210) for i in range(49)}
    steps.pop(0)
    c = Counter()
    ids, logs, x, counts, seconds, grid = italy.windows(rates, steps, 0, c)
    assert ids.tolist() == [0, 0]
    assert grid.tolist() == [True, False]
    assert not logs[:, :, 2:].any() and np.isnan(x[:, :, 0]).all()
    assert np.isnan(counts[0, 0]) and seconds[0, 1] == 210
    assert list(x[0, [29, 35, 47], 1]) == [89, 95, 107]
    steps.pop(35)
    assert italy.windows(rates, steps, 0, Counter())[0].size == 1
    rates.pop(24)
    assert italy.windows(rates, steps, 0, Counter()) is None


def test_no_future_sensor_or_stride_leak(monkeypatch):
    logs = np.zeros((4, 48, 16))
    obs = np.full((4, 48, 2), 66.0)
    steps = np.zeros((4, 48))
    seconds = np.full((4, 48), 240.0)

    def inputs():
        features = []

        def mock(_, x):
            features.append(x)
            return np.ones((4, 3, 2)) * 70

        monkeypatch.setattr(study.score, "endpoint", mock)
        pred = study.predict(None, logs, obs[:, :24])
        return [*features, *study.encode(obs, steps, seconds, pred[:, 1], logs)]

    before = inputs()
    obs[:, :, 0] = 104
    obs[:, 24:, :] = 180
    steps[:, 24:] = 400
    seconds[:, 24:] = 225
    for a, b in zip(before, inputs(), strict=True):
        np.testing.assert_array_equal(a, b)
    with pytest.raises(ValueError):
        bands.history(obs[:, :, 1], steps, seconds, np.ones(4), logs[:, 0, :2])
    logs[:, 25, 14] = 1
    with pytest.raises(ValueError):
        inputs()


def test_strata_and_zero_only_for_empty_step_summaries():
    x = np.full((4, 24), 75.0)
    s = np.full_like(x, np.nan)
    s[0, -3:] = [120, 0, 240]
    s[1, -2] = 300
    s[2, -3:] = [0, 300, 5]
    sec = np.full_like(s, 240.0)
    x[0, -2] = np.nan
    features, recent, complete = bands.history(x, s, sec, x[:, -1], np.zeros((4, 2)))
    assert recent.tolist() == [1, 2, 2, 0] and complete.tolist() == [
        True,
        False,
        True,
        False,
    ]
    np.testing.assert_allclose(features[0, 9:], [1 / 24, 1, 0.5, 0.5, 1, 0, 0, 21 / 24])
    np.testing.assert_array_equal(features[3, 10:], [0, 0, 0, 0, 0, 1, 1])
    np.testing.assert_allclose(features[1, 10:14], [0, 1.25, 1.25, 1.25])


def test_person_weighted_scale_constant_unpenalized_and_fold_roles():
    ids = np.r_[np.zeros(50, int), np.ones(2, int)]
    x = np.column_stack((np.ones(len(ids)), np.zeros(len(ids))))
    err = np.where(ids == 0, 3.0, 15.0)
    np.testing.assert_allclose(bands.fit(ids, x, err), [np.log(8.0), 0.0])
    np.testing.assert_allclose(bands.scale(x, np.array([6.0, 0.0])), 60.0)
    assert bands.quant(ids, err) == 15.0
    for dev in (True, False):
        roles = list(bands.splits(np.arange(25), dev))
        assert len(roles) == (5 if dev else 25)
        np.testing.assert_array_equal(sum(t for t, _, _ in roles), np.ones(25))
        for test, cal, train in roles:
            assert not (test & cal).any()
            if dev:
                assert train.sum() == 15 and not (train & (test | cal)).any()
            else:
                assert cal.sum() == 24 and train is None


@pytest.mark.parametrize("dev", [False, True])
def test_calibration_ignores_held_out_errors_and_prospective_methods_ignore_labels(dev):
    ids = np.repeat(np.arange(10), 16)
    z = np.arange(len(ids), dtype=float)
    pred = 75 + z / 4
    x = np.column_stack([np.ones(len(ids)), z / 160])
    err = 4 + z / 8

    def calc(e, high):
        return bands.radii(
            ids,
            e,
            e + 1,
            pred,
            (z % 4 == 0),
            x,
            high,
            None if dev else np.array([1.0, 2.0]),
        )

    bands_a, fallback = calc(err, z < 4)
    bands_b, _ = calc(np.where(ids == 1, 500, err), z < 4)
    bands_c, _ = calc(err, z >= 65)
    assert fallback["oracle"][:4].all()
    for k in bands.METHODS:
        np.testing.assert_array_equal(bands_a[k][ids == 1], bands_b[k][ids == 1])
        if k != "oracle":
            np.testing.assert_array_equal(bands_a[k], bands_c[k])
    assert bands_a["oracle"][2] == bands_a["pooled"][2]


def test_suppression_matches_people_and_counts_lost_events():
    ids = np.repeat(np.arange(7), 10)
    mask = np.tile(np.arange(10), 7) < ids + 3
    a = study.watch.interval(mask.astype(float), np.zeros(len(ids)))
    result = bands.matched(ids, {"pooled": np.column_stack((mask, a))}, mask, 5)
    assert result["people_with_events"] == 7 and result["all"]["people"] == 5
    assert result["high"]["origins"] == 35
    assert result["gap_pp"]["pooled"]["lower"] == 5
    assert result["gap_pp"]["pooled"]["delta"] == pytest.approx(-30)
    small = bands.matched(ids, {"pooled": np.column_stack((mask, a))}, mask, 6)
    assert "methods" not in small["high"] and "gap_pp" not in small
    jk = bands.jackknife(ids, mask.astype(float), np.ones(len(ids)))
    assert jk["se"] == 0 and jk["omissions"] == 7


def test_survey_distinct_seconds_and_complete_minutes():
    pytest.importorskip("pandas")
    from tools.evidence import activity_fitbit as survey

    # Two samples at t=0 still count once and cannot manufacture bin density.
    t = np.r_[0, np.arange(19), 300 + np.arange(20), 340]
    v = np.full(len(t), 90.0)
    v[0] = 76
    v[-1] = 340
    assert survey.summarize(t, v, False, Counter()) == {1: 90}
    t = np.r_[0, np.arange(0, 900, 60)]
    v = np.full(len(t), 60.0)
    v[-1] = -3.0
    assert survey.summarize(t, v, True, Counter()) == {1: (300, 300)}
    with pytest.raises(ValueError):
        survey.summarize(t + 1, v, True, Counter())
    assert survey.CUTOFF == 31 * 86400
    assert survey.END == 62 * 86400


def test_transfer_calibration_and_recalibrated_omissions():
    from tools.evidence import activity_watch as survey

    ids = np.repeat(np.arange(8), 10)
    high = np.tile(np.arange(10), 8) >= 5
    z = np.where(high, 3.0, 2.0)
    err = np.where(high, 8.0, 1.0)
    out = survey.external(ids, err, high, z, (4.0, 3.0))
    assert out["overall"]["methods"]["pooled"]["width"] == 8
    assert out["overall"]["methods"]["scale"]["coverage"] == 1
    assert out["matched"]["gap_pp"]["pooled"]["delta"] == -50
    assert out["high_gain_pp"]["delta"] == 100
    jack = survey.jackknife_gap(ids, err, z, high)
    assert jack["se"] == 0 and jack["mean"] == 0
    assert survey.jackknife_gap(ids, err, z, high & (ids < 5)) is None
    assert (
        survey.external(ids, err, high & (ids < 4), z, (4.0, 3.0))["high_gain_pp"]
        is None
    )


def test_half_hour_grid_starts_exactly_two_hours_after_first_if_aligned():
    for offset in (0, 1, 4, 5, 6):
        rates = {i: i + 60 for i in range(offset, offset + 54)}
        steps = {i: (6, 300) for i in rates}
        c = Counter()
        y = italy.windows(rates, steps, 0, c, half_hour_only=True)
        assert y[-1].all() and c["origins"] == (1 if offset % 6 else 2)
        assert (y[2][:, 0, 1] % 6 == 0).all()


def test_public_summaries_omit_sparse_estimates_and_all_group_rows():
    from tools.evidence import rollout_assets

    public = rollout_assets.activity()
    watch = public["survey"]["300"]["60"]
    assert (watch["groups"], watch["n"], watch["high"]) == (13, 9, 258)
    assert watch["methods"]["scale"]["diff"] == pytest.approx(-66.315785)
    assert "methods" not in public["italy"]["300"]["60"]
    for cohort in public.values():
        for threshold in cohort.values():
            for result in threshold.values():
                assert ("methods" in result) == (result["n"] >= 5)
                for pair in result.get("methods", {}).values():
                    assert set(pair) == {"all", "high", "diff", "ci", "lower"}
                    assert set(pair["high"]) == {"mae", "coverage", "width", "score"}
                    assert len(pair["ci"]) == 2
