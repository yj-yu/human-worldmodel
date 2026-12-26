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
    for(const module of ["food_data","foods","dynamics","session","home_map","home_sun","home_outdoor","home_day","home_air","home_particles","home_air_goal","home_hob","home_jaw","home_typing",
                         "walkway_motion","home_footsteps","home_gait","home_sneaker",
                         "pedal_data","pedal_model","home_pedal",
                         "chair_motion","home_chair","home_chair_lens","home_uroflow","home_bath","home_visibility"])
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
      for (const text of ['냉장고 열기','냉장고 열어 줘','Open the fridge!','open refrigerator'])
        assert.deepEqual(await I.read(text,a,Q.parse),{id:'fridge'});
      for(const text of [
        "자전거 100W 30분, 휴식 10분",
        "실내 자전거 100W 30분 타고 소파에서 휴식 10분간",
        "Bike 100W 30 min, 10 min rest",
        "Bike at 100W for 30 minutes, take a 10-minute break on the couch",
      ]) {
        const route=await I.read(text,a,Q.parse);
        assert.deepEqual(route.jobs.map(j=>[j.id,j.input.duration]),[['bike',30],['sofa',10]]);
      }
      for(const text of ["책상에서 휴식 두 시간", "two hours of rest at the desk"]) {
        const route=await I.read(text,a,Q.parse);
        assert.deepEqual(route.jobs.map(j=>[j.id,j.input.duration]),[['desk',120]]);
      }
      const open=await I.read("한 시간 쉬고 냉장고 열어줘",a,Q.parse);
      assert.equal(open.jobs[0].input.duration,60);
      assert.deepEqual(open.jobs[1],{id:"fridge",visit:true});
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
      // A pickup changes travel, but never adds a dose or an invented time.
      const homeMeal=await I.read("냉장고에서 김밥 한 줄과 달걀 두 개 꺼내서 식탁에서 먹고 한 시간 뒤 소변",a,Q.parse);
      assert.deepEqual(homeMeal.jobs.map(v=>v.id),['table','sofa','toilet']);
      assert.deepEqual(homeMeal.jobs.map(v=>v.input.duration),[15,60,undefined]);
      assert.equal(homeMeal.jobs[0].pickup,"fridge");
      assert.equal(homeMeal.jobs[0].input.amount,47.3);
      const same=await I.read("김밥 한 줄과 달걀 두 개 먹고 한 시간 뒤 소변",a,Q.parse);
      assert.deepEqual(homeMeal.jobs.map(j=>j.input),same.jobs.map(j=>j.input));
      const lunch=await I.read("take an apple and two eggs from the fridge and eat them at the table",a,Q.parse);
      assert.deepEqual(lunch.jobs.map(j=>[j.pickup,j.id,j.input.amount]),[['fridge','table',26.5]]);
      const rest = {id:'sofa',input:{kind:'rest',duration:10}};
      for(const s of [
        '소파에 10분 앉아 있다가 일어나기','쇼파에 앉아서 10분 쉬기',
        'sit on the couch for 10 minutes then stand back up','sit down for 10 min on the sofa',
      ]) assert.deepEqual((await I.read(s,a,Q.parse)).jobs,[rest]);
      const stand=await I.read('소파에 앉았다 일어나기',a,Q.parse);
      assert.equal(stand.jobs.length,1);
      assert.equal(stand.jobs[0].input.duration,1);
      assert.deepEqual((await I.read('소파에 10분 앉았다가 일어나기',a,Q.parse)).jobs,[rest]);
      assert.deepEqual((await I.read('sit down on the couch and stand up',a,Q.parse)).jobs,stand.jobs);
      const rows=await I.read('소파에 10분 앉아 있다가 일어나서 물 한 잔 마셔',a,Q.parse);
      assert.deepEqual(rows.jobs[0],rest);
      assert.equal(rows.jobs[1].input.kind,'water');
      const desk=await I.read('sit on the sofa for 10 minutes, stand up and go to the desk',a,Q.parse);
      assert.deepEqual(desk.jobs,[rest,{id:'desk',visit:true}]);
      const snack=await I.read("eat one apple from the fridge at the table",a,Q.parse);
      assert.equal(snack.jobs[0].pickup,'fridge');
      assert.equal(snack.jobs[0].input.amount,25.1);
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
    for(const key of ['math','home_mesh','home_player','home_render','home_cup','home_kitchen','home_avatar','home_wash','home_actor'])require('./hwm_'+key);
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
    const glossy=Buffer.from(L.gloss_webp,'base64');
    assert.equal(glossy.toString('ascii',8,12),'WEBP');
    assert(glossy.length>10000&&glossy.length<140000);
    assert.equal(L.gloss.positions.length,6);
    assert(L.gloss.gutter>=8&&(L.gloss.size+2*L.gloss.gutter)%8===0);
    const volume=HWMStudio.HomeSun.volume(L);
    assert.strictEqual(HWMStudio.HomeSun.volume(L),volume);
    assert.throws(()=>HWMStudio.HomeSun.volume({...L,planes:'AA=='}),/light planes/);
    const [nx,ny,nz]=L.grid.size;
    const n=nx*ny*nz;
    assert.equal(volume.length,18*n);
    assert.equal(Buffer.from(L.planes,"base64").length,13*n);
    assert.equal(require('node:crypto').createHash('sha256').update(volume).digest('hex'),L.volume_sha256);
    assert(n>=15000&&6*nz<=256);
    for(let i=0;i<n;i+=31){
      // Sun visibility must be independent of the normal used to query it.
      for(let face=1;face<6;face++)
        assert.equal(volume[i*3+1],volume[3*(face*n+i)+1]);
    }
    function sample(x,y,z,face,channel){
      const [a,b,c]=[x,y,z].map((q,i)=>Math.floor((q-L.grid.origin[i])/L.grid.spacing[i]));
      return volume[3*(((face*nz+c)*ny+b)*nx+a)+channel];
    }
    // A probe beside the living room window receives more daylight toward
    // the window than toward the room. The fixture above the table lights
    // upward-facing objects more strongly than their undersides.
    assert(sample(0,1.55,-3.38,5,0)>sample(0,1.55,-3.38,4,0));
    assert(sample(-2.51,1.05,-1.38,2,2)>sample(-2.51,1.05,-1.38,3,2));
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
    for(const k of ['math','home_mesh','home_player','home_render','home_cup','home_kitchen','home_avatar','home_actor','home_screen'])require('./hwm_'+k);
    const {HomeRender:R,HomeActor:A,HomeScreen:B,Math:{Vec3}}=HWMStudio;
    for(const [x,eye,y,z] of [[1.78,[.31,1.28],1.6,1.26],[4.8925,[3.69,2.925],1.729,2.929]]){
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
    for(const key of ['math','home_mesh','home_player','home_room','home_cup','home_kitchen','home_avatar','home_actor','home_follow','home_render'])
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
             // Full horizontal orbit while paused. Preserve the action
             // and keep the lens clear of walls and the desk monitor.
             for(let step=0;step<36;step++){
               const orbit={azimuth:step*Math.PI/18,tilt:0,zoom:1};
               const lens=R.camera(w,h,{...s,action:{kind,id,phase:.5},orbit},rig);
               assert(lens.body&&lens.detail&&lens.distance>.326);
               const delta=lens.eye.map((v,i)=>v-lens.pivot[i]);
               assert(rig.sweep(lens.pivot,delta,.055)>.999);
               const [x,y]=lens.project(lens.pivot);
               assert(Math.abs(x-w/2)<.02&&Math.abs(y-h/2)<.02);
               assert.deepEqual(s,old);
             }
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
    for(const key of ['math','home_mesh','home_player','home_cup','home_kitchen','home_avatar','home_actor','home_render'])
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
        a=>a.player.pitch=P.lookDown-.001,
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
    const down=JSON.parse(text);
    for(const pitch of [-1.2,P.lookDown]){
      down.player.pitch=pitch;
      assert.equal(L.load(JSON.stringify(down)).player.pitch,pitch);
    }
    """)


@pytest.mark.parametrize(
    "script",
    [
        "home_serving.cjs",
        "home_grasp.cjs",
        "home_section.cjs",
        "home_slice.cjs",
        "home_face.cjs",
        "home_chew.cjs",
        "home_swallow.cjs",
        "home_intake.cjs",
        "home_gastric.cjs",
        "home_composer.cjs",
        "home_room_flow.cjs",
        "home_balcony.cjs",
        "home_circuit.cjs",
        "home_breeze.cjs",
        "home_typing.cjs",
        "home_keys.cjs",
        "home_watch.cjs",
        "home_watch_history.cjs",
        "home_uroflow.cjs",
        "home_bath.cjs",
        "home_hands.cjs",
        "home_eyes.cjs",
        "home_repose.cjs",
        "home_bed.cjs",
    ],
)
def test_home_geometry_and_playback_clock(script):
    if not shutil.which("node"):
        pytest.skip("Node checks the apartment geometry and playback clock")
    subprocess.run(
        ["node", str(Path(__file__).with_name(script))],
        cwd=ASSETS,
        check=True,
        timeout=60,
    )


def test_each_food_has_a_grip_or_table_setting_and_level_liquids_in_both_views():
    run("""
    for(const k of ['home_mesh','home_cup','home_kitchen','home_avatar','home_actor','home_player'])require('./hwm_'+k);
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
        if(phase===.5){
          const tip=K.contact(d);
          const pose=A.mealPose(d,.081);
          for(let i=0;i<3;i++)assert(Math.abs(tip[i]+pose.grip[i]-pose.lips[i])<1e-7);
          const held=G.create();
          held.group(...pose.grip,0,()=>K.held(held,d),0,d.tilt);
          let distance=Infinity;
          for(const {points:p} of held.patches)for(let i=0;i<p.length;i+=6)
            distance=Math.min(distance,Math.hypot(...pose.lips.map((x,j)=>p[i+j]-x)));
          assert(distance<.008, id+' missed the lips by '+distance+' m');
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


def test_optional_sleep_pulse_is_causal_reversible_and_shared_with_the_body():
    run("""
    for(const k of ["home_player","home_archive"])require("./hwm_"+k);
    const {HomeArchive:A,HomePlayer:P}=HWMStudio;
    const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,[x,y]);
    assert.throws(()=>D.personOf({sleepPulse:"yes"}),/sleepPulse/);
    assert.throws(()=>H.sleepModel(H.initial(),1),/sleepPulse/);
    for(const k of [-1,.2,5,NaN])assert.throws(()=>D.nightPulse(60,60,k),/nightPulse/);
    for(const hr of [40,57.3,105]){
      const d=H.wait(H.initial(H.fresh({...person,hr},1350,420,8)),2);
      const rest=H.wait(d,30);
      assert.deepEqual(H.sleepModel(rest,true).run.data,rest.run.data);
      const original=place(d,'bed',{kind:'asleep',duration:480});
      const stored=A.dump({day:original,player:P.initial(),lights:'auto'});
      const enabled=H.sleepModel(original,true);
      const {at}=enabled;
      assert.equal(at,482);
      assert(!original.person.sleepPulse);
      assert(enabled.person.sleepPulse);
      assert.deepEqual(enabled.events,original.events);
      assert.strictEqual(H.sleepModel(enabled,true),enabled);
      assert.deepEqual(H.sleepModel(enabled,false),original);
      assert(enabled.run.flags.includes('sleepPulse') && !enabled.run.flags.includes('timedSleep'));
      const data=enabled.run.data,base=original.run.data;
      for(const k of Object.keys(base)){
        if(!['hr','stroke','o2Pulse'].includes(k))assert.deepEqual(data[k],base[k],k);
      }
      const offset=D.sleepOffsets[0];
      close(offset,-3.475235407);
      let y=hr;
      for(let j=0;j<data.hr.length;j++){
        const value=data.hr[j];
        const asleep=j>d.at && j<=at;
        if(j>d.at){
          const stage=asleep?2:0;
          y=D.nightPulse(D.nightPulse(y,hr,stage),hr,stage);
        }
        close(value,y);
        close(value,hr+offset*(1-Math.exp(-Math.max(0,Math.min(j-d.at,480))/2.1))*Math.exp(-Math.max(0,j-at)/.65));
        close(value*data.stroke[j],1000*data.flow[j]);
        close(value*data.o2Pulse[j],data.oxygen[j]*enabled.person.mass);
      }
      const before=H.until(H.sleepModel(d,true),enabled.log.at(-1),7);
      assert.deepEqual(before.run.data.hr.slice(0,10),data.hr.slice(0,10));
      assert(before.run.data.hr[10]>data.hr[10]);
      const raw=A.dump({day:enabled,player:P.initial(),lights:'auto'});
      assert.deepEqual(A.load(raw).day.run.data.hr,data.hr);
      assert.equal(A.dump({day:original,player:P.initial(),lights:'auto'}),stored);
      assert.deepEqual(A.load(stored).day.run.data,base);
      assert.deepEqual(H.through(enabled,enabled.log.length-1).run.data.hr,data.hr);
      assert.deepEqual(D.plan(enabled.person,enabled.events,enabled.run.n,enabled.start).data.hr,data.hr);
      assert.throws(()=>H.sleepModel(d,false,106),/hr/);
    }
    """)


def test_bedtime_changes_only_process_s_across_midnight_and_replays():
    run(
        """
    for(const k of ["home_player","home_archive"])require("./hwm_"+k);
    const {HomeArchive:A,HomePlayer:P,WorldSession:W}=HWMStudio;
    const prior=D.makeEvent("sleep",0,{earlier:[7],amount:5.5});
    const start=22*60;
    const d=H.climate(H.wait(H.initial({start,person,events:[prior]}),90),31);
    const sim=place(d,"bed",{kind:"asleep",duration:540});
    assert.equal(sim.at,630);
    assert.deepEqual(sim.events.filter(e=>e.kind==="heat").map(e=>e.duration),[480,60]);
    assert.ok(sim.run.flags.includes("timedSleep"));
    const p=sim.run.data.pressure;
    const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,[x,y]);
    const base=D.sleepSeries([7,5.5]).at(-1).wake;
    const bed=1-(1-base)*Math.exp(-1.5/18.2);
    close(p[0],100*base);
    close(p[90],100*bed);
    for(const t of [91,120,376,630]) close(p[t],100*bed*Math.exp(-(t-90)/(60*4.2)));
    close(p[690],100-(100-p[630])*Math.exp(-1/18.2));
    const awake=D.plan(sim.person,sim.events.filter(e=>e.kind!=="asleep"),sim.run.n,start);
    assert.ok(awake.data.pressure[630]>p[90]&&p[90]>p[630]);
    for(const key of Object.keys(sim.run.data)){
      if(key!=="pressure")assert.deepEqual(awake.data[key],sim.run.data[key],key);
    }
    const early=H.until(d,sim.log.at(-1),37);
    assert.equal(early.at,127);
    assert.equal(early.log.at(-1).action.duration,37);
    assert.deepEqual(early.run.data.pressure.slice(0,128),p.slice(0,128));
    assert.ok(H.value(early,"pressure",128)>p[128]);
    const raw=A.dump({day:sim,player:P.initial(),lights:"off"});
    assert.deepEqual(A.load(raw).day.run.data.pressure,p);
    for(const at of [90,120,629])assert.equal(W.movements(sim.events,at).asleep,true);
    for(const at of [89,630])assert.ok(!W.movements(sim.events,at).asleep);
    const session=W.reset({start,person,events:sim.events,at:127,n:800});
    const cut=session.branch(127,{replace:true}).schedule();
    assert.deepEqual(cut.events,early.events);
    const door=H.initial({start,person,events:sim.events,at:127});
    assert.deepEqual(door.events,early.events);
    assert.deepEqual(door.run.data.pressure,early.run.data.pressure);
    """
    )


def test_scheduled_sleep_respects_action_boundaries_and_model_bins():
    run(
        """
    for(const k of ["rollout_data","rollout","rollout_world"])require("./hwm_"+k);
    const rest=D.makeEvent("asleep",3,{duration:10});
    const history=D.makeEvent("sleep",0,{amount:8});
    const activity=HWMStudio.WorldRollout.actions([history,rest],0);
    assert.equal(activity.past.at(-1).sleep,1);
    assert.deepEqual(activity.future.slice(0,4).map(e=>e.sleep||0),[.4,1,.6,0]);
    assert.deepEqual(activity.ignored,[]);
    for(const k of ["void","coffee","water","meal","asleep","walk","stress"]){
      const overlap=D.makeEvent(k,12);
      assert.throws(()=>D.check([rest,overlap]),/sleepOverlap/);
      assert.throws(()=>D.check([overlap,rest]),/sleepOverlap/);
      D.check([history,rest,D.makeEvent(k,13)]);
    }
    const feed=D.makeEvent("water",0,{duration:3});
    D.check([rest,feed,history,D.makeEvent("wind",0),D.makeEvent("heat",2)]);
    assert.throws(()=>D.check([{...feed,duration:4},rest]),/sleepOverlap/);
    assert.throws(()=>D.check([{...rest,amount:2}]),/asleep/);
    for(const duration of [0,1.2,721])assert.throws(()=>D.check([{...rest,duration}]),/duration/);
    assert.throws(()=>D.check([{...rest,at:1431}]),/time/);
    D.check([{...rest,at:720,duration:720}]);
    assert.throws(()=>place(H.initial(),"desk",rest),/location/);
    """
    )


def test_read_sleep_in_house_distinguishes_history_and_rest():
    run(
        """
    for(const name of ["prompt","home_intent"])require("./hwm_"+name);
    const {HomeIntent:I,ScenarioPrompt:Q}=HWMStudio;
    (async()=>{
      const d=H.wait(H.initial(),10);
      const read=async s=>(await I.read(s,d,Q.parse)).jobs;
      const route=await read("침대에서 7시간 30분 자고 일어나서 물 한 잔 마시고 화장실로 가기");
      assert.deepEqual(route.map(j=>j.id),["bed","sink","toilet"]);
      assert.equal(route[0].input.kind,"asleep");
      assert.equal(route[0].input.duration,450);
      assert.equal(route[1].input.kind,"water");
      assert.ok(route[2].visit);
      for(const [s,min] of [["낮잠 20분",20],["두 시간 반 잠자기",150],["take a 30-minute nap",30],
                            ["sleep for 7 hours 30 minutes",450],["nap in bed",30]]){
        const jobs=await read(s);
        assert.equal(jobs.length,1);
        assert.equal(jobs[0].id,"bed");
        assert.equal(jobs[0].input.kind,"asleep");
        assert.equal(jobs[0].input.duration,min);
      }
      assert.equal((await read("한 시간 쉬고 소변"))[0].input.kind,"rest");
      for(const s of ["전날 8시간 수면","8시간 잤어","I slept 7h","sleep 13h","낮잠 0분"])
        await assert.rejects(read(s));
      assert.equal(d.at,10);
      assert.equal(d.events.length,0);
    })().catch(e=>{console.error(e);process.exitCode=1});
    """
    )


def test_start_later_than_waking_affects_pressure_and_sleep_history_only():
    run(
        """
    for(const k of ["rollout_data","rollout","rollout_world","home_player","home_archive"])require("./hwm_"+k);
    const {HomeArchive:A,HomePlayer:P,WorldRollout:R}=HWMStudio;
    const baseline=H.initial(H.fresh(person,1350));
    assert.deepEqual(baseline.events,[]);
    assert.deepEqual(H.fresh(person,1350,1350).events,[]);
    const late=H.initial(H.fresh(person,1350,420));
    assert.equal(late.at,0);
    assert.deepEqual(late.events,[{kind:"sleep",amount:8,awake:930,at:0}]);
    const expected=100*(1-(1-.71*Math.exp(-8/4.2))*Math.exp(-15.5/18.2));
    assert.ok(Math.abs(H.value(late,"pressure")-expected)<1e-10);
    assert.ok(H.value(late,"pressure")>H.value(baseline,"pressure"));
    for(const key of Object.keys(late.run.data)){
      if(key!=="pressure")assert.deepEqual(late.run.data[key],baseline.run.data[key],key);
    }
    const raw=A.dump({day:late,player:P.initial(),lights:"auto"});
    assert.deepEqual(A.load(raw).day.run.data.pressure,late.run.data.pressure);
    assert.ok(R.actions(late.events,0).past.every(e=>!e.sleep));
    const midnight=H.initial(H.fresh(person,2,1434,6.5));
    assert.deepEqual(midnight.events,[{kind:"sleep",at:0,amount:6.5,awake:8}]);
    assert.deepEqual(R.actions(midnight.events,0).past.slice(-3).map(e=>e.sleep||0),[1,.4,0]);
    for(const awake of [-1,0.25,1440,"6",NaN]){
      assert.throws(()=>D.check([{kind:"sleep",at:0,amount:8,awake}]),/wakeTime/);
      assert.throws(()=>H.fresh(person,10,awake),/wakeTime/);
    }
    assert.throws(()=>D.makeEvent("meal",0,{awake:10}),/wakeTime/);
    """
    )


def test_overhead_walk_covers_both_footprints_and_cast_shadows():
    run("""
    for(const k of ["math","home_mesh","home_player","home_render","home_visibility"])
      require("./hwm_"+k);
    const {HomeRender:R,HomeMesh:Mesh,HomeVisibility:V}=HWMStudio;
    for(const [w,h] of [[757,451],[347,601]])for(const deck of [false,true]){
      const view=R.camera(w,h,{p:M.spawn,plan:true,target:'walk',zoom:deck?1:1.73,opening:deck?100:0});
      if(deck){
        // The live track clears the cutaway sill and the headboard at the far wall.
        const j=view.project([2,.04,M.balcony.lane])[1];
        assert(j+3<view.project([2,1.02,-3.74])[1]);
        assert(j+3<view.project([2,.65,M.balcony.wall])[1]);
        for(const point of [[-4.9,0,3.75],[4.9,0,3.75],[4.39,1.805,M.balcony.lane]]){
          const [u,v]=view.project(point);
          assert(u>0&&u<w&&v>0&&v<h);
        }
      }
      let previous, samples=0,shadows=0;
      for(let i=0;i<12;i++){
        const center=[.1+3.7*Math.cos(.67*i),-.46+2.82*Math.sin(.67*i)];
        const [x,z]=center,box=[x-.39,.001,z-.46,x+.38,1.81,z+.46];
        const beam=Mesh.unit([.6,.23+Math.sin(i*.2),-1]);
        const next=V.planFootprint(view,w,h,center,beam,true,box);
        const rect=V.planRegion(next,previous??next,w,h);
        if(rect){
          const [a,b,c,d]=rect;
          assert(a>=0&&b>=0&&c>0&&d>0&&a+c<=w&&b+d<=h);
          assert.equal((a|b)&1,0);
        }
        const contains=(u,v)=>!!rect&&u>=rect[0]&&v>=rect[1]&&u<rect[0]+rect[2]&&v<rect[1]+rect[3];
        for(const [a,b,c,d] of [previous??next,next]){
          for(const u of [a,(a+c)/2,c])for(const v of [b,(b+d)/2,d])
            if(u>=0&&v>=0&&u<w&&v<h)assert(contains(u,v));
        }
        const check=(point,shadow)=>{
          const q=view.project(point);
          if(!q||q[0]<0||q[0]>=w||q[1]<=0||q[1]>h)return;
          assert(contains(q[0],h-q[1]));
          samples++;
          if(shadow)shadows++;
        };
        for(const dx of [-1.2,1.2])for(const dz of [-1.2,1.2])check([x+dx,0,z+dz],false);
        for(const u of [x-.39,x+.38])for(const v of [z-.46,z+.46])
          for(const b of [.001,.91,1.81]){
            check([u,b,v],false);
            for(const y of [0,.43,.82])if(y<b){
              const k=(b-y)/beam[1];
              check([u-k*beam[0],y,v-k*beam[2]],true);
            }
          }
        previous=next;
      }
      assert(samples>50&&shadows>18);
    }
    """)


def test_software_draw_lists_keep_doorways_and_match_profile_seams():
    run("""
    for(const k of ["math","home_mesh","home_player","home_room","home_render","home_visibility"])require("./hwm_"+k);
    const {HomeRender:R,HomeMesh:Mesh,HomeVisibility:V,HomeRoom:Room,HomePlayer:P}=HWMStudio;
    const eye=[.6,1.51,-1.4],wall=M.walls;
    assert.equal(V.hidden([2.6,.2,-2.1,3.3,.99,-1.4],eye,wall),true);
    assert.equal(V.hidden([2.6,.2,-.1,3.3,1.4,.32],[.6,1.51,.1],wall),false);
    assert.equal(V.hidden([1.8,.2,-2.1,2.1,.99,-1.4],eye,wall),false);
    assert.equal(V.hidden([2.6,.2,-2.1,3.3,.99,.3],[0,1.51,.1],wall),false);
    // A doorway or even a small part of a patch poking through must be kept.
    const view=R.camera(970,661,{p:[.31,1.28],yaw:Math.PI/2,pitch:.01});
    const pane=R.mirrorRegion(view,970,661);
    const {scissor,frame}=R.mirrorRect(pane.region,341,232);
    assert(scissor[2]<341&&scissor[3]<232);
    assert(frame.every((x,i)=>i<2?x<=2*pane.region[i]-1:x>=2*pane.region[i]-1));
    assert.deepEqual(R.mirrorRect([0,0,1,1],313,168).scissor,[0,0,313,168]);
    const c=V.planes(view.vp);
    assert(V.outside([-2,0,.58,-1,1.5,1.42],c));
    assert(!V.outside([1.2,0,.58,1.4,1.5,1.42],c));
    const p=Room.build();
    Mesh.layout(p);
    const g=Mesh.arrays(p),v=V.create(p,g),first=R.camera(1440,900,P.initial());
    const detail=v.choose(first).slice(),quick=v.choose(first,false,true).slice();
    assert(quick.length>0&&quick.length<detail.length&&detail.length<g.indices.length);
    for (const lens of [first,view,R.reflectView(view,pane.plane)]){
      for (const level of [false,true]){
        const a=v.choose(lens,false,level);
        assert(a.length%3===0&&a.every(i=>i<g.vertices.length/13));
      }
    }
    assert.deepEqual(v.choose(first),detail);
    // Rounded box neighbours meet at the identical vertices even in motion.
    const m=Mesh.create();
    m.box(1.6,1.58,1.26,.4,.28,.39,0xffffff,0,.042,4);
    const b=Mesh.arrays(m.patches),draft=V.create(m.patches,b).choose(view,false,true);
    const vertices=new Map();
    for(const i of new Set(draft)){
      const id=b.vertices.slice(i*13,i*13+3).join(",");
      vertices.set(id,(vertices.get(id)||0)+1);
    }
    assert.equal(draft.length,6*6*3*3);
    assert.deepEqual(Array.from(vertices.values()).sort().reduce((a,n)=>(a[n]++,a),[0,0,0,0]),[0,24,24,8]);
    """)


def test_meal_sources_close_each_mass_balance_and_hide_later_visits():
    run(
        r"""
    for(const module of ["meal_model","pathway","world_view","home_digest","home_inside"])
      require("./hwm_"+module);
    const {HomeInside:I,Pathway:P,HomeDigest:G}=HWMStudio;
    const mix=D.makeEvent('meal',0,
        F.meal([F.entry('gimbap',145,'grams'),F.entry('egg',1),F.entry('juice',135,'grams')],13));
    const plate=(d,e)=>place(d,'table',e);
    const first=plate(H.initial({person,start:1430}),D.serve(mix,5));
    const other=plate(H.wait(first,6),{kind:'meal',...F.meal([F.entry('egg',1)],4)});
    const part=plate(other,H.resume(other,0,3));
    const last=plate(H.wait(part,17),H.resume(part,0));
    const day=place(H.wait(last,20),'toilet',{kind:'void',amount:75});
    const full=P.ledger(day.run);
    const options=(d,v=full)=>G.choices(d,v,(ko,en)=>en);
    const list=options(day);
    const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,[x,y]);
    assert.deepEqual(list.map(x=>x.indices),[[0,2,3],[0],[2],[3],[1]]);
    assert.equal(list[0].foods,'gimbap+egg+juice');
    assert.deepEqual(list.map(x=>x.at),[0,0,15,35,11]);
    const [g,a,b,c,h]=list.map(x=>G.project(full,x));
    assert.equal(G.project(full,null),full);
    assert.equal(g.renal,full.renal);
    assert.equal(g.series.glucose,full.series.glucose);
    assert.equal(g.series.insulin,full.series.insulin);
    near(g.mass.consumed[day.at],40.2);
    near(H.mealGroups(day)[0].amount,42.5);
    assert.equal(H.mealGroups(day,13)[0].indices.length,1);
    for(let t=0;t<=full.n;t++){
      for(const x of [g,a,b,c,h]){
        const m=x.mass;
        near(m.stomach[t],m.liquid[t]+m.solid[t]);
        near(m.consumed[t],m.stomach[t]+m.intestine[t]+m.absorbed[t]);
        near(m.systemicRate[t],x.series.systemic[t]);
        assert.ok(Number.isFinite(m.systemicRate[t]) && m.systemicRate[t]>=0);
      }
      for(const k of Object.keys(full.mass)){
        near(g.mass[k][t]+h.mass[k][t],full.mass[k][t]);
        near(a.mass[k][t]+b.mass[k][t]+c.mass[k][t],g.mass[k][t]);
      }
      for(const k of ['emptying','uptake','systemic'])
        near(g.series[k][t]+h.series[k][t],full.series[k][t]);
    }
    const past=H.through(day,2);
    assert.deepEqual(options(past,P.ledger(past.run)).map(o=>o.indices),[[0],[1]]);
    const early={...day,at:16},visible=options(early);
    assert.deepEqual(visible.map(o=>o.indices),[[0,2],[0],[2],[1]]);
    assert.deepEqual(I.atTime(early,g,2).measures,I.atTime(early,full,2).measures);
    assert.deepEqual(I.atTime(day,g,3,'before').measures,I.atTime(day,full,3,'before').measures);
    const csv=(o)=>G.csv(full,visible,o,16).trim().split('\r\n').slice(1).map(s=>s.split(','));
    const all=csv(null);
    assert.equal(all.length,17+6);
    assert.equal(all[10][4],'00:00');
    assert.ok(all.every(row=>row[0]==='plate' && +row[3]<=16 && row.length===15));
    assert.deepEqual(csv(visible[2]).map(r=>[...r.slice(0,4),...r.slice(-3)]),
      [15,16].map(t=>['part','0','15',String(t),'1','2','gimbap+egg+juice']));
    assert.throws(()=>G.csv(full,list,null,full.n+1),/time/);
    // Imported events retain their original solver order.
    const d=H.initial({at:30,events:[D.makeEvent('meal',17,{amount:40,duration:3}),mix]});
    const imported=options(d,P.ledger(d.run));
    assert.deepEqual(imported.map(o=>[o.at,o.foods]),[[17,''],[0,'gimbap+egg+juice']]);
    """
    )


def test_home_organ_window_tracks_available_carbs_and_does_not_leak_later_voids():
    run("""
    for(const key of ["meal_model","pathway","home_inside"])require("./hwm_"+key);
    const {HomeInside:I,Pathway:P}=HWMStudio;
    const base=H.initial({person});
    const eating=place(base,"table",{kind:"meal",...F.meal([F.entry("pie",12)])});
    const middle={...eating,at:10,visit:eating.log.at(-1)};
    assert.equal(I.follow(base),0);
    assert.equal(I.follow(middle),1);
    const ledger=P.ledger(eating.run);
    const digest=I.atTime(middle,ledger,1);
    const values=r=>r.measures.map(v=>v[3]);
    const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,[x,y]);
    near(digest.consumed,150);
    near(values(digest).reduce((a,b)=>a+b),150);
    assert.ok(values(digest).every(x=>x>0));
    assert.deepEqual(values(I.atTime(middle,ledger,2)),["glucose","insulin","flow"].map(k=>eating.run.data[k][10]));
    const rested=place(eating,"sofa",{kind:"rest",duration:60});
    const full=place(rested,"toilet",{kind:"void",amount:100});
    const study=P.ledger(full.run);
    assert.equal(I.follow(full),3);
    const sample=full.run.samples[0];
    const before=I.atTime(full,study,3,"before"),after=I.atTime(full,study,3,"after");
    assert.equal(before.at,80);
    near(before.volume,sample.ml);
    near(before.concentration,sample.mgDl);
    assert.equal(before.before,true);
    assert.equal(after.at,80);
    assert.deepEqual(values(after),[0,0,null]);
    const now=I.atTime(full,study,3);
    assert.equal(now.at,81);
    assert.ok(now.volume>0);
    assert.deepEqual(now.sample,sample);
    const saved=JSON.stringify(full.log);
    const old=H.through(full,1);
    assert.deepEqual(old.events,rested.events);
    assert.deepEqual(old.run.data,rested.run.data);
    const replay=I.atTime(old,P.ledger(old.run),3,"before");
    assert.equal(replay.at,80);
    assert.ok(!replay.sample&&!replay.before);
    assert.equal(I.follow(old),1);
    near(replay.volume,before.volume);
    assert.equal(JSON.stringify(full.log),saved);
    const partial=place(rested,"toilet",{kind:"void",amount:25});
    const remain=I.atTime(partial,P.ledger(partial.run),3,"after");
    near(remain.volume,.75*before.volume);
    near(remain.concentration,before.concentration);
    assert.throws(()=>H.through(full,3),/location/);
    assert.equal(I.follow(place(eating,"bike",{kind:"ergometer",duration:12})),2);
    assert.equal(I.follow(place(eating,"bed",{kind:"asleep",duration:30})),0);
    """)


def test_home_replay_ends_at_exact_time_and_temperature_even_for_coalesced_events():
    run("""
    const d=H.climate(H.initial({person}),29.5);
    const one=H.walk(d,H.strideMinute);
    const two=H.walk(one,H.strideMinute);
    const next=place(two,"bed",{kind:"asleep",duration:590});
    const hot=place(H.climate(next,32),"sink",{kind:"water",amount:350});
    for(const [i,history] of [one,two,next,hot].entries()){
      const old=H.through(hot,i);
      assert.deepEqual(old.events,history.events);
      assert.equal(old.at,history.at);
      assert.equal(old.temperature,history.temperature);
      assert.deepEqual(old.run.data,history.run.data);
      assert.deepEqual(old.log,history.log);
    }
    """)


def test_room_air_changes_the_thermal_limit_and_only_the_selected_sweat_model():
    run("""
    const d=H.initial({person});
    const bike={kind:"ergometer",amount:100,rpm:75,duration:20};
    const still=H.climate(d,28,65,0.1), breeze=H.climate(still,28,65,2);
    assert.equal(still.air,0.1);
    assert.equal(still.run,d.run);
    assert.equal(still.at,0);
    const low=H.cooling(still,bike),hi=H.cooling(breeze,bike);
    assert(low.required>low.capacity&&hi.required<hi.capacity);
    assert(low.capacity<hi.capacity);
    const dry=H.cooling(H.climate(still,28,35,2),bike);
    assert(dry.capacity>hi.capacity);
    assert(H.cooling(breeze).required<hi.required);
    const a=place(still,"bike",bike), b=place(breeze,"bike",bike);
    assert.deepEqual(a.run.data.sweat,b.run.data.sweat);
    assert.equal(a.run.data.ceiling[0],low.capacity);
    assert.equal(b.run.data.evap[19],hi.required);
    assert.equal(b.run.data.ceiling[20],H.cooling(d).capacity);
    const active=H.sweatModel(b,true);
    assert.deepEqual(active,place(H.sweatModel(breeze,true),"bike",bike));
    assert.deepEqual(H.sweatModel(active,false),b);
    assert.equal(active.person.thermalSweat,true);
    assert(!d.person.thermalSweat);
    const hot=H.sweatModel(a,true);
    assert(H.value(hot,"sweat")>H.value(active,"sweat"));
    assert(H.value(hot,"water")<H.value(active,"water"));
    assert.equal(hot.run.flags.includes("sweatCap"),true);
    assert.throws(()=>H.climate(d,28,NaN,1),/humidity/);
    assert.throws(()=>H.climate(d,28,0,0),/air/);
    assert.throws(()=>H.climate(d,28,Infinity,2),/humidity/);
    assert.throws(()=>H.climate(d,28,50,4.1),/air/);
    assert.throws(()=>H.cooling(d,{kind:"void"}),/location/);
    assert.throws(()=>H.sweatModel(d,1),/thermalSweat/);
    """)


def test_air_conditions_follow_accepted_minutes_prefixes_and_legacy_files():
    run("""
    for(const k of ["home_player","home_archive"])require("./hwm_"+k);
    const {HomeArchive:L,HomePlayer:P}=HWMStudio;
    const saved=day=>L.dump({day,player:P.initial(),lights:"on"});
    const initial=H.initial({person});
    const ordinary=H.wait(H.climate(initial,29),5);
    const legacy=JSON.parse(saved(ordinary));
    assert.equal(legacy.format,"hwm.home/1");
    assert.deepEqual(legacy.visits,[["wait",5,29,null,null]]);
    assert(!("air" in legacy)&&!("humidity" in legacy));
    assert.deepEqual(L.load(JSON.stringify(legacy)).day,ordinary);
    const humid=H.climate(ordinary,22,67,1);
    assert(H.exposed(humid));
    const here=H.wait(humid,5);
    assert.equal(here.events[1].humidity,67);
    assert.equal(here.events[1].air,undefined);
    const still=H.wait(here,5);
    assert.equal(still.events[1].duration,10);
    const draft=H.climate(still,22,67,1.8);
    const cycle=place(draft,"bike",{kind:"ergometer",amount:100,duration:30});
    const row=cycle.log.at(-1);
    assert.throws(()=>H.until(still,row,5),/duration/);
    const short=H.until(draft,row,5);
    assert.equal(short.at,20);
    assert.equal(short.events.find(e=>e.air===1.8).duration,5);
    const orig=H.wait(H.climate(short,22,50,1),2);
    assert.deepEqual(H.through(orig,1),here);
    assert.deepEqual(H.through(orig,3),short);
    assert.deepEqual(H.through(orig,4),orig);
    assert.equal(orig.events.length,4);
    const walk=H.walk(H.climate(orig,22,0,0.1),75);
    const long=place(H.climate(walk,22,100,4),"bed",{kind:"asleep",duration:680});
    for(const day of [humid,still,draft,short,orig,walk,long,H.sweatModel(long,true)]){
        const text=saved(day);
        const data=JSON.parse(text);
        assert.equal(data.format,"hwm.home/2");
        assert(data.visits.every(x=>x.length===7));
        assert.equal(data.humidity,day.humidity);
        assert.equal(data.air,day.air);
        assert.deepEqual(L.load(text).day,day);
        assert.equal(L.dump(L.load(text)),text);
    }
    const file=JSON.parse(saved(orig));
    for(const wrong of [
        a=>a.air=0,a=>a.humidity=-1,a=>a.air="1",a=>delete a.humidity,
        a=>a.visits[2][5]=101,a=>a.visits[1][6]=null,
        a=>a.format="hwm.home/1",a=>a.visits[0].splice(5),
        a=>a.visits[0].push(0),a=>a.visits[0][5]="71"
    ]){
        const changed=structuredClone(file);
        wrong(changed);
        assert.throws(()=>L.load(JSON.stringify(changed)),/homeFile/);
    }
    """)


def test_home_wall_controls_are_pickable_in_3d_and_render_independently_of_body_time():
    run("""
    for (const k of ["math","home_mesh","home_room","home_player","home_render","home_screen"])
      require("./hwm_"+k);
    const {HomeRender:R,HomePlayer:P,HomeScreen:B,HomeMesh:Mesh,HomeRoom:Room}=HWMStudio;
    const screens=Room.build().filter(p=>p.m===Mesh.Mat.display&&p.layer===1);
    assert.equal(screens.length,2);
    const eye=P.initial();
    P.turn(eye,-0.852,-0.308);
    const view=R.camera(1440,900,eye);
    const fromBehind=R.camera(1440,900,{...eye,p:[3.7,-1.21],yaw:-Math.PI/2,pitch:0});
    const plan=R.camera(1440,900,{...eye,plan:true});
    for(const patch of screens){
      const point=patch.points.slice(0,3).map((v,i)=>(v+patch.points[18+i])/2);
      const click=(v,flat=false)=>P.pick(v,...v.project(point).slice(0,2),flat)?.id;
      assert.equal(click(view),'climate');
      assert.notEqual(click(fromBehind),'climate');
      assert.notEqual(click(plan,true),'climate');
      assert.equal(patch.points[3],1);
    }
    const mounted=M.cooling.dial;
    const below=view.project([-4.781,0.68,mounted.z]);
    assert.notEqual(P.pick(view,below[0],below[1],false)?.id,"climate");
    const draw=scene=>{
      const labels=[];
      const ctx=new Proxy({},{get:(_,key)=>(text)=>{if(key==='fillText')labels.push(text);}});
      B.wall({getContext:()=>ctx},scene);
      return labels;
    };
    const x=draw({temperature:28.5,humidity:51,air:2,lights:"off"});
    assert(x.filter(t=>t==="28.5°").length===2);
    assert(x.includes("51%")&&x.includes("2.0")&&x.includes("LIGHTS   OFF"));
    assert.deepEqual(draw({at:0}),draw({at:300,minute:1210}));
    assert.notDeepEqual(draw({at:0}),draw({at:0,air:3}));
    """)


def test_idle_clock_counts_only_complete_foreground_minutes_and_never_catches_up():
    run("""
    require('./hwm_home_clock');
    const C=HWMStudio.HomeClock;
    const state=C.counter();
    assert(!state.pulse(0,true));
    assert(!state.pulse(300000,true));
    assert.throws(()=>state.set(500),/time/);
    for(const rate of C.speeds.filter(Boolean)){
      state.clear();
      state.set(rate);
      let t=0,minutes=0;
      const count=()=>minutes+=Number(state.pulse(t,true));
      count();
      while(t<60000/rate){t+=100; count();}
      assert.equal(minutes,1);
      assert.equal(state.fraction,0);
    }
    state.clear();
    state.set(60);
    state.pulse(10,true);
    state.pulse(260,true);
    assert.equal(state.seconds,.25);
    assert.equal(state.fraction,.25);
    assert(!state.pulse(311,false));
    assert(!state.pulse(301000,true));
    assert(!state.pulse(302001,true));
    assert.equal(state.seconds,0);
    state.gap();
    assert(!state.pulse(302110,true));
    state.set(0);
    assert(!state.pulse(302880,true));
    assert.equal(state.fraction,.25);
    state.set(30);
    state.pulse(303120,true);
    assert(!state.pulse(304120,true));
    assert.equal(state.fraction,.75);
    assert(state.pulse(304620,true));
    assert.equal(state.seconds,.5);
    assert.equal(state.fraction,0);
    """)


def test_ordinary_time_at_rest_keeps_one_wait_and_does_not_overwrite_a_walk():
    run("""
    for(const n of ['clock','player','archive'])require('./hwm_home_'+n);
    const {HomeClock:C,HomeArchive:L,HomePlayer:P}=HWMStudio;
    const d=H.sweatModel(H.climate(H.initial({person}),28,70,1.6),true);
    const water=place(d,'sink',{kind:'water',amount:320,duration:2});
    let chunk=C.extend(water);
    for(let i=1;i<18;i++)chunk=C.extend(chunk.end,chunk);
    assert.equal(chunk.base,water);
    assert.deepEqual(chunk.end,H.wait(water,18));
    assert.equal(chunk.end.log.length,2);
    const walked=H.walk(chunk.end,62);
    const waiting=C.extend(walked,chunk);
    assert.equal(waiting.base,walked);
    assert.equal(waiting.end.pending,62);
    const step=H.walk(waiting.end,13);
    assert.equal(step.at,water.at+20);
    assert.equal(step.log.at(-1).id,'walk');
    const changed=H.climate(step,22,50,1);
    const next=C.extend(changed,waiting);
    assert.equal(next.base,changed);
    assert.deepEqual(next.end,H.wait(changed,1));
    const raw=L.dump({day:next.end,player:P.initial(),lights:'auto'});
    assert.deepEqual(L.load(raw).day,next.end);
    const block=H.wait(next.end,240);
    assert.deepEqual(C.extend(block,{base:next.end,end:block,minutes:240}),C.extend(block));
    const late=H.initial({person,at:1439});
    const last=C.extend(late);
    assert.equal(last.end.at,1440);
    assert.throws(()=>C.extend(last.end,last),/time/);
    assert.equal(late.at,1439);
    """)


def test_apartment_eyes_sleep_wrists_and_bicycle_grips_follow_body_coordinates():
    run("""
    for(const k of ['home_mesh','home_avatar','home_cup','home_kitchen','home_actor','home_player'])
      require('./hwm_'+k);
    const {HomeMesh:G,HomeAvatar:V,HomeActor:A,HomePlayer:P}=HWMStudio;
    const mesh=fn=>{ const m=G.create(); m.part(4,()=>fn(m)); return m.patches; };
    const vertices=p=>Array.from({length:p.points.length/6},(_,i)=>p.points.slice(6*i,6*i+6));
    for(const asleep of [false,true]){
      const head=mesh(m=>V.head(m,asleep));
      const eyes=head.filter(g=>g.m===G.Mat.iris);
      assert.equal(eyes.length,asleep?0:2);
      const {vertices:v}=G.arrays(eyes);
      if(!asleep){
        assert.equal(v[11],0);
        assert.equal(v[12],0);
        assert.equal(v.at(-2),1);
        assert.equal(v.at(-1),1);
      }
      for(const g of head)for(const p of vertices(g)){
        assert(p.every(Number.isFinite));
        assert(Math.abs(Math.hypot(...p.slice(3))-1)<1e-5);
      }
    }
    for(const k of [-1,1]){
      const hand=mesh(m=>V.hand(m,V.handle(k),k,'bar'));
      // HomeRoom.cycle has grips at height 1.196 to 1.255 m. Measure
      // distance to the inclined line, separately for each digit.
      for(const g of hand){
        const r=vertices(g).map(([x,y,z])=>Math.hypot(x-k*.25,
          (.23*(y-1.196)+.059*(z+3.208-2.661))/Math.hypot(.23,.059)));
        const nearest=Math.min(...r);
        assert(nearest>=.0279&&nearest<.029);
      }
      const first=mesh(m=>V.hand(m,[0,0,0],k));
      const turned=mesh(m=>m.group(1,2,3,Math.PI,()=>V.hand(m,[0,0,0],k)));
      // Each of the five digits has a curved plate and a free edge.
      assert.equal(first.filter(g=>g.m===G.Mat.nail).length,10);
      assert.deepEqual(mesh(m=>V.hand(m,[0,0,0],k)),first);
      assert(Math.abs(turned[0].points[0]+first[0].points[0]-1)<1e-6);
    }
    for(const id of ["desk","bed","sofa"]){
      const body=A.build({...P.initial(),plan:true,action:{id,phase:.5,kind:"wait"}});
      const nails=body.filter(g=>g.m===G.Mat.nail);
      assert.equal(nails.length,20);
      const [thumb,fingers]={desk:[.806,.816],bed:[.831,.846],sofa:[.659,.652]}[id];
      for(const [i,n] of nails.entries()){
        const y=i%10<2?thumb:fingers;
        for(const p of vertices(n))assert(Math.abs(p[1]-y)<.014);
      }
    }
    """)


def test_light_occluders_are_anchored_to_the_current_pose_at_both_detail_levels():
    run("""
    for(const k of ["home_mesh","home_cup","home_kitchen","home_avatar","home_actor","home_player"])
      require("./hwm_"+k);
    const {HomeMesh:G,HomeActor:A,HomePlayer:P}=HWMStudio;
    const occlusion=new Float32Array(96);
    for(const [id,kind] of [["table","meal"],["bike","ergometer"],["bed","asleep"],
      ["desk","stress"],["sink","water"],["sofa","rest"],[null,null]]){
      const input={...P.initial(),walking:!id,plan:true,occlusion,
        action:id?{id,kind,phase:.51,foods:['rice']}:null};
      const exact=G.arrays(A.build(input));
      const full=occlusion.slice();
      assert(occlusion.every(Number.isFinite));
      const count=kind==="asleep"?6:12;
      for(let i=0;i<count*8;i+=4){
        assert(occlusion[i+3]>0 && occlusion[i+3]<.23);
        assert(occlusion[i+1]>0 && occlusion[i+1]<2);
      }
      assert(occlusion.slice(count*8).every(x=>x===0));
      const face=A.floorPose(input).center;
      assert(Math.hypot(full[0]-face[0],full[2]-face[1])<.12);
      const moving=G.arrays(A.build({...input,coarse:true}));
      assert.deepEqual(occlusion,full);
      assert(moving.vertices.every(Number.isFinite));
      assert(moving.indices.every(i=>i<moving.vertices.length/13));
      assert(moving.indices.length<exact.indices.length);
      if(!id)assert(moving.indices.length<exact.indices.length*.42);
    }
    """)


def test_fridge_shelves_have_separate_hit_targets_at_phone_and_desktop_aspects():
    run("""
    for (const key of ['math','home_mesh','home_cup','home_kitchen','home_render','home_pantry','home_player'])
      require('./hwm_'+key);
    const {HomePantry:B,HomeMesh:G,HomePlayer:P,HomeRender:R}=HWMStudio;
    assert.deepEqual(B.items.map(x=>x.id).sort(),[...F.labels,'water'].sort());
    for(const patches of [B.cabinet(), B.doors(0), B.doors(.51), B.doors(1)]){
      const {vertices,indices}=G.arrays(patches);
      assert(vertices.every(Number.isFinite));
      assert(indices.length>30000&&indices.every(i=>i<vertices.length/13));
      assert(patches.every(g=>g.layer===6));
    }
    const player=P.initial();
    for(const [w,h] of [[320,270],[500,978],[400,760],[1240,720],[1250,382]]){
      const view=R.camera(w,h,{...player,cabinet:1});
      const boxes=B.targets(view);
      assert.equal(boxes.length,B.items.length);
      for(const [i,{id,x,y,width,height}] of boxes.entries()){
        const item=B.items[i];
        assert.equal(id,item.id);
        const [u,v]=view.project([item.x,item.y+.058,item.z]);
        assert(x<=u&&u<=x+width&&y<=v&&v<=y+height);
        assert(x>=0&&x+width<=w&&y>=0&&y+height<=h);
        assert(width>=32&&height>=44);
        for(const b of boxes.slice(0,i)){
          const dx=Math.min(x+width,b.x+b.width)-Math.max(x,b.x);
          const dy=Math.min(y+height,b.y+b.height)-Math.max(y,b.y);
          assert(dx<.001||dy<.001);
        }
      }
    }
    """)


def test_pantry_selection_reuses_public_food_facts_and_a_single_meal_event():
    run("""
    require('./hwm_home_pantry');
    const {createPlate}=HWMStudio.HomePantry;
    const plate=createPlate();
    assert.throws(()=>plate.entries(),/plateEmpty/);
    assert.throws(()=>plate.select('water'),/food/);
    plate.select('gimbap');
    plate.select('egg'); plate.amount(2);
    plate.select('milk');
    plate.select('juice',true);
    plate.select('egg');
    assert.equal(plate.size,3);
    assert.equal(plate.count,2);
    const items=plate.entries();
    assert.deepEqual(items,[F.entry("gimbap"),F.entry("egg",2),F.entry("juice")]);
    const f=F.total(items);
    assert.deepEqual([f.weight,f.kcal,f.sodium,f.duration],[530,539,838,25]);
    assert.equal(f.numeric.sugars,13.9);
    assert.equal(f.numeric.amount,66.3);
    const a=H.initial({person});
    const event={kind:"meal",...F.meal(items,18)};
    const fridge=place(a,"fridge",event);
    const table=place(a,"table",event);
    assert.equal(fridge.events.length,1);
    assert.deepEqual(table.events,fridge.events);
    assert.deepEqual(table.run.data,fridge.run.data);
    const half=H.until(a,fridge.log[0],9);
    assert.equal(half.at,9);
    assert.equal(half.events.length,1);
    assert.deepEqual(half.events[0].offer.items,items);
    assert.deepEqual(half.run.data.glucose.slice(0,10),fridge.run.data.glucose.slice(0,10));
    for(const invalid of [NaN,0,.05,20.2,Infinity]){
      plate.amount(invalid);
      assert.throws(()=>plate.entries(),/platePortion/);
    }
    plate.drop('egg');
    assert.equal(plate.size,2);
    plate.select('');
    plate.select('pie');
    plate.amount(12);
    assert.equal(F.total(plate.entries()).missing.includes('moisture'),true);
    assert.equal(plate.entries().at(-1).grams,468);
    plate.amount(1);
    for(const id of F.labels)if(plate.size<F.limit)plate.select(id);
    const full=plate.entries();
    const extra=F.labels.find(id=>full.every(x=>x.id!==id));
    assert.throws(()=>plate.select(extra),/plateLimit/);
    assert.deepEqual(plate.entries(),full);
    plate.select(extra,true);
    assert.equal(plate.entries().length,F.limit);
    assert.equal(plate.entries().at(-1).id,extra);
    """)


def test_dinner_service_uses_the_same_footsteps_and_both_palms_hold_the_level_tray():
    run("""
    for (const n of ['math','home_mesh','home_cup','home_kitchen','home_pantry','home_tray','home_avatar',
      'home_actor','home_player','home_archive','home_room','home_follow','home_render'])require('./hwm_'+n);
    const {HomePlayer:P,HomeMesh:G,HomeActor:A,HomeTray:T,HomeArchive:Save}=HWMStudio;
    const start={...P.initial(),p:at('fridge')};
    assert(!P.go(start,'table',null,at('bed')));
    assert(P.go(start,'table',null,T.approach));
    const full=F.labels.slice(0,8);
    const before=H.initial({person,start:700});
    let d=before;
    for(let i=0;i<300;i++){
      const {m,arrived}=P.step(start,.04);
      d=H.walk(d,m);
      if(arrived)break;
    }
    assert(M.reachable(start.p,'table'));
    assert(M.dist(T.approach,start.p)<1e-6);
    assert.equal(d.at,0);
    assert.equal(d.events.length,0);
    assert(Math.abs(d.metres-M.dist(at('fridge'),T.approach))<1e-6);
    const plated=H.use(d,start.p,'table',{kind:'meal',...F.meal([F.entry('egg',2),F.entry('gimbap')])});
    const saved=Save.dump({day:plated,player:start,lights:'auto'});
    const replay=Save.load(saved).day;
    assert.equal(replay.events.length,1);
    assert.equal(replay.events[0].amount,47.3);
    assert.deepEqual(replay.run.data.glucose,plated.run.data.glucose);
    const carry={...start,heading:0,walking:true,p:[0,0],tray:full};
    for(let k=1;k<=8;k++){
      const slots=T.layout(full.slice(0,k));
      for(const [i,s] of slots.entries()){
        const r=s.scale*s.diameter/2;
        assert(Math.abs(s.x)+r<.222&&Math.abs(s.z)+r<.14);
        for(const other of slots.slice(0,i))assert(Math.hypot(s.x-other.x,s.z-other.z)>r+other.scale*other.diameter/2);
      }
    }
    const rig=HWMStudio.HomeFollow.create(HWMStudio.HomeRoom.build());
    for (const phase of [0,1.41,2.11,4.33]){
      const frame=T.pose(phase,true);
      const occlusion=new Float32Array(96);
      const shades=new Float32Array(32);
      const visible={...carry,plan:true,phase,occlusion,shades};
      const patches=A.build(visible);
      T.layout(full).forEach((s,i)=>{
        assert(Math.abs(shades[4*i]-s.x-frame.base[0])<1e-6);
        assert(Math.abs(shades[4*i+1]-.018-frame.base[1])<1e-6);
        assert(Math.abs(shades[4*i+2]-s.z-frame.base[2])<1e-6);
        assert(Math.abs(shades[4*i+3]-.5*s.diameter*s.scale)<1e-6);
      });
      for(const side of [-1,1]){
        const i=side>0?40:32;
        const pos=frame.wrist(side);
        for(let k=0;k<3;k++)assert(Math.abs(occlusion[i+k]-pos[k])<.00001);
        const offset=side>0?72:64;
        const elbow=occlusion.slice(offset,offset+3);
        assert(Math.abs(Math.hypot(...G.sub(elbow,pos))-.261)<.001);
      }
      const tray=patches.find(g=>g.color===0x516d69);
      assert(tray&&tray.layer===4);
      const first=A.build({...visible,occlusion:null,plan:false,yaw:0});
      assert.deepEqual(first.find(g=>g.color===tray.color).points,tray.points);
      for(const body of [patches,first]){
        const {vertices,indices}=G.arrays(body);
        assert(vertices.every(Number.isFinite)&&indices.every(i=>i<vertices.length/13));
      }
      const track={...visible,p:[-1.41,1.38],target:'table',heading:-.3,follow:true,plan:false};
      for(const aspect of [.52,1.68]){
        const view=rig.frame(aspect,track);
        assert(view.body&&view.distance>.58);
        assert(view.eye.every(Number.isFinite));
        const hold=rig.frame(aspect,{...track,orbit:{tilt:.2,azimuth:.27,zoom:1.1}});
        assert(hold.body&&hold.eye.every(Number.isFinite));
      }
    }
    """)


def test_weather_only_changes_light_and_restores_the_same_indoor_history():
    run("""
    for(const name of ['home_player','home_archive','home_intent','math','home_mesh','home_render'])
      require('./hwm_'+name);
    const {HomeArchive:A,HomeIntent:I,HomePlayer:P,HomeRender:R}=HWMStudio;
    for (const [s,k] of [['비 오게 해 줘','rain'],['창밖에 눈 내려 줘','snow'],
       ['Make it rain!','rain'],['Let it snow','snow'],['흐리게 바꿔 줘','cloudy'],
       ['날씨 맑게 해줘','clear'],['Make it cloudy','cloudy'],['Clear skies','clear']])
      assert.equal(I.weather(s),k);
    for (const s of ['비빔밥을 먹자','눈을 감고 잠자기','눈','make it rain and drink water'])
      assert.equal(I.weather(s),null);
    const plain=H.initial({person});
    const day=H.wait(H.climate(place(plain,'sink',{kind:'water',duration:1,amount:230}),28,65,2.5),4);
    const active={day,player:P.initial(),lights:'on'};
    const normal=A.dump(active);
    assert.equal(A.load(normal).sky,'clear');
    assert.equal(JSON.parse(normal).format,'hwm.home/2');
    assert.equal(A.dump({...active,sky:'clear'}),normal);
    for(const sky of M.skies.slice(1)) {
       const text=A.dump({...active,sky}),copy=A.load(text);
       assert.equal(JSON.parse(text).format,'hwm.home/3');
       assert.equal(copy.sky,sky);
       assert.equal(A.dump(copy),text);
       assert.equal(A.dump({...copy,sky:'clear'}),normal);
       assert.deepEqual(copy.day.run.data,day.run.data);
       for (const lamp of ['auto','on','off']) {
          const [daylight,sun,light]=R.lighting(720,lamp,sky);
          assert.equal(daylight,1);assert.equal(sun,0);assert(light<=1&&light>0);
          assert(R.lighting(720,lamp,'clear')[1]>.9);
       }
       const wrong=JSON.parse(text);
       wrong.format='hwm.home/2';
       assert.throws(()=>A.load(JSON.stringify(wrong)),/homeFile/);
       assert.throws(()=>A.load(text.replace('"'+sky+'"','"glare"')),/homeFile/);
    }
    assert.throws(()=>A.dump({...active,sky:[]}),/homeFile/);
    """)


def test_window_motion_hands_over_the_handle_without_stretching_or_popping():
    run("""
    for(const m of ['mesh','avatar','player','actor','reach','kitchen','cup','tray'])require('./hwm_home_'+m);
    const {HomeMesh:B,HomeReach:R,HomeActor:A,HomePlayer:P,HomeAvatar:V}=HWMStudio;
    const s={...P.initial(),p:at('window'),heading:0,plan:true,coarse:true};
    const {origin,travel,track,y,pull}=M.sash;
    const dt=1/40, span=R.duration(0,100);
    const length=(a,b)=>Math.hypot(...B.sub(a,b));
    let prev,prior=0,both=0,n=0;
    const soles=A.soles(A.floorPose(s));
    for(let j=0;j<=Math.ceil(span/dt);j++){
      const t=j*dt,reach=R.frame(0,100,t);
      assert(reach.opening>=prior&&reach.opening<=100);
      const moving=reach.opening>prior;
      prior=reach.opening;
      const reverse=R.frame(100,0,span-t);
      assert(Math.abs(reverse.opening-prior)<1e-8);
      const occ=new Float32Array(96);
      const next={...s,reach,occlusion:occ};
      assert.deepEqual(A.soles(A.floorPose(next)),soles);
      const parts=A.build(next);
      assert.equal(parts.filter(p=>p.m===B.Mat.sleeve).length,2);
      let held=0;
      const wrists=[];
      for(const k of [-1,1]){
        const i=(k===1?7:6)*8;
        const shoulder=Array.from(occ.slice(i,i+3)),elbow=Array.from(occ.slice(i+4,i+7));
        const wrist=Array.from(occ.slice(i+20,i+23));
        assert(Math.abs(length(shoulder,elbow)-.28)<1e-6);
        assert(Math.abs(length(elbow,wrist)-.261)<1e-6);
        wrists.push(elbow,wrist);
        // A closed palm has a fixed radial offset independent of viewing angle.
        const handle=[origin+travel*prior/100,y-k*.05,track+pull];
        if(Math.abs(length(wrist,handle)-Math.hypot(...R.wrist))<1e-6)held++;
      }
      if(moving)assert(held>=1);
      if(held===2)both++;
      if(prev)wrists.forEach((q,i)=>assert(length(q,prev[i])<dt*2.5));
      prev=wrists;n++;
    }
    assert.equal(prior,100);assert(both>0&&n>100);
    // Check the actual mesh in torso coordinates across the full track,
    // including approach, finger curl and the two overlapping grips.
    const spot=at('window');
    let fingers=0;
    for(const n of [0,19,36,42,50,55,59,68,83,100])for(const side of [-1,1])
    for(let j=1;j<=24;j++){
      const p=R.pose(n,j/24);
      const q=B.apply([.168*side,.45,0],B.basis(0,p.bend,-p.lean));
      const shoulder=B.add([0,.99686,0],q);
      const dx=side*.231;
      const upper=Math.sqrt(.28**2-(dx-shoulder[0])**2);
      const rest=[dx,shoulder[1]-upper*Math.cos(.15)-.261*Math.cos(.449),
                     shoulder[2]+upper*Math.sin(.15)-.261*Math.sin(.449)];
      const grip=R.arm(p,shoulder,rest,side);
      if(!grip)continue;
      const m=B.create();V.pull(m,side,grip);
      let gap=1;
      for(const {points:v} of m.patches)for(let i=0;i<v.length;i+=6){
        const dx=v[i]+spot[0]-origin-travel*n/100,dy=v[i+1]-y,dz=v[i+2]+spot[1]-track-pull;
        assert(dz>-.117);
        if(Math.abs(dx)<.022&&Math.abs(dy)<.183)assert(dz>-.066);
        if(Math.abs(dy)<.16)gap=Math.min(gap,Math.hypot(dx,dz)-.014);
        if(dz<0)assert(Math.hypot(Math.abs(dy)-.126,dx,Math.max(0,-dz-.07))>.014);
        fingers++;
      }
      assert(gap>0);
      if(grip.close===1)assert(gap<.0005);
    }
    assert(fingers>300000);
    """)


def test_window_handle_tracks_pointer_rays_across_aspects_zoom_and_oblique_views():
    run("""
    for(const k of ['math','home_mesh','home_player','home_render'])require('./hwm_'+k);
    const {HomePlayer:P,HomeRender:R}=HWMStudio;
    const {origin,travel,y,track,pull}=M.sash;
    const handle=(n,dx=0,dy=0)=>[origin+n*travel/100+dx,y+dy,track+pull];
    const s=P.initial();s.p=at("window");
    [s.yaw,s.pitch]=P.aim(s,'window');
    for(const [w,h] of [[1440,900],[768,1024],[320,568],[390,844],[360,888],[568,320]]){
      const parked=R.camera(w,h,{...s,opening:0});
      assert(M.free([parked.eye[0],parked.eye[2]],.1));
      for(const n of [0,25,51,82,100]){
        const view=R.camera(w,h,{...s,opening:n});
        // Moving the handle cannot change the aiming ray on its own.
        assert.deepEqual(parked.vp,view.vp);
        const [x,z]=view.project(handle(n));
        assert(x>22&&x<w-22&&z>50&&z<h-50);
        assert.equal(P.pick(view,x,z,false)?.id,'window');
        assert.equal(P.grip(view,x,z,n).value,n);
        const [u,v]=view.project(handle(n,-.083,.21));
        assert.equal(P.grip(view,u,v,n),null);
        assert(P.grip(view,u,v,n,true));
      }
    }
    for(const yaw of [-.17,0,.21])for(const zoom of [.82,1,1.54]){
      const v=R.camera(800,720,{...s,opening:15,yaw,zoom});
      for(const dx of [-.03,0,.035]){
        const [x,z]=v.project(handle(15,dx,.078));
        const held=P.grip(v,x,z,15);
        assert(held);
        for(const [to,want] of [[-30,0],[1,0],[9,9],[50,50],[97,97],[99,100],[130,100]]){
          const [u,t]=v.project(handle(to,dx,-.09));
          assert.equal(P.pull(v,u,t,held),want);
        }
        const back=R.camera(800,720,{...s,yaw:Math.PI});
        assert.equal(P.grip(back,400,360,15),null);
        assert.equal(P.pull(back,400,360,held),15);
      }
    }
    """)


def test_garment_reproduces_run_fit_and_cannot_create_water():
    run("""
    for (const m of ['garment_data','home_garment']) require('./hwm_'+m);
    const {HomeGarment:G}=HWMStudio;
    const near=(a,b,tol=1e-7)=>assert(Math.abs(a-b)<tol,[a,b]);
    const chamber={temperature:27.2,humidity:49.7,air:1.5};
    const still={temperature:20,humidity:65,air:0};
    const wet={temperature:36,humidity:100,air:1.5};
    const expected={
      cotton:[15.4786895,40.9190603,64.3658734,83.6648537,99.0314265],
      polyester:[5.9244127,15.5251888,24.6016972,32.4814415,39.1922217],
    };
    const sum=arr=>arr.reduce((a,n)=>a+n,0);
    near(sum(G.areas),.873);
    assert.equal(G.sites.length,15);
    for(const [name,fit] of Object.entries(G.fabrics)){
      const c=G.coefficients(fit,chamber),w=G.coefficients(fit,wet);
      const check=r=>{
        near(r.retained,sum(r.density.map((x,i)=>x*G.areas[i])));
        assert(r.density.every(x=>x>=0&&x<=fit.cap));
        near(r.input,r.retained+r.outside+r.evaporated+r.overflow);
        assert(Math.min(r.retained,r.outside,r.evaporated,r.overflow)>=0);
        assert(r.drive>=0&&r.drive<=1);
      };
      let point=G.dry();
      assert.throws(()=>G.step(point,-1,c),RangeError);
      for(let t=1;t<=50;t++){
        point=G.step(point,21.66,c);
        check(point);
        if(t%10===0)near(point.retained,expected[name][t/10-1]);
      }
      near(point.input,1083);
      near(point.overflow,0);
      assert.equal(G.sites[point.density.indexOf(Math.max(...point.density))],
                   name==='cotton'?'mid_back_centre':'collar');
      const {retained}=point,stillAir=G.coefficients(fit,still);
      near(Math.exp(-fit.t95*G.drying(fit,still)),.05);
      for(let t=1;t<=100;t++) {
        point=G.step(point,0,stillAir);
        check(point);
        near(point.retained,retained*.05**(t/fit.t95));
      }
      near(G.step(point,0,w).retained,point.retained);
      const fast=G.coefficients(fit,{...still,air:1});
      assert(G.step(point,0,fast).retained<G.step(point,0,stillAir).retained);
      const damp=G.coefficients(fit,{...still,humidity:88});
      assert(G.step(point,0,damp).retained>G.step(point,0,stillAir).retained);
      for(let i=0;i<300;i++){
        point=G.step(point,47,w);
        check(point);
      }
      near(point.retained,fit.cap*.873);
      assert(point.overflow>0);
      for(let t=0;t<1440;t++){
        const cf=G.coefficients(fit,{temperature:20+(t%17),humidity:t%101,air:(t%31)/10});
        point=G.step(point,(t%177)/5,cf);
        check(point);
      }
    }
    """)


def test_shirt_seek_replay_climate_and_export_use_one_unchanged_sweat_history():
    run("""
    for (const m of ['garment_data','home_garment']) require('./hwm_'+m);
    const {HomeGarment:G}=HWMStudio;
    const near=(a,b,tol=1e-7)=>assert(Math.abs(a-b)<tol,[a,b]);
    const ride={kind:'ergometer',amount:100,rpm:74,duration:30};
    const first=place(H.initial(),'bike',ride);
    const start=H.initial({...first, events:first.events});
    assert(start.run.data.sweat[30]>0);
    assert.equal(G.read(start).input,0);
    assert.equal(G.pattern(start),null);
    assert.equal(G.read(start,'cotton',29),null);
    const hot=H.climate(start,31,71,0.3);
    const middle=place(hot,'bike',ride);
    const end=H.wait(H.climate(middle,22,40,1.5),20);
    const before=JSON.stringify(end);
    const replay=H.through(end,1);
    const part=H.until(hot,middle.log[0],12);
    for(const name of Object.keys(G.fabrics)){
      assert.equal(G.read(end,name,81),null);
      assert.equal(G.read(end,name,42.2),null);
      for(const t of [41,80,58,72,30,60,42,79,32]){
        const snapshot={...end,at:t};
        const s=G.read(snapshot,name);
        assert.deepEqual(s,G.read(replay,name,t));
        near(s.input,end.run.data.sweat[t]-end.run.data.sweat[30]);
        if(t===30)continue;
        const v=G.pattern(snapshot,name);
        assert.equal(v.length,16);
        for(let i=0;i<15;i++)near(v[i],s.density[i]/G.fabrics[name].cap);
      }
      assert.deepEqual(G.read(part,name),G.read(end,name,42));
      assert.deepEqual(G.read(end,name,60),G.read(middle,name));
      assert.deepEqual(G.read(H.climate(middle,25,25,2),name),G.read(middle,name));
      assert(G.read(middle,name).retained>G.read(end,name).retained);
    }
    assert(G.read(middle).retained>G.read(middle,'polyester').retained);
    assert.notEqual(G.read(H.sweatModel(end,true)).input,G.read(end).input);
    assert.equal(JSON.stringify(end),before);
    (async()=>{
      const rows=(await G.csv({...end,at:42}).text()).trim().split('\\r\\n').map(r=>r.split(','));
      assert.equal(rows.length,27);
      assert.equal(rows[0].length,23);
      assert.equal(rows[0][18],'mid_back_centre_g_m2');
      for(let i=1;i<rows.length;i++) {
        const [t,clock,name,q,w,e,b,u,...local]=rows[i];
        assert.equal(+clock,+t+end.start);
        assert.equal(name,i%2?'cotton':'polyester');
        const s=G.read(part,name,+t);
        near(+q,+w+ +e+ +b+ +u,4e-7);
        near(+w,s.retained);
        assert.equal(local.length,15);
        local.forEach((d,j)=>near(+d,s.density[j]));
      }
    })().catch(err=>{ console.error(err);process.exitCode=1 });
    """)


def test_garment_held_duration_results_and_browser_fit_are_reproducible():
    import sys

    subprocess.run(
        [sys.executable, "tools/evidence/garment.py", "--check"],
        cwd=ASSETS.parents[3],
        timeout=12,
        check=True,
    )


def test_home_outdoor_particle_mass_and_inspired_volume_are_conserved():
    run("""
    const A=HWMStudio.HomeAir,B=HWMStudio.HomeParticles;
    const near=(a,b,tol=1e-8)=>assert(Math.abs(a-b)<tol,[a,b]);
    const d=H.initial(),v=A.volume;
    near(B.initial,.42*15/.71);
    const r=B.rates(d);
    const stable=B.step(r,B.initial,15,8,8);
    near(stable.indoor,B.initial);
    near(stable.inspired,8/1000*B.initial);
    near(stable.filtered,0);
    const b=B.read(d);
    near(b.perBreath,b.indoor*d.run.data.tidal[0]/1000);
    near(b.perBreath*d.run.data.breaths[0],1000*b.rate);
    // One hour with the window shut must agree with the fixed reference
    // used in the independent forecast check, including non-equilibrium.
    let c=19;
    for(let i=0;i<60;i++)c=B.step(r,c,47,5,5).indoor;
    const eq=.42*47/.71;
    near(c,eq+(19-eq)*Math.exp(-.71));

    for(const [opening,maxAch,clean] of [[0,1,0],[30,3,250],[100,10,600]]) {
      const room=H.vent(d,opening,maxAch,120,clean);
      const f=B.rates(room);
      const one=B.step(f,5,120,7,92);
      const ach=.5+(maxAch-.5)*opening/100;
      const loss=ach+.21+clean/v;
      const equilibrium=(.5*.84+ach-.5)*120/loss;
      near(one.indoor,equilibrium+(5-equilibrium)*Math.exp(-loss/60));
      near(one.incoming-one.outgoing-one.filtered-one.surfaces,(one.indoor-5)*v,1e-7);
      let mass=0,avg=0;
      for(let j=0;j<5000;j++){
        const t=(j+.5)/5000;
        const inside=equilibrium+(5-equilibrium)*Math.exp(-t*loss/60);
        avg+=inside/5000;
        mass+=inside*(7+t*85)/5000000;
      }
      near(one.average,avg,1e-7);
      near(one.inspired,mass,1e-8);
    }
    for(const value of [-1,501,.1,NaN,{},'2023-01-01','toString','__proto__',null]) {
      assert.throws(()=>H.vent(d,0,3,value,0),/homeDust/);
    }
    for(const value of [-1,601,.5,'1',Infinity,null])assert.throws(()=>H.vent(d,0,3,1,value),/homeCadr/);
    """)


def test_home_outdoor_particle_history_follows_real_windows_and_tidal_volume():
    run("""
    const {HomeAir:A,HomeParticles:B,HomeOutdoor:O}=HWMStudio;
    const near=(a,b,tol=1e-9)=>assert(Math.abs(a-b)<tol,[a,b]);
    const base=H.initial({start:1438}),key='2021-12-07';
    const d=H.vent(base,0,3,key,0);
    assert.equal(B.read(d).date,key);
    near(B.read(d).outdoor,O[key].levels[23]);
    const active=place(d,'bike',{kind:'ergometer',amount:100,rpm:74,duration:30}),rest=H.wait(d,30);
    const room=B.read(active), still=B.read(rest);
    near(room.indoor,still.indoor);
    assert(room.inspired>still.inspired*2);
    assert.equal(B.read(active,1).date,key);
    assert.equal(B.read(active,2).date,'2021-12-08');
    near(B.read(active,2).outdoor,O[key].levels[24]);
    assert.equal(B.read(active,2).stations,O[key].stations[24]);
    assert.equal(B.read(active,31),null);
    const opened=H.vent(active,100,3,90,0);
    near(B.read(opened).indoor,room.indoor);
    near(B.read(opened).inspired,room.inspired);
    assert.equal(B.read(opened).outdoor,90);
    const preview=B.project(active,opened);
    const next=H.wait(opened,30),closed=H.wait(H.vent(active,0,3,90,0),30);
    const clean=H.wait(H.vent(opened,100,3,90,320),30);
    assert(B.read(clean).filtered>0);
    assert(B.read(clean).indoor<B.read(next).indoor);
    assert(B.read(closed).indoor<B.read(next).indoor);
    assert(A.read(closed).ppm>A.read(next).ppm);
    near(A.read(clean).ppm,A.read(next).ppm);
    assert.deepEqual(next.run.data,clean.run.data);
    assert.deepEqual(next.run.data,closed.run.data);
    assert.equal(preview.length,31);
    for(let i=0;i<=30;i++)for(const k of ['indoor','inspired','filtered']) {
      near(preview[i][k],B.read(next,30+i)[k]);
    }
    near(H.value(next,'roomPM'),B.read(next).indoor);
    near(H.value(next,'inspiredPM'),B.read(next).inspired);
    const before=H.through(clean,0);
    assert.deepEqual(B.read(before),room);
    assert.throws(()=>H.until(opened,clean.log.at(-1),12),/duration/);
    const partial=H.until(opened,next.log.at(-1),12);
    near(B.read(partial).inspired,preview[12].inspired);
    const late=H.initial({at:1438,start:1439});
    assert(B.fields(late,1437).every(x=>x===''));
    assert.equal(B.fields(late,1438).length,B.columns.length);
    assert.equal(B.read(late,1437),null);
    const last=H.wait(H.vent(late,0,3,key,0),2);
    assert.equal(B.read(last).outdoor,O[key].levels[47]);
    assert.equal(B.project(last).length,1);
    """)


def test_purifier_preview_matches_wait_with_the_window_and_history_frozen():
    run("""
    const {HomeParticles:B,HomeAir:A}=HWMStudio;
    const exercise=place(H.vent(H.initial({person,start:23*60+31}),47,4,'2021-12-07',225),
        'bike',{kind:'ergometer',duration:15,amount:95});
    const first=H.initial();
    for(const day of [first,H.vent(first,100,10,500),H.climate(exercise,35,80,.3),
        H.vent(exercise,0,2.5,0),H.initial({at:1439}),H.wait(H.initial({at:1439}),1)]){
      const raw=JSON.stringify(day);
      const study=B.comparison(day),n=Math.min(1440-day.at,30);
      assert.equal(study.n,n);
      assert.equal(study.limited,false);
      for(const cadr of [0,1,150,300,571,600]){
        const {selected,alternate,altCadr,setting}=study.preview(cadr);
        assert.deepEqual(setting,{...day,cadr});
        assert.equal(altCadr,cadr===0?300:0);
        assert.equal(selected.length,n+1);
        for(const [series,rate] of [[selected,cadr],[alternate,altCadr]]){
          const d=n?H.wait({...setting,cadr:rate},n):setting;
          const co2=A.read(d).ppm;
          assert.equal(co2,A.read(n?H.wait(day,n):day).ppm);
          for(let i=0;i<=n;i++){
            const actual=B.read(d,day.at+i),x=series[i];
            for(const key of ['indoor','outdoor','filtered','inspired'])
              assert(Math.abs(actual[key]-x[key])<1e-8,[i,key,x[key],actual[key]]);
          }
        }
        for(let i=1;i<=n;i++){
          assert(cadr?selected[i].indoor<alternate[i].indoor:selected[i].indoor>alternate[i].indoor);
          assert(cadr?selected[i].inspired<alternate[i].inspired:selected[i].inspired>alternate[i].inspired);
        }
        assert.throws(()=>study.preview(601),/homeCadr/);
      }
      assert.equal(JSON.stringify(day),raw);
    }
    let full=first;
    for(let i=0;i<D.maxEvents;i++)full=place(full,'sink',{kind:'water',amount:10});
    const last=B.comparison(H.climate(full,29));
    assert(last.limited);
    assert.equal(last.n,0);
    assert.equal(last.preview(600).selected.length,1);
    """)


def test_purifier_ray_dial_and_camera_use_metres_at_every_aspect_ratio():
    run("""
    for (const k of ['math','home_mesh','home_player','home_render','home_particle_view','home_screen'])
      require('./hwm_'+k);
    const {HomeRender:R,HomePlayer:P,HomeParticleView:V,HomeScreen:B}=HWMStudio;
    const c=M.cleaner,mid=[c.x,c.h,c.z],display=[c.x+c.face,c.level,c.z];
    assert(!M.free([c.x,c.z]));
    assert.equal(P.floorPick([c.x,c.z]).id,'purifier');
    const occluded=R.camera(1440,920,{p:[4,-1.2],yaw:-Math.PI/2,pitch:-.1});
    assert.notEqual(P.pick(occluded,...occluded.project(display).slice(0,2),false)?.id,'purifier');
    for(const [w,h] of [[1032,900],[320,270],[350,670],[1680,697],[524,316],[390,844]]){
      for(const shot of ['full','face','top']){
        const lens=V.lens(shot,w,h);
        const view=R.camera(w,h,lens);
        assert.equal(view.ownBody,false,[shot,w,h]);
        assert.deepEqual(view.eye,[lens.p[0],lens.height,lens.p[1]]);
        const goal=shot==='face' ? display : [c.x, shot==='top' ? .762 : .405, c.z];
        const [u,v]=view.project(goal);
        assert(Math.abs(u-w/2)<.003&&Math.abs(v-h/2)<.003,[shot,w,h,u,v]);
        const hit=p=>{
          const [x,y]=view.project(p);
          assert(x>=0&&x<=w&&y>=0&&y<=h,[shot,w,h,x,y]);
          return P.cleanerHit(view,x,y,shot);
        };
        if(shot!=='top')assert.equal(hit(display),shot==='full'?'face':'power');
        if(shot!=='face')assert.equal(hit(mid),shot==='full'?'top':'power');
        if(shot==='full'){
          assert.equal(P.pick(view,...view.project(display).slice(0,2),false)?.id,'purifier');
        }
        if(shot==='top'){
          for(let v=0;v<=600;v+=5){
            const a=c.start+c.span*v/600;
            assert.equal(hit([c.x+.125*Math.sin(a),c.h,c.z-.125*Math.cos(a)]),v);
          }
          assert.equal(hit([c.x+.205,c.h,c.z]),null);
        }
      }
    }
    const labels=[];
    const g=new Proxy({},{get:(_,k)=>(s)=>{if(k==='fillText')labels.push(s)}});
    B.wall({getContext:()=>g},{cleaner:{indoor:10.244,cadr:531,ahead:14}});
    for(const label of ['10.2','531','+14 min'])assert(labels.includes(label));
    """)


def test_saved_home_moves_only_a_pose_overlapping_the_new_purifier():
    run("""
    require('./hwm_home_player');require('./hwm_home_archive');
    const {HomeArchive:L,HomePlayer:P}=HWMStudio;
    const day=H.wait(H.initial({person}),3);
    const file=p=>L.dump({day,player:{...P.initial(),p},lights:'auto'});
    for(const p of [[-4.48,-.84],[-4.15,-.86],[-4.57,-1.19]]){
      const record=L.load(file(p));
      assert(record.relocated&&M.free(record.player.p));
      assert.equal(record.player.p[1],p[1]);
      assert.deepEqual(record.day.log,day.log);
      assert(!L.load(L.dump(record)).relocated);
    }
    const clean=file([-4.1,-2]);
    assert.equal(L.dump(L.load(clean)),clean);
    for(const p of [[-4.7,-.84],[-4.28,-.45],[3.09,-2.12],[5,3.7]])
      assert.throws(()=>L.load(file(p)),/homeFile/);
    """)


def test_particle_checkpoint_preserves_exposures_and_revalidates_source():
    run("""
    for(const n of ['player','archive'])require('./hwm_home_'+n);
    const {HomeParticles:B,HomeArchive:L,HomePlayer:P}=HWMStudio;
    const file=day=>L.dump({day,player:P.initial(),lights:'auto'});
    const d=H.initial();
    assert.equal(JSON.parse(file(d)).format,'hwm.home/1');
    const key='2018-10-13';
    const dirty=H.vent(H.wait(d,7),36,4,key,299);
    const cooked=H.wait(dirty,14);
    const later=H.vent(cooked,0,3,15,0);
    const raw=file(later);
    assert.equal(JSON.parse(raw).format,'hwm.home/8');
    const round=L.load(raw);
    assert.equal(L.dump(round),raw);
    for(let t=0;t<=later.at;t++)assert.deepEqual(B.read(round.day,t),B.read(later,t));
    for(const edit of [s=>s.ambient='10',s=>s.cadr=-1,s=>s.visits[0][9]='__proto__',
       s=>s.visits[1][9]='2018-10-15',s=>s.visits[0][10]=601,
       s=>s.visits[0].pop(),s=>s.format='hwm.home/7']){
       const a=JSON.parse(raw);edit(a);assert.throws(()=>L.load(JSON.stringify(a)),/homeFile/);
    }
    const first=place(dirty,'table',{kind:'meal',...F.meal([F.entry('pie',2)]),duration:10});
    const part=H.until(dirty,first.log.at(-1),4);
    const finish=place(H.vent(part,60,3,42,0),'table',H.resume(part,dirty.at));
    const final=L.load(file(finish)).day;
    assert.equal(final.log.at(-1).resumeAt,dirty.at);
    assert.deepEqual(B.read(final),B.read(finish));
    """)


def test_home_air_integrates_a_linear_source_tracks_exercise_and_preserves_the_past():
    run("""
    const A=HWMStudio.HomeAir;
    const near=(a,b,tol=1e-8)=>assert(Math.abs(a-b)<tol,[a,b]);
    near(A.volume,199.92);
    near(A.source(3.5,72,0),.2142);
    near(A.source(3.5,72,22),.2314520593);
    near(A.step(460,0,0,0),460);
    near(A.step(550,.2,.8,0),550+500/A.volume);
    near(A.step(520,0,0,3),420+100*Math.exp(-3/60));
    // Constant source with ventilation converges to the analytic steady state.
    let ppm=460;
    for(let i=0;i<120;i++)ppm=A.step(ppm,.25,.25,.4);
    const steady=420+.25*60000/(.4*A.volume);
    near(ppm,steady+(460-steady)*Math.exp(-.8));
    // Check the changing source against independent midpoint quadrature.
    for(const ach of [0,1e-8,.5,3,10]){
        const k=ach/60;
        let total=420+110*Math.exp(-k);
        for(let i=0;i<5000;i++){
          const x=(i+.5)/5000;
          total+=(.2+1.38*x)*Math.exp(-k*(1-x))*1000/A.volume/5000;
        }
        near(A.step(530,.2,1.58,ach),total,2e-8);
    }
    const d=H.initial(),ride={kind:'ergometer',amount:100,rpm:74,duration:30};
    const end=place(d,'bike',ride),opened=H.vent(end,100);
    near(A.read(end).ppm,636.603485,1e-5);
    assert(A.read(end).litres>6*A.read(d).litres);
    assert.equal(A.read(opened).ppm,A.read(end).ppm);
    const closed=H.wait(end,30),fresh=H.wait(opened,30);
    near(A.read(closed).ppm,625.39007,1e-4);
    near(A.read(fresh).ppm,488.11999,1e-4);
    assert.deepEqual(closed.run.data,fresh.run.data);
    assert.deepEqual(closed.events,fresh.events);
    assert.equal(A.read(fresh).ach,3);
    assert.equal(A.read(closed).ach,.5);
    const half=H.vent(end,50);
    near(A.exchange(half),1.75);
    const preview=A.project(end,half);
    const next=H.wait(half,30);
    assert.equal(preview.length,31);
    for(let t=0;t<=30;t++) near(preview[t],A.read(next,t+30).ppm);
    assert.equal(A.read(next,61),null);
    const interrupted=H.until(half,next.log.at(-1),14);
    near(A.read(interrupted).ppm,preview[14]);
    assert.throws(()=>H.until(end,next.log.at(-1),14),/duration/);
    const changing=H.wait(H.vent(H.climate(fresh,31,80,2.2),25,6),3);
    const past=H.through(changing,1);
    assert.equal(past.opening,100);
    assert.equal(past.temperature,22);
    near(A.read(past).ppm,A.read(fresh).ppm);
    near(A.read(changing,60).ppm,A.read(fresh).ppm);
    assert.deepEqual(A.fields(changing,60,changing.log[2]).slice(2),[25,'1.8750']);
    assert.deepEqual(A.fields(changing,30,changing.log[1]).slice(2),[100,'3.0000']);
    assert.equal(A.read(end).opening,0);
    assert.equal(A.read(changing,29).opening,0);
    assert.equal(A.read(changing,30).opening,100);
    assert.equal(A.read(changing,59).ach,3);
    assert.equal(A.read(changing,60).ach,1.875);
    assert.equal(A.read(changing,60.01),null);
    assert.deepEqual(A.fields(changing,30),A.fields(changing,30,changing.log[1]));
    const late=H.initial({at:1437});
    assert.deepEqual(A.fields(late,1436),['','','','']);
    assert.equal(A.read(late).ppm,460);
    assert.equal(A.project(late).length,4);
    assert.equal(A.project(H.wait(late,3)).length,1);
    """)


def test_home_window_archive_is_canonical_and_keeps_the_default_format():
    run("""
    for(const k of ['home_archive','home_player'])require('./hwm_'+k);
    const {HomeArchive:L,HomeAir:A,HomePlayer:P}=HWMStudio;
    const d=H.initial(),p=P.initial();
    for(const v of [-1,101,1.75,NaN,Infinity,'50',false])assert.throws(()=>H.vent(d,v),/window/);
    for(const v of [0,10.5,2.25,NaN,Infinity,'4',false])assert.throws(()=>H.vent(d,50,v),/window/);
    const raw=day=>L.dump({day,player:p,lights:'off'});
    const old=raw(H.wait(d,5));
    assert.equal(JSON.parse(old).format,'hwm.home/1');
    assert.equal(L.dump(L.load(old)),old);
    const prior=H.wait(H.vent(d,49,5.5),18);
    const day=H.vent(H.wait(H.vent(prior,100),3),0,3);
    const file=raw(day);
    const valid=JSON.parse(file);
    assert.equal(valid.format,'hwm.home/5');
    assert.equal(L.dump(L.load(file)),file);
    assert.equal(A.read(day).ppm,A.read(L.load(file).day).ppm);
    assert.deepEqual(L.load(file).day.log.map(e=>[e.opening,e.maxAch]),[[49,5.5],[100,5.5]]);
    for(const mutate of [
        x=>x.maxAch=11,x=>x.opening=101,x=>x.visits[0][8]=5.25,
        x=>x.visits[1][7]='42',x=>x.visits[1].pop(),
        x=>x.format='hwm.home/1',x=>x.co2=400,
    ]){const x=JSON.parse(file);mutate(x);assert.throws(()=>L.load(JSON.stringify(x)),/homeFile/)}
    """)


def test_home_reflections_clip_at_near_plane_and_through_open_doors():
    run("""
    for(const k of ['math','home_mesh','home_player','home_windows','home_render'])
      require('./hwm_'+k);
    const {HomeRender:R,HomeVisibility:V}=HWMStudio;
    // One corner is behind the eye. The other three can be offscreen
    // too, or they can leave an actual sliver at the right edge.
    const view=yaw=>R.camera(568,320,{p:[1.36,1.21],pitch:.12,yaw});
    assert.equal(R.mirrorRegion(view(-.64)),null);
    const {region:[l,b,r,t]}=R.mirrorRegion(view(.2));
    assert(l>.89&&l<.95&&b<.001&&r>.999&&t>.999);
    const rect=R.mirrorRect([l,b,r,t],266,150);
    assert(rect.scissor[2]<31);
    const near=R.mirrorRegion(R.camera(568,320,{p:[1.685,1.24],pitch:.01,yaw:Math.PI/2}));
    for(const [i,x] of near.region.entries())assert(Math.abs(x-Number(i>1))<1e-6);
    const east={axis:2,at:-3.791,panes:[[-4.51,.082,1.55,2.45],[2.36,1.18,4.67,2.45]]};
    const west={axis:0,at:-4.84,panes:[[-.12,1.09,1.17,2.01]]};
    assert.deepEqual(V.openings([3.65,1.5,1.9],east),[]);
    assert.deepEqual(V.openings([3.65,1.5,-2.6],west),[]);
    assert(V.openings([3.65,1.5,.24],west).length>0);
    // Every rejected interval must be blocked by a real wall. Cross-check
    // against a slab intersection, independently of the projection formula.
    function blocked(origin,target){
      return M.walls.some(box=>{
        let enter=0,exit=1;
        for(let i=0;i<2;i++){
          const d=target[i]-origin[i];
          if(Math.abs(d)<1e-8){
            if(origin[i]<box[i]||origin[i]>box[i+2])return false;
          }else{
            const u=(box[i]-origin[i])/d,v=(box[i+2]-origin[i])/d;
            enter=Math.max(enter,Math.min(u,v));
            exit=Math.min(exit,Math.max(u,v));
          }
        }
        return enter<=exit;
      });
    }
    let clipped=0,kept=0;
    for(let x=-4.6;x<4.96;x+=.356)for(let z=-3.66;z<3.75;z+=.328){
      for(const bank of [east,west]){
        const spans=V.openings([x,1.65,z],bank);
        for(const [a,,c] of bank.panes)for(let j=0;j<=40;j++){
           const n=a+(c-a)*j/40;
           if(spans.some(([l,,r])=>n>=l-1e-8&&n<=r+1e-8)){kept++;continue}
           const p=bank.axis===2?[n,bank.at]:[bank.at,n];
           assert(blocked([x,z],p),[x,z,...p]);
           clipped++;
        }
      }
    }
    assert(kept>30000&&clipped>9000);
    """)


def test_window_reflections_align_in_both_axes_and_clip_even_when_all_corners_are_offscreen():
    run("""
    for(const key of ['math','home_mesh','home_player','home_windows','home_render'])require('./hwm_'+key);
    const {HomeWindows:W,HomeRender:R,HomePlayer:P,Math:{Vec3:V}}=HWMStudio;
    const view=config=>R.camera(992,640,{...P.initial(),...config});
    assert.deepEqual(W.visible(view({yaw:Math.PI})),[]);
    const living=view({}), kitchen=view({p:[-3.5,.46],yaw:-Math.PI/2});
    assert.equal(W.visible(living)[0].axis,2);
    assert.equal(W.visible(kitchen)[0].axis,0);
    const deck={p:[-.96,-4.79],opening:100};
    const exterior=view({...deck,yaw:Math.PI,pitch:-.085});
    const north=W.visible(exterior).find(b=>b.axis===2);
    assert.ok(north?.exterior);
    assert.equal(W.visible(living)[0].exterior,false);
    // Wet tile uses the horizontal plane. A reflection and its virtual
    // counterpart should line up even from an oblique viewpoint.
    const horizontal={axis:1,at:.002,panes:[[-4.69,-5.282,4.91,-3.88]]};
    const downward=view({...deck,pitch:-1.22});
    const bounds=HWMStudio.HomeVisibility.aperture(downward,horizontal);
    assert(bounds&&bounds[0]<.5&&bounds[2]>.5);
    const water=W.reflect(downward,horizontal);
    assert(water.eye[1]<0);
    for (const [x,y,z] of [[-.86,.3,-5.1],[-1.26,.55,-5.14]]) {
      const p=V.transformMat4([x,y,z],water.vp),q=V.transformMat4([x,.004-y,z],downward.vp);
      for(const k of [0,1,2])assert(Math.abs(p[k]-q[k])<.0001);
    }
    assert.deepEqual(W.visible(view({...deck,yaw:0})),[]);
    const mirror=W.reflect(exterior,north);
    assert(mirror.eye[2]>north.at);
    const real=[-1.6,.84,-5.37],virtual=real.slice();
    virtual[2]=2*north.at-real[2];
    const a=V.transformMat4(real,mirror.vp),b=V.transformMat4(virtual,exterior.vp);
    for(const k of [0,1,2])assert(Math.abs(a[k]-b[k])<.0001);
    const near=view({p:[-.86,-3.49],yaw:0,pitch:0,zoom:1.36});
    const [pane]=W.visible(near);
    for (const [i,n] of pane.region.entries()) assert(Math.abs(n-(i>1?1:0))<1e-6);
    for(let i=0;i<40;i++){
      const lens=view({yaw:Math.PI*i/20,pitch:-.23});
      for(const bank of W.visible(lens)){
        const opposite=W.reflect(lens,bank);
        const j=bank.axis;
        assert(Math.abs(opposite.eye[j]+lens.eye[j]-2*bank.at)<1e-6);
        assert(bank.region.every(n=>n>=-1e-6&&n<=1.000001));
        const a=[.1,1.52,.14],b=a.slice();b[j]=2*bank.at-a[j];
        const source=V.transformMat4(b,lens.vp),reflected=V.transformMat4(a,opposite.vp);
        for(const k of [0,1,2])assert(Math.abs(source[k]-reflected[k])<.0001*(1+Math.abs(source[k])));
      }
    }
    """)


def test_room_sound_follows_foot_contacts_and_the_listener_without_touching_the_day():
    run("""
    for (const k of ['home_mesh','home_player','home_actor','home_sound'])require('./hwm_'+k);
    const {HomeSound:A,HomeActor:Body}=HWMStudio;
    const tau=2*Math.PI, stride=Body.stride;
    for(const steps of [4,10,79,128]){
      const hits=[];
      const p={p:[-.6,1.81],heading:0,phase:0,walking:true};
      for(let i=1;i<=8*steps;i++){
        p.phase=tau*(i%steps)/steps;
        const before=JSON.stringify(p);
        const hit=A.footfall(p,stride/steps);
        if(hit)hits.push(hit.side);
        assert.equal(JSON.stringify(p),before);
        assert.equal(A.footfall(p,0),null);
      }
      assert.deepEqual(hits,Array.from({length:16},(_,i)=>i%2?-1:1));
    }
    const landing=p=>A.footfall({p,heading:0,phase:Math.PI/2,walking:true},.01);
    assert.equal(landing([-.6,1.8]).kind,'wood');
    assert.equal(landing([-.6,-1.0]).kind,'rug');
    assert.equal(landing([3.4,2.41]).kind,'tile');
    assert(A.ear([-1.27,-3.2],0).gain>A.ear(M.spawn,0).gain);
    assert(A.ear(M.spawn,0).gain>A.ear([3.4,2.41],0).gain);
    for(const [p] of Object.values(M.stations)){
      const a=A.ear(p,.214),b=A.ear(p,.214+Math.PI);
      assert(Math.abs(a.pan)<=1&&Math.abs(a.pan+b.pan)<1e-9);
      assert.equal(a.gain,b.gain);
    }
    function measure(kind,seed=19){
      const pcm=A.wave(kind,seed);
      let peak=0,energy=0,detail=0,past=0;
      for(const v of pcm){
        assert(Number.isFinite(v));
        peak=Math.max(peak,Math.abs(v));
        energy+=v*v;
        detail+=(v-past)**2;
        past=v;
      }
      assert(peak<1&&peak>.04);
      return {energy:energy/pcm.length,detail:detail/pcm.length};
    }
    assert(measure('wood').energy>measure('rug').energy);
    assert(measure('tile').detail>measure('wood').detail);
    for(const k of ['key','latch','plate','rain','air','tap'])assert(measure(k).energy>0);
    assert.notDeepEqual(measure('rain',131),measure('rain',19));
    assert.deepEqual(A.wave('air'),A.wave('air'));
    """)


COMPARE = """
    for (const module of ['world_view','arrival_data','sensor_step','timeline','timeline_language',
                           'timeline_session','home_compare'])
      require('./hwm_'+module+'.js');
    const {HomeCompare:C,TimelineLanguage:L}=HWMStudio;
    const meal=(n=1)=>({id:'table',input:{kind:'meal',...F.meal([F.entry('pie',n)])}});
    const rest=duration=>({id:'sofa',input:{kind:'rest',duration}});
    const voidNow={id:'toilet',input:{kind:'void',amount:100}};
    const bike=amount=>({id:'bike',input:{kind:'ergometer',amount,duration:14,rpm:75}});
    const water={id:'sink',input:{kind:'water',amount:370,duration:4}};
    const use=(d,j)=>place(d,j.id,j.input);
"""


def test_home_alternative_keeps_the_common_past_and_exact_sampling_times():
    run(
        COMPARE
        + r"""
    const start=H.climate(H.wait(use(H.initial({person,start:482}),water),14),29,55,1.3);
    const plan=[meal(2),rest(60),voidNow,{id:'bed',visit:true}];
    const fixed=JSON.stringify([plan,start]);
    const forecast=C.compare(start,plan);
    assert.deepEqual(forecast.choices,[0,2]);
    const [a,b]=forecast.pair;
    const dose=plan[0].input.duration;
    const sampleAt=start.at+dose+60;
    const actual=use(H.wait(use(start,plan[0]),60),voidNow);
    const without=use(H.wait(start,dose+60),voidNow);
    assert.equal(forecast.end,start.at+120);
    for(const [branch,d] of [[a,actual],[b,without]]){
      const check=H.wait(d,forecast.end-d.at);
      assert.equal(branch.at,forecast.end);
      for(const k of Object.keys(D.metrics))assert.deepEqual(branch.run.data[k],check.run.data[k]);
      assert.deepEqual(branch.run.samples,check.run.samples);
    }
    assert.deepEqual(C.samples(forecast),[{at:sampleAt,a:actual.run.samples[0],b:without.run.samples[0]}]);
    assert.equal(C.samples(C.compare(start,plan,2))[0].b,null);
    const body=C.series(forecast,'glucose');
    assert.equal(body.length,121);
    assert.equal(body[0].at,start.at);
    assert.equal(body[75].a,a.run.data.glucose[start.at+75]);
    const rows=C.csv(forecast).trim().split('\r\n').map(v=>v.split(','));
    assert.equal(rows.length,122);
    assert(rows.every(row=>row.length===rows[0].length));
    const col=k=>rows.slice(1).map(row=>row[rows[0].indexOf(k)]);
    assert.equal(col('b_cgm_mg_per_dL').filter(Boolean).length,24);
    assert.deepEqual(col('a_simulated_void_mgDl').filter(Boolean),[String(actual.run.samples[0].mgDl)]);
    assert.equal(C.csv(C.compare(start,plan)),C.csv(forecast));
    assert.equal(JSON.stringify([plan,start]),fixed);
    assert.throws(()=>C.compare(start,plan,1),/homeEvent/);
    assert.throws(()=>C.series(forecast,'unknown'),/metric/);
    """
    )


def test_home_sensor_history_stops_at_the_previous_complete_bin():
    run(
        COMPARE
        + r"""
    const day=H.wait(H.initial({person,start:483}),29);
    const route=[rest(9),bike(60),rest(20),meal()];
    const reference=C.compare(day,route);
    assert.equal(reference.sensor.anchor,27);
    const pulse=C.series(reference,'pulse');
    assert.equal(pulse.length,24);
    assert.equal(pulse.at(-1).at,147);
    assert(pulse.every(p=>p.at>day.at && (p.at+day.start)%5===0 && p.ra>0 && p.rb>0));
    assert(pulse.every(p=>p.at>38||p.a===p.b));
    assert(pulse.some(p=>p.at>38&&p.a!==p.b));
    const watts=C.compare(H.climate(day,35),[rest(9),bike(175),rest(20),meal()]);
    assert.deepEqual(C.series(watts,'pulse'),pulse);
    assert.notDeepEqual(C.series(watts,'hr'),C.series(reference,'hr'));
    // Alter every observation at or after the last five-minute boundary.
    // Neither the future generated by the solver nor a partial bin may leak.
    for(const k of ['hr','glucose'])day.run.data[k].fill(199,reference.sensor.anchor);
    assert.deepEqual(C.compare(day,route).sensor,reference.sensor);
    // A genuine past change must affect both predictions.
    for(const k of ['hr','glucose'])day.run.data[k].fill(104,0,reference.sensor.anchor);
    const revised=C.compare(day,route);
    for(const k of ['a','b'])assert.notEqual(C.series(revised,'pulse')[0][k],pulse[0][k]);
    const shifted=C.compare(H.initial({start:3}),[meal(2)]);
    assert.equal(shifted.sensor.anchor,-3);
    assert.equal(C.series(shifted,'cgm')[0].at,2);
    assert.equal(C.series(shifted,'glucose')[0].at,0);
    """
    )


def test_home_comparison_respects_sensor_limits_and_does_not_confuse_sleep_history():
    run(
        COMPARE
        + r"""
    const day=H.initial({person});
    assert.equal(C.compare(day,[water]).sensor.reason,'kind');
    const heavy=C.compare(day,[meal(12),rest(60),voidNow]);
    assert.equal(heavy.sensor.reason,'dose');
    assert.deepEqual(C.series(heavy,'cgm'),[]);
    assert(C.series(heavy,'glucose').some(p=>p.a>p.b));
    assert.equal(C.samples(heavy)[0].at,80);
    const whole=D.makeEvent('meal',0,meal(12).input);
    const first=place(day,'table',D.serve(whole,10));
    const ret=H.wait(first,30);
    const restOfPlate={id:'table',input:H.resume(ret,0)};
    const split=C.compare(ret,[restOfPlate]);
    assert.deepEqual(split.pair.map(d=>H.mealGroups(d)[0].amount),[300,150]);
    assert.equal(split.sensor.reason,'dose');
    assert.equal(C.series(split,'cgm').length,0);
    assert.ok(C.series(split,'glucose').some(p=>p.a>p.b));
    assert.equal(C.compare(ret,[meal(1)]).sensor.estimates.length,2);
    const small={id:'table',input:{kind:'meal',duration:1,amount:85}};
    assert.equal(C.compare(day,[small,small]).sensor.reason,'dose');
    assert.equal(C.compare(day,[small,rest(4),small]).sensor.estimates.length,2);
    const late=H.initial({person,at:1439,start:480});
    const tail=C.compare(late,[voidNow]);
    assert.equal(C.series(tail,'bladder').length,2);
    assert.equal(C.samples(tail)[0].b,null);
    const last=C.compare(H.initial({person,at:1438,start:483}),[small]);
    assert.equal(last.sensor.reason,'time');
    const bed={id:'bed',input:{kind:'asleep',duration:450}};
    const sleep=C.compare(day,[bed,water]);
    assert.deepEqual(sleep.choices,[0]);
    assert.equal(C.series(sleep,'pressure').length,121);
    assert(C.series(sleep,'pressure').at(-1).a<C.series(sleep,'pressure').at(-1).b);
    assert(C.series(sleep,'pulse').some(p=>p.a!==p.b));
    assert.deepEqual(L.project({kind:'sleep',amount:8,awake:30,at:0},120),{kind:'sleep',start:0,duration:90});
    assert.equal(L.project({kind:'sleep',amount:8,awake:140,at:0},120),null);
    assert.deepEqual(L.project({kind:'asleep',at:11,duration:81},120),{kind:'sleep',start:131,duration:81});
    """
    )


HOME_COMMANDS = """
   for(const module of ['prompt','home_player','home_archive','response','response_language','home_intent','home_response','home_command'])
     require('./hwm_'+module+'.js');
   const {HomeCommand:C,HomePlayer:P,HomeArchive:A,ScenarioPrompt:Q}=HWMStudio;
   const record={day:H.walk(H.initial({person}),13.5),lights:'auto',sky:'clear',player:P.initial()};
   const read=(text,base=record)=>C.read(text,base,Q.parse);
"""


def test_type_at_a_desk_preserves_duration_and_following_actions():
    run(
        HOME_COMMANDS
        + """
        (async()=>{
          for(const prompt of ["책상에서 10분 타이핑해", "키보드로 10분 동안 타이핑해 줘",
               "type for 10 minutes at the desk","work at the computer for 10 minutes"]){
            const {jobs}=await read(prompt);
            assert.deepEqual(jobs.map(j=>[j.id,j.input.kind,j.input.duration]),[['desk','rest',10]],prompt);
          }
          for(const prompt of ["10분 타이핑하고 물 250mL 마시기", "type 10 min then drink 250mL water"]){
            const {jobs}=await read(prompt);
            assert.deepEqual(jobs.map(j=>j.id),['desk','sink'],prompt);
            assert.equal(jobs[0].input.duration,10);
            assert.equal(jobs[1].input.amount,250);
          }
          for(const prompt of ["0분 타이핑", "type for 0 minutes"])await assert.rejects(()=>read(prompt),undefined,prompt);
        })().catch(e=>{console.error(e);process.exit(1)});
        """
    )


def test_particle_language_accepts_only_explicit_units_and_packaged_traces():
    run(
        HOME_COMMANDS
        + """
        (async()=>{
          for(const prompt of ['초미세먼지','PM₂.₅','공기청정기','outdoor PM2.5','미세먼지 설정'])
            assert.equal((await read(prompt)).menu,'particles');
          for(const prompt of ['실외 초미세먼지 60㎍/㎥, 공기청정기 300 m³/h, 창문 열고 실내 자전거 100W 30분 타기',
              'Set outdoor PM2.5 to 60 µg/m³, CADR 300 m³/h, open the window and bike at 100W for 30 minutes']){
            const {setup,jobs}=await read(prompt);
            assert.equal(setup.day.ambient,60);
            assert.equal(setup.day.cadr,300);
            assert.deepEqual(jobs.map(x=>x.id),['window','bike']);
            assert.equal(jobs[1].input.duration,30);
          }
          for(const prompt of ['서울 초미세먼지 2021-12-07, 30분 쉬기','Seoul PM2.5 2021-12-07, rest for 30 minutes']){
            const {setup,jobs}=await read(prompt);
            assert.equal(setup.day.ambient,'2021-12-07');
            assert.equal(setup.day.cadr,0);
            assert.equal(jobs[0].input.duration,30);
          }
          const preset=H.vent(H.wait(record.day,5),30,4,90,400);
          const delayed=await read('오전 9시, 청정기 0, 습도 65%',{...record,day:preset});
          assert.equal(delayed.setup.day.cadr,0);
          assert.equal(delayed.setup.day.ambient,90);
          assert.equal(delayed.setup.day.log.at(-1).cadr,400);
          assert.equal(delayed.setup.day.log.at(-1).ambient,90);
          assert.equal(record.day.ambient,H.defaultOutdoor);
          assert.equal(record.day.cadr,0);
          assert.equal(record.day.at,0);
          for(const prompt of ['PM10 50, drink water','미세먼지 60, 물 300ml 마시기',
           '실외 초미세먼지 500.5','공기청정기 -1','청정기 3W','PM2.5 4 mg/m3','PM2.5 12.5',
           '실내 초미세먼지 4','서울 초미세먼지 2026-05-01','물 마시고 청정기 200',
           'PM2.5 60, PM2.5 30','purifier 601','cadr 30 m³/s','PM2.5 501'])
             await assert.rejects(()=>read(prompt),/homeDust|homeCadr|roomSyntax|roomDuplicate/,prompt);
        })().catch(e=>{console.error(e);process.exit(1)});
        """
    )


LIVING = (
    HOME_COMMANDS
    + """
    require('./hwm_home_tray');
    require('./hwm_time_use_data');
    require('./hwm_prior_duration_data');
    require('./hwm_home_rhythm');
    require('./hwm_home_living');
    require('./hwm_home_tasks');
    require('./hwm_world_view');
    require('./hwm_home_view');
    require('./hwm_home_air_view');
    require('./hwm_home_air_goal_view');
    require('./hwm_home_living_view');
    const {HomeLiving:L,HomeLivingView:V}=HWMStudio;
    const quiet={carbs:0,energy:0,retained:0,roomCO2:1000};
    const first=(d,values)=>L.decide(d,M.spawn,L.start(d,values));
    const runGame=(d,options={})=>{
      const plan=L.start(d,options),steps=[];
      let p=M.spawn;
      for(;;) {
        const s=L.decide(d,p,plan,steps.at(-1)?.best);
        if(!s)break;
        assert.equal(s.at,d.at);
        assert.equal(s.base.job.id,'wait');
        assert.equal(s.best,s.rows[0]);
        assert.equal(s.horizon,Math.min(d.at+30,1440));
        assert(steps.length < plan.goal.minutes*2);
        for(const [i,r] of s.rows.entries()){
          assert(Number.isFinite(r.score));
          assert(r.end>=d.at && r.end<=plan.end);
          assert(i===0||r.score>=s.rows[i-1].score);
          if(r.end===d.at) assert.equal(r.job.id,'window');
        }
        if(s.best.end===d.at) assert.notEqual(steps.at(-1)?.best.job.id,'window');
        ({day:d,position:p}=L.visit(d,p,s.best.job));
        assert.equal(d.at,s.best.end);
        steps.push(s);
      }
      assert.equal(d.at,plan.end);
      return {day:d,plan,steps};
    };
"""
)


def test_autoplay_particle_target_preserves_the_rest_of_the_prompt():
    run(
        LIVING
        + """
    (async()=>{
      for(const [text,goal] of [
        ['들숨 목표 4µg, 한 시간 알아서 생활해',4],
        ['초미세먼지 들숨 한도 0.1 마이크로그램으로 스스로 생활 60분',0.1],
        ['PM2.5 inhaled target of 999 ug, autoplay for one hour',999],
      ])assert.deepEqual(await read(text),{living:{airBudget:goal,minutes:60}});
      const req=await read('서울 초미세먼지 2021-12-07, 들숨 목표 4.5μg, 평일처럼 30분 알아서 생활해');
      assert.equal(req.setup.day.ambient,'2021-12-07');
      assert.equal(req.living.airBudget,4.5);
      assert.equal(req.living.mode,'weekday');
      assert.equal(req.living.minutes,30);
      for(const value of [0,1000,NaN,0.12,Infinity,null,'4.5'])
        assert.throws(()=>L.start(record.day,{airBudget:value}),/homeAirBudget/);
      for(const text of ['들숨 목표 4g, 알아서 생활해','들숨 목표 -4µg, 알아서 생활해',
           '들숨 목표 4.05μg, 스스로 생활','들숨 목표 3µg, 물 300ml 마셔',
           'inhaled budget 20 µg/m³, autoplay','들숨 목표 4µg, 들숨 목표 3µg, 스스로 생활'])
        await assert.rejects(read(text),/homeAirBudget|homeAutoSyntax/);
      await assert.rejects(read('공기청정기 300, 들숨 목표 4µg, 알아서 생활해'),/homeAirConflict/);
      assert.equal(record.day.cadr,0);
      assert.equal(record.day.ambient,15);
    })().catch(e=>{console.error(e);process.exitCode=1});
    """
    )


def test_particle_choices_match_the_full_solver_and_use_the_least_integer_flow():
    run(
        LIVING
        + """
    const {HomeParticles:B}=HWMStudio;
    const d=H.wait(H.walk(H.vent(H.initial(),83,4,60,225),50),7);
    const seen=new Set();
    for(const [budget,minutes] of [[.1,60],[8,60],[12,60],[999,10]]){
      const c=first(d,{airBudget:budget,minutes});
      assert.equal(c.air.spent,0);
      assert.equal(c.air.end,d.at+Math.min(minutes,30));
      assert.equal(c.air.allowance,budget*Math.min(minutes,30)/minutes);
      for(const row of c.rows) {
        const {air,job}=row;
        const check=cadr=>{
          const room=H.vent(d,d.opening,d.maxAch,d.ambient,cadr);
          const future=H.project(room,L.route(M.spawn,job),job,c.air.end).day;
          const at=B.read(future);
          return {mass:at.inspired-B.read(d).inspired,indoor:at.indoor};
        };
        const off=check(0),on=check(air.cadr);
        assert(Math.abs(off.mass-air.off)<1e-10 && Math.abs(off.indoor-air.offIndoor)<1e-10);
        assert(Math.abs(on.mass-air.mass)<1e-10 && Math.abs(on.indoor-air.indoor)<1e-10);
        assert.equal(job.cadr,air.cadr);
        assert.equal(row.cost.particles,air.excess+air.cadr/3000);
        if(air.excess){
          seen.add('miss');
          assert.equal(air.cadr,600);
          assert(on.mass>c.air.allowance);
        }else{
          assert(on.mass<=c.air.allowance+1e-10);
          if(air.cadr>0){
            assert(check(air.cadr-1).mass>c.air.allowance);
            seen.add('adjust');
          }else seen.add('off');
        }
      }
    }
    assert.deepEqual([...seen].sort(),['adjust','miss','off']);
    assert.equal(d.cadr,225);
    assert.equal(B.read(d).inspired>0,true);
    """
    )


def test_particle_planning_cannot_see_future_hours_and_rechecks_at_action_boundaries():
    run(
        LIVING
        + """
    require('./hwm_home_search');
    const S=HWMStudio,key='2021-12-07',source=S.HomeOutdoor;
    const d=H.vent(H.initial({start:530}),10,3,key,0);
    const options={airBudget:4,minutes:60,mode:'weekday',history:true,search:'shortlist'};
    const c=first(d,options);
    assert.equal(c.search.reason,'particles');
    assert.equal(c.search.total,c.search.checked);
    assert.equal(c.air.outdoor,source[key].levels[8]);
    const normal=H.wait(d,12);
    const before=S.HomeParticles.read(normal);
    try{
      S.HomeOutdoor={...source,[key]:{...source[key],
         levels:source[key].levels.map((x,i)=>i>8?500:x)}};
      // Same first 10 minutes, different next 20.
      assert.deepEqual(first(d,options),c);
      const changed=H.wait(d,12);
      assert(S.HomeParticles.read(changed).indoor>before.indoor);
      assert.equal(first(changed,options).air.outdoor,500);
    }finally{S.HomeOutdoor=source;}
    const last=runGame(H.initial({at:1430}),{...quiet,minutes:10,airBudget:.3});
    assert(last.steps.every(x=>x.air.end===1440));
    const steady=runGame(d,{...quiet,minutes:45,airBudget:999});
    assert(steady.steps.length>=3);
    assert(steady.steps.every(x=>x.best.air.cadr===0));
    assert.equal(first(d,quiet).air,undefined);
    """
    )


def test_particle_replay_and_decision_export_use_only_completed_exposure_since_start():
    run(
        LIVING
        + """
    (async()=>{
      const {HomeAirGoal:G,HomeParticles:B}=HWMStudio;
      const d=H.wait(H.vent(H.initial({start:498}),70,3,'2021-12-07',450),7);
      const run=runGame(d,{airBudget:4,minutes:60});
      const {day,plan,steps}=run;
      const trace=G.account(day,plan);
      const row=trace.at(-1);
      assert.equal(trace.length,61);
      assert.equal(trace[0].at,7);
      assert.equal(trace[0].mass,0);
      assert.equal(trace[0].indoor,B.read(d).indoor);
      assert.equal(row.mass,B.read(day).inspired-B.read(d).inspired);
      assert(row.off>row.mass && row.throughput>0);
      assert(steps.some(s=>s.air.outdoor!==steps[0].air.outdoor));
      let control=H.vent(d,d.opening,d.maxAch,d.ambient,0),p=M.spawn;
      for(const s of steps){
        const {cadr,...job}=s.best.job;
        ({day:control,position:p}=L.visit(control,p,job));
      }
      for(const t of trace){
        const r=B.read(control,t.at);
        assert(Math.abs(t.off-(r.inspired-B.read(d).inspired))<1e-10);
        assert(Math.abs(t.offIndoor-r.indoor)<1e-10);
      }
      const [header,...rows]=(await V.csv(run).text()).trim().split('\\n').map(s=>s.split(','));
      assert(rows.every(r=>r.length===header.length));
      const last=header.indexOf('pm25_run_inhaled_ug');
      assert(last>0);
      const selected=rows.filter(r=>r[5]==='1');
      assert.equal(selected.length,steps.length);
      assert(Math.abs(+selected.at(-1)[last]-row.mass)<1e-9);
      assert(rows.every(r=>r[5]==='1'||r[last]===''));
      assert(!(await V.csv(runGame(d,{...quiet,minutes:10})).text()).includes('pm25_budget'));
    })().catch(e=>{console.error(e);process.exitCode=1});
    """
    )


def test_autoplay_prompts_must_explicitly_open_the_review_and_never_drop_an_action():
    run(
        LIVING
        + """
    (async()=>{
      for(const [s,minutes] of [
        ['한 시간 동안 알아서 생활해',60],['스스로 생활하기 12분',12],
        ['집에서 한 시간 반 스스로 생활해 줘',90],['2시간 15분 동안 알아서 지내 줘',135],
        ['live on your own for an hour',60],['autoplay for 30 minutes',30],
      ]) {
        const res=await read(s);
        assert.deepEqual(res,{living:{minutes}});
      }
      const res=await read('실내 32도, 45분 스스로 생활하기');
      assert.equal(res.setup.day.temperature,32);
      assert.deepEqual(res.living,{minutes:45});
      assert.equal(record.day.temperature,22);
      assert.equal(record.day.at,0);
      for(const s of ['알아서 생활하다가 물 100mL','autoplay for 10 minutes then go to bed',
          '스스로 생활 10분 15분','커피 마시고 알아서 생활해'])
        await assert.rejects(read(s),/homeAutoSyntax/);
      for(const minutes of [4,181,NaN,5.5,'10'])
        assert.throws(()=>L.start(record.day,{minutes}),/homeGoal/);
      assert.throws(()=>L.start(H.initial({at:1435}),{minutes:6}),/time/);
      for(const [key,[,lo,hi]] of Object.entries(L.fields))
        for(const value of [lo-1,hi+1,0.2])
          assert.throws(()=>L.start(record.day,{[key]:value}),/homeGoal/);
    })().catch(e=>{console.error(e);process.exitCode=1});
    """
    )


def test_home_rhythm_observes_only_completed_minutes_of_the_same_diary():
    run(
        LIVING
        + """
    const R=HWMStudio.HomeRhythm;
    const short=R.predict(735,false,'eat',14);
    const long=R.predict(735,false,'eat',15);
    assert.deepEqual(short.reference,long.reference);
    const food=R.names.indexOf('eat');
    assert.equal(short.reference[food].toFixed(4),'0.4367');
    assert.equal(short.probabilities[food].toFixed(4),'0.6383');
    assert.equal(long.probabilities[food].toFixed(4),'0.3291');
    for(const wall of [224,225,239,240,1439,0]) {
      for (const weekend of [true,false]) {
        for (const k of [...R.names,null]) {
          const v=R.predict(wall,weekend,k,31);
          if(wall===225||wall===239)assert.equal(v,null);
          else for (const p of [v.reference,v.probabilities]){
            assert.equal(p.length,7);
            assert(p.every(x=>Number.isFinite(x)&&x>0));
            assert(Math.abs(1-p.reduce((a,b)=>a+b))<1e-10);
          }
        }
      }
    }
    const x=place(H.initial({start:1420}),'desk',{kind:'rest',duration:15});
    const y=place(x,'desk',{kind:'rest',duration:10});
    const z=H.wait(y,22);
    const f=(day,at)=>R.forecast(day,'weekday',at);
    assert.equal(f(y,0).current,null);
    assert.deepEqual(f(x),f(z,15));
    assert.deepEqual(f(y),f(z,25));
    assert.equal(f(z,25).current,'work');
    assert.equal(f(z,25).elapsed,25);
    assert.equal(f(z,25).wall,5);
    assert.equal(f(z).current,'other');
    assert.equal(f(z).elapsed,22);
    assert.equal(f(H.wait(H.initial({start:235}),11)).elapsed,null);
    assert.throws(()=>f(z,48),/time/);
    assert.throws(()=>R.predict(1440,false),/clock/);
    assert.throws(()=>R.predict(20,false,'eat',-2),/elapsed/);
    """
    )


def test_home_history_requires_a_completed_previous_episode_in_the_same_diary():
    run(
        LIVING
        + """
    const R=HWMStudio.HomeRhythm;
    const a=place(H.initial({start:705}),'desk',{kind:'rest',duration:15});
    const b=place(a,'sink',{kind:'water',amount:200,duration:5});
    const c=place(b,'sink',{kind:'water',amount:100,duration:10});
    const d=place(c,'sofa',{kind:'rest',duration:20});
    const historyAt=(day,t)=>R.forecast(day,'weekday',t,true);
    assert.equal(historyAt(d,0).previous,null);
    assert.equal(historyAt(d,15).previous,null);
    assert.deepEqual(historyAt(d,20),historyAt(b));
    const p=historyAt(d,30);
    assert.deepEqual(p,historyAt(c));
    assert.equal(p.current,'eat');
    assert.equal(p.previous,'work');
    assert.equal(p.elapsed,15);
    assert.equal(historyAt(d).previous,'eat');
    const ref=R.forecast(c,'weekday');
    assert.deepEqual(ref.probabilities,p.baseline);
    assert.equal(ref.switchProbability,p.switchProbability);
    const alt=R.predict(735,false,'eat',15,'leisure');
    const j=R.names.indexOf('work'),i=R.names.indexOf('eat');
    assert.equal(p.probabilities[i],ref.probabilities[i]);
    assert.deepEqual(alt.control,p.control);
    assert.notDeepEqual(alt.conditional,p.conditional);
    assert.equal(p.control[j].toFixed(3),'0.256');
    assert.equal(p.conditional[j].toFixed(3),'0.820');
    assert.equal(p.probabilities[j].toFixed(3),'0.550');
    for (const row of [p.control,p.conditional]) {
      assert.equal(row[i],0);
      assert(Math.abs(row.reduce((s,x)=>s+x)-1)<1e-10);
    }
    assert.deepEqual(R.predict(735,false,'eat',15,'eat'),R.predict(735,false,'eat',15));
    // An onset exactly at 04:00 is left-censored. Later same-day transitions work.
    assert.equal(historyAt({...c,start:225}).previous,null);
    assert.equal(historyAt({...c,start:226}).previous,'work');
    assert.equal(historyAt({...c,start:211}).elapsed,null);
    assert.equal(historyAt({...c,start:1430}).previous,'work');
    assert.equal(historyAt({...c,start:207}),null);
    """
    )


def test_hob_conserves_water_and_energy_and_cools_after_the_switch_opens():
    run("""
    const K=HWMStudio.HomeHob;
    const close=(a,b,eps=1e-8)=>assert(Math.abs(a-b)<eps,[a,b]);
    for(const watts of [600,1000,2000])for(const cover of [true,false])
    for(const temperature of [20,36])for(const air of [.1,1,3,4])for(const fill of [250,1500]){
      const room={temperature,air};
      const cfg={dish:'water',watts,cover,fill,simmer:8};
      const p=K.schedule(room,cfg);
      const a=K.sample(p,0), b=K.sample(p,p.first), c=K.sample(p,p.stop);
      close(a.temp,temperature);
      close(a.wh,0);
      close(b.temp,100);close(c.temp,100);
      close(b.water,fill);close(c.water+c.vapour,fill);
      close(c.vapour*K.latent+p.loss*(100-temperature)*p.simmer,
            (c.wh-b.wh)*3600*K.efficiency);
      assert(c.water>0 && c.power===0 && c.phase==='off');
      assert(K.sample(p,p.stop+3600).temp<c.temp);
      const hot=K.sample(p,.6*p.first);
      const s=K.sample(p,.6*p.first+.001);
      close((s.temp-hot.temp)*p.capacity/.001,p.peak-p.loss*(hot.temp-temperature),.004);
      assert(p.duration<=40);
      if(watts<2000)assert(K.schedule(room,{...cfg,watts:2000}).first<p.first);
      if(!cover)assert(K.sample(K.schedule(room,{...cfg,cover:true}),3600).vapour<c.vapour);
    }
    close(K.advance(10,0,12,3),46);
    close(K.advance(10,2,120,3),K.advance(K.advance(10,2,97,3),2,23,3));
    const d=H.initial();
    for(const x of [{watts:NaN},{watts:2001},{fill:750},{dish:'water'},{dish:'rice'},{cover:'no'}])
      assert.throws(()=>K.schedule(d,{...K.standard,...x}),/hob/);
    """)


def test_boil_then_wait_then_serve_once_without_drinking_the_water_twice():
    run("""
    const K=HWMStudio.HomeHob;
    const d=H.initial(),input=K.cook(d),a=place(d,'hob',input),hot=K.state(a);
    assert.equal(a.at,8);
    assert.equal(a.events.length,1);
    assert.deepEqual(a.events[0],{kind:'cook',at:0,amount:2,duration:a.at});
    assert.equal(hot.water,448.25);
    assert.equal(hot.solid+hot.water,550);
    assert.equal(K.vapour(a).emitted,hot.vapour);
    assert.equal(H.value(a,'water'),H.value(H.wait(d,8),'water'));
    assert(H.value(a,'energy')>H.value(H.wait(d,8),'energy'));
    assert.equal(H.value(a,'steps'),0);
    const wait=H.wait(a,18);
    const vent=H.wait(H.vent(a,100),18);
    assert(K.state(wait).temp<hot.temp);
    assert.deepEqual(K.state(wait,a.at),hot);
    assert(K.vapour(vent).grams<K.vapour(wait).grams);
    assert.equal(K.vapour(vent).emitted,K.vapour(wait).emitted);
    const meal=K.plate(wait),p=place(wait,'table',meal);
    assert.equal(p.events.at(-1).moisture,448.3);
    assert.equal(p.events.at(-1).amount,75.1);
    assert.equal(p.events.filter(x=>x.kind==='water').length,0);
    assert.equal(K.state(p),null);
    assert.throws(()=>K.plate(p),/hobEmpty/);
    assert.throws(()=>place(p,'table',meal),/hobEmpty/);
    assert.throws(()=>place(wait,'table',{kind:'meal',...F.meal([F.entry('egg')]),fromPot:true}),/hobEmpty/);
    const partial=H.until(wait,p.log.at(-1),10);
    assert.equal(K.state(partial),null);
    assert.equal(H.leftovers(partial).length,1);
    const left=H.leftovers(partial)[0];
    const final=place(partial,'table',H.resume(partial,left.at));
    assert.equal(H.leftovers(final).length,0);
    assert.equal(H.sinkLoad(final).count,1);
    assert(Math.abs(H.value(final,'glucose')-H.value(p,'glucose'))<1e-8);
    const stop=H.until(d,a.log.at(-1),5);
    assert.equal(K.state(stop).phase,'stopped');
    assert(K.vapour(stop).emitted<hot.vapour);
    assert.throws(()=>K.plate(stop),/hobEmpty/);
    assert.equal(K.state(d),null);
    assert.equal(K.state(a,3).ready,false);
    assert.equal(K.state(a,3).vapour,0);
    """)


def test_cooling_bowl_closes_energy_during_interruptions_waits_and_changes_of_room():
    run("""
    for (const k of ['home_player','home_archive'])require('./hwm_'+k);
    const {HomeHob:K,HomeArchive:A}=HWMStudio;
    const d=H.initial(),pan=place(d,'hob',K.cook(d)),base=H.wait(pan,12);
    const all=place(base,'table',K.plate(base));
    const origin=base.at,initial=K.bowl(all,origin,origin);
    const eq=(a,b,tol=1e-8)=>assert(Math.abs(a-b)<tol,a+' vs '+b);
    eq(initial.temp,K.state(base).temp);
    eq(initial.remaining,550);
    eq(initial.temp,64.51,.005);
    // Independent one-second forward integration. Each removed portion
    // leaves at the current food temperature. The room stays at 22 °C.
    let temperature=initial.temp,removed=0;
    const seconds=initial.duration*60;
    for(let i=0;i<seconds;i++){
      const heatLoss=(1.45+.48*base.air)*(temperature-base.temperature);
      const capacity=initial.capacity-initial.foodCapacity*i/seconds;
      removed+=temperature*initial.foodCapacity/seconds;
      temperature-=heatLoss/capacity;
      if((i+1)%60===0){
        const b=K.bowl(all,origin,origin+(i+1)/60);
        eq(b.temp,temperature,.032);
        eq(b.mean,removed/(initial.foodCapacity*(i+1)/seconds),.032);
      }
    }
    for (const stop of [1,5,12,24]) {
      const cut=H.until(base,all.log.at(-1),stop);
      const resume=day=>place(day,'table',H.resume(day,origin));
      const immediate=resume(cut);
      for(const key of ['temp','remaining','mean','exchanged','removed'])
        eq(K.bowl(immediate,origin)[key],K.bowl(all,origin)[key]);
      const room=H.climate(cut,28,65,.2);
      const waited=H.wait(room,15);
      eq(K.bowl(waited,origin).remaining,K.bowl(cut,origin).remaining);
      eq(K.bowl(waited,origin).mean,K.bowl(cut,origin).mean);
      const final=resume(waited);
      const a=K.bowlHistory(final);
      assert.equal(a.length,41);
      for(const [i,b] of a.entries()){
        const at=origin+i;
        const s=K.bowl(final,origin,at);
        for(const key of ['temp','remaining','mean','exchanged','removed'])eq(s[key],b[key]);
        eq(initial.temp*initial.capacity,b.temp*b.capacity+b.exchanged+b.removed);
        if(i>stop&&i<=stop+15)eq(b.remaining,a[stop].remaining);
      }
      const done=a.at(-1);
      assert.equal(done.eaten,25);
      assert.equal(done.remaining,0);
      assert.equal(H.sinkLoad(final).count,1);
      const dump=A.dump({day:final,player:HWMStudio.HomePlayer.initial(),lights:'auto'});
      const restored=A.load(dump).day;
      assert.deepEqual(K.bowlHistory(restored),a);
      assert.deepEqual(K.bowlHistory(H.wait(final,4)),a);
      assert.equal(K.onTable(H.wait(final,1),final.at+1),null);
      const later=place(waited,'hob',K.cook(waited));
      const other=place(later,'table',K.plate(later));
      const older=K.bowl(other,origin);
      const both=resume(other);
      eq(older.remaining,K.bowl(cut,origin).remaining);
      eq(K.bowl(other,later.at).initial,K.state(later).temp);
      assert.equal(K.bowlHistory(both)[0].origin,origin);
      assert.equal(K.onTable(both,both.at).origin,origin);
      assert.equal(H.sinkLoad(both).count,2);
    }
    const simple=place(d,'table',{kind:'meal',...F.meal([F.entry('ramyeon')])});
    assert.equal(K.onTable(simple,0),null);
    assert.deepEqual(K.bowlHistory(simple),[]);
    """)


def test_pot_checkpoints_rederive_state_and_require_the_cooking_visit():
    run("""
    for(const k of ['home_player','home_archive'])require('./hwm_'+k);
    const {HomeHob:K, HomeArchive:A}=HWMStudio;
    const dump=day=>A.dump({day,player:HWMStudio.HomePlayer.initial(),lights:'auto'});
    const d=H.initial(), a=place(d,'hob',K.cook(d)), b=place(a,'table',K.plate(a));
    assert.equal(JSON.parse(dump(d)).format,'hwm.home/1');
    for(const day of [a,H.until(d,a.log[0],2),b,H.until(a,b.log[1],7)]){
      const raw=dump(day), v=A.load(raw);
      assert.equal(JSON.parse(raw).format,'hwm.home/7');
      assert.equal(dump(v.day),raw);
      assert.deepEqual(K.state(v.day),K.state(day));
      assert.deepEqual(K.vapour(v.day),K.vapour(day));
      assert.deepEqual(v.day.events,day.events);
      for(const text of [raw.replace('"watts":1400','"watts":-1'),raw.replace('/7','/6'),
        raw.replace('"cover":false','"extra":1,"cover":false')])
        assert.throws(()=>A.load(text),/homeFile/);
    }
    const forged=JSON.parse(dump(b));
    forged.visits.shift();
    assert.throws(()=>A.load(JSON.stringify(forged)),/homeFile/);
    """)


def test_home_hob_language_shares_a_real_cooking_visit_and_rejects_quantity_loss():
    run(
        HOME_COMMANDS
        + """
    (async()=>{
      const K=HWMStudio.HomeHob;
      const initial=H.initial(), state={day:initial};
      const plan=async s=>(await read(s,state)).jobs;
      for(const s of ['라면 한 그릇 끓여 먹고 한 시간 뒤 소변',
        '라면 끓인 다음 먹고 1시간 뒤 쉬를 하기','cook and eat ramen then pee in an hour']){
        const jobs=await plan(s);
        assert.deepEqual(jobs.map(j=>j.id),['hob','table','sofa','toilet']);
        assert.deepEqual(jobs.map(j=>j.input.duration||1),[8,25,60,1]);
        assert.equal(jobs[1].pickup,'hob');
        assert.equal(jobs[1].input.fromPot,true);
        const final=jobs.reduce((d,j)=>place(d,j.id,j.input),initial);
        assert.equal(final.at,94);
        assert(Number.isFinite(final.run.samples[0].mgDl));
        assert.equal(K.state(final),null);
        assert.equal(K.compareInput(jobs,1,0).fromPot,undefined);
        assert.equal(K.compareInput(jobs,1,-1).fromPot,true);
      }
      const ko=await plan('뚜껑을 닫고 라면 끓이고 15분 뒤에 끓여 둔 라면 먹기');
      const en=await plan('cook ramen with a lid and 15 minutes later eat it');
      assert.deepEqual(ko,en);
      assert.equal(ko[0].input.pot.cover,true);
      assert.equal(ko[1].id,'wait');
      assert.equal(ko[1].input.duration,15);
      assert.equal(ko[2].pickup,'hob');
      const water=await plan('냄비에 물 1리터 넣고 1,200 W로 2분 끓이기');
      assert.deepEqual(water,await plan('boil one liter of water at 1.2 kW for 2 minutes'));
      assert.deepEqual(water[0].input.pot,{dish:'water',watts:1200,cover:false,fill:1000,simmer:2});
      assert.deepEqual((await plan('라면 먹기')).map(j=>j.id),['table']);
      for(const s of ['라면 두 그릇 끓여 먹기','끓여 둔 라면 먹기','라면을 12W로 끓이기',
        'boil water with a lid uncovered','boil 2510 mL water','cook 2 bowls of ramen',
        'boil 2 mL water at 1100 watts','라면 0.5봉지 끓여 먹기','물 500mL 2.3분 끓여줘',
        'boil water at 1300 W and eat the prepared ramen']){
        await assert.rejects(()=>plan(s),/hob/);
      }
      assert.equal(initial.at,0);
    })().catch(e=>{console.error(e);process.exitCode=1});
    """
    )


def test_home_goals_read_unordered_targets_without_discarding_quantities():
    run(
        LIVING
        + """
    (async()=>{
      const defaults={meal:true,tidy:true,minutes:55,bike:10,drink:250};
      for (const text of [
        '55분 안에 라면, 자전거 10분, 물 250mL, 설거지까지 알아서 해',
        '집에서 55분 안에 라면 한 그릇 끓여 먹고 물 한 잔 마시고 자전거 10분 타고 설거지까지 해줘',
        'home goals: ramen, dishes, bike 10 min and water 250 mL within 55 min',
        'Cycle for 10 minutes, eat ramen, drink 250 mL water and wash the dishes within 55 minutes'
      ])assert.deepEqual((await read(text)).tasks,defaults,text);
      const v=await read('비 오고 실내 26도, 한 시간 안에 라면을 60도까지 식혀서 먹고 설거지까지 해줘');
      assert.deepEqual(v.tasks,{meal:true,tidy:true,minutes:60,temperature:60});
      assert.equal(v.setup.sky,'rain'); assert.equal(v.setup.day.temperature,26);
      assert.equal(record.day.at,0);assert.equal(record.sky,'clear');assert.equal(record.day.temperature,22);
      assert.deepEqual((await read('집안 목표 물 두 잔, 방광 150mL 이하')).tasks,
        {meal:false,tidy:false,bladder:150,drink:500});
      assert.deepEqual((await read('Plan within an hour: bike at 180 W for 6 min, shortest walk')).tasks,
        {meal:false,tidy:false,minutes:60,ride:180,bike:6,priority:'distance'});
      assert.deepEqual((await read('목표 1시간 반 안에 뚜껑 덮고 인덕션 900W로 라면 먹기, 절전')).tasks,
        {meal:true,tidy:false,minutes:90,lid:'on',watts:900,priority:'electric'});
      assert.deepEqual((await read('집안 목표')).tasks,{});
      for(const s of ['목표 45분 안에 라면 두 그릇 먹기','목표 55분 안에 라면, 설거지, 양치질',
        '목표 55분 안에 라면 식사, 1시간 안에 설거지','plan: water 250 mL and drink 50 mL water',
        'home goals: lid on, cycle for 4 minutes','home goals: ramen with 300 g of eggs',
        '50분 안에 라면 먹고 물 2.5잔 마시기','plan: water 250 mL insulin 12'])
        await assert.rejects(read(s),/taskSyntax/,s);
      assert.equal((await read('라면 한 그릇 끓여 먹고 한 시간 뒤 소변')).jobs.length,4);
      assert.deepEqual((await read('30분 알아서 생활해')).living,{minutes:30});
    })().catch(e=>{console.error(e);process.exitCode=1});
    """
    )


def test_home_goals_share_real_cooling_time_and_only_dispatch_the_next_visit():
    run(
        LIVING
        + """
    const {HomeTasks:T,HomeHob:K}=HWMStudio;
    const d=H.initial();
    const solve=(opt={},state=d)=>T.search(state,M.spawn,T.start(state,opt));
    for(const [key,[,lo,hi]] of Object.entries(T.fields))
      for(const value of [lo-1,hi+1,0.2,'2',Infinity,NaN])
        assert.throws(()=>T.start(d,{[key]:value}),/taskRange/);
    for(const opt of [{meal:1},{bike:-2},{bladder:49},{drink:9},{priority:'auto'},{lid:true}])
      assert.throws(()=>T.start(d,opt),/taskRange/);
    assert.throws(()=>T.start(d,{meal:false,tidy:false}),/taskEmpty/);
    assert.throws(()=>T.start(H.initial({at:1420})),/time/);
    const opt={drink:250,bike:10};
    const before=JSON.stringify(d);
    const fastPlan=solve(opt);
    const s=fastPlan.selected;
    assert(fastPlan.ok);assert.equal(s.end,48);assert.equal(s.cooling,0);assert.equal(s.reused,12);
    assert.deepEqual(s.steps.map(x=>x.reason),['cook','bike','drink','serve','tidy']);
    assert(s.temp<=65&&s.temp>64);
    assert.equal(fastPlan.serial.end-s.end,12);
    assert.equal(fastPlan.other.end,64);
    assert.equal(solve({priority:'electric',...opt}).selected.cover,false);
    const second=solve({priority:'electric',minutes:65,...opt});
    assert.equal(second.selected.cover,true);
    assert.equal(second.selected.wh,fastPlan.other.wh);
    assert(second.selected.wh<s.wh);
    assert.equal(solve({minutes:47,...opt}).reason,'late');
    assert.throws(()=>T.decide(d,M.spawn,T.start(d,{minutes:47,...opt})),/taskMiss/);
    const warm=H.climate(d,36,35,1);
    assert.equal(solve({temperature:35},warm).reason,'cold');
    assert.equal(solve({temperature:55},warm).fastest.end,61);
    assert.equal(JSON.stringify(d),before);
    const plan=T.start(d,{...opt,bladder:120});
    const forecast=T.search(d,M.spawn,plan);
    assert(forecast.selected.beforeVoid>120);
    assert.equal(forecast.selected.end,50);
    let point=M.spawn,state=d;
    const result=[];
    for(let i=0;i<10;i++){
      const dec=T.decide(state,point,plan);
      if(!dec)break;
      assert.equal(dec.projected,50);
      result.push(dec.reason);
      ({position:point,day:state}=L.visit(state,point,dec.best.job));
      assert.equal(state.at,dec.best.end);
    }
    assert.deepEqual(result,[...s.steps.map(x=>x.reason),'bladder','hands']);
    assert.equal(K.state(state),null);assert.equal(H.sinkLoad(state).count,0);
    assert.equal(state.run.samples.length,1);
    assert.deepEqual(T.readouts(state,0),forecast.selected.stats);
    assert(H.value(state,'bladder')<120);assert.equal(state.at,50);
    assert.equal(JSON.stringify(d),before);
    """
    )


def test_home_goals_respect_cooked_leftovers_sink_queue_and_walk_boundary():
    run(
        LIVING
        + """
    const {HomeTasks:T,HomeHob:K}=HWMStudio;
    const d=H.initial();
    const load=state=>place(state,'table',{kind:'meal',...F.meal([F.entry('apple',.5)])});
    const ready=place(load(d),'hob',K.cook(d));
    const plan=T.start(ready);
    assert.equal(plan.source,'pot');
    const compare=state=>T.search(state,M.spawn,T.start(state)).selected;
    assert.equal(compare(ready).wh,0);
    const half=H.until(ready,place(ready,'table',K.plate(ready)).log.at(-1),13);
    assert.equal(T.start(half).source,'table');
    const x=compare(half);
    assert.deepEqual(x.steps.map(s=>s.reason),['resume','tidy']);
    assert.equal(x.steps[0].job.input.resumeAt,ready.at);
    assert.equal(x.end-half.at,12+6);
    assert.equal(H.leftovers(half).length,1);
    assert.equal(H.sinkLoad(half).minutes,3);
    assert(T.start(H.until(load(d),ready.log.at(-1),3)).replaces);
    assert.deepEqual(T.search(d,M.spawn,T.start(d,{meal:false})).selected.steps,[]);
    const hot=place(d,'hob',K.cook(d));
    const n=K.coolFor(hot,65);
    assert.equal(n,12);
    const warm=H.wait(hot,n-1);
    const moving=H.walk(warm,74.9);
    const s=compare(moving);
    assert.equal(s.steps[0].reason,'serve');assert.equal(s.steps[0].at,moving.at+1);
    assert.equal(compare(warm).steps[0].reason,'cool');
    const adjustment=T.decide(H.climate(ready,35,40,1),M.spawn,plan);
    assert.notEqual(adjustment.projected,compare(ready).end);
    """
    )


JOURNEY = (
    LIVING
    + """
    for(const name of ['breath_data','lung_model','home_mesh','home_hob_render','home_serving',
                       'home_cup','home_dishes','home_wash','home_breath','home_clip','home_reach',
                       'home_journey','home_journey_map','bed_motion','home_bed'])
      require('./hwm_'+name);
    const {HomeJourney:J,HomeTasks:T,HomeServing:Food}=HWMStudio;
    const d=H.initial(),player=P.initial();
    const center=(z,a)=>J.sceneAt(z,(a.start+a.finish)/2);
    const minute=(z,i)=>J.sceneAt(z,J.seek(z,i));
    const rewind=z=>{
      const clone=JSON.stringify([z.day.log,z.day.run.samples,z.start.log,player]);
      let elapsed=Infinity,beats=Infinity,metres=Infinity;
      for(let i=z.day.at;i>=z.start.at;i--){
        const frame=minute(z,i);
        assert.equal(frame.at,i);
        assert(frame.beats<=beats&&frame.metres<=metres&&frame.seconds<=elapsed);
        for(const k of ['glucose','gut','hr','bladder'])
          assert.equal(H.value(frame.scene.shown,k,i),H.value(z.day,k,i));
        ({beats,metres,seconds:elapsed}=frame);
      }
      assert.equal(clone,JSON.stringify([z.day.log,z.day.run.samples,z.start.log,player]));
      assert.equal(elapsed,0);
      assert.equal(beats,0);
      assert.equal(metres,0);
    };
"""
)


def test_home_journey_seeks_bed_transfers_without_booking_another_walk():
    run(
        JOURNEY
        + """
        const input={kind:'asleep',duration:87};
        const z=J.build(d,player,[{job:{id:'bed',input}}]);
        const action=z.stops[0].action, c=action.clock.seated;
        const before=JSON.stringify([d,z.day.log,z.day.run.samples,player]);
        assert(c.times.sleep);
        const seen=new Set();
        for(const {stage,start,seconds} of c.times.cuts) {
          const r=J.sceneAt(z,action.start+start+.5*seconds);
          const frame=HWMStudio.HomeBed.frame(r.scene.action);
          assert.equal(frame.stage,stage);
          seen.add(frame.stage);
          assert.equal(r.at,stage==='rest'?43:start<c.times.rest?0:86);
          assert(Math.abs(r.metres-z.metres)<1e-8);
        }
        for(const key of ['lie','cover','open','sit'])assert(seen.has(key));
        assert.equal(z.day.at,87);
        assert.equal(z.day.log.length,1);
        assert.equal(z.day.log[0].action.kind,'asleep');
        rewind(z);
        assert.equal(before,JSON.stringify([d,z.day.log,z.day.run.samples,player]));
        """
    )


def test_home_journey_rewinds_a_private_route_through_pickup_washing_and_void():
    run(
        JOURNEY
        + """
        const plan=T.start(d,{minutes:55,bike:10,drink:250,bladder:120});
        const selected=T.search(d,player.p,plan).selected;
        const before=JSON.stringify([player,d,selected.steps]);
        const z=J.build(d,player,selected.steps);
        assert.equal(z.day.at,selected.end);
        assert(Math.abs(z.metres-selected.metres)<1e-8);
        assert.equal(z.stops.length,7);
        const [stove,bike,drink,meal,wash,toilet,hands]=z.stops;
        assert(center(z,stove.action).scene.pot.temp>20);
        assert(center(z,bike.action).scene.pot.temp>center(z,drink.action).scene.pot.temp);
        const carry=z.clips.find(c=>c.kind==='walk'&&c.carrying);
        assert.deepEqual(center(z,carry).scene.tray,['ramyeon']);
        assert.equal(center(z,carry).scene.pot,null);
        assert.equal(center(z,meal.action).scene.action.plate.grams,550);
        assert.equal(center(z,wash.action).scene.dishes.length,1);
        assert.equal(center(z,hands.action).scene.dishes.length,0);
        const after=minute(z,toilet.step.at),prior=J.sceneAt(z,toilet.arrive-.001);
        assert.equal(prior.at,after.at);
        assert.equal(after.scene.shown.run.samples.length,1);
        assert.equal(prior.scene.shown.run.samples.length,0);
        assert.equal(H.value(after.scene.shown,'bladder'),0);
        assert(H.value(prior.scene.shown,'bladder')>120);
        rewind(z);
        assert.equal(before,JSON.stringify([player,d,selected.steps]));
        const layout=i=>HWMStudio.HomeJourneyMap.layout(z.stops,([x,y])=>[180+29*x,160+30*y],
          {x:0,y:0,width:360,height:320},i,null).sort((a,b)=>a.i-b.i);
        const pins=layout(0);
        assert.deepEqual(layout(6),pins);
        for (const p of pins) {
          assert(p.x>=12&&p.x<=348&&p.y>=12&&p.y<=308);
          for(const q of pins)if(p.i!==q.i)assert(Math.abs(p.x-q.x)>=24||Math.abs(p.y-q.y)>=24);
        }
    """
    )


def test_home_journey_resolves_after_real_walking_and_never_credits_the_full_box():
    run(
        JOURNEY
        + """
        (async()=>{
          const words='초코파이 한 상자를 먹다가 혈당이 95를 넘으면 그만 먹고 한 시간 뒤 소변';
          const parsed=await read(words,{day:d});
          const steps=parsed.jobs.map(job=>({job}));
          const raw=JSON.stringify(steps);
          const first=J.build(d,player,steps);
          const walking=J.build(H.walk(d,74.99),player,steps);
          assert.equal(first.stops[0].step.at,0);
          assert.equal(walking.stops[0].step.at,1);
          const travel=walking.clips.find(c=>c.kind==='walk');
          assert(travel.cross>0&&travel.cross<1);
          for(const dir of [-1,1]){
            const a=J.sceneAt(walking,travel.start+travel.duration*(travel.cross+dir*1e-6));
            assert.equal(a.at,dir===1?1:0);
          }
          for(const [z,count] of [[first,9],[walking,10]]){
            const [meal,wait,voiding]=z.stops;
            assert.equal(meal.step.end-meal.step.at,count);
            assert.equal(wait.step.end-wait.step.at,60);
            assert.equal(z.day.run.samples[0].at,voiding.step.at);
            const state=Food.weight(meal.action.cfg.plate,1);
            assert.equal(state.grams,468*(count/20));
            assert.equal(state.sugars,168*(count/20));
            assert.equal(H.leftovers(z.day).length,1);
            assert(center(z,wait.action).scene.leftover);
            assert(!center(z,meal.action).scene.leftover);
            rewind(z);
          }
          assert.equal(raw,JSON.stringify(steps));
          for(const text of ['물 300ml 마시고 방광이 180ml가 넘으면 소변','창문 열고 15분 쉬기',
                             '실내 자전거 100W 10분 타기','수면 1시간','물 250ml 마시고 세면대 가기',
                             '물 500mL를 1200W로 2분 끓이기','라면 끓여 먹고 한 시간 뒤 소변']){
            const {jobs}=await read(text,{day:d});
            const z=J.build(d,player,jobs.map(job=>({job})));
            rewind(z);
            if(text.includes('방광'))assert.equal(z.stops[1].step.reason,'watch');
            if(text.includes('창문'))assert(center(z,z.stops[0].action).scene.reach);
          }
        })().catch(e=>{console.error(e);process.exitCode=1});
    """
    )


BRANCH = (
    JOURNEY
    + """
    require('./hwm_home_branch');
    const U=HWMStudio.HomeBranch;
    const eq=(a,b)=>assert(Math.abs(a-b)<1e-7,a+' != '+b);
    const room={lights:'auto',sky:'clear'};
    const earlier='초코파이 한 상자 먹고 한 시간 뒤 소변';
    const path=async (text,day=d)=>{
      const r=await read(text,{day,...room});
      return J.build(r.setup?.day??day,player,r.jobs.map(job=>({job})));
    };
    const branch=(z,here,text)=>U.project(z,U.checkpoint(here),text,{analyze:Q.parse,weather:room});
    const signals=r=>{
      for(const {track,day,rest} of r.pair){
        assert.equal(day.at,r.end);
        assert.equal(!!rest,track.day.at<r.end);
      }
      const series=Object.keys(U.metrics).map(key=>({key,...U.curve(r,key)}));
      assert.equal(series.length,30);
      assert(series.some(s=>s.key==='roomPM'));
      assert(series.some(s=>s.key==='inspiredPM'));
      for(let at=r.end;at>=r.start;at--){
        const [a,b]=r.pair.map(s=>{
          const {frame,waiting}=U.sample(s,at);
          assert.equal(waiting,!!s.rest&&at>=s.track.day.at);
          assert.equal(frame.at,at);
          return frame.scene.shown;
        });
        for(const {key,rows,max} of series){
          const x=rows[at-r.start];
          assert.equal(x.at,at);
          assert.equal(x.delta,x.b-x.a);
          assert(Math.abs(max.delta)>=Math.abs(x.delta));
          eq(H.value(a,key),x.a);
          eq(H.value(b,key),x.b);
        }
      }
    };
"""
)


def test_home_branch_uses_only_the_shared_minutes_and_preserves_later_samples_separately():
    run(
        BRANCH
        + """
        (async()=>{
          const z=await path(earlier);
          const mark=minute(z,10),cp=U.checkpoint(mark);
          const original=JSON.stringify([z.day.log,z.day.run.samples,d.events,player]);
          const where=JSON.stringify(cp);
          assert.equal(cp.elapsed,10);
          assert.equal(cp.day.at,10);
          assert.equal(cp.day.log.length,1);
          assert.equal(cp.day.run.samples.length,0);
          assert.equal(cp.day.log[0].action.sugars,84);
          assert.equal(H.leftovers(cp.day)[0].left,10);
          const r=await branch(z,mark,'물 250mL 마시고 한 시간 뒤 소변');
          assert.deepEqual([r.start,r.end,...r.pair.map(x=>x.track.day.at)],[10,81,81,71]);
          assert.deepEqual(r.voids,[70,80]);
          const [a,b]=r.pair;
          assert.equal(a.day,z.day);
          assert.equal(b.track.start.at,10);
          assert.deepEqual(b.track.stops.map(s=>s.step.reason),['drink','rest','bladder']);
          assert.equal(H.leftovers(b.day)[0].at,0);
          assert.equal(H.sinkLoad(b.day).count,0);
          assert.equal(H.sinkLoad(a.day).count,1);
          assert.equal(b.track.day.log.length,4);
          assert.equal(b.day.log.length,5);
          assert.equal(b.day.log.at(-1).id,'wait');
          assert(!U.urine(a,70)&&!U.urine(b,80));
          assert(U.urine(b,70).ml>U.urine(a,80).ml);
          assert(U.curve(r,'glucose').max.delta < -30);
          assert.throws(()=>U.curve(r,'temperature'),/metric/);
          assert.throws(()=>U.sample(b,9),/time/);
          assert.throws(()=>U.sample(a,82),/time/);
          signals(r);
          const raw=await U.csv(r).text();
          assert(!raw.includes("물")&&!raw.includes("한 시간"));
          const [head,...data]=raw.trimEnd().split('\\r\\n').map(line=>line.split(','));
          assert.equal(data.length,72);
          assert(new Set(head).size===head.length);
          assert(data.every(v=>v.length===head.length));
          const val=(t,key)=>data[t-10][head.indexOf(key)];
          assert.equal(val(70,'a_void_glucose_mg_dl'),'');
          assert.equal(val(80,'b_void_glucose_mg_dl'),'');
          assert.equal(val(71,'b_after_plan'),'1');
          assert.equal(val(81,'a_after_plan'),'0');
          eq(+val(70,'b_void_glucose_mg_dl'),1000*Number(val(70,'b_void_glucose_percent_w_v')));
          assert.equal(val(51,'b_minus_a_glucose_mg_per_dL'),U.curve(r,'glucose').rows[41].delta.toFixed(5));
          const next=await branch(z,mark,'5분 쉬고 이어서 먹기');
          assert.equal(next.pair[1].track.day.log.at(-1).resumeAt,0);
          assert.equal(H.leftovers(next.pair[1].day).length,0);
          assert.equal(H.sinkLoad(next.pair[1].day).count,1);
          assert.equal(next.pair[1].day.events.reduce((s,e)=>s+(e.sugars||0),0),168);
          assert.equal(U.checkpoint(center(z,z.stops.at(-1).action)).day.run.samples.length,0);
          assert.equal(U.checkpoint(minute(z,81)).day.run.samples.length,1);
          assert.equal(where,JSON.stringify(cp));
          assert.equal(original,JSON.stringify([z.day.log,z.day.run.samples,d.events,player]));
        })().catch(e=>{console.error(e);process.exitCode=1});
    """
    )


def test_home_branch_recomputes_walking_cooking_and_body_rules_at_the_split():
    run(
        BRANCH
        + """
        (async()=>{
          const z=await path(earlier,H.walk(d,74.9));
          const travel=z.clips.find(c=>c.kind==='walk');
          for(const u of [0,0.5,travel.cross-1e-7,travel.cross+1e-7,1]){
            const frame=J.sceneAt(z,travel.start+u*travel.duration);
            const point=U.checkpoint(frame);
            eq(point.day.metres,74.9+frame.metres);
            assert.equal(point.day.at,+(u>travel.cross));
            assert(!point.day.events.some(e=>e.kind==='meal'));
            assert.deepEqual(point.player.p,frame.scene.p);
            assert.equal(point.player.phase,frame.scene.phase);
            assert.equal(point.player.heading,frame.scene.heading);
            const fresh=await branch(z,frame,'물 250ml 마시고 같은 시간에 소변 보기');
            signals(fresh);
            const next=fresh.pair[1].track;
            eq(next.day.pending+H.strideMinute*next.day.log.filter(r=>r.id==='walk').length,next.day.metres);
            assert.equal(next.day.run.samples[0].at,z.day.run.samples[0].at);
            assert.deepEqual(next.clips[0].p,point.player.p);
            eq(next.clips[0].heading,point.player.heading);
          }
          const soup=await path('라면 한 그릇 끓여 먹고 30분 쉬기');
          const [cook,serving]=soup.stops;
          const shift=minute(soup,cook.step.at+3);
          const short=await branch(soup,shift,'10분 쉬기');
          assert(!HWMStudio.HomeHob.state(short.pair[1].day)?.ready);
          assert(!short.pair[1].day.events.some(e=>e.kind==='meal'));
          const transit=soup.clips.find(c=>c.carrying&&c.kind==='walk');
          const tray=U.checkpoint(center(soup,transit));
          assert(tray.carrying&&HWMStudio.HomeHob.state(tray.day)?.ready);
          assert(!tray.day.events.some(e=>e.kind==='meal'));
          const atTable=minute(soup,serving.step.at+5);
          const result=await branch(soup,atTable,'실내 28도, 풍속 0.2m/s, 15분 쉬고 이어서 먹기');
          const b=result.pair[1].track;
          const [prefix,rest,resumed]=b.day.log.slice(-3);
          assert.equal(prefix.temperature,22);
          assert.equal(rest.temperature,28);
          assert.equal(resumed.resumeAt,serving.step.at);
          assert.equal(prefix.end-prefix.at,5);
          assert.equal(resumed.end-resumed.at,20);
          assert.equal(b.day.air,0.2);
          assert.equal(soup.day.temperature,22);
          assert.equal(H.sinkLoad(b.day).count,1);
          assert.equal(H.leftovers(b.day).length,0);
          const bowl=HWMStudio.HomeHob.bowl(b.day,serving.step.at,resumed.at);
          eq(bowl.remaining,440);
          assert(bowl.temp<bowl.initial);
          signals(result);
          const linked=await branch(soup,atTable,'물 300ml 마시고 방광이 180ml가 넘으면 소변');
          assert.equal(linked.pair[1].track.stops.at(-2).step.reason,'watch');
          assert.equal(linked.pair[1].day.run.samples.length,1);
        })().catch(e=>{console.error(e);process.exitCode=1});
    """
    )


def test_home_branch_recomputes_the_meal_and_water_at_matched_times():
    run(
        BRANCH
        + """
        (async()=>{
          const z=await path(earlier),cut=minute(z,10);
          const arms=[];
          for(const text of [
            '같은 시각에 소변',
            '10분 쉬고 물 250mL 마시고 같은 시각에 소변',
            '이어서 먹고 같은 시각에 소변',
            '이어서 먹고 물 250mL 마시고 같은 시각에 소변',
          ]){
            const r=await branch(z,cut,text);
            const b=r.pair[1];
            const wet=arms.length%2;
            const full=arms.length>=2;
            assert.deepEqual(r.voids,[80]);
            assert.deepEqual(b.day.log.filter(row=>row.action?.kind==='water').map(row=>row.at),wet?[20]:[]);
            assert.equal(H.leftovers(b.day).length,full?0:1);
            const u=U.urine(b,80);
            eq(u.mgDl,100*u.mg/u.ml);
            eq(u.mgDl,1000*u.weightVolumePct);
            if(full&&!wet)for(const {a,b} of U.curve(r,'glucose').rows)eq(a,b);
            arms.push(u);
          }
          // The current model holds filtration fixed when only water changes.
          // Real urine concentrations cannot be inferred from this invariant.
          for(const [dry,wet] of [[arms[0],arms[1]],[arms[2],arms[3]]]){
            eq(dry.mg,wet.mg);
            assert(wet.ml>dry.ml&&wet.mgDl<dry.mgDl);
          }
          assert(arms[2].mg>arms[0].mg);
          eq(arms[2].ml,arms[0].ml);
          eq(arms[3].ml,arms[1].ml);
        })().catch(e=>{console.error(e);process.exitCode=1});
        """
    )


def test_home_branch_aligns_two_voids_and_rejects_an_impossible_or_ambiguous_request():
    run(
        BRANCH
        + """
        (async()=>{
          const z=await path(earlier);
          for(const s of ['물 250mL 마시고 A와 같은 시각에 소변',
                         '물 250ml 마시고 9시 20분에 소변',
                         'Drink 250 mL of water and pee at the same time as A']){
            const r=await branch(z,minute(z,10),s);
            const [a,b]=r.pair;
            assert(!a.rest&&!b.rest);
            assert.deepEqual(r.voids,[80]);
            assert.equal(b.track.day.at,81);
            assert.equal(b.day.log.at(-2).end-b.day.log.at(-2).at,69);
            assert.notEqual(U.urine(a,80).mgDl,U.urine(b,80).mgDl);
            assert.equal(U.urine(b,80).at,80);
            assert.equal(b.day.log[1].action.amount,250);
            assert.equal(H.leftovers(b.day)[0].left,10);
          }
          const later=await branch(z,minute(z,10),'90분 쉬고 소변');
          assert(later.pair[0].rest);
          signals(later);
          const linked='같은 시간에 소변';
          await assert.rejects(branch(z,minute(z,10),'80분 쉬고 '+linked),/branchLate/);
          await assert.rejects(branch(z,minute(z,81),linked),/branchReference/);
          for(const i of [0,10,60]){
            const delayed=await branch(z,minute(z,i),'오전 아홉 시 이십 분에 소변');
            assert.equal(delayed.pair[1].track.start.at,i);
            assert.equal(delayed.pair[1].track.stops.at(-1).step.at,80);
            assert.deepEqual(delayed.voids,[80]);
          }
          await assert.rejects(branch(z,minute(z,10),'오후 5시, 실내 30도, 20분 쉬기'),/branchClock/);
          const twice=await path('물 250mL 마시고 30분 뒤 소변 보고 40분 뒤 소변');
          assert.equal(twice.day.run.samples.length,2);
          await assert.rejects(branch(twice,minute(twice,0),linked),/branchReference/);
          const active=await branch(z,minute(z,10),'30분 알아서 생활해');
          assert.equal(active.pair[1].track.day.at,40);
          assert(active.steps.length>1);
          const tasks=await branch(z,minute(z,10),'집안 목표 55분 안에 라면, 자전거 10분, 물 250mL, 설거지');
          assert.equal(tasks.plan.kind,'tasks');
          assert(tasks.pair[1].track.day.at<=65);
          assert(tasks.pair[1].track.stops.some(s=>s.step.reason==='tidy'));
        })().catch(e=>{console.error(e);process.exitCode=1});
    """
    )


def test_home_noodles_rewind_mass_and_heat_and_keep_the_hand_clear_of_the_bowl():
    run(
        JOURNEY
        + """
        for(const name of ['home_noodles','home_kitchen','home_actor','home_avatar','home_sneaker',
                         'home_pantry'])require('./hwm_'+name);
        const S=HWMStudio,{HomeNoodles:N,HomeActor:Actor,HomeMesh:G,HomeHob:K}=S;
        const cooked=place(d,'hob',K.cook(d)),base=H.wait(cooked,12);
        const meal=place(base,'table',K.plate(base));
        const make=day=>S.HomeClip.config(day,day.log.at(-1));
        const all=make(meal);
        const p=all.plate,tl=Food.timeline(p);
        const close=(x,y,tol=1e-7)=>assert(Math.abs(x-y)<tol,x+' vs '+y);
        assert.equal(p.portions,17);
        close(tl.read(.5),.5);
        close(N.dish(p,.5).thermal.temp,41.91,.01);
        assert(N.mist(N.dish(p,0)).strength>N.mist(N.dish(p,.5)).strength);
        assert.equal(N.mist(N.dish(p,1)).strength,0);
        for(let i=0;i<25;i++){
          const prefix=i===0?base:H.until(base,meal.log.at(-1),i);
          const start=i===0?meal:place(prefix,'table',H.resume(prefix,base.at));
          const resumed=make(start).plate;
          close(N.dish(resumed,0).fill.left,1-i/25);
          close(N.dish(resumed,0).thermal.temp,K.bowl(meal,base.at,base.at+i).temp);
          for(const keep of new Set([1,Math.ceil((25-i)/2),25-i])){
            const row=keep===25-i?start:H.until(prefix,start.log.at(-1),keep);
            const plate=make(row).plate;
            const clock=Food.timeline(plate);
            let phase=0;
            for(let j=0;j<plate.portions+1;j++)phase=clock.step(phase,1);
            close(phase,clock.end);
            for(let j=0;j<plate.portions+1;j++)phase=clock.step(phase,-1);
            close(phase,0);
            for(let sec=60*keep;sec>=0;sec-=3){
              const elapsed=sec/(60*keep),u=clock.seek(elapsed);
              close(clock.read(u),elapsed);
              const serving=N.dish(plate,u);
              const mass=Food.weight(plate,elapsed);
              close(serving.fill.left*550,mass.rest);
              close(serving.thermal.remaining,mass.rest);
              close(serving.fill.v/N.level(1).v,serving.fill.left);
              close(serving.thermal.temp,K.bowl(row,base.at,base.at+i+sec/60).temp);
            }
          }
        }
        let previous,frames=0;
        for(let sample=0;sample<=p.portions*200;sample++){
          const phase=sample/(p.portions*200);
          const action={...all,phase},dish=S.HomeKitchen.describe(action);
          const {lean,hips}=Actor.trunk({action},{},dish);
          const pose=Actor.mealPose(dish,lean);
          const arm=Math.hypot(...G.sub(pose.wrist,[.168,.45*Math.cos(lean),-.49*Math.sin(lean)]));
          assert(arm>Math.abs(.28-.261)&&arm<.28+.261);
          if(previous)assert(Math.hypot(...G.sub(pose.wrist,previous))<.011);
          previous=pose.wrist;
          const rods=[];
          N.sticks({ball(){},rod(a,b,r,ink,mat,n,R){rods.push([a,b,r,R])}},dish);
          function clear(v,radius){
            if(v[1]<.042){
              assert(v[1]>-.036+radius);
              assert(Math.hypot(v[0],v[2])+radius<N.capacity(v[1]).r);
            }
          }
          for(const anchor of [pose,N.pose(dish,1.251,N.firstLips)]){
            for(const [a,b,r,R] of rods)for(let k=0;k<=6;k++){
              const v=G.apply(a.map((x,i)=>x+(b[i]-x)*k/6),dish.axes);
              clear(G.sub(v,anchor.bowl),r+(R-r)*k/6);
            }
            for(let j=0;j<9;j++){
              const path=N.strand(dish,anchor,j);
              if(!path.length)continue;
              if(dish.state.part>0)assert(Math.hypot(...G.sub(path[0].p,anchor.mouth))<.007);
              let length=0;
              for(const [i,q] of path.entries()){
                clear(G.sub(q.p,anchor.bowl),.00168);
                if(i)length+=Math.hypot(...G.sub(q.p,path[i-1].p));
                close(length,q.s);
              }
              assert(length<.26*(1-dish.state.part)+1e-7);
            }
          }
          frames++;
        }
        assert.equal(frames,3401);
        for(const phase of [0,.014,.5,.91,1])for(const plan of [true,false]){
          const state={...player,...Actor.seat('table'),action:{...all,phase},plan};
          const geometry=G.arrays(Actor.build(state));
          assert(geometry.vertices.every(Number.isFinite));
          assert(geometry.indices.length>6000);
        }
    """
    )


def test_home_hob_orbit_reaches_the_pot_and_the_spoon_clears_the_iron():
    run("""
    for (const name of ['math','home_mesh','home_pedal','home_avatar','home_cup','home_serving',
          'home_kitchen','home_tray','home_hob_render','home_actor','home_room','home_follow','home_render'])
      require('./hwm_'+name);
    const {HomeFollow:L,HomeMesh:G,HomeRoom:R,HomeActor:A,HomeHob:K,HomeHobRender:B,HomeRender:W}=HWMStudio;
    const camera=L.create(R.build());
    for(const cover of [true,false]){
      const plan=K.schedule(H.initial(),{...K.standard,cover});
      for(let i=0;i<=960;i++){
        const s=B.sample(plan,i/960,plan.duration);
        const q=B.pose(s);
        for(const {shoulder,wrist,turn,roll,pitch,tip,end} of q.hands){
          const gap=Math.hypot(...G.sub(shoulder,wrist));
          assert(gap<.541&&gap>.019);
          if(!end)continue;
          assert(!cover);
          const axes=G.basis(turn,roll,pitch);
          const rim=G.add(end,G.scale(axes[1],(M.hob.y+M.hob.lip-end[1])/axes[1][1]));
          assert(Math.hypot(rim[0],rim[2]+M.hob.z-at('hob')[1])+.008<M.hob.r);
          assert(end[1]-.026*axes[1][1]-.018*Math.abs(axes[0][1])>M.hob.y+.009);
          assert(Math.abs(Math.hypot(...G.sub(tip,end))-.197)<1e-9);
        }
      }
      const pot=B.sample(plan,.66,plan.duration);
      const state={p:at('hob'),heading:Math.PI,phase:0,action:{id:'hob',kind:'cook',phase:.66,heating:pot},
        pot,yaw:Math.PI,pitch:-.98,follow:true};
      for(const coarse of [true,false]){
        const occlusion=new Float32Array(96);
        const patches=A.build({...state,coarse,plan:true,occlusion});
        assert(patches.every(p=>p.points.every(Number.isFinite)));
        for(const i of [0,1]){
          const a=occlusion.slice(8*(6+i),8*(6+i)+3),b=occlusion.slice(8*(8+i),8*(8+i)+3);
          const c=occlusion.slice(8*(4+i),8*(4+i)+3);
          assert(Math.abs(Math.hypot(...G.sub(a,b))-.28)<1e-6);
          assert(Math.abs(Math.hypot(...G.sub(b,c))-.261)<1e-6);
        }
      }
      for(const azimuth of [0, .4, -.4, 1, -1, 2, -2, 3])for(const [w,h] of [[1440,900],[390,844]]){
        const view=W.camera(w,h,{...state,orbit:{azimuth,tilt:0,zoom:1}},camera);
        assert(view.detail&&view.distance>.4&&view.eye.every(Number.isFinite));
      }
    }
    """)


def test_home_return_length_observes_prior_boundaries_and_holds_switch_risk_fixed():
    run(
        LIVING
        + """
    const R=HWMStudio.HomeRhythm;
    const a=place(H.initial({start:705}),'sofa',{kind:'rest',duration:15});
    const b=place(a,'desk',{kind:'rest',duration:15});
    const c=place(b,'desk',{kind:'rest',duration:30});
    const d=place(c,'sink',{kind:'water',amount:100,duration:1});
    const e=place(d,'bike',{kind:'ergometer',amount:50,duration:5});
    const f=(day,t)=>R.forecast(day,'weekday',t,true,true);
    assert.deepEqual(f(c),R.forecast(c,'weekday',c.at,true));
    const p=f(d);
    assert.deepEqual(f(e,61),p);
    assert.equal(p.previous,'work');
    assert.equal(p.previousMinutes,45);
    assert.equal(f(e).previousMinutes,1);
    assert.deepEqual(f({...d,start:225}),R.forecast({...d,start:225},'weekday',61,true));
    assert.equal(f({...d,start:226}).previousMinutes,45);
    assert.equal(f({...d,start:221}).previousMinutes,undefined);
    const ref=R.forecast(d,'weekday',61,true);
    assert.deepEqual(p.history,ref.conditional);
    assert.deepEqual(p.historyProbabilities,ref.probabilities);
    const j=R.names.indexOf('work'),i=R.names.indexOf('eat');
    const risk=x=>R.predict(766,false,'eat',1,'work',x);
    assert.equal(p.conditional[j],risk(30).conditional[j]);
    assert.equal(p.conditional[j],risk(59).conditional[j]);
    assert.notEqual(p.conditional[j],risk(60).conditional[j]);
    for(const n of [0,1.5,-1,1440,NaN,'4']) assert.throws(()=>risk(n),/length/);
    for(const n of [1,5,15,30,60,120,400]){
      const q=risk(n);
      assert.equal(q.probabilities[i],ref.probabilities[i]);
      assert.equal(q.switchProbability,ref.switchProbability);
      assert.equal(q.calibrated,p.calibrated);
      assert(Math.abs(q.conditional[2]/q.conditional[4]-ref.conditional[2]/ref.conditional[4])<1e-10);
      assert(Math.abs(q.probabilities.reduce((a,b)=>a+b)-1)<1e-10);
    }
    """
    )


def test_duration_is_opt_in_and_csv_preserves_original_history_comparison():
    run(
        LIVING
        + """
    (async()=>{
      const d=H.initial();
      const opts={history:true,duration:true,mode:'weekday',minutes:30};
      for(const text of ['직전 활동 길이까지 기억하고 평일처럼 30분 알아서 생활해',
                         'weekday use previous activity duration autoplay for 30 minutes'])
        assert.deepEqual((await read(text)).living,opts);
      assert.throws(()=>L.start(d,{...opts,duration:1}),/homeGoal/);
      assert.equal(L.start(d,{...opts,mode:'off'}).duration,undefined);
      assert.equal(L.start(d,{...opts,history:false}).duration,undefined);
      assert.deepEqual(runGame(d,{...opts,preference:0}).day,runGame(d,{minutes:30}).day);
      const game=runGame(d,opts);
      const [head,...rows]=(await V.csv(game).text()).trimEnd().split(String.fromCharCode(10)).map(s=>s.split(','));
      assert(rows.every(r=>r.length===head.length));
      const choices=rows.filter(r=>r[head.indexOf('chosen')]==='1');
      assert.equal(choices.length,game.steps.length);
      assert.equal(rows.filter(r=>r[head.indexOf('top_without_duration')]==='1').length,choices.length);
      assert(choices.some(r=>r[head.indexOf('duration_used')]==='1'));
      for(const [i,row] of choices.entries()){
        const get=k=>row[head.indexOf(k)], s=game.steps[i], p=s.pattern;
        assert.equal(get('previous_minutes'),String(p.previousMinutes??''));
        assert.equal(get('top_without_duration'),String(Number(s.best===s.noDuration)));
        if(!p.previousMinutes){
          assert.equal(get('duration_given_change_eat'),'');
          assert.equal(s.best,s.noDuration);
        } else {
          assert.equal(get('calibrated_return_given_change'),p.calibrated.toFixed(8));
          for(const [j,k] of HWMStudio.HomeRhythm.names.entries()){
            assert.equal(get('duration_given_change_'+k),p.conditional[j].toFixed(8));
            assert.equal(get('history_given_change_'+k),p.history[j].toFixed(8));
          }
        }
      }
    })().catch(e=>{console.error(e);process.exitCode=1});
    """
    )


def test_home_history_prompt_and_decision_export():
    run(
        LIVING
        + """
    (async()=>{
      const a=place(H.initial({start:480}),'desk',{kind:'rest',duration:15});
      const b=place(a,'sink',{kind:'water',amount:120,duration:1});
      const select=history=>L.decide(b,M.stations.sink[0],
        L.start(b,{mode:'weekday',minutes:30,carbs:0,energy:0,history}));
      const active=select(true),control=select(false);
      assert.equal(active.best.job.id,'desk');
      assert.equal(control.best.job.id,'sofa');
      assert.deepEqual(active.noHistory.job,control.best.job);
      assert.equal(active.noHistory.noHistoryScore,control.best.score);
      const options={mode:'weekend',history:true,minutes:60};
      for(const s of ['직전 활동을 기억하고 주말처럼 60분 알아서 생활해',
                      'weekend remember the last activity autoplay for an hour']){
        assert.deepEqual((await read(s)).living,options);
      }
      assert.throws(()=>L.start(H.initial(),{history:1}),/homeGoal/);
      assert.equal(L.start(H.initial(),{history:true}).history,false);
      const day=H.initial();
      assert.deepEqual(runGame(day,{...options,preference:0}).day,runGame(day).day);
      const game=runGame(day,options);
      const [head,...rows]=(await V.csv(game).text()).trimEnd().split(String.fromCharCode(10)).map(s=>s.split(','));
      const choices=rows.filter(row=>row[head.indexOf('chosen')]==='1');
      assert(rows.every(r=>r.length===head.length));
      assert.equal(choices.length,game.steps.length);
      assert.equal(choices[0][head.indexOf('switch_probability')],'');
      assert.equal(choices[1][head.indexOf('history_used')],'0');
      assert(choices.some(r=>r[head.indexOf('history_used')]==='1'));
      for (const [i,row] of choices.entries()) {
        const get=k=>row[head.indexOf(k)], p=game.steps[i].pattern;
        assert.equal(get('previous_activity'),p.previous??'');
        for (const k of HWMStudio.HomeRhythm.names) {
          if (!p.previous) {
            assert.equal(get('history_given_change_'+k),'');
            assert.equal(get('no_history_p_'+k),get('atus_p_'+k));
          } else {
            const w=Number(get('switch_probability'));
            const expected=k===p.current ? 1-w : w*Number(get('history_given_change_'+k));
            assert(Math.abs(Number(get('atus_p_'+k))-expected)<2e-8);
          }
        }
      }
    })().catch(e=>{console.error(e);process.exitCode=1});
    """
    )


def test_autoplay_rhythm_discloses_its_alternative_and_zero_has_no_effect():
    run(
        LIVING
        + """
    (async()=>{
      assert.deepEqual((await read('주말처럼 30분 알아서 생활해')).living,{minutes:30,mode:'weekend'});
      assert.deepEqual((await read('weekday autoplay for an hour')).living,{minutes:60,mode:'weekday'});
      for(const config of [{mode:'unknown'},{preference:-1},{preference:101},{preference:4.5}])
        assert.throws(()=>L.start(H.initial(),config),/homeGoal/);
      const d=place(H.initial({start:630}),'desk',{kind:'rest',duration:15});
      const desk=M.stations.desk[0];
      const select=opts=>L.decide(d,desk,L.start(d,{...quiet,...opts}));
      const targets=select({});
      const inactive=select({mode:'weekday',preference:0});
      assert.deepEqual(inactive.rows,targets.rows);
      assert.equal(inactive.best.job.input.duration,60);
      assert.equal(inactive.best.job.id,'sofa');
      const active=select({mode:'weekday',preference:80});
      assert.equal(active.unaided.job.id,targets.best.job.id);
      assert.equal(active.best.job.id,'desk');
      assert.equal(active.reason,'rhythm');
      assert.equal(active.pattern.current,'work');
      assert.equal(active.pattern.elapsed,15);
      assert.equal(active.best.score,active.best.neutral+active.best.cost.rhythm);
      const missing=first(H.initial({start:225}),{mode:'weekend',minutes:10});
      assert.equal(missing.pattern,null);
      assert.deepEqual(missing.rows,first(H.initial({start:225}),{minutes:10}).rows);
      const report=runGame(H.initial(),{mode:'weekday',minutes:30,preference:92});
      assert(report.steps.some(r=>r.reason==='rhythm'));
      assert.equal(report.steps[1].pattern.current,'eat');
      assert.equal(report.steps[1].pattern.elapsed,10);
      assert.deepEqual(runGame(H.initial()).day,runGame(H.initial(),{mode:'weekend',preference:0}).day);
      const [header,...csv]=(await V.csv(report).text()).trimEnd().split(String.fromCharCode(10)).map(s=>s.split(','));
      assert(csv.every(row=>row.length===header.length));
      assert.equal(csv.filter(r=>r[header.indexOf('top_without_atus')]==='1').length,report.steps.length);
      for(const row of csv){
        const get=k=>Number(row[header.indexOf(k)]);
        assert(Math.abs(get('score_without_atus')+get('atus_cost')-get('score'))<2e-6);
      }
    })().catch(e=>{console.error(e);process.exitCode=1});
    """
    )


def test_autoplay_compares_equally_timed_forecasts_and_reacts_to_the_current_body():
    run(
        LIVING
        + """
    const d=H.initial();
    const snapshot=JSON.stringify(d);
    const proposal=first(d);
    assert.equal(proposal.best.job.id,'table');
    assert.equal(proposal.best.job.pickup,'fridge');
    assert.equal(proposal.reason,'carbs');
    assert.equal(proposal.now.carbs,0);
    assert.equal(proposal.best.after.carbs,25.1);
    assert.equal(proposal.best.job.input.items[0].id,'apple');
    const drink=place(d,'sink',{kind:'water',duration:2,amount:125});
    assert.equal(first(drink).best.job.input.items[0].id,'pie');
    assert.equal(first(H.wait(d,2)).best.job.input.items[0].id,'apple');
    assert(!first(d,{food:'leftovers'}).rows.some(r=>r.job.id==='table'));
    assert.throws(()=>first(d,{food:'__proto__'}),/food/);
    const menu=first(d,{carbs:60}).rows.flatMap(r=>r.job.input.items?.map(x=>x.id)||[]);
    assert.deepEqual(new Set(menu),new Set(F.labels));
    assert.equal(proposal.base.after.carbs,0);
    for(const r of proposal.rows){
      const next=L.visit(d,M.spawn,r.job).day;
      const future=H.wait(next,proposal.horizon-next.at);
      assert.deepEqual(r.after,L.state(future,L.start(d)));
      assert.equal(r.metres,next.metres);
    }
    assert.deepEqual(proposal,first(d));
    assert.equal(JSON.stringify(d),snapshot);
    const quietDay=first(d,quiet);
    assert.equal(quietDay.best.job.id,'sofa');
    assert(!quietDay.rows.some(r=>['bike','table'].includes(r.job.id)));
    assert.equal(quietDay.best.job.input.duration,60);
    assert.equal(first(H.wait(d,180),quiet).best.job.id,'toilet');
    const sleepy=H.initial(H.fresh({},1320,330,5));
    assert.equal(first(sleepy,quiet).best.job.id,'bed');
    assert.equal(first(d,{...quiet,roomCO2:450}).best.job.id,'window');
    assert.equal(first(H.climate(d,36),quiet).best.job.id,'sink');
    const finished=runGame(d);
    const hot=runGame(H.climate(d,33));
    assert.notDeepEqual(finished.steps.map(x=>x.best.job.id),hot.steps.map(x=>x.best.job.id));
    const physiology=H.replay(JSON.parse(A.dump({day:finished.day,lights:'auto',player:P.initial()})));
    assert.deepEqual(physiology.run.data,finished.day.run.data);
    assert.equal(H.value(physiology,'roomCO2'),H.value(finished.day,'roomCO2'));
    """
    )


def test_autoplay_features_use_only_committed_minutes_and_known_action_inputs():
    run(
        LIVING
        + """
    require('./hwm_home_forecast');
    const X=HWMStudio.HomeForecast;
    const d=H.walk(place(H.initial(),'sink',{kind:'water',amount:360,duration:3}),74.9);
    const plan=L.start(d,{minutes:60,carbs:60});
    const group=L.menu(d,M.spawn,plan);
    const snapshot=JSON.stringify(d);
    const history=X.history(d);
    const context=X.context(d);
    const rows=group.rows.map(r=>X.action(d,r));
    assert(rows[0].every(x=>x===0));
    assert.equal(rows[1][0],1);
    assert.equal(history.length,9);
    assert.equal(history[0].length,18);
    assert(history.slice(0,8).flat().every(x=>x===0));
    assert.equal(history.at(-1)[0],1);
    assert.equal(context.length,14);
    assert(rows.length>20&&rows.every(x=>x.length===19&&x.every(Number.isFinite)));
    assert.equal(snapshot,JSON.stringify(d));
    const hidden=structuredClone(d);
    for(const series of Object.values(hidden.run.data))series.fill(NaN,d.at+1);
    assert.deepEqual(X.history(hidden),history);
    assert.deepEqual(X.context(hidden),context);
    for(const [i,r] of group.rows.entries()){
      const block={...r,score:Infinity,after:{},evaluate(){throw Error('Read an outcome')}};
      assert.deepEqual(X.action(hidden,block),rows[i]);
      const exact=r.evaluate();
      const forecast=X.read(exact,plan);
      const v=Object.fromEntries(X.keys.map((k,j)=>[k,forecast[j]]));
      assert.deepEqual(L.assess(group,r,v).after,L.state(exact,plan));
    }
    """
    )


def test_home_forecast_ranking_rechecks_candidates_and_uses_actual_transitions():
    run(
        LIVING
        + """
    for(const k of ['home_forecast_data','home_forecast','home_search','home_forecast_view'])
      require('./hwm_'+k);
    const S=HWMStudio,N=S.HomeSearch,X=S.HomeForecast;
    const options={minutes:30,carbs:60};
    const day=H.initial({person:{flow:3.7}});
    const control=H.initial();
    const compare={...options,search:'compare'}, quick={...options,search:'shortlist'};
    const group=first(day,options);
    const complete=first(day,compare);
    const swift=first(day,quick);
    const size=group.rows.length;
    assert(size>30);
    assert.deepEqual(complete.rows.map(({model,...rest})=>rest),group.rows);
    assert.deepEqual(swift.rows,complete.rows.filter(r=>r.model.keep));
    assert.deepEqual(swift.best.job,group.best.job);
    assert.equal(swift.search.checked,4);
    assert.equal(swift.search.total,size);
    assert.equal(swift.rows.filter(r=>r===swift.base).length,1);
    const full=first(control,compare);
    assert.deepEqual(full.rows,complete.rows);
    assert.notEqual(H.value(day,'flow'),H.value(control,'flow'));
    const sample=L.menu(day,M.spawn,L.start(day,quick));
    const chosen=sample.rows.find(r=>r.job.id==='bike');
    const readings=X.read(chosen.evaluate(),sample.plan);
    assert.deepEqual(readings,complete.rows.find(r=>r.job.input.kind==='ergometer'&&
      r.job.input.amount===chosen.job.input.amount).model.actual);
    let count=0;
    for(const r of sample.rows){
      const call=r.evaluate;
      r.evaluate=()=>{count++;return call();};
    }
    assert.equal(N.screen(sample).rows.length,4);
    assert.equal(count,4);
    const ref=sample.base.evaluate(),values=X.read(ref,sample.plan);
    const prediction=N.propose(sample,values);
    const reverse=N.propose({...sample,rows:[...sample.rows].reverse()},values).reverse();
    for(const [i,r] of prediction.entries()){
      assert.deepEqual(r.output,reverse[i].output);
      if(r.row===sample.base)assert.deepEqual(r.output,values);
    }
    const next=L.visit(day,M.spawn,swift.best.job);
    const manual=L.visit(day,M.spawn,group.best.job);
    assert.deepEqual(next,manual);
    assert.equal(day.at,0);
    """
    )


def test_home_forecast_falls_back_when_history_limits_or_model_require_it():
    run(
        LIVING
        + """
    for(const k of ['home_forecast_data','home_forecast','home_search'])
      require('./hwm_'+k);
    const S=HWMStudio, d=H.initial();
    const trial=(input,reason,plan={})=>{
      const base=first(input,plan);
      const v=first(input,{...plan,search:'shortlist'});
      assert.equal(v.search.reason,reason);
      assert.equal(v.search.total,v.search.checked);
      assert.deepEqual(v.rows,base.rows);
    };
    assert.throws(()=>first(d,{search:'invent'}),/homeGoal/);
    trial(H.initial({person:{age:76}}),'profile');
    trial(H.initial({person:{renal:{delay:7}}}),'profile');
    trial(H.initial({person:{renal:{concentration:0}}}),'profile');
    const demo=H.initial({person:{flow:3.7,renal:D.kidney()}});
    const same=first(demo,{search:'compare'});
    assert(!same.search.reason);
    assert.deepEqual(same.rows.map(({model,...r})=>r),first(demo,{}).rows);
    trial(H.initial({at:1435}),'horizon',{minutes:5});
    trial(H.climate(d,27,100),'history');
    trial(place(d,'sink',{kind:'water',amount:1200,duration:3}),'history');
    trial(d,'diary',{mode:'weekday',history:true});
    const data=S.HomeForecastData;
    S.HomeForecastData=null;
    trial(d,'model');
    S.HomeForecastData={...data,weights:{}};
    trial(d,'model');
    S.HomeForecastData={...data,weights:{...data.weights,'mapping.4.bias':Array(7).fill(NaN)}};
    trial(d,'model');
    S.HomeForecastData=data;
    const meal=place(d,'table',{kind:'meal',...F.meal([F.entry('apple',1)])});
    const interrupted=H.until(d,meal.log.at(-1),3);
    const c=first(interrupted,{search:'compare'});
    assert.equal(c.search.reason,null);
    assert(c.rows.every(r=>r.model.output.every(Number.isFinite)));
    """
    )


def test_autoplay_projection_matches_manual_steps_and_exposure_to_the_horizon():
    run(
        LIVING
        + """
    let d=H.sweatModel(H.climate(H.initial(),29,73,1.6),true);
    d=place(d,'sink',{kind:'water',amount:300,duration:3});
    d=H.walk(d,73);
    const old=JSON.stringify(d), horizon=d.at+30, point=M.stations.table[0];
    const trials=[
      [{legs:[1,3],position:point},{id:'table',input:{kind:'meal',...F.meal([F.entry('pie',1)])}}],
      [{legs:[1],position:M.stations.desk[0]},{id:'desk',input:{kind:'rest',duration:11}}],
      [{legs:[],position:point},{id:'wait',input:{kind:'rest',duration:15}}],
      [{legs:[1],position:M.stations.window[0]},{id:'window',input:{opening:100}}],
      [{legs:[3],position:M.stations.window[0]},{id:'window',input:{opening:50}}],
      [{legs:[4],position:M.stations.toilet[0]},{id:'toilet',input:{kind:'void',amount:100}}],
      [{legs:[3],position:M.stations.bike[0]},{id:'bike',input:{kind:'ergometer',amount:100,duration:15}}]
    ];
    for(const [route, job] of trials){
      let manual=d;
      for(const m of route.legs)manual=H.walk(manual,m);
      if(job.id==='window')manual=H.vent(manual,job.input.opening);
      else if(job.id==='wait')manual=H.wait(manual,job.input.duration);
      else manual=H.use(manual,route.position,job.id,job.input);
      const proj=H.project(d,route,job,horizon);
      assert.equal(proj.end,manual.at);
      assert.deepEqual(H.project(d,route,job).day,manual);
      const full=H.wait(manual,horizon-manual.at);
      const short=proj.day;
      assert.equal(short.at,horizon);
      assert.equal(short.run.n,horizon);
      assert.equal(short.pending,full.pending);
      assert.deepEqual(short.events,full.events);
      assert.deepEqual(short.log,full.log);
      for(const k of Object.keys(full.run.data))
        assert.deepEqual(short.run.data[k],full.run.data[k].slice(0,horizon+1),k);
      for(let at=d.at;at<=horizon;at++)
        assert.equal(H.value(short,'roomCO2',at),H.value(full,'roomCO2',at));
    }
    assert.throws(()=>H.project(d,...trials[0],d.at),/time/);
    assert.equal(old,JSON.stringify(d));
    """
    )


def test_autoplay_accounts_for_walking_carryover_interrupted_plates_and_in_flight_intake():
    run(
        LIVING
        + """
    const d=H.initial(),p=first(H.walk(d,74.95));
    assert.equal(p.best.end,11);
    assert.equal(p.best.job.input.duration,10);
    const moved=L.visit(H.walk(d,74.95),M.spawn,p.best.job);
    assert.deepEqual(moved.day.log.map(r=>r.id),['walk','table']);
    assert.deepEqual(moved.position,HWMStudio.HomeTray.approach);
    const meal={kind:'meal',...F.meal([F.entry('pie',468,'grams')],20)};
    const x=place(d,'table',meal);
    assert(!first(x).rows.some(r=>r.job.id==='table'));
    const part=H.until(d,x.log[0],1);
    const g=runGame(part,{...quiet,carbs:45,minutes:15});
    const start=g.steps[0];
    assert.equal(start.now.carbs,15);
    assert.equal(start.best.job.input.resumeAt,0);
    assert.equal(start.best.job.input.amount,30);
    assert.equal(start.best.job.input.items,undefined);
    const lang={t:(ko,en)=>en,at:(start,at)=>start+at};
    assert(V.forecast(start,part,lang).includes('Remaining Orion Choco Pie · 46.8 g'));
    V.csv(g).text().then(text=>{
      assert(text.includes('pie@46.8,0,'));
      assert(!text.includes('pie@468,0,'));
    }).catch(e=>{console.error(e);process.exitCode=1});
    assert.equal(L.state(g.day,g.plan).carbs,45);
    assert.equal(H.leftovers(g.day)[0].left,17);
    const entry=H.initial({events:x.events,at:4});
    const ongoing=first(entry);
    assert.equal(ongoing.now.carbs,60);
    assert.equal(ongoing.base.after.carbs,300);
    assert(!ongoing.rows.some(r=>['bed','table'].includes(r.job.id)));
    assert.equal(first(H.wait(x,110)).now.carbs,150);
    """
    )


def test_autoplay_closes_at_the_requested_boundary_and_respects_full_event_logs():
    run(
        LIVING
        + """
    let d=H.initial();
    for(let i=0;i<D.maxEvents;i++)d=place(d,'sink',{kind:'water',amount:10,duration:1});
    const g=runGame(d);
    assert.equal(g.day.events.length,D.maxEvents);
    assert(g.steps.every(s=>s.rows.every(r=>['wait','window','sofa'].includes(r.job.id))));
    assert.throws(()=>first(H.climate(d,32)),/count/);
    const late=runGame(H.initial({at:1435}),{minutes:5});
    assert.equal(late.day.at,1440);
    assert.equal(late.steps[0].horizon,1440);
    const brief=runGame(H.walk(H.initial(),74.99),{minutes:5});
    assert.equal(brief.day.at,5);
    assert(brief.steps.every(c=>c.rows.every(r=>r.end<=5)));
    const longer=runGame(H.wait(H.initial(),165),{...quiet,minutes:180});
    assert(longer.steps.some(c=>c.best.job.id==='basin'));
    assert(longer.day.events.length<=D.maxEvents);
    """
    )


def test_leftovers_use_the_original_rate_and_check_the_source_on_restore():
    run(
        HOME_COMMANDS
        + """
    const {HomePlayer:B}=HWMStudio;
    const base=H.initial();
    const meal=(items,dt=20)=>({kind:'meal',...F.meal(items,dt)});
    const table=(d,input)=>place(d,'table',input);
    const split=(d,input,n)=>H.until(d,table(d,input).log.at(-1),n);
    const pack=meal([F.entry('pie',12)]);
    const uninterrupted=table(base,pack);
    // Without a gap or other action, splitting a visit is an accounting
    // change. Compare every minute, including the two-hour tail.
    for(let cut=1;cut<pack.duration;cut++){
      const begun=split(base,pack,cut);
      const joint=table(begun,H.resume(begun,0));
      for(const [key,trace] of Object.entries(uninterrupted.run.data)){
        const other=joint.run.data[key];
        assert.equal(trace.length,other.length);
        assert(trace.every((x,i)=>Math.abs(x-other[i])<1e-9),key);
      }
    }
    const first=split(base,pack,10);
    const later=H.vent(H.wait(first,30),25,4);
    const second=split(later,H.resume(later,0),3);
    assert.deepEqual(H.leftovers(second).map(p=>[p.at,p.eaten,p.left]),[[0,13,7]]);
    assert.deepEqual(H.leftovers(second,40),H.leftovers(first));
    assert.deepEqual(H.leftovers(second,5),[]);
    assert.equal(H.leftovers(second)[0].source.items[0].grams,468);
    assert.deepEqual(second.log.map(x=>x.resumeAt),[undefined,undefined,0]);
    const last=H.resume(second,0);
    assert.equal(last.duration,7);
    assert.equal(last.amount,105);
    assert.equal(last.sugars,58.8);
    const final=table(second,last);
    assert.deepEqual(H.leftovers(final),[]);
    assert.deepEqual(H.leftovers(H.through(final,2)),H.leftovers(second));
    assert.equal(final.events.filter(e=>e.kind==='meal').reduce((s,e)=>s+e.amount,0),300);
    assert.equal(final.events.filter(e=>e.kind==='meal').reduce((s,e)=>s+e.sugars,0),168);
    assert.equal(final.run.data.glucose[40],later.run.data.glucose[40]);
    const dump=day=>A.dump({day,player:B.initial(),lights:'auto'});
    assert.equal(JSON.parse(dump(first)).format,'hwm.home/1');
    for(const d of [first,second,final]){
      const data=dump(d),restored=A.load(data).day;
      assert.equal(dump(restored),data);
      assert.deepEqual(restored.log,d.log);
      assert.deepEqual(restored.events,d.events);
      assert.deepEqual(restored.run.data,d.run.data);
    }
    assert.equal(JSON.parse(dump(final)).format,'hwm.home/6');
    for(const when of [-1,1,10,40,43,null,'0'])assert.throws(()=>H.resume(second,when),/homeLeftover/);
    for(const n of [0,1.5,8,null,'1'])assert.throws(()=>H.resume(second,0,n),/homeLeftover/);
    for(const change of [
      raw=>raw.visits[2][9]=1,
      raw=>raw.visits[2][9]=null,
      raw=>raw.visits[2][9]='0',
      raw=>raw.visits[2][9]=40,
      raw=>raw.visits[3][9]=40,
      raw=>raw.visits[3][4].gi=.9,
      raw=>raw.visits[1].push(0),
      raw=>raw.format='hwm.home/5',
      raw=>raw.visits[0].push(0),
      raw=>raw.visits[2][4].amount=50,
      raw=>raw.visits[2][4].offer.items[0].grams=450,
    ]){
      const raw=JSON.parse(dump(final));
      change(raw);
      assert.throws(()=>A.load(JSON.stringify(raw)),/homeFile/);
    }
    assert.throws(()=>table(final,last),/homeLeftover/);
    assert.throws(()=>table(second,H.resume(first,0)),/homeLeftover/);
    assert.throws(()=>table(second,{...last,gi:1}),/homeLeftover/);
    assert.throws(()=>place(second,'fridge',last),/homeLeftover/);
    // A second, identical order is a separate physical plate.
    const two=split(first,pack,6);
    assert.deepEqual(H.leftovers(two).map(p=>p.left),[10,14]);
    const three=table(two,H.resume(two,0,1));
    assert.deepEqual(H.leftovers(three).map(p=>[p.at,p.left]),[[10,14],[0,9]]);
    assert.deepEqual(H.leftovers(table(three,H.resume(three,10))),H.leftovers(three).slice(1));
    // Known weights may not map back through 0.1 g nutrition rounding.
    const mix=meal([F.entry('egg',2),F.entry('gimbap'),F.entry('juice')],17);
    const start=split(base,mix,2);
    assert.equal(start.log[0].action.items,undefined);
    const next=split(H.wait(start,7),H.resume(start,0),4);
    const stop=table(A.load(dump(next)).day,H.resume(next,0));
    const doses=stop.events.filter(e=>e.kind==='meal');
    for(const k of F.fields)if(mix[k]!==undefined)
      assert(Math.abs(mix[k]-doses.reduce((s,e)=>s+e[k],0))<1e-9,k);
    assert.deepEqual(H.leftovers(stop),[]);
    for(const [station,input] of [['sink',{kind:'water',amount:333,duration:20}],
        ['table',{kind:'meal',amount:75,duration:12}],['fridge',pack]]){
      const row=place(base,station,input).log[0];
      assert.deepEqual(H.leftovers(H.until(base,row,3)),[]);
    }
    """
    )


def test_references_to_leftovers_bind_in_order_and_reject_ambiguous_plates():
    run(
        HOME_COMMANDS
        + """
    const start=H.initial();
    const split=(d,items)=>H.until(d,place(d,'table',{kind:'meal',...F.meal(items,20)}).log.at(-1),10);
    const pies=[F.entry('pie',12)];
    const first=split(start,pies);
    const repeat=split(first,pies);
    const mixed=split(first,[F.entry('gimbap'),F.entry('egg',2)]);
    const request=(s,day=first)=>read(s,{...record,day});
    (async()=>{
      for(const raw of ['남은 거 먹어','마저 먹자','식탁에 남겨 둔 음식을 이어 먹기',
          'finish the leftovers','eat leftover choco pie','finish the leftovers at the table']){
        const {jobs}=await request(raw);
        assert.deepEqual(jobs,[{id:'table',input:H.resume(first,0)}]);
      }
      const p=await request('식탁에 남은 거 3분만 먹고 20분 쉬고 남은 거 마저 먹기');
      assert.deepEqual(p.jobs.map(j=>[j.id,j.input.duration,j.input.resumeAt]),
        [['table',3,0],['sofa',20,undefined],['table',7,0]]);
      const q=await request('남은 초코파이 마저 먹고 한 시간 뒤 소변',mixed);
      assert.deepEqual(q.jobs.map(j=>j.id),['table','sofa','toilet']);
      assert.equal(q.jobs[0].input.resumeAt,0);
      assert.equal(q.jobs[0].input.amount,150);
      assert.equal(q.jobs[1].input.duration,60);
      await assert.rejects(()=>request('남은 거 먹어',start),/homeLeftover/);
      await assert.rejects(()=>request('남은 거 먹어',mixed),/homeChoice/);
      await assert.rejects(()=>request('남은 김밥 마저 먹어',mixed),/homeLeftover/);
      await assert.rejects(()=>request('남은 초코파이 마저 먹어',repeat),/homeChoice/);
      await assert.rejects(()=>request('남은 초코파이 12분만 먹어'),/homeLeftTime/);
      await assert.rejects(()=>request('남은 거 먹고 남은 거 먹어'),/homeLeftover/);
      for(const raw of ['남은 초코파이 한개 먹어','남은 초코파이는 먹지 마','do not eat the leftovers'])
        await assert.rejects(()=>request(raw),/homeLeftSyntax/);
    })().catch(e=>{console.error(e);process.exitCode=1;});
    """
    )


def test_window_prompts_compose_with_other_visits_and_preserve_the_clock():
    run(
        HOME_COMMANDS
        + """
    require('./hwm_home_compare');
    const {HomeCompare:B,HomeResponse:W}=HWMStudio;
    (async()=>{
      const orig=A.dump(record);
      for(const req of ['거실 창문 앞으로 가','창문으로 걸어가','go to the window'])
        assert.equal((await read(req)).id,'window');
      assert.equal((await read('실내 CO₂')).menu,'window');
      assert.equal((await read('환기')).menu,'window');
      const half=await read('창문을 반만 열고 실내 자전거 100W 10분 탄 뒤 닫아');
      const steps=jobs=>jobs.map(j=>[j.id,j.input?.opening??j.input?.duration]);
      assert.deepEqual(steps(half.jobs),[['window',50],['bike',10],['window',0]]);
      const {queue,choices}=B.schedule(record.day,half.jobs);
      assert.deepEqual(queue.map(j=>[j.at,j.minutes]),[[0,0],[0,10],[10,0]]);
      assert.deepEqual(choices,[1]);
      assert.equal(W.duration(half.jobs[0]),0);
      for(const s of ['창문 30분 열어 둬','30분 동안 창문을 열어 줘','30분 환기해 줘',
            '창문 열고 30분 뒤에 닫기','open the window for 30 minutes','ventilate for 30 minutes',
            'open the window then in 30 minutes close it']){
        assert.deepEqual(steps((await read(s)).jobs),
          [['window',100],['wait',30],['window',0]],s);
      }
      const combo=await read('비 오게 하고 창문 열고 물 마시고 한 시간 뒤에 닫기');
      assert.equal(combo.setup.sky,'rain');
      assert.deepEqual(steps(combo.jobs),[['window',100],['sink',undefined],['wait',60],['window',0]]);
      assert.equal(combo.jobs[1].input.amount,250);
      const gated=await read('창문을 37% 열고 물 400mL 마시고 방광이 200mL 차면 소변 보고 손 씻기');
      assert.deepEqual(gated.jobs.map(j=>j.id),['window','sink','wait','toilet','basin']);
      assert.equal(gated.jobs[0].input.opening,37);
      assert.equal(gated.jobs[2].gate.level,200);
      const earlier=H.vent(record.day,62,4.5);
      const setup=await read('저녁 7시, 실내 26도, 비 오게 하고 실내 자전거 100W 30분 타고 거실 창문으로 가',
                              {...record,day:earlier});
      assert.equal(setup.setup.day.opening,62);
      assert.equal(setup.setup.day.maxAch,4.5);
      assert.deepEqual(setup.jobs.at(-1),{id:'window',visit:true});
      for(const raw of ['창문 101% 열어','창문 열지 말고 커피 한잔','do not open window',
                        '창문 30% 닫아','0분 환기해줘','5시간 환기해줘','창문 열고 닫지 말고 물 마셔']){
        await assert.rejects(read(raw),e=>['window','roomSyntax','duration'].includes(e.message),raw);
      }
      assert.equal(A.dump(record),orig);
    })().catch(e=>{console.error(e);process.exitCode=1});
    """
    )


def test_home_setting_prefix_is_checked_before_each_route():
    run(
        HOME_COMMANDS
        + """
    (async()=>{
      const earlier=A.dump(record);
      const common='김밥 한 줄 먹고 한 시간 뒤 쉬를 할때';
      const {jobs,setup}=await read('저녁 여덟 시 반, 비 오게 하고 실내 25도 습도 65%, 바람 0.7m/s, 조명 켜고 '+common);
      const {day,lights,sky,rebased,minutes}=setup;
      assert.equal(day.start,1230);
      assert.equal(day.pending,13.5);
      assert.equal(day.metres,13.5);
      assert.equal(day.at,0);
      assert.equal(minutes,0);assert(rebased);
      assert.deepEqual(day.events,[]);
      assert.deepEqual([day.temperature,day.humidity,day.air,sky,lights],[25,65,.7,'rain','on']);
      assert.deepEqual(jobs,(await read(common)).jobs);
      assert.deepEqual(jobs.map(j=>j.input.kind),['meal','rest','void']);
      const en=await read('8:30 PM, rainy, lights on, 25 °C, 65% RH, air speed 0.7 m/s, open the fridge');
      assert.deepEqual(en.setup,setup);
      assert.deepEqual(en.jobs,[{id:'fridge',visit:true}]);
      assert.deepEqual(await read('창밖에 눈 내려 줘'),{sky:'snow'});
      assert.deepEqual(await read('서 있는 자세 보여줘'),{stance:true});
      for (const [phrase,baseline,task] of [
        ['평소 머리 속도 8 mm/s, 폼 패드 위에서 눈 감고 서 있어',8,'CF'],
        ['기준 머리속도 4mm/초',4,'OR'],
        ['baseline head speed 11 mm/s, stand on foam with eyes closed',11,'CF'],
        ['Baseline head speed 5.8 mm/s, stand with eyes closed',5.8,'CR'],
      ])assert.deepEqual(await read(phrase),{stance:true,baseline,task},phrase);
      for(const [phrase,task] of [
        ['눈을 감고 서 있어','CR'],['눈 감고 폼 패드 위에 서기','CF'],
        ['폼 위에서 눈 감고 가만히 서 있어 줘','CF'],['단단한 바닥에서 눈 뜨고 서기','OR'],
        ['말랑한 바닥에서 균형을 보여 줘','OF'],['stand on foam with eyes closed','CF'],
        ['Stand still with eyes open on foam pads','OF'],['show standing balance with eyes closed','CR'],
        ['stand on a hard floor','OR'],['close my eyes and stand still','CR'],
      ])assert.deepEqual(await read(phrase),{stance:true,task},phrase);
      assert.deepEqual(await read('에어컨 켜 줘'),{menu:'air'});
      for(const question of ['옷이 얼마나 젖었어?', '옷에 땀이 얼마나 남았어?', 'How wet is my shirt?'])
        assert.deepEqual(await read(question),{shirt:{fabric:null,map:false}});
      for(const phrase of ['면 셔츠 수분 지도','cotton shirt moisture map'])
        assert.deepEqual(await read(phrase),{shirt:{fabric:'cotton',map:true}});
      assert.deepEqual(await read('폴리에스터 셔츠 입어'),{shirt:{fabric:'polyester',map:false}});
      assert.deepEqual(await read('show me the polyester shirt'),{shirt:{fabric:'polyester',map:false}});
      const morning=await read('오전 열한시 삼십분, 방 온도 스물네도, 습도 오십오%, 커피 한 잔');
      assert.equal(morning.setup.day.start,690);
      assert.equal(morning.setup.day.temperature,24);
      assert.equal(morning.setup.day.humidity,55);
      assert.deepEqual(morning.jobs.map(j=>j.input.kind),['coffee']);
      assert.equal((await read('실내 온도를 2.5도 올려 줘')).setup.day.temperature,24.5);
      assert.equal((await read('lower room temperature by 2 degrees')).setup.day.temperature,20);
      assert.equal((await read('온도 29도로 올려줘')).setup.day.temperature,29);
      assert.equal((await read('온도 29, 습도 0%, 풍속 초속 1.5미터')).setup.day.air,1.5);
      assert.equal((await read('밤 12시로 설정해 줘')).setup.day.start,0);
      assert.equal((await read('오후 12시')).setup.day.start,720);
      assert.equal(A.dump(record),earlier);
      for(const [raw,code] of [
        ['평소 머리속도 11.1 mm/s','stanceSpeed'], ['baseline head speed 7.05 mm/s','stanceSpeed'],
        ['기준 머리속도 3.9mm/s','stanceSpeed'],['평소 머리속도 8mm/s, 물 마셔','stanceSpeed'],
        ['실내 28도, 온도 25도','roomDuplicate'], ['실내 19도','heat'],['방 온도 3도 내려 줘','heat'],
        ['습도 75.5%','roomStep'],['풍속 0 m/s','air'],['92°F, drink water','roomSyntax'],
        ['air speed 2 km/h, drink water','roomSyntax'],['오후 25시, 김밥 한 줄','roomClock'],
        ['비 오는 날, 시각 2:99','roomClock'],['자정, 12시, 물 한 잔','roomDuplicate'],
        ['밤 8시, 습도 140%, 물 한 잔','humidity'],['커피 한 잔 마시고 불 켜줘','roomSyntax'],
        ['에어컨 켜고 물 한잔','roomSyntax'],['조명 켜지 말고, 커피 한 잔','roomSyntax'],
        ['실내 온도 24.1도, 김밥 한 줄','roomStep'],[' '.repeat(1)+'a'.repeat(481),'long']
      ])await assert.rejects(read(raw),e=>e.message===code,raw);
      assert.equal(A.dump(record),earlier);
    })().catch(e=>{console.error(e);process.exitCode=1});
    """
    )


def test_home_command_advances_awake_time_in_old_climate_and_preserves_the_day():
    run(
        HOME_COMMANDS
        + """
    (async()=>{
      const until=(await read('오후 2시까지')).setup;
      assert.equal(until.minutes,360);
      assert(!until.rebased);
      assert.deepEqual(until.day.log.map(r=>r.end-r.at),[240,120]);
      const day=place(H.climate(H.initial({person,start:1418}),26,73,1.8),'sink',
        {kind:'water',amount:350,duration:3});
      const past={...record,day};
      const before=A.dump(past);
      const {setup,jobs}=await read('새벽 1시, 온도 31도, 습도 45%, 조명 끄고 물 한 잔',past);
      assert.equal(setup.minutes,79);
      assert.equal(setup.day.at,82);
      assert.equal(setup.day.start,1418);
      assert.equal(setup.day.temperature,31);
      assert.equal(setup.lights,'off');
      assert.deepEqual(setup.day.run,H.wait(day,79).run);
      const future=place(setup.day,jobs[0].id,jobs[0].input);
      assert.deepEqual(future.log.map(r=>[r.id,r.temperature,r.humidity]),
          [['sink',26,73],['wait',26,73],['sink',31,45]]);
      const file=A.dump({...past,...setup,day:future});
      assert.deepEqual(A.load(file).day.run,future.run);
      await assert.rejects(read('23:39, 온도 25도, 커피 한 잔',past),/time/);
      const saved=H.initial(H.fresh(person,480,360));
      const withHistory=await read('09:00',{...record,day:saved});
      assert.equal(withHistory.setup.day.at,60);
      assert.equal(withHistory.setup.day.events[0].awake,120);
      assert.equal(A.dump(past),before);
    })().catch(e=>{console.error(e);process.exitCode=1});
    """
    )


def test_home_dishwashing_spends_only_finished_table_plates_without_pre_washing():
    run(
        LIVING
        + """
    const start=H.initial();
    const eat=(d,v)=>place(d,'table',v);
    const clean=(d,duration)=>place(d,'sink',{kind:'dishes',duration});
    const meal={kind:'meal',...F.meal([F.entry('pie',1)],10)};
    const full=eat(start,meal);
    const cut=H.until(start,full.log[0],4);
    assert.deepEqual(H.sinkLoad(cut),{count:0,minutes:0});
    const firstWash=clean(cut,8);
    const second=eat(firstWash,meal);
    assert.deepEqual(H.sinkLoad(second),{count:1,minutes:3});
    const almost=eat(second,H.resume(second,0,3));
    assert.deepEqual(H.sinkLoad(almost),H.sinkLoad(second));
    const done=eat(almost,H.resume(almost,0));
    assert.deepEqual(H.sinkLoad(done),{count:2,minutes:6});
    assert.deepEqual(H.leftovers(done),[]);
    require('./hwm_home_mesh');
    require('./hwm_home_cup');
    require('./hwm_home_avatar');
    require('./hwm_home_dishes');
    const W=HWMStudio.HomeDishes;
    assert.equal(H.sinkLoad(eat(start,{kind:'meal',...F.meal([F.entry('milk',1)])})).count,0);
    const queue=H.dishQueue(done);
    assert.deepEqual(queue.map(r=>r.at),[12,0]);
    const one=W.schedule(queue,1);
    const resume=W.schedule(H.dishQueue(clean(done,1)),7);
    assert.deepEqual(W.sample(one,1),W.sample(resume,0));
    assert.equal(W.sample(resume,0).phase,1/3);
    assert.equal(W.sample(resume,2/7).washingAt,0);
    assert.equal(W.sample(resume,3/7).phase,1/3);
    assert.equal(W.sample(resume,5/7).washingAt,null);
    assert.equal(W.sample(resume,1).phase,1);
    const washed=clean(done,8);
    assert.deepEqual(H.sinkLoad(washed),{count:0,minutes:0});
    for(let i=1;i<8;i++){
      const partial=H.until(done,washed.log.at(-1),i);
      const left=Math.max(0,6-i);
      assert.deepEqual(H.sinkLoad(partial),{count:Math.ceil(left/3),minutes:left});
      assert.deepEqual(H.sinkLoad(washed,done.at+i),H.sinkLoad(partial));
      const saved=A.dump({day:partial,player:P.initial(),lights:'auto'});
      const back=A.load(saved).day;
      assert.deepEqual(H.sinkLoad(back),H.sinkLoad(partial));
      assert.deepEqual(back.run.data,partial.run.data);
    }
    assert.deepEqual(H.sinkLoad(washed,cut.at),H.sinkLoad(cut));
    assert.deepEqual(H.sinkLoad(H.through(washed,washed.log.length-2)),H.sinkLoad(done));
    assert.equal(H.sinkLoad(place(start,'fridge',meal)).count,0);
    assert.equal(H.sinkLoad(place(done,'basin',{kind:'wash'})).count,2);
    assert.equal(H.sinkLoad(H.initial({at:10,events:full.events})).count,0);
    assert.equal(HWMStudio.HomeRhythm.forecast(washed,'weekend').current,'household');
    const options={...quiet,pressure:90,bladder:500,retained:Math.round(H.value(done,'retained'))};
    const c=first(done,options);
    assert.equal(c.best.job.input.kind,'dishes');
    assert.equal(c.best.job.input.duration,6);
    assert.equal(c.reason,'cleanup');
    assert.equal(c.now.dishes,6);
    assert.equal(c.best.after.dishes,0);
    assert.equal(c.base.after.dishes,6);
    for(const s of [first(washed,options),first(cut,options),first(done,{...options,tidy:false})])
      assert(!s.rows.some(r=>r.job.input.kind==='dishes'));
    assert.throws(()=>first(done,{tidy:1}),/homeGoal/);
    """
    )


def test_home_dishwashing_uses_standing_met_and_does_not_add_drinking_or_steps():
    run(
        COMPARE
        + """
    const day=H.initial({person:{mass:70}});
    const dishes={id:'sink',input:{kind:'dishes',duration:10,amount:2}};
    const restDay=H.wait(day,10),active=use(day,dishes);
    assert.equal(D.demand(dishes.input,70),7);
    assert.equal(H.value(active,'steps'),0);
    assert.equal(H.value(active,'retained'),0);
    assert.equal(H.value(active,'water'),H.value(restDay,'water'));
    assert(H.value(active,'energy')>10&&H.value(active,'energy')<12);
    assert(H.value(active,'oxygen')>6.9&&H.value(active,'oxygen')<=7);
    assert(H.value(active,'roomCO2')>H.value(restDay,'roomCO2'));
    assert(H.value(active,'hr')>H.value(restDay,'hr'));
    const both=C.compare(day,[dishes,rest(4)]);
    assert.equal(both.sensor.reason,'kind');
    const pair=C.series(both,'energy')[10];
    assert.equal(pair.a,H.value(active,'energy'));
    assert.equal(pair.b,0);
    for(const thermal of [false,true]) {
      const cool=H.sweatModel(day,thermal);
      const hot=H.climate(cool,32,65,1);
      const warm=use(hot,dishes);
      assert(H.value(warm,'sweat')>0);
      assert.equal(H.value(warm,'retained'),-H.value(warm,'sweat'));
    }
    const partial=H.until(day,active.log[0],4);
    assert.deepEqual(H.initial({at:4,events:active.events}).events,partial.events);
    for(const key of ['steps','hr','energy','oxygen','glucose','bladder','roomCO2'])
      assert.equal(H.value(partial,key),H.value(active,key,4));
    for(const duration of [0,1.5,31])assert.throws(()=>place(day,'sink',{kind:'dishes',duration}));
    assert.throws(()=>place(day,'sink',{kind:'dishes',amount:4}));
    assert.throws(()=>place(day,'basin',{kind:'dishes'}),/location/);
    assert.throws(()=>D.check([...active.events,D.makeEvent('walk',2)]));
    assert.throws(()=>D.check([...active.events,D.makeEvent('asleep',1)]));
    """
    )


def test_home_dishwashing_prompts_keep_meals_grooming_and_rest_distinct():
    run(
        HOME_COMMANDS
        + """
    (async()=>{
      const before=A.dump(record);
      const expected={id:'sink',input:{kind:'dishes',amount:2,duration:10}};
      for(const s of ['싱크대에서 10분 설거지','그릇을 10분 동안 씻기',
          '부엌에 가서 설거지 10분 해 줘','Wash the dishes for ten minutes at the kitchen sink',
          'do dishes 10 min'])assert.deepEqual((await read(s)).jobs,[expected]);
      const route=(await read('초코파이 한 상자 먹고 주방에서 5분 설거지하고 한 시간 뒤 소변')).jobs;
      assert.deepEqual(route.map(j=>j.input.kind),['meal','dishes','rest','void']);
      assert.deepEqual(route.map(j=>j.input.duration),[20,5,60,undefined]);
      const en=(await read('Wash hands then do the dishes for 4 minutes then sleep')).jobs;
      assert.deepEqual(en.map(j=>j.id),['basin','sink','bed']);
      const stop=await read('Wash dishes for ten minutes, when heart rate exceeds 75 then stop washing dishes and rest for five minutes');
      assert.equal(stop.condition.context.during,true);
      assert.equal(stop.jobs[0].input.duration,10);
      assert.equal(stop.jobs[0].stopAt.metric,'hr');
      assert.equal(stop.jobs[1].input.duration,5);
      const ko=(await read('설거지 후 10분 쉬기')).jobs;
      assert.deepEqual(ko.map(j=>j.input.duration),[5,10]);
      for(const s of ['5분 설거지 10분','설거지 0분','설거지 30초','31분 설거지','wash dishes for 2.5 minutes','do dishes for an hour'])
        await assert.rejects(read(s),/dishTime/);
      assert.equal(A.dump(record),before);
    })().catch(e=>{console.error(e);process.exitCode=1});
    """
    )


def test_home_hand_washing_separates_demand_from_drinking_and_movement():
    run(
        COMPARE
        + """
    const day=H.initial({person});
    const wash={id:'basin',input:{kind:'wash',amount:2,duration:3}};
    const both=C.compare(day,[wash,rest(4),voidNow]);
    assert.equal(D.demand(wash.input,day.person.mass),7);
    assert.equal(both.sensor.reason,'kind');
    assert.deepEqual(C.series(both,'cgm'),[]);
    const pair=C.series(both,'energy')[3];
    assert(pair.a>0&&pair.b===0&&pair.at===3);
    const next=use(day,wash);
    assert.equal(H.value(next,'steps'),0);
    assert.equal(next.metres,day.metres);
    assert.deepEqual(next.events,[{at:0,...wash.input}]);
    assert.equal(H.value(next,'energy'),pair.a);
    assert(H.value(next,'hr')>day.person.hr);
    assert(H.value(next,'oxygen')>3.5&&H.value(next,'oxygen')<=7);
    assert(H.value(next,'water')<=0);
    assert.equal(H.value(next,'retained'),0);
    for(const thermal of [false,true]) {
      const cool=H.sweatModel(day,thermal);
      const hot=H.climate(cool,32,65,1);
      assert.equal(H.value(use(cool,wash),'sweat'),0);
      const warm=use(hot,wash);
      assert(H.value(warm,'sweat')>0);
      assert.equal(H.value(warm,'retained'),-H.value(warm,'sweat'));
    }
    const partial=H.until(day,next.log[0],2);
    const through=H.through(next,0);
    assert.deepEqual(through.events,next.events);
    assert.equal(partial.at,2);
    for (const k of ['hr','oxygen','steps','energy','bladder']){
        assert.equal(H.value(partial,k),H.value(next,k,2));
        assert.equal(H.value(through,k),H.value(next,k));
    }
    const reset=H.initial({person,events:next.events,at:2});
    assert.deepEqual(reset.events,partial.events);
    for(const duration of [0,1.1,6])assert.throws(()=>place(day,'basin',{kind:'wash',duration}));
    assert.throws(()=>place(day,'basin',{kind:'wash',amount:6}));
    assert.throws(()=>place(day,'sink',{kind:'wash'}),/location/);
    assert.throws(()=>place(day,'basin',{kind:'water'}),/location/);
    assert.throws(()=>D.check([...next.events,D.makeEvent('walk',2)]));
    assert.throws(()=>D.check([...next.events,D.makeEvent('asleep',1)]));
    """
    )


def test_home_hand_washing_chains_in_both_languages_and_validates_saved_visits():
    run(
        HOME_COMMANDS
        + """
    (async()=>{
      const original=A.dump(record);
      assert.deepEqual(await read('세면대로 가기'),{id:'basin'});
      assert.deepEqual(await read('go to the bathroom sink'),{id:'basin'});
      const morning=await read('손을 2분간 씻고 김밥 한 줄 먹고 한 시간 뒤 소변 보고 다시 손 씻기');
      assert.deepEqual(morning.jobs.map(j=>j.id),['basin','table','sofa','toilet','basin']);
      assert.deepEqual(morning.jobs.map(j=>j.input.duration),[2,10,60,undefined,1]);
      const later=await read('비 오는 저녁 7시, 손 씻고 냉장고 열어 줘');
      assert.equal(later.setup.sky,'rain');
      assert.equal(later.setup.day.start,19*60);
      assert.deepEqual(later.jobs.map(j=>j.id),['basin','fridge']);
      const wash=(await read('Wash my hands for two minutes then drink a glass of water')).jobs;
      assert.deepEqual(wash[0],morning.jobs[0]);
      assert.deepEqual(wash[1].id,'sink');
      for(const command of ['20초 손 씻기','wash hands for 6 minutes','손을 2.5분 씻고 물 마시기',
          '손을 0분간 씻고 침실로 가기','1분 손을 5분 씻고 화장실로 가기']){
        await assert.rejects(()=>read(command),/washTime/);
      }
      assert.equal(A.dump(record),original);
      const day=morning.jobs.reduce((d,j)=>place(d,j.id,j.input),record.day);
      assert.equal(day.at,74);
      assert.equal(day.run.samples[0].at,72);
      const file=A.dump({...record,day});
      assert.deepEqual(A.load(file).day.events,day.events);
      const altered=JSON.parse(file);
      altered.visits[0][4].amount=10;
      assert.throws(()=>A.load(JSON.stringify(altered)));
    })().catch(err=>{console.error(err);process.exit(1)});
    """
    )


def test_home_sink_poses_keep_both_arms_above_the_bowl_and_under_the_spout():
    run(
        """
    for (const m of ['home_mesh','home_room','home_cup','home_kitchen','home_avatar','home_wash','home_actor'])
      require('./hwm_'+m);
    const {HomeWash:W,HomeActor:A,HomeMesh:{Mat:T}}=HWMStudio;
    const p=at('basin'),occlusion=new Float32Array(12*8);
    const build=(phase,plan=false)=>A.build({p,phase:0,heading:0,walking:false,
        action:{id:'basin',kind:'wash',phase},plan,occlusion});
    const nozzle=[4.719,1.132,2.952];
    const spout=HWMStudio.HomeRoom.build().filter(g=>g.m===T.chrome&&g.points[0]>4.68);
    assert(spout.some(({points:pts})=>Math.hypot(...nozzle.map((x,j)=>pts[j]-x))<.001));
    assert.equal(W.wet(0),1);
    assert.equal(W.wet(.32),0);
    assert.equal(W.wet(.71),1);
    assert.equal(W.wet(1),0);
    const poseSample=()=>W.pose(.38).hands.map(h=>h.point(.013,.029,.017));
    assert.deepEqual(poseSample(),poseSample());
    for(let i=0;i<=45;i++){
      const phase=i/45,pose=W.pose(phase);
      const pieces=build(phase);
      assert.equal(pieces.filter(g=>g.m===T.nail).length,8);
      assert.equal(pieces.some(g=>g.m===T.foam),pose.foam>.003);
      for(const [idx,h] of pose.hands.entries()){
        const q=occlusion.slice(8*(8+idx),8*(9+idx));
        const elbow=[q[2]-p[1],q[1],p[0]-q[0]];
        for(const [joint,length] of [[h.shoulder,.28],[h.wrist,.261]]){
          assert(Math.abs(Math.hypot(...joint.map((v,j)=>v-elbow[j]))-length)<1e-6);
        }
      }
      for(const {points:s,m} of pieces){
        assert(s.every(Number.isFinite));
        if(![T.skin,T.linen,T.nail].includes(m))continue;
        for(let j=0;j<s.length;j+=6){
          const x=s[j+2]-p[1],y=s[j+1],z=p[0]-s[j];
          const r=Math.hypot((x+.009)/1.29,z+.519);
          if(r<.222)assert(y>(r<.198?W.height(x,z):1.056)+.002);
          if(Math.hypot(s[j]-nozzle[0],x)<.022)assert(y<nozzle[1]-.002);
        }
      }
      const hands=occlusion.slice(32,48);
      if(i%15===0){
         build(phase,true);
         assert.deepEqual(occlusion.slice(32,48),hands);
      }
    }
    """
    )


def test_condition_interrupts_food_at_the_first_active_tick_in_both_body_and_home():
    run(
        HOME_COMMANDS
        + r"""
    for(const m of ['world_view','home_response_view'])require('./hwm_'+m);
    const {HomeResponse:T,HomeResponseView:V,WorldResponse:R,ResponseLanguage:L}=HWMStudio;
    (async()=>{
      const s='초코파이 한 상자를 먹다가 혈당이 95를 넘으면 그만 먹고 한 시간 뒤 소변';
      const standard={mass:71.92,height:175,hr:57.31,glucose:88.9,flow:3.7,renal:D.kidney()};
      for(const [profile,dt] of [[{},9],[standard,10]]){
        const day=H.initial({person:profile}),base={...record,day};
        const {condition:r,jobs}=await read(s,base);
        const en=await read('eat a box of choco pies, if glucose exceeds 95 mg/dL stop eating and pee after 60 minutes',base);
        assert.deepEqual(jobs.map(j=>j.id),['table','sofa','toilet']);
        assert.deepEqual(jobs,en.jobs);
        assert.equal(jobs[0].input.duration,20);
        assert(!jobs[0].input.offer);
        assert.equal(r.input.duration,dt);
        assert.equal(r.input.offer.duration,20);
        assert.equal(r.delay,dt);
        assert.equal(r.end,dt+61);
        assert(r.a.hit.previous.value<=95 && r.a.hit.value>95);
        assert.equal(r.b.hit,null);
        assert.equal(r.b.to,19);
        const p=L.prepare(s,day.run);
        const w=R.run(p.basis,L.rules(p.gate,p.text,p.basis));
        assert.equal(r.a.hit.minute,w.records[0].hit.minute);
        const actual=T.resolveStop(day,jobs[0],jobs.slice(1));
        assert.deepEqual(actual.input,r.input);
        const consumed=place(day,'table',actual.input);
        const complete=actual.remaining.reduce((d,j)=>place(d,j.id,j.input),consumed);
        const v=complete.run.samples[0];
        assert.equal(v.at,dt+60);
        assert(Math.abs(v.mgDl-w.trial.after.samples[0].mgDl)<1e-10);
        assert.deepEqual(H.leftovers(complete).map(x=>x.left),[20-dt]);
        for(const key of Object.keys(day.run.data)){
          const trace=consumed.run.data[key];
          for(let i=0;i<=dt;i++)assert(Math.abs(trace[i]-r.context.main.future.run.data[key][i])<1e-9,key);
        }
        const rows=V.csv(r).trim().split('\r\n').map(x=>x.split(','));
        const columns=rows.shift();
        assert(rows.every(row=>row.length===columns.length));
        const watched=rows.filter(row=>row[0]==='A');
        assert.equal(watched.length,dt+1);
        assert.equal(+watched.at(-1)[columns.indexOf('first_match')],1);
        assert.equal(+watched.at(-1)[columns.indexOf('carbs_g')],dt*15);
        assert(Math.abs(+watched.at(-1)[columns.indexOf('taken')]-dt*23.4)<1e-9);
        assert(rows.filter(row=>row[0]==='B').every(row=>+row[columns.indexOf('taken')]===0));
        const held=T.evaluate(r.context,{...r.gate,hold:2});
        assert.equal(held.delay,dt+2);
        const last=H.value(r.context.main.future,'glucose',20);
        for(const level of [40,400,last]){
          const blocked=T.evaluate(r.context,{metric:'glucose',op:'ge',level});
          assert.equal(blocked.delay,null);
          assert.deepEqual(blocked.jobs,[]);
          assert.deepEqual(blocked.rows,[]);
          assert.throws(()=>T.resolveStop(day,{...jobs[0],stopAt:blocked.gate},[]),
            level===40?/homeStopEarly/:/homeStopMiss/);
        }
        assert.equal(day.at,0);
        assert.deepEqual(day.log,[]);
      }
    })().catch(e=>{console.error(e);process.exitCode=1;});
    """
    )


def test_arrival_rechecks_the_body_and_rebinds_any_remaining_food_to_the_real_plate():
    run(
        HOME_COMMANDS
        + """
    const T=HWMStudio.HomeResponse;
    (async()=>{
      const day=H.initial(),base={...record,day};
      const s='냉장고에서 초코파이 한 상자 꺼내서 식탁에서 먹다가 혈당이 95를 넘으면 그만 먹고 30분 쉬고 남은 거 마저 먹어';
      const {condition:r,jobs}=await read(s,base);
      assert.equal(jobs[0].pickup,'fridge');
      assert.equal(r.rows[0].input.duration,9);
      assert.equal(r.rows[2].input.duration,11);
      assert.equal(r.rows[2].input.resumeAt,0);
      assert.equal(r.end,50);
      const changed=T.evaluate(r.context,{...r.gate,hold:2});
      assert.equal(changed.rows[2].input.duration,9);
      assert.equal(changed.end,50);
      // Crossing 75 m before reaching the table changes the body's
      // glucose, the first match and the reference minute in the file.
      const arrived=H.walk(day,75);
      const after=jobs.slice(1).map(j=>({...j,hold:true}));
      const stop=T.resolveStop(arrived,jobs[0],after);
      assert.equal(stop.delay,10);
      assert.equal(stop.input.at,1);
      assert.equal(stop.remaining[1].input.resumeAt,1);
      assert.equal(stop.remaining[1].input.duration,10);
      assert(stop.remaining.every(j=>j.hold));
      const cut=place(arrived,'table',stop.input);
      const finish=stop.remaining.reduce((d,j)=>place(d,j.id,j.input),cut);
      assert.deepEqual(H.leftovers(finish),[]);
      assert.equal(finish.at,51);
      assert.equal(stop.end,finish.at);
      assert.deepEqual(A.load(A.dump({...base,day:finish})).day.log,finish.log);
      assert.equal(jobs[0].input.duration,20);
      const inputs=[
        ['물 500mL를 20분간 마시다가 방광이 110mL 차면 물 그만 마셔','sink',12,300],
        ['커피 100mg을 20분 동안 마시다가 카페인 농도가 0.1을 넘으면 커피 그만 마셔','coffee',8,40],
        ['실내 자전거 100W 30분 타다가 심박수가 110 이상이면 운동 중단하고 물 200mL','bike',2,100],
      ];
      for(const [text,id,dt,dose] of inputs){
        const q=await read(text,base);
        assert.equal(q.condition.delay,dt);
        assert.equal(q.jobs[0].id,id);
        assert.equal(q.condition.input.amount,dose);
        const button=T.stopPlan(day,q.jobs[0]);
        assert(button.delay>0 && button.delay<q.jobs[0].input.duration);
      }
      for(const bad of [
        '초코파이 한 상자 먹다가 혈당이 95를 넘으면 커피 중단',
        '혈당이 95를 넘으면 그만 먹어',
        '초코파이 한 상자 먹고 20분 쉬다가 혈당이 95를 넘으면 그만 먹어',
        '초코파이 한 상자 먹다가 혈당이 95를 넘으면 그만 먹지 마',
        '물 한 잔 마시다가 방광이 110mL 차면 물 그만 마셔',
        '초코파이 한 상자 먹다가 혈당이 95를 넘으면 그만 먹고 약물 투여',
      ])await assert.rejects(()=>read(bad,base),undefined,bad);
    })().catch(e=>{console.error(e);process.exitCode=1;});
    """
    )


def test_air_trigger_shares_an_activity_history_recomputes_and_stops_at_first_hit():
    run(
        HOME_COMMANDS
        + r"""
    for(const m of ['world_view','home_response_view'])require('./hwm_'+m);
    const {HomeResponse:T,HomeResponseView:V,WorldResponse:R}=HWMStudio;
    (async()=>{
      const day=H.initial(),base={...record,day},original=JSON.stringify(day);
      const text='실내 자전거 100W 30분 타고 창문을 열고 실내 CO₂가 500ppm 아래로 내려가면 닫아';
      const {jobs,condition:r}=await read(text,base);
      const {gate,context:{main,alternate:rest},alternate:closed}=r;
      assert.deepEqual(gate,{metric:'roomCO2',op:'lt',level:500,hold:0});
      assert.deepEqual(jobs.map(j=>j.id),['bike','window','wait','window']);
      assert.deepEqual(jobs[2],{id:'wait',gate});
      assert.deepEqual([jobs[1],jobs[3]],[T.windowJob(100),T.windowJob(0)]);
      assert.deepEqual([r.a.from,r.a.hit.minute,r.b.hit,r.b.to,r.delay,r.end],[30,56,null,270,26,56]);
      assert(r.a.hit.previous.value>=500 && r.a.hit.value<500);
      assert.deepEqual([main.cursor.opening,closed.cursor.opening],[100,0]);
      assert.equal(H.value(main.cursor,'roomCO2'),H.value(closed.cursor,'roomCO2'));
      assert.equal(main.cursor.run,closed.cursor.run);
      assert.deepEqual(main.future.run.data.oxygen,closed.future.run.data.oxygen);
      assert.notEqual(H.value(main.cursor,'roomCO2'),H.value(rest.cursor,'roomCO2'));
      assert.equal(T.evaluate(r.context,{metric:'hr',level:90,op:'le'}).alternate,rest);
      assert.equal(T.evaluate(r.context,gate).alternate,closed);
      const lines=V.csv(r).trim().split('\r\n').map(x=>x.split(','));
      const head=lines.shift();
      assert.equal(lines.length,268);
      assert.deepEqual(head.slice(-2),['window_open_pct','air_changes_per_hour']);
      assert(lines.every(row=>row.length===head.length&&row.slice(11,14).join()===',,240'));
      assert.deepEqual(lines[0].slice(-2),['100','3']);
      assert.deepEqual(lines[27].slice(-2),['0','0.5']);
      assert.equal(lines[0][6],lines[27][6]);
      assert.equal(+lines[26][6],r.a.hit.value);
      assert.deepEqual(lines.filter(row=>row[10]==='1').map(row=>row.slice(0,6)),
        [['A','56','08:56','26','roomCO2','ppm']]);
      const after=jobs.slice(3);
      const arm=d=>H.vent(place(d,'bike',jobs[0].input),100);
      const armed=arm(day);
      assert.deepEqual(T.resolve(armed,gate,after),{delay:r.delay,hit:r.a.hit});
      const walked=arm(H.walk(day,75));
      const match=T.resolve(walked,gate,after);
      assert.equal(match.hit.minute,57);
      assert.equal(H.value(H.wait(walked,match.delay),'roomCO2'),match.hit.value);
      const half=H.vent(armed,50);
      assert.equal(T.resolve(half,gate,after).delay,53);
      assert.equal(T.resolve(H.vent(armed,100,4.5),gate,after).delay,16);
      assert.throws(()=>T.resolve(H.vent(armed,0),gate,after),/homeMiss/);
      assert.equal((await read(text.replace('100W','75W'),base)).condition.delay,23);
      assert.equal((await read(text.replace('100W','140W'),base)).condition.delay,31);
      const holds=T.evaluate(r.context,{...gate,hold:5});
      assert.deepEqual([holds.a.hit.since,holds.a.hit.minute,holds.delay],[56,61,31]);
      const exhausted=T.evaluate(r.context,{...gate,level:320});
      assert.deepEqual([exhausted.delay,exhausted.end,exhausted.b.hit],[null,null,null]);
      assert.equal(JSON.stringify(day),original);
      // The body solver has no room and must never accept an air trigger.
      assert.equal(Object.keys(R.channels).length,13);
      assert.throws(()=>R.watch(gate),/rule/);
      assert.throws(()=>HWMStudio.ResponseLanguage.read(text),/rule/);
    })().catch(e=>{console.error(e);process.exitCode=1;});
    """
    )


def test_window_condition_recognises_the_room_and_rejects_unknown_or_multiple_targets():
    run(
        HOME_COMMANDS
        + """
    const {HomeResponse:T}=HWMStudio;
    (async()=>{
      const day=H.initial(),base={...record,day};
      const a=await read('창을 열고 실내 이산화탄소 농도가 450ppm 밑으로 떨어지면 닫아',base);
      const b=await read('Open the window then when room CO2 falls below 450 ppm close it',base);
      assert.deepEqual(a.jobs,b.jobs);
      const c=await read('거실 창을 반만 열고 실내 CO₂가 500ppm 이하로 5분간 유지되면 창문 닫고 물 200mL 마셔',base);
      assert.deepEqual([c.condition.a.hit.since,c.condition.delay,c.condition.end],[0,5,6]);
      assert.deepEqual(c.jobs.map(j=>j.id),['window','wait','window','sink']);
      const d=await read('When indoor carbon dioxide exceeds 510 ppm open the window',base);
      assert.equal(d.condition.delay,85);
      assert.equal(d.condition.alternate.cursor.opening,100);
      assert.equal(d.condition.b.hit,null);
      const now=await read('실내 공기 중 CO₂ 농도가 460 ppm 이하면 창문 열기',base);
      assert.equal(now.condition.delay,0);
      assert.equal((await read('CO2가 460ppm 미만이면 창문 닫기',base)).condition.delay,null);
      const plan=T.ventPlan(day,H.vent(day,100,5));
      assert.deepEqual(plan.jobs,[T.windowJob(100),{id:'wait',gate:plan.gate},T.windowJob(0)]);
      assert.equal(plan.context.day.maxAch,5);
      assert.equal(plan.context.day.opening,0);
      assert.equal(plan.alternate.cursor.maxAch,5);
      assert.equal(day.maxAch,3);
      assert(plan.delay>0 && plan.delay<30);
      const noChange=T.ventPlan(day,day);
      assert.deepEqual(noChange.jobs,[{id:'wait',gate:noChange.gate},T.windowJob(100)]);
      const late=H.initial({at:1439});
      assert.equal(H.value(late,'roomCO2',0),null);
      const end=T.evaluate(T.prepare(late,[],[]),now.condition.gate);
      assert.deepEqual([end.a.to,end.b.to,end.delay],[1439,1439,0]);
      for(const invalid of [
        '창문을 열고 혈중 CO₂가 500ppm 아래로 내려가면 닫아',
        '창문 열고 CO₂ 400mg/dL 미만이면 닫아','실내 CO₂가 500ppm 이상이면 창문 열지 마',
        'When exhaled CO2 is above 500 ppm open the window','CO₂가 높으면 손 씻기',
        '실내 CO₂가 500ppm 넘으면 창문 열고 심박수가 75 이하일 때 물 마셔',
        '창문 열고 CO2가 450ppm 이하로 121분간 유지되면 닫아',
        '실내 CO2가 450ppm 미만이면 닫아','창문 열고 CO2가 500ppm 떨어지면 닫아',
      ])await assert.rejects(()=>read(invalid,base),invalid);
    })().catch(e=>{console.error(e);process.exitCode=1;});
    """
    )


def test_home_condition_observes_both_pasts_and_rechecks_after_real_walking():
    run(
        HOME_COMMANDS
        + r"""
    for(const module of ['world_view','home_response_view'])require('./hwm_'+module);
    const {HomeResponse:T,HomeResponseView:V}=HWMStudio;
    (async()=>{
      const day=H.initial(),base={...record,day};
      const state=JSON.stringify(day);
      const text='물 400mL 마시고 방광이 200mL 차면 소변 보고 손 씻기';
      const {condition:r,jobs}=await read(text,base);
      const english=await read('Drink 400 mL of water, when bladder reaches 200 mL then void and wash hands',base);
      assert.deepEqual(jobs,english.jobs);
      assert.deepEqual(jobs.map(j=>j.id),['sink','wait','toilet','basin']);
      assert.deepEqual(jobs[1],{id:'wait',gate:{metric:'bladder',op:'ge',level:200,hold:0}});
      assert.deepEqual([r.a.hit.minute,r.b.hit.minute,r.delay,r.end],[42,125,41,44]);
      assert(r.a.hit.previous.value<200&&r.a.hit.value>=200);
      assert.equal(r.rows[1].input.duration,41);
      assert.equal(T.evaluate(r.context,{...r.gate,op:'gt'}).b.hit.minute,126);
      const rows=V.csv(r).trim().split('\r\n').map(row=>row.split(','));
      const head=rows.shift();
      assert(rows.every(row=>row.length===head.length));
      assert.deepEqual(rows.filter(x=>x[head.indexOf('first_match')]==='1').map(x=>x.slice(0,4)),
        [['A','42','08:42','41'],['B','125','10:05','124']]);
      assert.equal(rows.length,167);
      assert.equal(+rows[41][head.indexOf('simulated_value')],r.a.hit.value);
      assert(!V.csv(r).includes(text));
      const water=d=>place(d,'sink',jobs[0].input);
      const next=jobs.slice(2);
      assert.deepEqual(T.resolve(water(day),r.gate,next),{hit:r.a.hit,delay:41});
      const walked=water(H.walk(H.walk(day,74.5),.6));
      const adjusted=T.resolve(walked,r.gate,next);
      assert.deepEqual([adjusted.hit.minute,adjusted.delay],[44,42]);
      const ready=H.wait(walked,adjusted.delay);
      assert.equal(H.value(ready,'bladder'),adjusted.hit.value);
      const voided=place(ready,'toilet',next[0].input);
      assert.equal(voided.run.samples[0].ml,adjusted.hit.value);
      assert.equal(voided.run.samples[0].at,44);
      const miss=T.evaluate(r.context,{...r.gate,level:10000});
      assert.deepEqual([miss.a.to,miss.delay,miss.end],[241,null,null]);
      assert.throws(()=>T.resolve(walked,miss.gate,next),/homeMiss/);
      const rainy=await read('비 오는 저녁 7시, 실내 25도, '+text,base);
      assert.equal(rainy.setup.sky,'rain');
      assert.equal(rainy.condition.context.day.start,19*60);
      assert.deepEqual([rainy.condition.a.hit.minute,rainy.condition.b.hit.minute],[43,125]);
      assert.equal(JSON.stringify(day),state);
    })().catch(e=>{console.error(e);process.exitCode=1;});
    """
    )


def test_home_condition_counts_whole_minutes_and_never_drops_unread_guards():
    run(
        HOME_COMMANDS
        + """
    const {HomeResponse:T}=HWMStudio;
    (async()=>{
      const base={...record,day:H.initial()};
      const {condition:r}=await read('실내자전거 100W 10분 타고 심박수가 80 이하로 3분간 유지되면 물 한 잔',base);
      assert.deepEqual(r.gate,{metric:'hr',op:'le',level:80,hold:3});
      assert.deepEqual([r.a.hit.since,r.a.hit.minute,r.b.hit.minute,r.end],[13,16,13,17]);
      const {condition:q}=await read('When heart rate is at most 75 for 2 minutes, drink a glass of water',base);
      assert.equal(q.delay,2);
      assert.equal(q.b,null);
      const sleep=await read('수면 압력이 20% 이상이면 침대에서 7시간 자기',base);
      assert.deepEqual((await read('When sleep pressure reaches 20% then sleep for 7 hours',base)).jobs,sleep.jobs);
      assert.deepEqual([sleep.condition.delay,sleep.condition.end],[122,542]);
      const cup=await read('커피 한 잔 마시고 카페인 농도가 1mg/L 이상이면 손 씻기',base);
      assert.deepEqual([cup.condition.a.hit.minute,cup.condition.b.hit],[19,null]);
      const chain=await read('초코파이 한 상자 먹고 혈당이 130 이상으로 올라가면 소변 본 뒤 손 씻기',base);
      assert.deepEqual(chain.jobs.map(j=>j.id),['table','wait','toilet','basin']);
      assert.equal(chain.condition.delay,2);
      const go=await read('방광이 200mL 차면 화장실로 가기',base);
      assert.deepEqual(go.jobs.at(-1),{id:'toilet',visit:true});
      const now=await read('방광에 100mL 차면 손 씻기',base);
      assert.equal(now.condition.delay,0);
      assert.equal(now.condition.rows.length,1);
      assert.equal(now.condition.end,1);
      const late=H.initial({at:1439});
      const short=T.prepare(late,[],[]);
      assert.equal(T.evaluate(short,now.condition.gate).delay,0);
      assert.equal(T.evaluate(short,{...now.condition.gate,hold:1}).delay,null);
      assert.throws(()=>T.resolve(late,now.condition.gate,[now.jobs[1],now.jobs[1]]),/time/);
      assert.throws(()=>T.prepare(H.wait(late,1),[],[]),/time/);
      const plain=await read('초코파이 한 상자 먹고 한 시간 뒤 소변',base);
      assert.deepEqual(plain.jobs.map(j=>j.id),['table','sofa','toilet']);
      for(const invalid of [
        '배가 고프면 김밥 한 줄 먹기','목마르면 물 한잔','졸리면 침대에서 2시간 자기',
        '방광이 차면 소변 보고 손 씻기','방광이 500g 차면 물 한 잔','심박수 90 이하로 121분간 유지되면 물 한 잔',
        '방광이 220ml 차면 물 마시고 혈당이 120 넘으면 손 씻기','방광이 200ml 차면 오후 3시 손 씻기',
        '혈당이 120mg/dL 넘으면 인슐린 주사하고 물 한 잔','방광이 100mL 차면 소변 보지 마',
        'If bladder reaches 200 mL, do not void','If bladder reaches 4 kg, drink water',
        'When HR is above 90 bpm, if bladder reaches 200 mL void',
      ])await assert.rejects(()=>read(invalid,base),invalid);
    })().catch(e=>{console.error(e);process.exitCode=1;});
    """
    )


def test_mug_keeps_volume_tilt_and_minute_clock_in_both_directions():
    run("""
    for(const k of ['home_mesh','home_cup','home_kitchen'])require('./hwm_'+k);
    const {HomeCup:C,HomeKitchen:K}=HWMStudio;
    // Independent mid-point integration of the column above the disk.
    function measure(d) {
      const n=3000, dz=86/n;
      let total=0;
      for(let i=0;i<n;i++){
        const z=-43+dz*(i+.5);
        total+=Math.max(0,1000*d.level+52+d.slope*z)*2*Math.sqrt(43**2-z*z)*dz;
      }
      return total*.001;
    }
    for(const id of ['fridge','sink'])for(const water of [10,240,400,446,840,1300,1500]){
      const cfg={kind:'water',water,id};
      const count=C.cycles(cfg);
      assert.equal(count,Math.ceil(water/445));
      for(let i=0;i<=100;i++){
        const d=K.describe({...cfg,phase:i/100/count});
        assert(d.ml>=0&&d.ml<=445);
        if(d.tap)assert(id==='sink'&&d.reach===0&&d.depart===0);
        assert(Math.abs(measure(d)-d.ml)<.01);
        assert(d.empty||d.level+.043*d.slope<=.0620001);
        if(d.consumed>0&&d.consumed<1){
          assert.equal(d.reach,1);
          assert(Math.abs(d.level+.043*d.slope-.062)<1e-6);
        }
        const mesh=HWMStudio.HomeMesh.create();
        C.liquid(mesh,d,0);
        const p=mesh.patches[0].points;
        for(let j=0;j<p.length;j+=6){
          assert(Math.hypot(p[j],p[j+2])<=.04300001);
          assert(p[j+1]>=-.05200001&&p[j+1]<=.0620001);
        }
      }
      for(const minutes of [1,2,3,6,7,240]){
        const live=C.timeline({...cfg,minutes}),kept=Math.ceil(minutes/2);
        const replay=C.timeline({...cfg,minutes,kept});
        let prev=-1;
        for(let t=0;t<=minutes;t++){
          const phase=live.seek(t/minutes);
          assert(phase>prev&&Math.abs(live.read(phase)-t/minutes)<1e-9);
          const d=K.describe({...cfg,phase});
          assert(Math.abs((d.index+d.consumed)*d.amount-water*t/minutes)<1e-5);
          if(t<=kept)assert(Math.abs(phase-replay.seek(t/kept))<1e-9);
          prev=phase;
        }
        assert.equal(replay.end,live.seek(kept/minutes));
        assert.equal(replay.read(replay.end),1);
      }
    }
    """)


def test_sink_fill_positions_align_the_nozzle_mug_and_articulated_arm():
    run("""
    for(const k of ['home_mesh','home_cup','home_kitchen','home_avatar','home_actor','home_player'])
      require('./hwm_'+k);
    const {HomeCup:C,HomeActor:A,HomeKitchen:K,HomeMesh:G,HomePlayer:P}=HWMStudio;
    const {feet,cupY,spout}=C.sink;
    const [x,y,z]=spout;
    for(const water of [10,300,445])for(let i=0;i<=144;i++){
      const action={kind:'water',id:'sink',water,phase:i/144};
      const d=K.describe(action);
      const pose=A.mealPose(d,A.leanAtTap(d));
      const [dx,dy,dz]=pose.grip;
      const c=Math.cos(d.tilt),s=Math.sin(d.tilt);
      for(const [h,r] of [[.065,.048],[-.067,.041],[-.041,.046]]){
        for(let j=0;j<24;j++){
          const a=j*Math.PI/12;
          const px=feet[0]+dz+h*s+r*Math.sin(a)*c;
          const py=.932+dy+h*c-r*Math.sin(a)*s;
          const pz=feet[1]-dx-r*Math.cos(a);
          assert(py>.958);
          assert(py<y-.01||Math.hypot(px-x,pz-z)>.03);
        }
      }
      if(d.reach===1){
        const tip=K.contact(d);
        assert(Math.hypot(...pose.grip.map((x,j)=>x+tip[j]-pose.lips[j]))<1e-8);
      }
      if(d.tap){
        assert(Math.abs(feet[0]+dz-x)+Math.abs(feet[1]-dx-z)+Math.abs(.932+dy-cupY)<1e-8);
        const mesh=G.create();
        C.pour(mesh,d);
        const jet=mesh.patches.find(p=>p.m===G.Mat.jet).points;
        assert(Math.abs(jet[1]-y)<1e-7);
        assert(Math.abs(jet.at(-5)-cupY-d.level)<1e-7);
      }
      if(i%12||water!==300)continue;
      for(const plan of [false,true]){
        const o=new Float32Array(96);
        const scene={...P.initial(),...A.seat('sink','water'),plan,action,occlusion:o,coarse:true};
        const patches=A.build(scene);
        for(const {points:v} of patches)for(let j=0;j<v.length;j+=6){
          // Allow for the recessed kickboard below the cabinet.
          assert(v[j]>(v[j+1]<.104?-4.269:-4.126)||v[j+1]>.943);
        }
        if(plan)for(const index of [6,7,8,9]){
          const k=index*8;
          const length=Math.hypot(o[k]-o[k+4],o[k+1]-o[k+5],o[k+2]-o[k+6]);
          assert(Math.abs(length-(index>7?.261:.28))<1e-5);
        }
      }
    }
    """)


def test_home_water_stock_and_flow_keep_food_delayed_urine_and_voids_distinct():
    run("""
    for (const path of ["meal_model","pathway","home_fluid","home_inside"]) require("./hwm_"+path);
    const {HomeFluid:W,HomeInside:I,Pathway:P}=HWMStudio;
    const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,[x,y]);
    const sum=x=>x.reduce((a,b)=>a+b,0);
    for (const delay of [0,1,5,15]) {
      const background=1.15, initial=delay?157:0;
      const food=F.meal([F.entry('gimbap'),F.entry('apple')],20);
      const events=[
        D.makeEvent("void",0,{amount:10}),
        D.makeEvent("coffee",1,{amount:150}),
        D.makeEvent("meal",5,food),
        D.makeEvent("water",26,{amount:1200,duration:12}),
        D.makeEvent("void",50,{amount:27}),
        D.makeEvent("void",74,{amount:75}),
        D.makeEvent("void",139,{amount:100})
      ];
      const run=D.plan({renal:{initial,background,delay}},events,140);
      const ledger=P.ledger(run), rows=W.trace(ledger);
      assert.equal(rows,W.trace(ledger));
      const sent=[0,0,0];
      for (const [t,x] of rows.entries()) {
        near(x.plain,Math.min(12,Math.max(0,t-26))*100);
        near(x.food,Math.min(20,Math.max(0,t-5))*food.moisture/20);
        near(x.total,x.absorbed+x.pending);
        near(x.total,x.change+x.pending+x.sweat+x.extra);
        const arrived=run.data.diuresis[Math.max(0,t-delay)];
        near(x.transit,run.data.diuresis[t]-arrived);
        const sample=run.samples.find(s=>s.at===t);
        x.sample.forEach((v,k)=>{
          near(v,x.before[k]*(sample?.percent??0)/100);
          sent[k]+=v;
        });
        near(sum(x.sample),sample?.ml??0);
        near(sum(x.contents),ledger.renal.volume[t]);
        near(x.contents[0]+sent[0],initial);
        near(x.contents[1]+sent[1],t*background);
        near(x.contents[2]+sent[2],arrived);
        const fields=W.fields(x,sample);
        assert.equal(fields.length,W.columns.length);
        assert.equal(fields.at(-1)==="",!sample);
        if(sample) {
          const row=W.atTime(ledger,t+1,3,sample);
          assert.equal(row.at,t);
          near(row.volume,ledger.renal.beforeVolume[t]);
          near(row.fluid.qty,sample.ml);
          if(!sample.ml)assert.ok(W.readings(row,(_,en)=>en).note.includes("No sample"));
        }
      }
      assert.ok(rows[38].rapid&&!rows[80].rapid);
      assert.equal(W.atTime(ledger,39,3,null).fluid.zone,2);
    }
    const day=place(H.initial({person}),"sink",{kind:"water",amount:400});
    assert.equal(I.follow(day),4);
    const sample=place(H.wait(day,41),"toilet",{kind:"void",amount:25});
    const mix=I.atTime(sample,P.ledger(sample.run),4);
    assert.ok(mix.before);
    assert.equal(mix.at,42);
    const old=H.through(sample,1);
    const prior=I.atTime(old,P.ledger(old.run),4,"now",3);
    assert.equal(prior.fluid.zone,2);
    near(prior.volume,4*mix.fluid.qty);
    const hot=D.plan(person,[D.makeEvent("heat"),D.makeEvent("ergometer")],90);
    const row=W.trace(P.ledger(hot)).at(-1);
    assert.ok(row.sweat>0);
    near(row.change,-row.sweat);
    """)


def test_inspired_particle_mass_accrues_only_on_inhalation_and_matches_the_day():
    run("""
    for(const k of ['breath_data','lung_model','home_breath'])require('./hwm_'+k);
    const {HomeParticles:P,HomeBreath:B,Lung:L}=HWMStudio;
    const day=place(H.initial({person}),'bike',{kind:'ergometer',amount:100,duration:10});
    const saved=JSON.stringify(day.log);
    for (const t of [0,1,5,10]) {
      const room=P.read(day,t),data=day.run.data;
      const breathing=B.read(data,t,{turns:0,elapsed:0},0).cycle;
      const inflow=(c,cycle,phase)=>B.particles(c,{cycle,...L.sample(cycle,phase),phase});
      const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,[a,b]);
      near(inflow(room.indoor,breathing,1).carried,room.perBreath);
      near(room.perBreath*breathing.rate*.001,room.rate);
      // The geometry caps expansion at 3 L. Inspired mass does not use this cap.
      for(const cycle of [breathing,L.breath(18,3700,.52)]){
        for (const c of [room.indoor,0,500]) {
          const total=c*cycle.depth/1000;
          const one=phase=>inflow(c,cycle,phase);
          near(one(0).carried,0);
          near(one(cycle.inspiratory/2).carried,total/2);
          let sum=0,last=0;
          const n=10000;
          for(let i=0;i<n;i++){
            const x=one((i+.5)/n);
            assert(x.carried>=last&&x.rate>=0&&x.glow>=0&&x.glow<1);
            last=x.carried;
            sum+=x.rate*cycle.seconds/n;
          }
          assert(Math.abs(sum-total)<1e-6*(total+1));
          for(const t of [cycle.inspiratory,.9,1]){
            const x=one(t);
            near(x.carried,total);
            near(x.rate,0);
            near(x.glow,0);
          }
        }
      }
    }
    assert.equal(JSON.stringify(day.log),saved);
    """)


def test_home_breath_drives_both_shirt_meshes_and_lids_without_advancing_the_day():
    run("""
    for(const k of ["breath_data","lung_model","home_breath","home_mesh","home_cup","home_kitchen",
                     "home_avatar","home_actor","home_player"])require("./hwm_"+k);
    const {HomeActor:A,HomePlayer:U,HomeAvatar:V,HomeMesh:G,HomeBreath:B,HomeCup:K}=HWMStudio;
    const near=(x,y,e=1e-7)=>assert(Math.abs(x-y)<e,[x,y]);
    const day=place(H.initial({person}),"bike",{kind:"ergometer",amount:100,duration:10});
    const saved=JSON.stringify(day.log);
    const {data}=day.run;
    const sample=B.track(data.breaths,0,10,2.8);
    near(sample(.5,5).turns,data.breaths.slice(0,5).reduce((s,x)=>s+x,0)*.28/60);
    const pace=B.idlePace();
    for(const mode of ['auto','on','off']){
      assert(!pace.permitted(mode,true,false,false));
      assert.equal(pace.permitted(mode,false,true,false),mode==='on');
      assert.equal(pace.permitted(mode,false,false,true),mode==='on');
      assert.equal(pace.permitted(mode,false,false,false),mode!=='off');
    }
    near(pace.step(0,true),0);near(pace.step(80,true),.08);
    near(pace.step(150,false),0);near(pace.step(800,true),0);
    near(pace.step(2400,true),0);near(pace.step(2500,true),.1);
    assert(pace.delay(5,true,true)>pace.delay(5,false,false));
    assert(pace.delay(5,false,false)>pace.delay(5,false,true));
    for(let i=0;i<25;i++)assert(pace.delay(320,false,true)>=10);
    const current=B.read(data,5,sample(.5,5));
    near(current.cycle.ventilation,data.ventilation[5]);
    const max=B.read(data,5,sample(.5,5),.41);
    near(max.volume,data.tidal[5]);
    near(B.read(data,5,sample(.5,5),1).volume,0);
    // The replay clock of a partially consumed cup is non-linear.
    const a={id:"sink",kind:"water",water:840,minutes:6,kept:4};
    const timeline=K.timeline(a);
    const sipping=B.track(data.breaths,2,4,9.2,timeline);
    const full=K.timeline({...a,kept:6}),drinking=B.track(data.breaths,2,6,9.2,full);
    for(let i=0;i<=4;i++){
      const phase=timeline.seek(i/4);
      near(phase,full.seek(i/6));
      near(sipping(phase,i+2).turns,drinking(phase,i+2).turns);
      if(i>0)near(sipping(phase,i+1).turns,sipping(phase,i+2).turns);
    }
    // Integrate tetrahedra in an independent coordinate frame. The end
    // caps remain fixed and cancel in all volume differences.
    const volume=mesh=>{
      const {vertices:v,indices:f}=G.arrays(mesh);
      let sum=0;
      for(let j=0;j<f.length;j+=3){
        const a=f[j]*13,b=f[j+1]*13,c=f[j+2]*13;
        sum+=v[a]*(v[b+1]*v[c+2]-v[c+1]*v[b+2])
          +v[a+1]*(v[b+2]*v[c]-v[c+2]*v[b])
          +v[a+2]*(v[b]*v[c+1]-v[c]*v[b+1]);
      }
      return Math.abs(sum)*1e6/6;
    };
    for(const coarse of [false,true]){
      const shape=(v)=>{
        const m=G.create(1,coarse);
        m.group(.31,.57,.41,1.9,()=>V.shirt(coarse).pose(m,v),-.3,.25);
        return m.patches;
      };
      const base=shape(0),rest=volume(base);
      for(const v of [0,250,500,max.volume,2220,3000,4200]){
        const posed=shape(v),g=posed[0];
        near(volume(posed)-rest,Math.min(3000,v),.007);
        const row=(g.nx+1)*6;
        assert.deepEqual(g.points.slice(0,3),base[0].points.slice(0,3));
        assert.deepEqual(g.points.slice(-6,-3),base[0].points.slice(-6,-3));
        for(let i=0;i<g.points.length;i+=row){
          assert.deepEqual(g.points.slice(i,i+6),g.points.slice(i+row-6,i+row));
        }
        for(let i=3;i<g.points.length;i+=6)near(Math.hypot(...g.points.slice(i,i+3)),1,1e-5);
      }
      // Caches must not alter already queued shadow geometry.
      near(volume(base),rest);
    }
    const irises=t=>{
      const m=G.create();
      m.part(4,()=>V.head(m,false,0,B.blink(t)));
      return m.patches.filter(p=>p.m===G.Mat.iris);
    };
    assert.equal(irises(1.91).length,0);
    assert.equal(irises(2.1).length,2);
    const half=G.arrays(irises(1.855)).vertices;
    near(half.at(-1)-half[12],.5);
    const eye=t=>A.build({...U.initial(),plan:true,motion:{lid:B.blink(t),volume:max.volume}});
    assert.deepEqual(eye(0),eye(2.1));
    assert.equal(saved,JSON.stringify(day.log));
    """)


def test_home_articulated_sleeves_keep_arm_lengths_in_both_mesh_qualities():
    run("""
    for(const k of ['mesh','player','avatar','actor','cup','kitchen','tray','wash'])require('./hwm_home_'+k);
    const {HomeMesh:G,HomeActor:A,HomePlayer:U}=HWMStudio;
    const occ=new Float32Array(96);
    for(const cfg of [null,{id:'bike',kind:'ergometer'},{id:'sofa',kind:'rest'}, {id:'desk',kind:'stress'},
      {id:'sink',kind:'water',water:300},{id:'basin',kind:'wash'},{id:'table',kind:'coffee'},
      {id:'table',kind:'meal',food:F.labels[0]}]){
      for(let j=0;j<=12;j++){
        const s={...U.initial(),walking:!cfg,phase:j/12*2*Math.PI,action:cfg?{...cfg,phase:j/12}:null,
                 occlusion:occ,plan:true,coarse:!!(j%2)};
        occ.fill(NaN);
        const parts=A.build(s);
        for(let i=6;i<=9;i++){
          const [x,y,z,,X,Y,Z]=occ.slice(8*i,8*i+8);
          assert(Math.abs(Math.hypot(x-X,y-Y,z-Z)-(i<8?.28:.261))<1e-6);
        }
        const sleeves=parts.filter(p=>p.m===G.Mat.sleeve);
        if(cfg?.id!=='basin')assert.equal(sleeves.length,2);
        for(const p of sleeves){
          for(let i=0;i<p.points.length;i+=6){
            const [x,y,z,a,b,c]=p.points.slice(i,i+6);
            assert(Math.abs(Math.hypot(a,b,c)-1)<1e-6&&Number.isFinite(x+y+z));
            if(cfg?.id==='sink'&&x< -4.126)assert(y>.970);
          }
        }
      }
    }
    """)


def test_moving_sleeves_keep_ribbing_at_the_wrist_and_a_smooth_shoulder_cap():
    run("""
    for (const m of ['home_mesh','home_avatar']) require('./hwm_'+m);
    const {HomeMesh:G,HomeAvatar:V}=HWMStudio;
    const near=(x,y)=>assert(Math.abs(x-y)<1e-5,x+' != '+y);
    const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
    for(const coarse of [false,true]){
      const neck=G.create(1,coarse);
      neck.part(4,()=>V.collar(neck));
      const c=neck.patches[0];
      assert.equal(c.region,2);
      const dy=c.points[6*Math.round(c.nx/2)+1]-c.points[1];
      assert(dy>.012&&dy<.017);
      let saved;
      for(const angle of [-.18,.13,.79,1.9,2.01]){
        const origin=[.2,.93,.12], axis=G.unit([.18,-1,.02]);
        const elbow=G.add(origin,G.scale(axis,.28));
        const forearm=[0,-Math.cos(angle),-Math.sin(angle)];
        const wrist=G.add(elbow,G.scale(forearm,.261));
        const m=G.create(1,coarse);
        m.part(4,()=>V.sleeve(m,origin,elbow,wrist,coarse));
        assert.equal(m.patches.length,1);
        const {nx,ny,weft,points:p}=m.patches[0];
        assert.equal(weft.length,ny+1);
        const {vertices:v}=G.arrays(m.patches);
        const chart=[];
        for(let j=0;j<=ny;j++){
          const k=j*(nx+1);
          if(j)assert(weft[j]>weft[j-1]);
          for(let i=0;i<=nx;i++){
            const q=6*(k+i);
            const u=13*(k+i);
            near(v[u+11],i/nx);
            near(v[u+12],weft[j]);
            chart.push(v[u+11],v[u+12]);
            if(!j)near(dot(axis,p.slice(q+3,q+6)),-1);
            if(j===ny)near(Math.hypot(...G.sub(p.slice(q,q+3),wrist)),.0308);
            if(Math.abs(weft[j]-.88)<1e-5){
              const h=dot(forearm,G.sub(p.slice(q,q+3),elbow));
              near(h,.789*.261);
            }
          }
          for(let i=0;i<6;i++)near(p[k*6+i],p[(k+nx)*6+i]);
        }
        near(weft[0],0); near(weft[ny],1);
        assert(weft.some(t=>Math.abs(t-.88)<1e-5));
        if(saved)assert.deepEqual(chart,saved);
        saved=chart;
      }
    }
    """)


def test_home_sun_matches_geometric_reference_rotates_and_wraps_midnight():
    run("""
    for (const key of ['math','home_mesh','home_render'])require('./hwm_'+key);
    const {HomeSun:L,HomeRender:R,Math:{Vec3}}=HWMStudio;
    // Astronomy Engine 2.1.19, Seoul, Refraction.Airless. See tools/atlas/HOME.md.
    const reference=[
      ['2026-05-05',480,27.7015,90.3864],['2026-05-05',750,68.6676,180.7990],
      ['2026-03-20',1040,15.5773,257.4741],['2026-06-21',750,75.8470,176.4085],
      ['2026-09-23',480,18.6928,105.0620],['2026-12-22',1040,-1.2672,240.9926],
      ['2024-02-29',480,9.7950,107.9567],['2000-01-01',480,1.4306,120.9208],
      ['2099-12-31',750,29.3492,178.7165],
    ];
    const near=(x,y,e=1e-11)=>assert(Math.abs(x-y)<e,[x,y]);
    for(const [date,t,alt,az] of reference){
      const a=L.position(t,{date,facing:0});
      near(a.altitude,alt,.012);
      near(a.azimuth,az,.024);
      near(Math.hypot(...a.ray),1);
      const b=L.position(t,{date,facing:90});
      near(a.ray[1],b.ray[1]);near(a.ray[2],b.ray[0]);near(-a.ray[0],b.ray[2]);
    }
    for(const [d,next] of [['2024-02-28','2024-02-29'],['2024-02-29','2024-03-01'],['2026-12-31','2027-01-01']]){
      const a=L.position(1499,{date:d,facing:251}),b=L.position(59,{date:next,facing:251});
      near(a.altitude,b.altitude);near(a.azimuth,b.azimuth);
    }
    // Share a sun axis across the moving and static shadow passes.
    // Keep the full room and the balcony inside the depth texture.
    for(let minute=0;minute<1440;minute+=9)for(const facing of [0,91,123,207,279,359]){
       const {ray}=L.position(minute,{date:'2026-05-05',facing});
       const room=R.roomView(ray),local=R.sunView([0,1],ray);
       for(const x of [-4.92,5.12])for(const z of [-5.46,3.87])for(const y of [-.2,2.84]){
         const a=Vec3.transformMat4([x,y,z],room);
         assert(a.every(v=>Math.abs(v)<1));
       }
       for(const view of [room,local]){
          const pos=[.25,.95,1];
          const a=Vec3.transformMat4(pos,view);
          const b=Vec3.transformMat4(pos.map((x,i)=>x+ray[i]),view);
          near(a[0],b[0],2e-7);near(a[1],b[1],2e-7);
          assert(a[2]>b[2]);
       }
       const day=L.daylight(ray,'auto','clear');
       assert(day.every(v=>Number.isFinite(v)&&v>=0&&v<=1.05));
       if(ray[1]<=0)assert.equal(day[1],0);
       for(const sky of ['rain','cloudy','snow'])assert.equal(L.daylight(ray,'on',sky)[1],0);
    }
    """)


def test_skyline_uses_home_activity_targets_and_stays_out_of_the_baked_room():
    run("""
    for(const key of ["math","home_mesh","home_room","home_render","home_sun_view","time_use_data","home_rhythm"])
      require("./hwm_"+key);
    const {HomeSun:L,HomeRhythm:Rhythm,HomeRoom:R,HomeMesh:G,HomeSunView:V,HomeRender:C}=HWMStudio;
    const sat={date:"2026-05-09",facing:123};
    const sun={date:"2026-05-10",facing:123};
    const near=(a,b)=>assert(Math.abs(a-b)<1e-9,[a,b]);
    // The survey day starts at 04:00. Friday's clock still describes
    // the early hours of Saturday, even if the apartment began at midnight.
    assert(!L.neighbourhood(0,sat).weekend);
    assert(!L.neighbourhood(239,sat).weekend);
    assert(L.neighbourhood(240,sat).weekend);
    assert(L.neighbourhood(1440,sat).weekend);
    assert.deepEqual(L.neighbourhood(1440,sat),L.neighbourhood(0,sun));
    for (const src of [L.standard,sat]){
      const weekend=src===sat;
      for(let i=0;i<95;i++){
        const start=240+15*i;
        const row=Rhythm.predict(start%1440,weekend,null);
        const target=L.neighbourhood(start+15,src);
        assert.equal(target.held,false);
        assert.equal(target.weekend,weekend);
        near(target.share,1-row.probabilities[0]-row.probabilities.at(-1));
        const next=L.neighbourhood(start+30,src);
        if(i<94)near(L.neighbourhood(start+20,src).share,
          (2*target.share+next.share)/3);
      }
      assert(L.neighbourhood(244,src).held);
      assert(L.neighbourhood(1667,src).held);
      near(L.neighbourhood(244,src).share,L.neighbourhood(255,src).share);
      near(L.neighbourhood(1679,src).share,L.neighbourhood(1665,src).share);
    }
    assert(L.neighbourhood(1200).share>.5);
    assert(L.neighbourhood(1590).share<.05);
    // Exterior meshes and local facade charts never enter chart packing.
    const room=R.build(), indoor=R.build({outside:false});
    assert.deepEqual(room.filter(p=>p.layer!==3),indoor);
    assert.deepEqual(G.layout(room),G.layout(indoor));
    const panes=room.filter(p=>p.city);
    const kinds=new Set(panes.map(p=>p.city.kind));
    for(const k of [1,2,3,5,6,7])assert(kinds.has(k));
    // Beyond the sink, the north terrace ends at z=-10.03 m.
    const west=panes.filter(p=>p.points[0]<-12&&p.points[2]>-9.9);
    for(const k of [1,2,3,6,7])assert(west.some(p=>p.city.kind===k),k);
    assert(west.some(p=>p.city.kind===1&&p.points[2]<9&&p.points[0]<-32));
    for (const p of panes) {
      assert.equal(p.layer,3);
      assert(p.city.bays>0&&p.city.bays<32);
      const {vertices}=G.arrays([p]);
      const rows=new Set(),cols=new Set();
      for(let i=11;i<vertices.length;i+=13){
        assert.equal(Math.floor(vertices[i]/32),p.city.kind);
        cols.add(vertices[i]);
        rows.add(vertices[i+1]);
      }
      near(Math.max(...cols)-Math.min(...cols),p.city.bays);
      near(Math.max(...rows)-Math.min(...rows),p.city.floors);
    }
    for(const key of ['living','bed']){
      const lens=V.lens(key);
      const view=C.camera(1230,700,lens);
      assert(view.eye.every(Number.isFinite)&&view.eye[2]>-5.25&&view.eye[2]<-3.8);
      assert(view.ray(615,350).direction[2]<-.7);
    }
    assert.equal(V.lens(''),null);
    """)


def test_street_branches_keep_cutout_uvs_reproducible_and_indoor_grain_unchanged():
    run("""
    for(const key of ["math","home_mesh","home_room","home_materials"])
      require("./hwm_"+key);
    const {HomeMesh:G,HomeRoom:R,HomeMaterials:A}=HWMStudio;
    const tex=A.grainMap(),noise=G.create(66821).random;
    assert.deepEqual(tex,A.grainMap());
    assert.equal(tex.length,256*256*4);
    const tiles=Array.from({length:4},()=>({solid:0,empty:0,stem:0,values:new Set()}));
    for(let i=0;i<65536;i++){
      const x=i%256,y=i>>8;
      assert.equal(tex[4*i],Math.floor(noise()*256));
      const a=tex[4*i+1],tone=tex[4*i+2],green=tex[4*i+3];
      assert(tone<=a && green<=a);
      const tile=tiles[(x>>7)+2*(y>>7)];
      if(!a)tile.empty++;
      if(a===255)tile.solid++;
      if(a===255&&!green)tile.stem++;
      if(a)tile.values.add(tone);
      if([0,127].includes(x%128)||[0,127].includes(y%128))assert.equal(a,0);
    }
    for(const row of tiles) {
      assert(row.solid>1200&&row.empty>5200);
      assert(row.stem>4&&row.values.size>100);
    }
    const room=R.build(),sprays=room.filter(p=>p.city?.kind===6);
    assert(sprays.length>1000 && room.some(p=>p.city?.kind===8));
    const {vertices,indices}=G.arrays(sprays);
    const varieties=new Set();
    for(let i=0;i<vertices.length;i+=13){
      const u=vertices[i+11]-200,v=vertices[i+12];
      const normal=vertices.slice(i+3,i+6);
      assert(Math.abs(Math.hypot(...normal)-1)<1e-5);
      assert(u>=0&&u<=1&&v>=0&&v%32<=1);
      assert.equal(vertices[i+10],3);
      varieties.add(Math.floor(v/32));
    }
    assert.deepEqual([...varieties].sort(),[0,1,2,3]);
    // Reject collapsed geometry and collinear hinges on the curved sprays.
    const pos=k=>vertices.slice(indices[k]*13,indices[k]*13+3);
    for(let i=0;i<indices.length;i+=3){
      const a=pos(i);
      assert(Math.hypot(...G.cross(G.sub(pos(i+1),a),G.sub(pos(i+2),a)))>1e-4);
    }
    """)


def test_window_visibility_keeps_all_boundary_rays_and_straddling_bounds():
    run("""
    const V=HWMStudio.HomeVisibility;
    let seen=0;
    for(const x of [-4.79,-4.2,-.6,1.8,3.76,4.93])
      for(const y of [.17,1.59,2.65])
        for(const z of [-3.74,-2.41,.5,3.61]){
          const eye=[x,y,z],cones=V.windowCones(eye);
          for(const bank of M.glazing)
            for(const [l,b,r,t] of bank.panes)
              for(const across of [l,.5*(l+r),r])for(const up of [b,.5*(b+t),t]){
                const point=bank.axis===0?[bank.at,up,across]:[across,up,bank.at];
                for(const factor of [1,1.04,2.3,12.7,65]){
                  const p=point.map((v,i)=>eye[i]+(v-eye[i])*factor);
                  assert(V.throughWindow([...p,...p],cones),[eye,point,factor]);
                  const extended=p.map((v,i)=>v+([3,.5,7][i]));
                  assert(V.throughWindow([...p,...extended],cones));
                  seen++;
                }
              }
        }
    assert.equal(seen,9720);
    const cones=V.windowCones([0,1.66,0]);
    assert(!V.throughWindow([-60,-13,37,-45,3,50],cones));
    assert(!V.throughWindow([0,14,-15,1,17,-11],cones));
    assert(V.throughWindow([2.01,1.1,-4,2.52,1.3,-3.96],cones));
    assert(V.throughWindow([-10,1,-.4,-9.8,1.5,.35],cones));
    """)


def test_home_sun_settings_round_trip_only_for_valid_nondefault_views():
    run("""
    for(const name of ['player','archive'])require('./hwm_home_'+name);
    const {HomeSun:L,HomePlayer:P,HomeArchive:C}=HWMStudio;
    const day=H.wait(place(H.initial({person}),"sink",{kind:"water",amount:350,duration:1}),34);
    const state={day,player:P.initial(),lights:'auto'};
    const baseline=C.dump(state);
    assert.equal(C.dump({...state,sun:L.standard}),baseline);
    assert(!baseline.includes('"sun"'));
    assert.equal(C.dump(C.load(baseline)),baseline);
    for(const sky of M.skies)for(const facing of [0,123,185,359]){
      const sun={date:'2024-02-29',facing};
      const raw=C.dump({...state,sun,sky,sunMinute:85});
      const o=JSON.parse(raw);
      assert.equal(o.format,'hwm.home/4');
      assert(!Object.hasOwn(o,'sunMinute'));
      const saved=C.load(raw);
      assert.deepEqual(saved.sun,sun);
      assert.equal(saved.sky,sky);
      assert.equal(C.dump(saved),raw);
      assert.deepEqual(day.run.data,saved.day.run.data);
      for(const patch of [{date:'2023-02-29'},{date:'2024-2-3'},{date:'2026-05-05T08:00:00Z'},
       {date:'1999-12-31'},{date:'2100-01-01'},{facing:15.5},{facing:360},{facing:-1},{facing:'30'},{place:'Seoul'}]){
        assert.throws(()=>C.load(JSON.stringify({...o,sun:{...sun,...patch}})),/homeFile/);
      }
      assert.throws(()=>C.load(JSON.stringify({...o,format:'hwm.home/3'})),/homeFile/);
      assert.throws(()=>C.load(JSON.stringify({...o,sun:L.standard})),/homeFile/);
    }
    """)


def test_home_walk_retargets_the_comfortable_cycle_to_fixed_length_legs():
    run("""
    for(const m of ['home_mesh','home_actor','home_player'])require('./hwm_'+m);
    const {HomeGait:G,HomeMesh:B,HomePlayer:P,HomeActor:A,WalkwayMotion:W}=HWMStudio;
    const measured=W.speeds.find(v=>v.condition==='C4').motion;
    const total=4096,tau=2*Math.PI;
    const mae=[0,0],stance=[0,0],peak=[0,0];
    const length=(a,b)=>Math.hypot(...B.sub(a,b));
    let prev=G.frame(0),both=0;
    for(let i=1;i<=total;i++){
        const phase=i*tau/total,frame=G.frame(phase);
        assert(Math.abs(frame.y-prev.y)*total<.43);
        assert(Math.abs(G.bob(phase))<.0111);
        for(let j=0;j<2;j++){
          const f=frame.feet[j],{hip:h,knee:k,ankle:a}=f;
          if(!f.swing)stance[j]++;
          assert(Math.abs(length(h,k)-.441)<1e-9);
          assert(Math.abs(length(k,a)-.433)<1e-9);
          assert(length(k,prev.feet[j].knee)*total<2.1);
          const t=(i/total+.75+(j?0:.5+measured.leftOn/100))%1;
          const read=part=>{
            const s=measured.pose[(j?'R':'L')+part],x=s.length*t,l=Math.floor(x);
            return s[l]*(1-x+l)+s[(l+1)%s.length]*(x-l);
          };
          const pitch=(p,q)=>Math.atan2(p[2]-q[2],p[1]-q[1])*360/tau;
          const e=Math.abs(pitch(h,k)-pitch(k,a)-read('thigh')+read('shank'));
          mae[j]+=e/total;
          peak[j]=Math.max(e,peak[j]);
        }
        if(frame.feet.every(f=>!f.swing))both++;
        prev=frame;
    }
    // Fidelity to the input channel, not a held-out medical evaluation.
    assert(mae[0]<.95&&mae[1]<1.08,mae);
    assert(peak[0]<4.1&&peak[1]<7,peak);
    assert(Math.abs(stance[0]/total-measured.leftStance/100)<=1/total);
    assert(Math.abs(stance[1]/total-measured.stance/100)<=1/total);
    assert(both===stance[0]+stance[1]-total);
    const p=P.initial(),q=P.initial();
    for(let i=0;i<56;i++){
       P.step(p,.01,{forward:1});P.step(q,.01,{forward:1},false,true);
       assert.deepEqual(p.p,q.p);assert.equal(p.phase,q.phase);assert.equal(q.bob,0);
    }
    assert.deepEqual(A.floorPose(p).legs,A.floorPose(q).legs);
    """)


def test_home_shoes_follow_the_sole_and_shadows_clear_the_floor_in_both_resolutions():
    run("""
    for(const m of ['home_mesh','home_actor'])require('./hwm_'+m);
    const {HomeGait:G,HomeMesh:Mesh,HomeActor:A,HomeSneaker:B}=HWMStudio;
    const n=1024;
    for(const coarse of [true,false]){
      const old=[[],[]];
      let locked=0,raised=0;
      for(let i=0;i<=n;i++){
        const phase=i*Math.PI*2/n;
        const heading=.741,d=i*G.stride/n;
        // A full steady stride exclusively over level wood.
        const p=[-1+Math.sin(heading)*d,1.82-Math.cos(heading)*d];
        const pose=A.floorPose({p,phase,heading,walking:true});
        const pads=A.soles(pose);
        assert(pads.every(Number.isFinite));
        for(const [index,f] of pose.gait.feet.entries()){
           const m=Mesh.create(undefined,coarse);
           m.group(p[0],0,p[1],-heading,()=>{
             m.group(...f.ankle,f.toeOut,()=>B.draw(m,f.side,f.boot,coarse));
           });
           const patch=m.patches[0],base=patch.points;
           let next=[],min=Infinity;
           for(const {points:v} of m.patches)for(let j=0;j<v.length;j+=6){
              min=Math.min(min,v[j+1]);
              if(!(i%32)){
                assert(Number.isFinite(v[j]+v[j+2]));
                assert(Math.abs(Math.hypot(v[j+3],v[j+4],v[j+5])-1)<1e-5);
              }
           }
           const expected=f.ankle[1]-f.boot.height;
           assert(min>=-2e-7&&Math.abs(min-expected)<2e-7);
           if(!f.swing)assert(min<2e-7);
           if(min>.032)raised++;
           // Sample the actual centreline vertices on the tread, independent of
           // the player's footprint estimate. A given planted point stays put.
           for(let k=0;k<base.length;k+=6*(patch.nx+1)){
             const v=base.slice(k,k+3),prior=old[index][next.length];
             if(prior&&v[1]<1e-7&&prior[1]<1e-7){
                locked++;
                assert(Math.hypot(v[0]-prior[0],v[2]-prior[2])<5e-6);
             }
             next.push(v);
           }
           old[index]=next;
           // Each of the four contact occluders lies on the actual shoe.
           for(let j=index*12;j<index*12+12;j+=3)
             assert(next.some(q=>Math.hypot(q[0]-pads[j],q[1]-pads[j+2],q[2]-pads[j+1])<1e-6));
        }
      }
      assert(locked>1200&&raised>30);
    }
    """)


def test_home_walking_anatomy_preserves_contacts_and_follows_all_spawn_routes():
    if not shutil.which("node"):
        pytest.skip("Node checks the travelling cutaway")
    path = ASSETS.parents[3] / "tools/atlas/check_home_stride.cjs"
    subprocess.run(["node", str(path), "--quick"], check=True, timeout=30)


def test_home_rehearsal_is_reversible_and_uses_the_paused_route():
    run("""
    for(const k of ['home_mesh','home_player','home_limbs','home_stride'])require('./hwm_'+k);
    const {HomePlayer:P,HomeStride:Q,HomeMesh:Mesh}=HWMStudio;
    const s=P.initial();
    assert(P.go(s,'window'));
    const before=structuredClone(s);
    const choice=Q.choices(s);
    assert.equal(choice.length,1);
    assert.equal(choice[0].guide,s.guide);
    const clip=Q.clip(choice[0]);
    const a=clip.study(.365);
    assert.equal(a.guide.d.toFixed(2),"1.74");
    assert.deepEqual(a.strideStudy.feet.map(f=>f.degrees.toFixed(1)),["67.2","11.7"]);
    assert.deepEqual(a.strideStudy.feet.map(f=>f.swing),[true,false]);
    assert.equal((a.strideStudy.feet[0].gap*100).toFixed(1),"5.8");
    assert.equal(clip.study(1).guide.d,s.guide.span);
    assert.deepEqual(clip.study(.365),a);
    for (const f of [0,.04,.365,.602,1]) {
      const patches=Q.traces(clip.study(f).strideStudy);
      assert(patches.length>2&&patches.every(p=>p.layer===4));
      assert(Mesh.arrays(patches).vertices.every(Number.isFinite));
    }
    assert.deepEqual(s,before);
    """)


def test_home_follow_fits_the_character_above_the_dock_and_preserves_rays():
    run("""
    for(const m of ['math','home_mesh','home_actor','home_avatar','home_player','home_kitchen',
                    'home_cup','home_follow','home_render','home_room']) require('./hwm_'+m);
    const {HomeActor:A,HomePlayer:P,HomeRender:R,HomeFollow:L,HomeRoom:T}=HWMStudio;
    const rig=L.create(T.build());
    const s={...P.initial(),follow:true,heading:.37};
    const patches=A.build({...s,plan:true});
    assert(patches.length>0);
    for(const [w,h,above,below] of [
        [320,480,105,63],[320,568,108,63],[390,844,108,63],[568,320,45,59],
        [844,390,52,59],[768,1024,60,119],[1024,700,65,124],[1440,900,74,132],
        [2560,1080,96,154],[960,540,68,122]]){
      const followFrame={top:above/h,bottom:below/h};
      const v=R.camera(w,h,{...s,followFrame},rig);
      const original=R.camera(w,h,s,rig);
      assert.deepEqual(v.eye,original.eye);
      let head=h,sole=0;
      for(const {points:p} of patches)for(let j=0;j<p.length;j+=6){
        const [x,y]=v.project([p[j],p[j+1],p[j+2]]);
        assert(x>0&&x<w&&y>above&&y<h-below,[w,h,x,y]);
        head=Math.min(head,y);
        sole=Math.max(sole,y);
      }
      assert(sole-head>.55*(h-above-below),[w,h,sole-head]);
      for(const zoom of [1,1.3,1.68]){
        for(const angle of [-.5,0,.4]){
          const view=R.camera(w,h,{...s,followFrame,zoom,yaw:s.yaw+angle},rig);
          const ground=[s.p[0]-.35,0,s.p[1]-.7];
          const pixel=view.project(ground);
          const hit=view.ground(...pixel);
          assert(M.dist(hit,[ground[0],ground[2]])<.0002);
          for(const id of ['table','sofa']){
            const [u,y]=view.project(M.stations[id][1]);
            // At +0.4 radians the fridge really hides the table until zoom moves the eye forward.
            const behind=id==='table'&&angle===.4&&zoom===1;
            if(u>0&&u<w&&y>0&&y<h) assert.equal(P.pick(view,u,y,false)?.id,behind?'fridge':id);
          }
        }
      }
    }
    """)


def test_home_stride_lens_keeps_the_feet_clear_of_mobile_controls_at_spawn():
    run("""
    for(const k of ['math','home_mesh','home_player','home_actor','home_follow','home_room','home_render'])
      require('./hwm_'+k);
    const {HomeActor:A,HomePlayer:P,HomeRender:R,HomeFollow:L,HomeRoom:T,
           HomeMesh:B,HomeSneaker:K}=HWMStudio;
    const rig=L.create(T.build());
    // Available pixels below the shoes include the compact 50 px bar
    // on landscape phones and the 104 px panel in taller viewports.
    const sizes=[[320,568,118],[390,820,118],[568,320,59],[760,392,59],
        [1280,720,125],[1440,900,135],[1024,780,125],[1136,546,127]];
    for(const feet of [true,false]){
      const s={...P.initial(),walking:true,follow:true,target:'bed',
               orbit:{zoom:1,azimuth:0,tilt:0,feet}};
      const original=JSON.stringify(s);
      const views=sizes.map(([w,h,pad])=>{
        const v=R.camera(w,h,s,rig);
        assert(v.detail&&v.body);
        assert(rig.sweep(v.pivot,B.sub(v.eye,v.pivot),.055)>.999);
        return point=>{
          const [u,y]=v.project(point);
          assert(u>=0&&u<w&&y>0&&y<h-pad,[w,h,u,y,pad]);
        };
      });
      for(let i=0;i<60;i++){
        const f=A.floorPose({...s,phase:i*Math.PI/30});
        if(!feet)for(const view of views)view([s.p[0],f.gait.y+.825,s.p[1]]);
        const m=B.create();
        m.group(s.p[0],0,s.p[1],-s.heading,()=>f.gait.feet.forEach(g=>{
           m.group(...g.ankle,g.toeOut,()=>K.draw(m,g.side,g.boot,false));
        }));
        for(const q of m.patches.filter(p=>p.color===0x8e694c)){
          const p=q.points;
          for(let j=0;j<p.length;j+=6){
             const xyz=[p[j],p[j+1],p[j+2]];
             for(const view of views)view(xyz);
          }
        }
      }
      assert.equal(original,JSON.stringify(s));
    }
    """)


def test_home_chair_view_fits_between_readout_and_controls():
    run("""
    for(const m of ['math','home_mesh','home_actor','home_avatar','home_player','home_kitchen',
                    'home_cup','home_follow','home_render','home_room']) require('./hwm_'+m);
    const {HomeActor:A,HomePlayer:P,HomeRender:R,HomeFollow:L,HomeRoom:T,HomeMesh:B}=HWMStudio;
    const rig=L.create(T.build());
    const s={...P.initial(),follow:true,studying:true,p:at('sofa'),heading:Math.PI/2,
      orbit:{azimuth:0,tilt:0,zoom:1},action:{id:'sofa',kind:'rest',phase:0,facing:Math.PI/2}};
    const views=[[320,480,134,102],[320,568,134,102],[390,820,134,102],
                 [568,320,49,59],[760,392,49,59],[768,576,65,114],
                 [1024,768,78,125],[1280,720,78,125],[1440,900,78,127],
                 [320,568,115,160,false],[568,320,45,129,false],[1280,720,79,165,false]]
      .map(([w,h,above,below,studying=true])=>{
        const v=R.camera(w,h,{...s,studying},rig);
        assert(v.detail&&v.body);
        assert(rig.sweep(v.pivot,B.sub(v.eye,v.pivot),.055)>.999);
        return point=>{
          const [x,y]=v.project(point);
          assert(x>0&&x<w&&y>above&&y<h-below,[w,h,x,y]);
        };
      });
    for(let i=0;i<=30;i++){
      s.action.phase=i/30;
      const patches=A.build({...s,plan:true,coarse:i%2===1});
      assert(patches.length>0);
      for(const {points:p} of patches)for(let j=0;j<p.length;j+=48){
        for(const view of views)view([p[j],p[j+1],p[j+2]]);
      }
    }
    """)


def test_chair_clock_keeps_both_turns_at_real_speed_and_preserves_time():
    run("""
    const {HomeChair:C}=HWMStudio;
    assert(M.reachable([.57,-.92],'sofa'));
    assert(M.reachable([.53,-.48],'sofa')); // near the former armrest marker
    assert(!M.reachable(at('table'),'sofa'));
    for(const from of [-Math.PI/2,-.4,0,Math.PI/2,Math.PI]){
        const {rest,up,length}=C.timeline(from);
        for(const minutes of [1,10,60,240]){
            const timeline=C.clock(from,minutes);
            assert.equal(timeline.seconds,length);
            assert.equal(timeline.read(0),0);
            assert.equal(timeline.read(1),1);
            const total=minutes*60;
            assert(Math.abs(timeline.read(rest/length)*total-rest)<1e-9);
            assert(Math.abs(timeline.read(up/length)*total-total+length-up)<1e-9);
            assert.equal(C.frame({facing:from,phase:timeline.seek(.5)}).stage,'rest');
            let last=-1;
            for(let i=0;i<=1000;i++){
                const f=i/1000;
                const shown=timeline.read(f);
                assert(shown>last);
                assert(Math.abs(timeline.seek(shown)-f)<1e-10);
                assert(Math.abs(timeline.read(timeline.seek(f))-f)<1e-10);
                last=shown;
            }
        }
    }
    """)


def test_sofa_turns_contact_arm_reach_and_transfer_continuity():
    run("""
    for(const m of ['mesh','actor','avatar','player','kitchen','cup'])require('./hwm_home_'+m);
    const {HomeGait:G,HomeActor:A,HomeMesh:B,HomeChair:C,HomePlayer:P}=HWMStudio;
    const heading=Math.PI/2, s={...P.initial(),p:at('sofa'),heading,plan:true};
    const dist=(a,b)=>Math.hypot(...B.sub(a,b));
    const initial=A.floorPose(s),clock=C.timeline(heading);
    const stages=new Set(),n=Math.ceil(clock.length*240);
    let last,standing,peak=0;
    for(let i=0;i<=n;i++){
        const action={id:'sofa',kind:'rest',phase:i/n,facing:heading};
        const scene={...s,action};
        const {chair,contact,gait,center,angle}=A.floorPose(scene);
        const {y,feet,root}=gait;
        stages.add(chair.stage);
        const eye=C.eye(chair,s.pitch);
        if(last){
           assert(M.dist(center,last.center)<.006);
           assert(Math.abs(y-last.y)<.005);
           assert(Math.abs(root.lean-last.lean)<.02);
           assert(M.dist(eye.p,last.eye.p)<.014);
        }
        last={center,y,lean:root.lean,eye};
        if(!i||i===n){
           assert(M.dist(center,s.p)<1e-12);
           assert(Math.abs(y-initial.gait.y)<1e-12);
           assert(Math.abs(angle-heading)<1e-10);
           assert(Math.abs(eye.height-1.54)<1e-10);
        }
        assert(feet.some(p=>!p.swing));
        if(chair.stage!=='turn'){
           standing??=contact;
           for(const [j,a] of contact.entries()){
              assert.equal(a[2],0);
              assert(M.dist(a,standing[j])<1e-10);
              assert(M.covering(...a).material==='rug');
           }
        }
        peak=Math.max(peak,root.lean);
        for(const step of feet){
           const {hip,knee,ankle,side}=step;
           assert(Math.abs(dist(hip,knee)-G.thigh)<1e-10);
           assert(Math.abs(dist(knee,ankle)-G.shin)<1e-10);
           const shoulder=[side*.168,y+.45*Math.cos(root.lean),-.45*Math.sin(root.lean)];
           const {elbow,wrist}=C.arm(chair,step,shoulder);
           assert(Math.abs(dist(shoulder,elbow)-.28)<1e-10);
           assert(Math.abs(dist(elbow,wrist)-.261)<1e-10);
        }
        if(i%50||chair.stage==='turn')continue;
        for(const coarse of [true,false]){
           const body=A.build({...scene,coarse});
           let gap=Infinity;
           for(const {m,points} of body)if(m===B.Mat.denim){
             for(let k=0;k<points.length;k+=6){
               assert(Math.abs(Math.hypot(points[k+3],points[k+4],points[k+5])-1)<1e-5);
               const top=C.seatTop(points[k]);
               if(top>0)gap=Math.min(gap,points[k+1]-top);
             }
           }
           assert(gap>-.0006);
           if(chair.stage==='rest')assert(gap<.004);
        }
    }
    assert.deepEqual([...stages],['turn','lower','rest','rise']);
    assert(peak>.55&&peak<.64);
    """)


def test_chair_prediction_uses_the_past_five_poses_and_keeps_its_errors():
    run("""
    const {HomeChair:C,ChairMotion:ChairData}=HWMStudio;
    assert.equal(ChairData.people,18);
    for(const k of ['rise','lower']){
      const sec=C.seconds(k);
      for(let i=0;i<=100;i++){
        const t=i/100;
        const r=C.comparison(k,t);
        const history=[];
        for(let j=-4;j<=0;j++){
          const p=C.sample(k,t+.05*j/sec);
          history.push([p.gait.y,at('sofa')[0]-p.center[0],
            Math.sin(p.gait.root.lean),Math.cos(p.gait.root.lean)]);
        }
        const {weights:w,bias}=ChairData.forecast;
        let estimate=bias+r.now;
        for(let j=0;j<4;j++){
           estimate+=history[4][j]*w[j];
           for(let p=1;p<=4;p++)estimate+=(history[p][j]-history[p-1][j])*w[4*p+j];
        }
        assert(Math.abs(r.estimated-estimate)<1e-10);
        assert.equal(r.actual,C.sample(k,t+.25/sec).gait.y);
        assert.equal(r.now,history[4][0]);
      }
    }
    const seated=C.comparison('lower',1);
    assert.equal(seated.actual,seated.now);
    assert(Math.abs(seated.estimated-seated.now)>.01);
    """)


def test_flexed_shoes_cross_the_rug_and_tile_both_ways_without_clipping():
    run("""
    for(const m of ['home_mesh','home_player','home_actor'])require('./hwm_'+m);
    const {HomeMesh:Mesh,HomeSneaker:B,HomeActor:A,HomePlayer:P}=HWMStudio;
    for(const coarse of [true,false]){
      for(const [from,to] of [['sofa','basin'],['basin','sofa'],['sofa','sink'],['table','toilet']]){
        const s={...P.initial(),p:at(from).slice()};
        [s.yaw,s.pitch]=P.aim(s,from);s.heading=s.yaw;
        assert(P.go(s,to));
        const surfaces=new Set();
        let prev=A.floorPose(s),split=0;
        for(let i=0;s.target&&i<1200;i++){
          P.step(s,1/120);
          const pose=A.floorPose(s),{feet}=pose.gait;
          assert(Math.abs(pose.gait.y-prev.gait.y)<.009);
          if(Math.abs(feet[0].floor-feet[1].floor)>.004)split++;
          prev=pose;
          for(const f of feet){
            const m=Mesh.create(undefined,coarse);
            m.group(s.p[0],0,s.p[1],-s.heading,()=>{
              m.group(...f.ankle,f.toeOut,()=>B.draw(m,f.side,f.boot,coarse));
            });
            for(const {points:v} of m.patches)for(let j=0;j<v.length;j+=6){
              if(v[j+1]>.029)continue;
              const tile=M.covering(v[j],v[j+2]);
              const h=tile?.height??0;
              assert(v[j+1]>=h-1e-6);
              if(!f.swing&&v[j+1]<h+.00001)surfaces.add(tile?.material??'wood');
            }
          }
        }
        assert(split>5&&!s.target);
        assert(surfaces.has('wood'));
        if(from==='sofa'||to==='sofa')assert(surfaces.has('rug'));
        if(to==='basin'||from==='basin'||to==='toilet')assert(surfaces.has('tile'));
      }
    }
    """)


def test_turn_steps_alternate_support_and_keep_the_day_on_travel_distance():
    run("""
    for(const k of ['mesh','actor','player','sound'])require('./hwm_home_'+k);
    const {HomePlayer:P,HomeActor:A,HomeSound:Sound}=HWMStudio;
    const start=P.initial();
    assert(P.go(start,'bed'));
    const first=P.step(start,1/60);
    assert(start.pivot&&!start.walking);
    assert.equal(first.m,0);
    assert.deepEqual(start.p,M.spawn);
    assert(!Sound.footfall(start,0));
    P.stop(start);
    assert(!start.pivot&&!start.guide&&!start.stepAngle&&!start.target);
    for(const [from,to] of [['fridge','table'],['toilet','bed'],['desk','basin']]){
      const s={...P.initial(),p:at(from),phase:Math.PI};
      [s.yaw,s.pitch]=P.aim(s,from);s.heading=s.yaw;
      assert(P.go(s,to));
      const {span,steps}=s.guide;
      let distance=0,fixed=0,arrived,hits=0,prev=A.floorPose(s);
      for(let i=0;s.target&&i<1200;i++){
        const {m,arrived:id}=P.step(s,1/60);
        const f=A.floorPose(s);
        assert(M.free(s.p)&&m<=H.speed/60+1e-9);
        assert(f.gait.feet.some(foot=>!foot.swing));
        for(const [j,a] of f.contact.entries()){
          const b=prev.contact[j];
          if(a[2]===0&&b[2]===0){
            assert(M.dist(a,b)<1e-5);
            fixed++;
          }
        }
        if(Sound.footfall(s,m))hits++;
        prev=f;
        distance+=m;arrived=id;
      }
      assert.equal(hits,steps+1);
      assert(fixed>80&&Math.abs(distance-span)<1e-6);
      assert.equal(arrived,to);
      assert(!s.path.length&&!s.guide&&!s.pivot&&!s.walking);
      assert(M.dist(s.p,at(to))<=1e-7);
    }
    """)


def test_floor_navigation_through_the_gap_beside_the_bed():
    run("""
    for(const k of ['mesh','actor','player'])require('./hwm_home_'+k);
    const {HomePlayer:P}=HWMStudio;
    const beside=[4.67,-2.82],s=P.initial();
    assert(M.free(beside));
    for(const point of [beside,at('bed'),beside,M.spawn,M.spawn]){
      assert(P.go(s,null,point));
      for(let i=0;s.path.length&&i<400;i++){
        const dt=[.09,.014,.28,.055][i%4];
        const {m}=P.step(s,dt,{},true,true);
        assert(M.free(s.p)&&!s.pivot&&m<=dt*H.speed+1e-8);
      }
      assert(!s.path.length&&!s.guide);
      assert(M.dist(s.p,point)<=1e-7);
    }
    assert(P.go(s,'bed'));
    for(let i=0;i<60&&!s.walking;i++)P.step(s,.05);
    const p=s.p.slice();
    assert(s.guide&&s.stepAngle);
    P.step(s,.01,{right:1});
    assert(!s.path.length&&!s.guide&&!s.pivot&&!s.target&&!s.stepAngle);
    assert(M.dist(p,s.p)<.013);
    """)


def test_apartment_plan_matches_geometry_and_uses_walked_distances():
    run("""
    for(const k of ['mesh','light','floor','plan','actor','player'])require('./hwm_home_'+k);
    const {HomePlayer:P,HomeFloor:Floor,HomeLight:L,HomePlan:Plan}=HWMStudio;
    assert.equal(Floor.geometry,L.geometry);
    assert.deepEqual(Floor.extent,M.extent);
    for(const [key,scene] of Object.entries(Floor.cases)){
      const image=Buffer.from(Floor[key],'base64');
      assert.equal(image.toString('ascii',8,12),'WEBP');
      assert(Plan.exposure(scene).every(x=>x>=0&&x<=1));
    }
    assert(Plan.exposure(Floor.cases.day).every(n=>n<.01));
    assert(Plan.exposure(Floor.cases.sun)[0]>.98);
    assert(Plan.exposure(Floor.cases.lamp)[1]>.99);
    assert(Plan.exposure({...Floor.cases.sun,sky:'rain'})[0]===0);
    assert(Plan.exposure({...Floor.cases.lamp,lights:'off'})[2]>.55);
    for(const [id,[goal,[x,,z]]] of Object.entries(M.stations)){
       assert.equal(P.floorPick([x,z])?.id,id);
       const s=P.initial(),old=structuredClone(s);
       const plan=M.directions(s.p,id);
       assert.deepEqual(s,old);
       assert(P.go(s,id));
       assert.equal(plan.metres,s.guide.span);
       assert(plan.line.startsWith('M'+s.p.join(' ')));
       assert(plan.line.endsWith('L'+goal.join(' ')));
       assert.equal(M.directions(goal,id).metres,0);
    }
    const bath=M.directions(M.spawn,'basin');
    assert(bath.metres>M.dist(M.spawn,at('basin'))+.1);
    assert.deepEqual(P.floorPick(M.spawn),{point:M.spawn,id:null});
    for (const p of [[0,-1.7],[1.9,1.4],[-6,3]])assert.equal(P.floorPick(p),null);
    """)


def test_home_standing_soles_skinning_exports_and_frozen_predictions():
    if not shutil.which("node"):
        pytest.skip("Node checks the browser solver")
    path = Path(__file__).with_name("home_sway.cjs")
    subprocess.run(["node", str(path)], check=True, timeout=30)


def test_home_pupil_uniform_reference_and_room_samples_are_separate():
    run(r"""
    require('./hwm_home_pupil');
    const P=HWMStudio.HomePupil;
    for (const age of [20,28.58,35,67,80]) {
      let earlier=Infinity;
      for (const lux of [1,10,80,800,10000]) {
        const {mm,area}=P.estimate(lux,age);
        const z=Math.pow((lux/(Math.PI*.25))*Math.PI*30**2/846,.41);
        const d=7.75-5.75*z/(z+2);
        const ref=d+(age-28.58)*(.02132-.009562*d);
        assert.ok(Math.abs(ref-mm)<1e-10);
        assert.ok(Math.abs(area-Math.PI*ref*ref*.25)<1e-9);
        assert.ok(mm<earlier);
        earlier=mm;
      }
    }
    assert.equal(P.ageOf({shown:{person:{age:18}}}),20);
    assert.equal(P.ageOf({}),35);
    for (const a of [[1,19],[0,35],[10001,42],[5,81],[NaN,21],[26,Infinity]])
      assert.throws(()=>P.estimate(...a),/eyeRange/);
    const grid={origin:[0,0,0],spacing:[1,1,1],size:[2,2,2]};
    const volume=new Uint8Array(6*8*3);
    for (let j=0;j<48;j++) volume.set([j,255,2*j],3*j);
    for(let face=0; face<6; face++){
      const n=[0,0,0];n[face>>1]=face%2?-1:1;
      for (const [p,delta] of [[[.5,.5,.5],0], [[1.5,1.5,1.5],7], [[1,1,1],3.5],
            [[32,7,45],7],[[-3,-4,-5],0],[[1.25,.5,1.5],4.75]]) {
        const j=8*face+delta;
        assert.deepEqual(P.sample(grid,volume,p,n),[j/255,j*8/255]);
      }
    }
    const [a,b]=P.sample(grid,volume,[1,1,1],[.6,0,-.8]);
    assert(Math.abs((a*255)-(3.5+40*.64))<1e-10);
    assert(Math.abs(b-8*a)<1e-10);
    const s={p:[0,0],heading:0};
    assert(P.room(s,grid,volume,[1,0,0])>P.room({...s,sky:'rain'},grid,volume,[1,0,0]));
    assert(P.room(s,grid,volume,[1,0,0])>P.room({...s,heading:Math.PI},grid,volume,[1,0,0]));
    assert.equal(P.room(s,grid,volume,[0,1,0]),1);
    assert.equal(P.reading({...s,portrait:{pupilMM:3}},grid,volume,[1,0,0]),3);
    assert.equal(P.reading(s,grid,volume,[0,0,0]),P.estimate(1,35).mm);
    assert.equal(P.request("drink water"),undefined);
    assert.deepEqual(P.request("동공 보여줘").values,[]);
    for (const example of ["35세 조도 800럭스에서 80럭스로 바뀌면 동공은?",
        "pupils from 800 to 80 lux age 35", "35살 동공 800 lx → 80 lx"])
      assert.deepEqual(P.request(example),{values:[800,80],age:35});
    assert.equal(P.request("show pupils at 10,000 lux").values[0],10000);
    for (const example of ["10세 동공","동공 -5럭스","81세 동공", "5 6 lx pupils",
          "pupil 10,001 lx","pupils 4.5 lux", "age 32 40yo pupil", "동공 물 200mL 마시기",
          "0럭스 동공 보기","pupils 10 lx 20 lx 30 lx", "동공 60000lx"])
      assert.throws(()=>P.request(example),/eyeRange/,example);
    """)


def test_home_pupil_experiment_replays_only_supported_layouts_without_filling_gaps():
    run(r"""
    require('./hwm_pupil_tasks');
    require('./hwm_home_pupil_screen');
    require('./hwm_home_pupil');
    const Q=HWMStudio.HomePupilScreen,P=HWMStudio.HomePupil, Tasks=HWMStudio.PupilTasks;
    assert.deepEqual(P.request("동공 4초 실험"),{task:{}});
    assert.deepEqual(P.request("동공 실험 0.5초에 −6%"),{task:{obs:-6}});
    assert.deepEqual(P.request("Pupil trial 0.50s +2.4%"),{task:{obs:2.4}});
    for(const text of ["동공 실험 0.5초에 +4.1%","pupil trial 0.5s -11%","동공 실험 1초에 -5%","동공 실험 500lx","pupil trial and drink"])
        assert.throws(()=>P.request(text),/eye(Trial)?Range/);
    for(const input of [{layout:"x"},{frequency:9},{pixel_surface:1},{obs:4.1},{obs:NaN},{obs:-10.1},{color_mode:"blue"}])
        assert.throws(()=>Q.predict(input),/eyeTrialRange/);
    let n=0;
    for(const layout of ['one','four'])
      for(const pixel_surface of Tasks.levels.pixel_surface)
       for(const color_mode of Tasks.levels.color_mode)
        for(const frequency of Tasks.levels.frequency){
          const cfg={layout,pixel_surface,color_mode,frequency}, a=Q.predict({...cfg,obs:-10}),b=Q.predict({...cfg,obs:4});
          assert.deepEqual(a.current,b.current);
          assert.equal(a.current.length,80);
          assert(Math.abs(a.current[0])<1e-6);
          assert.equal(a.last.length,60);
          assert.equal(a.offset.length,60);
          for(const u of [a,b]){
            const rows=Q.csv(u).trim().split(/\r?\n/).slice(1).map(r=>r.split(','));
            assert.equal(rows.length,80);
            for(const [i,r] of rows.entries()){
              assert.equal(Number(r[4]),i/20);
              assert.equal(r[6],i===10?String(u.cfg.obs):'');
              assert.equal(r[8]==='',i<20);
              assert.equal(r[9]==='',i<20);
            }
            for(const y of [...u.current,...u.last,...u.offset])assert(y>=-18&&y<=12);
            for(const [i,y] of u.offset.entries()){
              assert(Math.abs(y-u.current[i+20]+u.current[10]-u.cfg.obs)<1e-10);
              assert(Math.abs(b.last[i]-a.last[i]-14*Tasks[layout].last[11][i])<1e-9);
            }
          }
          n++;
        }
    assert.equal(n,72);
    """)
