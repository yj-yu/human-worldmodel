"""Numerical and temporal contracts for the optional building study."""

import json
from pathlib import Path

import numpy as np
import pytest

from tools.evidence.window_sources import file_for


def test_window_report_matches_splits_and_weighted_months(tmp_path):
    (tmp_path / "2024").mkdir()
    (tmp_path / "2024" / "Zone_CO2.csv").write_text("wrong release")
    with pytest.raises(ValueError, match="Unexpected building"):
        file_for(tmp_path, 2024, "Zone_CO2")
    p = Path(__file__).parents[1] / "tools/evidence/window_results.json"
    result = json.loads(p.read_text())
    assert result["train_doi"] != result["test_doi"]
    assert result["features"] == [51, 56]
    for year, n in [("train", 248295), ("test", 252363)]:
        fold = result[year]
        assert fold["matched"] == n
        assert fold["possible"] == 17518 * 15
        for name in ["by_month", "by_zone"]:
            assert np.sum(list(fold[name].values()), axis=0).tolist() == [
                n,
                fold["possible"],
            ]
    for label, contrast in [("overall", -0.0433), ("elevated", -0.6306)]:
        r = result[label]
        assert r["window_minus_history_mae"] == contrast
        assert r["ppm"]["window"]["mae"] - r["ppm"]["history"]["mae"] == pytest.approx(
            contrast, abs=1.1e-4
        )
        for key in ["ci95_7_days", "ci95_28_days"]:
            assert r[key][0] < contrast < r[key][1]
    for name in ["month", "zone"]:
        count = result["test"]["by_" + name]
        for model, overall in result["overall"]["ppm"].items():
            groups = result[name + "_ppm"]
            for field in ["mae", "bias", "rmse"]:
                power = 2 if field == "rmse" else 1
                mean = (
                    sum(
                        count[k][0] * v[model][field] ** power
                        for k, v in groups.items()
                    )
                    / result["test"]["matched"]
                )
                assert mean ** (1 / power) == pytest.approx(overall[field], abs=1.1e-4)
    # The overall mean conceals a deterioration in two zones.
    per_zone = result["zone_ppm"].values()
    assert sum(x["window"]["mae"] > x["history"]["mae"] for x in per_zone) == 2


def test_half_hour_boundaries_control_availability_and_future_blindness():
    pd = pytest.importorskip("pandas")
    from tools.evidence.window_data import ZONES, ordered, paired
    from tools.evidence.window_forecast import features, forecasts, train

    # Repeat the civil hour, then interleave and re-order by absolute time.
    t = pd.date_range(
        "2025-11-02 00:00", periods=151, freq="min", tz="America/New_York"
    )
    df = pd.DataFrame({"Timestamp": t.astype(str), "x": np.arange(len(t))})
    table = ordered(df.sample(frac=1, random_state=17))
    np.testing.assert_array_equal(table.x.to_numpy(), np.arange(len(t)))
    with pytest.raises(ValueError, match="timestamp"):
        ordered(df.drop(50))

    def frame(names, value):
        return pd.DataFrame({name: value for name in names}, index=table.index)

    co2 = frame(
        ["Z" + z + "_CO2 (ppm)" for z in ZONES], 430 + np.arange(len(t), dtype=float)
    )
    wx = frame(["Outdoor_air_temp (°F)", "Wind_speed (m_s)", "Rain (Boolean)"], 0.0)
    wx.iloc[:, 0] = 68.0
    win = frame(["Z" + k + "_North (%)" for z in ZONES for k in z.split("+")], 20.0)
    win["Z13_West (%)"] = 50.0
    win["Z13_skylight (%)"] = 95.0
    win["Z1_damper (%)"] = 100.0
    base, slots = paired(co2, win, wx)
    assert len(base) == 60 and slots.sum() == 4
    assert list(base.loc[base.zone == 0, "hour"]) == [0.5, 1, 1.5, 1]
    assert np.allclose(base.loc[base.zone == 5, "window"], 0.30)
    assert np.allclose(base.loc[base.zone == 0, "window"], 0.20)
    assert np.all(base.temperature == 20.0)
    assert (base.delta15 == 15).all() and (base.delta5 == 5).all()
    for enabled in [False, True]:
        x = features(base, enabled)
        np.testing.assert_array_equal(x, features(base.assign(target=-10000), enabled))
        m = train(base, enabled)
        pred = forecasts(base, {enabled: m})
        assert np.allclose(pred["window" if enabled else "history"], base.target)
    win.iloc[30, 0] = np.nan
    co2.iloc[55, 1] = np.nan
    win.iloc[90, 2] = 150.0
    wx.iloc[120, 2] = 2.0
    win.iloc[31] = 99.0
    co2.iloc[60, 3] = 1600.0
    cut, _ = paired(co2, win, wx)
    assert len(cut) == 60 - 3 - 15
    row = cut[(cut.index == table.index[30]) & (cut.zone == 3)]
    assert row.target.item() == 1600
    prior = base[(base.index == table.index[30]) & (base.zone == 3)]
    np.testing.assert_array_equal(features(prior, True), features(row, True))


def test_paired_block_bootstrap_uses_zone_time_weights_and_trims_tail():
    pytest.importorskip("pandas")
    from tools.evidence.window_forecast import intervals

    day = np.array([0, 1, 1, 2, 3, 3, 3, 4, 5, 6])
    delta = np.arange(10, dtype=float)
    rng = np.random.default_rng(9031)
    starts = rng.integers(0, 7, size=(1000, 3))
    values = []
    for row in starts:
        sampled = (row[:, None] + np.arange(3)).ravel()[:7] % 7
        values.append(np.average(delta, weights=np.bincount(sampled, minlength=7)[day]))
    expected = np.percentile(values, [2.5, 97.5]).round(4).tolist()
    assert intervals(delta, day, 3, n=1000, days=7) == expected
