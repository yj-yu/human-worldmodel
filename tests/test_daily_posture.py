"""Synthetic release checks. No participant data or network access."""

from __future__ import annotations

import json
from dataclasses import replace
from hashlib import sha256

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import daily_posture_score as pose
from tools.evidence import everyday_score as s
from tools.evidence import everyday_verify as check

m = s.m
d = m.d
data = m.data
dp = pose.d


def trace(hz=50, duration=95, who=0):
    t = np.arange(hz * duration)
    signal = np.column_stack([np.sin((1 + j / 4) * t / hz) + j for j in range(6)])
    return data.Run(who, hz, t * (1000000 // hz), signal, np.ones(len(t), int))


def test_checked_archives(tmp_path):
    path = tmp_path / "uci.zip"
    path.write_bytes(b"corrupt")
    with pytest.raises(ValueError, match="Unexpected UCI"):
        next(data.recordings(path, data.TRAIN))
    with pytest.raises(ValueError, match="outside"):
        next(data.recordings(__file__, data.EXTERNAL))


@pytest.mark.parametrize("hz", (50, 100))
def test_gap_tolerance_and_label_checks(hz):
    run = trace(hz)
    t = run.elapsed.copy()
    t[50] += 1000
    t[hz * 48 :] += 1001

    def batches(stamp, signals, label):
        return list(data.segments(779, 2, stamp, signals, label))

    a, b = batches(t, run.signals, run.label)
    assert len(a) == hz * 48 and a.hz == b.hz == hz
    assert not list(d.windows(a)) and not list(d.windows(b))
    with pytest.raises(ValueError, match="increasing"):
        batches(t[::-1], run.signals, run.label)
    with pytest.raises(ValueError, match="axis"):
        batches(t, run.signals[:, :4], run.label)
    with pytest.raises(ValueError, match="Unknown"):
        batches(t, run.signals, run.label + 999)


@pytest.mark.parametrize("hz", (50, 100))
def test_edges_duration_and_multiple_changes(hz):
    r = trace(hz)
    r.label[30 * hz : 32 * hz] = 3
    r.label[45 * hz : 60 * hz] = 7
    r.label[60 * hz :] = 7
    r.label[75 * hz - 1 :] = 4
    a, b = dict(d.windows(r)).values()
    assert len(a) == len(b) == 3 and b.start[0] == 5000000
    np.testing.assert_allclose(a.delay, [15, 15, 1 / hz])
    np.testing.assert_array_equal(
        a.tags,
        [
            [True, False, True, False],
            [False, True, False, False],
            [False, True, False, True],
        ],
    )
    np.testing.assert_array_equal(b.event, [True, False, True])
    check.check_inputs(a)
    check.check_inputs(b)
    zero = dict(d.windows(replace(r, signals=np.zeros_like(r.signals))))[0]
    assert not m.inputs(zero.bins, "later")[1].any()


def test_change_deadlines_and_exercise_comparator():
    r = trace()
    a = dict(d.windows(r))[0]
    params = json.loads(m.PATH.read_bytes())
    assert params["plan"] == data.PLAN and params["development"] == data.SHA[data.TRAIN]
    before = m.predict(params, a.bins)
    raw = check.signals(check.check_inputs(a), params)
    for name, z in before.items():
        np.testing.assert_allclose(z, raw[name], atol=1e-10)
    later = r.signals.copy()
    later[45 * r.hz :] = 0
    changed = dict(d.windows(replace(r, signals=later, label=r.label + 2)))[0]
    after = m.predict(params, changed.bins)
    for name in m.METHODS:
        assert before["now_" + name][0] == after["now_" + name][0]
    assert before["later_network"][0] != after["later_network"][0]
    with pytest.raises(ValueError, match="history"):
        m.issue(params, a.bins, "now", m.frozen())
    with pytest.raises(ValueError, match="Invalid"):
        m.inputs(-np.ones_like(a.bins), "later")
    with pytest.raises(ValueError, match="development"):
        m.train(a)


def test_calibration_has_no_access_to_later_labels():
    a = d.collect(trace(50, 900, j) for j in range(5))[0][0]
    pred = {key: np.zeros(len(a)) for key in s.PERSONAL}
    rows, first = s.calibrated(a, pred)
    assert rows.start.min() == 600000000
    assert first["now_network_adapted"].max() < 0
    mask = a.stop > 600000000
    altered = replace(a, event=mask, delay=mask.astype(float))
    _, second = s.calibrated(altered, pred)
    np.testing.assert_array_equal(
        first["now_network_adapted"], second["now_network_adapted"]
    )
    unknown = replace(a, event=~mask, delay=(~mask).astype(float))
    _, third = s.calibrated(unknown, pred)
    assert third["now_network_adapted"].min() > 0
    assert (
        s.calibrated(
            a.select(a.person < 4), {k: v[a.person < 4] for k, v in pred.items()}
        )
        is None
    )


def test_frozen_daily_models_do_not_accept_external_labels():
    for module in (m, pose.m):
        params = json.loads(module.PATH.read_bytes())
        assert params["plan"] == data.PLAN and params["development"] == data.SHA[779]
        with pytest.raises(ValueError, match="fit|model"):
            if module is m:
                s.report(
                    (None, None),
                    (None, None),
                    m.PATH.read_bytes(),
                    sha256(b"").hexdigest(),
                )
            else:
                pose.report(
                    (None, None), module.PATH.read_bytes(), sha256(b"").hexdigest()
                )


def test_posture_frequency_and_ties():
    j = np.arange(150, dtype=float)
    x = np.zeros((1, 150, 6))
    x[0, :, 0] = np.sin(2 * np.pi * j / 25)
    x[0, :, 1] = 2 * x[0, :, 0]
    v = dp.features(x, 50)
    assert v.shape == (1, 102)
    np.testing.assert_allclose(v[0, 5:9], [0.0, 0.0, 1 / np.sqrt(2), 0.0], atol=1e-12)
    np.testing.assert_allclose(v[0, 48:51], [1.0, 0.0, 0.0], atol=1e-12)
    np.testing.assert_allclose(v, dp.features(np.repeat(x, 2, axis=1), 100))
    labels = np.array([[7, 7, 1, 1], [1, 1, 7, 7], [13, 130, 2, 140], [14, 14, 14, 1]])
    np.testing.assert_array_equal(dp.mode(labels), [0, 6, 8, 8])
    with pytest.raises(ValueError, match="complete"):
        dp.features(x[:, :120], 50)


def test_posture_never_reads_the_next_interval():
    run = trace(duration=22)
    run.label[750:900] = 8
    a = dp.intervals(run)
    assert len(a) == 7 and a.future.tolist() == [7, 0, -1, -1, -1, -1, -1]
    run.signals[150:] = 0.0
    run.label[150:] = 3
    b = dp.intervals(run)
    assert b.future[0] == 2
    np.testing.assert_array_equal(a.features[0], b.features[0])
    params = json.loads(pose.m.PATH.read_bytes())
    p, q = (pose.m.predict(params, r.features) for r in (a, b))
    for name, v in p.items():
        np.testing.assert_array_equal(v[0], q[name][0])
        np.testing.assert_allclose(v.sum(axis=1), 1.0)
    np.testing.assert_allclose(p["pair"], p["carry"])
    np.testing.assert_allclose(p["carry"] @ params["transition"], p["transition"])
    with pytest.raises(ValueError, match="HARTH"):
        pose.m.training_rows(a, "future")
    c = dp.intervals(trace(duration=12))
    assert (c.future == -1).all()


def test_temperature_and_pair_features():
    rng = np.random.default_rng(1)
    classes = np.arange(90) % 9
    x = np.eye(9)[classes] + rng.normal(size=(90, 9))
    p = pose.m.softmax(x)
    who = np.arange(90) % 10
    beta = pose.m.calibrate(p, classes, who)

    def loss(t):
        return -np.log(pose.m.rescale(p, t)[np.arange(len(p)), classes]).mean()

    assert loss(beta) <= min(loss(0.25), loss(1.0), loss(4.0)) + 1e-10
    assert 0.25 <= beta <= 4
    with pytest.raises(ValueError, match="forecasts"):
        pose.m.calibrate(p * 2, classes, who)
    y = pose.stats(classes, who, {"raw": p})
    assert sum(r["n"] for r in y["methods"]["raw"]["calibration"]) == 90
    assert pose.stats(classes[:3], who[:3], {"raw": p[:3]}) is None


def test_release_counts_and_uncertainty_match_the_committed_fits():
    for module in (m, pose.m):
        book = json.loads(module.RESULT.read_bytes())
        assert book["digest"] == sha256(module.PATH.read_bytes()).hexdigest()
        assert book["plan"] == data.PLAN
    a = json.loads(m.RESULT.read_bytes())
    for k, population in (("development", 22), ("external", 18)):
        for grid in ("base", "shifted"):
            trial = a[k][grid]
            assert trial["people"] == population
            for v in trial["methods"].values():
                tally = v["call"]
                assert tally["tp"] + tally["fn"] == trial["events"]
                assert tally["tn"] + tally["fp"] == trial["n"] - trial["events"]
                assert tally["fpPerHour"] == pytest.approx(
                    tally["fp"] * 240 / trial["n"]
                )
                assert all(g is None or g["people"] >= 5 for g in v["groups"].values())
                assert all(bin_["people"] >= 5 for bin_ in v["calibration"])
                assert sum(bin_["n"] for bin_ in v["calibration"]) == trial["n"]
                for base, delta in v["vs"].items():
                    assert delta["delta"] == pytest.approx(
                        v["brier"] - trial["methods"][base]["brier"]
                    )
                    assert delta["people"] == population
    e = a["external"]["base"]
    assert e["n"] == 2325 and e["events"] == 715
    back = e["methods"]["now_back"]
    assert back["vs"]["now_frozen"]["high"] < 0
    assert back["call"]["tp"] < e["methods"]["now_frozen"]["call"]["tp"]
    assert e["methods"]["now_network"]["groups"]["seatOrLie"] is None
    personal = a["personal"]["methods"]
    for k in s.PERSONAL:
        contrast = personal[k + "_adapted"]["vs"][k]
        assert contrast["low"] < 0 < contrast["high"]
    b = json.loads(pose.m.RESULT.read_bytes())
    assert b["next"]["n"] == b["changed"]["n"] + b["same"]["n"] == 13776
    assert b["next"]["n"] + b["clock"]["withoutFuture"] == b["now"]["n"] == 14932
    assert b["next"]["methods"]["future"]["vs"]["carry"]["high"] < 0
    assert b["next"]["methods"]["transition"]["vs"]["future"]["high"] < 0
    assert b["same"]["methods"]["future"]["vs"]["carry"]["low"] > 0
    assert b["changed"]["methods"]["future"]["vs"]["carry"]["high"] < 0
    for when in ("now", "next", "changed", "same"):
        for scores in b[when]["methods"].values():
            assert all(bin_["people"] >= 5 for bin_ in scores["calibration"])
            assert sum(bin_["n"] for bin_ in scores["calibration"]) == b[when]["n"]
            assert sum(bin_["mass"] for bin_ in scores["calibration"]) == pytest.approx(
                1
            )
            for i, r in enumerate(scores["classes"]):
                if r is not None:
                    assert r["people"] >= 5 and sum(r["predictions"]) == r["n"]
                    assert r["recall"] == pytest.approx(r["predictions"][i] / r["n"])
    down = b["now"]["methods"]["pair"]["classes"][4]
    assert down["recall"] == pytest.approx(3 / 34)


def test_alternative_feature_arrangements_and_scoring():
    from tools.evidence import daily_posture_verify as verify

    run = trace(duration=90)
    x = run.signals.reshape(-1, 150, 6)
    close = verify.close
    close(verify.fourier(x), dp.features(x, 50))
    v = dp.collect(trace(duration=90, who=j) for j in range(5))[0]
    fit = json.loads(pose.m.PATH.read_bytes())
    paths = pose.m.predict(fit, v.features)
    book = pose.score(v, paths)
    verify.check(book["now"], v.current, v.person, paths)
    values = np.random.default_rng(11).normal(size=(45, 4))
    y = np.arange(45) % 9
    who = np.arange(45) % 5
    net = pose.m.initial(4, y, np.ones(45), 6901)
    z = pose.m.gradient(values, y, np.full(45, 1 / 45), net)

    def loss(a):
        probs = pose.m.forward(values, a)[1]
        return -np.log(probs[np.arange(45), y]).mean() + 0.0005 * sum(
            (v * v).sum() for v in a[::2]
        )

    for param, gradient in zip(net, z, strict=True):
        original = param.flat[0]
        param.flat[0] = original + 1e-5
        hi = loss(net)
        param.flat[0] = original - 1e-5
        lo = loss(net)
        param.flat[0] = original
        assert gradient.flat[0] == pytest.approx((hi - lo) / 2e-5, abs=1e-8)
    assert len(verify.weighted(who)) == 45


def test_daily_browser_release_and_complete_clocks():
    import shutil
    import subprocess
    from pathlib import Path

    from tools.evidence import daily_motion_assets as motion

    assert motion.packed() == motion.ASSET.read_text(encoding="utf-8")
    record = json.loads(motion.REPLAY.read_bytes())
    assert len(record) == 10
    assert sum(record[k]["n"] for k in motion.FLOW) == 501
    for k, case in record.items():
        assert 5 <= case["people"] <= 18
        assert case["anchor"] == (30 if k in motion.FLOW else 3)
        for row in case["frames"]:
            assert row["end"] % 3 == 0 and len(row["signal"]) == 2
    if not shutil.which("node"):
        pytest.skip(
            "Install Node.js to verify the offline probability and file readers"
        )
    for name in ("world_daily.cjs", "world_daily_scene.cjs"):
        subprocess.run(
            ["node", Path(__file__).with_name(name)], check=True, timeout=90
        )
