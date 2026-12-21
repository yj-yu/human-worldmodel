"""The offline V8 journal can continue a Python session in either direction."""

from __future__ import annotations

import json
import shutil
import subprocess
from dataclasses import asdict
from hashlib import sha256

import pytest

from tools.evidence import arrival_assets as assets

PRELUDE = """
globalThis.HWMStudio={};
for(const file of ['arrival_data','sensor_step','timeline'])require('./hwm_'+file+'.js');
const {Timeline,ArrivalData}=globalThis.HWMStudio;
const assert=require('node:assert/strict');
"""


def node(script, record=""):
    if not shutil.which("node"):
        pytest.skip("Node optional")
    return subprocess.run(
        ["node", "-e", PRELUDE + script],
        text=True,
        check=True,
        input=record,
        stdout=subprocess.PIPE,
        cwd=assets.ASSETS,
        timeout=30,
    ).stdout


def test_browser_uses_the_exact_population_release():
    assert assets.DEST.read_text(encoding="utf-8") == assets.render()
    payload = assets.data()
    assert sha256(payload["weights"].encode()).hexdigest() == assets.PIN
    scores = payload["study"]["duke"]["scores"]
    assert len(scores) == 48
    assert scores["30/glucose/30"]["scored"] == 293
    assert scores["30/glucose/30"]["now"][0] == pytest.approx(1.35295, abs=1e-5)
    assert node("process.stdout.write(ArrivalData.weights)") == payload["weights"]


def test_frozen_branch_receipts_scoring_and_sensor_masks():
    node("""
    const s=new Timeline(360);
    for(let i=5;i<=150;i+=5){s.advance(i);s.observe(i,98+Math.max(0,i-130)*.6,66)}
    const a=s.issue(30);
    s.post("food",{start:120,duration:15,carbs:50,fat:14,protein:4});
    const b=s.issue(30);
    const q=s.fork().issue(30,true),w=s.fork();
    w.post("movement",{start:155,duration:20,kind:'walk'});
    const f=w.issue(30,true);
    const end=r=>[r.points.at(-1).glucose,r.points.at(-1).pulse].map(x=>Math.round(x*100));
    assert.deepEqual([a,b,q,f].map(end),[[10225,6887],[10798,7141],[10842,7162],[10479,8138]]);
    assert.deepEqual(q.points[0],f.points[0]);
    assert.deepEqual(s.forecasts,[a,b]);
    assert(Object.isFrozen(a.points[0]));
    assert(Object.isFrozen(s.actions.get('food')));
    assert(Object.isFrozen(s.readings(150)));
    const saved=s.dump();
    s.advance(190);
    assert.deepEqual(s.observe(180,130).map(x=>Math.round(x.error*100)),[-2775,-2202]);
    assert.deepEqual(s.observe(180,null,85).map(v=>v.received),[190,190]);
    assert.equal(Timeline.load(s.dump(),150).dump(),saved);
    assert.deepEqual(Timeline.load(s.dump()).scores,s.scores);
    assert.deepEqual(w.scores,[]);
    assert.equal(s.actions.has('movement'),false);
    """)


def test_journal_and_post_rejections_are_atomic():
    node("""
    const s=new Timeline(1435,[true,false]);
    s.post('__proto__',{start:2,duration:1,carbs:134,fat:1,protein:72});
    s.advance(20);
    s.observe(10,123);
    const before=s.dump();
    const bad=[
      ()=>s.post('f',{start:4,duration:1,carbs:17,fat:1,protein:0}),
      ()=>s.post('x',{start:4,duration:1,kind:'sleep'}),
      ()=>s.post('x',{start:4,duration:1,kind:'bogus'}),
      ()=>s.post('x',null),
      ()=>s.post('__proto__',{start:-5,duration:1,carbs:12,fat:1,protein:0}),
      ()=>s.observe(10,100,58),()=>s.observe(11,110),()=>s.observe(30,100),
      ()=>s.observe(15,null,Infinity),()=>s.issue(0),()=>s.issue(100,1),
      ()=>s.advance(10),()=>s.advance(26),()=>s.advance(1e6)
    ];
    for(const attempt of bad){assert.throws(attempt);assert.equal(s.dump(),before)}
    assert.deepEqual(s.readings(10),[123,null]);
    s.observe(10,null,80);
    const obj=JSON.parse(before);
    for(const edits of [
       {start:null},{model:'unknown'},{format:'1'},{entries:{}},{diary:[true,null]},
       {entries:[[0,'meal','x',{kind:'walk',duration:3,start:0}]]},
       {entries:[[5,'observe',null,{end:5,glucose:100,pulse:null,extra:true}]]},
       {entries:Array(30001).fill(null)},
       {entries:[...obj.entries].reverse()}
    ])assert.throws(()=>Timeline.load(JSON.stringify({...obj,...edits})));
    assert.throws(()=>Timeline.load(before,25));
    assert.throws(()=>Timeline.load('""'));
    assert.throws(()=>Timeline.load(' '.repeat(8000001)));
    """)


def test_cross_runtime_restart_and_transitions():
    pytest.importorskip("numpy")
    from human_worldmodel.learning.timeline import Activity, Meal, Timeline

    stream = Timeline(1405)
    for t in range(5, 1201, 5):
        stream.advance(t)
        if t % 35:
            stream.observe(
                t,
                glucose=90 + t % 101 if t % 20 else None,
                pulse=None if t % 15 == 0 and t % 20 else 68 + t % 13,
            )
        if t % 95 == 0:
            stream.post(str(t), Meal(t - 40, 9.5, 28.25, 8, 5))
        if t % 135 == 0:
            stream.post("run", Activity(t - 20.25, 20.75, "run"))
        if t % 125 == 0:
            stream.issue(120, with_plan=t % 250 == 0)
    js = json.loads(
        node(
            """
      const s=Timeline.load(require('node:fs').readFileSync(0,'utf8'));
      s.issue(95);
      s.post('새 운동',{start:1202,duration:8.25,kind:'strength'});
      s.post('later',{start:1197.5,duration:24,carbs:40,fat:15,protein:3});
      s.post('run',null);
      s.issue(120,true);
      s.advance(1245);s.observe(1210,130,88);
      s.observe(1190,110);
      s.issue(15);
      console.log(JSON.stringify({dump:s.dump(),forecasts:s.forecasts,scores:s.scores}));
    """,
            stream.dump(),
        )
    )
    loaded = Timeline.load(js["dump"])
    assert (
        Timeline.load(loaded.dump(), through=1195).dump()
        == Timeline.load(stream.dump(), through=1195).dump()
    )
    assert len(loaded.forecasts) == len(stream.forecasts) + 3
    for pred, row in zip(loaded.forecasts, js["forecasts"], strict=True):
        assert pred.at == row["at"] and pred.serial == row["serial"]
        assert pred.with_plan == row["with_plan"]
        assert pred.model == row["model"] and list(pred.notes) == row["notes"]
        for p, q in zip(pred.points, row["points"], strict=True):
            assert asdict(p) == pytest.approx(q, abs=1e-10, rel=0)
    for score, q in zip(loaded.scores, js["scores"], strict=True):
        assert score.signal == q.pop("signal")
        assert score.error == pytest.approx(q.pop("error"), abs=1e-10)
        assert {
            k: v for k, v in asdict(score).items() if k != "signal"
        } == pytest.approx(q, abs=1e-10, rel=0)
