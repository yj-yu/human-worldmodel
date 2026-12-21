"""Generated two-history action forks, kept independent of organ ledgers."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

import pytest

ASSETS = Path(__file__).resolve().parents[1] / "src/human_worldmodel/studio3d/assets"
pytestmark = pytest.mark.skipif(not shutil.which("node"), reason="Node required")


def run(js):
    subprocess.run(
        [
            "node",
            "-e",
            r"""
const assert=require('node:assert/strict');
for(const key of 'food_data foods dynamics food_filter_data food_filter meal_memory_data meal_memory meal_model pathway meal_world meal_chart prompt rollout_data rollout rollout_world delay_data delay meal_fork'.split(' '))require('./hwm_'+key+'.js')
const {Dynamics:D,ScenarioPrompt:P,MealWorld:W,WorldRollout:L,MealFork:F}=HWMStudio;
const src={person:D.personOf({}),start:480,n:360};
const meal=(amount,at=0,extra={})=>D.makeEvent('meal',at,{amount,fat:7,protein:9,duration:12,...extra});
const draft=(...events)=>W.lane(events);
const enter=line=>W.enter(line,src);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,[a,b]);
const test=W.compare(src,draft(meal(45,0),meal(16,80),D.makeEvent('walk',76,{duration:24})),draft(meal(26,0),meal(75,102)));
"""
            + js,
        ],
        check=True,
        cwd=ASSETS,
        timeout=45,
    )


def test_schedules_from_sentences_keep_the_entering_world_intact():
    run(r"""
const text='연속 식사 예측 초코파이 두개를 먹고 한시간 뒤 바나나 한 개 vs 바나나 한 개 먹고 1시간 뒤 초코파이 2개'
for(const line of [text,'식사 연속예측','meal forecast 2 choco pies vs 1 banana','forecast meals']){
 const p=P.parse(line,src);
 assert.equal(p.view,'meal-lab');assert.equal(p.panel.forecast,true)
 assert.deepEqual(p.events,[]);assert.ok(p.keep)
}
assert.ok(!P.parse('식사 연속 예측 xx vs 바나나 한 개',src).ok)
const panel=P.parse(text,src).panel
const pair=W.compare(src,panel.a,panel.b)
assert.equal(F.start(pair),0)
const at=F.compare(pair,60),view=F.preview(pair,at,1)
assert.deepEqual(view.lanes.map(l=>l.body.events.map(e=>[e.at,e.amount])),[[[0,20],[65,20]],[[0,20],[65,50]]])
assert.equal(view.at,65)
for(const model of ['delay','original']){
 const early=F.matrix(at,model,1,0)
 assert.deepEqual(early.rows.map(r=>r.gap),[0,0])
 const later=F.matrix(at,model,12,0)
 assert.ok(later.rows[0].gap!==later.rows[1].gap)
 near(later.shared,(later.direct-later.swapped)/2)
}
for(const bad of [-1,241,1.5])assert.throws(()=>F.compare(pair,bad),/time/)
assert.throws(()=>F.compare(pair,0,{scope:'time'}),/policy/)
assert.throws(()=>F.compare(pair,0,{mode:'X'}),/policy/)
assert.throws(()=>F.compare(pair,0,{inputs:[]}),/input/)
""")


def test_four_copies_have_the_same_prefix_as_direct_evaluation():
    run(r"""
const saved=structuredClone(test)
const origin=61
for(const scope of F.scopes){
  for(const mode of F.policies){
   const f=F.compare(test,origin,{mode,scope})
   for(const [i,{prefix,plans}] of f.rows.entries()){
    const v=F.preview(test,f,i);
    assert.equal(prefix.held,59)
    for(const [j,plan] of plans.entries()){
      const lane=v.lanes[j]
      const w=L.fromRun({...lane.body,data:lane.ledger.data},origin,null,mode)
      assert.deepEqual(w.history,prefix.series)
      assert.deepEqual(w.values,plan.predictions.original.values)
      const hasWalk=(scope==='all'?j:i)===0;
      assert.equal(lane.body.events.some(e=>e.kind==='walk'),hasWalk)
      assert.equal(prefix.log.past.some(e=>e.meal),true)
      assert.deepEqual(plan.log.past,prefix.log.past)
    }
    for(const model of ['original','delay']){
      const [a,b]=plans.map(p=>p.predictions[model].values)
      assert.deepEqual(a.slice(0,3),b.slice(0,3))
      if(mode==='H'||(mode==='A'&&scope==='meals'))assert.deepEqual(a,b)
      else assert.notDeepEqual(a,b)
    }
   }
  }
}
assert.deepEqual(saved,test)
""")


def test_only_future_starts_move_including_when_a_meal_is_unfinished():
    run(r"""
const a=draft(D.makeEvent('sleep',0,{amount:7}),meal(40,16,{duration:40}),meal(55,60),D.makeEvent('run',24,{duration:15}))
const b=draft(D.makeEvent('sleep',0,{amount:4}),meal(30,30))
const pair=W.compare(src,a,b)
const fork=F.compare(pair,30,{scope:'all'})
assert.equal(fork.rows[0].plans[1].error,'overlap')
assert.equal(fork.rows[0].plans[0].steps,24)
assert.equal(F.preview(pair,fork,0),null)
assert.equal(F.value(fork.rows[0].plans[1],'delay',12,0),null)
assert.equal(F.directions(fork,'delay',0),null)
assert.equal(F.matrix(fork,'original',12,1).shared,null)
const opposite=F.preview(pair,fork,1)
assert.deepEqual(opposite.lanes[0].body.events.map(e=>[e.kind,e.amount]),[['sleep',4],['meal',55]])
const follow=F.compare(pair,31,{scope:'all'})
const copy=F.preview(pair,follow,0)
assert.deepEqual(copy.lanes[1].body.events.map(e=>e.kind),['sleep','meal','run'])
assert.equal(follow.rows[0].prefix.states.delay.pending.length,1)
assert.equal(follow.rows[0].plans[1].log.future[0].run,1)
assert.ok(follow.rows[0].plans[1].predictions.delay.features[0][3]>0)
for(const key of ['glucose','hr']){
 const values=copy.lanes.map(v=>v.ledger.data[key])
 assert.deepEqual(values[0].slice(0,60),values[1].slice(0,60))
}
""")


def test_caps_clip_no_meal_and_missing_doses_have_separate_flags():
    run(r"""
const raw=draft(meal(12,0),meal(200,48))
const b=draft(D.makeEvent('meal',48,{amount:20}))
const p=W.compare(src,raw,b)
const result=F.compare(p,0)
assert.equal(result.rows[0].plans[0].steps,9)
for(const {plans} of result.rows){
 assert.equal(plans[0].limit.caps[0].grams,200)
 assert.equal(plans[1].log.future[9].dose_known,false)
 assert.equal(plans[1].steps,24)
}
assert.equal(F.matrix(result,'delay',10,0).rows[0].a,null)
assert.ok(F.matrix(result,'delay',9,0).shared!=null)
assert.equal(F.directions(result,'delay',1),null)
const later=F.compare(p,62,{mode:'H'})
assert.equal(later.rows[0].plans[1].steps,0)
assert.equal(later.rows[1].plans[0].steps,24)
for(const mode of ['T','A','H']){
 const masked=F.compare(p,0,{mode})
 assert.equal(masked.rows[0].plans[0].steps,24)
 assert.equal(masked.rows[0].plans[0].predictions.delay.features[10][3],0)
}
const projected=F.preview(p,result,0)
assert.equal(projected.lanes[0].draft.events[1].amount,200)
assert.deepEqual(projected.lanes[0].ledger.data.glucose,p.lanes[0].ledger.data.glucose)
const half=W.compare(src,draft(meal(88,0,{duration:0}),meal(70,4)),b)
assert.equal(F.compare(half,0).rows[0].plans[0].steps,0)
const nominal=W.compare(src,draft(meal(150,0)),b)
assert.equal(F.compare(nominal,0).rows[0].plans[0].steps,24)
const drink=W.compare(src,draft(D.makeEvent('meal',10,{amount:50,drinkRate:2.5})),b)
assert.equal(F.compare(drink,0).rows[0].plans[0].steps,2)
""")


def test_no_sensor_feedback_or_private_history_in_the_export():
    run(r"""
const before=F.compare(test,60)
const input=Array.from({length:24},(_,i)=>[i===8?null:134.6421+i,i===2?null:88])
const read=structuredClone(input)
const f=F.compare(test,60,{inputs:[read,null]})
assert.deepEqual(input,read)
const a=F.preview(test,before,0),b=F.preview(test,f,0)
assert.deepEqual(a,b)
const m=F.matrix(f,'delay',12,0),r=F.matrix(before,'delay',12,0)
assert.notDeepEqual(m.rows[0],r.rows[0]);assert.deepEqual(m.rows[1],r.rows[1])
const saved=F.csv(f)
assert.ok(!saved.includes('134.6421'))
const lines=saved.trim().split('\r\n')
assert.equal(lines.length,1+4*24*2)
assert.ok(lines[1].includes('local_csv'))
assert.ok(lines.at(-1).includes('simulation'))
assert.ok(lines.slice(1).every(v=>v.split(',').length===lines[0].split(',').length))
const bad=input.slice()
bad[23]=[null,77]
assert.throws(()=>F.compare(test,60,{inputs:[bad,null]}),/coverage/)
assert.throws(()=>F.compare(test,60,{inputs:[input.slice(1),null]}),/rows/)
const changed=structuredClone(test)
for(const lane of changed.lanes) for(const k of ['glucose','hr']) lane.ledger.data[k].fill(NaN,60)
assert.equal(F.csv(F.compare(changed,60,{inputs:[read,null]})),saved)
for(const lane of changed.lanes) for(const k of ['glucose','hr']) lane.ledger.data[k].fill(520)
const outside=F.compare(changed,60,{inputs:[input,null]})
assert.equal(outside.rows[1].plans[0].steps,0)
assert.equal(outside.rows[0].plans[0].steps,24)
""")


def test_same_final_reading_different_path_changes_recurrent_state_only():
    run(r"""
const inputs=[{knots:[[110,66],[80,61],[101,70]]},{knots:[[96,65],[145,95],[101,70]]}]
const a=F.compare(test,0,{inputs})
for(const [i,r] of a.rows.entries()){
 assert.deepEqual(F.anchors.map(j=>r.prefix.series[j]),inputs[i].knots)
 assert.deepEqual(r.prefix.last,[101,70])
}
const one=a.rows[0].prefix.series
near(one[20][0],90.5)
assert.ok(F.csv(a).includes(',manual,'))
const m=F.matrix(a,'delay',12,0)
assert.notEqual(m.rows[0].a,m.rows[1].a)
assert.deepEqual(F.preview(test,a,0),F.preview(test,F.compare(test,0),0))
for(const points of [[],[[null,60],[90,60],[95,64]],[[70,5],[90,75],[95,70]],[[90,70],[NaN,70],[85,74]]]){
 assert.throws(()=>F.interpolate(points))
}
""")
