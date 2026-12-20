"""Synthetic checks for forward-only timing, splits and exported recurrence."""

from __future__ import annotations

from collections import Counter

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import rollout_data as data
from tools.evidence import rollout_model as model
from tools.evidence import rollout_score as score
from tools.evidence import rollout_train as train


def examples():
    n = 16
    t = np.arange(48, dtype=float)
    a = np.arange(n, dtype=float)[:, None]
    readings = np.stack(
        [99 + 12 * np.sin((t + a) * 0.2), 74 + 18 * np.sin((t + a * 0.25) * 0.41)],
        axis=-1,
    )
    logs = np.zeros((n, 48, 16), dtype=np.float32)
    logs[:, :, 12:] = 1
    logs[:, 29, 2:6] = [1, 0.84, 0.4, 0.25]
    logs[:, 34:40, 7] = 1
    return data.Windows(np.array([0, 0, 0, *range(1, 14)]), logs, readings)


def test_left_closed_bins_and_later_beat_only():
    counts = Counter()
    # A beat at exactly 5 min cannot alter the bin that has just ended.
    q = np.arange(0, 301000, 1000)
    q[-1] = 300100
    v = data.causal_pulse(data.EPOCH, q, counts, np.r_[np.diff(q), 0])
    assert v == {0: 60.0}
    assert counts["rr_matches_next"] == 300
    assert data.causal_pulse(data.EPOCH, np.arange(90) * 1000, Counter()) == {}
    assert data.causal_pulse(data.EPOCH, np.arange(91) * 1000, Counter()) == {0: 60.0}
    assert data.causal_pulse(data.EPOCH, np.arange(91) * 500, Counter()) == {0: 120.0}
    # At midnight the prior file's terminal RR has no effect.
    assert (
        data.causal_pulse(data.EPOCH, np.array([0, 0, -1, 200000, 86400000]), Counter())
        == {}
    )
    assert data.glucose(
        [("2000-01-01 00:04:59", "5.0"), ("2000-01-01 00:05:00", "6")], counts
    ) == {0: 5 * 18.0182, 1: 6 * 18.0182}


def test_actions_use_elapsed_fraction_and_keep_missing_dose():
    counts = Counter()
    acts = list(
        data.activity_rows(
            "Activity Type;Date;Duration\nTrail Running;2000-01-01 00:03:30;00:05:00",
            counts,
        )
    )
    acts += list(
        data.sleep_rows(
            "Date;Sleep_Start;Sleep_End\n2000-01-01;23:01;00:01\n2000-01-02;;", counts
        )
    )
    meals = [
        ("2000-01-01 00:05:00", 20, 10, 10),
        ("2000-01-01 00:08:00", 30, 10, 15),
        ("2000-01-01 00:11:00", 30, None, 15),
    ]
    x = data.logs(0, 4, meals, acts, counts)
    np.testing.assert_allclose(x[:, 7], [0.3, 0.7, 0, 0])
    np.testing.assert_allclose(x[:, 11], [0.2, 0, 0, 0])
    np.testing.assert_array_equal(x[:, 2], [0, 1, 1, 0])
    np.testing.assert_array_equal(x[1, 3:6], 1)
    np.testing.assert_array_equal(x[2, 3:6], 0)
    np.testing.assert_array_equal(x[:, 13], [1, 1, 0, 1])
    assert counts["missing_doses"] == counts["bad_night"] == 1
    assert data.activity_kind("Indoor Cycling") == "cycle"
    assert data.activity_kind("Strength Training") == "strength"
    assert data.activity_kind("Walking") == "walk"
    assert data.activity_kind("Climbing") == "other"


def test_window_selection_and_repeated_sessions():
    values = np.ones((48, 2))
    assert list(data.origins(0, values, Counter())) == [24]
    assert len(data.origins(1, values, Counter())) == 0
    for rows, key in [
        (23, "no_last_pair"),
        (range(7), "short_history"),
        (29, "incomplete_endpoints"),
        (35, "incomplete_endpoints"),
        (47, "incomplete_endpoints"),
    ]:
        toy = values.copy()
        toy[rows, 0] = np.nan
        counts = Counter()
        assert len(data.origins(0, toy, counts)) == 0
        assert counts[key] == 1
    w = examples()
    for k in range(7):
        fit, cal, test = model.split(w.people, k)
        assert (fit | cal | test).all()
        assert not set(w.people[fit]).intersection(w.people[test])
        assert not set(w.people[cal]).intersection(w.people[test])
        assert not set(w.people[cal]).intersection(w.people[fit])
    np.testing.assert_allclose(np.bincount(w.people, weights=w.weights()), 1 / 14)
    assert score.quantile(np.array([0.89, 0.11]), np.array([[1.0], [8.0]]))[0] == 8


def test_no_teacher_forcing_and_schedule_masks():
    w = examples()
    w.readings[:, 0, 1] = np.nan
    w.readings[:, 14:16, 0] = np.nan
    x = model.assemble(w)
    w.future[:] = 600.0
    np.testing.assert_array_equal(x, model.assemble(w))
    np.testing.assert_array_equal(x[:, 0, 17], 0)
    np.testing.assert_array_equal(x[:, 0, 21], 1)
    np.testing.assert_array_equal(x[:, 15, 16], x[:, 13, 16])
    np.testing.assert_allclose(x[:, 15, 20], 2 / 24)
    np.testing.assert_array_equal(x[:, 24:, 18:20], 0)
    np.testing.assert_array_equal(x[:, -1, 20:], 1)
    for mode in model.MODES:
        np.testing.assert_array_equal(model.policy(mode)[:24], 1)
    np.testing.assert_array_equal((x * model.policy("H"))[:, 24:, 2:16], 0)
    np.testing.assert_array_equal((x * model.policy("T"))[:, 29, 2], 1)
    np.testing.assert_array_equal((x * model.policy("T"))[:, 29, 3:6], 0)
    np.testing.assert_array_equal((x * model.policy("A"))[:, 29, 12:14], 0)
    np.testing.assert_array_equal((x * model.policy("M"))[:, 34, 14:16], 0)
    np.testing.assert_array_equal((x * model.policy("F", True))[:, :, 6:12], 0)
    np.testing.assert_array_equal(model.delayed_meals(x)[:, 32, 2:6], x[:, 29, 2:6])
    np.testing.assert_array_equal(model.delayed_meals(x)[:, :24], x[:, :24])


def test_held_out_design_does_not_look_beyond_horizon():
    w = examples()
    x = model.assemble(w)
    coef = model.linear_fit(w, x)
    reference = model.linear_predict(coef, x)
    x[:, 30:, 2:12] += 4.0
    np.testing.assert_array_equal(model.linear_predict(coef, x)[:, 0], reference[:, 0])
    x[:, 24:, 2:12] += 4.0
    assert not np.allclose(model.design(x, 6), model.design(model.assemble(w), 6))


def test_torch_agrees_with_portable_cell_and_same_seed():
    pytest.importorskip("torch")
    w = examples()
    a, loss = model.fit(w, 12, epochs=2)
    assert np.isfinite(loss).all()
    b, _ = model.fit(w, 12, epochs=2)
    assert train.dump(a) == train.dump(b)
    x = model.assemble(w)
    forecast = model.predict([a], x)
    numpy = model.numpy_predict(a, x)
    np.testing.assert_allclose(numpy, forecast, atol=1e-4)
    x[:, 39:, 2:12] = 0.45
    y = model.numpy_predict(a, x)
    np.testing.assert_array_equal(y[:, :15], numpy[:, :15])
    assert not np.allclose(y[:, 15:], numpy[:, 15:])


def test_release_masks_for_calibration_are_horizon_local():
    from tools.evidence import rollout_audit as audit

    w = examples()
    x = w.logs[:, 24:].copy()
    x[0, 5, 11] = 1
    a = audit.labels(x)
    assert list(a[0, 0]) == [0, 2]  # meal and sleep
    assert list(a[2, 1]) == [0, 0]  # same meal and activity in the endpoint bin
    assert list(a[2, 2]) == [0, 1]  # activity earlier in the window
    x[:, 6:, 2:12] = 0
    np.testing.assert_array_equal(a[:, 0], audit.labels(x)[:, 0])
    radius = np.arange(6).reshape((3, 2)) + 1
    q, flag = audit.contextual(np.zeros_like(w.targets), w, a, radius)
    assert audit.pick(flag, a).all()
    np.testing.assert_array_equal(
        audit.pick(q, a), np.broadcast_to(radius, w.targets.shape)
    )
    stats, _ = audit.characterize(
        np.arange(3), np.array([0.0, 2.0, 5.0]), np.array([1.0, 2.0, 4.0])
    )
    assert stats["coverage"] == pytest.approx(2 / 3)
    assert stats["interval_score"] == pytest.approx((2 + 4 + 8 + 20) / 3)


def test_watch_ties_are_not_extra_minutes_or_rates():
    from tools.evidence import rollout_hupa as trial

    counts = Counter()
    rows = [f"00:0{i}:00,{60 + i}" for i in range(5)]

    def steps(lines):
        return trial.watch(
            ("dateTime,value\n" + "\n".join(lines)).encode(), 24, True, counts
        )

    assert steps(rows) == {24: 310}
    assert steps(rows[:-1]) == {}
    assert steps([*rows, rows[-1]]) == {}
    beats = (
        "Time,Heart Rate\n" + "\n".join([f"00:00:{i:02d},80" for i in range(20)])
    ).encode()
    assert trial.watch(beats, 0, False, counts) == {0: 80}
    text = (
        "study\nID;Hora;Tipo de registro;Histórico glucosa (mg/dL);manual\n"
        "test;27/3/19 16:22;0;101;115\n"
        "test;2019/03/27 16:23;0;;135"
    )
    assert [v for _, v in trial.historical(text.encode(), counts)] == [101]


def test_each_person_has_no_weight_in_own_calibration():
    from tools.evidence import rollout_hupa as trial

    ids = np.repeat(np.arange(8), 20)
    high = np.arange(len(ids)) % 2 == 0
    errors = np.arange(len(ids)) % 27 + 1
    pooled, local, fallback = trial.radii(ids, errors, high)
    errors[ids == 2] += 4000
    new_pooled, new_local, _ = trial.radii(ids, errors, high)
    np.testing.assert_array_equal(new_pooled[ids == 2], pooled[ids == 2])
    np.testing.assert_array_equal(new_local[ids == 2], local[ids == 2])
    assert not fallback.any()
    w = examples()
    s = np.zeros(w.readings.shape[:2])
    report = trial.estimate([], w.people, w.logs, w.readings, s, "hold")
    expected = score.person_mean(
        w.people, np.abs(w.targets[:, :, 1] - w.readings[:, 23:24, 1])
    ).mean(0)
    np.testing.assert_allclose(report["mae"], expected)


def test_browser_export_and_aggregate_sources():
    from tools.evidence import rollout_assets as assets

    assert assets.ASSET.read_text(encoding="utf-8") == assets.render()
    fit = assets.model()
    assert fit["channels"] == list(data.INPUTS)
    assert fit["history_bins"] == data.HISTORY
    assert fit["future_bins"] == data.STEPS
    assert fit["center"] == list(data.CENTER)
    assert fit["scale"] == list(data.SCALE)
    assert fit["dose_scale_g"] == list(data.DOSE)
    assert fit["seeds"] == list(model.SEEDS)
    assert assets.evidence()["minutes"] == [30, 60, 120]


def test_all_five_browser_branches_match_reference():
    import json
    import shutil
    import subprocess
    from datetime import timedelta

    from tools.evidence import rollout_assets as assets

    node = shutil.which("node")
    if not node:
        pytest.skip("Install Node.js for the offline comparison")
    series = examples().readings[4:5, :24].copy()
    series[0, 5:8, 0] = series[0, 19, 1] = np.nan
    meal = [
        ("2000-01-01 23:20:00", 21, 10, 7),
        ("2000-01-02 00:08:00", 51, 5, 22),
        ("2000-01-02 00:37:00", 250, 74, 55),
    ]

    def minute(t):
        return data.EPOCH + timedelta(days=1, minutes=t)

    activity = [
        (k, minute(a), minute(b))
        for k, a, b in [
            ("walk", -38, -21),
            ("run", -6, 8),
            ("cycle", 16, 33),
            ("strength", 71, 77),
        ]
    ]
    logs = data.logs(264, 48, meal, activity, Counter())
    x = np.concatenate([logs[None], model.sensors(series)], axis=-1)
    js = r"""
    for(const name of ['dynamics','rollout_data','rollout','rollout_world'])
      require('./hwm_'+name+'.js');
    const {Dynamics:D,Rollout:R,WorldRollout:L}=globalThis.HWMStudio;
    const history=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
    const events=[
      {kind:'meal',at:80,amount:21,fat:10,protein:7},
      {kind:'meal',at:128,amount:51,fat:5,protein:22},
      {kind:'meal',at:157,amount:250,fat:74,protein:55},
      {kind:'walk',at:82,duration:17},
      {kind:'run',at:114,duration:14},
      {kind:'ergometer',at:136,duration:17},
      {kind:'lift',at:191,duration:6},
    ];
    const run=D.plan({},events,360,1320);
    const rows=R.modes.map(k=>[k,L.fromRun(run,120,history,k).values]);
    console.log(JSON.stringify(Object.fromEntries(rows)));
    """
    results = json.loads(
        subprocess.run(
            [node, "-e", js],
            cwd=assets.ASSET.parent,
            check=True,
            capture_output=True,
            text=True,
            input=json.dumps(series[0].tolist()).replace("NaN", "null"),
            timeout=15,
        ).stdout
    )
    nets = [{k: np.asarray(v) for k, v in w.items()} for w in assets.model()["net"]]
    for key in model.MODES:
        expected = np.mean(
            [model.numpy_predict(w, x * model.policy(key)) for w in nets], axis=0
        )
        np.testing.assert_allclose(results[key], expected[0], atol=1e-5, rtol=0)
