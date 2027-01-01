"""Browser coefficients must reproduce the archived early forecasts."""

import json
import shutil
import subprocess

import pytest

from tools.evidence import exposure_course as c


def test_archive_matches_the_screened_sources():
    assert c.JS.read_text() == c.render()
    o = c.generate()
    assert o["locks"] == {"daily": c.d.LOCK, "paired": c.s.LOCK}
    assert o["sensitivity"] == 357025 and o["subset"] == 1614
    assert o["challenge"] == 0
    assert len(o["daily"]) == 3 and len(o["paired"]) == 5


def test_same_draws_contributions_urine_and_errors_in_browser():
    if not (node := shutil.which("node")):
        pytest.skip("Requires Node")
    script = r"""
const A=require('node:assert/strict');
for(const part of ['data','flow','circulation_data','circulation','course_data','course'])require('./hwm_exposure_'+part+'.js');
const {ExposureCourse:X,ExposureCirculation:C,ExposureCourseData:D}=globalThis.HWMStudio;
const [frozen,score,paired,ratios]=process.argv.slice(1).map(k=>require(k));
let draws=0,events=0,peak=0;
const close=(x,y,e=2e-5)=>A.ok(Number.isFinite(x)&&Math.abs(x-y)<=e,[x,y,e].join('/'));
function verify(key,k,opts,expected) {
 const sim=X.simulate(key,{method:k,...opts});
 const a=expected.plasma[k];
 const rows=X.seriesCsv(sim).trim().split('\n').map(r=>r.split(','));
 const names=rows.shift();
 A.equal(names.length,new Set(names).size);
 A.equal(rows.length,sim.hours.length);
 sim.points.forEach((pt,j)=>{
    const h=pt.h;
    const state=sim.view(h),stored=expected.ledger?.[k];
    const contributions=pt.doses;
    const total=Object.values(state.state.amounts).reduce((a,b)=>a+b);
    close(total,125,1e-8);
    A.equal(contributions.length,5);
    close(state.state.plasma,pt.plasma,1e-9);
    close(pt.plasma,a[j],.0002);
    if(stored){
      contributions.forEach((v,r)=>{
        close(v,stored.contributions[j][r],.0002);
        close(sim.view(h,'day'+(5-r)).state.plasma,v,1e-9);
        events++;
      });
      close(state.interval,stored.urine_mg[j],.00001);
      close(state.state.amounts.urine,stored.cumulative_mg[j],.00002);
    }
    const raw=rows[j];A.equal(raw.length,names.length);
    close(+raw[names.indexOf('total_administered_mg')],125);
    close(+raw[names.indexOf('error')],pt.error);
    close(+raw[names.indexOf('interval_parent_urine_mg')],state.interval);
    close(sim.view(h,'earlier').state.plasma,pt.previous,1e-9);
    draws++;
 });
 return sim;
}
for(const [key,study] of Object.entries({daily:'8089085',triple:'10079507',evo:'10432875'})){
 const tr=frozen.predictions[study], grade=score.cases[study];
 for(const k of ['trough','two','tight','published']){
   const sim=verify(key,k,{},tr);
   close(sim.scores[0].current.mae,grade.scores[k].mae,.0002);
   close(sim.scores[0].current.factor,grade.scores[k].factor);
   if(tr.fed)verify(key,k,{fed:true},tr.fed);
 }
 const base=X.simulate(key);
 for(const shift of [[-1,0,1,-1],[1,-1,-1,1]]){
    const alt=verify(key,'trough',{shift},tr.variants[shift.slice(0,3).join(',')]);
    close(alt.points[0].measured,base.points[0].measured-shift[0]*base.row.margin);
    close(alt.points.at(-1).measured,base.points.at(-1).measured-shift[3]*base.row.margin);
    A.notDeepEqual(alt.fit.p,base.fit.p);
 }
 const future=X.simulate(key,{shift:[0,0,0,1]});
 A.deepEqual(future.fit.p,base.fit.p);
 A.deepEqual(future.points.map(p=>p.plasma),base.points.map(p=>p.plasma));
 A.notDeepEqual(future.scores,base.scores);
 for(const id of ['day6','compare','__proto__'])A.throws(()=>base.view(2,id),RangeError);
}

let pairs=0;
for (const [key,ref] of Object.entries(paired.cases)) {
 const actual = ratios.cases[key];
 for(const method of ['reference','distribution','timing','entry','timing_entry']){
   const sim=X.simulate(key,{method}),m=ref.models[method],r=actual.scores[method];
   const csv=X.seriesCsv(sim).trim().split('\n').map(r=>r.split(','));
   const names=csv.shift();
   A.equal(names.length,new Set(names).size);
   A.equal(csv.length,sim.hours.length);
   A.equal(sim.curve(0).target,null);
   A.equal(sim.curve(0).control,null);
   close(sim.view(0).interval,0);
   sim.points.forEach((o,j)=>{
     const v=sim.view(o.h),a=sim.view(o.h,'alone');
     close(o.obs,actual.observed[j],.000001);
     peak=Math.max(peak,Math.abs(o.plasma-m.plasma[j]));
     close(o.plasma,m.plasma[j],.001);
     close(o.base,ref.control.plasma[j],.0001);
     close(o.target,m.ratio[j],.00002);
     close(v.interval,sim.mass*m.parent_percent[j]/100,.00002);
     close(o.base,a.state.plasma);
     close(o.plasma,v.state.plasma);
     close(o.alt,sim.view(o.h,'compare').state.plasma);
     close(Object.values(v.state.amounts).reduce((a,b)=>a+b),sim.mass,1e-8);
     const row=csv[j];A.equal(row.length,names.length);
     close(+row[names.indexOf('control_model_ng_ml')],o.base);
     close(+row[names.indexOf('combined_read_ng_ml')],o.measured);
     close(+row[names.indexOf('error')],o.error);
     A.equal(row[names.indexOf('target_unit')],'ratio');
     pairs++;
   })
   for(const [i,w] of [[0,'middle'],[1,'tail']]){
     close(sim.scores[i].current.factor,r[w].factor);
     close(sim.scores[i].current.mae,r[w].mae);
   }
 }
}
for(const args of [['__proto__'],['triple',{fed:1}],['daily',{fed:true}],['evo',{method:'timing'}],['daily',{shift:[1,2,0,1]}],['rif',{shift:[1,0,0,0]}],['triple',{fed:true,shift:[0,0,0,1]}]]){
 A.throws(()=>X.simulate(...args),RangeError);
}
const x=X.simulate('daily');
for(const ids of [[0,0],[],[1.5],[5],[-1],Array(1)])A.throws(()=>x.fit.repeated(1,ids),RangeError);
for(const h of [NaN,-1,24.001,Infinity])A.throws(()=>x.curve(h),RangeError);
A.throws(()=>C.experiment('repeat',{partition:-1}),RangeError);
A.throws(()=>C.experiment('week'),RangeError);
A.throws(()=>C.experiment('standardMeal').repeated(1,[0]),RangeError);
console.log(JSON.stringify({draws,events,pairs,peak}));
"""
    archives = [c.d.m.OUT, c.d.OUT, c.s.a.OUT, c.s.OUT]
    r = subprocess.run(
        [node, "-e", script, *(str(f.resolve()) for f in archives)],
        cwd=c.JS.parent,
        text=True,
        capture_output=True,
        check=False,
    )
    assert r.returncode == 0, r.stderr[-1600:]
    counts = json.loads(r.stdout)
    print(counts)
    assert counts["draws"] == 6 * 41 + 4 * 14
    assert counts["pairs"] == 5 * 71
    assert counts["events"] >= 41 * 5
    assert counts["peak"] < 0.001
