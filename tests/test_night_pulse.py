"""Sleep pulse transfer with synthetic arrays only. No network or WFDB required."""

import json
from itertools import product

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import night_pulse_bias as bias
from tools.evidence import night_pulse_data as d
from tools.evidence import night_pulse_ecg as ecg
from tools.evidence import night_pulse_model as m
from tools.evidence import night_pulse_study as check


def test_split_independent_of_listing_order_and_disjoint_by_person():
    keys = [
        key
        for i in range(31)
        for key in [f"labels/{i}_labeled_sleep.txt", f"heart_rate/{i}_heartrate.txt"]
    ]
    train = d.split(keys, "train")
    test = d.split(keys[::-1], "test")
    assert len(train) == 21 and len(test) == 10
    assert not set(train).intersection(test)
    assert train == d.split(sorted(keys), "train")
    with pytest.raises(ValueError):
        d.split(keys[1:], "train")
    with pytest.raises(ValueError):
        d.split(keys, "other")


def test_half_open_bins_duplicate_removal_conflicts_and_missing_stages():
    labels = np.array([[0, -1], [30, 4], [60, 3], [90, 5], [120, 0]])
    # 10 s holds 64 and 70, so counts once at 67. 74 at the end is outside.
    hr = np.array(
        [
            [-3, 121],
            [29.99, 75],
            [30, 80],
            [30, 80],
            [10, 64],
            [10, 70],
            [10, 64],
            [93, 50],
            [21600, 74],
        ]
    )
    n = d.parse(labels, hr)
    assert n.bpm[:5] == pytest.approx([71, 80, np.nan, 50, np.nan], nan_ok=True)
    assert (n.duplicates, n.conflicts, n.samples, n.deep4) == (2, 1, 4, 1)
    assert n.stages[:6].tolist() == [-1, 3, 3, 4, 0, -1]
    assert not n.eligible
    with pytest.raises(ValueError):
        d.parse(labels[::-1], hr)
    with pytest.raises(ValueError):
        d.parse(np.array([[0, 7]]), hr)
    with pytest.raises(ValueError):
        d.parse(labels, hr * 0)


def test_carry_labels_through_gaps_without_future_pulse_or_labels():
    a = np.array([-1, 3, -1, 1, 0, 4])
    occ = m.observed(a)
    assert np.all(occ == np.eye(5)[[0, 3, 3, 1, 0, 4], 1:])
    assert np.array_equal(
        m.features(65, occ, "stage")[:4], m.features(65, occ[:4], "stage")
    )
    n = d.Night(np.zeros(15, dtype=int), np.arange(15) + 55.0)
    assert n.level == 59.5
    assert n.mask.sum() == 5
    assert check.shifted(n, 1).stages[0] == -1
    assert check.shifted(n, -1).stages[-1] == -1
    assert len(n.stages) == 15


def test_feature_mean_matches_path_mean_and_convex_loss():
    paths = np.random.default_rng(72).integers(0, 5, size=(57, 31))
    weights = np.array(check.frozen()["fits"]["stage"])
    pop = m.population(paths)
    actual = np.stack(
        [m.predict(74, m.observed(path), "stage", weights) for path in paths.T], axis=1
    )
    expected = m.predict(74, pop, "stage", weights)
    contribution = check.draw_offsets(paths, weights)
    clock = m.predict(74, np.zeros_like(pop), "stage", weights)
    np.testing.assert_allclose(
        actual, clock[:, None] + contribution, atol=2e-12, rtol=0
    )
    np.testing.assert_allclose(actual.mean(axis=1), expected, atol=2e-12, rtol=0)
    assert np.all(check.loss(actual - 72) + 1e-9 >= check.loss(expected - 72))


def test_contrast_averages_over_people_and_filter_recovers_from_current_state():
    def night(values):
        return d.Night(
            np.r_[np.zeros(11, dtype=int), np.full(len(values), 2)],
            np.r_[np.full(11, 67.0), values],
        )

    a, b = night([59]), night([65] * 100)
    assert m.gaps(a)[0] == -8
    assert m.gaps(b)[0] == -2
    observed = check.contrast_scores([a, b], [-5.0] * 5, 1)
    assert observed["sleep"]["bpm"]["mean"] == -5
    assert observed["sleep"]["offset_mae"] == 3
    assert observed["REM"]["people"] == 0
    assert check.contrast_scores([a, b], [-5.0] * 5, 10)["sleep"]["people"] == 0
    c = check.frozen()["contrasts"]["bpm"]
    y = m.response([0, 2, 2, 0], c)
    assert y[0] == 0
    assert y[2] == pytest.approx(c[2] * (1 - np.exp(-1 / 2.1)))
    assert y[3] == pytest.approx(y[2] * np.exp(-0.5 / 0.65))
    assert m.response([2, 1], c, True)[1] == pytest.approx(
        c[0] * (1 - np.exp(-1 / 2.1))
    )


def test_wfdb_labels_and_intervals_belong_to_second_beat():
    t = np.array([1, 7500, 15000, 30000])
    labels = ecg.stage_grid(t, ["2 H", "R\x00", "MT", "4"], 7500, 5)
    assert labels.tolist() == [2, 4, -1, -1, 3]
    with pytest.raises(ValueError):
        ecg.stage_grid([210], ["1"], 7500, 2)
    beat = np.array([0, 250, 500, 7250, 7500, 7625, 7750])
    med, cnt = ecg.bins(beat, 250, 37500, labels)
    assert med.bpm[:3] == pytest.approx([60, 120, np.nan], nan_ok=True)
    assert cnt.bpm[:3] == pytest.approx([8, 6, np.nan], nan_ok=True)
    with pytest.raises(ValueError):
        ecg.bins(beat, 250, 37499, labels)


def test_signed_bias_threshold_zero_plateau_and_extreme_errors():
    lo, hi = bias.roots(np.array([-5.0, 1.0]), -2)
    assert (lo, hi) == pytest.approx((-3.0, 1.0))
    gaps = np.array([-4.1, 0.3, -1.0, -2.2, 9.0])
    lo, hi = bias.roots(gaps, -3)
    assert lo == pytest.approx(hi)
    assert bias.difference(gaps, -3, lo).mean() == pytest.approx(0)
    for size in [0.2, 1.0, 2.0, 8.0]:
        vals = [
            bias.difference(gaps, -3, np.array(v)).mean()
            for v in product([-size, 0, size], repeat=len(gaps))
        ]
        assert min(vals) == pytest.approx(bias.difference(gaps, -3, size).mean())
        assert max(vals) == pytest.approx(bias.difference(gaps, -3, -size).mean())


def test_all_released_scores_are_aggregate_and_agree_with_frozen_fit():
    train = check.frozen()
    assert train["coverage"]["distinct_timestamps"] == 80116
    wrist = json.loads(check.OUTPUT.read_text())
    external = json.loads(ecg.OUTPUT.read_text())
    robust = json.loads(bias.OUTPUT.read_text())
    assert robust["offset"] == pytest.approx(train["contrasts"]["bpm"][0])
    for k, v, n, paired in [
        ("wrist", wrist, 10, 6447),
        ("ecg", external["first"], 16, 9250),
    ]:
        assert n == v["coverage"]["eligible"] == v["forecast"]["people"]
        assert paired == v["coverage"]["paired_bins"] == v["forecast"]["paired_bins"]
        assert sum(v["coverage"]["bins_per_stage"]) == paired
        assert (
            v["forecast"]["mae"]["differences"]["draw_minus_ensemble"]["negative"] == 0
        )
        assert robust[k]["sensitivity"]["0"] == pytest.approx(
            v["contrast"]["sleep"]["offset_minus_zero"]["mean"]
        )
        lo, hi = robust[k]["threshold"]
        assert -2 < lo <= hi < 0
        assert robust[k]["people"] == n
    assert wrist["draws"] == m.DRAWS
    assert external["first"]["coverage"]["stage4"] == 181
    assert (
        wrist["forecast"]["mae"]["bpm"]["anchor"]
        < wrist["forecast"]["mae"]["bpm"]["stage"]
    )
    assert (
        external["first"]["forecast"]["mae"]["bpm"]["clock"]
        < external["first"]["forecast"]["mae"]["bpm"]["stage"]
    )
