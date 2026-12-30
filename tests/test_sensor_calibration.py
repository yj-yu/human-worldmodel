"""Synthetic fixtures and aggregate checks for the past-day sensor model."""

from __future__ import annotations

import json
import shutil
import subprocess
from collections import Counter
from pathlib import Path

import pytest

np = pytest.importorskip("numpy")
from human_worldmodel.learning import sensor_calibration as c
from tools.evidence import calibration_data as data
from tools.evidence import calibration_fit as fit
from tools.evidence import calibration_metrics as metrics
from tools.evidence import calibration_study as study


def example(n=288):
    t = np.arange(n)
    h = np.c_[110 + 18 * np.sin(t / 16), 65 + 12 * np.cos(t / 18)]
    h[2::11, 0] = h[3::13, 1] = np.nan
    h[-1] = [125, 70]
    return h


def log():
    return [
        (
            {"meal": True, "carb": 43, "protein": 16, "fat": 4}
            if i == 1
            else {"cycle": 0.5, "sleep_known": False}
            if 8 <= i <= 15
            else {}
        )
        for i in range(24)
    ]


def test_reference_uses_finite_history_only_and_shrinks_with_count():
    constant = np.tile([140.0, 60.0], (24, 1))
    r = c.reference(constant)
    assert r.count.tolist() == [24, 24]
    np.testing.assert_allclose(r.center, [120, 67.5])
    np.testing.assert_allclose(r.scale, c.SCALE * 0.75 / np.sqrt(2))
    padded = np.vstack([np.full((264, 2), np.nan), constant])
    np.testing.assert_allclose(c.reference(padded).center, r.center)
    padded[:264, 0] = 142
    padded[0, 1] = np.nan
    update = c.reference(padded)
    assert update.center[0] > r.center[0]
    assert update.scale[0] == 0.45 * c.SCALE[0]
    assert update.count[1] == r.count[1]


def test_no_lookahead_or_carry_across_recordings_in_panel():
    def session(a):
        return data.stream.replay.Session(
            14, 0, a, data.d.logs(0, len(a), [], [], Counter(), False)
        )

    values = np.tile([102.0, 69.0], (318, 1)).astype("f")
    a = session(values)
    b = session(values + 13)
    panel = data.panel([a, b])
    i = np.flatnonzero(panel.elapsed == 24)
    assert len(i) == 2 and np.isnan(panel.history[i, :-24]).all()
    np.testing.assert_array_equal(panel.history[i[1], -24:], b.series[:24])
    old = panel.history[0].copy()
    values[24:] = [170, 180]
    changed = data.panel([a])
    np.testing.assert_array_equal(changed.history[0], old)
    assert (changed.targets[0] != panel.targets[0]).all()
    last = changed.history[-1]
    np.testing.assert_array_equal(last, values[-288:])
    assert not changed.trainable[-1]
    assert changed.trainable[0]


def test_known_fraction_gaps_and_ages():
    seq = example(24)
    seq[-3:, 0] = [np.nan, 108, 107]
    seq[-4, 0] = 111
    ref = c.reference(seq[None])
    x = c.features(seq[None], ref)[0]
    assert x.shape == (48, 14)
    assert x[21, 0] == x[20, 0] and x[21, 2] == 0
    assert x[21, 4] == pytest.approx(1 / 24)
    assert x[22, 6] == x[22, 8] == 0  # cannot treat a gap as a zero change
    assert x[23, 8] == x[23, 12] == 1
    assert x[23, 10] == pytest.approx(-4 / ref.scale[0, 0])
    assert (x[24:, 6:] == 0).all() and (x[24:, 2:4] == 0).all()
    assert x[-1, 4] == x[-1, 5] == 1
    assert (x[24:, :2] == x[23, :2]).all()


def test_calibration_weights_people_equally_and_keeps_tails_separate():
    ids = np.array([0] * 99 + [1])
    assert data.groups(ids)[:99].sum() == pytest.approx(0.5)
    targets = np.ones((100, 1, 2))
    targets[-1, 0] = [8, -9]
    one = np.ones_like(targets)
    q = metrics.calibrate(ids, targets, metrics.Paths(one * 0, one * 3, one * 2))
    np.testing.assert_allclose(q, [[4, 3]])
    with pytest.raises(ValueError):
        metrics.calibrate(ids, targets, metrics.Paths(one * 0, one * 0, one))
    with pytest.raises(ValueError):
        metrics.calibrate(ids, targets * np.nan, metrics.Paths(one * 0, one, one))
    single = np.array([1.0, 2.0, -4.0])
    stats = metrics.interval(
        np.array([0, 0, 1]), single, single * 0, np.ones(3), np.ones(3)
    )
    assert stats["coverage"] == 0.25
    assert stats["width"] == 2
    assert stats["interval_score"] == pytest.approx(2 + 20 * 1.75)
    delta = metrics.paired(np.array([-0.2, 0.5]))
    assert delta["interval"] == [-0.2, 0.5] and delta["improved"] == 1


def test_no_training_across_split_and_no_log_leakage():
    ids = np.repeat(np.arange(56), np.arange(1, 57))
    tested = np.zeros(len(ids))
    for k in range(7):
        train, cal, test = data.m.split(ids, k)
        tested += test
        groups = [set(ids[sel]) for sel in (train, cal, test)]
        assert [len(g) for g in groups] == [40, 8, 8]
        assert len(set.union(*groups)) == 56
    assert (tested == 1).all()
    for name in data.MODES:
        x = data.mask(name)
        assert np.all(x[:, :2] == 1)
        assert (x[:24, 2:] == (name in ("past", "plan"))).all()
        assert (x[24:, 2:] == (name in ("future", "plan"))).all()
        assert (data.mask(name, True)[:, 6:12] == 0).all()


@pytest.fixture(scope="module")
def model():
    return c.CalibratedSensors.public()


def test_signed_weights_and_aggregate_development():
    report = json.loads((data.HERE / "calibration_develop.json").read_text())
    record = json.loads(c.checkpoint())
    assert record["base"] == study.GRU_SHA
    assert record["plan"] == report["plan"] == data.PLAN
    assert c.PUBLIC_SHA256 == report["model_sha256"]
    assert record["recipe"] == report["recipe"] == fit.RECIPE
    assert (record["people"], record["origins"]) == (56, 22006)
    assert set(report["brno"]) == set(data.MODES)
    for mode, scales in record["scales"].items():
        for key in ("personal", "gru"):
            a = np.array(scales[key])
            assert a.shape == (24, 2) and np.all(np.isfinite(a) & (a > 0))
        panel = report["brno"][mode]["later"]["60"]
        assert panel["units"] == 56 and panel["issues"] == 21659
        mae = panel["scaled"]["mae"]
        for key, value in mae.items():
            assert value == pytest.approx(
                0.5 * (panel["cgm"]["mae"][key] / 20 + panel["pulse"]["mae"][key] / 15),
                abs=2e-6,
            )


def test_midnight_masked_values_and_strict_action_prefix(model):
    h = example()
    empty = [{} for _ in range(24)]
    v = model.predict(h, 1435, plan=empty)
    bins = [{} for _ in range(24)]
    bins[6] = {"meal": True, "carb": 51, "walk": 0.5}
    w = model.predict(h, 1435, plan=bins)
    assert v.mode == w.mode == "future"
    for key in ("point", "lower", "upper"):
        np.testing.assert_array_equal(getattr(v, key)[:6], getattr(w, key)[:6])
    assert np.max(np.abs(v.point[6:] - w.point[6:])) > 0.01
    masked = [
        {
            "meal": True,
            "carb": 125,
            "run": 1,
            "meals_known": False,
            "activity_known": False,
            "sleep_known": False,
        }
    ] * 24
    blinded = model.predict(h, 1435)
    hide = model.predict(h, 1435, past=masked, plan=masked)
    np.testing.assert_array_equal(hide.point, blinded.point)
    assert not np.allclose(v.point, blinded.point)
    assert np.all(v.lower < v.point) and np.all(v.point < v.upper)
    angles, _ = c.diary(1435)
    np.testing.assert_allclose(angles[25, :2], [0, 1])
    # No cross-call memory, even when switching recording length.
    model.predict(example(24), 305, past=log())
    np.testing.assert_array_equal(blinded.point, model.predict(h, 1435).point)


def test_reject_invalid_inputs_without_imputing(model):
    bad = example(24).tolist()
    bad[-1] = [101, None]
    for seq in (
        example(23),
        example(289),
        bad,
        [[101, np.inf]] * 24,
        [[39, 121]] * 24,
        [[101, "74"]] * 24,
        [[90, True]] * 24,
        [[None, 70]] * 7 + [[90, 70]] * 17,
    ):
        with pytest.raises(ValueError):
            model.predict(seq, 35)
    for kw in (
        {"clock": 1440},
        {"clock": -1},
        {"clock": True},
        {"clock": 0, "plan": [{}]},
        *(
            {"clock": 0, "plan": [entry] * 24}
            for entry in [
                None,
                {"meal": True, "carb": 151},
                {"walk": 1.1},
                {"other": -1},
                {"carb": 1},
                {"drug": 1},
            ]
        ),
    ):
        with pytest.raises(ValueError):
            model.predict(example(), **kw)


def test_public_python_browser_parity_all_modes(model):
    node = shutil.which("node")
    if not node:
        pytest.skip("Node unavailable")
    root = (
        Path(__file__).resolve().parents[1]
        / "src"
        / "human_worldmodel"
        / "studio3d"
        / "assets"
    )
    js = """
    const assert=require("node:assert/strict");
    globalThis.HWMStudio={};
    for(const name of ['rollout_data','rollout','rollout_world','calibration_data','calibration'])
      require('./hwm_'+name+'.js');
    const C=HWMStudio.CalibratedSensors;
    const cases=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
    const h=cases[0].history;
    assert.throws(()=>C.predict(h,1440),/clock/);
    assert.throws(()=>C.predict(h.slice(-18),0),/history/);
    assert.throws(()=>C.predict(h,0,{plan:Array(24).fill({meal:true,carb:170})}),/dose/);
    assert.throws(()=>C.predict(h,0,{past:Array(24).fill(null)}),/action/);
    assert.throws(()=>C.predict(h.concat([[100,null]]).slice(1),0),/coverage/);
    assert.throws(()=>C.predict(h.map(()=>[100,"54"]),0),/bounds/);
    console.log(JSON.stringify(cases.map(t=>C.compare(t.history,t.clock,t.options))));
    """
    cases = []
    for name, n, clock in zip(
        data.MODES, (288, 24, 240, 43), (1435, 0, 100, 811), strict=True
    ):
        h = example(n)
        opts = {}
        if name in ("past", "plan"):
            opts["past"] = log()
        if name in ("future", "plan"):
            opts["plan"] = log()
        cases.append(
            {
                "history": np.where(np.isfinite(h), h, None).tolist(),
                "clock": clock,
                "options": opts,
            }
        )
    browser = json.loads(
        subprocess.check_output(
            [node, "-e", js],
            cwd=root,
            text=True,
            input=json.dumps(cases, allow_nan=False),
        )
    )
    base = study.original(data.train.FIT, 7)
    for name, case, out in zip(data.MODES, cases, browser, strict=True):
        history = case["history"]
        params = case["options"]
        y = model.predict(history, case["clock"], **params)
        assert y.mode == out["mode"] == name
        for part in ("center", "scale", "count"):
            np.testing.assert_allclose(
                out["reference"][part], getattr(y.reference, part), atol=1e-8
            )
        for key in ("lower", "point", "upper"):
            np.testing.assert_allclose(out[key], getattr(y, key), atol=0.00002, rtol=0)
        logs, _ = c.diary(case["clock"], **params)
        x = data.m.sensors(np.asarray(history[-24:], dtype=float)[None])
        inputs = np.concatenate((logs[None], x), axis=2)
        original = np.mean([data.m.numpy_predict(w, inputs) for w in base], axis=0)
        np.testing.assert_allclose(
            out["baseline"], original[0], atol=0.00015, rtol=1e-6
        )


def test_local_replay_delivery_counterfactual_limits_and_scoring():
    node = shutil.which("node")
    if not node:
        pytest.skip("Node unavailable")
    result = subprocess.run(
        [node, str(Path(__file__).with_name("world_calibration.cjs"))],
        capture_output=True,
        text=True,
        check=True,
        timeout=60,
    )
    assert result.stdout.strip() == "ok"
