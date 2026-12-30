"""Invented trajectories for timing, independent fitting and runtime parity."""

from __future__ import annotations

import json
import shutil
import subprocess

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import calibration_assets as assets
from tools.evidence import personal_feedback as f
from tools.evidence import personal_feedback_study as study


def sample(person=3, n=516):
    i = np.arange(n)
    glucose = 122 + 18 * np.cos(i * 0.11) + 22 * np.sin(i * 0.08)
    hr = 82 + 12 * np.sin(i * 0.097) + 14 * np.cos(i * 0.31)
    values = np.c_[glucose, hr].astype("f")
    values[42::43, 1] = np.nan
    values[8::61, 0] = np.nan
    return f.replay.Session(person, 0, values)


def paths(line):
    p = f.c.CalibratedSensors.public()
    h = line.panel.history
    logs = line.panel.logs
    a, b, d, _ = f.c.predict_arrays(p._net, h, logs)
    base = f.study.original(f.data.train.FIT, 7)
    x = np.concatenate([logs, f.data.m.sensors(h[:, -24:])], axis=2)
    raw = np.mean([f.data.m.numpy_predict(net, x) for net in base], axis=0)
    fixed = np.ones_like(raw)
    widths = json.loads(f.c.checkpoint())["scales"]["blind"]
    return {
        k: f.select_leads(v.scaled(np.asarray(widths[k])))
        for k, v in {
            "personal": f.Paths(a, b, d),
            "gru": f.Paths(raw, fixed, fixed),
        }.items()
    }


def test_quantile_uses_delivered_ratios_only():
    issue = np.arange(200) * 6
    arrived = issue + np.where(issue % 24 == 0, 21, 6)
    scores = 1.4 + 0.16 * np.cos(issue * 0.42)
    scores[10::11] = np.nan
    y = f.scales(issue, arrived, scores)
    assert y[0] == y[1] == 1
    for i, origin in enumerate(issue):
        prior = scores[(arrived <= origin) & np.isfinite(scores)]
        desired = np.quantile(np.r_[f.PRIOR, prior], 0.9, method="inverted_cdf")
        assert y[i] == pytest.approx(desired)
    scores[:] = 10
    assert f.scales(issue, arrived, scores)[-1] == 2
    with pytest.raises(ValueError):
        f.scales(issue, issue, scores)


def test_delays_reset_history_and_missing_channels():
    session = sample()
    line = f.timeline([session, session], True)
    one = f.timeline([session], True)
    size = len(one)
    assert len(line) == 2 * size
    assert (line.origins % 6 == 0).all()
    assert (line.origins % 5 != 0).all()
    assert np.isnan(line.panel.history[0, -5]).all()
    assert np.isnan(line.panel.history[size, :-24]).all()
    estimates = paths(line)
    for prediction in estimates.values():
        result, count = f.update(line, prediction)
        for p in result.values():
            np.testing.assert_array_equal(p.point[0], prediction.point[0])
            np.testing.assert_array_equal(p.left[0], prediction.left[0])
            np.testing.assert_allclose(p.point[:size], p.point[size:])
            np.testing.assert_allclose(p.right[:size], p.right[size:])
        assert (count[[0, size]] == 0).all()
        assert np.any(count[:, :, 0] != count[:, :, 1])
        assert np.all(
            np.abs(prediction.point - result["adapt"].point) <= f.c.SCALE + 1e-6
        )


def test_corrections_match_independent_prefix_refits_and_cannot_revise():
    item = sample(n=324)
    line = f.timeline([item], True)
    target = line.panel.targets[:, f.COLUMNS]
    for raw in paths(line).values():
        alt, count = f.update(line, raw)
        x = f.replay.context(line.origins, line.panel.history[:, -24:], raw.point)
        for j in range(3):
            for k in (0, 1):
                z = np.clip(
                    (target[:, j, k] - raw.point[:, j, k]) / f.c.SCALE[k], -2, 2
                )
                for idx, origin in enumerate(line.origins):
                    mask = np.isfinite(z) & (line.delivery[:, f.COLUMNS[j]] <= origin)
                    assert mask.sum() == count[idx, j, k] and not mask[idx:].any()
                    u = x[mask, j, k]
                    beta = np.linalg.solve(u.T @ u + np.eye(6) * 32, u.T @ z[mask])
                    expected = (
                        raw.point[idx, j, k]
                        + np.clip(beta @ x[idx, j, k], -1, 1) * f.c.SCALE[k]
                    )
                    assert expected == pytest.approx(alt["adapt"].point[idx, j, k])

    def predict():
        times = f.timeline([item], True)
        pred = paths(times)["personal"]
        return times.origins, f.update(times, pred)[0]["adapt"]

    a, l = predict()
    item.series[192:] = [173, 138]
    b, r = predict()
    for key in ("point", "left", "right"):
        np.testing.assert_allclose(
            getattr(l, key)[a <= 192], getattr(r, key)[b <= 192], atol=1e-8
        )


def test_aggregate_checks_cover_failure_to_transfer():
    assert assets.DEST.read_text() == assets.render()
    scores = assets.reports()
    for name in ("develop", "external"):
        source = json.loads((assets.HERE / f"calibration_{name}.json").read_text())
        for key in set(source) & set(assets.SITES):
            study.compare_frozen(scores[key]["immediate"], source[key])
    for site, n in [("brno", 56), ("duke", 15), ("glucdict", 13), ("utc", 13)]:
        results = scores[site]["immediate"]["later"]["60"]
        assert results["units"] == n
        assert results["wis"]["personal_frozen"] < results["wis"]["gru_frozen"]
        assert results["mae"]["gru_adapt"] < results["mae"]["gru_frozen"]
        assert (results["mae"]["personal_frozen"] < results["mae"]["gru_frozen"]) == (
            site == "brno"
        )
        assert (results["wis_vs"]["personal_frozen"]["delta"] > 0) == (site == "brno")
        assert (results["mae_vs"]["personal_frozen"]["delta"] > 0) == (site == "brno")
        for arm in assets.ARMS:
            for metric in ("mae", "wis"):
                avg = (
                    results["cgm"][arm][metric] / 20
                    + results["pulse"][arm][metric] / 15
                ) / 2
                assert avg == pytest.approx(results[metric][arm], abs=1e-6)


@pytest.mark.parametrize("delayed", [False, True])
def test_javascript_local_learning_matches_python_at_every_issue(delayed):
    node = shutil.which("node")
    if not node:
        pytest.skip("Node unavailable")
    js = """
    const assert=require('node:assert/strict');
    globalThis.HWMStudio={};
    for(const key of ['rollout_data','rollout','rollout_world','replay','calibration_data','calibration',
          'calibration_session','calibration_evidence','calibration_feedback'])
       require('./hwm_'+key+'.js');
    const {SensorReplay:R,CalibrationSession:S,CalibrationFeedback:F}=HWMStudio;
    const {rows,now}=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
    const rec=S.read([R.CSV,...rows.map(row=>row.join(','))].join('\\n'));
    (async()=>{
      const out={};
      for(const arm of ['gru','personal']){
        assert.equal(await F.fit(rec,now,0,arm,{stop:()=>true}),null);
        const all=await F.fit(rec,now,0,arm);
        const original=await F.fit(rec,now,-120,arm);
        assert.deepEqual([...original.keys()],[...all.keys()].filter(t=>t<=-120));
        for(const [at,path] of original)assert.deepEqual(path,all.get(at));
        const result=S.evaluate(rec,now,false,arm,all);
        for(const tick of result)assert.ok(tick>0);
        out[arm]=Array.from(all.entries()).map(([at,y])=>[at,...['prior','point','lower','upper'].map(k=>[5,11,23].map(i=>y[k][i]))]);
      }
      console.log(JSON.stringify(out));
    })().catch(e=>{console.error(e);process.exitCode=1});
    """
    session = sample()
    n = len(session.series)
    rows = []
    for i, received in enumerate(session.arrival(delayed)):
        end = (i + 1 - n) * 5
        if received > n:
            continue
        pair = [float(v) if np.isfinite(v) else None for v in session.series[i]]
        rows.append([end, int((received - n) * 5), *pair])
    result = json.loads(
        subprocess.check_output(
            [node, "-e", js],
            cwd=assets.DEST.parent,
            input=json.dumps(
                {"now": n * 5 % 1440, "rows": rows[::-1]}, allow_nan=False
            ),
            text=True,
            timeout=60,
        )
    )
    line = f.timeline([session], delayed)
    for name, w in paths(line).items():
        expected, count = f.update(line, w)
        where, prior, point, lo, hi = zip(*result[name], strict=True)
        np.testing.assert_array_equal(where, (line.origins - n) * 5)
        np.testing.assert_array_equal(prior, count)
        adapted = expected["adapt"]
        for actual, wanted in [
            (point, adapted.point),
            (lo, adapted.point - adapted.left),
            (hi, adapted.point + adapted.right),
        ]:
            np.testing.assert_allclose(actual, wanted, atol=0.00006, rtol=1e-7)
