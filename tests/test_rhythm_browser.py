"""Three independent paths: trained arrays, Python API and browser package."""

from __future__ import annotations

import json
import shutil
import subprocess

import pytest

from human_worldmodel.learning import rhythm as model
from tools.evidence import rhythm_assets as assets

A = model.Averages
W = model.WalkingRhythm
BASE = A(19.35, 22.51, 12.26, 92.3)
WALK = W(BASE, 99.7)


def script(source):
    node = shutil.which("node")
    if not node:
        pytest.skip("Node is needed for the JavaScript agreement test")
    run = subprocess.run(
        [
            node,
            "-e",
            """
const assert=require('node:assert/strict');
require('./hwm_dynamics.js');
const s=HWMStudio;
s.GaitData=s.WalkwayMotion={speeds:[{speed:3.8}]};
require('./hwm_world_stride.js');
require('./hwm_rhythm_data.js');
require('./hwm_rhythm.js');
const r=s.Rhythm, f={b:19.35,q:22.51,o:12.26,h:92.3}, cadence=99.7;
"""
            + source,
        ],
        cwd=assets.DEST.parent,
        text=True,
        check=True,
        capture_output=True,
    )
    return run.stdout


def test_packaging_and_separation_of_evaluation():
    params = json.loads(assets.PARAMS.read_text())
    assert params["version"] == model.VERSION
    assert assets.DEST.read_text() == assets.render(params)
    assert "study" not in params
    d = assets.study()
    assert d["ordered"] == 12
    assert d["timing"][2]["direction"]["equilibrium"] == pytest.approx(0.79297821)
    assert d["outcomes"]["q"]["mae"]["hold"] < d["outcomes"]["q"]["mae"]["update"]
    assert d["outcomes"]["b"]["mae"]["target"] < d["outcomes"]["b"]["mae"]["command"]
    assert d["conditions"][0]["steps"] == 3 and d["conditions"][-1]["steps"] == 8


def test_semigroup_fork_absent_channel_and_continuous_steps():
    a = WALK.initial(4.4)
    assert a.volume_ml == 0
    assert WALK.outside(4.4) == ()
    first = WALK.advance(a, 4.4, 3.6)
    left = WALK.advance(first, 4.4, 8.1)
    same = WALK.advance(a, 4.4, 11.7)
    right = WALK.advance(first, 6.7, 8.1)
    assert left.chest == pytest.approx(same.chest, abs=1e-12)
    assert left.volume_ml == pytest.approx(same.volume_ml, abs=1e-10)
    assert left.step_count == right.step_count
    assert left.chest != right.chest
    assert first == WALK.advance(a, 4.4, 3.6)
    assert WALK.advance(first, 6.7, 0).chest == first.chest
    assert WALK.advance(first, 6.7, 0).volume_ml == pytest.approx(first.volume_ml)
    reduced = W(A(19.35, 22.51, 12.26), 99.7)
    for k in range(301):
        steps = 3 + k / 60
        y = WALK.forecast(steps)
        assert y.ventilation == pytest.approx(y.litres_per_breath * y.breaths)
        partial = reduced.forecast(steps)
        assert partial.pulse is None
        assert partial.signals()[:3] == y.signals()[:3]
        assert WALK.forecast(steps, method="context") == WALK.forecast(
            5, method="context"
        )
    assert BASE.transfer(5).pulse != BASE.transfer(5, previous=3).pulse
    assert reduced.initial(5).beat_count is None
    assert WALK.forecast(6, early=BASE, method="update") != WALK.forecast(6)
    for fn in (
        lambda: WALK.forecast(2.99),
        lambda: WALK.forecast(8.1),
        lambda: WALK.forecast(4, early=BASE),
        lambda: WALK.forecast(4, method="update"),
        lambda: WALK.advance(first, 4, -1),
        lambda: W(BASE, float("nan")),
        lambda: A(0, 23, 11),
        lambda: BASE.transfer(4),
    ):
        with pytest.raises(ValueError):
            fn()


def test_browser_unseen_inputs_and_instantaneous_flow():
    raw = script("""
const c=[{at:0,steps:4.4},{at:3.6,steps:6.7},{at:11.7,steps:3.1}];
const p=r.program(f,cadence,c);
const q=r.program(f,cadence,c.slice(0,1));
for(const t of [0,.001,3.55,2.9,1,.03]){
  assert.deepEqual(p.at(t),q.at(t));
  assert.deepEqual(p.at(t),p.at(t,true));
}
assert.deepEqual(p.at(11,true),q.at(11));
assert.deepEqual(p.at(3.6).state.chest,q.at(3.6).state.chest);
assert(Math.abs(p.at(3.6).volume-q.at(3.6).volume)<1e-10);
const samples=[];
for(let t=.053;t<24;t+=.079){
  const now=p.at(t);
  const numerical=(p.at(t+1e-5).volume-p.at(t-1e-5).volume)/2e-5;
  assert(Math.abs(now.flow-numerical)<1e-4);
  samples.push([t,...now.state.chest,...now.state.cue,now.volume,now.state.steps,now.state.beat,now.phi]);
}
for(const cases of [[],[{at:1,steps:6}],c.concat({at:11.65,steps:4}),[{at:0,steps:8.1}]]){
  assert.throws(()=>r.program(f,cadence,cases),RangeError);
}
const unknown={...f,h:null};
assert.equal(r.forecast(unknown,cadence,6).h,null);
assert.equal(r.transfer(unknown,6).h,null);
assert.equal(r.program(unknown,cadence,c).at(1).beat,null);
const data=r.walking({person:{}});
assert.equal(data.speed,4);
assert.equal(data.live,false);
const plan=s.Dynamics.plan({},[s.Dynamics.makeEvent('walk',1,{amount:3.8,duration:7})],8);
const subject={result:{current:plan},minute:4,person:{}};
const active=r.walking(subject);
assert(active.live);
assert.equal(active.free.b,plan.data.breaths[4]);
assert.equal(r.walking(subject,4.1).live,false);
assert.equal(r.walking(subject,3.8,{...f,cadence}).free.q,f.q);
assert.throws(()=>r.walking(subject,3.8,{...f,b:0,cadence}),RangeError);
process.stdout.write(JSON.stringify(samples));
""")
    a = WALK.initial(4.4)
    b = WALK.advance(a, 4.4, 3.6)
    c = WALK.advance(b, 6.7, 8.1)
    for t, *values in json.loads(raw):
        pose = (
            WALK.advance(a, 4.4, t)
            if t < 3.6
            else WALK.advance(b, 6.7, t - 3.6)
            if t < 11.7
            else WALK.advance(c, 3.1, t - 11.7)
        )
        assert values == pytest.approx(
            [
                *pose.chest,
                *pose.cue,
                pose.volume_ml,
                pose.step_count,
                pose.beat_count,
                pose.phase,
            ],
            rel=0,
            abs=3e-10,
        )
