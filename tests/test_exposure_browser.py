"""Standalone positive exposure solver and prefix-only Bayesian replay."""

from __future__ import annotations

import json
import shutil
import subprocess

import numpy as np
import pytest

from tools.evidence import exposure_browser as assets
from tools.evidence import exposure_regional as model
from tools.evidence import exposure_revision as renal


def node(script):
    if not (executable := shutil.which("node")):
        pytest.skip("Requires Node for browser calculations")
    pre = """
    const assert=require('node:assert/strict');
    for(const suffix of ['_data','_flow','','_bank'])require('./hwm_exposure'+suffix+'.js');
    const S=globalThis.HWMStudio,F=S.ExposureFlow,D=S.ExposureData,E=S.Exposure,B=S.ExposureBank;
    const close=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b);
    const print=a=>console.log(JSON.stringify(a));
    """
    return subprocess.run(
        [executable, "--unhandled-rejections=strict", "-e", pre + script],
        cwd=assets.TARGET.parent,
        text=True,
        check=True,
        stdout=subprocess.PIPE,
    ).stdout.strip()


def test_portable_aggregate_coefficients():
    assert assets.TARGET.read_text() == assets.render()
    d = assets.portable()
    assert len(d["order"]) == 24
    assert d["transfer"]["primary"]["2"]["n"] == 55
    assert d["transfer"]["clinical"]["2"]["in"] == 28
    assert d["strata"]["test"]["power"] > d["strata"]["test"]["unchanged"]
    assert d["pairs"]["rifampicin"]["early"][0] > 1.8
    assert len(d["trials"]) == 3


def test_circulation_matches_python_in_each_location():
    result = json.loads(
        node("""
    const items=[];
    for(const opts of [{},{meal:'fed',mg:25},{events:5,mg:25},{work:3,cardiac:.5,hct:.58,cells:.61,kidney_k:2,liver_k:.5,site:'fat'},{mode:'power',egfr:23},{mode:'renal',egfr:57}]){
      const {flow:f,p,mg,c}=E.setup(opts);
      const row=F.days(f,c.events,mg);
      for(const h of [.017,.25,2,7,24]){
        const x=F.advance(row,F.transition(f,h));
        const s=F.at(f,x);
        items.push({opts,p,mg,h,mass:s.mass,blood:s.sample,area:s.auc});
      }
    }
    print(items);
    """)
    )
    for item in result:
        opt = item["opts"]
        p = model.Circulation(**assets.portable()["fed" if opt.get("meal") else "fast"])
        if "mode" in opt:
            p = renal.variant(p, opt["egfr"], opt["mode"])
        p = model.replace(p, **{k: v for k, v in opt.items() if hasattr(p, k)})
        for k, v in item["p"].items():
            if k != "site":
                assert v == pytest.approx(getattr(p, k))
        ts = [item["h"] + 24 * i for i in range(opt.get("events", 1))]
        amount = item["mg"] * np.sum([p.flow().transition(h)[0] for h in ts], axis=0)
        out = p.sample(amount.tolist())
        assert out["mass"] == pytest.approx(item["mass"], rel=1.0e-8, abs=1.0e-11)
        for k in ("free", "bound", "cells", "whole", "plasma"):
            assert out[k] == pytest.approx(item["blood"][k], rel=1.0e-8)
        # Fundamental matrix integral of all transient states. This is
        # independent of the JS path using the sinks and some blood pools.
        n = len(amount) - len(model.SINK)
        net = -amount[:n]
        net[0] += len(ts) * item["mg"]
        a = np.linalg.solve(-model.generator(p)[:n, :n].T, net)
        assert 1000.0 * a[model.INDEX["vein"]] / p.capacity()["vein"] == pytest.approx(
            item["area"], abs=1e-8
        )


def test_browser_ledger_and_unknown_tracer():
    node(r"""
    for(const c of [{},{meal:'fed',mg:25},{mg:25,events:5},{hours:72},{mode:'power',egfr:23},{custom:{...E.tracer,hepatic:0}},{custom:{...E.tracer,renal:0}}]){
      const pair=E.pair(c);
      for(const x of [pair.fat,pair.muscle]){
        assert.ok(x.residual<1e-9);
        const csv=E.csv(x).trim().split('\n');
        assert.equal(csv.length,x.rows.length+1);
        assert.equal(csv[1].split(',').length,csv[0].split(',').length);
        close(x.rows[0].auc,0);close(x.rows[0].intervalUrine,0);
        let prev=0;
        for(const row of x.rows){
          assert.ok(row.auc>=prev);prev=row.auc;
          close(row.mass.oral+row.retained+row.removed,x.total);
          assert.ok(Math.min(...Object.values(row.mass))>=0);
          close(row.sample.free+row.sample.bound,row.sample.plasma);
          if(c.custom){
            assert.equal(row.response,null);
            assert.ok(!csv[0].includes('glucose'));
          } else assert.ok(row.response.cumulative<=row.response.load);
          close(row.sample.plasma,pair.fat.rows[row.minute].sample.plasma);
        }
        const end=F.advance(F.days(x.flow,x.events,x.mg),F.transition(x.flow,9999));
        close(F.area(x.flow,end),x.total*x.flow.area,1e-6);
        close(end[F.id.urine],x.total*x.flow.parent);
      }
      assert.ok(pair.fat.rows[1440].mass.fat>pair.muscle.rows[1440].mass.fat);
    }
    const a=E.run(),b=E.run({},Array(1441).fill(180));
    close(a.rows[1440].response.cumulative,50.7553550714,1.e-6);
    assert.ok(b.rows[1440].response.cumulative>a.rows[1440].response.cumulative);
    close(a.rows[1440].mass.urine,b.rows[1440].mass.urine);
    const opts=[{custom:{}},{custom:{...E.tracer,renal:0,hepatic:0}},{custom:E.tracer,meal:'fed'},{events:2},{events:5,hours:72},{work:-1},{cells:NaN},{mg:50},{egfr:7},{site:'unknown'}];
    for(const c of opts)assert.throws(()=>E.run(c),RangeError);
    assert.throws(()=>E.run({},[120]),RangeError);
    assert.throws(()=>E.point(a,a.rows[0],'__proto__'),RangeError);
    assert.throws(()=>F.convert(D.fast,1,3,1),RangeError);
    const q=E.pair({work:2});
    const gaps=q.fat.rows.map((v,i)=>Math.abs(v.sample.plasma-q.muscle.rows[i].sample.plasma));
    close(Math.max(...gaps),1.22349406,1.e-6);
    """)


def test_frozen_early_means_reproduced_and_future_excluded():
    result = json.loads(
        node("""
    const out={},cache={};
    for(const [k,trial]of Object.entries(D.trials)){
      const h=trial.mg+'/'+trial.events;
      const bank=cache[h]??=B.build(trial.meal,trial.mg,trial.events);
      const rows=out[k]={};
      for(let j=0;j<=3;j++){
        const h=B.prefix(trial,j);
        const r=B.update(bank,h);
        const end=r.rows.at(-1);
        close(end.muscle.urine,end.fat.urine);
        assert.ok(r.residual<1e-9);
        const score=B.score(trial,r);
        rows[r.origin]={score,end,effective:r.effective,weights:r.fields};
        assert.ok(B.csv(r).length>5000);
        if(j===2){
          const changed={...trial,observed:trial.observed.map((v,i)=>trial.time[i]>2?v*10:v)};
          assert.deepEqual(B.prefix(changed,j),h);
          assert.ok(B.score(changed,r).mae>score.mae);
          const other=B.update(bank,[120,190]);
          assert.equal(B.score(trial,other),null);
        }
      }
      for(const h of [[NaN],['12'],[-1],[0],[1,2,3,4]])assert.throws(()=>B.update(bank,h),RangeError);
    }
    print(out);
    """)
    )
    raw = assets.load("reweight")["trials"]
    for k, rows in result.items():
        for clock, row in raw[k]["rows"].items():
            got = rows[clock]
            for key in ("effective", "weights"):
                assert got[key] == pytest.approx(row[key])
            score = got["score"]
            assert score["n"] == row["n"] and score["inside"] == row["inside"]
            assert score["normalized"] == pytest.approx(
                row["metrics"]["bank"]["normalized"]
            )
            assert got["end"]["plasma"] == pytest.approx(row["predicted"][-1])
            assert got["end"]["muscle"] == pytest.approx(
                row["end"]["muscle_store"], abs=1e-8
            )
            assert got["end"]["fat"] == pytest.approx(row["end"]["fat_store"], abs=1e-8)


def test_rendering_has_separate_scales_and_finite_frames():
    node("""
    for (const name of ['math','micro_mesh','gas_mesh','sglt2_data','sglt2_mesh',
                        'micro_render','exposure_pose','exposure_micro','exposure_scene'])
        require('./hwm_'+name+'.js');
    const M=S.ExposureMicro,scenes={};
    const checked=new Set();
    function inspect(draws) {
      for(const {mesh,pose} of draws) {
        assert.ok(Number.isFinite(pose.scale)&&pose.scale>0);
        for(const a of [pose.right,pose.up,pose.front])close(Math.hypot(...a),1,2e-6);
        assert.ok(pose.center.every(Number.isFinite));
        if (checked.has(mesh))continue;
        checked.add(mesh);
        assert.ok(mesh.indices.length>0);
        for(const k of ['positions','normals','values'])assert.ok(mesh[k].every(Number.isFinite));
        assert.ok(mesh.indices.every(i=>i*3<mesh.positions.length));
      }
    }
    for (const low of [false,true]){
      const sc={};
      const v=M.initial('blood');
      const sample={free:15,bound:93};
      const a=M.layers(sc,v,{sample},low);
      const b=M.layers(sc,v,{sample,filter:'none'},low);
      assert.ok(a.length>b.length);
      assert.equal(b.length,M.layers(sc,v,{sample:{free:0,bound:0}},low).length);
      inspect(a);
      const p=M.layers(sc,M.initial('pocket'),{},low);
      const q=M.layers(sc,M.initial('complex'),{},low);
      const r=M.layers(sc,M.initial('drug'),{},low);
      assert.equal(p.length,2);
      assert.equal(r.length,1);
      assert.equal(r[0].mesh,p[1].mesh);
      assert.equal(r[0].mesh,q[1].mesh);
      assert.ok(p[0].pose.clipAt<0);
      assert.equal(q[0].pose.clipAt,undefined);
      inspect(p);
      inspect(q);
      const model=S.Sglt2Mesh.read(S.ExposurePose);
      assert.deepEqual(model.paths.map(p=>p.length),[554,32,30]);
      assert.equal(Object.keys(model.atoms).length,31);
    }
    assert.equal(S.ExposureScene.site({key:'FJ2564',group:'digestive'}),'stomach');
    assert.equal(S.ExposureScene.site({key:'FJ2563',group:'digestive',name:'Esophagus'}),'');
    assert.equal(S.ExposureScene.site({group:'bile'}),'');
    assert.equal(S.ExposureScene.site({group:'portal'}),'portal');
    """)


def test_case_explorer_residuals_against_frozen_studies():
    text = node("""
    for (const key of ['graph','cases','view','review','studies','lab'])require('./hwm_exposure_'+key+'.js');
    const R=S.ExposureReview;
    const report={};
    for(const [key,c] of Object.entries(S.ExposureCases)){
      report[key]={};
      for(const mode of Object.keys(c.models)){
        const group=report[key][mode]={};
        let window;
        for(const cut of [1,2,4]){
          const r=R.evaluate(key,cut,mode);
          const common=R.evaluate(key,cut,mode,true);
          const late=common.rows.map(v=>v.h);
          if(window)assert.deepEqual(late,window);
          window=late;
          assert.ok(Math.min(...late)>4);
          assert.ok(r.rows.every(v=>v.h>cut&&v.h<=24&&v.low<=v.high));
          assert.ok(r.points.filter(v=>v.known).every(v=>!v.scored));
          assert.equal(R.csv(key,cut,mode,true).trim().split('\\n').length,common.n+1);
          group[cut]=[r.n,r.score,r.mae,r.inside,r.bias,r.typical];
        }
      }
    }
    assert.equal(S.ExposureCases.gem0.time.at(-1),23);
    assert.throws(()=>R.evaluate('gem0',1,'renal'),RangeError);
    assert.equal(S.ExposureLab.request('약물 실험 사례').tab,'cases');
    assert.equal(S.ExposureLab.request('drug study cases').tab,'cases');
    assert.equal(S.ExposureLab.request('엠파글리플로진 10 mg 먹어도 돼?'),null);
    assert.deepEqual(S.ExposureLab.request('약물 실험 식후 25 mg 9시간 뒤 혈중 농도'),
        {meal:'fed',mg:25,minute:540,tab:'blood',layer:'blood'});
    assert.equal(S.ExposureLab.request('drug lab 55 mg').invalid,true);
    assert.equal(S.ExposureLab.request('약물 실험 10mg 73시간 뒤 혈중 농도').invalid,true);
    print(report);
    """)
    report = json.loads(text)
    assert len(report) == 17
    arms = assets.load("replication")["arms"]
    strata = assets.load("strata")
    total = 0
    for name, modes in report.items():
        for mode, results in modes.items():
            for cut, (count, error, mae, inside, bias, typical) in results.items():
                total += 1
                if mode == "unchanged" and name in arms:
                    item = arms[name]["rows"][cut]
                    a = item["metrics"]["bank"]
                    assert count == item["n"] and inside == item["inside"]
                    assert (error, mae, bias) == pytest.approx(
                        (a["normalized"], a["mae"], a["bias"]), abs=2e-6
                    )
                if len(modes) == 3:
                    test = name.startswith("test_")
                    paper = (
                        strata["test"]["Macha2014f"]
                        if test
                        else strata["development"]["Sarashina2014"]
                    )
                    stats = paper["groups"][name.removeprefix("test_")]["models"][mode][
                        cut
                    ]
                    assert count == stats["n"] and inside == stats["inside"]
                    metrics = stats["metrics"]
                    assert error == pytest.approx(
                        metrics["regional"]["normalized"], abs=1.0e-7
                    )
                    assert typical == pytest.approx(
                        metrics["typical"]["normalized"], abs=1.0e-7
                    )
    assert total == 99
