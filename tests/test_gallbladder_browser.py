"""The deployed gallbladder solver, blinded correction and actual atlas geometry."""

from __future__ import annotations

import json
import shutil
import subprocess

import numpy as np
import pytest

from tools.evidence import gallbladder as g
from tools.evidence import gallbladder_bank as bank
from tools.evidence import gallbladder_browser as browser


def node(script, *, atlas=False):
    if not (executable := shutil.which("node")):
        pytest.skip("Requires Node for the browser solver")
    preload = """
    const assert = require('node:assert/strict');
    const need = s => s.split(' ').forEach(k => require('./hwm_'+k+'.js'));
    need('dynamics bile_data bile bile_update');
    const S=globalThis.HWMStudio, B=S.Bile, U=S.BileUpdate, D=S.Dynamics;
    const close=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol, a+' vs '+b);
    const print=x=>console.log(JSON.stringify(x));
    """
    if atlas:
        preload += """
        need('math atlas_data atlas_details skin_model world_data atlas_renderer body');
        need('digestive_data bile_mesh bile_raster bile_material');
        const M=S.BileMesh, Z=S.BileRaster, X=M.create();
        """
    return subprocess.run(
        [executable, "--unhandled-rejections=strict", "-e", preload + script],
        cwd=browser.TARGET.parent,
        text=True,
        capture_output=False,
        stdout=subprocess.PIPE,
        check=True,
        timeout=60,
    ).stdout


def test_coefficients_match_frozen_research_files():
    assert browser.TARGET.read_text() == browser.render()
    assert browser.portable()["scope"]["fatGrams"] == g.DOSES.tolist()


def test_trajectory_parity_and_45_minute_adjustment():
    js = json.loads(
        node("""
    print([0.1,1.5,3.5,6.5,10,10.48,90].map(fat=>{
      const fast=21,last=13;
      const ref=B.challenge(fat,fast).rows.map(x=>x.pct);
      const a=U.forecast({mode:'one',fat,fast,last});
      assert.equal(a.cut,45);
      for(const r of a.rows){
        assert.equal(r.both,null);
        assert.equal(r.scale==null,r.minute<45);
      }
      return [fat,ref,a.scale,a.residual,a.rows[120].scale];
    }));
    """)
    )
    model = g.load()
    for fat, line, scale, resid, final in js:
        np.testing.assert_allclose(line, model.drop(fat, np.arange(181))[0], atol=1e-9)
        a, r = model.calibrate(fat, 21, 13)
        assert scale == pytest.approx(a.item())
        assert resid == pytest.approx(-0.21 * r.item(), abs=1e-10)
        assert final == pytest.approx(21 - 0.21 * model.drop(fat, 120, a).item())


@pytest.mark.parametrize(
    "fat,fast,early,last", [(10.48, 24, 15, 10), (23.7, 34, 24, 9), (1.5, 15, 17, 18)]
)
def test_conditional_predictions_match_python_at_each_future_minute(
    fat, fast, early, last
):
    trial = bank.Trial(g.load(), fat, np.arange(121), 60)
    given = 100 * (1 - np.array([early, last]) / fast)
    ref = trial.forecast(given)
    data = json.dumps(
        {"mode": "pair", "fat": fat, "fast": fast, "early": early, "last": last}
    )
    fit = json.loads(node(f"print(U.forecast({data}))"))
    assert fit["effective"] == pytest.approx(ref.effective)
    for name in ("frozen", "scale", "reset", "carry", "both"):
        pred = [r[name] for r in fit["rows"][61:]]
        np.testing.assert_allclose(
            pred, fast * (1 - ref.estimates[name] / 100), atol=1e-9
        )


def test_score_kept_out_of_forecast_and_invalid_inputs_rejected():
    node("""
    const spec={mode:'pair',fat:10.48,fast:24,early:15,last:10};
    const fit=U.forecast({...spec,measured:14});
    const saved=structuredClone(fit);
    for(const r of fit.rows){
      assert.equal(r.given,({0:24,30:15,60:10})[r.minute]??null);
      if(r.minute<60) for(const k of ['both','scale','carry','reset'])assert.equal(r[k],null);
    }
    assert.deepEqual(fit,U.forecast({...spec,measured:8}));
    close(fit.rows[60].both,10);
    close(U.score(fit,14).both,Math.abs(14-fit.rows.at(-1).both));
    assert.equal(U.score(fit,8).carry,2);
    const csv=U.csv(fit,14).trim().split('\\n');
    assert.equal(csv.length,122);
    for(const s of csv.slice(1,-1))assert.equal(s.split(',')[3],'');
    assert.equal(+csv.at(-1).split(',')[3],14);
    assert.deepEqual(fit,saved);
    for(const x of [NaN,Infinity,null,'',-1,0,0.8,1,37,77]){
      assert.throws(()=>U.score(fit,x),RangeError);
      assert.throws(()=>U.forecast({...spec,early:x}),RangeError);
      assert.throws(()=>U.forecast({...spec,last:x}),RangeError);
    }
    for(const x of [NaN,Infinity,null,'',-1,4,60.1])
      assert.throws(()=>U.forecast({...spec,fast:x}),RangeError);
    for(const x of ['pairwise','double',null])
      assert.throws(()=>U.forecast({...spec,mode:x}),RangeError);
    for(const fat of [.1,90])for(const fast of [5,60])
     for(const last of [Math.max(1,.06*fast),Math.min(75,1.5*fast)]){
       const fit=U.forecast({...spec,fat,fast,last,early:last});
       assert.ok(fit.effective>=1&&fit.effective<=495);
       for(const r of fit.rows)for(const k of ['frozen','scale','reset','both','carry'])
         if(r[k]!==null)assert.ok(r[k]>=.25&&r[k]<=95);
     }
    """)


def test_interruption_overlap_storage_accounting_and_day_clock():
    node("""
    const meal=(at,fat,duration)=>D.makeEvent('meal',at,{fat,duration});
    const box=meal(0,84,20), partial=D.serve(box,8);
    const extra=meal(4,20,8),late=meal(1410,7,0);
    const trace=B.simulate([extra,late,partial,D.makeEvent('walk',30)],24,1440);
    const data={glucose:new Float64Array(1441).fill(125),bladder:new Float64Array(1441).fill(48)};
    const day=B.day({events:[partial,extra,late],data},24);
    assert.deepEqual(trace,day);
    assert.equal(trace.meals.length,3);
    close(trace.rows[4].grams,16.8);
    close(trace.rows[8].grams,43.6);
    close(trace.rows[12].grams,53.6);
    close(trace.rows[1409].grams,53.6);
    close(trace.rows[1410].grams,60.6);
    const m=S.BileData.model;
    for(const r of trace.rows){
      close(24+r.recovery-r.contraction,r.volume,1e-10);
      assert.ok(r.drive>=0&&r.drive<=1&&r.volume<=24&&r.volume>0);
      let z=0;
      for(const e of trace.meals){
        const age=r.minute-e.at-m.delay;
        if(age<=0)continue;
        if(!e.duration)z+=e.fat*Math.exp(-age/m.tau);
        else z+=e.fat*m.tau/e.duration*(1-Math.exp(-Math.min(age,e.duration)/m.tau))*Math.exp(-Math.max(0,age-e.duration)/m.tau);
      }
      close(r.z,z,1e-10);
    }
    const csv=B.csv(day,{data}).trim().split('\\n');
    assert.equal(csv.length,1442);
    assert.deepEqual(csv.at(-1).split(',').slice(-2).map(Number),[125,48]);
    close(B.challenge(84,24,20).rows[80].pct,46.275,.001);
    const same=B.simulate([meal(0,42,10),meal(10,42,10)]);
    B.simulate([box]).rows.forEach((r,j)=>close(r.volume,same.rows[j].volume));
    const zero=B.challenge(0,24,0,1440);
    assert.ok(zero.rows.every(r=>r.volume===24&&r.speed===0&&r.contraction===0));
    for(const p of [{at:-1},{fat:91},{fat:NaN},{duration:121},{duration:1.2}])
      assert.throws(()=>B.simulate([{...box,...p}]),RangeError);
    for(const end of [1441,-1,2.5,Infinity])assert.throws(()=>B.simulate([],24,end),RangeError);
    """)


def test_deformed_volume_equals_integrated_cross_sections_and_raster_footprint():
    node(
        """
    assert.deepEqual(X.parts.map(v=>v.key),M.keys);
    close(X.native,16.7734,1e-5);
    assert.equal(X.parts[0].faces.length,2396*3);
    const saved=X.parts[0].rest.slice(),fast=24;
    for(const ml of [0.25,0.92,1,3.6,5,10,22,24,36,60,75,95]){
      const sac=X.at(ml);
      close(M.volume(sac.p,sac.faces),ml);
      const base=X.baseline(fast);
      close(M.volume(base.p,base.faces),fast);
      for(let i=0;i<sac.p.length;i+=3)
        if(M.dot(M.point(saved,i/3),X.axis)<=4)
          for(let j=0;j<3;j++)close(sac.p[i+j],saved[i+j]);
    }
    assert.throws(()=>X.at(.1),RangeError);
    assert.throws(()=>X.at(96),RangeError);
    assert.deepEqual(saved,X.parts[0].rest);
    // Each projected vertex is a breakpoint. Between them area is
    // quadratic. The two-point Gauss integral is exact in each interval.
    const n=M.unit([0.56,-.27,.82]);
    for(const ml of [9.3,37.8]){
      const sac=X.at(ml), knots=[];
      for(let j=0;j<sac.p.length;j+=3)knots.push(M.dot(M.point(sac.p,j/3),n));
      knots.sort((a,b)=>a-b);
      let volume=0;
      for(let j=1;j<knots.length;j++){
        const half=(knots[j]-knots[j-1])/2, mid=knots[j]-half;
        if(half>0)for(const dir of [-1,1])volume+=half*M.section(sac,n,mid+dir*half/Math.sqrt(3)).area;
      }
      close(volume/1000,ml,1e-7);
    }
    const w=628,h=547,q=Z.buffer(w,h);
    const view={mode:'cut',zoom:1,ghost:true,duct:false,panX:0,panY:0};
    for(const [yaw,pitch] of [[.55,.24],[.02,-.7],[.87,.47],[1.08,.02]]){
      for(const slice of [.2,.46,.7]){
        const v={...view,yaw,pitch,slice};
        const c=Z.camera(X,X.baseline(fast),v,w,h);
        const fit=q.paint(X,c,v,13.7,fast);
        const visible=q.ids.reduce((s,id)=>s+(id===10),0);
        close(visible/c.scale**2,fit.section.area,1.75);
      }
    }
    // Crop through a filled section. It should continue offscreen.
    const v={...view,yaw:.72,pitch:.18,slice:.45,zoom:2.5,panX:-.12};
    const c=Z.camera(X,X.baseline(fast),v,w,h);
    const fit=q.paint(X,c,v,14,fast), data=new Uint8ClampedArray(w*h*4);
    assert.ok(q.ids.some((id,i)=>i%w===0&&id===10&&q.mask[i]>20));
    S.BileMaterial.paint(q,c,fit,v,data);
    assert.ok(data.every((a,i)=>i%4!==3||a===255));
    const repeat=data.slice();
    S.BileMaterial.paint(q,c,fit,v,repeat);
    assert.deepEqual(data,repeat);
    const tissues=X.tissue();
    assert.deepEqual([...new Set(tissues.map(p=>p.id))].sort(),[7,8,9]);
    assert.ok(X.route.length>87&&X.route.length<100);
    close(M.norm(X.route.at(0)),0);
    """,
        atlas=True,
    )
