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


def test_device_checks_use_an_exact_grid_and_no_other_visit_or_later_sensor():
    from collections import Counter
    from datetime import datetime, timedelta

    from tools.evidence import meal_next_devices as devices

    t0 = datetime(2020, 1, 1)
    rows = [
        (t0 + timedelta(minutes=t), 100.0 + (t % 13), None) for t in range(0, 1516, 15)
    ]
    rows[-1] = (rows[-1][0], 149.0, 177.0)
    counts = Counter()
    levels = devices.recording([devices.source.HEADERS, *rows], counts)
    bins, recent, meter = devices.windows(levels, counts)
    assert (bins[-1] == [levels[t][0] for t in range(0, 1425, 15)]).all()
    assert meter[-1] == 177.0 and recent[-1].tolist() == [
        levels[t][0] for t in (1470, 1485, 1500, 1515)
    ]
    levels[1515] = (300.0, 88.0)
    again, checks, b2 = devices.windows(levels, Counter())
    np.testing.assert_array_equal(bins, again)
    np.testing.assert_array_equal(recent[:, :3], checks[:, :3])
    assert b2[-1] == 88.0 and checks[-1, 3] == 300.0
    del levels[1485]
    assert not np.isfinite(devices.windows(levels, Counter())[2]).any()
    assert devices.recording([("Date", "CGM", "CBG"), *rows], counts) is None
    with pytest.raises(ValueError, match="ordered"):
        devices.recording([devices.source.HEADERS, *rows, rows[-1]], counts)
    assert devices.windows({0: (111.0, 90.0), 15: (114.0, 95.0)}, Counter()) is None


def test_same_predictions_are_scored_on_both_devices_with_the_same_people():
    from tools.evidence import meal_next_devices as devices

    ids = np.array([0, 0, 1, 2, 2])
    current = np.full((5, 1), 105.0)
    result = devices.device_check(
        ids,
        {"hold": current, "local": current + 5},
        np.array([110.0, 110.0, 110.0, 97.0, 97.0]),
        np.array([100.0, 100.0, 100.0, np.nan, np.nan]),
    )
    assert (result["people"], result["checks"]) == (2, 3)
    delta = result["vs_hold"]["local"]
    assert delta["meter"]["difference"] == 5 and delta["sensor"]["difference"] == -5
    assert delta["meter_minus_sensor"]["interval"].tolist() == [10.0, 10.0]


def test_transfer_uses_frozen_weights_and_retains_the_negative_control(monkeypatch):
    from tools.evidence import meal_next_transfer as tr

    monkeypatch.setattr(m, "learn", lambda *_: pytest.fail("Attempted to refit"))
    saved = tr.frozen()
    assert saved["pooled"] == json.loads(m.FIT.read_bytes())["pooled"]
    assert (
        sha256(m.EXT.read_bytes()).hexdigest()
        == "d1d4aff391b9e881379657fa4c6a275c1f37b39b5ff2f2503abecdb954b500aa"
    )
    ext = json.loads(m.EXT.read_bytes())
    assert (ext["fit"], ext["internal"], ext["lock"]) == (tr.FIT, tr.DEV, tr.LOCK)
    primary = ext["duke"]["all"]
    assert (primary["series"], primary["people"], primary["forecasts"]) == (
        131,
        14,
        524,
    )
    assert primary["paired"]["local_vs_hold"]["mae"]["interval"][1] > 0
    assert primary["paired"]["local_vs_pooled"]["mae"]["interval"][1] < 0
    assert primary["paired"]["local_vs_others"]["mae"]["interval"][1] > 0
    for group, n, k in [("T1DM", 14383, 661), ("T2DM", 100833, 2836)]:
        site = ext["shanghai"][group]
        assert site["all"]["forecasts"] == n and site["meter"]["checks"] == k
        pair = site["meter"]["vs_hold"]["local"]
        assert pair["meter_minus_sensor"]["interval"][0] > 0


def test_absolute_timestamps_and_svd_reproduce_the_same_predictions():
    from tools.evidence import meal_next_clock as clock

    panel, days = toy()
    prior = np.array(json.loads(m.FIT.read_bytes())["pooled"])
    predictions = m.predict(panel.past, panel.previous, prior)
    for slot in range(4):
        alt = clock.adaptive_svd(days, panel.previous[:, slot], prior)
        np.testing.assert_allclose(
            alt,
            np.column_stack([predictions[name][:, slot] for name in ("hold", "local")]),
            atol=2e-10,
            rtol=0,
        )
    times = np.array([0, 15, 30, 45, 75, 90, 105, 120])
    rows = np.full((len(times), 4), 101.0)
    rows[2, 3] = np.nan
    np.testing.assert_array_equal(
        clock.common(times, rows), [[0, 1, 2], [4, 5, 6], [5, 6, 7]]
    )
    blank = rows.copy()
    blank[:, 3] = np.nan
    assert clock.common(times, blank).shape == (0, 3)
    change = clock.paired(
        np.array([0, 1, 1, 2]),
        np.full(4, 115.0),
        np.full(4, 110.0),
        np.array([115.0, 115.0, 110.0, 115.0]),
        np.full(4, 110.0),
    )
    assert change["meter_minus_sensor"]["difference"] == pytest.approx(25 / 3)
    assert change["meter_minus_sensor"]["delete_one"] == pytest.approx([7.5, 10])


def test_frozen_promotion_rule_prevents_leaking_extra_diagnostics_into_default():
    from tools.evidence import meal_next_assets as assets

    _, dev, ext, more = assets.load()
    assert assets.initial(dev, ext) == "hold"
    assert assets.DEST.read_text(encoding="utf-8") == assets.render()
    assert more["bath"]["checks"] == 525
    for group, n in (("T1DM", 661), ("T2DM", 2836)):
        q = more["shanghai"][group]
        assert q["same_row"]["checks"] == n
        assert len({v["checks"] for v in q["alignment"].values()}) == 1
        assert q["same_row"]["meter_minus_sensor"]["delete_one"][0] > 0
    for k in ["local_vs_hold", "local_vs_pooled"]:
        ext["duke"]["all"]["paired"][k]["mae"]["interval"][1] = -0.01
    assert assets.initial(dev, ext) == "local"
    dev["all"]["paired"]["local_vs_pooled"]["mae"]["difference"] = 0.01
    ext["duke"]["all"]["paired"]["pooled_vs_hold"]["mae"]["interval"][1] = -0.5
    assert assets.initial(dev, ext) == "pooled"


def test_browser_fit_predictions_and_uncertainty_match_the_frozen_python_model():
    import subprocess
    from pathlib import Path

    cases = json.loads(
        subprocess.check_output(
            ["node", Path(__file__).with_name("world_meal_next.cjs")], timeout=30
        )
    )
    model = json.loads(m.FIT.read_bytes())
    past = m.summarize(
        [[np.nan if v is None else v for v in c["history"]] for c in cases]
    )
    series = np.array([c["levels"] for c in cases])
    base = np.array([c["base"] for c in cases])
    panel = data.Meals(np.arange(len(base)), past, series, series[:, :-1])
    prior = np.array(model["pooled"])
    np.testing.assert_allclose(
        past.adapt(prior),
        np.array([c["state"]["local"] for c in cases]),
        atol=2e-11,
        rtol=0,
    )
    predictions = m.predict(past, panel.previous, prior)
    for name in m.METHODS:
        centers = np.array(
            [[row["values"][name]["center"] for row in c["rows"]] for c in cases]
        )
        widths = np.array(
            [[row["values"][name]["half"] for row in c["rows"]] for c in cases]
        )
        np.testing.assert_allclose(
            centers + base[:, None], predictions[name], atol=2e-9, rtol=0
        )
        np.testing.assert_allclose(
            widths,
            past.spread[:, None] * np.full((len(base), 4), model["factor"][name]),
            atol=2e-10,
            rtol=0,
        )


def test_study_is_a_static_bilingual_view_of_all_clocks():
    from tools.evidence import meal_next_paper as paper

    text = paper.PAGE.read_text(encoding="utf-8")
    assert text == paper.render()
    assert "<script" not in text and "default-src 'none'" in text
    assert text.count("<figure>") == 4 and text.count("<table") == 5
    assert text.count('name="time"') == 3
    assert "3,497" in text and "−1.15 [−2.33, +0.26]" in text
    for marker in (
        paper.assets.m.PLAN,
        paper.assets.clock.transfer.LOCK,
        paper.assets.clock.PLAN,
        "10.6084/m9.figshare.20444397.v3",
        "10.17632/3m82byt9s3.1",
        "10.13026/aw6y-fc44",
        "10.13026/hv8f-3w60",
        "ODC Attribution 1.0",
        "CC BY 4.0",
        "#world/calibration/meals/next",
    ):
        assert marker in text
    index = paper.PAGE.with_name("index.html").read_text(encoding="utf-8")
    assert index.count('href="meal-next.html"') == 1 and paper.TITLE in index
