"""Replay each public observation and mass readout with the browser solver."""

import json
import shutil
import subprocess

import pytest

from tools.evidence import exposure_validation as v


def test_inputs_are_generated_from_the_frozen_runs():
    assert v.render() == v.JS.read_text()
    data = v.generate()
    assert len(data["cases"]) == 10 and len(data["trials"]) == 6
    assert data["locks"]["registry"] == v.trial.LOCK
    assert all(
        row["through"] in [24, 96]
        for row in data["cases"].values()
        if "recovery" in row
    )


def test_all_curves_masks_exits_and_summary_scores():
    if not (node := shutil.which("node")):
        pytest.skip("Requires Node")
    script = r"""
const A=require('node:assert/strict');
for(const part of ['data','flow','circulation_data','circulation','validation_data','validation'])require('./hwm_exposure_'+part+'.js');
const {ExposureCirculation:C,ExposureValidationData:D,ExposureValidation:V}=globalThis.HWMStudio;
const [day,late,anchor,exchange,urine]=process.argv.slice(1).map(k=>require(k));
const exp=V.create(),run=exp.run;
let samples=0,forecasts=0,registry=0,maxError=0;
const eq=(a,b,e=2e-5)=>{A.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<e,[a,b,e].join('/'));
 maxError=Math.max(maxError,Math.abs(a-b))};
function csv(sim) {
 const rows=V.csv(sim).trim().split('\n').map(s=>s.split(','));
 const head=rows.shift();
 A.equal(head.length,new Set(head).size);
 for(const r of rows){ A.equal(r.length,head.length); A.ok(!/NaN|undefined|Infinity/.test(r.join(','))) }
 return rows.map(r=>Object.fromEntries(head.map((k,i)=>[k,r[i]])));
}
function check(sim,h) {
 const v=sim.view(h);
 const r=v.model.vector(h);
 A.ok(r.every(x=>x>=0));
 eq(r.reduce((s,x)=>s+x,0),v.total,1e-7);
 eq(Object.values(v.state.amounts).reduce((s,x)=>s+x,0),v.total,1e-7);
 eq(v.state.sites.vein,sim.fit.plasma(h));
}
for(const k of V.families.reference){
 const first=day.cases[k],last=late.cases[k];
 for(const [start,choice] of Object.entries({AA:'primary_primary',BB:'alternative_alternative',AB:'primary_alternative',BA:'alternative_primary'})){
  for(const method of V.allowed('reference')){
    const r=run(k,{method,start});
    const exported=csv(r);
    A.equal(exported.length,r.points.length);
    r.points.forEach((o,i)=>{
      const j=i-first.hours.length;
      check(r,o.h);
      const expected=j<0?(start==='AA'?first.predictions:first.alternatives[choice])[method]?.[i]
                         :(last.starts[choice][method]??last.extra[method])[j];
      if(expected==null){A.equal(o.pred,null);A.equal(exported[i].estimate_ng_mL,'')}
      else {eq(o.pred,expected); forecasts++}
      if(o.h<=r.origin)A.ok(!o.eligible);
      if(o.eligible)A.ok(!o.used);
    });
    if(r.projection)A.equal(r.curve(r.end-1.23).pred,null);
    if(r.ref)check(r,r.end);
  }
 }
 const blind=run(k,{hidden:true});
 A.equal(blind.ref,null);A.equal(blind.method,'fixed');
 A.ok(csv(blind).every(v=>v.paired_reference_ng_mL===''));
 A.throws(()=>run(k,{hidden:true,method:'half'}));
 A.throws(()=>run(k,{start:'ZZ'}));
 const primary=run(k);
 const mass=primary.fit.at(24).amounts;
 const alt=primary.other.at(24).amounts;
 A.ok(alt.deep/mass.deep>9&&Math.abs(alt.urine/mass.urine-1)<.005);
}
for(const key of V.families.sampling) {
 const k=['chen','jiang'].includes(key)?key+'_test':key;
 const row=anchor.cases[k];
 for(const method of V.allowed('sampling')) {
    const sim=run(key,{family:'sampling',method});
    const source=exchange.paths[k][method];
    const y=source?.plasma??row.plasma[method];
    const per=source?.urine??row.urine[method];
    sim.points.forEach((z,i)=>{
      if(i>=y.length)A.equal(z.pred,null);
      else {eq(z.pred,y[i]);samples++}
      A.equal(z.eligible,z.h>6&&z.h<=72);
      check(sim,z.h);
    });
    if(per!=null)eq(sim.fit.at(row.through).percent,per);
    const expected=source?.scores??{day:row.score.day[method],late:row.score.late[method]};
    for(const [j,bin]of ['day','late'].entries()){
       eq(sim.scores[j].current.mae,expected[bin].mae);
       eq(sim.scores[j].current.factor,expected[bin].factor);
    }
    if(method==='F'&&per!=null){
      const q=run(key,{family:'sampling',method,split:sim.row.held.F});
      eq(q.fit.at(row.through).percent,exchange.groups.control.diagnostic[k].F_fit);
      eq(q.fit.plasma(13),sim.fit.plasma(13),1e-6);
      check(q,q.end);
    }
    A.ok(csv(sim).every(r=>+r.estimated_recovery_percent>=0));
 }
}
for(const key of V.families.registry)for(const phase of ['first','steady']){
 for(const method of ['nominal','calibrated','duration'])for(const withArea of [true,false]){
    const sim=run(key,{method,phase,withArea});
    const id=(withArea?'auc_':'')+method;
    eq(sim.tables.all.mae,urine.overall.scores[id].mae);
    eq(sim.tables.all.factor,urine.overall.scores[id].factor);
    eq(sim.tables[phase].mae,urine[phase].scores[id].mae);
    eq(sim.curve(24).measured,urine.observed[sim.row.nct][sim.mass][phase]);
    eq(sim.curve(24).pred,sim.condition.pred);
    A.equal(sim.curve(12).measured,null);
    const cursor=sim.view(0);
    A.equal(cursor.interval,0);
    A.equal(cursor.total>sim.row.mg,phase==='steady');
    if(phase==='steady')eq(sim.curve(24).plasma,sim.curve(0).plasma,1e-6);
    check(sim,0);check(sim,12);check(sim,24);
    A.equal(csv(sim).length,12);
    registry++;
 }
}
const z=run('reg4_10',{method:'custom',split:0});
A.equal(z.tables.all.factor,null);
eq(z.curve(24).pred,0);
for(const m of [-1,NaN,1.01,'1'])A.throws(()=>run('reg4_10',{method:'custom',split:m}));
A.throws(()=>run('seman25',{family:'registry'}));
A.throws(()=>C.experiment('sample51'));
A.throws(()=>C.experiment('sample10',{renal:1.5}));
A.throws(()=>C.experiment('sample10',{conductance:0}));
A.throws(()=>run('unknown'));
exp.clear();
console.log(JSON.stringify({maxError,samples,registry,forecasts}));
"""
    out = subprocess.run(
        [
            node,
            "-e",
            script,
            v.h.f.OUT,
            v.h.late.late.OUT,
            v.anchor.OUT,
            v.e.OUT,
            v.trial.OUT,
        ],
        cwd=v.JS.parent,
        capture_output=True,
        check=True,
        text=True,
        timeout=135,
    )
    counts = json.loads(out.stdout)
    assert (
        counts["samples"] > 1200
        and counts["registry"] == 72
        and counts["forecasts"] > 900
    )
    assert counts["maxError"] < 2.0e-5
