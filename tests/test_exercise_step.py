"""All simulated inputs. No reference to an exercise record is needed by CI."""

import json
from collections import Counter
from dataclasses import replace

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import exercise_step_data as d
from tools.evidence import exercise_step_fit as fit
from tools.evidence import exercise_step_model as m
from tools.evidence import exercise_step_score as s
from tools.evidence import exercise_step_transfer as transfer


def ride(t):
    span = (t - 1) // 30 * 30
    return [
        t,
        1 + t / 1500,
        0.8 + t / 1200,
        20 + t / 180,
        19 + t / 90,
        99 + t / 6,
        d.nominal(span),
        int(span >= 300),
    ]


def series(seconds=780):
    return np.array([ride(t) for t in range(3, seconds + 1, 3)])


def exercise(n=10):
    files = []
    for i in range(n):
        q = series(780 - i * 30)
        q[:, 1:6] *= 1 + 0.01 * i
        files.append((i, q))
    return d.summarize(files, True)[0]


def test_nominal_steps_and_clock_boundaries_are_left_open_right_closed():
    assert [d.nominal(k) for k in (0, 270, 300, 420, 540, 660, 750)] == [
        75,
        75,
        100,
        130,
        160,
        190,
        190,
    ]
    for k in (-30, 12, 780):
        with pytest.raises(ValueError):
            d.nominal(k)
    a = series()
    bins = d.compress(a, Counter(), True)
    assert len(bins) == 26
    np.testing.assert_allclose(bins[300], a[90:100, 1:6].mean(0))
    np.testing.assert_allclose(bins[330], a[100:110, 1:6].mean(0))
    full, _ = d.windows([(9, bins)], 4, (300,))
    np.testing.assert_allclose(full.power, [[75] * 4 + [100] * 4])
    np.testing.assert_allclose(
        full.history[0], np.array([bins[i] for i in (210, 240, 270, 300)])
    )
    assert full.truth[0, 0, 0] == bins[330][0]
    # Five of ten matching rows suffice. A single CoolDown row stops the ride.
    a[100:105, -2] = 190
    assert len(d.compress(a, Counter(), True)) == 26
    a[105, -2] = 160
    assert len(d.compress(a, Counter(), True)) == 10
    a[105, -2:] = [100, 2]
    assert len(d.compress(a, Counter(), True)) == 10
    with pytest.raises(ValueError):
        d.compress(a[::-1], Counter(), True)


def test_gaps_exclude_windows_without_joining_or_peeking_ahead():
    a = series()
    bins = d.compress(a, Counter(), True)
    # Replace one bin by a short burst, then corrupt everything after 6 min.
    a[(a[:, 0] > 120) & (a[:, 0] <= 138), 1] = np.nan
    a[(a[:, 0] > 360), 1:6] = 0.01
    c = Counter()
    other = d.compress(a, c, True)
    assert 150 not in other and c["incomplete"] == 1
    np.testing.assert_array_equal(bins[360], other[360])
    w, excluded = d.windows([(0, other)], 2, (150, 180, 270, 360))
    assert excluded["history"] == 2 and list(w.end) == [270, 360]
    np.testing.assert_array_equal(w.history[1, -1], bins[360])
    with pytest.raises(ValueError):
        d.windows([(0, other)], 2, (90,))


def test_clock_reset_duplicate_and_weighted_mean():
    a = series(120)[:, :5]
    a[1, 0] = 4
    raw = np.concatenate((a[:10], a[9:], a))
    counts = Counter()
    files = list(d.blocks(raw, counts, False))
    assert counts["ties"] == 1 and counts["restarts"] == 1
    for segment in files:
        np.testing.assert_array_equal(segment, a)
    with pytest.raises(ValueError):
        list(d.blocks(raw, counts, True))
    means = d.compress(a, counts, False, duration=True)
    expected = np.average(a[1:10, 1:], axis=0, weights=np.diff(a[:10, 0]))
    np.testing.assert_allclose(means[30], expected)
    # Moving the first breath of the next bin cannot change the previous mean.
    a[10, 1:] = 999
    np.testing.assert_allclose(
        d.compress(a, counts, False, duration=True)[30], expected
    )


def test_mechanical_rule_matches_fine_time_integration_and_has_no_further_input():
    g = exercise(1)
    w, _ = d.windows(g, 4, (300, 420))
    pred = m.mechanical(w.history, w.power)
    for k, power in enumerate(w.power):
        u = np.arange(0.005, 240, 0.01)
        extra = sum(
            0.0108 * v * (1 - np.exp(-np.maximum(0, u - 30 * j) / 45))
            for j, v in enumerate(np.diff(power), 1)
        )
        steps = extra.reshape(8, -1).mean(1)
        np.testing.assert_allclose(
            pred[k],
            np.mean(w.history[k, :, 0] - steps[:4]) + steps[4:],
            atol=1e-9,
            rtol=0,
        )
    late = w.power.copy()
    late[:, -1] += 20
    alt = m.mechanical(w.history, late)
    np.testing.assert_array_equal(pred[:, :3], alt[:, :3])
    assert (alt[:, -1] > pred[:, -1]).all()


def test_ridge_is_weighted_per_rider_and_has_unpenalized_intercept():
    train, _ = d.windows(exercise())
    model = fit.fit(train, neural=False)
    weight = m.masses(train.group)
    np.testing.assert_allclose(np.bincount(train.group, weights=weight), [0.1] * 10)
    x = m.inputs(train.history, train.power, "action")
    y = (train.truth[:, 0] - train.history[:, -1]) / m.DELTA
    A = np.column_stack([np.ones(len(x)), x])
    fake = np.eye(A.shape[1])[1:] * np.sqrt(m.PENALTY)
    coeff = np.linalg.lstsq(
        np.vstack((A * np.sqrt(weight[:, None]), fake)),
        np.vstack((y * np.sqrt(weight[:, None]), np.zeros((len(fake), 5)))),
        rcond=None,
    )[0]
    np.testing.assert_allclose(m.evaluate(x, model["action"]), A @ coeff, atol=1e-10)


def test_each_prediction_uses_only_past_state_and_current_instruction():
    g = exercise(1)
    w, _ = d.windows(g, 4, (300,))
    models = transfer.frozen()
    alt = w.power.copy()
    alt[:, 6:] = 130
    for name in s.BIKE:
        pred = m.rollout(w.history, 4, models, name, w.power)
        different = m.rollout(w.history, 4, models, name, alt)
        assert np.isfinite(pred).all()
        np.testing.assert_array_equal(pred[:, :2], different[:, :2])
        if name in ("action", "neural", "mechanical"):
            assert not np.array_equal(pred, different)
        else:
            np.testing.assert_array_equal(pred, different)
        # There is no truth argument in the rollout API.
        tampered = replace(w, truth=np.full_like(w.truth, 13.0))
        np.testing.assert_array_equal(pred, s.ahead(tampered, models, [name])[name])
    with pytest.raises(ValueError):
        m.rollout(w.history, 4, models, "neural")
    with pytest.raises(ValueError):
        replace(w, history=w.history[:, 1:])


def test_complete_people_are_excluded_even_with_many_episodes():
    g = exercise()
    w, _ = d.windows(g)
    visits, _ = d.windows(g, 2, m.ONSET)
    calls = []

    def calculate(train):
        calls.append(set(train.group))
        return fit.fit(train, neural=False)

    outputs, counts = s.evaluate_cv(
        w, {"visits": visits}, fit=calculate, methods=["action", "hold", "mechanical"]
    )
    for j, v in enumerate(calls):
        assert v == set(range(10)) - {j, j + 5}
        assert counts[j]["held_out"] == 2
    result = s.score(visits, outputs["visits"])
    assert result["people"] == 10 and result["steps"] == 2
    assert len(result["metrics"]["oxygen"]["models"]["action"]["by_step"]) == 2
    assert s.paired(np.array([-1.0]), s.bootstrap(1))["interval"] is None
    assert json.dumps(result, allow_nan=False)


def test_scores_respect_code_level_pairing_and_gate():
    g = exercise(2)
    w, _ = d.windows(g)
    estimates = {
        "joint": w.truth[:, :, :4] + np.where(w.group[:, None, None] == 0, 0.01, 0.05),
        "own": w.truth[:, :, :4] + 0.06,
        "hold": w.truth + 0.07,
    }
    r = s.score(w, estimates)
    h = r["metrics"]["oxygen"]
    assert h["models"]["joint"]["mae"] == pytest.approx(0.03)
    assert h["paired"]["joint-own"]["lower"] == 2 and transfer.meets(r)
    estimates["hold"] = w.truth
    assert not transfer.meets(s.score(w, estimates))


def test_treadmill_clock_keeps_the_same_seconds_in_all_excel_representations():
    from datetime import time, timedelta

    from tools.evidence import treadmill_gas as g

    for at in (time(0, 2, 34), timedelta(seconds=154), 154 / 86400, "02:34"):
        assert g.elapsed(d.excel_clock(at)) == 154
    for bad in (time(0, 2, 34, 230000), timedelta(days=1), timedelta(seconds=-1)):
        with pytest.raises(ValueError):
            g.elapsed(d.excel_clock(bad))


def test_independent_binning_solver_and_physics_on_artificial_rides():
    from tools.evidence import exercise_step_verify as other

    rows = [(i, series(780 - 30 * i)) for i in range(5)]
    grouped = other.bin_agreement(rows, True)
    training = d.windows(grouped)[0]
    targets = d.windows(grouped, 4, m.ONSET)[0]
    coefficients = other.solve(training)
    np.testing.assert_allclose(
        other.propagate(targets, coefficients),
        m.rollout(
            targets.history, 4, fit.fit(training, neural=False), "action", targets.power
        ),
        atol=1e-10,
    )
    np.testing.assert_allclose(
        other.physics(targets), m.mechanical(targets.history, targets.power), atol=1e-11
    )
    gas = [(i, x[:, :5]) for i, x in rows]
    for offset, weighted in [(0, False), (15, False), (0, True)]:
        other.bin_agreement(gas, False, offset, weighted)


def test_recorded_exercise_and_transfer_results_are_separate():
    from hashlib import sha256

    a, b = [json.loads(p.read_bytes()) for p in (m.CV, m.TRANSFER)]
    assert (
        a["sha256"]
        == b["sha256"]
        == sha256(m.FIT.read_bytes()).hexdigest()
        == transfer.SHA
    )
    assert a["primary"] and a["primary_shift"] and a["power"]
    assert not a["neural"] and not b["transfer"]
    r = a["nominal"]["tasks"]["minute"]
    assert (r["people"], r["issues"]) == (46, 178)
    assert r["metrics"]["oxygen"]["paired"]["action-mechanical"]["lower"] == 41
    assert (
        a["nominal"]["tasks"]["steady"]["metrics"]["oxygen"]["paired"][
            "action-mechanical"
        ]["interval"][0]
        > 0
    )
    assert sum(x["nominal"]["issues"] for x in b["studies"].values()) == 3016
    for x in b["studies"].values():
        for t in x.values():
            assert not transfer.meets(t) and "pulse" not in t["metrics"]
            assert (
                t["metrics"]["oxygen"]["models"]["joint"]["mae"]
                > t["metrics"]["oxygen"]["models"]["hold"]["mae"]
            )


def test_studio_predictions_match_frozen_numpy_and_arrive_in_order():
    import subprocess

    from tools.evidence import exercise_step_assets as asset

    assert asset.script().encode() == asset.DEST.read_bytes()
    exported = asset.values()
    assert exported["raw"].encode() == m.FIT.read_bytes()
    assert len(exported["cycling"]["long"]["curve"]["history"]) == 4
    assert exported["cycling"]["minute"]["count"] == 178
    assert "pulse" not in exported["outside"]["walk"]["signals"]
    assert exported["later"]["pairs"]["action-mechanical"]["lower"] == 42
    rng = np.random.default_rng(984)
    n = 24
    levels = m.LEVEL + rng.uniform(0, 1, (n, 1, 5)) * m.DELTA * 5
    h = levels + rng.normal(0, 0.38, (n, 4, 5)) * m.DELTA
    y = levels + rng.normal(0, 0.33, (n, 4, 5)) * m.DELTA
    w = rng.uniform(75, 190, (n, 8))
    w[0] = [75] * 4 + [100] * 4
    w[1] = [190] * 8
    modes = m.FULL + m.GAS + m.ANCHORS
    code = """
const dir = process.argv[1]+'/hwm_exercise_step_';
const S = globalThis.HWMStudio = {};
require(dir+'data.js');
require(dir+'model.js');
const {modes,h,w,y} = JSON.parse(require('node:fs').readFileSync(0,'utf8'));
const digest=require('node:crypto').createHash('sha256').update(S.ExerciseStepData.raw).digest('hex');
const M=S.ExerciseStepModel;
const rows=modes.map(k=>h.map((row,i)=>{
  const steps=[1,2,3,4].map(t=>M.rollout(row,t,k,w[i].slice(0,4+t)));
  const arrivals=[0,1,2,3,4].map(t=>M.replay(row,w[i],k,y[i].slice(0,t)));
  return {steps,arrivals};
}));
process.stdout.write(JSON.stringify({rows,digest,h,w,y}));
"""
    raw = {"modes": modes, "h": h.tolist(), "w": w.tolist(), "y": y.tolist()}
    out = json.loads(
        subprocess.check_output(
            ["node", "-e", code, asset.DEST.parent],
            input=json.dumps(raw).encode(),
            timeout=40,
        )
    )
    assert out["digest"] == exported["digest"] == transfer.SHA
    assert all(out[k] == raw[k] for k in ("h", "w", "y"))
    state = np.concatenate((h, y), axis=1)
    models = json.loads(exported["raw"])["models"]
    for mode, rows in zip(modes, out["rows"], strict=True):
        path = m.rollout(h, 4, models, mode, w)
        for i in range(4):
            actual = [r["steps"][i] for r in rows]
            np.testing.assert_allclose(actual, path[:, : i + 1], atol=1e-10, rtol=0)
        current = path.copy()
        for i in range(5):
            if 0 < i < 4:
                current[:, i:] = m.rollout(
                    state[:, i : i + 4], 4 - i, models, mode, w[:, i:]
                )
            reports = [r["arrivals"][i] for r in rows]
            assert all(r["completed"] == i for r in reports)
            for key, expect in (("initial", path), ("series", current)):
                np.testing.assert_allclose(
                    [r[key] for r in reports], expect, atol=1e-10, rtol=0
                )
            if i:
                expected = current[:, :i] - y[:, :i, : path.shape[-1]]
                np.testing.assert_allclose(
                    [r["errors"] for r in reports], expected, atol=1e-10, rtol=0
                )
            else:
                assert all(r["errors"] == [] for r in reports)


def test_studio_exercise_history_and_motion_contracts():
    import subprocess
    from pathlib import Path

    subprocess.run(
        ["node", Path(__file__).with_name("world_exercise_step.cjs")],
        check=True,
        timeout=120,
    )


def test_followup_training_split_temporal_boundaries_and_control_inputs():
    from tools.evidence import exercise_step_controls as c

    groups = exercise()
    train = d.windows(groups)[0]
    # Only one synthetic rider finishes the last stage, so no
    # reference can be estimated for that person's fold.
    full = d.windows(groups, 4, m.ONSET)[0]
    with pytest.raises(ValueError, match="no training episode"):
        c.outside_fold(train, {"long": full})
    all_cases = d.windows(groups, 4, m.ONSET[:-1])[0]
    outer = all_cases.group % 5 == 0
    a, b = all_cases.keep(~outer), all_cases.keep(outer)
    models = c.fit_linear(train.keep(train.group % 5 != 0))
    with pytest.raises(ValueError, match="stage"):
        c.stage_reference(a, a)
    h, p = c.update(b)
    np.testing.assert_array_equal(h[:, :2], b.history[:, 2:])
    np.testing.assert_array_equal(h[:, 2:], b.truth[:, :2])
    np.testing.assert_array_equal(p, b.power[:, 2:])
    after = b.truth.copy()
    after[:, 2:] *= 3
    later = replace(b, truth=after)
    np.testing.assert_array_equal(c.update(later)[0], h)
    for elapsed in (0, 2):
        np.testing.assert_array_equal(
            c.stage_reference(a, b, elapsed), c.stage_reference(a, later, elapsed)
        )
        with pytest.raises(ValueError, match="stage"):
            c.stage_reference(a, b, elapsed + 1)
    initial = c.predict(models, b.history, b.power, "previous")
    change = b.power.copy()
    change[:, 4] = 93
    changed = c.predict(models, b.history, change, "previous")
    np.testing.assert_array_equal(initial[:, 0], changed[:, 0])
    assert not np.array_equal(initial[:, 1], changed[:, 1])
    single = c.predict(models, b.history, b.power, "single")
    x = b.history.copy()
    x[:, :, 1:] *= 1.9
    np.testing.assert_array_equal(
        single[:, :, 0], c.predict(models, x, b.power, "single")[:, :, 0]
    )
    for k, end in enumerate(b.end):
        idx = a.end == end
        step = (a.truth[idx] - a.history[idx].mean(1, keepdims=True)).mean(0)
        np.testing.assert_allclose(
            c.stage_reference(a, b)[k], b.history[k].mean(0) + step
        )
    z = c.outside_fold(train, {"long": all_cases})["long"]
    assert all(np.isfinite(p).all() for p in z.values())
    np.testing.assert_allclose(
        z["updated"][outer], m.rollout(h, 2, models, "action", p)
    )
    with pytest.raises(ValueError):
        c.fit_linear(a)
    with pytest.raises(ValueError):
        c.update(train)


def test_followup_scores_and_public_curves_keep_the_denominators_separate():
    from tools.evidence import exercise_step_assets as asset
    from tools.evidence import exercise_step_replay as replay

    report = json.loads(asset.read("controls", replay.DIGEST))
    bundle = asset.followup()
    assert report["followup"] == bundle["method"]
    assert bundle["first"]["count"] == 178 and bundle["second"]["count"] == 172
    stages = bundle["stages"]
    assert {k: v["n"] for k, v in stages.items()} == {
        "75": 46,
        "100": 46,
        "130": 46,
        "160": 43,
        "190": 37,
    }
    for watts, row in stages.items():
        assert set(row) == {
            "from",
            "to",
            "n",
            "history",
            "observed",
            "stage",
            "action",
            "updated",
            "updated_stage",
            "scores",
        }
        assert int(watts) == row["to"]
        for name in (
            "history",
            "observed",
            "stage",
            "action",
            "updated",
            "updated_stage",
        ):
            y = np.array(row[name])
            assert y.shape == (2 if "updated" in name else 4, 5)
            assert np.isfinite(y).all() and y.min() > 0
        for mode in ("action", "updated", "updated_stage"):
            for j, signal in enumerate(m.SIGNALS):
                diff = (
                    np.asarray(row[mode])[-2:, j] - np.asarray(row["observed"])[-2:, j]
                )
                score = row["scores"][signal][mode]
                assert abs(diff.mean() - score["bias"]) < 2e-8
                assert np.abs(diff).mean() <= score["mae"] + 2e-8
    for offset in ("nominal", "sensitivity"):
        x = report[offset]
        pairs = x["minute"]["metrics"]["oxygen"]["paired"]
        assert pairs["action-stage"]["interval"][1] > 0
        assert pairs["action-single"]["interval"][1] < 0
        for i, a in enumerate(m.SIGNALS):
            obs = x["long_second"]["metrics"][a]["paired"]
            assert obs["updated-action"]["interval"][1] < 0
            assert (obs["updated-updated_stage"]["interval"][1] > 0) == (i == 0)


def test_second_fitter_and_masked_protocol_check():
    from tools.evidence import exercise_step_controls as c
    from tools.evidence import exercise_step_replay as r

    groups = exercise()
    train = d.windows(groups)[0]
    w = d.windows(groups, 4, m.ONSET[:-1])[0]
    main = c.outside_fold(train, {"long": w})["long"]
    audit = r.estimate(train, {"long": w})["long"]
    for k, out in main.items():
        np.testing.assert_allclose(out, audit[k], rtol=0, atol=1e-10)
    second = r.follow(w)
    assert second.steps == 2
    np.testing.assert_array_equal(second.end, w.end + 60)
    np.testing.assert_array_equal(second.history, c.update(w)[0])
    with pytest.raises(ValueError, match="insufficient"):
        r.stages(w.keep(w.group < 2), audit)
    with pytest.raises(ValueError, match="unknown"):
        r.augmented(train, "wrong")


def test_script_free_study_renders_the_frozen_replay_and_both_controls():
    from tools.evidence import exercise_step_paper as paper

    report = paper.render()
    assert paper.PAGE.read_text(encoding="utf-8") == report
    assert "<script" not in report and "default-src 'none'" in report
    assert report.count('role="img"') == 25
    assert report.count('class="panel w') == 25
    for w in (75, 100, 130, 160, 190):
        for key in paper.CHANNELS:
            assert f'class="panel w{w} {key}"' in report
            assert f"#w{w}:checked~#{key}:checked" in report
    for item in (
        paper.PLAN,
        paper.LOCK,
        paper.FOLLOWUP,
        paper.RESULT,
        "CC BY 4.0",
        "45.52",
        "46.91",
        "53.79",
        "15.4%",
        "38.0%",
        "−0.74",
        "−4.67",
        "+3.07",
        "8.44",
        "18 riders",
    ):
        assert item in report
    assert report.count("https://doi.org/") == 4
    assert (
        paper.PAGE.with_name("index.html")
        .read_text()
        .count('href="exercise-step.html"')
        == 1
    )
    assert '/update"' in report
