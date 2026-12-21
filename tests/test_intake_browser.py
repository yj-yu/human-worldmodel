"""Verify the aggregate release and the same JavaScript used by the simulator."""

from __future__ import annotations

import shutil
import subprocess

import pytest

from tools.evidence import intake_assets as assets


def node(script):
    if not shutil.which("node"):
        pytest.skip("Node is optional")
    prelude = """
    const assert=require('node:assert/strict');
    globalThis.HWMStudio={};
    require('./hwm_intake_data');
    require('./hwm_intake_model');
    const {IntakeModel:M}=HWMStudio;
    const close=(a,b)=>assert(Number.isFinite(a+b)&&Math.abs(a-b)<1e-9);
    const h=Array(24).fill(98);h[23]=102;h[1]=null;
    const a=[{at:0,minutes:20,grams:[50,14,4]},{at:37.5,minutes:14.8,grams:[20,3,9]}];
    const path=(items,stepMin=5)=>M.run(h,480,items,{stepMin});
    """
    subprocess.run(
        ["node", "-e", prelude + script], check=True, cwd=assets.ASSETS, timeout=20
    )


def test_release_pins_training_and_both_evaluation_stages():
    assert assets.DEST.read_text(encoding="utf-8") == assets.render()
    archive = assets.data()
    assert set(archive) == {"fit", "studies", "duration"}
    assert archive["fit"]["train"]["people"] == 56
    assert archive["fit"]["train"]["starts"] == 831
    assert len(archive["fit"]["readout"]) == 21
    assert archive["duration"]["starts"] == 65
    for k, n, m in [("brno", 594, 445), ("duke", 61, 44)]:
        part = archive["studies"][k]
        assert part["sequence"]["starts"] == n
        assert part["after"]["starts"] == m
        assert sum(part["phase"]) == pytest.approx(
            part["sequence"]["reference_minus"]["merged"]["mae"], abs=2e-7
        )
        assert part["effect"]["interval"][0] < 0 < part["effect"]["interval"][1]


def test_forecast_matches_at_all_clock_resolutions_and_adds_up():
    node("""
    const ref=path(a,1);
    close(ref[30].value,115.3891828886733);
    close(ref[60].value,116.72971904145291);
    close(ref[120].value,108.27365450129142);
    assert.deepEqual(ref[0].grams,[0,0,0]);
    const alternative=path(M.alternatives(a,'first'),1);
    for(const r of ref) {
      if (r.t<=37) assert.deepEqual(r,alternative[r.t]);
      const y=102+r.drift+r.byNutrient.reduce((x,y)=>x+y,0);
      close(r.value,y);
    }
    assert(Math.abs(alternative[60].value-ref[60].value)>1);
    for(const step of [2,3,4,5,6,8,10,120]){
      for(const r of path([...a].reverse(),step))close(ref[r.t].value,r.value);
    }
    assert.deepEqual(path(a),M.run(h,480+1440,a));
    """)


def test_overlapping_meals_splitting_and_right_censoring():
    node("""
    const source=JSON.stringify(a);
    for(const k of ['merged','spread','timed','midpoint','fixed']){
      const items=M.alternatives(a,k);
      assert.deepEqual(M.total(items),[70,17,13]);
      items[0].grams[1]=17;
      assert.equal(JSON.stringify(a),source);
    }
    const small={at:7.155,minutes:.00031,grams:[10,4,15]};
    const late={at:115,minutes:20,grams:[20,10,8]};
    const full=path([small,...a,late],1);
    const slices=Array.from({length:20},(_,i)=>({at:i,minutes:1,grams:[2.5,.7,.2]}));
    for (const r of path([late,...slices,small,a[1]],1))close(r.value,full[r.t].value);
    for (const [i,x] of [85,23.5,30].entries())close(full[120].grams[i],x);
    const delta=path([small],1).map(r=>r.value);
    const impulse=path(M.alternatives([small],'midpoint'),1);
    assert(delta.every((y,i)=>Math.abs(y-impulse[i].value)<1e-7));
    """)


def test_updates_do_not_revise_the_past_or_change_the_diary_contrast():
    node("""
    const first=path([a[0]]), both=path(a);
    const out=M.revision(first,both,35,130);
    for(const r of out) {
        const c=r.t>35?(130-first[7].value)*Math.exp(-(r.t-35)/30):0;
        close(r.shift,c);
        close(r.revised_logged,r.logged+c);
        close(r.revised_first,r.first+c);
        close(r.revised_logged-r.revised_first,r.logged-r.first);
    }
    assert.throws(()=>M.revision(first,both,40,130),/past/);
    assert.throws(()=>M.revision(first,both,31,130),/past/);
    assert.throws(()=>M.revision(first,both,30,NaN),/reading/);
    """)


def test_input_validation_and_missing_bins():
    node("""
    const check=(x)=>assert.throws(()=>M.run(x,480,a),/history/);
    const partial=h.slice();partial.fill(null,0,6);
    assert(M.validHistory(partial));
    partial[6]=null;check(partial);
    const sparse=h.slice();delete sparse[1];check(sparse);
    for(const v of [null,undefined,'110',39,401])check([...h.slice(0,-1),v]);
    for (const q of [{at:-.01},{minutes:Infinity},{grams:[1,-1,0]},{grams:[1,,3]}])
        assert.throws(()=>path([{...a[0],...q}]),RangeError);
    assert.throws(()=>path(a,7),RangeError);
    assert.throws(()=>M.alternatives(a,'constructor'),RangeError);
    assert.throws(()=>M.run(h,480,a,{w:Array(21)}),RangeError);
    """)


def intake(script):
    if not shutil.which("node"):
        pytest.skip("Node is optional")
    prelude = """
    const assert=require('node:assert/strict');
    for(const key of ['dynamics','food_data','foods','prompt','rollout_data','rollout','rollout_world','wrist_model','wrist_world','intake_data','intake_model','intake_session'])require('./hwm_'+key);
    const {Dynamics:D,ScenarioPrompt:P,Foods:F,IntakeSession:I}=HWMStudio;
    const run=D.plan({renal:D.kidney()},[D.makeEvent('meal'),D.makeEvent('walk',30,{amount:5.5})]);
    const make=(r=run,analyze=P.parse)=>I.create(r,[],0,analyze);
    const s=make();
    (async()=>{
    """
    subprocess.run(
        [
            "node",
            "-e",
            prelude
            + script
            + "\n})().catch(e=>{console.error(e);process.exitCode=1});",
        ],
        check=True,
        cwd=assets.ASSETS,
        timeout=20,
    )


def test_schedule_preserves_other_events_during_portion_and_clock_edits():
    intake("""
    const copy=JSON.stringify(run);
    assert.equal(s.view().events[0].duration,15);
    assert.deepEqual(s.state().meals[0].notes,['duration']);
    await s.prompt('섭취 간격 혈당 100 초코파이 두 개 먹고 20분 걷기, 물 250mL, 한시간 뒤 소변');
    assert.equal(s.state().history[0],100);
    const others=s.view().events.slice(1);
    assert.deepEqual(others.map(e=>e.kind),['walk','water','void']);
    s.divide(0);
    const pair=s.view().events.filter(e=>e.kind==='meal');
    assert.deepEqual(pair.map(e=>e.items[0]),[{id:'pie',grams:39},{id:'pie',grams:39}]);
    assert.deepEqual(s.view().total,[50,14,4]);
    assert.equal(s.view().second,30);
    assert.throws(()=>s.edit(0,{amount:26}),/locked/);
    s.edit(1,{at:2});
    assert.equal(s.view().issue,'overlap');
    assert(s.view().a[25].value>100);
    assert.equal(s.body(),null);
    assert.throws(()=>s.plan(0),/overlap/);
    s.edit(1,{at:31});
    assert.deepEqual(s.plan(35).events.filter(e=>e.kind!=='meal'),others);
    assert.equal(s.plan(35).inspect,35);
    assert.equal(s.plan(35).assumptions.length,others.length+2);
    s.weight(0,78);
    assert.deepEqual(s.view().total,[75,21,6]);
    s.numeric(0);
    assert(!('items' in s.view().events[0]));
    s.edit(0,{amount:12,fat:1});
    assert.deepEqual(s.view().total,[37,8,6]);
    assert.equal(JSON.stringify(run),copy);
    """)


def test_large_meal_fails_closed_for_the_forecast_but_retains_whole_body():
    intake("""
    await s.prompt('초코파이 한상자 먹고 한시간뒤에 쉬를 할때');
    assert.equal(s.view().a,null);
    assert.equal(s.view().warning,'limit');
    assert.deepEqual(s.view().total,[300,84,24]);
    assert.throws(()=>s.csv(),/forecast/);
    assert.equal(s.body().samples[0].at,80);
    s.divide(0);
    assert.equal(s.view().warning,'limit');
    s.remove(1);
    assert.equal(s.view().warning,'');
    assert.equal(s.view().total[0],150);
    assert.equal(s.view().a.length,121);
    s.remove(0);
    assert.equal(s.view().warning,'empty');
    s.add();
    assert(s.view().a);
    assert.throws(()=>s.edit(0,{duration:0}),/eating/);
    assert.throws(()=>s.edit(0,{at:120}),/offset/);
    assert.throws(()=>s.history('40,85'),/history/);
    """)


def test_prior_history_boundary_and_information_updates_are_local():
    intake("""
    const late=D.plan({},[D.makeEvent('walk',5),D.makeEvent('meal',133)]);
    const t=make(late);
    assert.equal(t.state().origin,130);
    assert.equal(t.state().meals[0].at,3);
    const prior=t.state().history.slice();
    late.data.glucose.fill(245,130);
    assert.deepEqual(make(late).state().history,prior);
    t.history([...Array(23).fill(96),106].join(' '));
    assert.equal(t.view().a[0].value,106);
    assert.equal(t.body().data.glucose[0],late.person.glucose);
    t.divide(0);
    t.add();
    assert.equal(t.view().u,30);
    t.configure({reading:145});
    const {revision,both}=t.view().correction;
    assert.equal(revision[30].shift,0);
    assert.equal(revision[35].shift,(145-both[30].value)*Math.exp(-5/30));
    assert.equal(both[120].grams[0],60);
    assert(t.view().a[120].grams[0]>80);
    const rows=t.csv().trimEnd().split('\\n');
    assert.equal(rows.length,122);
    assert(rows.every(row=>row.split(',').length===22));
    t.edit(2,{at:76});
    assert.equal(t.view().correction.revision,null);
    t.resetHistory();assert.deepEqual(t.state().history,prior);
    """)


def test_prompts_do_not_replace_newer_edits_or_survive_disposal():
    intake("""
    assert.equal(I.request('섭취 간격 초코파이 한 개').text,'초코파이 한 개');
    assert.equal(I.request('meal spacing: 25g carbs').text,'25g carbs');
    assert.equal(I.request('섭취 간격표'),null);
    const before=s.view();
    await assert.rejects(s.prompt('20분 걷기'),/needMeal/);
    assert.equal(s.view(),before);
    let done;
    const t=make(run,()=>new Promise(ok=>{done=ok}));
    const a=t.prompt('25g carbs');
    t.edit(0,{amount:45});
    done(P.parse('25g carbs'));
    assert.equal(await a,null);
    assert.equal(t.view().total[0],45);
    const b=t.prompt('30g carbs');
    t.dispose();
    done(P.parse('30g carbs'));
    assert.equal(await b,null);
    assert.equal(t.view(),null);
    """)
