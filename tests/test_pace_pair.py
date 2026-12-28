"""A paired change needs two distinct target stages and no target input."""

import json

import numpy as np
import pytest

from tools.evidence import pace_pair as pace


def test_free_intercept_and_source_scaling_match_an_augmented_least_squares_system():
    rng = np.random.default_rng(71)
    x = rng.normal(size=(20, 4))
    y = 2 * x[:, 2] - x[:, 3] + 7
    model = pace.fit(x, y)
    z = (x - x.mean(axis=0)) / x.std(axis=0)
    design = np.column_stack([np.ones(len(x)), z])
    penalty = np.diag([0.0] + [np.sqrt(5)] * 4)
    coef = np.linalg.lstsq(np.vstack([design, penalty]), np.r_[y, [0] * 5], rcond=None)[0]
    assert coef[0] == pytest.approx(y.mean())
    assert pace.predict(model, x) == pytest.approx(design @ coef)
    assert pace.predict(model, x[:1]) == pytest.approx((design @ coef)[:1])
    with pytest.raises(ValueError):
        pace.fit(np.ones_like(x), y)


def fake(seed, n):
    rng = np.random.default_rng(seed)
    x = rng.normal(size=(n, 4))
    y = 3 * x[:, 2] - x[:, 3] + 4.8
    return {"x": x, "y": y, "default": np.full(n, 4.0), "level": np.full(n, 5.0), "endpoints": []}


def test_transfer_never_changes_the_fitted_rules_or_reweights_larger_cohorts():
    train = fake(17, 36)
    a, b = fake(18, 13), fake(19, 29)
    other = {"middle": a, "older": b}
    results = pace.transfer(train, other, 3.0, 892)
    assert results["clears_gain_rule"]
    assert results["transfer"]["middle"]["intact_minus_shuffled"] < 0
    b["y"] += 12
    changed = pace.transfer(train, other, 3.0, 892)
    assert results["fits"] == changed["fits"]
    assert results["transfer"]["middle"] == changed["transfer"]["middle"]
    assert (
        results["transfer"]["older"]["metrics"]["augmented"]["mean"]
        == changed["transfer"]["older"]["metrics"]["augmented"]["mean"]
    )
    assert changed["transfer"]["older"]["metrics"]["augmented"]["bias"] == pytest.approx(
        results["transfer"]["older"]["metrics"]["augmented"]["bias"] - 12
    )
    for key in pace.CANDIDATES:
        assert changed["equal_band_mae"][key] == pytest.approx(
            np.mean([r["metrics"][key]["mae"] for r in changed["transfer"].values()])
        )
    with pytest.raises(ValueError):
        pace.transfer(train, {"older": b}, 3.0, 892)


def test_published_aggregate_has_no_records_and_does_not_claim_a_gain():
    report = json.loads(pace.RESULT.read_text())
    assert set(report["pulse"]) == {"primary", "secondary"}
    assert report["pulse_screens"]["61-85"] == {
        "rows": 550,
        "codes": 97,
        "consistent": 60,
        "within_profile": 55,
        "duplicate_speed_rows": 5,
    }
    for task, counts in [("primary", (74, 76, 44)), ("secondary", (70, 71, 36))]:
        data = report["pulse"][task]
        assert data["train"]["n"] == counts[0]
        assert [r["observed"]["n"] for r in data["transfer"].values()] == list(counts[1:])
        assert data["bootstrap"] == 10000 and data["shuffle"] == 2000
        assert not data["clears_gain_rule"]
        primary = data["equal_band_augmented_minus"]["base"]
        assert primary["bounds"][0] < 0 < primary["bounds"][1]
        assert primary["change"] > 0
        assert min(data["equal_band_mae"], key=data["equal_band_mae"].get) == "constant"
        for key in pace.CANDIDATES[:-1]:
            assert data["equal_band_augmented_minus"][key]["change"] == pytest.approx(
                data["equal_band_mae"]["augmented"] - data["equal_band_mae"][key], abs=2e-9
            )
        for r in data["transfer"].values():
            assert set(r["metrics"]) == set(pace.CANDIDATES)
            assert r["metrics"]["default"]["mean"] < r["observed"]["mean"]
            assert "HR_bpm" not in str(r) and "ID" not in str(r)
        assert set(report["gait"][task]) == set(pace.GROUPS)
        for pair in report["gait"][task].values():
            assert pair["cadence"]["observed"]["n"] == pair["oxygen"]["observed"]["n"]


def test_javascript_paired_clock_matches_its_standalone_walk_for_the_entire_window():
    data = pace.solve([[35, 65], [64, 55]], [170, 180])
    assert data["pulse"].shape == (2, 8)
    assert data["pulse"][0, 2:5] == pytest.approx([88.73648914749, 95.62990505124, 99.07727049876])
    assert data["cadence"][0] == pytest.approx([95.68873839981, 114.25990249176, 121.59685508957])
    assert data["oxygen"] == pytest.approx([8.8166293578, 11.4749440367, 12.8041013761])
    assert (data["cadence"][1] < data["cadence"][0]).all()


def test_screen_all_speeds_before_accepting_a_pair_including_ambiguous_older_codes():
    pd = pytest.importorskip("pandas")
    frame = pd.DataFrame(
        [
            dict(
                ID=i,
                Age_years=70,
                TreadmillSpeed_MPH=mph,
                RestHR_bpm=60,
                WeightKGAvg=70,
                HeightCMAvg=170,
                HR_bpm=87 + mph,
            )
            for i in range(6)
            for mph in np.arange(0.5, 4.5, 0.5)
        ]
    )
    frame.loc[(frame.ID == 1) & (frame.TreadmillSpeed_MPH == 4.0), "RestHR_bpm"] = 65
    frame.loc[frame.ID == 2, "Age_years"] = 82
    frame.loc[(frame.ID == 3) & (frame.TreadmillSpeed_MPH == 4.0), "TreadmillSpeed_MPH"] = 3.5
    frame.loc[(frame.ID == 4) & (frame.TreadmillSpeed_MPH == 3.0), "HR_bpm"] = 0
    frame = frame.loc[~((frame.ID == 5) & (frame.TreadmillSpeed_MPH == 0.5))]
    people, r = pace.pulse_codes(frame, True)
    assert r["codes"] == 6 and r["consistent"] == 3 and r["within_profile"] == 2
    assert people[3.0].isna().sum() == 1
    pred = np.tile(np.arange(8.0), (len(people), 1))
    x = pace.features(people, pred)
    people[3.0] = 212
    people[3.5] = 203
    people[2.0] = 70
    assert np.array_equal(x, pace.features(people, pred))
