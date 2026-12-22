"""Body clock, journal inputs, and deliberately separate sources."""

from __future__ import annotations

import json
import shutil
import subprocess

import pytest

from tools.evidence import arrival_assets

SETUP = """
const assert=require('node:assert/strict');
for(const key of [
'dynamics','food_data','foods','prompt','rollout_data','rollout','rollout_world',
'wrist_model','wrist_world','arrival_data','sensor_step','timeline','timeline_language',
'timeline_session','timeline_plot'])require('./hwm_'+key);
const {Dynamics:D,ScenarioPrompt:P,Timeline:T,TimelineSession:I,TimelineLanguage:L,TimelinePlot:G}=globalThis.HWMStudio;
const run=D.plan({renal:D.kidney()},[D.makeEvent('meal'),D.makeEvent('walk',30,{amount:5.5})]);
const make=(source=run,parse=P.parse)=>I.create(source,[],45,parse);
const s=make();
"""


def session(script):
    if not shutil.which("node"):
        pytest.skip("Install Node for the browser model tests")
    return subprocess.run(
        [
            "node",
            "-e",
            SETUP
            + "(async()=>{"
            + script
            + "})().catch(e=>{console.error(e);process.exitCode=1});",
        ],
        stdout=subprocess.PIPE,
        text=True,
        check=True,
        cwd=arrival_assets.ASSETS,
        timeout=30,
    ).stdout


def test_sentences_become_timed_updates_not_precomputed_outputs():
    session("""
    const before=JSON.stringify(run);
    assert.equal(L.request("상태 갱신소"),null);
    assert.equal(L.request("update state: walk 30 minutes").text,"walk 30 minutes");
    const a=await s.prompt('상태 갱신 30분 전에 초코파이 두 개 먹었고 지금 혈당 112 맥박 76, 10분 뒤 20분 걷기');
    assert.deepEqual(a.stream.actions.get('e1'),{start:120,duration:5,carbs:50,protein:4,fat:14});
    assert.deepEqual(a.stream.actions.get('e2'),{start:160,duration:20,kind:"walk"});
    assert.deepEqual(a.stream.readings(150),[112,76]);
    assert.equal(a.stream.simulatedThrough,150);
    assert.equal(G.history(a,0,'glucose'),112);
    assert.equal(G.point(a,a.a,30).glucose,a.a.points[5].glucose);
    assert.equal(G.point(a,a.a,0),null);
    assert.equal(a.stream.scores.length,0);
    const plan=s.plan(77,'pulse');
    assert.equal(plan.inspect,77);assert.equal(plan.focus,'hr');
    assert.deepEqual(Object.keys(plan).sort(),['assumptions','events','focus','inspect','start']);
    const behind=s.configure({compare:'e2'});
    assert.deepEqual(behind.a.points.slice(0,2),behind.b.points.slice(0,2));
    assert.notDeepEqual(behind.a.points.slice(2),behind.b.points.slice(2));
    assert.deepEqual(behind.a.points,a.a.points);
    const hidden=s.configure({plan:false,compare:'future'});
    assert.deepEqual(hidden.b.points,a.a.points);
    assert.notDeepEqual(hidden.a.points,a.a.points);
    const b=await s.prompt('30 minutes ago ate 2 choco pies, now cgm 112 pulse 76, 10 minutes later walk for 20 minutes');
    assert.deepEqual(b.a,a.a);
    const c=await s.prompt('초코파이 두 개 먹고 20분 걷기. 10분만 걷고 멈췄어. 지금 혈당은 112야.');
    assert.equal(c.clock,135);
    assert.equal(c.stream.readings(135)[0],112);
    assert.deepEqual(s.state().run.events.map(e=>[e.kind,e.at,e.duration]),[['meal',0,5],['walk',5,10]]);
    await s.prompt("걷기 7분만");
    assert.equal(s.view().stream.readings(135)[0],112);
    assert.equal(s.state().run.events.length,2);
    assert.equal(s.state().run.events[1].duration,7);
    assert.equal(JSON.stringify(run),before);
    """)


def test_limits_missing_data_and_body_are_separate():
    session("""
    const a=await s.prompt("초코파이 한상자 먹고 한시간뒤에 쉬를 할때");
    assert.equal(a.warning,'dose');
    assert(!a.stream&&!a.a&&!a.b);
    assert.throws(()=>s.copy(),/dose/);
    assert.deepEqual(s.state().run.samples.map(r=>r.at),[80]);
    await s.prompt('초코파이 두 개 먹고 물 300 ml, 한 시간 뒤 소변');
    const r=s.state().run;
    assert.deepEqual(s.view().ignored.map(x=>x.e.kind),['water','void']);
    const b=s.configure({compare:'latest',readings:[108,null]});
    const c=s.configure({readings:[177,98]});
    assert.equal(s.state().run,r);
    assert.notDeepEqual(b.a.points,c.a.points);
    assert.deepEqual(b.b.points,c.b.points);
    assert.equal(c.clock,150);
    assert.deepEqual(c.stream.readings(150),[177,98]);
    assert.equal(c.stream.scores.length,0);
    s.configure({at:75});
    assert.deepEqual(s.state().readings,[null,null]);
    assert.throws(()=>s.edit(0,{duration:-1}));
    assert.equal(s.state().run,r);
    assert.throws(()=>s.configure({readings:[0,99]}),/range/);
    assert.deepEqual(s.state().readings,[null,null]);
    assert.throws(()=>L.split('혈당 134 혈당 115'),/bounds/);
    assert.throws(()=>L.split('30분 전 혈당 99 지금 맥박 79'),/sensor/);
    """)


def test_no_future_samples_reenter_replay_or_crossed_branches():
    session("""
    const v=s.view();
    const snapshot=v.stream.dump();
    s.state().run.data.hr.fill(99,s.state().at);
    s.state().run.data.glucose.fill(200,s.state().at);
    assert.equal(s.configure({}).stream.dump(),snapshot);
    const branch=s.copy();
    s.configure({at:0,readings:[150,115]});
    assert.equal(branch.stream.dump(),snapshot);
    const report=s.append({elapsed:45,age:15,readings:[120,null]});
    assert.deepEqual(report.stream.scores.map(x=>[x.serial,x.end,x.received]),[[1,195,210],[2,195,210]]);
    assert.deepEqual(report.stream.forecasts.slice(0,2),v.stream.forecasts);
    const saved=s.stream().dump();
    await assert.rejects(s.record('15분 전 혈당 99'),/duplicate/);
    await assert.rejects(s.record('20분 전 커피 한 잔'),/unsupported/);
    assert.equal(s.stream().dump(),saved);
    const partial=await s.record('15분 전 심박 82');
    assert.deepEqual(partial.stream.readings(195),[120,82]);
    s.back();assert.equal(s.stream().dump(),saved);
    const changed=await s.record('걷기 8분만');
    assert.equal(changed.stream.actions.size,2);
    assert.equal(changed.stream.actions.get('e2').duration,8);
    assert.equal(s.state().run.events[1].duration,30);
    assert.equal(T.load(s.stream().dump(),180).simulatedThrough,165);
    assert.equal(T.load(s.stream().dump(),90).simulatedThrough,90);
    """)


def test_private_prefix_roundtrip_and_rewind():
    pytest.importorskip("numpy")
    from human_worldmodel.learning.timeline import Timeline

    data = session("""
      s.copy();
      s.append({elapsed:30,age:10,readings:[140,104]});
      process.stdout.write(s.stream().dump());
    """)
    stream = Timeline.load(data)
    assert stream.synthetic_through == 165
    assert stream.time == 195
    assert len(stream.scores) == 4
    assert Timeline.load(data, through=160).synthetic_through == 160
    assert Timeline.load(data, through=195).scores == stream.scores
    assert stream.fork().synthetic_through == 165
    stream.mark_simulated()
    assert Timeline.load(stream.dump()).synthetic_through == 195
    obj = json.loads(data)
    obj["synthetic_through"] = 205
    with pytest.raises(ValueError):
        Timeline.load(json.dumps(obj))


def test_late_async_parse_never_commits_against_a_newer_prefix():
    session("""
    let done;
    const z=make(run,()=>new Promise(ok=>{done=ok}));
    const p=z.prompt("25 g carbs");
    await Promise.resolve();
    z.configure({at:20});
    done(P.parse('25 g carbs'));
    assert.equal(await p,null);
    assert.equal(z.state().at,20);
    z.empty(600);
    const q=z.record("walk for 15 minutes");
    z.append({elapsed:10,readings:[102,null]});
    done(P.parse('walk for 15 minutes'));
    assert.equal(await q,null);
    assert(!z.stream().actions.size);
    const r=z.record("walk for 15 minutes");
    z.dispose();
    done(P.parse('walk for 15 minutes'));
    assert.equal(await r,null);
    assert.equal(z.view(),null);
    """)


def test_five_minute_alignment_across_midnight_and_uncertain_inputs():
    session("""
      const t=make(D.plan({},[D.makeEvent('meal',10)],360,1438));
      assert.equal((t.view().stream.start+t.view().clock)%5,0);
      assert.equal(t.state().at,47);
      t.configure({at:1440});
      assert.equal(t.state().at,1437);
      t.empty(1430,[true,false]);
      const late=await t.record('30분 전에 초코파이 두 개 먹었고 지금 혈당 112 맥박 76',{elapsed:35});
      assert.equal([...late.stream.actions.values()][0].start,5);
      assert.equal(late.stream.simulatedThrough,0);
      assert(late.a.notes.includes('insufficient_sensor_history'));
      const before=late.stream.dump();
      await assert.rejects(t.record('walk for 15 minutes'),/diary/);
      await assert.rejects(t.record('1시간 전 바나나'),/early/);
      assert.equal(t.stream().dump(),before);
    """)


def test_external_coverage_and_dose_warning_tracks_research_aggregates():
    demo = json.loads(
        session("""
    const H=globalThis.HWMStudio;
    H.IntakeView={button:()=>""};
    require("./hwm_timeline_evidence");require("./hwm_timeline_view");
    console.log(JSON.stringify([0,1].map(i=>{
        const t=(...a)=>a[i];
        return [H.TimelineEvidence.markup(t),H.TimelineView.warnings(t,['insufficient_sensor_history'])];
    })));
    """)
    )
    data = arrival_assets.ASSETS.parents[3] / "tools/evidence/arrival_pair_results.json"
    study = json.loads(data.read_text())["estimates"]["guard"]["D"]
    for evidence, warning in demo:
        assert "90%" in warning
        assert "10.13026/3z8q-x658" in evidence
        for item in study["nominal90"].values():
            assert f"{item['coverage']:.1%}" in evidence
        delta = study["device"]["same"]["difference"]["reported_minus"]["midpoint"][
            "change"
        ]
        assert f"{-delta:.2f}" in evidence


def test_model_comparison_retimes_only_planned_activity_in_both_engines():
    session("""
    require('./hwm_timeline_compare');
    const C=HWMStudio.TimelineCompare;
    const stream=(events,at=45)=>{
      const u=new T(480);
      u.advance(at);
      events.forEach((e,i)=>{
        const x=L.project(e,0);
        if(x)u.post('e'+i,x);
      });
      return u;
    };
    const rows=[
      D.makeEvent('meal',35,{amount:44,duration:15}),
      D.makeEvent('walk',38,{amount:5.4,duration:19}),
      D.makeEvent('run',68,{amount:9,duration:12}),
      D.makeEvent('ergometer',97,{amount:100,rpm:65,duration:18}),
      D.makeEvent('water',90,{amount:150})];
    const initial=D.plan(run.person,rows,360,480),a=stream(rows);
    const saved=a.dump();
    for(const policy of ['delay10','reverse','withheld']){
      const b=C.shifted(initial,45,60,policy),pred=C.compare(a,null,policy,60,false);
      if(policy==='withheld')assert.equal(b,initial);
      else {
        for(const name of ['hr','glucose','stepRate']){
          assert.deepEqual(b.data[name].slice(0,46),initial.data[name].slice(0,46));
        }
        assert.deepEqual(C.motionRows(stream(b.events),policy,60)[0],C.motionRows(a,policy,60)[1]);
      }
      assert.equal(pred.a.model,pred.b.model);
      assert.deepEqual(a.dump(),saved);
      assert.deepEqual(initial.events.filter(e=>!D.events[e.kind].exercise),b.events.filter(e=>!D.events[e.kind].exercise));
    }
    for(let i=0;i<48;i++){
      const at=31+i*2, w=[D.makeEvent('walk',at,{amount:4,duration:(i*7)%83+1})];
      for(const policy of ['delay10','reverse']){
        const other=C.rearrange(w,45,60,policy);
        assert.deepEqual(C.motionRows(stream(other),policy,60)[0],C.motionRows(stream(w),policy,60)[1]);
      }
    }
    assert.deepEqual(L.request('모델 실험 30분 전 초코파이'),{training:true,text:'30분 전 초코파이'});
    assert.deepEqual(L.request('Compare models 30 minutes ago'),{training:true,text:'30 minutes ago'});
    const missing=new T(420,[true,false]);
    missing.advance(30);
    const pair=C.compare(missing,null,'delay10',60,false);
    assert.deepEqual(pair.a.points,pair.b.points);
    assert(C.motionRows(missing,'delay10',60).flat().every(x=>x==null));
    """)
