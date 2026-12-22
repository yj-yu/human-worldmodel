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


def test_routes_are_built_from_actions_across_languages_and_clocks():
    run("""
    for(const name of ['prompt','home_intent'])require('./hwm_'+name);
    const {HomeIntent:I,ScenarioPrompt:Q}=HWMStudio;
    const a=H.wait(H.initial({person,start:1350}),71);
    (async()=>{
      assert.equal(I.link("집에서 물 400mL").request,"물 400mL");
      assert.equal(I.link("집중해서 달리기"),null);
      assert.equal(I.destination("go to the fridge"),'fridge');
      assert.equal((await I.read("화장실로 가자",a,Q.parse)).id,'toilet');
      const {jobs}=await I.read("초코파이 한 상자 먹고 한 시간 뒤 소변",a,Q.parse);
      assert.deepEqual(jobs.map(x=>x.id),['table','sofa','toilet']);
      assert.deepEqual(jobs.map(x=>x.input.duration),[20,60,undefined]);
      assert.equal(jobs[0].input.sugars,168);
      assert.deepEqual((await I.read("한 시간 쉬고 소변",a,Q.parse)).jobs,jobs.slice(1));
      assert.equal((await I.read("화장실",a,Q.parse)).id,"toilet");
      await assert.rejects(()=>I.read("소변량",a,Q.parse));
      const casual=await I.read("얘가 초코파이 한상자 먹고 한시간뒤에 쉬를 할때",a,Q.parse);
      assert.deepEqual(casual.jobs,jobs);
      const stop=await I.read("초코파이 한상자 먹고 한시간 뒤 화장실로 가기",a,Q.parse);
      assert.deepEqual(stop.jobs.slice(0,2),jobs.slice(0,2));
      assert.deepEqual(stop.jobs.at(-1),{id:'toilet',visit:true});
      const fruit=await I.read("냉장고에서 사과 하나 먹고 소파로 가기",a,Q.parse);
      assert.equal(fruit.jobs[0].id,'fridge');
      assert.equal(fruit.jobs[0].input.items[0].id,'apple');
      assert.equal(fruit.jobs[1].visit,true);
      assert.deepEqual((await I.read("물 한잔 마시고 침대에서 한시간 쉬고 배뇨",a,Q.parse))
        .jobs.map(x=>[x.id,x.input.duration]),[['sink',undefined],['bed',60],['toilet',undefined]]);
      const tie=await I.read("커피 마시고 실내자전거 100W 30분",a,Q.parse);
      assert.deepEqual(tie.jobs.map(j=>j.id),['coffee','bike']);
      const visits=await I.read("drink 360 ml of water from the fridge and rest for 10 minutes on the sofa then go to the desk",a,Q.parse);
      assert.deepEqual(visits.jobs.map(j=>j.id),['fridge','sofa','desk']);
      await assert.rejects(()=>I.read("싱크대에서 초코파이 한 상자",a,Q.parse),/location/);
      const drink=await I.read('drink 315ml of water and pee after 30 minutes',a,Q.parse);
      assert.equal(drink.jobs[0].input.amount,315);
      assert.equal(drink.jobs[1].input.duration,29);
      const bike=await I.read('실내자전거 135 W 80rpm 30분',a,Q.parse);
      assert.equal(bike.jobs[0].input.rpm,80);
      assert.equal((await I.read('침대에서 23분 쉬기',a,Q.parse)).jobs[0].input.duration,23);
      await assert.rejects(()=>I.read('rest for 9 hours',a,Q.parse),/duration/);
      await assert.rejects(()=>I.read('run for 30 minutes',a,Q.parse),/homeEvent/);
      await assert.rejects(()=>I.read('insulin injection',a,Q.parse));
      assert.throws(()=>I.compile(a,{ok:true,start:1421,events:[D.makeEvent('water',0,{duration:13}),D.makeEvent('meal',5)]}),/homeTime/);
      assert.deepEqual(a.events,[]);
      assert.equal(a.at,71);
    })().catch(e=>{console.error(e);process.exitCode=1});
    """)


def test_camera_motion_and_picking_obey_walls_at_low_and_high_framerates():
    run("""
    for(const key of ['math','home_mesh','home_player','home_render','home_kitchen','home_actor'])require('./hwm_'+key);
    const {HomePlayer:P,HomeRender:R,HomeActor:A}=HWMStudio;
    const player=P.initial();
    assert.equal(M.nearest(player.p,player.yaw),null);
    for(const from of Object.keys(M.stations))for(const to of Object.keys(M.stations)){
      for(const dt of [.033,.215]){
        const s=P.initial();
        s.p=at(from);
        assert(P.go(s,to));
        let arrived;
        for(let i=0;i<550&&!arrived;i++){
          const a=P.step(s,dt);arrived=a.arrived;
          assert(a.m<=dt*H.speed+1e-6);
          assert(M.free(s.p));
        }
        assert.equal(arrived,to);
        assert.deepEqual(M.nearest(s.p,s.yaw),to);
        const view=R.camera(1024,768,s),q=view.project(M.stations[to][1]);
        assert(q[0]>0&&q[0]<1024&&q[1]>0&&q[1]<768);
        const hit=P.pick(view,q[0],q[1],false);
        assert.equal(hit?.id,to);
      }
    }
    assert(P.go(player,'desk'));
    const dx=P.step(player,1/30,{right:1});
    assert.equal(player.target,null);
    assert(dx.m>0);
    const s={...P.initial(),plan:true};
    const c=R.camera(1100,780,s);
    for(const [name,[p]] of Object.entries(M.stations)){
      const [x,y]=c.project([p[0],0,p[1]]);
      assert(M.dist(c.ground(x,y),p)<.002);
      const patches=A.build({...s,p,action:{id:name,phase:.3,kind:M.stations[name][3][0]}});
      assert(patches.every(g=>g.points.every(Number.isFinite)));
    }
    """)


def test_baked_irradiance_layout_and_geometry_are_reproducible():
    run("""
    for(const k of ['home_mesh','home_room','home_light'])require('./hwm_'+k);
    const {HomeMesh:Mesh,HomeRoom:Room,HomeLight:L}=HWMStudio;
    const bytes=Buffer.from(L.webp,'base64');
    assert.equal(bytes.toString('ascii',8,12),'WEBP');
    assert(bytes.length<400000);
    const room=Room.build(),layout=Mesh.layout(room,L.size,L.rate);
    assert.equal(layout.code,L.code);
    assert.equal(layout.used,L.used);
    assert(layout.used<=layout.size);
    const used=new Uint8Array(layout.size**2);
    for (const p of room){
      if(p.layer===3)continue;
      const [x,y,w,h]=p.uv;
      assert(x>=1&&y>=1&&x+w<L.size&&y+h<L.size);
      for(let j=y-1;j<y+h+1;j++)for(let i=x-1;i<x+w+1;i++)assert(!used[j*L.size+i]++);
    }
    const {vertices,indices}=Mesh.arrays(room,L.size);
    assert(vertices.every(Number.isFinite));
    assert(indices.length>300000&&indices.every(i=>i<vertices.length/13));
    """)


def test_plane_reflection_foot_contact_and_only_elapsed_readings_on_screens():
    run("""
    for(const k of ['math','home_mesh','home_player','home_render','home_kitchen','home_actor','home_screen'])require('./hwm_'+k);
    const {HomeRender:R,HomeActor:A,HomeScreen:B,Math:{Vec3}}=HWMStudio;
    for(const [x,eye,y,z] of [[1.78,[.31,1.28],1.6,1.26],[4.8925,[3.69,2.925],1.661,2.929]]){
      const view=R.camera(960,660,{p:eye,yaw:Math.PI/2,pitch:.01});
      assert.equal(R.mirrorPlane(view,960,660),x);
      const reflected=R.reflectView(view,x);
      assert(Math.abs(reflected.eye[0]+view.eye[0]-2*x)<1e-6);
      for(const j of [-.21,.11,.29]){
        const pt=[x,y+j,z-.23];
        const p=Vec3.transformMat4(pt,view.vp);
        const q=Vec3.transformMat4(pt,reflected.vp);
        assert(p.every((v,k)=>Math.abs(v-q[k])<2e-6));
      }
    }
    for(const rpm of [50,73,110]){
      for(let i=0;i<=32;i++){
        const a={kind:"ergometer",rpm,phase:i/32};
        const left=A.pedal(a,-1),right=A.pedal(a,1);
        assert(Math.abs(Math.hypot(right[1]-.376,right[2]-3.033)-.166)<1e-8);
        assert(Math.abs(left[1]+right[1]-.752)<1e-8);
        assert(A.crank(a).every(v=>v.points.every(Number.isFinite)));
      }
    }
    const data=H.wait(H.initial({person}),50).run.data;
    function draw(){
      const commands=[];
      const g=new Proxy({},{get:(_,k)=>(...args)=>commands.push([k,...args])});
      B.draw({getContext:()=>g},{at:24,minute:504,data});
      return commands;
    }
    HWMStudio.WorldView={clock:n=>n.toString()};
    const first=draw();
    data.glucose.fill(998,25);
    data.hr.fill(999,25);
    assert.deepEqual(draw(),first);
    data.glucose[24]=139;
    assert.notDeepEqual(draw(),first);
    """)


def test_third_person_orbit_clears_real_room_geometry_and_preserves_picking():
    run("""
    for(const key of ['math','home_mesh','home_player','home_room','home_kitchen','home_actor','home_follow','home_render'])
      require('./hwm_'+key);
    const {HomePlayer:P,HomeRender:R,HomeFollow:C,HomeRoom:B}=HWMStudio;
    const rig=C.create(B.build());
    const c={...P.initial(),follow:true};
    const start=structuredClone(c);
    P.turn(c,1.18,.132);
    assert.deepEqual(c.p,start.p);
    assert.equal(c.heading,start.heading);
    assert.notEqual(c.yaw,start.yaw);
    // A nearly vertical test above the kitchen table must hit the pendant.
    const h=rig.sweep([-2.51,1.31,-1.36],[0,1.27,0]);
    assert(h>.10&&h<.31);
    // The spring arm is free through the open door but clips at the lintel.
    assert.equal(rig.sweep([1.55,1.55,.2],[.84,0,0]),1);
    assert(rig.sweep([1.55,2.38,.2],[.84,0,0])<.42);
    assert(rig.sweep([1.55,1.55,-.6],[.84,0,0])<.42);
    for(const [id,[p,at,_,kinds]] of Object.entries(M.stations)){
       const s={...P.initial(),follow:true,p};
       [s.heading,s.pitch]=P.aim(s,id);
       s.yaw=s.heading;
       for(const [w,h] of [[1200,800],[320,568],[844,390]]){
          const old=structuredClone(s);
          const cam=R.camera(w,h,s,rig);
          assert.deepEqual(s,old);
          assert(cam.body&&cam.distance>1);
          const [x,y]=cam.project(at);
          assert(x>0&&x<w&&y>0&&y<h);
          assert.equal(P.pick(cam,x,y,false)?.id,id);
          for(const kind of kinds){
             const action=R.camera(w,h,{...s,action:{kind,id,phase:.5}},rig);
             assert(action.body);
             assert(action.vp.every(Number.isFinite));
          }
       }
    }
    const blocked={...c,p:[1.57,1.905],yaw:-Math.PI/2};
    const near=R.camera(1024,720,blocked,rig);
    assert(!near.body&&near.distance<.28);
    const opening=R.camera(1024,720,start,rig,1/60);
    assert(opening.distance>near.distance&&opening.settling);
    let far;
    for(let i=0;i<80;i++)far=R.camera(1024,720,start,rig,1/60);
    assert(!far.settling&&far.body&&far.distance>1.8);
    for(const [_,[p]] of Object.entries(M.stations))for(const target of Object.keys(M.stations)){
       const s={...P.initial(),follow:true,p};
       assert(P.go(s,target));
       rig.reset();
       let hit=null;
       for(let i=0;i<150&&!hit;i++){
         hit=P.step(s,.12).arrived;
         const view=R.camera(1024,720,s,rig,.12);
         const [x,y,z]=view.eye;
         assert(view.body&&x>-4.8&&x<5&&z>-3.75&&z<3.75&&y>0&&y<2.7);
         const q=view.project([s.p[0],1.555,s.p[1]]);
         assert(q&&q[0]>0&&q[0]<1024&&q[1]>0&&q[1]<720);
         const delta=view.eye.map((v,i)=>v-view.pivot[i]);
         assert(rig.sweep(view.pivot,delta,.07)>.999);
       }
       assert.equal(hit,target);
    }
    """)


def test_foot_contact_stationary_during_stance_and_directional_shadow_projection():
    run("""
    for(const key of ['math','home_mesh','home_player','home_kitchen','home_actor','home_render'])
      require('./hwm_'+key);
    const {HomePlayer:P,HomeRender:R,HomeActor:A,Math:{Vec3}}=HWMStudio;
    const s=P.initial();
    const fixed=[0,0],lift=[0,0];
    let before=null;
    const world=R.sunView(s.p);
    const head=[s.p[0],1.62,s.p[1]],toe=[head[0]+1.62*.53/.66,0,head[2]+1.62/.66];
    const u=Vec3.transformMat4(head,world),v=Vec3.transformMat4(toe,world);
    assert(Math.hypot(u[0]-v[0],u[1]-v[1])<1e-6&&u[2]<v[2]);
    for(let k=0;k<140;k++){
      P.step(s,.01,{forward:1});
      const pose=A.floorPose(s);
      for(let j=0;j<2;j++){
         const a=before?.[j],b=pose.contact[j];
         if(a&&a[2]===0&&b[2]===0){
           assert(M.dist(a,b)<1e-8);
           fixed[j]++;
         }
         if(b[2]>.084)lift[j]++;
      }
      before=pose.contact;
    }
    assert(fixed.every(n=>n>50)&&lift.every(n=>n>10));
    """)


def test_home_file_reconstructs_the_body_from_committed_inputs_including_movement():
    run("""
    for(const k of ["home_player","home_archive"])require("./hwm_"+k);
    const {HomeArchive:L,HomePlayer:P}=HWMStudio;
    let d=H.initial({person,start:1392,events:[D.makeEvent("meal",12,{duration:35}),D.makeEvent("walk",17,{duration:30})],at:31});
    const player={...P.initial(),p:at("sink"),follow:true};
    const verify=d=>{
        const text=L.dump({day:d,player,lights:"on"});
        assert(!/"(?:data|samples|run|path|target|readings|prompt)"/.test(text));
        const out=L.load(text);
        assert.deepEqual(out.day,d);
        assert.equal(L.dump(out),text);
        assert.deepEqual(out.player.p,player.p);
        assert(out.player.follow&&!out.player.walking&&!out.player.target&&!out.player.path.length);
        return out.day;
    }
    d=verify(d);
    d=H.walk(d,.15);d=H.walk(d,74.9);d=H.walk(d,75);
    d=H.wait(d,4);d=H.climate(d,31.5);
    d=H.wait(d,7);d=H.wait(d,35);
    d=place(d,"table",{kind:"meal",...F.meal([F.entry("pie",12)])});
    d=verify(d);
    d=place(d,"sink",{kind:"water",amount:333});
    d=place(d,"bed",{kind:"rest",duration:30});
    d=place(d,"bike",{kind:"ergometer",amount:99,rpm:87,duration:15});
    d=place(d,"toilet",{kind:"void",amount:87});
    const restored=verify(d);
    assert.equal(restored.at,146);
    assert.equal(restored.run.samples.length,1);
    assert.deepEqual(H.walk(restored,74.96),H.walk(d,74.96));
    assert.equal(H.walk(restored,74.96).at,147);
    const model=JSON.parse(L.dump({day:H.initial(),player,lights:"auto"}));
    // A day can contain many more logged minutes than distinct body events.
    model.visits=Array(1440).fill(["wait",1,22,null,null]);
    assert.equal(verify(L.load(JSON.stringify(model)).day).at,1440);
    """)


def test_home_file_rejects_unknown_fields_collisions_false_clocks_and_measurements():
    run("""
    for(const k of ["home_player","home_archive"])require("./hwm_"+k);
    const {HomeArchive:L,HomePlayer:P}=HWMStudio;
    let d=place(H.initial({person}),"sink",{kind:"water",amount:250});
    d=H.walk(d,75);
    const text=L.dump({day:d,player:P.initial(),lights:"auto"});
    const reject=raw=>assert.throws(()=>L.load(raw),/homeFile/);
    for(const change of [
        a=>a.run={glucose:[84]},
        a=>a.person.note="private",
        a=>a.player.path=[[0,0]],
        a=>a.player.p=[1.9,1],
        a=>a.player.pitch=2,
        a=>a.player.follow=1,
        a=>a.lights="medium",
        a=>a.pending=2,
        a=>a.metres=65,
        a=>a.temperature=37,
        a=>a.entry.at=10,
        a=>a.visits[0][3]=M.spawn,
        a=>a.visits[0][1]=4,
        a=>a.visits[0][2]=39,
        a=>a.visits[0][0]="__proto__",
        a=>a.visits[0][4].amount=0,
        a=>a.visits[0][4].kind="meal",
        a=>a.visits[0][4].untrusted=true,
        a=>a.visits[1][4].duration=4,
        a=>a.visits[1][3]=M.spawn,
        a=>a.start=1440,
        a=>a.entry.events.push(D.makeEvent("water",1439)),
    ]){
       const data=JSON.parse(text);change(data);reject(JSON.stringify(data));
    }
    reject(text.replace('"person":','"person":{},"person":'));
    reject(text.replace('"format":','"__proto__":{},"format":'));
    reject(text.replace('"temperature":22','"temperature":1e900'));
    reject(" ".repeat(L.limit+1));
    assert.equal(L.dump(L.load(text)),text);
    """)


def test_each_food_has_a_grip_or_table_setting_and_level_liquids_in_both_views():
    run("""
    for(const k of ['home_mesh','home_kitchen','home_actor','home_player'])require('./hwm_'+k);
    const {HomeMesh:G,HomeKitchen:K,HomeActor:A,HomePlayer:P}=HWMStudio;
    const kinds=new Set();
    const day=H.initial({person});
    const first=JSON.stringify(day.events);
    function shape(d) {
      const m=G.create();
      m.group(0,0,0,0,()=>K.held(m,d),0,d.tilt);
      K.setting(m,d);
      return m.patches;
    }
    for(const id of [...F.labels,"water","coffee"]){
      const cfg={id:"table",kind:!F.labels.includes(id)?id:"meal",foods:[id]};
      for(const phase of [0,.19,.5,.74,1]){
        const action={...cfg,phase},d=K.describe(action);
        assert.equal(d.id,id);
        assert(d.width>0&&d.width<.1);
        const patches=shape(d);
        assert(patches.length>0&&patches.every(g=>g.points.every(Number.isFinite)));
        if(phase===.19)kinds.add(JSON.stringify(patches.map(p=>[p.color,p.nx,p.ny])));
        if(d.drink){
          const liquid=patches.find(g=>g.m===G.Mat.water&&g.nx===32&&g.ny===1);
          assert(liquid);
          const heights=liquid.points.filter((_,i)=>i%6===1);
          assert(Math.max(...heights)-Math.min(...heights)<1e-7);
          for(let i=4;i<liquid.points.length;i+=6)assert(liquid.points[i]>.999);
        }
        if(phase===.5)for(const plan of [true,false]){
          const s={...P.initial(),...A.seat('table'),action,plan};
          const mesh=G.arrays(A.build(s));
          assert(mesh.vertices.every(Number.isFinite));
          assert(mesh.indices.length>3000&&mesh.indices.length<160000);
          assert.deepEqual(A.floorPose(s).center,A.seat('table').p);
        }
      }
    }
    assert.equal(kinds.size,F.labels.length+2);
    const mix={kind:'meal',id:'table',foods:['rice','apple','milk']};
    assert.equal(K.describe({...mix,phase:0}).id,'rice');
    assert.equal(K.describe({...mix,phase:.43}).id,'apple');
    assert.equal(K.describe({...mix,phase:1}).id,'milk');
    assert.equal(K.describe({...mix,phase:.19}).spoon,true);
    assert.equal(K.describe({...mix,id:"fridge",phase:.19}).spoon,false);
    assert.equal(JSON.stringify(day.events),first);
    """)


def test_home_keeping_elapsed_minutes_preserves_prior_signals_and_exact_dose():
    run("""
    for(const k of ["home_player","home_archive"])require("./hwm_"+k);
    const L=HWMStudio.HomeArchive;
    const before=H.climate(H.wait(H.initial({person,start:1435}),3),31.5);
    for(const [station,input] of [
      ["table",{kind:"meal",...F.meal([F.entry("pie",12)],20)}],
      ["fridge",{kind:"meal",...F.meal([F.entry("gimbap",1),F.entry("apple",.4)],20)}],
      ["sink",{kind:"water",duration:20,amount:361}],
      ["coffee",{kind:"coffee",duration:20,amount:93}],
      ["desk",{kind:"stress",duration:20,amount:6}],
      ["bike",{kind:"ergometer",duration:20,amount:95,rpm:62}],
      ["bed",{kind:"rest",duration:20}],
      ["wait",{kind:"rest",duration:20}]
    ]){
      const full=station==="wait"?H.wait(before,20):place(before,station,input);
      const row=full.log.at(-1);
      for(const i of [0,.1,20,21,-1])assert.throws(()=>H.until(before,row,i),/duration/);
      for(const elapsed of [1,7,10,19]){
        const short=H.until(before,row,elapsed);
        assert.equal(before.at,3);
        assert.equal(short.at,3+elapsed);
        assert.equal(short.log.length,before.log.length+1);
        assert.equal(short.log.at(-1).end,short.at);
        for(const key of Object.keys(D.metrics)){
          assert.deepEqual(short.run.data[key].slice(0,short.at),full.run.data[key].slice(0,short.at),key+" "+station);
          // At the cut the next minute has no exposure scheduled. These
          // two values are thermal boundary conditions for that interval.
          if(key==="evap"||key==="ceiling"){
            assert.equal(H.value(short,key),H.value(before,key,short.at));
            assert.notEqual(H.value(short,key),H.value(full,key,short.at));
          }else assert.equal(H.value(short,key),H.value(full,key,short.at));
        }
        if(["meal","water","coffee"].includes(input.kind)){
          const dose=short.log.at(-1).action;
          assert.equal(dose.offer.duration,20);
          assert.equal(dose.offer.amount,input.amount);
          assert.equal(dose.amount,(elapsed/20)*input.amount);
          if(station==="table"&&elapsed===10){
            assert.equal(dose.sugars,84);
            assert.equal(dose.amount,150);
            assert.equal(dose.items[0].grams,234);
          }
          assert.notEqual(short.run.data[input.kind==="meal"?"glucose":input.kind==="water"?"water":"caffeine"][60],
            full.run.data[input.kind==="meal"?"glucose":input.kind==="water"?"water":"caffeine"][60]);
        }
        const file=L.dump({day:short,lights:"auto",player:HWMStudio.HomePlayer.initial()});
        const copy=L.load(file).day;
        assert.deepEqual(copy.run.data,short.run.data);
        assert.deepEqual(copy.events,short.events);
      }
    }
    """)
