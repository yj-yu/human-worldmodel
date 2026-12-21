"""Fixture-free checks for the streaming browser model and CSV replay."""

from __future__ import annotations

import json
import shutil
import subprocess

import pytest

from tools.evidence import stream_assets as assets


def test_stream_digests_and_results_keep_training_separate():
    assert assets.ASSET.read_text() == assets.render()
    data = assets.stored()
    manifest = json.loads((assets.HERE / "stream_fits.json").read_bytes())
    assert len(assets.LOCK) == 4
    for key in assets.LOCK:
        weights = data["models"][key]
        assert weights["source_fit_sha256"] == manifest["fits"][key][7]
        assert weights["history_bins"] == (None if key.startswith("stream") else 24)
        assert weights["train"] == {
            "people": 56,
            "recordings": 60,
            "bins": 173604,
            "origins": 22006,
        }
        assert "CC BY 4.0" in weights["credit"] and "Duke" not in str(weights)
        assert not {
            "sensors",
            "history",
            "logs",
            "sessions",
            "record",
            "loss",
            "state",
        }.intersection(weights)
        n = 22 if key.endswith("_basic") else 28
        assert len(weights["channels"]) == n
        for net in weights["net"]:
            assert len(net["state.weight_ih_l0"]) == 96
            assert len(net["state.weight_ih_l0"][0]) == n
    assert "ODC-By" in data["credit"]
    brno, duke = (data["evidence"][k] for k in ["brno", "duke"])
    assert brno["primary"]["issued"] == 21659 and duke["primary"]["issued"] == 3759
    assert brno["primary"]["change"]["scaled"]["improved"] == 45
    assert duke["primary"]["change"]["scaled"]["improved"] == 5
    assert (
        duke["primary"]["mae"]["linear"]["scaled"]
        < duke["primary"]["mae"]["stream"]["scaled"]
    )
    for row, n in [(brno, 19440), (duke, 3695)]:
        assert set(row["restore"]) == {"0", "1", "3", "6", "12"}
        assert all(cell["issued"] == n for cell in row["restore"].values())


def js(program):
    if not shutil.which("node"):
        pytest.skip("Node required")
    subprocess.run(
        [
            "node",
            "-e",
            r"""
globalThis.HWMStudio={}
const assert=require('node:assert/strict')
for(const id of 'rollout_data rollout replay sensor_gru stream_data stream stream_record'.split(' '))require('./hwm_'+id+'.js')
const {Stream:T,StreamRecord:R,SensorReplay:P}=HWMStudio
const rows=Array.from({length:24},(_,i)=>[105+i*.8,79-i*.25])
const almost=(a,b,limit=1e-9)=>assert.ok(Math.abs(a-b)<limit,[a,b])
"""
            + program,
        ],
        cwd=assets.ASSET.parent,
        check=True,
    )


def test_stream_prefix_is_observed_once_and_ignores_sibling_futures():
    js(r"""
let state=T.begin("stream",1435)
state=T.update("stream",state,[180,null])
assert.equal(state.clock,0)
assert.deepEqual(state.moments,[3,0,9,0,1,0])
assert.equal(T.levels(state)[1],null)
almost(T.levels(state)[0].mean,160)
for(let i=0;i<144;i++)state=T.update("stream",state,[null,null])
almost(state.moments[4],.5)
assert.deepEqual(state.age,[24,24])
state=T.update("stream",state,[null,84])
const original=structuredClone(state),bins=T.blank()
const expected=T.predict("stream",state)
bins[11]={run:1}
assert.deepEqual(T.predict("stream",state,bins,"H"),expected)
const full=T.predict("stream",state,bins,"F")
bins[11]={walk:.7}
const walk=T.predict("stream",state,bins,"F")
assert.deepEqual(full.slice(0,11),walk.slice(0,11))
assert.notDeepEqual(full,walk)
assert.deepEqual(state,original)
assert.throws(()=>T.update("window",state,[null,null]))
assert.throws(()=>T.update("stream",state,[NaN,0]))
""")


def test_stream_memory_perturbations_leave_last_two_hours_and_reset_predictions_fixed():
    js(r"""
const a=R.open(R.practice(rows,[91,69]),65)
const b=R.open(R.practice(rows,[136,85]),65)
const c=R.create()
const a0=a.history(0)
const x=c.load(a0)
assert.equal(x.reused,0)
assert.equal(c.load(a0).reused,a0.series.length)
const y=c.load(b.history(0))
assert.equal(y.reused,0)
const A=R.compare(x),B=R.compare(y)
assert.deepEqual(A.window,B.window)
assert.deepEqual(A.reset,B.reset)
assert.notDeepEqual(A.stream,B.stream)
assert.notDeepEqual(x.state.h,y.state.h)
assert.equal(x.state.clock,65)
assert.deepEqual(A.window.at(-1),T.predict("window",T.recent("window",65,rows)).at(-1))
const short=R.open(R.practice(rows,[80,65],2),65)
const same=R.compare(c.load(short.history(0)))
assert.deepEqual(same.stream,same.reset)
for(const n of R.allowed){
 const z=b.history(0,n)
 assert.equal(z.series.filter(p=>p[0]===null).length,12-n)
 const old=structuredClone(z)
 const p=c.load(z)
 const fresh=R.create().load(z)
 assert.deepEqual(p.state,fresh.state)
 assert.deepEqual(R.compare(p),R.compare(fresh))
 assert.deepEqual(z,old)
}
assert.throws(()=>b.history(0,7),/restore/)
assert.equal(c.load(b.history(0),true).state.moments,undefined)
""")


def test_stream_late_measurements_recompute_suffix_and_never_revise_earlier_output():
    js(r"""
const data=[]
for(let end=-355;end<=0;end+=5)data.push([end,end,110,end===-55?null:76])
data.push([-55,0,null,112])
const tape=R.open(P.sensorRows(data),0)
const before=tape.history(-30),after=tape.history(0)
assert.equal(before.series.at(-6)[1],null)
assert.equal(after.series.at(-12)[1],112)
assert.throws(()=>tape.history(-30,0),/restore/)
assert.deepEqual(tape.outcomes(-60,-30)[0],[110,null])
assert.deepEqual(tape.outcomes(-60,0)[0],[110,112])
const live=R.create()
const first=live.load(before)
const forecast=R.compare(first)
const newState=live.load(after)
assert.equal(newState.reused,60)
assert.deepEqual(newState.state,R.create().load(after).state)
assert.deepEqual(R.compare(live.load(before)),forecast)
assert.deepEqual(R.compare(first),forecast)
assert.throws(()=>tape.outcomes(-30,-60),/time/)
assert.throws(()=>tape.history(30),/time/)
live.clear()
assert.equal(live.load(after).reused,0)
""")
