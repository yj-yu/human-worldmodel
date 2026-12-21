"""Exercise shared and action-specific memory with generated arrays."""

from __future__ import annotations

import json
import shutil
import subprocess
from collections import Counter
from dataclasses import replace
from pathlib import Path
from xml.etree import ElementTree

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import dual_cgm_data as d
from tools.evidence import meal_common as m
from tools.evidence import meal_common_data as data
from tools.evidence import meal_common_verify as verify

W = m.Weights(0.5584350277274318, 0.22959874940561434, 0.16768550)


def release():
    rng = np.random.default_rng(202)
    n = 10
    first = rng.normal(20, 25, (n, 4, 2, 8))
    later = rng.normal(5, 12, (n, 4, 2, 8)) + 0.75 * first
    time = np.broadcast_to((0, 400000), (n, 4, 2)).copy()
    time += np.arange(4)[None, :, None] * 86400
    lunch = rng.normal(15, 10, (n, 3, 2, 8))
    start = np.broadcast_to([3 * 86400 + data.GAP, 400000, 510000], (n, 3)).copy()
    mask = np.arange(n) > 7
    return data.Release(d.Panel(first, later, time), lunch, start, mask)


def test_lunch_requires_a_single_label_and_complete_observations():
    meal = data.LUNCHES[0]

    def window(t):
        return [
            d.Reading(
                60 * (t + j),
                (100 + j, 110 + 2 * j),
                "lunch" if not j else "",
                meal if not j else (),
                100.0,
            )
            for j in range(-180, 121)
        ]

    counts = Counter()
    entries = window(300)
    values, times = d.aggregate(entries, counts, lunches=data.LUNCHES)
    assert counts == Counter(lunches=1, matchingLunches=1, usable=1)
    np.testing.assert_array_equal(values[0, 0, 0, 1], 2 * (d.MINUTES + 10))
    assert np.isnan(values[:, 1:]).all() and times[0, 0] == 180 * 60
    for j, mod in [
        (180, {"consumed": 99}),
        (30, {"meal": "drink"}),
        (300, {"values": (np.nan, 100)}),
    ]:
        altered = entries.copy()
        altered[j] = replace(entries[j], **mod)
        assert np.isnan(d.aggregate(altered, Counter(), lunches=data.LUNCHES)[0]).all()
    assert np.isnan(
        d.aggregate(entries + window(2000), Counter(), lunches=data.LUNCHES)[0]
    ).all()
    assert np.isnan(d.aggregate(entries, Counter())[0]).all()


def test_training_hides_both_foods_and_keeps_equal_person_weights():
    rng = np.random.default_rng(303)
    x = rng.normal(size=(5, 4, 2, 8)) * 10
    x[:, :, 1] = x[:, :, 0] * 0.75 + 7
    x[0, 0, 1] = np.nan
    x[1, 0, 0] = np.nan
    weights, n = m.fit(x)
    assert n == 5
    pairs = []
    for i, person in enumerate(x):
        mean = np.nanmean(np.nanmean(np.delete(x, i, axis=0), axis=2), axis=0)
        rows = []
        for j in range(4):
            for k in range(j + 1, 4):
                if not np.isfinite(person[[j, k]]).all():
                    continue
                support = [
                    f
                    for f in range(4)
                    if f not in (j, k) and np.isfinite(person[f, 0]).all()
                ]
                u = (person[support, 0] - mean[support]).mean(axis=0)
                z = (person[[j, k], 1] - mean[[j, k]]).mean(axis=0)
                rows.append([(z * u).mean(), np.mean(u**2)])
        pairs.append(np.mean(rows, axis=0))
    cross, energy = np.mean(pairs, axis=0)
    assert weights.common == pytest.approx(np.clip(cross / (energy + 25), 0, 1))
    assert m.fit(x[::-1])[0].detail == pytest.approx(weights.detail)
    assert m.fit(x[:, ::-1])[0].common == pytest.approx(weights.common)
    with pytest.raises(ValueError):
        m.fit(x[:, :2])
    x[2, 1, 1, 4] = np.nan
    with pytest.raises(ValueError):
        m.fit(x)
    # A large shared effect can saturate the training constraint.
    structured = np.broadcast_to(
        (np.arange(5.0)[:, None, None, None] - 2) * 50, (5, 4, 2, 8)
    ).copy()
    structured[:, :, 1] *= 3
    assert m.fit(structured)[0].common == 1
    structured[:, :, 1] *= -1
    assert m.fit(structured)[0].common == 0


def test_shared_shift_cancels_and_choices_do_not_depend_on_other_choices():
    r = release()
    x = r.panel.first[0]
    keep = np.arange(10) != 0
    base, _ = m.reference(r.panel.first, keep)
    mu, _ = m.reference(r.lunches, keep)
    y = m.predict(base, x, mu, W)
    alone = m.predict(base, x, mu[1:2], W)
    for k, v in y.items():
        np.testing.assert_allclose(v[1], alone[k][0])
    m.check_contrast(y, "mean", ("common", "fullOffset", "detailWeight"))
    with pytest.raises(ArithmeticError):
        m.check_contrast(y, "mean", ("gain",))
    np.testing.assert_allclose(
        y["common"] - mu, np.broadcast_to(W.common * (x - base).mean(axis=0), mu.shape)
    )
    p = m.repeated(base, x, W)
    m.check_contrast(p, "shrink", ("separate",))
    np.testing.assert_allclose(p["separate"].mean(axis=0), p["common"].mean(axis=0))
    np.testing.assert_array_equal(m.predict(base[:0], x[:0], mu, W)["common"], mu)
    with pytest.raises(ValueError):
        m.predict(base, x[:2], mu, W)
    with pytest.raises(ValueError):
        m.predict(base, x, mu[:, :, :7], W)
    with pytest.raises(ValueError):
        m.predict(base, x * np.nan, mu, W)


def test_timing_support_and_target_isolation():
    r = release()
    assert r.repeated().all()
    r.panel.starts[3, 2, 1] = 3 * 86400 + data.GAP - 1
    assert not r.repeated()[3]
    r.panel.starts[0, 1, 0] = -1
    r.panel.first[0, 1] = np.nan
    r.starts[1, 0] -= 1
    assert not r.later_lunches()[0].any()
    assert r.later_lunches()[1].tolist() == [False, True, True]
    p = m.lunches(r, W)
    assert (p.people, p.meals, p.pairs) == (7, 20, 19)
    assert m.lunches(r, W, include_prior=True).people == 9
    assert m.breakfasts(r, W).people == 8
    # The first participant evaluated is index 1. Their outcomes are never
    # in their own priors. Neither breakfast labels nor meal timestamps
    # from the test period are passed into the transition.
    keep = np.arange(len(r.starts)) != 1
    base, _ = m.reference(r.panel.first, keep)
    menu, _ = m.reference(r.lunches, keep)
    changed = replace(r, lunches=r.lunches.copy())
    changed.lunches[1] += 200
    np.testing.assert_array_equal(m.reference(changed.lunches, keep)[0], menu)
    y = m.predict(base, r.panel.first[1], menu[1:], W)
    for k in y:
        np.testing.assert_allclose(
            p.by_person[k][0, 1], m.loss(y[k], r.lunches[1, 1:, ::-1])
        )
    # Earlier development cases are excluded also from references when requested.
    clean = m.lunches(r, W, clean_site=True)
    r.lunches[r.developed] += 1000
    r.panel.first[r.developed] *= 7
    other = m.lunches(r, W, clean_site=True)
    for key, cost in clean.by_person.items():
        np.testing.assert_allclose(other.by_person[key], cost)
    # A meal with only four other complete labels loses support.
    r.lunches[5:, 0] = np.nan
    r.starts[5:, 0] = -1
    assert m.lunches(r, W).meals == 14
    ref, n = m.reference(r.lunches, keep)
    assert n[0] == 4 and np.isnan(ref[0]).all()


def test_summary_keeps_people_equal_and_averages_losses_for_donors():
    r = release()
    r.starts[0, 0] -= 10
    scores = m.lunches(r, W)
    summary = m.summary(scores)
    assert summary["people"] == 8
    keep = np.arange(10) > 0
    base, _ = m.reference(r.panel.first, keep)
    menu, _ = m.reference(r.lunches, keep)
    costs = []
    for src in r.panel.first[1:]:
        est = m.predict(base, src, menu[1:], W)["common"]
        costs.append(m.loss(est, r.lunches[0, 1:, ::-1]))
    np.testing.assert_allclose(scores.by_person["other"][0, 1], np.mean(costs, axis=0))
    for j, side in enumerate(("same", "switched")):
        table = summary[side]
        assert table["contrast"]["comparison"]["tied"] == 8
        x = scores.by_person["common"][:, j, 0].mean(axis=1)
        assert table["level"]["mae"]["common"] == pytest.approx(x.mean())
        np.testing.assert_allclose(
            m.summary(m.lunches(r.subset(slice(None, None, -1)), W))[side]["level"][
                "mae"
            ]["common"],
            x.mean(),
        )
    assert "omitted" in m.summary(m.collect([], 0, 0))
    assert len(m.omission(r, W)) == 2


@pytest.mark.skipif(shutil.which("node") is None, reason="Node required")
def test_javascript_updates_replace_forget_and_recover():
    r = release()
    assert verify.check(verify.site(r, W), W) == 140
    script = """
const assert=require("node:assert/strict")
require(process.argv[1])
const M=HWMStudio.MealCommon
assert.throws(()=>M.create(3))
const a=M.create(2)
assert.deepEqual(a.novel([10,20]),[10,20])
const src=[-10,20],val=[-5,40]
a.add("a",src,val)
src[0]=500
val[1]=500
a.add("b",[5,10],[15,20])
const before=a.repeat("a")
a.state().offset.fill(12345)
for(const bad of [[0],["2",0],[Infinity,0],[2,NaN],[undefined,0],[0,10001],null]) {
 assert.throws(()=>a.add("a",[0,0],bad))
 assert.throws(()=>a.add("b",bad,[0,0]))
 assert.throws(()=>a.novel(bad))
}
assert.throws(()=>a.repeat("unknown"))
assert.throws(()=>a.add(null,[0,0],[0,1]))
assert.throws(()=>a.add({},[0,0],[0,1]))
assert.deepEqual(a.repeat("a"),before)
assert.deepEqual(a.state(),{count:2,offset:[7.5,15]})
a.add("b",[5,10],[0,-10])
assert.deepEqual(a.state(),{count:2,offset:[0,0]})
const x=a.repeat("a"),y=a.repeat("b"),z=a.novel([5,10])
for(const j of [0,1])assert.ok(Math.abs((x[j]-z[j])+(z[j]-y[j])+(y[j]-x[j]))<1e-12)
assert.equal(a.remove("b"),true)
assert.equal(a.remove("b"),false)
assert.deepEqual(a.state(),{count:1,offset:[5,20]})
a.clear()
assert.throws(()=>a.repeat("a"))
assert.deepEqual(a.novel([7,8]),[7,8])
"""
    subprocess.run(["node", "-e", script, str(verify.JS)], check=True)


def test_local_recordings_share_no_target_feedback_and_keep_one_person_one_vote():
    pytest.importorskip("scipy")
    from tools.evidence import meal_common_study as s
    from tools.evidence import meal_memory as logs

    base = logs.frozen()
    rng = np.random.default_rng(774)
    X = rng.normal(size=(6, 2, 12))
    y = X @ base + 10
    records = [logs.Recording(i, np.zeros((6, 4)), X, y) for i in range(6)]
    assert len(list(verify.logs(records, base, W))) == 6
    records.append(replace(records[-1], y=y.copy()))
    records[-1].y[3:5] += 30
    changed = list(verify.logs(records, base, W))
    assert changed[0] == changed[-1]
    summary = s.portable(records, W)
    assert summary["people"] == 6 and summary["recordings"] == 7
    assert summary["level"]["mae"]["common"] == pytest.approx(
        10 + 30 / 12 - 10 * W.common
    )
    assert summary["contrast"]["mae"]["common"] == pytest.approx(0)
    assert "omitted" in s.portable(records[:3], W)


def test_published_summary_is_aggregate_and_rebuilds_figure():
    from tools.evidence import meal_common_plot as plot
    from tools.evidence import meal_repeats_data as train

    row = json.loads(Path(m.__file__).with_name("meal_common_results.json").read_text())
    assert row["wu"] == train.CGM_SHA256 and row["archive"] == d.SHA
    assert row["trainingPeople"] == 36 and row["seed"] == m.SEED
    assert row["weights"]["common"] == pytest.approx(W.common)
    assert row["weights"]["detail"] == pytest.approx(W.detail)
    assert row["forecastChecks"] == {
        "cgmacros": 430,
        "earlier": 430,
        "brno": 112,
        "duke": 18,
    }
    flow = row["selection"]
    assert flow["matchingLunches"] == sum(
        flow[k]
        for k in (
            "usable",
            "notExplicit100",
            "overlap",
            "shortRunIn",
            "irregularGrid",
            "missingSignal",
            "notUnique",
        )
    )
    assert flow["firstComplete"] == 31 and flow["atLeastTwoOutsideDevelopment"] == 21
    main = row["primary"]
    assert [main[k] for k in ("people", "meals", "pairs")] == [21, 72, 93]
    assert main["switched"]["level"]["comparison"]["limits"][0] > 0
    assert row["repeated"]["switched"]["level"]["comparison"]["limits"][1] < 0
    for name in ("primary", "early", "inclusive", "excludeFromReference", "repeated"):
        result = row[name]
        for mode in ("same", "switched"):
            task = result[mode]
            level = task["level"]
            comp = level["comparison"]
            ref, pred = (
                ("shrink", "separate") if name == "repeated" else ("mean", "common")
            )
            assert comp["change"] == pytest.approx(
                level["mae"][pred] - level["mae"][ref]
            )
            assert task["contrast"]["mae"][ref] == task["contrast"]["mae"][pred]
            assert task["contrast"]["comparison"]["tied"] == result["people"]
            assert comp["limits"][0] <= comp["change"] <= comp["limits"][1]
            for k, x in level["mae"].items():
                assert x == pytest.approx(
                    np.mean([v[k] for v in level["byHistorySensor"].values()])
                )
    assert not {
        "persons",
        "observations",
        "traces",
        "outcomes",
        "templates",
        "records",
    }.intersection(row)
    svg = plot.render(row)
    assert svg == plot.PLOT.read_text()
    assert len(ElementTree.fromstring(svg)) > 3
