"""Browser network, fresh SBML-derived constants and clinical clocks."""

import json
import shutil
import subprocess

import numpy as np
import pytest

from tools.evidence import exposure_circulation as c


def test_fixed_conditions_reproduce_reference_with_other_solver():
    a = c.load()
    assert c.JS.read_text() == c.render(a)
    r = c.verify(a)
    assert r["count"] == 236 and r["plasma"] < 1e-5 and r["parent"] < 1e-8
    for key in c.CASES:
        m = c.matrix(a, key)
        assert np.max(abs(m.sum(axis=1))) < 1e-10
        p = c.transition(m, 1)
        assert np.min(p) >= 0
        np.testing.assert_allclose(p @ p, c.transition(m, 2), rtol=1e-10, atol=1e-13)
    np.testing.assert_allclose(c.matrix(a, "rif", 1), c.matrix(a, "rif0"))
    assert np.max(abs(c.matrix(a, "vera") - c.matrix(a, "vera0"))) < 1e-12
    with pytest.raises(ValueError):
        c.matrix(a, "rif", -0.2)
    a["systems"]["rif0"]["rates"][0][2] = -1
    with pytest.raises(ValueError):
        c.verify(a)


def test_three_clocks_separate_measurements_and_predictions():
    d = c.public_data(c.load())
    assert len(d["states"]) == 31 and len(d["edges"]) == len(
        {tuple(v) for v in d["edges"]}
    )
    for v in d["cases"].values():
        assert len(v["hours"]) == len(v["observed"])
        assert sorted(set(v["hours"])) == v["hours"]
        assert all(t in v["hours"] and t > v["cutoff"] for t in v.get("hoursLate", []))
    assert d["cases"]["jp_mild"]["hours"][-1] == 72
    assert d["cases"]["gem"]["hoursLate"] == [36, 47]
    assert d["cases"]["rif"]["hours"] == d["cases"]["prob0"]["hours"]
    assert d["cases"]["rif"]["mg"] == 10
    assert d["cases"]["rif0"]["observed"] != d["cases"]["prob0"]["observed"]


def test_browser_integrates_the_same_transfers_and_scores():
    if not (node := shutil.which("node")):
        pytest.skip("Requires Node")
    body = r"""
const A=require('node:assert/strict');
for(const n of ['data','flow','circulation_data','circulation'])require('./hwm_exposure_'+n+'.js');
const S=globalThis.HWMStudio, C=S.ExposureCirculation,D=S.ExposureCirculationData;
const [ext,tr,summary,r]=process.argv.slice(1).map(file=>require(file));
const close=(a,b,e=1e-7)=>A.ok(Math.abs(a-b)<=e,[a,b,e].join(' / '));
function checkRates(op,h) {
  const v=op.at(h), raw=op.vector(h), routes=op.transfers(h);
  A.equal(routes.length,42);
  A.equal(new Set(routes.map(o=>o.from_state+'-'+o.to_state)).size,42);
  A.equal(C.fluxCsv(op,h).trim().split('\n').length,43);
  const balance=Object.fromEntries(D.states.map(s=>[s,0]));
  for(const {from_state:a,to_state:b,transfer_mg_equiv_h:f,from_amount_mg_equiv:x,to_amount_mg_equiv:y} of routes){
    A.ok(f>=0 && Number.isFinite(f));
    close(x,raw[C.idx[a]]);
    close(y,raw[C.idx[b]]);
    balance[a]-=f;
    balance[b]+=f;
  }
  close(Object.values(balance).reduce((a,b)=>a+b,0),0);
  let net=0, systemic=0;
  for(const s of Object.keys(op.arm.volumes)){
    for(const eg of [true,false]){
      const w = op.exchange(h,s,eg), tag=s+(eg?'EG':'');
      close(w.mg,raw[C.idx[tag]]);
      close(w.net,balance[tag]);
      if(!eg)close(w.concentration,v.sites[s]);
      for(const leg of w.outgoing){
        A.ok(leg.rate>=0 && Number.isFinite(leg.rate));
        const target=leg.space.replace(/EG$/,'');
        if(!Object.hasOwn(op.arm.volumes,target))continue;
        const reverse=op.exchange(h,target,leg.space.endsWith('EG')).incoming;
        close(leg.rate,reverse.find(x=>x.space===tag).rate);
      }
      const rate=q=>q.reduce((sum,x)=>sum+x.rate,0);
      close(w.net,rate(w.incoming)-rate(w.outgoing));
      net+=w.net;
      if(!eg)systemic+=w.net;
    }
  }
  const f=op.exchange(h,'liver'),r=op.exchange(h,'kidney');
  close(f.outgoing.find(k=>k.space==='liverEG').rate,v.rate.liver);
  close(r.outgoing.find(k=>k.space==='urine').rate,v.rate.urine);
  const renalEG=op.exchange(h,'kidney',true).outgoing.find(k=>k.space==='urineEG').rate;
  close(net-systemic,v.rate.liver+v.rate.kidney-renalEG);
}
let cases=0,draws=0,exported=0;
for(let [k,arm] of Object.entries(D.cases)){
  const op=C.run(k), ref=ext.groups[k];
  A.ok(op.defect<1e-8);
  ref.times.forEach((h,i)=>{
    if(h>op.horizon)return;
    draws++;
    checkRates(op,h);
    let v=op.at(h);
    close(v.percent,ref.released.parent[i],.00001);
    close(v.plasma,ref.released.plasma[i],.00001);
    const a=Object.values(v.amounts);
    close(a.reduce((a,b)=>a+b,0),arm.mg);
    A.ok(a.every(n=>n>=0));
  });
  if(!arm.hoursLate)continue;
  cases++;
  let a=C.study(k),z=a.compare();
  let rows=C.csv(a,z).trim().split('\n').map(v=>v.split(','));
  const head=rows.shift();
  A.equal(head.length,new Set(head).size);
  A.equal(rows.length,a.times.length);
  rows.forEach((v,j)=>{
    exported++;A.equal(v.length,head.length);A.ok(!v.includes("undefined")&&!v.includes("NaN"));
    close(+v[head.indexOf('residual')],z.points[j].delta);
    close(+v[head.indexOf('hour')],a.times[j]);
    close(head.reduce((n,k,i)=>n+(k.endsWith('_mg_equiv')?+v[i]:0),0),arm.mg);
  });
  if(a.paired){
    const ref=summary.pairs.pairs[k];
    close(z.stats.current.later.factor,ref.metrics.released.factor,1e-5);
    close(z.stats.anchor.later.factor,ref.metrics.anchored.factor,1e-5);
    close(z.stats.joint.later.factor,ref.metrics.wide_both.factor);
  }else{
    const ref=summary.primary;
    close(z.stats.current.later.mae,ref.blood[k].metrics.released.mae,1e-5);
    close(z.stats.regional.later.mae,ref.blood[k].metrics.regional.mae);
    close(z.stats.joint.later.mae,ref.blood[k].metrics.linear_wide_both.mae);
    close(z.recovery.current,ref.recovery[k].prediction.released,1e-5);
  }
}
const a=C.study('rif');
let maxima=[0,0,0,0];
for(const [name,input] of [['released',{}],['transient',{mode:'transient'}],['zero',{mode:'zero'}],['control',{mode:'control'}],['cpi',{mode:'transient',k:.17/.11}]]){
   const o=a.compare(input), u=o.fit, ref=tr.profiles[name];
   const diff=(i,x,y,e)=>{maxima[i]=Math.max(maxima[i],Math.abs(x-y));close(x,y,e);};
   tr.hours.forEach((h,j)=>{
     if(h>48)return;
     const v=u.at(h);
     diff(0,v.plasma,ref.plasma[j],.001);
     if(ref.active){
        close(v.activity,ref.active[j],1e-10);
        for(const [label,key] of [['arterial','artery'],['kidney','kidney'],['liver','liver'],['portal','portal']]){
           diff(0,v.sites[key],ref.sites[label][j],.001);
        }
        for(const [label,key] of [['KI__EMPEX','urine'],['KI__EMP2EG','kidney'],['LI__EMP2EG','liver'],['GU__EMPABS','entry']]){
           diff(1,v.rate[key],ref.rate[label][j],.0001);
        }
        for(const [k,ys] of Object.entries(ref.mg_equivalent))diff(2,v.amounts[k==='urine_conjugate'?'urineEG':k],ys[j],.0001);
     }
   });
   diff(3,u.auc,ref.auc,.01);
   close(o.registry.peak,r.registry[name].ratios.peak,.0001);
   close(o.stats.current.later.factor,r.paired.scores[name].later.factor,.0001);
   close(o.stats.current.day.factor,r.paired.scores[name].day.factor,.0001);
}
for(const [label,suffix] of [['mean','mean'],['other','prob0']]){
    const z=a.compare({mode:'transient'},label);
    close(z.stats.current.later.factor,r.sensitivity['original_'+suffix].factors.transient[1],.0001);
    close(z.stats.carry.later.factor,r.sensitivity['original_'+suffix].carry,1e-7);
}
let opts={mode:'transient',speed:2.5,entry:.78,storage:.45,k:1.4,renal:2.2};
const one=a.compare(opts),v=a.arm.observed;
for(const h of [0,.2,1,2,6,21.5,48])checkRates(one.fit,h);
A.throws(()=>one.fit.exchange(1,'gut0'),RangeError);
A.ok(one.fit.defect<1e-8 && one.registry.peak>1.4);
v[v.length-1]*=2;
let two=a.compare(opts);
A.notEqual(one.stats.current.later.factor,two.stats.current.later.factor);
A.deepEqual(one.fit.at(48),two.fit.at(48));
A.equal(one.stats.current.day.factor,two.stats.current.day.factor);
A.equal(one.registry.peak,two.registry.peak);
for(const o of [{entry:1.8},{mode:"other"},{k:0},{speed:Infinity},{storage:NaN},{renal:-1},{mg:45}]){
  A.throws(()=>C.setup('rif',o),RangeError);
}
A.throws(()=>C.study('rif0'),RangeError);
A.throws(()=>C.setup('prob',{mode:'transient'}),RangeError);
A.throws(()=>C.setup('__proto__'),RangeError);
A.throws(()=>one.fit.at(48.01),RangeError);
A.throws(()=>one.fit.at(-1),RangeError);
A.throws(()=>a.compare({},'invalid'),RangeError);
console.log(JSON.stringify({draws,cases,exported,maxima}));
"""
    files = [c.x.INPUTS, c.t.INPUTS, c.x.OUT, c.t.OUT]
    result = subprocess.run(
        [node, "-e", body, *map(str, files)],
        cwd=c.JS.parent,
        capture_output=True,
        check=False,
        text=True,
    )
    assert result.returncode == 0, result.stderr[-1600:]
    s = json.loads(result.stdout)
    print(s)
    # 14 + 14 + 14 + 15 paired draws, then six renal curves.
    assert (
        s["exported"]
        == 57
        + sum(
            len(c.x.groups()[k]["early"]) + len(c.x.groups()[k]["later"])
            for k in c.CASES
            if k.startswith(("ckd_", "jp_"))
        )
        == 162
    )
    assert (s["draws"], s["cases"]) == (234, 10)
