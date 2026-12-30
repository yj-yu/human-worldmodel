"""Synthetic clocks and aggregate checks for earlier sensor history."""

import json
import subprocess
from collections import Counter
from dataclasses import replace
from datetime import datetime
from pathlib import Path

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import meal_day_assets as assets
from tools.evidence import meal_day_data as data
from tools.evidence import meal_day_fit as fit
from tools.evidence import meal_day_model as m
from tools.evidence import meal_day_paper as paper
from tools.evidence import meal_day_score as scoring
from tools.evidence import meal_day_transfer as transfer
from tools.evidence import meal_hour_data as meals
from tools.evidence import meal_hour_fit as hour
from tools.evidence import meal_hour_transfer as prior
from tools.evidence import sensor_study as study


def sample():
    rng = np.random.default_rng(827)
    ids = np.repeat(np.arange(8), [2, 5, 1, 6, 3, 4, 5, 3])
    n = len(ids)
    y = rng.normal(12, 10, (n, 3))
    body = rng.normal(9, 7, (n, 8))
    truth = rng.normal(10, 9, n)
    delayed = y + rng.normal(0, 4, (n, 3))
    delayed[[2, 7]] = np.nan
    cases = meals.Meals(ids, body, y, truth, delayed)
    ctx = np.column_stack(
        [rng.uniform(70, 120, n), rng.uniform(70, 120, n), rng.uniform(0, 50, n)]
    )
    return cases, ctx


def test_previous_day_bins_are_disjoint_from_each_other_and_the_baseline():
    # At least 76 bins before the baseline. Multiple readings do not buy another bin.
    day = [(-1440 + 15 * j, 70 + j) for j in range(76)]
    base = [(-15, 162), (-0.01, 177)]
    np.testing.assert_allclose(m.history(day + base), [169.5, 107.5, 37.5])
    many = [(-1440 + k, 70) for k in range(1, 15)]
    np.testing.assert_array_equal(
        m.history(sorted(day + many + base)), m.history(day + base)
    )
    assert m.history(sorted(day[:-1] + many + base)) is None
    edges = day[:-1] + [(-15.01, 145)] + base
    np.testing.assert_array_equal(m.history(edges), m.history(day + base))
    for invalid in [
        day + base + [(0, 33)],
        day + base + [(120, 200)],
        day + base[:1],
        day[::-1] + base,
        [(-1441, 40)] + day + base,
        day + base + base[-1:],
        day + base + [(-0.001, np.nan)],
    ]:
        with pytest.raises(ValueError):
            m.history(invalid)


def test_older_study_hook_discloses_only_relative_readings_strictly_before_onset():
    at = datetime(2025, 1, 3, 8)
    log = [(at, [(45.0, 10.0, 5.0, 2.0)])]

    def read(truth):
        observed = {at + t * study.MINUTE: 90 + t / 90 for t in range(-1500, 131, 5)}
        observed[at + 120 * study.MINUTE] = truth
        prior = []
        cases = list(
            study.isolated(
                "synthetic", log, observed, Counter(), on_history=prior.append
            )
        )
        assert len(prior) == len(cases) == 1
        assert (prior[0][0][0], prior[0][-1][0]) == (-1440, -5)
        return cases[0], m.history(prior[0])

    a, prior = read(140)
    b, later = read(248)
    np.testing.assert_array_equal(prior, later)
    assert a.target[-1] == pytest.approx(140 - prior[0])
    assert b.target[-1] == pytest.approx(248 - prior[0])


def test_context_only_moves_the_intended_regression_and_width():
    cases, ctx = sample()
    y, b = cases.received, cases.reference
    weights = m.train(y, b, ctx, cases.truth, cases.ids)
    orig = m.predict(weights, y, b, ctx)
    shifted = ctx.copy()
    shifted[:, 1] += 5
    cmp = m.predict(weights, y, b, shifted)
    np.testing.assert_allclose(
        cmp["history"] - orig["history"], 5 * weights["history"][-1]
    )
    np.testing.assert_allclose(cmp["return"] - orig["return"], 5)
    for k in ("matched", "fixed"):
        np.testing.assert_array_equal(cmp[k], orig[k])
    np.testing.assert_allclose(orig["history"], orig["scaled"])
    np.testing.assert_allclose(
        orig["matched"],
        hour.m.issue(hour.learn(cases, np.ones(len(y), bool))["60"], y, b)[
            "residual_60"
        ],
    )
    hi = ctx.copy()
    hi[:, 1] = hi[:, 0] + 60
    np.testing.assert_array_equal(
        m.predict(weights, y, b, hi)["history"],
        m.predict(weights, y, b, hi + [0, 250, 0])["history"],
    )
    radii = m.calibrate(orig, ctx, cases.truth, cases.ids)
    varied = ctx + [0, 0, 25]
    lo, up = [m.intervals(radii, v) for v in [ctx, varied]]
    for k, v in m.predict(weights, y, b, varied).items():
        np.testing.assert_array_equal(v, orig[k])
        if k != "scaled":
            np.testing.assert_array_equal(lo[k], up[k])
    assert np.all(up["scaled"] > lo["scaled"])
    with pytest.raises(ValueError):
        m.predict(weights, y[:, :2], b, ctx)
    with pytest.raises(ValueError):
        m.predict(weights, np.column_stack([y, cases.truth]), b, ctx)
    with pytest.raises(ValueError):
        m.intervals(radii, ctx - [0, 0, 51])


def test_holdout_cannot_change_its_own_center_or_calibration():
    cases, ctx = sample()
    held = cases.ids == 4
    changed = replace(cases, truth=cases.truth + held * 137)
    one = fit.crossfit(cases, ctx)
    two = fit.crossfit(changed, ctx)
    for left, right in zip(one, two, strict=True):
        for k, v in left.items():
            idx = held if v.shape == held.shape else held[cases.available]
            np.testing.assert_array_equal(v[idx], right[k][idx])
    # Calculate one fold's radius independently from training-only errors.
    cal = ~held
    hit = np.full(len(held), np.nan)
    for label in np.unique(cases.ids[cal]):
        target = cases.ids == label
        training = cal & ~target
        w = m.train(
            cases.received[training],
            cases.reference[training],
            ctx[training],
            cases.truth[training],
            cases.ids[training],
        )
        preds = m.predict(
            w, cases.received[target], cases.reference[target], ctx[target]
        )
        hit[target] = abs(preds["history"] - cases.truth[target]) / m.spread(
            ctx[target]
        )
    q = hour.m.quantile(hit[cal], hour.m.weights(cases.ids[cal]))
    np.testing.assert_allclose(q * m.spread(ctx[held]), one[1]["scaled"][held])


def test_reports_match_old_and_new_on_the_same_meals_and_sensor_availability():
    cases, ctx = sample()
    keep = np.ones(len(cases.ids), bool)
    keep[[2, 4, 13]] = False
    panel = data.Panel(cases, keep, ctx[keep], {})
    current = fit.crossfit(panel.matched, panel.values)
    prior = hour.crossfit(cases)
    result = scoring.reports(panel, prior, current)
    for k, ix in [
        ("all", keep),
        ("paired_ontime", keep & cases.available),
        ("delayed", keep & cases.available),
    ]:
        assert result[k]["meals"] == ix.sum()
        assert result[k]["people"] == len(np.unique(cases.ids[ix]))
        assert set(result[k]["methods"]) == set(scoring.METHODS)
    late = prior[2]["residual_60"][keep[cases.available]]
    idx = keep & cases.available
    mean = np.mean(
        [
            np.abs(
                late[cases.ids[idx] == u] - cases.truth[idx][cases.ids[idx] == u]
            ).mean()
            for u in np.unique(cases.ids[idx])
        ]
    )
    assert result["delayed"]["methods"]["residual_60"]["mae"] == pytest.approx(mean)


def test_prior_day_estimates_and_aggregates_are_locked():
    weights, dev, ext = assets.load()
    assert weights == transfer.frozen()
    assert assets.render() == assets.DEST.read_text(encoding="utf-8")
    for cohort, n, total, eligible, improved in [
        (dev, 58, 642, 597, 43),
        (ext, 14, 150, 131, 11),
    ]:
        assert cohort["before"]["meals"] == total
        assert cohort["flow"]["insufficient_day"] == total - eligible
        assert cohort["all"]["people"] == n
        assert cohort["all"]["meals"] == eligible
        metrics = cohort["all"]["methods"]
        assert metrics["scaled"]["mae"] == metrics["history"]["mae"]
        comparison = cohort["all"]["paired"]["history_vs_residual_60"]["mae"]
        assert comparison["improved"] == improved
        assert comparison["interval"][1] < 0
        assert cohort["delay_effect"]["history"]["mae"]["interval"][0] > 0
        for alias in ("history_vs_fixed", "history_vs_matched", "scaled_vs_history"):
            assert alias in cohort["all"]["paired"]
    assert ext["all"]["paired"]["history_vs_fixed"]["mae"]["interval"][1] > 0
    assert (
        ext["all"]["methods"]["history"]["coverage"]
        < ext["all"]["methods"]["scaled"]["coverage"]
        < 0.9
    )
    stored = json.loads(assets.render().split(" = ", 1)[1].strip().rstrip(";"))
    assert set(stored) == {"model", "scores"}
    for name in ("ids", "timeline", "raw", "readings", "person", "target_value"):
        assert f'"{name}"' not in json.dumps(stored)


def test_transfer_does_not_learn_from_the_new_people(monkeypatch):
    cases, ctx = sample()
    panel = data.Panel(cases, np.ones(len(ctx), bool), ctx, {})

    def forbidden(*args):
        raise AssertionError("training in transfer")

    for name in ("train", "calibrate"):
        monkeypatch.setattr(m, name, forbidden)
    result = transfer.evaluate(panel, transfer.frozen(), prior.frozen())
    assert set(result["all"]["methods"]) == set(scoring.METHODS)
    assert result["all"]["meals"] == len(ctx)


def test_browser_reproduces_frozen_python_centers_and_both_radii():
    proc = subprocess.run(
        ["node", str(Path(__file__).with_name("world_meal_day.cjs"))],
        check=True,
        timeout=30,
        capture_output=True,
        text=True,
    )
    doc = json.loads(proc.stdout)
    example = doc["example"]
    hist = np.loadtxt(doc["demo"].splitlines(), delimiter=",", skiprows=1)
    np.testing.assert_allclose(
        m.history(hist[hist[:, 0] < 0]),
        [example["raw"][0], example["median"], example["iqr"]],
    )
    cases = doc["cases"]
    assert len(cases) == 27
    ctx = np.array([[v["start"], v["median"], v["iqr"]] for v in cases])
    raw = np.array([v["raw"] for v in cases])
    early = raw[:, 1:] - raw[:, 0, None]
    body = np.array([v["ref"] for v in cases])[:, [0, 1, 3, 7]]
    fit = transfer.frozen()
    predictions = m.predict(fit["weights"], early, body, ctx)
    radius = m.intervals(fit["radius"], ctx)
    base = prior.frozen()
    predictions.update(hour.m.issue(base["weights"]["60"], early, body))
    radius.update({k: np.full(len(ctx), v) for k, v in base["radius"].items()})
    for k in ["history", "scaled", "fixed", "matched", "decay_60", "residual_60"]:
        got = np.array([v["predictions"][k] for v in cases])
        np.testing.assert_allclose(
            got,
            np.column_stack([predictions[k], radius[k], radius[k]]),
            atol=1e-9,
            rtol=1e-12,
        )


def test_bilingual_day_note_preserves_controls_and_limits():
    current = paper.PAGE.read_text(encoding="utf-8")
    assert current == paper.render()
    assert "<script" not in current and "default-src 'none'" in current
    assert current.count("<figure>") == current.count("<table>") == 4
    for term in (
        "22.91",
        "21.70",
        "72.5%",
        "80.5%",
        "−1.21",
        "−0.19",
        "−2.23",
        "11 of 14",
        "10.13026/hv8f-3w60",
        "10.13026/aw6y-fc44",
        "ODC Attribution",
        "CC BY 4.0",
        transfer.LOCK,
        m.PLAN,
        "#world/calibration/meals/day",
        "MEAL_DAY.md",
    ):
        assert term in current
    assert (
        paper.PAGE.with_name("index.html")
        .read_text(encoding="utf-8")
        .count('href="meal-day.html"')
        == 1
    )
