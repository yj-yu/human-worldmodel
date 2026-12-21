"""Paired visit browser release, blind measurements and coupled estimates."""

from __future__ import annotations

import shutil
import subprocess

import pytest

from tools.evidence import prior_assets as data


def node(script):
    if not shutil.which("node"):
        pytest.skip("Node is optional")
    prelude = """
    const assert=require('node:assert/strict');
    require('./hwm_prior_data');
    require('./hwm_prior');
    const {Prior:P,PriorData:D}=HWMStudio;
    const close=(a,b)=>assert(Number.isFinite(a+b)&&Math.abs(a-b)<1e-7);
    const input=P.defaults();
    """
    subprocess.run(
        ["node", "-e", prelude + script], check=True, cwd=data.DEST.parent, timeout=20
    )


def test_export_uses_aggregate_fit_and_separate_score_tables():
    assert data.DEST.read_text() == data.render()
    payload = data.stored()
    assert set(payload) == {"fit", "report", "sha256", "credit"}
    assert payload["fit"]["n"] == 95
    assert set(payload["sha256"]) == {"fit", "results", "update_results"}
    assert payload["report"]["targets"] == [60, 90, 120]
    assert payload["report"]["primary"]["improving"] == 59
    assert payload["report"]["interaction"]["positive"] == 65
    assert payload["report"]["matched"]["both"]["paired"]["negative"] == 44
    assert "CC BY 4.0" in payload["credit"]


def test_conditional_forecast_and_innovation_accounting():
    node("""
    const ref=JSON.stringify(D.fit);
    for(let k=0;k<4;k++){
        const {a,b,delta,oral}=P.issue(input,k);
        assert.equal(oral.length,k+1);
        close(a.path[4][0],[155.1849820065,153.0762787816,151.1946848409,153.3378300855][k]);
        close(a.path[4][1],[55.2221323583,55.8808940008,54.9824489549,53.0865756274][k]);
        close(b.path[4][0]+delta,a.path[4][0]);
        for(const key of P.methods){
            const q=P.rollout(input.iv,oral,key);
            close(q.trace.reduce((s,v)=>s+v.change,q.fasting),q.path[4][0]);
            close(q.trace.filter(v=>v.index<8).reduce((s,v)=>s+v.change,q.fasting),q.before);
            for(let j=0;j<2;j++)for(let t=1;t<=4;t++){
                if(t<=k)assert.equal(q.band[t][j],null);
                else {
                    const [lo,hi]=q.band[t][j];
                    assert(lo<q.path[t][j]&&hi>q.path[t][j]);
                }
            }
        }
    }
    assert.equal(JSON.stringify(D.fit),ref);
    assert.throws(()=>P.issue(input,4),RangeError);
    assert.throws(()=>P.rollout(input.iv,input.oral.slice(0,3),'__proto__'),RangeError);
    """)


def test_masked_inputs_have_no_influence_and_measured_zero_is_not_missing():
    node("""
    const mask=[[],[true,false],[false,false]];
    const saved=P.issue(input,1,mask);
    const horizon=saved.a.path[4][0];
    input.oral[1][1]=500;
    input.oral[2][0]=270;
    input.oral[3]=[180,0];
    input.oral[4]=[100,50];
    assert.deepEqual(P.issue(input,1,mask),saved);
    close(P.issue(input,2,mask).a.path[4][0],horizon);
    mask[1][1]=true;
    input.oral[1][1]=0;
    assert.notEqual(P.issue(input,1,mask).a.path[4][0],horizon);
    const b=P.issue(input,1,mask).b;
    const insulin=P.issue(input,1,mask,'iv_insulin').a;
    const onlyEarly=P.issue(input,1,mask,'early').a;
    input.iv[17][0]+=55;
    assert.deepEqual(P.issue(input,1,mask,'iv_insulin').a,insulin);
    input.iv[17][1]+=70;
    assert.deepEqual(P.issue(input,1,mask,'early').a,onlyEarly);
    assert.deepEqual(P.issue(input,1,mask).b,b);
    input.iv[0][1]+=1;
    assert.notDeepEqual(P.issue(input,1,mask).b,b);
    """)


def test_irregular_grid_in_log_space_and_bad_measurements():
    node("""
    const iv=P.ivTimes.map(t=>[100+3*Math.max(0,t),Math.expm1(1+Math.max(0,t)*.1)]);
    P.ivState(iv).forEach((x,j)=>close(x,[100,1,18,.6,60,2][j]));
    input.oral[0]=[100,null];assert.throws(()=>P.issue(input,1),RangeError);
    assert.throws(()=>P.ivState(iv.slice(1)),RangeError);
    for(const v of [null,'220',NaN,999,-5,Infinity]){iv[6][0]=v;assert.throws(()=>P.ivState(iv),RangeError);}
    """)


def test_synthetic_private_replay_matches_all_views():
    if not shutil.which("node"):
        pytest.skip("Node is optional")
    np = pytest.importorskip("numpy")
    from tools.evidence import prior as p
    from tools.evidence import prior_browser_check as browser

    rng = np.random.default_rng(20907)

    def panel(width):
        return rng.uniform([90, 4], [165, 74], (33, width, 2))

    summary = browser.verify(p.Visits(panel(18), panel(5), np.ones(33)))
    assert summary["issues"] == 33 * 40
    assert summary["values"] == 33 * 270
    assert summary["max_abs"] < 1e-7
