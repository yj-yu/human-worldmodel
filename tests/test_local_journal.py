"""Offline conversion checks on generated boundary cases."""

from __future__ import annotations

import json
import shutil
import subprocess

import pytest

from tools.evidence import local_assets


def test_release_matches_every_group_and_has_no_traces():
    assert local_assets.OUTPUT.read_text() == local_assets.render()
    data = local_assets.data()
    for study in data.values():
        assert len(study["rows"]) == 36
        for group in study["rows"].values():
            if group["people"] < 10:
                assert group.keys() == {"people", "issued", "scored"}
            else:
                assert len(group["mae"]) == 4 and len(group["bands"]) == 3
    assert data["brno"]["matched"][:2] == [56, 2183]
    assert data["duke"]["length"][:2] == [13, 105]


def run(script):
    if not shutil.which("node"):
        pytest.skip("Install Node for browser import tests")
    return subprocess.run(
        [
            "node",
            "-e",
            """
        const assert=require("node:assert/strict");
        globalThis.HWMStudio={};
        for (const name of ["rollout_data","rollout","replay","arrival_data","sensor_step","timeline","personal_readout","local_journal"])
            require('./hwm_'+name);
        const {LocalJournal:J,Timeline:T,SensorReplay:R,PersonalReadout:A}=globalThis.HWMStudio;
        const rows=n=>Array.from({length:n},(_,i)=>[5*(i-n+1),5*(i-n+1),91+(i%20),72]);
        const csv=lines=>[R.CSV,...lines.map(a=>a.join(','))].join('\\n');
        (async()=>{"""
            + script
            + """})().catch(e=>{console.error(e);process.exitCode=1});""",
        ],
        cwd=local_assets.src.ASSETS,
        text=True,
        check=True,
        timeout=70,
        stdout=subprocess.PIPE,
    ).stdout


def test_csv_replay_matches_late_journal():
    output = run(r"""
    const source=rows(96);
    source[35][1]=-257;
    const logs=J.header+"\n-239,-300,meal,15,50,20,5\n-161,-180,walk,20,,,";
    const t=await J.fromCSV(csv(source),logs,60);
    assert.equal(t.time,480);
    assert.equal(t.start,1020);
    assert.equal(t.entries.find(row=>row[1]==="meal")[0],245);
    assert.equal(t.entries.find(row=>row[1]==="activity")[0],320);
    assert.equal(t.entries.find(row=>row[1]==="observe"&&row[3].end===180)[0],225);
    assert(!t.forecasts.some(row=>row.at===180));
    assert(t.forecasts.every(row=>row.at%30===0&&!row.with_plan));
    assert.deepEqual(t.diary,[true,true]);
    const b=await J.fromCSV(csv(source),null,60);
    assert.deepEqual(b.diary,[false,false]);
    const m=T.load(t.dump());
    assert.deepEqual(m.forecasts,t.forecasts);
    assert.deepEqual(A.review(m,{measured:true}),A.review(t,{measured:true}));
    process.stdout.write(t.dump());
    """)
    x = json.loads(output)
    assert x["format"] == "hwm.timeline/1" and x["through"] == 480
    pytest.importorskip("numpy")
    from human_worldmodel.learning.timeline import Timeline

    subject = Timeline.load(output)
    assert subject.time == 480
    assert any(r.prior > 0 for r in subject.personal(measured=True))


def test_coverage_limits_and_cancellation():
    run(r"""
    const input=csv(rows(60));
    await assert.rejects(J.fromCSV(input,null,1),/day/);
    await assert.rejects(J.fromCSV("a,b,c",null,0),/localSensorHeader/);
    await assert.rejects(J.fromCSV(csv([...rows(60),[0,0,127,80]]),null,0),/duplicate/);
    await assert.rejects(J.fromCSV(csv(rows(60).map(a=>[a[0],a[1],null,77])),null,0),/localCoverage/);
    for(const row of ["-10,-20,meal,12,75,10,", "-10,-20,meal,0,0,0,0","-5,-10,run,30,,,","-5,-8,no,5,,,","-15,-10,meal,5,75,5,30"]){
        await assert.rejects(J.fromCSV(input,J.header+"\n"+row,0));
    }
    const controller=new AbortController();
    await assert.rejects(J.fromCSV(input,null,0,{signal:controller.signal,onProgress:()=>controller.abort()}),/cancelled/);
    """)


def test_31_complete_days_can_be_saved_and_replayed():
    run("""
    const t=await J.fromCSV(csv(rows(31*288)),null,360);
    assert.equal(t.time,T.limit);
    assert(t.forecasts.length>1400);
    const encoded=t.dump();
    assert(encoded.length<8000000);
    const m=T.load(encoded);
    assert.equal(m.forecasts.length,t.forecasts.length);
    assert.deepEqual(m.forecasts.at(-1),t.forecasts.at(-1));
    """)
