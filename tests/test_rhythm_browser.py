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


def test_new_combinations_language_times_and_invalid_entries():
    script("""
s.ScenarioPrompt={MAX_LENGTH:480};
require('./hwm_rhythm_language.js');
const l=s.RhythmLanguage;
const parsed=x=>l.parse(l.request(x).text);
assert.equal(l.request('한 시간 걷고 물 한 잔'),null);
const p=parsed('호흡 리듬 시속 3.6km로 걸으면서 네 걸음에 한 번 숨 쉬고 8초 뒤 여섯 걸음, 5초 후 5걸음');
assert.equal(p.speed,3.6);
assert.deepEqual(p.changes,[{at:0,steps:4},{at:8,steps:6},{at:13,steps:5}]);
assert.deepEqual(parsed('breathing rhythm walk at 3.6 km/h, 4 steps per breath, after 8 seconds 6 steps, at 13 seconds five steps'),p);
const q=parsed('지금부터 6.5걸음마다 한 번 숨 쉬다가 2.75초 뒤 7걸음');
assert(q.append);
assert.deepEqual(l.edit(p.changes,9.333,q.changes),[...p.changes.slice(0,2),{at:9.333,steps:6.5},{at:12.083,steps:7}]);
assert.throws(()=>l.edit(p.changes,119,q.changes),RangeError);
for(const phrase of ['4 steps then 6 steps','4 steps after 0 seconds 3 steps','8 km/h 3 steps',
    '4 steps after 123 seconds 3 steps','4 steps at 10 s 7 steps at 6 s 8 steps',
    '4걸음에 두 번 호흡','4걸음마다 물 200ml 마시고 숨을 쉬어','2걸음','9걸음','-4 steps','.4 steps',
    '4걸음 후 사과 세 개','now 4 km/h 4 steps','4 steps then .3 seconds later 7 steps','4걸음 8초 뒤'])assert.throws(()=>l.parse(phrase),RangeError,phrase);
""")


def test_motion_material_tracks_deforming_lobe_through_zoom_and_orbit():
    script("""
s.BreathData={imaging:{lobes:Array.from({length:5},()=>[1])}};
s.Ventricle={};
require('./hwm_lung_model.js');
require('./hwm_lv_render.js');
require('./hwm_lung_surface.js');
const sample=s.LungSurface.sample, L=s.Lung;
const cal={mode:'free',a:[.83,0,0,.83,0],base:3260};
const origin=[0,1352,9],gaps=[[43,12,-23]];
const probes=[[-.25,1457,37.8],[60.254,1240,-55.65],[60.257,1215,37.8],[-117.2,1332.5,50.9]];
const codes=[];
for(const [x,y,z] of probes){
   const fixed=sample(1.1*x,1.1*y,1.1*z);
   codes.push(fixed);
   assert(Math.abs(fixed-sample(1.1*x+64,1.1*y,1.1*z-64))<1e-10);
   const field=L.field(cal.a,x,y,z,[]);
   for(const v of [0,870,1170,3000]){
      const def=L.frame(cal,v), p=[];
      L.point(x,y,z,field,0,def,p);
      for(const offset of [null,gaps]){
        for(const yaw of [-2.9,-.32,0,.85,1.59,2.47]){
           const cam=s.LVRenderer.camera({yaw,pitch:.29,roll:.35,zoom:1.46},561,397,390);
           const shade=s.LungSurface.shade(cam,origin,offset,cal,def);
           const q=cam.project(...p.map((w,i)=>w-origin[i]+(offset?.[0][i]??0)));
           assert(Math.abs(shade(...q,0)-fixed)<2e-5);
        }
      }
   }
}
assert(Math.max(...codes)-Math.min(...codes)>.01);
""")


def test_synchronized_public_api_preserves_free_estimator_and_forecast():
    from math import cos, sin, tau

    from human_worldmodel.learning.guidance import Guidance

    target = 4.3
    cue = 0.943
    samples = [i / 100 for i in range(-2999, 1)]
    raw = [cos(tau * 1.8 / target * t - cue) for t in samples]
    hz = [1.8 if t > -3 else 1.7 for t in samples]
    a = Guidance.observe(target, hz, raw)
    assert a.cue == pytest.approx((cos(cue), sin(cue)))
    assert (a.current, a.trailing) == pytest.approx((108, 102.6))
    with pytest.raises(ValueError, match="issue_s"):
        a.fitted(170, 103)
    with pytest.raises(ValueError, match="history"):
        Guidance.observe(target, hz[1:], raw)
    with pytest.raises(ValueError, match="missing"):
        Guidance.observe(target, hz, raw, active=[True] * 2969 + [False] * 31)
    with pytest.raises(ValueError, match="phase"):
        Guidance.observe(target, hz, [0] * 3000)
    for given in ((0, -0.9), (0,), (float("nan"), 0)):
        with pytest.raises(ValueError, match="cue"):
            WALK.initial(4, cue=given)
    js = json.loads(
        script("""
require('./hwm_rhythm_sync.js');
const sync=s.RhythmSync;
const hz=Float64Array.from({length:16801},(_,i)=>i>16500?1.8:1.7);
const signal=hz.map((v,i)=>Math.cos(2*Math.PI*1.8/4.3*(i-16800)/100-.943));
const result=sync.predict({hz,signal},4.3,168,103);
const out=[];
for(const name of ['current','trailing','fitted']){
 const p=result[name], program=r.program(f,p.cadence,[{at:0,steps:4.3},{at:7.25,steps:7.1}],p.anchor,cadence);
 const y=program.at(10.7);
 assert.deepEqual(y.c.mean,r.forecast(f,cadence,7.1));
 out.push([p.cadence,...p.anchor.cue,...y.state.chest,y.volume,y.state.steps]);
}
console.log(JSON.stringify(out));
""")
    )
    for rate, line in zip((a.current, a.trailing, a.fitted(168, 103)), js, strict=True):
        guide, origin = a.start(WALK, cadence=rate)
        assert guide.forecast(target) == WALK.forecast(target)
        y = guide.advance(guide.advance(origin, target, 7.25), 7.1, 3.45)
        assert line == pytest.approx(
            [rate, *origin.cue, *y.chest, y.volume_ml, y.step_count], abs=1e-8
        )


def test_signal_issues_are_causal_and_validation_uses_separate_clock():
    script("""
require('./hwm_rhythm_sync.js');
const g=s.RhythmSync, TAU=2*Math.PI;
const rows=[g.headers.control[0]],chest=[g.headers.belt[0]];
for(let j=0;j<=5400;j++)
 rows.push([j/100,1.75,Math.cos(.35*TAU*j/100)].join(','));
for(let j=0;j<=21600;j++)
 chest.push([j/400,2+Math.sin(.35*TAU*j/400)].join(','));
const log=g.decode(rows.join('\\r\\n'),'control'),y=g.observed(g.decode(chest.join('\\n'),'belt'),30);
const p=g.predict(log,5,30);
const short=g.decode(rows.slice(0,3002).join('\\n'),'control');
assert.deepEqual(g.predict(short,5,30),p);
assert.deepEqual(g.updates(short,5,30),{});
const old=g.updates(log,5,30);
assert(Math.abs(p.current.anchor.cue[0]+1)<1e-10);
assert.equal(g.compare(old.fresh,y,20,24).n,8);
assert.equal(g.compare(p.current,y).n,48);
assert(Math.abs(g.compare(old.fresh,y).mae-g.compare(p.current,y).mae)<1e-11);
log.signal.fill(0,3001);
assert.deepEqual(g.predict(log,5,30),p);
assert.deepEqual(g.updates(log,5,30),{rate:old.rate});
log.hz.fill(1.98,3001);
assert.deepEqual(g.predict(log,5,30),p);
assert.deepEqual(g.updates(log,5,30).rate.trace.slice(0,4),old.rate.trace.slice(0,4));
assert.notDeepEqual(g.updates(log,5,30).rate,old.rate);
const full=rows.join('\\n');
for(const [what,why] of [[full.replace('time_s','person'),'header'],[full.replace('0.01,','0.02,'),'time'],
 [full.replace('0.01,','=CMD(),'),'number'],[full.replace('1.75,','NaN,'),'number'],[rows.slice(0,100).join('\\n'),'size']])
 assert.throws(()=>g.decode(what,'control'),new RegExp(why));
assert.throws(()=>g.predict(log,5,30,105),/fitted/);
assert.throws(()=>g.predict(log,10,30),/steps/);
assert.throws(()=>g.predict(log,4,30.003),/time/);
assert.throws(()=>g.predict(log,4,29),/time/);
assert.throws(()=>g.observed(new Float64Array(550),30),/belt/);
assert.throws(()=>g.observed(new Float64Array(541),30.01),/belt/);
assert.throws(()=>g.compare(p.current,y,7,6),/time/);
log.enabled[3000]=0;
assert.throws(()=>g.predict(log,5,30),/missing/);
assert.throws(()=>r.program(f,cadence,[{at:0,steps:4}],{cue:[3,7]}),/cue/);
""")
