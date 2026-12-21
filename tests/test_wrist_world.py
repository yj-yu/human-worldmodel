"""Wrist inputs, controls and section geometry. No participant records required."""

import shutil
import subprocess
from pathlib import Path

import pytest

ASSETS = Path(__file__).resolve().parents[1] / "src/human_worldmodel/studio3d/assets"


def node(code, *, mesh=False):
    if not shutil.which("node"):
        pytest.skip("Node is optional")
    fixture = """
    const assert=require('node:assert/strict');
    function need(group){for(const name of group.split(' '))require('./hwm_'+name+'.js')}
    need('food_data foods dynamics prompt wrist_model wrist_world');
    const S=HWMStudio,{WristWorld:W,WristModel:M,Dynamics:D,ScenarioPrompt:P}=S;
    const run=D.plan({},[D.makeEvent('meal',0,{amount:60}),D.makeEvent('walk',30,{duration:30})],360,480);
    """
    if mesh:
        fixture += """
        need('math atlas_data atlas_details skin_model world_data atlas_renderer body gait_rig reach_props wrist_mesh wrist_slice wrist_stage');
        const A=S.WristMesh,C=S.WristSlice,B=S.Body;
        const {layers,watch,back}=A.data();
        """
    subprocess.run(
        ["node", "-e", fixture + "(async()=>{" + code + "})();"],
        cwd=ASSETS,
        timeout=40,
        check=True,
    )


def test_prefix_and_history_censoring():
    node("""
    const at=45;
    const p=W.history(run,at);
    assert.equal(p.held,15);
    assert.equal(p.values.length,12);
    assert.deepEqual(p.values[0],[run.person.glucose,run.person.hr,32,.82]);
    Object.values(run.data).forEach(a=>{if(ArrayBuffer.isView(a))a.fill(NaN,at)});
    assert.deepEqual(p,W.history(run,at));
    assert.equal(W.request("손목 단면").scene,"slice");
    assert.equal(W.request("WRIST sensor").scene,"sensor");
    assert.equal(W.request("손목 실측").evidence,true);
    for(const s of ["손목 예측력","my watch forecast","손목 통증",{},'x'.repeat(500)])
      assert.equal(W.request(s),null);
    const cmd=W.request("손목 예측 혈당 107, 맥박 79 피부 온도 32.6도, 전도도 0.7 초코파이 한상자 먹고 한시간뒤에 쉬를 할때");
    const out=await W.proposal(cmd.text,run,at,P.parse);
    assert.deepEqual(out.values,[107,79,32.6,.7]);
    const log=W.diary(out.events,at);
    assert.equal(log.meals.length,2);
    assert.equal(log.outside,1);
    assert.deepEqual(log.ignored,['walk']);
    assert.deepEqual(log.limits.map(o=>[o.minute,o.key,o.max,o.amount]),[[0,'carb',150,300],[0,'fat',60,84]]);
    assert.deepEqual(log.items[12],{meal:true,carb:300,fat:84,protein:24});
    const b=await W.proposal("wrist temperature 32.6°C, EDA 0.72 µS, pulse 89 bpm",run,at,P.parse);
    assert.deepEqual(b.values,[null,89,32.6,.72]);
    assert.equal(b.events,null);
    for(const s of ["맥박 650","전도도 0.3, 전도도 1.2","피부 온도 -1","맥박 80 피부온도 30, 미확인 행동","40분 달리기"])
      await assert.rejects(()=>W.proposal(s,run,at,P.parse),RangeError);
    """)


def test_five_minute_food_bins_and_forecast_export():
    node("""
    const meal=at=>({kind:'meal',at,amount:24,fat:2,protein:6});
    const events=[-61,-60,-1,0,1,4,5,59,60].map(t=>meal(t+100));
    const d=W.diary(events,100);
    assert.deepEqual(d.meals.map(x=>[x.minute,x.carb]),[[-60,24],[-5,24],[0,72],[5,24],[55,24]]);
    const changed=W.editMeal(events,100,0,[58,8,10]);
    assert.equal(events.length,9);
    assert.equal(changed.length,7);
    const q=W.diary(changed,100);
    assert.equal(q.meals[2].carb,58);
    assert.equal(W.diary(W.editMeal(changed,100,0,null),100).meals.length,4);
    for (const v of [[],[5,-5,8],[0,7,400],[480,null,2],[150,Infinity,0]])
      assert.throws(()=>W.editMeal(events,100,5,v));
    assert.throws(()=>W.editMeal(events,100,12,null));
    const fake=(history,logs,options)=>{
      const o=M.encode(history,logs,options);
      return {...o,values:o.features.slice(12).map(x=>x.slice(0,4)),clipped:o.features.slice(12).map(()=>[false,false,false,false])};
    };
    const h=W.history(run,45).values;
    for (const k of W.modes){
       const view=W.compare(fake,h,q,{},k), {a,b}=view;
       assert.equal(Object.keys(a.chosen).filter(x=>a.chosen[x]!==b.chosen[x]).length,1);
       const csv=W.csv(view).trim().split('\\r\\n');
       assert.equal(csv.length,25);
       assert(csv.every(s=>s.split(',').length===15));
       assert(csv[1].startsWith('5,'+k+',A,')&&csv.at(-1).startsWith('60,'+k+',B,'));
    }
    assert.throws(()=>W.compare(fake,h.map(r=>[r[0],null,r[2],r[3]]),q,{}));
    """)


def test_csv_file_is_only_12_history_bins():
    node(r"""
    const text=W.template().replaceAll(',,,,',',115,78,32,0.21');
    const rows=W.parse(text);assert.equal(rows.length,12);
    assert.deepEqual(rows[11],[115,78,32,.21]);
    assert.equal(W.parse(text.replace('115',''))[0][0],null);
    for(const bad of [text.replace("end_min","subject"),text.replace("-55","-60"),text.replace("0.21","-1"),
      text.replace("32","Infinity"),text+"5,1,2,3,4",text.replace("0.21","=SUM(1)"),W.template()])
       assert.throws(()=>W.parse(bad));
    """)


def test_watch_fits_the_reference_mesh_and_does_not_deform_the_arm():
    node(
        """
    const arm=layers[0],orig=arm.vertices.slice();
    assert.equal(layers.reduce((n,v)=>n+v.triangles,0),36486);
    for (const geo of [watch,back,...layers]){
       assert.equal(geo.vertices.length,12*geo.count);
       assert(geo.vertices.every(Number.isFinite));
       assert(geo.indices.every(n=>n<geo.count));
    }
    for(let mm=-48;mm<=-24;mm+=2){
      const ring=A.sectionRadius(arm,mm/1000);
      assert.equal(ring.length,128);assert(ring.every(r=>r>.02&&r<.045));
    }
    const pose=A.pose(20,"watch");
    assert.equal(pose.props,watch);
    assert.equal(A.pose(10,"sensor").props,back);
    assert.equal(A.pose(30,"bare").props,null);
    const rotated=A.rig.deform(arm,pose);
    assert.equal(A.rig.deform(watch,pose),watch);
    for(let i=0;i<arm.vertices.length;i+=12){
      const a=orig[i],b=orig[i+2],c=rotated.vertices[i],d=rotated.vertices[i+2];
      assert(Math.abs(Math.hypot(a,b)-Math.hypot(c,d))<1e-6);
      if(a<-.012){assert.equal(a,c);assert.equal(b,d)}
    }
    assert.deepEqual(arm.vertices,orig);
    const ids=B.anatomy().byId;
    for(const t of [C.fixed,-150,-90,-54,-36,-20,0,22,51,76,94]){
      const {parts,depth}=C.section(layers,t);
      assert(Math.abs(depth-t*.001)<1e-12);
      assert(parts.some(p=>p.k===0));
      assert(parts.some(p=>p.k===7));
      assert(parts.some(p=>p.k===2));
      assert(parts.every(p=>p.area>0 && p.name===ids[p.id].name && p.ko && p.edge && p.path));
      if(t===-36)for(const bone of ['Right radius','Right ulna'])assert(parts.some(p=>p.name===bone));
    }
    for(const n of [-172,-151,NaN,95,2.5])assert.throws(()=>C.section(layers,n));
    """,
        mesh=True,
    )
