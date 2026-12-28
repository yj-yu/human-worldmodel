"""Schedule-driven articulation, independent of numerical physiology."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

import pytest

ASSETS = Path(__file__).resolve().parents[1] / "src/human_worldmodel/studio3d/assets"
pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="Node required")


def run(program):
    subprocess.run(
        [
            "node",
            "-e",
            r"""
globalThis.HWMStudio={}
const assert=require('node:assert/strict')
for(const key of 'body gait_timing gait_data walkway walkway_motion gait_rig reach_weights reach reach_props reach_bind reach_rig pedal_data pedal_model pedal_rig pedal_props food_data foods dynamics run_data run_model run_rig session prompt world_stride world_reach action_track'.split(' '))require('./hwm_'+key+'.js')
const {ActionTrack:T,Dynamics:D,WorldStride:W,ScenarioPrompt:P,ReachRig:R}=HWMStudio
const e=D.makeEvent
const plan=(events,n=150)=>D.plan({renal:D.kidney()},events,n)
const get=(track,m,u=.5)=>T.frame(track,T.at(track,m,u))
const near=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<eps,[a,b])
"""
            + program,
        ],
        cwd=ASSETS,
        check=True,
    )


def test_prompt_presentation_does_not_change_assumptions_or_hide_input_errors():
    run(r"""
for(const [plain,cmd] of [
 ['초코파이 한상자 먹고 한시간뒤에 쉬를 할때','동작 재생 '],
 ['초코파이 2개 먹고 30분 걷기, 물 250mL 마시고 1시간 뒤 소변','전신 동작으로 재생 '],
 ['오전 9시에 사과 한 개 먹고, 25분 달리기','연속 모션 재생 '],
 ['drink 100 mL water, 5 min later run for 15 min','play actions '],
 ['walk 30 min then eat two bananas','animate the schedule ']
]){
 const normal=P.parse(plain), both=[P.parse(cmd+plain),P.parse(plain+' '+cmd.trim())]
 assert.ok(normal.ok,[plain,normal.error])
 for(const result of both)assert.deepEqual(result,{...normal,view:'sequence'})
}
for(const phrase of ['배뇨통','초코파이 50상자','물 20000 ml','술을 마시고 약을 먹기','x'.repeat(480)]){
 assert.ok(!P.parse('동작 재생 '+phrase).ok,phrase)
}
assert.ok(P.parse('동작 재생').keep)
assert.deepEqual(P.parse('play actions').events,[])
assert.equal(P.parse('물 한잔 마시는 동작').view,'reach')
for(const tail of ['쉬','쉬었다가','휴식','쉬기','쉬를 할 때','쉬할때','소변']){
 const p=P.parse('초코파이 한상자 먹고 한 시간 뒤에 '+tail)
 assert.equal(p.events[0].at,0)
 assert.equal(p.events[0].duration,20)
 assert.equal(p.inspect,80,tail)
 assert.equal(p.events.length,/쉬를|쉬할|소변/.test(tail)?2:1)
}
assert.equal(P.parse('60분 뒤 물 200mL').events[0].at,60)
""")


def test_synchronization_and_mass_do_not_depend_on_display_time():
    run(r"""
const events=P.parse('동작 재생 초코파이 한 상자 먹고 한 시간 뒤 쉬를 할 때').events
const a=D.plan({mass:71.92,glucose:88.9,renal:D.kidney()},events,150)
const b=plan([e('water',3,{amount:400}),e('void',80,{amount:50})])
const original=structuredClone([a,b])
const t=T.compile(a,b)
assert.ok(t.marks.includes(3)&&t.marks.includes(4)&&t.marks.includes(20)&&t.marks.includes(80))
assert.equal(t.time[0],0)
assert.equal(t.time.length,a.n+2)
near(t.time[81]-t.time[80],3.6)
assert.ok(t.time[4]-t.time[3]>=R.pathFor('glass').seconds-.000001)
assert.ok(t.time[20]>=R.pathFor('food').seconds)
assert.equal(get(t,19).current.row.feed.shape,'food')
assert.ok(!get(t,20).current.row.feed)
assert.ok(!get(t,79).current.row.sample)
const s=get(t,80).current.row.sample
assert.equal(s,a.samples[0])
near(s.ml,164)
near(s.mg,9.79954,.001)
const alt=T.compile(a,plan(events))
near(get(alt,80).reference.row.sample.mg,10.38845,.0001)
assert.notEqual(get(alt,80).reference.row.sample.mg,s.mg)
near(s.weightVolumePct,s.mg/(10*s.ml))
assert.equal(get(t,80).reference.row.sample.percent,50)
assert.equal(get(t,80).reference.row.sample.remaining,b.data.bladder[80])
assert.ok(!get(t,81).current.row.sample)
assert.equal(T.frame(t,-1).minute,0)
assert.equal(T.frame(t,t.seconds+2).minute,t.n)
for(let m=0;m<=a.n;m++){
 assert.equal(T.frame(t,t.time[m]).minute,m)
 const middle=get(t,m)
 assert.equal(middle.minute,m)
 near(middle.fraction,.5)
}
assert.deepEqual([a,b],original)
assert.throws(()=>T.compile(a,plan([],60)),/horizon/)
""")


def test_gesture_and_cycle_phases_can_be_reconstructed_after_backward_seeks():
    run(r"""
const run=plan([e('meal',1,{duration:10}),e('water',5,{duration:2}),e('ergometer',11,{rpm:75,duration:9}),e('coffee',15)])
const t=T.compile(run)
near(get(t,2).current.phase,.15)
near(get(t,5).current.phase,.25)
near(get(t,6).current.phase,.75)
near(get(t,7).current.phase,.65)
const overlap=get(t,15).current
assert.equal(overlap.row.move.kind,'ergometer')
assert.equal(overlap.row.feed.shape,'cup')
assert.ok(!overlap.row.seated)
assert.equal(overlap.row.cadence,75)
assert.ok(!get(t,20).current.row.move)
const skeleton=(t,m,u)=>{
 const pose=T.pose(get(t,m,u).current)
 assert.ok(pose.bones.every(Number.isFinite))
 const {joints,mandible}=HWMStudio.ReachBinding
 assert.equal(pose.bones.length,joints*8)
 // Outside the close-up, the closed mandible inherits the head transform.
 const joint=i=>pose.bones.subarray(i*8,i*8+8)
 assert.equal(joint(mandible).length,8)
 assert.deepEqual(joint(mandible),joint(2))
 return pose.bones
}
const original=skeleton(t,17,.8)
assert.notDeepEqual(skeleton(t,17,.3),original)
assert.notDeepEqual(skeleton(t,2,.1),skeleton(t,2,.9))
assert.notDeepEqual(skeleton(t,6,0),skeleton(t,6,.9))
assert.deepEqual(skeleton(t,17,.8),original)
for(let m=11;m<20;m++){
 const {current}=get(t,m,0)
 near(current.phase,(3+(t.time[m]-t.time[11])*75/60*100)%100)
}
""")


def test_motion_reads_the_closing_cadence_and_respects_unsupported_bouts():
    run(r"""
const a=plan([e('walk',0,{duration:8,amount:4.2}),e('run',8,{duration:12}),e('cycle',20,{duration:1}),e('walk',21,{grade:3,duration:1}),e('ergometer',22,{duration:1}),e('water',23)])
const b=plan([e('walk',0,{duration:8,amount:5.9}),e('ergometer',8,{duration:12,rpm:90})])
const t=T.compile(a,b)
for(let m=0;m<20;m++){
 const {current,reference}=get(t,m,0)
 assert.equal(current.row.cadence,a.data.stepRate[m+1])
 assert.equal(current.row.move.kind,m<8?'walk':'run')
 assert.equal(reference.row.cadence,m<8?b.data.stepRate[m+1]:90)
 if([0,8].includes(m)){
   assert.equal(current.phase,3)
   assert.equal(reference.phase,3)
 }else{
   const last=get(t,m-1,0).current
   near(current.phase,W.advance(last.phase,last.row.stride,t.time[m]-t.time[m-1]))
   assert.notEqual(current.phase,reference.phase)
 }
}
for(let m=20;m<23;m++){
 const side=get(t,m).current
 assert.ok(side.row.exercise)
 assert.equal(T.pose(side),null)
}
assert.ok(get(t,23).current.row.seated)
assert.ok(get(t,24).current.row.seated)
assert.equal(T.pose(get(t,24).current).stage,'rest')
""")


def test_changes_after_a_branch_do_not_advance_the_earlier_visual_clock():
    run(r"""
const earlier=[e('water',1),e('meal',8,{duration:17})]
const a=T.compile(plan([...earlier,e('walk',29,{duration:6})]))
const b=T.compile(plan([...earlier,e('walk',29,{duration:20}),e('void',35),e('coffee',38)]))
for(let m=0;m<35;m++){
 near(a.time[m+1],b.time[m+1])
 for(const u of [0,.3,.61,.95]){
  const x=get(a,m,u).current, y=get(b,m,u).current
  assert.equal(x.phase,y.phase)
  assert.equal(x.row.cadence,y.row.cadence)
  if(!x.row.move)assert.deepEqual(T.pose(x)?.bones,T.pose(y)?.bones)
 }
}
assert.ok(get(b,35).current.row.sample)
assert.ok(!get(a,35).current.row.sample)
assert.ok(get(b,35).current.row.move)
assert.ok(!get(a,35).current.row.move)
""")


def test_inset_attention_and_sparks_use_only_available_history():
    run(r"""
require('./hwm_action_inset.js')
const I=HWMStudio.ActionInset
const prior=[e('meal',0,{duration:5}), e('walk',9,{duration:5})]
const events=[e('void',35),e('water',30),...prior]
const x=plan(events,100),a=T.compile(x)
for(const [m,mode] of [[0,1],[9,2],[14,1],[30,3],[35,3]]){
 const frame=get(a,m)
 assert.equal(I.follow(frame.current.row,x.events,m),mode)
}
const alt=plan([...prior,e('coffee',30),e('run',31,{duration:4})],100)
for(const key of ['glucose','hr','oxygen','bladder']){
 for(let m=0;m<30;m++)assert.deepEqual(I.trace(alt.data,m,key),I.trace(x.data,m,key))
 const history=I.trace(x.data,35,key)
 assert.equal(history.x,104)
 assert.equal(history.start,5)
 assert.ok(!/NaN|Infinity/.test(history.d))
 assert.equal(/H.+V/.test(history.d),key==='bladder')
 const changed=structuredClone(x.data)
 changed[key][4]=-1000
 assert.deepEqual(I.trace(changed,35,key),history)
}
""")


def test_paired_organs_align_history_and_do_not_invent_glucose_in_empty_bladder():
    run(r"""
for(const file of ['meal_model','pathway','action_inset','world_sequence','pair_organs'])require('./hwm_'+file+'.js')
const {PairOrgans:O,Pathway:L,Body:B}=HWMStudio
const m=87, base=plan([e('water',10,{amount:260}),e('void',m,{amount:62})])
const current=plan([e('meal',5,{amount:111}),e('void',m)])
const ledgers=[base,current].map(r=>L.ledger(r))
const before=ledgers.map(l=>O.inventory(l,m,true))
const after=ledgers.map(l=>O.inventory(l,m,false))
for(let i=0;i<2;i++){
 const sample=[base,current][i].samples[0]
 near(before[i].mass,after[i].mass+sample.mg)
 near(before[i].volume,after[i].volume+sample.ml)
 near(before[i].bladder,sample.mgDl)
 near(before[i].percent,sample.weightVolumePct)
}
// Advance only the scheduled fraction, not the whole bladder. Mismatched
// times in A and B must not invent a sample in the other branch.
for(let j=0;j<=100;j++){
 const f=j/100
 const values=O.compare(ledgers,m,'volume',j===0,f)
 ledgers.forEach((l,i)=>{
   const s=O.during(l,m,f)
   near(s.volume+f*l.renal.voided[m],before[i].volume)
   near(s.mass+f*l.renal.released[m],before[i].mass)
   near(s.volume,values.sides[i].value)
   if(s.volume>0)near(s.bladder,before[i].bladder)
   else assert.equal(s.bladder,null)
   assert.deepEqual(O.during(l,m-1,f),O.inventory(l,m-1,true))
 })
}
for(const f of [-0.01,1.001,NaN,undefined])assert.throws(()=>O.during(ledgers[0],m,f))
near(before[0].bladder,after[0].bladder)
assert.equal(after[1].mass,0)
assert.equal(after[1].volume,0)
assert.equal(after[1].shell,40)
for(const k of ['bladder','percent']){
 const empty=O.compare(ledgers,m,k,false)
 assert.equal(empty.sides[1].value,null)
 assert.equal(empty.sides[1].y,null)
 assert.equal(empty.delta,null)
 const next=O.compare(ledgers,m+1,k,false)
 assert.equal(next.sides[1].d.split('M').length,3)
 assert.ok(next.sides[1].value>0)
}
const changed=L.ledger(plan([...current.events,e('meal',m+1),e('water',m+2)]))
for(const key of ['volume','mass','bladder','percent','kidney','transit','stomach','intestine','systemic','glucose','hr','output','insulin']){
 const pair=O.compare(ledgers,m,key,true)
 assert.equal(pair.first,27)
 assert.ok(Number.isFinite(pair.delta))
 assert.deepEqual(pair,O.compare([ledgers[0],changed],m,key,true))
 for(const {d} of pair.sides)assert.ok(!/NaN|Infinity|undefined/.test(d))
 const equal=O.compare([ledgers[1],ledgers[1]],m,key,true)
 assert.deepEqual(equal.sides[0],equal.sides[1])
 assert.equal(equal.delta,0)
}
const track=T.compile(current,base),frame=get(track,m)
const {cameras,space}=O.miniatures(790,530,[frame.reference,frame.current],[null,null])
const [a,b]=cameras.map(c=>B.frame(c,395,530))
assert.equal(a.scale,b.scale)
assert.deepEqual(a.m,b.m)
near(b.project([0,1,0])[0]-a.project([0,1,0])[0],395-space)
assert.equal(O.miniatures(320,215,null,[null,null]),null)
""")
