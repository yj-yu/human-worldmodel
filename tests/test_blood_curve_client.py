"""Numerics, provenance and information boundaries of the blood trajectory view."""

from __future__ import annotations

import csv
import json
import shutil
import subprocess
from io import StringIO
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "src/human_worldmodel/studio3d/assets"


def node(script):
    if not shutil.which("node"):
        pytest.skip("Node is optional")
    bootstrap = """
    const assert = require("node:assert/strict");
    for (const name of ["blood_curve_data","blood_curve","blood_prompt"]) require("./hwm_"+name);
    const {BloodCurve:C,BloodCurveData:D,BloodPrompt:P}=HWMStudio;
    const raw=[[97,6,12],[99,7,11],[101,8,10],[176,53,35],[193,109,24],[154,68,17],[138,52,12]];
    const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,[x,y].join(" != "));
    """
    return subprocess.run(
        ["node", "-e", bootstrap + script],
        cwd=ASSETS,
        capture_output=True,
        text=True,
        check=True,
    ).stdout


def test_browser_uses_the_same_held_out_errors_for_the_same_target():
    report = json.loads((ROOT / "tools/evidence/blood_curve_results.json").read_text())
    data = json.loads(node("console.log(JSON.stringify(D));"))
    assert data["plan"] == report["plan"]
    assert data["units"] == report["units"]
    assert data["penalty"] == report["penalty"]
    assert data["n"] == report["cohort"]["included"]
    assert len(data["cuts"]) == 2
    for baseline, curves in data["models"].items():
        for origin, pack in curves.items():
            methods = report["held_out"][baseline][origin]["methods"]
            for key, result in methods.items():
                assert result["level_mae"] == pack["mae"][key]
                assert result["residual_deciles"] == pack["residuals"][key]


def test_forecasts_observe_only_the_supplied_prefix_and_allowed_inputs():
    node("""
    const saved=JSON.stringify([D,raw]);
    for(const base of ["zero","mean"])for(let n=4;n<=6;n++){
      const a=raw.slice(0,n), r=C.estimate(a,base);
      const altered=a.map((row,t)=>[row[0],row[1]*(t===n-1?2:1),row[2]]);
      const other=C.estimate(altered,base);
      assert.equal(r.origin,30*(n-3));
      assert.equal(r.seen[0][0],base==="mean"?99:101);
      assert.deepEqual(r.predictions.fasting,other.predictions.fasting);
      assert.deepEqual(r.predictions.median,other.predictions.median);
      for(const key of C.methods){
        assert.equal(r.predictions[key].length,7-n);
        for(const time of D.times.slice(n))for (let j=0;j<3;j++){
          const p=C.point(r,key,time,j);
          assert.ok(p.level>0 && p.mae>=0 && p.band[0]<p.band[1]);
          if(key==="carry")assert.equal(p.level,a.at(-1)[j]);
          if(key==="own"&&j!==1)assert.equal(p.level,C.point(other,key,time,j).level)
        }
      }
      assert.notEqual(C.point(r,"joint",120,0).level,C.point(other,"joint",120,0).level)
      assert.throws(()=>C.point(r,"joint",r.origin,0));
      assert.throws(()=>C.point(r,"joint",121,0));
      assert.throws(()=>C.point(r,"joint",120,3));
    }
    assert.equal(JSON.stringify([D,raw]),saved);
    const x=raw.slice(0,5);
    const c=C.estimate(x,"zero");
    x[0]=x[1]=null;
    assert.deepEqual(c,C.estimate(x,"zero"));
    assert.throws(()=>C.estimate(x,"mean"));
    for (const input of [raw,raw.slice(0,3),null,[]])assert.throws(()=>C.history(input));
    for (const bad of [null,0,NaN,Infinity,-10,"23"])assert.throws(()=>C.estimate([...raw.slice(0,3),[120,bad,19]]));
    assert.throws(()=>C.estimate(raw.slice(0,4),"other"));
    """)


def test_new_panel_revises_future_only_by_surprise_on_each_marker():
    node("""
    for(const base of ["zero","mean"])for(let n=4;n<=6;n++){
      const h=C.history(raw.slice(0,n),base);
      for(const t of D.times.slice(n))for(let j=0;j<3;j++){
        const p=C.point(h.current,"joint",t,j), q=C.terms(h,t,j);
        close(p.level,q.reference*Math.exp(q.parts.reduce((v,s)=>v+s,0)));
        close(q.rest,0);
        if(!h.earlier)continue;
        // Synthetic identity case. The production estimator never inserts these values.
        const w=h.earlier.predictions.joint[0];
        const probe=(values)=>C.history([...raw.slice(0,n-1),values],base);
        const flat=probe(w);
        close(C.point(flat.current,"joint",t,j).level,q.reference);
        for(let k=0;k<3;k++){
          const partial=probe(w.map((x,l)=>l===k?raw[n-1][l]:x));
          const y=C.point(partial.current,"joint",t,j).level;
          close(Math.log(y/q.reference),q.parts[k]);
        }
      }
    }
    """)


def test_comparison_draws_and_csv_are_separated_from_estimates():
    content = node("""
    const shown=raw.slice(0,5), answers=raw.slice(5);
    const plain=C.csv(shown,"zero");
    const check=C.csv(shown,"zero",answers);
    assert.equal(plain,check.split("\\r\\n").filter(x=>!x.includes("comparison_only")).join("\\r\\n"));
    assert.throws(()=>C.csv(shown,"mean",[[1,1,1]]));
    console.log(check);
    """)
    rows = list(csv.DictReader(StringIO(content)))
    assert {row["as_of_min"] for row in rows} == {"60"}
    assert {row["minute"] for row in rows if row["role"] == "input"} == {
        "0",
        "30",
        "60",
    }
    assert len([row for row in rows if row["role"] == "forecast"]) == 2 * 3 * 7
    assert len([row for row in rows if row["role"] == "comparison_only"]) == 2 * 3
    for row in rows:
        assert None not in row and None not in row.values()
        if row["role"] == "forecast" and row["method"] == "joint":
            assert row["reference"] == "joint_at_30"
            assert abs(float(row["roundoff_log"])) < 1e-10
        if row["role"] in {"input", "baseline", "comparison_only"}:
            assert not row["loo_mae"]


def test_curve_prompts_cannot_turn_a_food_or_arbitrary_measurement_into_an_ogtt():
    node("""
    for (const word of ["혈액 곡선", "혈액반응 곡선", "Blood curve", "blood response curves"]){
      assert.deepEqual(P.request(word),{blood:true,section:4});
      assert.deepEqual(P.request(word+" 90분까지"),{blood:true,section:4,curve:90});
      assert.deepEqual(P.request(word+" 30 minutes"),{blood:true,section:4,curve:30});
      assert.equal(P.request(word+" 120분").badCurve,true);
      assert.equal(P.request(word+" 혈당 78").badCurve,true);
    }
    assert.equal(P.request("초코파이 두 개"),null);
    assert.equal(P.request("glucose curve after eating"),null);
    assert.deepEqual(P.request("혈액 반응 검증"),{blood:true,section:1});
    """)


BANDS = """
for(const k of ['blood_bands_data','blood_bands'])require('./hwm_'+k);
const {BloodBandsData:X,BloodBands:B}=HWMStudio;
"""


def test_bands_share_the_same_aggregate_evaluation_and_separate_fits():
    report = json.loads((ROOT / "tools/evidence/blood_bands_results.json").read_text())
    data = json.loads(node(BANDS + "console.log(JSON.stringify(X));"))
    assert data["n"] == report["people"] == 91
    assert data["train"] == report["train"] == 60
    assert data["cal"] == 31 and data["rank"] == 26
    assert data["evaluationCal"] == report["calibrate"] == 30
    assert data["permutations"] == report["permutations"] == 24
    assert data["target"] == 0.8
    for k in ("mean", "zero"):
        assert data["results"][k] == report["baseline"][k]["methods"]
        for record in data["models"][k].values():
            assert set(record) == {"fits", "median", "radius"}
            for fit in record["fits"].values():
                assert set(fit) == {"center", "scale", "bias", "weights"}


def test_band_schedule_preserves_every_issued_value_and_nests_by_scope():
    node(
        BANDS
        + """
const data=raw.slice(0,6);
for(const m of C.methods)for(const baseline of ['mean','zero']){
  const complete=B.forecast(data,baseline,m);
  assert.equal(complete.points.length,18);
  for(const k of [4,5,6]){
    const a=B.forecast(raw.slice(0,k),baseline,m);
    const b=B.forecast(raw.slice(0,k),baseline,m,raw.slice(k));
    assert.equal(a.points.length,[9,15,18][k-4]);
    for(const [i,p] of a.points.entries()){
      const q=b.points[i];
      assert.equal(q.value,p.value);
      assert.equal(complete.points[i].value,p.value);
      const {point,visit,series}=p.limits;
      assert(series.lo>0&&series.lo<=visit.lo&&visit.lo<=point.lo&&point.lo<=p.value);
      assert(p.value<=point.hi&&point.hi<=visit.hi&&visit.hi<=series.hi);
      assert.equal(p.source,p.at<=a.latest?'input':'unseen');
      for(const key of B.scopes){
        const s=p.limits[key];
        assert.equal(s.lo,q.limits[key].lo);
        assert.equal(s.hi,complete.points[i].limits[key].hi);
        close(Math.log(s.lo)+Math.log(s.hi),2*Math.log(p.value));
        assert.equal(q.limits[key].hit,q.observation>=s.lo&&q.observation<=s.hi);
        if(p.at>a.latest)assert.equal(s.hit,null);
      }
    }
  }
}
assert.notEqual(C.estimate(data).predictions.joint[0][0],B.forecast(data).points[15].value);
for(const bad of [null,raw,raw.slice(0,3)])assert.throws(()=>B.forecast(bad));
assert.throws(()=>B.forecast(data,'zero','trick'));
assert.throws(()=>B.forecast(data,'mean','own',[[1,NaN,1]]));
assert.throws(()=>B.forecast(data,'mean','joint',raw.slice(4)));
assert.throws(()=>B.csv(data,'mean','own','unknown'));
"""
    )


def test_band_prompt_and_csv_separate_comparison_from_training():
    payload = node(
        BANDS
        + """
const defaults={blood:true,section:4,curve:90,bands:true};
assert.deepEqual(P.request('혈액 범위'),defaults);
assert.deepEqual(P.request('혈액 곡선 구간 검증 30분'),{...defaults,curve:30});
assert.deepEqual(P.request('blood bands 60 min'),{...defaults,curve:60});
assert.equal(P.request('혈액 구간 75분').badCurve,true);
assert.equal(P.request('blood curve').bands,undefined);
assert.equal(P.request('이자섬 30번'),null);
process.stdout.write(B.csv(raw.slice(0,4),'mean','own','visit',raw.slice(4)));
"""
    )
    rows = list(csv.DictReader(StringIO(payload)))
    assert len(rows) == 12 + 27 + 9
    assert all(None not in r and None not in r.values() for r in rows)
    assert all(r["issued_min"] == "30" for r in rows if r["role"] == "forecast")
    assert all(int(r["time_min"]) > 30 for r in rows if r["role"] == "comparison_only")
    assert all(int(r["time_min"]) <= 30 for r in rows if r["role"] == "input")
    assert sum(r["selected"] == "1" and r["scope"] == "visit" for r in rows) == 9
    for row in rows:
        if row["role"] == "forecast":
            assert 0 < float(row["lower"]) <= float(row["value"]) <= float(row["upper"])
            assert 0 < float(row["replay_all_18_coverage"]) <= 1
        else:
            assert row["selected"] == row["lower"] == row["upper"] == ""
