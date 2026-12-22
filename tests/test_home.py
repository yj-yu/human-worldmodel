"""Walkable apartment and home actions share one public whole-body clock."""

import shutil
import subprocess
from pathlib import Path

import pytest

ASSETS = Path(__file__).resolve().parents[1] / "src/human_worldmodel/studio3d/assets"


def run(script):
    if not shutil.which("node"):
        pytest.skip("Node checks the browser solver")
    subprocess.run(
        [
            "node",
            "-e",
            """
    const assert=require("node:assert/strict");
    for(const module of ["food_data","foods","dynamics","session","home_map","home_day"])
      require("./hwm_"+module+".js");
    const {HomeMap:M,HomeDay:H,Foods:F,Dynamics:D}=HWMStudio;
    const at=id=>M.stations[id][0];
    const place=(d,id,action)=>H.use(d,at(id),id,action);
    const person={renal:D.kidney(),glucose:97,hr:71};
    """
            + script,
        ],
        cwd=ASSETS,
        check=True,
        timeout=25,
    )


def test_all_destinations_are_connected_with_no_teleports():
    run("""
    const start=M.spawn.slice();
    const points=[start,...Object.values(M.stations).map(s=>s[0])];
    for(const [id,[pos]] of Object.entries(M.stations)){
      assert.equal(M.nearest(pos),id);
      assert(M.free(pos));
      for(const from of points){
        let here=from;
        const path=M.route(from,pos);
        assert(path);
        for(const p of path){
          let delta=M.dist(here,p);
          while(delta>1e-7){
            const t=Math.min(.023/delta,1);
            const next=M.move(here,t*(p[0]-here[0]),t*(p[1]-here[1]));
            assert(M.free(next)&&M.dist(next,p)<delta);
            delta=M.dist(next,p);here=next;
          }
        }
        assert(M.dist(here,pos)<1e-6);
      }
    }
    assert.equal(M.route(start,[3.14,3.4]),null);
    assert.equal(M.route(start,[3,4]),null);
    assert(M.move(start,20,0)[0]<1.84);
    assert(M.move([2.8,.2],0,8)[1]<.71);
    assert(M.move([-.1,1.5],0,-9)[1]>-1.2);
    assert.deepEqual(M.spawn,start);
    """)


def test_unscripted_meals_excretion_and_current_conditions():
    run("""
    const a=H.initial({person,start:1230});
    assert.deepEqual(a.events,[]);
    assert.throws(()=>H.use(a,M.spawn,"sink",{kind:"water"}),/distance/);
    assert.throws(()=>place(a,"bed",{kind:"water"}),/location/);
    assert.throws(()=>place(a,"desk",{kind:"rest",duration:.2}),/time/);
    assert.throws(()=>H.climate(a,NaN),/heat/);
    for(const [id,count,dt] of [["pie",12,60],["banana",1,21],["apple",2,172]]){
      const meal=F.meal([F.entry(id,count)]);
      const b=place(a,"fridge",{kind:"meal",...meal});
      const c=place(b,"sofa",{kind:"rest",duration:dt});
      const d=place(c,"toilet",{kind:"void",amount:85});
      assert.equal(c.at,meal.duration+dt);
      const sample=d.run.samples[0];
      assert.equal(sample.at,c.at);
      assert(Math.abs(sample.ml+sample.remaining-H.value(c,"bladder"))<1e-8);
      assert(Math.abs(100*sample.mg/sample.ml-sample.mgDl)<1e-7);
      const replay=D.plan(person,[D.makeEvent("meal",0,meal),D.makeEvent("void",c.at,{amount:85})],d.run.n,1230);
      for (const k of Object.keys(D.metrics))assert.deepEqual(replay.data[k],d.run.data[k]);
      assert.equal(a.events.length,0);
      assert.equal(b.log.length,1);
      assert.equal(c.run.samples.length,0);
    }
    const drink=place(a,"sink",{kind:"water",amount:351,duration:3});
    const warm=place(H.climate(drink,32),"bike",{kind:"ergometer",rpm:70,amount:82,duration:17});
    const after=H.wait(warm,10);
    assert.equal(after.at,30);
    assert.equal(after.events.filter(e=>e.kind==="heat").length,1);
    assert.equal(after.events.find(e=>e.kind==="heat").duration,27);
    assert(H.value(warm,"hr")>H.value(a,"hr")+10);
    assert(H.value(after,"hr")<H.value(warm,"hr"));
    for(const k of ["sweat","water","glucose","hr"]){
       assert.deepEqual(after.run.data[k].slice(0,3),drink.run.data[k].slice(0,3));
    }
    assert.throws(()=>H.initial({person,at:1441}),/time/);
    const late=H.initial({person,at:1420});
    assert.throws(()=>H.wait(late,21),/time/);
    let full=a;
    for(let i=0;i<D.maxEvents;i++)full=place(full,"sink",{kind:"water",amount:10});
    assert.throws(()=>place(full,"sink",{kind:"water"}),/count/);
    assert.equal(full.log.length,D.maxEvents);
    """)


def test_distance_and_branch_only_charge_real_movement_and_past_inputs():
    run("""
    const events=[D.makeEvent('meal',0,{duration:40}), D.makeEvent("walk",2,{duration:30}),
       D.makeEvent("coffee",25)];
    const a=H.initial({person,events,at:10});
    assert.equal(a.events.length,2);
    assert.equal(a.events[0].duration,40);
    assert.equal(a.events[1].duration,8);
    assert.equal(events[1].duration,30);
    let b=a;
    for(let i=0;i<299;i++)b=H.walk(b,.25);
    assert.equal(b.at,10);
    assert.equal(b.events.length,2);
    const c=H.walk(H.walk(b,.25),75);
    assert.equal(c.at,12);
    assert.equal(c.events.at(-1).duration,2);
    assert.equal(c.metres,150);
    assert.equal(c.pending,0);
    assert.throws(()=>H.walk(c,-1),/distance/);
    assert.throws(()=>place(c,"table",{kind:"meal",duration:10}),/overlap/);
    assert.equal(c.events.length,3);
    assert.equal(H.wait(c,20).at,32);
    """)
