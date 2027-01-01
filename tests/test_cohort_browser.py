"""Check both engines against the same draws, PK, turnover and privacy rules."""

from __future__ import annotations

import csv
import io
import json
import shutil
import subprocess

import numpy as np
import pytest

from human_worldmodel.trials import generator as g
from human_worldmodel.trials import response as r
from tools.evidence import cohort_browser as assets


def node(script):
    exe = shutil.which("node")
    if not exe:
        pytest.skip("Requires Node for browser calculations")
    return json.loads(
        subprocess.run(
            [
                exe,
                "--unhandled-rejections=strict",
                "-e",
                """
        const assert = require('node:assert/strict');
        for(const key of ['data','engine'])require('./hwm_trial_'+key+'.js');
        const T=globalThis.HWMStudio.Trial;
        const print=o=>console.log(JSON.stringify(o));
        """
                + script,
            ],
            cwd=assets.ASSET.parent,
            check=True,
            text=True,
            stdout=subprocess.PIPE,
        ).stdout
    )


def test_portable_aggregate_snapshot():
    assert assets.ASSET.read_text() == assets.render()
    d = assets.build()
    c = d["checks"]
    assert c["survey"]["fasting"] == 201
    assert c["survey"]["included"]["fast"] == [
        "F",
        "M",
        "45-64",
        "65-79",
        "hispanic",
        "white",
    ]
    assert len({s["study"] for s in d["trials"] if not s["step"]}) == 10
    assert len(d["trials"]) == 18 and sum(bool(s["fpg"]) for s in d["trials"]) == 11
    assert c["scores"]["matched"]["mae"] == pytest.approx(0.18117334, abs=1e-6)
    assert c["range"][0] < 0 < c["range"][1]
    assert c["calibration"][1] > c["calibration"][0]


def test_match_seeded_recruitment_and_treatment_in_both_engines():
    results = node("""
        const ns=[
          [{},{}],
          [{low:20,high:20,seed:0,femaleShare:0,mix:"asian"},{smoking:"former",measured:true,variable:false,mg:25,background:"pioglitazone"}],
          [{low:56,high:77,seed:4294967295,femaleShare:.73,mix:[0,3,1,0,4],mode:"pooled"},{background:"metformin+su",weeks:52,smoking:"current"}],
          [{high:60,mode:"independent",mix:[2,0,1,0,0]},{mg:0,weeks:1.5,background:"metformin"}],
          [{n:5000,low:50,femaleShare:.35},{mg:25,measured:true,weeks:0}],
          [{n:1,low:79,mix:"other"},{weeks:13}],
        ];
        print(ns.map(([d,b])=>{
            const design={...T.defaults,...d},opt={...T.standard,...b};
            const {rows,summary}=T.simulate(T.generate(design),opt);
            const selected=[0,Math.floor(rows.length/2),rows.length-1].map(i=>rows[i]);
            for(const label of ["age","group","sex"]){
              assert.equal(T.strata(rows,label).reduce((s,v)=>s+(v.summary?.n||0),0),rows.length);
            }
            return {design,opt,summary,selected};
        }))
    """)
    for obj in results:
        d = obj["design"]
        d["female_share"] = d.pop("femaleShare")
        opt = obj["opt"]
        mg, weeks = opt.pop("mg"), opt.pop("weeks")
        q = g.generate(**d)
        p = r.parameters(q, **opt)
        y = r.response(p, mg, weeks)
        for row in obj["selected"]:
            i = row["q"]["id"] - 1
            for key, a in q.items():
                np.testing.assert_allclose(row["q"][key], a[i], rtol=1e-11, atol=1e-11)
            for key, a in p.items():
                assert row["p"][key] == pytest.approx(a[i], abs=1e-10)
        for key, target, summary in [
            ("deltaA1c", "delta_a1c", "h"),
            ("deltaFpg", "delta_fpg", "f"),
            ("auc", "auc", "auc"),
        ]:
            for row in obj["selected"]:
                assert row["y"][key] == pytest.approx(
                    y[target][row["q"]["id"] - 1], abs=1e-9
                )
            stats = obj["summary"][summary]
            assert stats["mean"] == pytest.approx(y[target].mean(), abs=1e-9)
            np.testing.assert_allclose(
                [stats["p10"], stats["median"], stats["p90"]],
                np.quantile(y[target], [0.1, 0.5, 0.9]),
                rtol=1e-11,
                atol=1e-11,
            )
        assert obj["summary"]["flagged"] == int((y["a1c"] < 4).sum())


def test_profile_lag_carryover_and_stepped_glucose_states():
    items = node("""
        const items=[];
        for(const q of T.generate({n:4}))for(const steady of [false,true]){
          const p=T.parameters(q);
          const k=T.kinetics(p,25,steady);
          const trace=[...k.trace,...[.4999,.5,.5001].map(k.read),k.peak];
          assert.ok(trace.every(s=>s.plasma<=k.peak.plasma+1e-8));
          for(const s of trace)assert.ok(Math.abs(s.depot+s.central+s.peripheral+s.eliminated-k.initial)<1e-8);
          const step=[0,.1,4,4.01,12,24,52].map(w=>[w,T.response(p,25,w,true)]);
          items.push({id:q.id,steady,trace,step});
        }
        print(items)
    """)
    p = r.parameters(g.generate(4, seed=1245))
    for item in items:
        i = item["id"] - 1
        trace = item["trace"]
        out = r.plasma(p, 25, [s["t"] for s in trace], steady=item["steady"])
        for key, data in out.items():
            np.testing.assert_allclose(
                [s[key] for s in trace], data[i], rtol=1e-10, atol=1e-9
            )
        for w, b in item["step"]:
            y = r.response(p, 25, w, stepped=True)
            assert b["deltaA1c"] == pytest.approx(y["delta_a1c"][i], abs=1e-10)
            assert b["deltaFpg"] == pytest.approx(y["delta_fpg"][i], abs=1e-10)
            assert b["auc"] == pytest.approx(y["auc"][i], abs=1e-9)


def test_counterfactual_attribution_uses_identical_latent_effects_and_group_neutral_response():
    assert node("""
        const [q,b]=T.generate({n:2});
        const p=T.parameters(q);
        const y=T.response(p,10,24);
        const label=(q.group+1)%5;
        const swapped=T.edit(q,{group:label});
        assert.deepEqual(T.parameters(swapped),p);
        assert.deepEqual(T.explain(q,swapped),[{key:'group',auc:0,deltaA1c:0,deltaFpg:0,a1c:0}]);
        assert.deepEqual(T.explain(q,q),[]);
        assert.throws(()=>T.explain(q,b),RangeError);
        const e=T.edit(q,{age:20,duration:0,female:!q.female,group:label,height:172,weight:85,egfr:40,a1c:8.75,fpg:132});
        const end=T.response(T.parameters(e),10,24);
        assert.ok(Math.abs(e.bmi-85/1.72**2)<1e-9);
        const dif=T.explain(q,e);
        assert.equal(dif.length,7);
        for(const k of Object.keys(end)){
           const sum=dif.reduce((s,t)=>s+t[k],0);
           assert.ok(Math.abs(sum-(end[k]-y[k]))<1e-9);
        }
        assert.equal(dif.find(t=>t.key==='a1c').deltaA1c,0);
        assert.ok(dif.find(t=>t.key==='egfr').auc>0);
        const renal=T.response(T.parameters(T.edit(q,{egfr:35})),10,24);
        assert.ok(renal.auc>y.auc&&renal.deltaFpg>y.deltaFpg&&renal.deltaA1c>y.deltaA1c);
        assert.ok(Math.abs(T.filtration(68,true,1.3)-44.79)<.01);
        print(true)
    """)


def test_private_edits_are_absent_from_exports_and_bad_requests_fail_closed():
    result = node("""
        const d={seed:0,n:4,low:72,high:72,mix:'black',femaleShare:1};
        const [q]=T.generate(d),p=T.parameters(q);
        const before=T.csv(d,{});
        const e=T.edit(q,{fpg:123.456789,group:0});
        assert.equal(T.csv({...d,edited:e},{edited:e}),before);
        assert.ok(!before.includes('123.456789'));
        for(const bad of [{n:0},{n:5001},{n:true},{n:1.1},{seed:2**32},{mix:"burden"},
         {mix:[0,0,0,0,0]},{mix:[1,,3,4,5]},{mix:[1,1,1,1,-1]},{femaleShare:NaN},{low:40,high:32}]){
          assert.throws(()=>T.generate(bad),RangeError);
        }
        for(const bad of [{age:19},{egfr:29},{bmi:17},{group:-1},{group:'white'},{a1c:NaN},{age:20,duration:1},
            {height:178,weight:36},{weight:55,bmi:22},{effects:[]},{sex:"M"},{identifier:'none'}]){
            assert.throws(()=>T.edit(q,bad),RangeError);
        }
        for(const bad of [{mg:11},{weeks:53},{variable:0},{background:"=a"},{smoking:['current']}])
            assert.throws(()=>T.csv(d,bad),RangeError);
        for(const text of ['가상 임상시험 65~79세 여성 200명','Virtual trial ages 65-79 female 200 adults','약물 실험실 가상 환자 200명 여성 65–79세 만들어줘']){
          assert.deepEqual(T.request(text),{tab:'cohort',recruitment:{low:65,high:79,n:200,femaleShare:1}});
        }
        assert.deepEqual(T.request('virtual patients male 72 years'),{tab:'cohort',recruitment:{low:72,high:72,femaleShare:0}});
        for(const tail of ['0명','5001 adults','80세','45~39세','여성 남성','@','1명 3명','60세 22세','200명 eGFR=80'])
             assert.deepEqual(T.request('가상 환자 '+tail),{invalid:true});
        assert.equal(T.request('drug distribution'),null);
        print(before)
    """)
    rows = list(csv.DictReader(io.StringIO(result)))
    assert len(rows) == 4
    assert rows[0]["synthetic_id"] == "S0001"
    assert all(
        z["us_survey_group"] == "black"
        and z["age_years"] == "72"
        and z["recorded_sex"] == "F"
        for z in rows
    )


def test_parallel_allocation_and_stratum_standardization_match_python():
    from human_worldmodel.trials import parallel

    items = node("""
      require('./hwm_trial_parallel.js');
      const P=globalThis.HWMStudio.TrialParallel;
      const cases=[
       [500,1245,'simple',3,1,10,24,.6],
       [500,0,'age-sex',2,275,25,17,.9],
       [5000,4294967295,'renal-glucose',3,400,25,52,.25],
       [13,66,'simple',2,12,10,0,.6]
      ];
      print(cases.map(([n,seed,scheme,count,draw,mg,weeks,sd])=>{
        const people=T.generate({n,seed}),cfg={...T.standard,weeks,mg};
        const plan=P.layout(people,seed,count,scheme);
        const trial=P.evaluate(plan,T.simulate(people,cfg).rows,cfg,sd);
        const {arms,estimates}=trial.sample(draw);
        const contrasts={};
        for(const [k,{values,...rest}] of Object.entries(trial.contrasts))contrasts[k]=rest;
        return {n,seed,scheme,count,draw,mg,weeks,sd,arms,estimates,contrasts};
      }));
    """)
    for c in items:
        q = g.generate(c["n"], seed=c["seed"])
        settings = {k: c[k] for k in ("seed", "scheme", "weeks", "mg", "sd", "draw")}
        expected = parallel.run(q, r.parameters(q), arms=c["count"], **settings)
        for mg, b in c["arms"].items():
            assert b == pytest.approx(expected["arms"][mg], abs=1e-9)
        for label, values in c["contrasts"].items():
            d = expected["contrasts"][label]
            assert c["estimates"][label] == pytest.approx(d["estimate"], abs=1e-9)
            for k, v in values.items():
                assert v == pytest.approx(d[k], abs=1e-9)


def test_randomized_csv_rebuilds_weighted_means_and_never_accepts_one_sided_strata():
    d = node("""
        require('./hwm_trial_parallel.js');
        const P=globalThis.HWMStudio.TrialParallel;
        const d={n:500,seed:1245};
        const q=T.generate(d), p=P.layout(q,d.seed,3,'age-sex'), protocol={...T.standard,background:'metformin',smoking:'former'};
        const rows=T.simulate(q,protocol).rows;
        const result=P.evaluate(p,rows,protocol,.6);
        assert.throws(()=>P.layout(q.slice(0,1),d.seed,3),RangeError);
        assert.throws(()=>P.layout(q.slice(0,5),d.seed,3,'age-sex'),RangeError);
        assert.throws(()=>P.layout(q,d.seed,2,'sex'),RangeError);
        assert.throws(()=>P.evaluate(p,rows,protocol,NaN),RangeError);
        assert.throws(()=>result.sample(401),RangeError);
        const opts={count:3,scheme:'age-sex',sd:.6,draw:39};
        const text=P.csv(d,protocol,opts);
        q[0].a1c=9.712345;
        assert.equal(text,P.csv(d,protocol,{...opts,edited:q[0]}));
        assert.equal(T.request("가상 임상시험 무작위 배정").trialPage,"parallel");
        assert.equal(T.request("가상 임상시험 재모집").resampling,true);
        assert.equal(T.request("virtual trial resampling").resampling,true);
        print({text,arms:result.sample(opts.draw).arms});
    """)
    rows = list(csv.DictReader(io.StringIO(d["text"])))
    assert len(rows) == 500
    assert len({v["synthetic_id"] for v in rows}) == 500
    for m, values in d["arms"].items():
        assigned = [v for v in rows if v["assigned_mg"] == m]
        assert len(assigned) == values["n"]
        wt = [float(v["stratum_weight"]) for v in assigned]
        assert sum(wt) == pytest.approx(1, abs=1e-7)
        assert np.dot(
            wt, [float(v["assigned_change_pp"]) for v in assigned]
        ) == pytest.approx(values["mean_change_pp"], abs=1e-7)
