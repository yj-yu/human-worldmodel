"""Interactive four-way prediction, provenance and transfer back to 3D."""

from __future__ import annotations

import json
import shutil
import subprocess

import pytest

from tools.evidence import composition_assets as assets


def test_composition_models_tied_to_study_with_no_sessions():
    assert assets.ASSET.read_text() == assets.render()
    exported = assets.stored()
    manifest = json.loads((assets.HERE / "composition_fits.json").read_bytes())
    table = exported["evidence"]
    assert set(table) == {"all", "apart", "random", "futures"}
    assert set(exported["models"]) == set(table) - {"all"}
    for name in table:
        row = table[name]
        assert (row["people"], row["origins"], row["pairs"]) == (55, 1494, 15178)
        assert row["counts"] == manifest["fits"][name]["counts"]
        if name == "all":
            continue
        model = exported["models"][name]
        assert model["source_fit_sha256"] == manifest["fits"][name]["sha256"][7]
        assert model["train"] == {"people": 56, "windows": row["counts"]["origins"]}
        assert model["credit"] == assets.base.model()["credit"]
        assert "CC BY 4.0" in model["credit"]
        assert len(model["net"]) == 2
        assert not {
            "logs",
            "records",
            "loss",
            "readings",
            "people",
            "history",
        }.intersection(model)
    assert table["apart"]["counts"]["future"]["both"] == 0
    assert table["random"]["counts"]["origins"] == table["apart"]["counts"]["origins"]
    assert table["apart"]["difference"]["normalized"]["limits"][0] > 0
    assert table["all"]["difference"]["normalized"]["limits"][0] < 0


def run(program):
    if shutil.which("node") is None:
        pytest.skip("Node required")
    subprocess.run(
        [
            "node",
            "-e",
            r"""
globalThis.HWMStudio={}
const assert=require('node:assert/strict')
for(const id of 'food_data foods dynamics session prompt rollout_data rollout rollout_world sensor_gru composition_data composition composition_world composition_chart'.split(' ')) require('./hwm_'+id+'.js')
const {Dynamics:D,WorldRollout:L,Composition:C,CompositionWorld:A,ScenarioPrompt:P,Rollout:R}=HWMStudio
const e=D.makeEvent
const plan=events=>D.plan({renal:D.kidney()},events,360)
const near=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<eps,[a,b])
"""
            + program,
        ],
        cwd=assets.ASSET.parent,
        check=True,
    )


def test_composition_requests_are_plan_edits_at_the_current_clock():
    run(r"""
for(const [prefix, text] of [
 ['행동 조합 ', '초코파이 두 개 먹고 20분 걷기'],
 ['식사와 운동 조합', ''], ['조합 예측: ', '사과 한 개'],
 ['combine actions ', 'walk 15 min'], ['Action composition: ', '']
]){
 const p=P.parse(prefix+text)
 assert.ok(p.ok&&p.keep)
 assert.equal(p.view,'rollout-lab')
 assert.deepEqual(p.panel,{text,composition:true})
 assert.deepEqual(p.events,[])
}
assert.ok(!P.parse('사과 한 개 먹고 20분 걷기').panel?.composition)
assert.ok(!P.parse('2시간 예측').panel.composition)
""")


def test_composition_rollouts_share_past_leave_sleep_and_keep_empty_channels_known():
    run(r"""
const run=plan([e('meal',12),e('walk',54,{duration:25}),e('meal',84)])
const o=L.compare(run,45)
const bins=o.log.future
bins[13].sleep=.4
const copy=structuredClone(o)
const predict=(arm,bs=bins)=>C.run(arm,o.clock,o.history,o.log.past,bs)
const seen=new Set()
for(const name of ['all','apart','random','futures']){
 const result=predict(name)
 const v=result.values
 assert.equal(result.both,40)
 seen.add(v.J[12][0])
 for(const k of C.keys){
  const branch=C.branch(bins,k)
  const encoded=branch.map(b=>R.encode(0,b))
  for(const row of encoded)assert.deepEqual(row.slice(12),[1,1,1,1])
  assert.equal(encoded[13][11],.4)
  assert.ok(encoded.some(b=>b[2])===['J','M'].includes(k))
  assert.ok(encoded.some(b=>b[6])===['J','A'].includes(k))
  if(name==='all')assert.deepEqual(v[k],R.forecast(o.state,branch,'F').values)
 }
 for(let i=0;i<24;i++)for(let j=0;j<2;j++){
   near(v.D[i][j],v.M[i][j]+v.A[i][j]-v.Z[i][j])
   near(result.gap[i][j],v.J[i][j]-v.D[i][j])
   if(i<7)assert.equal(result.gap[i][j],0)
 }
 assert.ok(result.gap.slice(7).flat().some(x=>Math.abs(x)>.01))
 const only=C.branch(bins,'A')
 const single=predict(name,only)
 assert.equal(single.both,null)
 assert.deepEqual(single.values.J,v.A)
 assert.ok(single.gap.flat().every(z=>z===0))
 const modified=structuredClone(bins)
 modified[20].cycle=.9
 const later=predict(name,modified)
 for(const key of [...C.keys,'D'])assert.deepEqual(later.values[key].slice(0,20),v[key].slice(0,20))
}
assert.deepEqual(o,copy)
assert.equal(seen.size,4)
for(const invalid of [{meals_known:false},{activity_known:false},{carb:10},{walk:1.1}]){
 assert.throws(()=>predict('all',[invalid,...bins.slice(1)]),RangeError)
}
assert.throws(()=>predict('all',bins.slice(1)),RangeError)
assert.throws(()=>predict('missing'),RangeError)
assert.throws(()=>C.branch(bins,'D'),RangeError)
""")


def test_composition_edited_plan_and_simulated_prefix_are_independent_of_sensor_outputs():
    run(r"""
const rows=P.parse('초코파이 두 개 먹고 20분 걷기, 물 250mL, 한시간 뒤 소변').events
const run=plan([e('meal',0), ...rows.map(z=>({...z,at:45+z.at})),e('walk',212)])
const original=structuredClone(run)
assert.deepEqual(A.limits(run,45),{range:[-5,95],meals:true})
const draft=A.edit(run,45,20,150)
assert.deepEqual(draft.events.map(x=>x.at),[0,45,70,70,130,212])
const food=draft.events[1]
assert.deepEqual([food.items[0].grams,food.amount,food.sugars,food.fat,food.protein],[117,75,42,21,6])
for(const ref of ['A','M','Z']){
 const out=A.pair(run,45,draft,ref,35)
 assert.ok(out.composition)
 assert.equal(out.tick,80)
 const {before,after}=out.preview
 assert.deepEqual(after.events,draft.events)
 const baseline=before.events.map(z=>z.kind)
 assert.equal(baseline.includes('walk',1)&&baseline.filter(x=>x==='walk').length===2,ref==='A')
 assert.equal(baseline.includes('meal',1),ref==='M')
 for(const k of ['water','void'])assert.ok(baseline.includes(k))
 for(const k of Object.keys(D.metrics))assert.deepEqual(before.data[k].slice(0,45),after.data[k].slice(0,45))
 assert.deepEqual(before.events.at(-1),run.events.at(-1))
}
for(const args of [[1,100],[-10,100],[100,100],[0,205],[0,20],[0,NaN]])
 assert.throws(()=>A.edit(run,45,...args),RangeError)
for(const key of ['J','D'])assert.throws(()=>A.pair(run,45,draft,key,10),RangeError)
assert.deepEqual(run,original)
const moving=plan([e('walk',38,{duration:25}),e('meal',72)])
assert.deepEqual(A.limits(moving,45).range,[0,0])
assert.throws(()=>A.edit(moving,45,5,100))
const end=A.pair(moving,45,A.edit(moving,45,0,50),'M',25)
assert.equal(end.preview.before.events[0].duration,7)
assert.equal(end.preview.before.events[1].amount,30)
const late=plan([e('walk',161,{duration:24})])
assert.deepEqual(A.limits(late,45).range,[0,0])
assert.throws(()=>A.pair(late,45,A.edit(late,45,0,100),'A',120),/unchanged/)
""")


def test_composition_model_limits_in_csv_leave_actual_food_amounts_intact():
    run(r"""
const run=plan(P.parse('초코파이 한 상자 먹고 30분 걷기').events)
const edit=A.edit(run,0,10,100)
const {past,future}=edit.log
const o=L.compare(run,0)
const sim=C.run('apart',o.clock,o.history,past,future)
const lines=C.csv(sim,future,10,100).trim().split('\r\n').map(s=>s.split(','))
const header=lines.shift()
assert.equal(lines.length,24)
assert.ok(lines.every(row=>row.length===header.length))
const col=k=>lines.map(r=>+r[header.indexOf(k)])
assert.equal(col('horizon_min').at(-1),120)
assert.equal(col('carb_input_g')[0],150)
assert.equal(col('fat_input_g')[0],60)
assert.equal(col('protein_input_g')[0],24)
assert.equal(col('walk_fraction').reduce((a,b)=>a+b,0),6)
assert.deepEqual(col('J_glucose_mg_dl'),sim.values.J.map(z=>z[0]))
assert.deepEqual(col('gap_pulse_bpm'),sim.gap.map(z=>z[1]))
assert.equal(edit.events[0].amount,300)
assert.equal(A.pair(run,0,edit,'M',30).preview.before.events[0].amount,300)
""")
