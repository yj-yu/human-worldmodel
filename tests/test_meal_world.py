"""Shared meal history, action-dependent futures and independent organ ledgers."""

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
const assert=require('node:assert/strict')
for(const key of 'food_data foods dynamics food_filter_data food_filter meal_memory_data meal_memory meal_model pathway meal_world meal_chart prompt'.split(' '))require('./hwm_'+key+'.js')
const {Dynamics:D, ScenarioPrompt:P, MealWorld:W,MealChart:C, MealMemory:M, FoodFilter:F}=HWMStudio
const src={person:D.personOf({}),start:480,n:360}
const meal=(amount,at=0,overrides={})=>D.makeEvent('meal',at,{amount,...overrides})
const enter=line=>W.enter(line,src)
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,[a,b])
"""
            + program,
        ],
        cwd=ASSETS,
        check=True,
    )


def test_sentences_build_new_schedules_without_overwriting_the_current_world():
    run(r"""
const line='식사 비교 초코파이 한상자 먹고 한시간 뒤에 소변 vs 초코파이 두개 먹고 한시간 뒤에 소변'
const result=P.parse(line,src)
assert.ok(result.ok)
assert.ok(result.keep)
assert.deepEqual(result.events,[])
assert.equal(result.view,'meal-lab')
const {a,b}=result.panel
assert.deepEqual(a.events.map(e=>[e.at,e.kind,e.amount]),[[0,'meal',300],[80,'void',100]])
assert.equal(a.events[0].sugars,168)
assert.deepEqual(b.events.map(e=>[e.at,e.kind,e.amount]),[[0,'meal',50],[65,'void',100]])
const copy=structuredClone([a,b])
const pair=W.compare(src,a,b)
assert.deepEqual([a,b],copy)
assert.equal(pair.at,0)
const values=W.signals(pair,'population')
assert.equal(values[0].sensor[1],null)
assert.equal(values[0].sensor[0],0)
assert.equal(values[0].consumed[80],300)
assert.ok(values[1].sensor[65]>0)
assert.equal(C.series(values,'sensor')[2][60],null)
for(const [i,{ledger}] of pair.lanes.entries()){
 const [sample]=ledger.renal.samples
 near(100*sample.mg/sample.ml,sample.mgDl)
 near(sample.weightVolumePct,sample.mgDl/1000)
 assert.ok(Object.values(ledger.error).every(v=>v<1e-7))
 assert.equal(ledger.renal.volume[sample.at],0)
}
const patch=W.patch(pair,80,'bladder')
assert.deepEqual(patch.preview.after.events,b.events)
assert.deepEqual(patch.preview.before.events,a.events)
assert.deepEqual(patch.preview.assumptions,b.assumptions)
assert.equal(patch.tick,80)
assert.equal(patch.key,'bladder')
assert.throws(()=>W.patch(pair,-1,'glucose'))
const records=W.csv(pair,'population',values,0,'none').trim().split('\r\n')
assert.equal(records.length,2*(pair.n+1)+1)
const row=i=>Object.fromEntries(records[0].split(',').map((v,j)=>[v,records[1+i].split(',')[j]]))
assert.equal(row(80).sensor_delta_mg_dl,'')
assert.equal(row(80).stop_reason,'dose')
assert.equal(row(80).unsupported_after_min,'0')
assert.equal(row(79).voided_pct_wv,'')
assert.equal(row(80).side,'A')
assert.equal(row(361+65).side,'B')
near(+row(80).voided_pct_wv,pair.lanes[0].ledger.renal.samples[0].weightVolumePct)
near(+row(80).voided_ml,pair.lanes[0].ledger.renal.samples[0].ml)
assert.ok(+row(80).ureters_mg>0)
assert.equal(P.parse('식사 학습',src).panel.learn,true)
assert.equal(P.parse('compare meals 43g carbs vs 61g carbs',src).panel.b.events[0].amount,61)
for(const line of ['식사 비교 바나나 vs','식사 비교 초코파이 2개 vs ???','식사 비교 물 300ml vs 걷기 30분','compare meals 51g carbs vs 30g carbs vs 10g carbs'])assert.equal(P.parse(line,src).ok,false)
""")


def test_fork_midmeal_and_continue_from_the_causal_state():
    run(r"""
const A=W.lane([meal(47,7,{fat:3,protein:2,fiber:6,sugars:5,duration:55})])
const B=W.enter('탄수화물 62g 지방 7g 단백질 11g 식이섬유 5g 당류 15g',src,A,32)
assert.equal(B.events[1].at,32)
assert.equal(W.difference(A,B),32)
const pair=W.compare(src,A,B)
for (const method of ['macros','label','available']){
 const [a,b]=pair.lanes.map(l=>l[method])
 assert.deepEqual(a.slice(0,33),b.slice(0,33))
 assert.notDeepEqual(a[33],b[33])
 for(const l of pair.lanes)assert.deepEqual(l[method],F.trace(method,l.intake.meals,pair.n).rows)
}
const other=W.enter('25분 걷기',src,A,70)
const action=W.compare(src,A,other)
const [a,b]=W.signals(action,'population')
assert.deepEqual(a.sensor,b.sensor)
assert.notEqual(a.hr[85],b.hr[85])
assert.equal(action.at,70)
assert.deepEqual(W.signals(W.compare(src,B,A),'population').map(x=>x.sensor).reverse(), W.signals(pair,'population').map(x=>x.sensor))
const timed=W.compare(src,W.lane([meal(42,1300)]),A)
assert.equal(timed.n,1440)
assert.equal(W.difference(B,structuredClone(B)),null)
const history=M.replay(M.parse(W.practice(pair)))
const pop=W.signals(pair,'population'), trained=W.signals(pair,'adaptive',history.at(-1).weights)
assert.equal(history.length,9)
assert.deepEqual(pop,W.signals(pair,'adaptive',history[0].weights))
assert.deepEqual(trained[0].sensor.slice(0,33),trained[1].sensor.slice(0,33))
assert.notEqual(trained[0].sensor[80]-trained[1].sensor[80],pop[0].sensor[80]-pop[1].sensor[80])
for(const key of Object.keys(pop[0]).filter(k=>k!=='sensor'))
 assert.deepEqual(trained.map(z=>z[key]),pop.map(z=>z[key]))
assert.equal(C.peak([null,null],0,1),null)
assert.equal(C.peak([2,-4,4,null],0,3),1)
""")


def test_food_edits_and_sensor_support_are_explicit():
    run(r"""
const named=enter('바나나 한개')
const initial=W.initial({events:named.events},75,named.assumptions)
assert.ok(initial.scaled)
const first=named.events[0], half=initial.b.events[0]
assert.equal(first.items[0].grams,half.items[0].grams*2)
assert.equal(W.edit(named,0,{at:9,duration:4}).events[0].items[0].grams,first.items[0].grams)
assert.equal(W.edit(named,0,{protein:5}).events[0].items,undefined)
assert.throws(()=>W.edit(named,0,{sugars:1000}))
assert.throws(()=>W.edit(named,0,{duration:121}))
assert.throws(()=>W.edit(named,0,{fiber:first.amount}))
assert.throws(()=>W.edit(named,0,{gi:15}))
assert.throws(()=>W.update(named,2,meal(44)))
assert.throws(()=>W.portion(named,0,0))
assert.ok(W.initial({events:[]},0,[]).b)
assert.equal(W.selected([meal(55,3),meal(40,1),meal(50,81)],4),0)
assert.equal(W.selected([],0),-1)
const span=[meal(105,30),meal(56,149),meal(70,270)]
assert.equal(W.intake(span).stop,149)
assert.equal(W.intake([span[0], meal(56,150)]).stop,Infinity)
const drink=meal(75,30,{drinkRate:2.5,duration:5})
assert.equal(W.intake([drink]).reason,'drink')
const both=W.compare(src,W.lane(span),W.lane([drink]))
const known=W.signals(both,'population')
assert.ok(known[0].sensor[149]>0)
assert.equal(known[0].sensor[150],null)
assert.equal(known[1].sensor[31],null)
assert.ok(known[1].glucose[45]>known[1].glucose[0])
assert.equal(W.signals(both,'label')[0].sensor[31],null)
assert.throws(()=>W.signals(both,'other'))
assert.throws(()=>W.practice(W.compare(src,W.lane([]),W.lane([drink]))))
""")
