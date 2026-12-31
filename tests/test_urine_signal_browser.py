"""No raw records required to replay the browser assay calculations."""

from __future__ import annotations

import json
import shutil
import subprocess

import pytest

from tools.evidence import urine_signal_assets as data


def node(code):
    program = shutil.which("node")
    if not program:
        pytest.skip("browser checks require Node")
    script = (
        """
    const assert = require("node:assert/strict");
    globalThis.HWMStudio = {};
    for(const name of ["_data",""])require("./hwm_urine_signal"+name+".js");
    const U=HWMStudio.UrineSignal;
    """
        + code
    )
    return subprocess.run(
        [program, "-e", script],
        cwd=data.TARGET.parent,
        check=True,
        text=True,
        capture_output=True,
    ).stdout


def test_study_only_exports_verified_aggregates():
    assert data.render() == data.TARGET.read_text(encoding="utf-8")


def test_sample_difference_reconciles_without_using_the_assay():
    node("""
    const {mg,pct}=U.difference({mg:7,ml:260},160,5);
    assert.equal(mg,8);
    assert.equal(pct,0.005);
    for(let i=1;i<=10000;i++){
      const {fromMass,fromVolume,delta}=U.difference({mg:i/30,ml:20+i%530},20+i%320,2+i%45);
      assert(Math.abs(fromMass+fromVolume-delta)<1e-10);
    }
    assert.equal(U.difference({mg:8,ml:160},160,8).fromVolume,0);
    assert.equal(U.difference({mg:8,ml:260},160,5).fromMass,0);
    for(const [mg,ml,v,c] of [[1,0,10,2],[1,2,0,3],[1,2,3,-1],[NaN,1,1,0],[0,1,2,Infinity]]){
      assert.throws(()=>U.difference({mg,ml},v,c));
    }
    """)


def test_protocol_and_limits_are_enforced():
    node("""
    assert.equal(U.request('초콜릿 음료 요당 실측').drink,1);
    assert.equal(U.request('지방 음료 소변 포도당 신호').drink,2);
    assert.equal(U.request('glucose drink urine signal').drink,0);
    assert.equal(U.request('초코파이 두 개 먹고 한시간 후 소변'),null);
    assert.equal(U.request('배뇨 기록 비교').tab,2);
    const x=U.fixture(0);
    const v=U.predict(0,"glucose",x);
    assert.throws(()=>U.predict(0,"glucose",{...x,g1:150}));
    assert.throws(()=>U.predict(0,"both",{...x,u0:0}));
    assert.throws(()=>U.predict(0,"blood",{...x,i1:NaN}));
    assert.throws(()=>U.predict(3,"spot",x));
    assert.throws(()=>U.predict(0,"concurrent",x));
    assert.equal(v.final,null);
    assert.deepEqual(v,U.predict(0,"glucose",{...x,g2:1234,u0:NaN,i0:0,i1:500}));
    const out=U.csv(v);
    assert(!out.includes("1234"));
    assert(out.includes("relative_glucose_signal"));
    for(const key of Object.keys(U.enabled)){
      const allowed=U.enabled[key];
      const proxy=new Proxy(x,{get(o,k){assert(allowed.includes(k));return o[k]}});
      U.predict(0,key,proxy);
    }
    """)


def test_all_seven_fitted_predictions_match_python_across_drink_and_quartile():
    np = pytest.importorskip("numpy")
    from tools.evidence import urine_signal_model as model

    f = json.loads((data.ROOT / "urine_signal_fit.json").read_text())
    report = json.loads((data.ROOT / "urine_signal_results.json").read_text())
    before = np.array(report["results"]["glucose"]["observed"]["beforeQuartiles"])
    rows = json.loads(
        node("""
    const out={};
    for(const key of Object.keys(U.enabled)){
      out[key]=[0,1,2].map(q=>[0,1,2].map(j=>{
        const x=Object.fromEntries(U.enabled[key].map(k=>[k,U.quartiles(j,k)[q]]));
        return U.predict(j,key,x).change;
      }));
    }
    console.log(JSON.stringify(out));
    """)
    )
    for key, v in f["models"].items():
        m = model.Fit(*(np.asarray(v[k]) for k in ["center", "scale", "mean", "slope"]))
        plasma = np.array(f["plasmaQuartiles"])[:, :, : v["hour"] + 1]
        x = model.features(key, plasma, before)
        np.testing.assert_allclose(rows[key], m.predict(x), atol=1e-11, rtol=0)
