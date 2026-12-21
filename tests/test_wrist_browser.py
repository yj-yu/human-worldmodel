"""The wrist GRU in the browser has the same disclosure and math as Python."""

from __future__ import annotations

import itertools
import json
import shutil
import subprocess
from pathlib import Path

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import wrist_fit as training
from tools.evidence import wrist_model as m

ASSETS = Path(__file__).resolve().parents[1] / "src/human_worldmodel/studio3d/assets"


def node(src, record):
    if not shutil.which("node"):
        pytest.skip("Node is optional")
    pre = """
    globalThis.HWMStudio={};
    require('./hwm_wrist_model');
    const assert=require('node:assert/strict'),W=HWMStudio.WristModel;
    const {fit,cases}=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
    const predict=W.create(fit),{history,diary}=cases[0];
    """
    return subprocess.run(
        ["node", "-e", pre + src],
        text=True,
        input=json.dumps(record, allow_nan=False),
        capture_output=False,
        stdout=subprocess.PIPE,
        check=True,
        cwd=ASSETS,
        timeout=25,
    ).stdout


def member(seed):
    rand = np.random.default_rng(seed)
    shapes = {
        "cell.weight_ih_l0": (72, 18),
        "cell.bias_ih_l0": (72,),
        "cell.weight_hh_l0": (72, 24),
        "cell.bias_hh_l0": (72,),
        "output.weight": (4, 24),
        "output.bias": (4,),
    }
    return {
        "seed": seed,
        "weights": {
            k: rand.normal(0, 0.16, shape).astype(np.float32).tolist()
            for k, shape in shapes.items()
        },
    }


def inputs():
    rng = np.random.default_rng(503)
    policies = itertools.product(m.SKIN, (False, True), (False, True), (False, True))
    for i, (skin, gap, glucose, diary) in enumerate(policies):
        x = m.d.decode(rng.normal(0, 1.8, (m.d.PAST, 4))).astype(np.float32)
        x[1, 0] = np.nan
        x[2, 2] = np.nan
        x[5, 3] = 0
        if i % 2 == 0:
            x[3, 1] = np.nan
        if i % 5 == 0:
            x[4, 3] = 100.0
        logs = np.zeros((m.TOTAL, 6), np.float32)
        logs[:, -2:] = 1
        logs[3] = [1, 0.5, 0.25, 0.4, 1, 1]
        logs[7] = 0
        logs[9] = [1, 0, 0, 0, 1, 0]
        logs[13] = [1, 3, 1, 1, 1, 1]
        diet = [{} for _ in range(m.TOTAL)]
        diet[3] = {"meal": True, "carb": 25, "fat": 5, "protein": 10}
        diet[7] = None
        diet[9] = {"meal": True, "dose_known": False, "carb": 34}
        diet[13] = {"meal": True, "carb": 223, "fat": 20, "protein": 25}
        row = {
            "history": np.where(np.isfinite(x), x.astype(object), None).tolist(),
            "diary": diet,
            "opts": {"skin": skin, "gap": gap, "glucose": glucose, "diary": diary},
        }
        yield (
            row,
            m.encode(
                m.d.normalize(x[None]), logs[None], m.visibility(1, **row["opts"])
            )[0],
        )


@pytest.fixture
def fixture(tmp_path):
    fit = {
        "protocol": m.d.PROTOCOL,
        "members": [member(seed) for seed in m.SEEDS],
        "n": 12,
        "control": False,
        "fold": m.FOLDS,
    }
    m.save_fit(tmp_path, m.FOLDS, False, fit)
    model = json.loads(
        training.export(tmp_path, {m.label(m.FOLDS, False): {"digest": m.digest(fit)}})
    )
    return {"fit": model, "cases": [x for x, _ in inputs()]}


def test_sensor_and_log_masks_and_all_gru_outputs(fixture):
    reply = node(
        """
    const out=cases.map(({history,diary,opts})=>{
      const p=predict(history,diary,opts);
      return [W.encode(history,diary,opts).features,p.values,p.clipped];
    });
    process.stdout.write(JSON.stringify(out))
    """,
        fixture,
    )
    features, results, clips = zip(*json.loads(reply), strict=True)
    x = np.stack([q for _, q in inputs()])
    np.testing.assert_allclose(features, x, rtol=0, atol=2e-7)
    raw = np.mean(
        [m.predict_one(x, v) for v in fixture["fit"]["fit"]["members"]], axis=0
    )
    assert np.asarray(results).shape == (48, 12, 4)
    np.testing.assert_allclose(results, m.d.decode(raw), rtol=1e-8, atol=1e-8)
    np.testing.assert_array_equal(
        clips, (raw < m.d.normalize(m.d.LO)) | (raw > m.d.normalize(m.d.HI))
    )


def test_no_target_or_diary_leakage(fixture):
    node(
        """
    const left=predict(history,diary),edited=structuredClone(history);
    edited.forEach((r,i)=>{r[0]=330;if(i>=6)r[1]=145;});
    const empty=Array(24).fill(null);
    assert.deepEqual(predict(edited,empty),left);
    assert.deepEqual(left.count,[0,5,11,12]);
    assert(left.observed.slice(6).every(r=>r[1]===null));
    const a=Array.from({length:24},()=>({})),b=structuredClone(a);
    b[18]={meal:true,carb:80};
    const p=predict(history,a,{diary:true}),q=predict(history,b,{diary:true});
    assert.deepEqual(p.values.slice(0,6),q.values.slice(0,6));
    assert.notDeepEqual(p.values[6],q.values[6]);
    const masked=predict(history,b,{skin:'off'});
    edited.forEach(r=>{r[2]=30;r[3]=99;});
    assert.deepEqual(predict(edited,b,{skin:'off'}),masked);
    const {features}=W.encode(history,a,{skin:'off'});
    assert.equal(features.length,24);
    assert(features.slice(12).every(r=>r.slice(4,8).every(f=>!f)));
    assert(features.slice(12).every(r=>r[1]===features[5][1]));
    assert.equal(features[12][9],Math.fround(7/12));
    assert.equal(features.at(-1)[9],1);
    const known=W.encode(history,a,{diary:true}).features[0].slice(12);
    const unknown=W.encode(history,empty,{diary:true}).features[0].slice(12);
    assert.deepEqual(known,[0,0,0,0,1,1]);
    assert.deepEqual(unknown,[0,0,0,0,0,0]);
    """,
        fixture,
    )


def test_reject_invalid_shapes_and_nonphysical_inputs(fixture):
    node(
        """
    for(const opts of [{extra:0},{skin:'invalid'},{gap:12},{gap:-1},{glucose:1},{diary:null}])
      assert.throws(()=>predict(history,diary,opts));
    for(const value of [true,[],[null,null,null],[90,70,null,-.1],[90,70,31,Infinity],
      [90,70,50,0],['95',65,30,.1], [90,70,31,.2,7],new Array(4)])
        assert.throws(()=>predict([value,...history.slice(1)],diary));
    assert.throws(()=>predict([...history,history.at(-1)],diary));
    for(const action of [{walk:1},{hr:65},{meal:'true'}, {carb:24}, {meal:true,fat:NaN}])
      assert.throws(()=>predict(history,[action,...diary.slice(1)],{diary:true}));
    assert.throws(()=>predict(history,diary.slice(0,23)));
    for(const patch of [{signals:[1]},{features:[0]},{hidden:25},{gate_order:['update','reset','candidate']},
      {fit:{...fit.fit,control:true}},{center:[0,0,0,0]}])assert.throws(()=>W.create({...fit,...patch}));
    fit.fit.members[0].weights['cell.bias_hh_l0'][2]=NaN;
    assert.throws(()=>W.create(fit));
    """,
        fixture,
    )


def test_aggregate_export_and_local_js_replay_use_the_same_holdout_contract(
    fixture, tmp_path, monkeypatch
):
    """Pass only history to JS, through the exact CSV format accepted by the UI."""
    if not shutil.which("node"):
        pytest.skip("Node is optional")
    from tools.evidence import wrist_browser_check as audit

    assets, score, d = audit.assets, audit.score, m.d
    fit = fixture["fit"]
    rng = np.random.default_rng(170)
    groups = []
    for pid in range(6):
        for visit in range(2):
            x = d.decode(rng.normal(0, 0.5, (29 + 3 * visit, 4)))
            x[:, 0] = np.nan
            groups.append(d.windows(pid, 2 * pid + visit, 0, x))
    data = d.join(groups)
    d.save(tmp_path, "exam", data)
    with pytest.raises(ValueError):
        audit.relative(data.state[0])
    assert audit.relative(data.state[1, :12]).endswith("\r\n")
    pred, bound = {}, {}
    for k, p in score.POLICIES.items():
        pred[k], bound[k] = m.predict(data, fit["fit"], **p)
    summary = {
        str(h * 5): score.one(data, data.score_mask(h), h, pred, bound)
        for h in [3, 6, 12]
    }
    meta = {"joint-all": {"digest": m.digest(fit["fit"]), "n": fit["fit"]["n"]}}
    result = {
        "protocol": d.PROTOCOL,
        "seed": score.SEED,
        "draws": score.DRAWS,
        "weights": m.digest(meta),
        "exam": {"pulse": summary},
        "duke": {
            "quality": {"quality": {"training_windows": fit["fit"]["n"]}},
            "pulse": {},
            "meal": {},
            "joint": {},
        },
    }
    for k, obj in [("fit", fit), ("fits", meta), ("results", score.rounded(result))]:
        (tmp_path / f"wrist_{k}.json").write_text(json.dumps(obj, allow_nan=False))
    for key in ["world", "model"]:
        js = f"hwm_wrist_{key}.js"
        (tmp_path / js).write_bytes((ASSETS / js).read_bytes())
    monkeypatch.setattr(assets, "ASSETS", tmp_path)
    monkeypatch.setattr(assets, "HERE", tmp_path)
    monkeypatch.setattr(assets, "DEST", tmp_path / "hwm_wrist_data.js")
    assets.DEST.write_text(assets.render())
    assert "https:" not in assets.DEST.read_text()
    audit.replay(tmp_path)
    meta["joint-all"]["digest"] = "a" * 64
    (tmp_path / "wrist_fits.json").write_text(json.dumps(meta))
    with pytest.raises(ValueError, match="Incompatible"):
        assets.stored()
