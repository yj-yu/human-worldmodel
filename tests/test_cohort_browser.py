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


def test_paired_profile_ranges_and_missing_assay_in_both_runtimes():
    from human_worldmodel.trials import variation as v

    cases = node("""
      require('./hwm_trial_variation.js');
      const V=HWMStudio.TrialVariation;
      assert.equal(T.request('가상 환자 공복혈당 미상').trialLens,'fasting');
      assert.equal(T.request('virtual trial variation').trialLens,'variation');
      assert.equal(T.request('가상 임상시험 개인차').trialLens,'variation');
      const q=T.generate({n:1})[0];
      const v=V.compare(q,{...q,group:4,effects:Array(6).fill(1)});
      assert.deepEqual(v.atWeek(24).deltaA1c.difference,[0,0,0]);
      assert.throws(()=>V.compare(q,q,{n:0}),RangeError);
      assert.throws(()=>V.compare(q,q,{seed:-1}),RangeError);
      assert.throws(()=>V.compare(q,q,{source:'ancestry'}),RangeError);
      assert.throws(()=>V.fasting('8'),RangeError);
      assert.throws(()=>v.series('age'),RangeError);
      assert.throws(()=>v.atHour(-1),RangeError);
      const configs=[
         [{}, {egfr:35}],
         [{n:122,source:'pk',seed:0,mg:25,smoking:'former',background:'metformin+su',weeks:4,hour:24}, {female:true}],
         [{n:31,source:'response',seed:4294967295,measured:true,weeks:52,steady:false,hour:0.49}, {bmi:23.8, fpg:221}],
         [{n:1,source:'fixed',weeks:0,mg:0}, {a1c:9}],
         [{n:13,variable:false,steady:false,mg:10,hour:24,background:'pioglitazone'}, {age:78,duration:0}]
      ];
      print(configs.map(([options,edit])=>{
        const cfg={...T.standard,steady:true,hour:1.5,...options};
        const a=T.edit(q,edit), b=V.compare(q,a,options);
        const {flagged,...week}=b.atWeek(cfg.weeks), hour=b.atHour(cfg.hour);
        const c={...a};
        delete c.fpg;
        assert.deepEqual(V.scenarios(c,options),V.scenarios(a,options));
        if(b.n===13){
          assert.equal(b.source,'fixed');
          for(const name of ['plasma','cumulative','deltaA1c','deltaFpg']){
            const ps=b.series(name);
            assert(ps.slice(1).every((x,i)=>x.x>ps[i].x));
            assert.deepEqual(ps.at(-1).current,(name in hour?hour:b.atWeek(52))[name].current);
          }
        }
        return {edit,options,metrics:{...week,...hour},flagged,scenarios:V.scenarios(a,options)};
      }));
    """)
    q = g.generate(1, seed=1245)
    aliases = {"deltaA1c": "delta_a1c", "deltaFpg": "delta_fpg"}
    for case in cases:
        cfg = case["options"].copy()
        a = {**q, **{k: [val] for k, val in case["edit"].items()}}
        if not cfg.pop("variable", True):
            cfg["source"] = "fixed"
        result = v.compare(q, a, **cfg)
        assert case["flagged"] == result["flagged"]
        for k, d in case["metrics"].items():
            for name, values in d.items():
                np.testing.assert_allclose(
                    values,
                    result["metrics"][aliases.get(k, k)][name],
                    atol=1e-9,
                    rtol=1e-10,
                )
        settings = {
            k: val
            for k, val in case["options"].items()
            if k in ("mg", "weeks", "variable", "background", "smoking", "measured")
        }
        for js, py in zip(case["scenarios"], v.scenarios(a, **settings), strict=True):
            assert js["fpg"] == pytest.approx(py["fpg"])
            assert js["quantile"] == py["quantile"]
            if py["response"] is None:
                assert js["response"] is None
            else:
                assert {
                    aliases.get(k, k): val for k, val in js["response"].items()
                } == pytest.approx(py["response"], abs=1e-9)


def test_inline_ogtt_example_matches_the_frozen_python_formula_and_plan():
    published = assets.paths()
    assert not published["passes"] and not published["areaCheck"]
    assert published["count"] == 45 and published["outside"] == 3
    assert published["sensitivity"]["restart"]["first_nonnegative"] == 4
    assert len(published["panels"]) == 3
    for row in published["panels"]:
        assert set(row) == {"day", "n", "within", "worst", "error"}
        assert len(row["error"]) == 2
    trials = node("""
       for (const command of ["가상 임상시험 개인 오차","virtual trial paths","virtual patients profile errors"]) {
         assert.deepEqual(T.request(command), {tab:"cohort",trialPage:"evidence",paths:true});
       }
       assert.equal(T.request('virtual patients paths 124 250 267').invalid,true);
       require('./hwm_trial_charts.js');
       require('./hwm_trial_paths_ui.js');
       const {forecast}=globalThis.HWMStudio.TrialPathsUI;
       print([[140,280,230],[70,400,70],[400,70,400],[200,200,200],[95,170,150]].map(x=>[x,forecast(x)]));
    """)
    for early, predictions in trials:
        gold = assets.challenge.update.forecast(early, assets.challenge.frozen())
        assert set(predictions) == {"offset", "straight", "hold", "restart"}
        for k, v in predictions.items():
            np.testing.assert_allclose(v, gold[k])


def test_plasma_sampling_weights_all_paths_and_matches_the_python_visit_model():
    from human_worldmodel.trials import levels as l

    result = node("""
       require('./hwm_trial_levels.js');
       const L=HWMStudio.TrialLevels;
       const q=T.generate({n:1})[0];
       const before=JSON.stringify(q);
       const test=L.bank(q,{n:30});
       for(const invalid of [[1],[6,8,9],[null,1],['20',1],[0,1],[1,-1],[2,NaN],[2,Infinity]])assert.throws(()=>L.condition(test,invalid,'both'));
       for(const source of ['bothx','__proto__','toString',9])assert.throws(()=>L.condition(test,[],source));
       assert.throws(()=>L.condition(test,[1,2],'latest'));
       assert.throws(()=>L.condition(test,[1],'prior'));
       assert.throws(()=>L.condition(test,[],'prior',0));
       assert.throws(()=>L.bank(q,{n:65537}));
       const a=L.condition(test,[1e-21,1e-31],'both');
       assert.ok(a.effective>=1&&a.point.every(y=>y>0));
       const unchanged=L.bank({...q,group:(q.group+1)%5, fpg:170,a1c:9.5,effects:q.effects.map(x=>-x)},{n:30});
       assert.deepEqual(unchanged,test);
       assert.equal(JSON.stringify(q),before);
       assert.equal(T.request('가상 임상시험 모의 채혈').trialLens,'levels');
       assert.equal(T.request('virtual trial plasma checks').calibration,true);
       assert.equal(T.request('가상 임상시험 채혈 157.4').invalid,true);
       const combinations=[[q,4096,1245,"never"],[{...q,age:70,female:true,egfr:33,bmi:29.7,duration:1},377,4294967295,'current']];
       print(combinations.map(([profile,n,seed,smoking])=>{
          const grid=L.bank(profile,{n,seed,smoking});
          const runs=[];
          for(const [mode,vals]of Object.entries({prior:[],early:[98],latest:[47],both:[98,47]})){
            for(const v of [L.variance,L.alternative]){
              const y=L.condition(grid,vals,mode,v);
              const path=T.kinetics(y.example,10,false);
              for(const state of path.trace){
                assert.ok(Math.abs(state.central+state.peripheral+state.depot+state.eliminated-10)<1e-11);
              }
              runs.push({mode,vals,v,...y});
            }
          }
          return {profile,n,seed,smoking,runs};
       }));
    """)
    for entry in result:
        pk = l.profile_bank(
            entry["profile"], **{k: entry[k] for k in ("n", "seed", "smoking")}
        )
        paths = l.paths(pk)
        for run in entry["runs"]:
            z = l.condition(paths, run["vals"], source=run["mode"], variance=run["v"])
            np.testing.assert_allclose(run["point"], z.point, rtol=1e-11)
            np.testing.assert_allclose(run["limits"], z.reading_interval().T, rtol=1e-7)
            assert run["effective"] == pytest.approx(z.effective, rel=1e-11)
            x = np.log(paths)
            i = np.argmin(np.sum((x - z.weights @ x) ** 2, axis=1))
            for k in pk:
                assert run["example"][k] == pytest.approx(pk[k][i], rel=1e-11)


def test_visit_evidence_in_browser_is_aggregate_and_preserves_the_failed_test():
    d = assets.levels()
    assert set(d) == {"passes", "local", "hours", "models", "share", "urine"}
    assert not d["passes"] and d["models"]["prior"][0] < d["models"]["both"][0]
    assert [i["covered"] for i in d["hours"]] == [29, 29, 29, 8]
    assert d["urine"] == {"usable": False, "row": 120, "pairs": 120, "formulas": 105}
    assert d["local"]["all"]["mae"]["anchor"] == pytest.approx(2.63687)
    for split in d["local"].values():
        assert set(split) == {"swap", "curves", "mae"}
        assert all(len(line) == 15 for line in split["curves"].values())


def test_screening_does_not_renumber_survivors_or_reassign_background_noise():
    from human_worldmodel.trials import parallel, screening

    report = node("""
       require('./hwm_trial_parallel.js');
       const P=HWMStudio.TrialParallel;
       const d={...T.defaults}, q=T.generate(d), all=P.layout(q,d.seed);
       const protocol={...T.standard};
       for(const bad of [{reported:2},{preset:'bad'},{preset:'__proto__'},{ranges:{group:[1,2]}},{ranges:{a1c:[8,7]}},{ranges:{duration:[1,3.5]}},{ranges:{egfr:[30,null]}},{ranges:{bmi:[NaN,40]}}])assert.throws(()=>T.screening(q,bad));
       assert.throws(()=>P.layout([q[1],q[2],q[1]],d.seed));
       assert.equal(T.request("가상 임상시험 선별 NCT01734785").preset,"NCT01734785");
       assert.equal(T.request("virtual trial screen nct00000000").invalid,true);
       const settings=[...Object.keys(HWMStudio.TrialData.screening.presets).flatMap(preset=>[false,true].map(reported=>({preset,reported}))),
         {ranges:{age:[49,77],bmi:[20,41],egfr:[45,111],fpg:[75,220],a1c:[7,10],duration:[1,45]},open_bmi:true}];
       const cuts=settings.map(config=>{
          const {enrolled,report}=T.screening(q,config);
          const selected=T.generate({...d,screen:config});
          assert.deepEqual(selected,enrolled);
          assert.deepEqual(selected.map(person=>T.parameters(person)),selected.map(person=>T.parameters(q[person.id-1])));
          return {config,report,ids:selected.map(p=>p.id)};
       });
       const screen={preset:"NCT01734785"},design={...d,screen},eligible=T.generate(design);
       const plan=P.layout(eligible,d.seed);
       const trial=P.evaluate(plan,T.simulate(eligible).rows,protocol,.6);
       assert.deepEqual(Array.from(plan.normal),eligible.map(person=>all.normal[person.id-1]));
       const arms=trial.sample(1).arms;
       const csv=P.csv(design,protocol,{count:3,scheme:"simple",sd:.6,draw:1});
       const paired=T.csv(design,protocol);
       eligible[0].fpg=121.334567;
       assert.equal(paired,T.csv({...design,edited:eligible[0]},protocol));
       assert.deepEqual(T.generate(d),q);
       print({cuts,paired,csv,arms});
    """)
    q = g.generate(500, seed=1245)
    for cut in report["cuts"]:
        cfg = cut["config"]
        rule = screening.make(
            cfg.get("preset"),
            cfg.get("ranges"),
            reported=cfg.get("reported", False),
            open_bmi=cfg.get("open_bmi"),
        )
        keep, result = screening.audit(rule, q)
        np.testing.assert_array_equal(np.flatnonzero(keep) + 1, cut["ids"])
        found = cut["report"]
        for k, v in result["reasons"].items():
            assert found["reasons"][k] == pytest.approx(v)
        assert {k: v for k, v in found.items() if k != "reasons"} == {
            k: v for k, v in result.items() if k != "reasons"
        }
    keep = screening.make("NCT01734785").keep(q)
    take = np.flatnonzero(keep)
    e = {k: v[keep] for k, v in q.items()}
    original = r.parameters(e)
    trial = parallel.run(e, original, seed=1245, candidates=take)
    for k, v in report["arms"].items():
        assert v == pytest.approx(trial["arms"][k], abs=1e-9)
    for key in ("csv", "paired"):
        rows = list(csv.DictReader(io.StringIO(report[key])))
        assert [row["synthetic_id"] for row in rows] == [f"S{i + 1:04d}" for i in take]
        assert len(rows) == 154
        assert all(
            row["screen"] == "NCT01734785"
            and row["candidate_count"] == "500"
            and row["min_a1c"] == "8"
            for row in rows
        )
        assert "121.334567" not in report[key]


@pytest.mark.parametrize(
    "settings",
    [
        {"n": 500, "seed": 1245},
        {"n": 507, "seed": 824, "screen": {"preset": "NCT02589639", "reported": True}},
        {
            "n": 50,
            "seed": 0,
            "femaleShare": 1,
            "low": 65,
            "high": 79,
            "mix": "asian",
            "mode": "pooled",
        },
        {
            "n": 300,
            "seed": 77,
            "mix": [0, 4, 1, 2, 0],
            "mode": "independent",
            "protocol": "fixed",
        },
    ],
)
def test_crossed_cells_match_all_metrics_decompositions_and_support(settings):
    from human_worldmodel.trials import intersections as c
    from human_worldmodel.trials import screening
    from tools.evidence import cohort_cells as study

    cfg = {k: v for k, v in settings.items() if k != "protocol"}
    fixed = settings.get("protocol") == "fixed"
    out = node(
        """
        require('./hwm_trial_cells.js');
        const X=globalThis.HWMStudio.TrialCells;
        const args="""
        + json.dumps(cfg)
        + """;
        const protocol={...T.standard,variable:"""
        + json.dumps(not fixed)
        + """,background:"metformin+su",smoking:"current",mg:25,weeks:16,measured:true};
        const {rows}=T.simulate(T.generate(args),protocol);
        const map=X.partition(rows);
        assert.equal(map.size,72);
        const task=X.computation(rows,protocol);
        assert.throws(()=>task.averages(map));
        while(!task.done)task.advance(13);
        const parts=task.averages(map);
        assert.equal(task.count,rows.length);
        assert.deepEqual(T.request("가상 임상시험 교차 비교"),{tab:'cohort',intersections:true});
        const files=X.metrics.map(k=>X.csv(X.measure(rows,map,k),parts,k,X.all,args,protocol));
        const v=X.measure(rows,map,"deltaA1c");
        for(const g of v.values()){
           const ids=map.get(g.key);
           assert(ids.includes(g.at(.1))&&ids.includes(g.at(.5))&&ids.includes(g.at(.9)));
        }
        assert.throws(()=>X.measure(rows,map,"other"));
        assert.throws(()=>X.gap(parts,"auc","none","all/all/all"));
        const edited=T.edit(rows[0].q,{group:(rows[0].q.group+1)%5});
        assert.deepEqual(X.effects(edited,protocol),X.effects(rows[0].q,protocol));
        print(files);
        """
    )
    q = g.generate(
        **{
            ("female_share" if k == "femaleShare" else k): v
            for k, v in cfg.items()
            if k != "screen"
        }
    )
    if "screen" in cfg:
        keep = screening.make(**cfg["screen"]).keep(q)
        q = {k: v[keep] for k, v in q.items()}
    tab = c.summarize(
        q,
        mg=25,
        weeks=16,
        variable=not fixed,
        background="metformin+su",
        smoking="current",
        measured=True,
    )["cells"]
    observed = study.read()
    for j, file in enumerate(out):
        grid = list(csv.DictReader(io.StringIO(file)))
        assert len(grid) == 72 and all(
            None not in row and None not in row.values() for row in grid
        )
        for row in grid:
            k = "/".join(
                [
                    row["age_band"].replace("_", "-"),
                    row["recorded_sex"],
                    row["us_survey_group"],
                ]
            )
            ref = tab[k]
            assert ref["n"] == int(row["n"])
            for scope in ("exam", "fasting"):
                expected = k == c.ALL or any(
                    k in v["retained"] for v in observed[scope]["support"].values()
                )
                assert int(row[scope + "_sample_supported"]) == int(expected)
            if not ref["n"]:
                assert row["mean"] == row["part_fpg"] == row["gap"] == ""
                continue
            assert float(row["mean"]) == pytest.approx(ref["mean"][j], abs=1e-8)
            assert float(row["gap"]) == pytest.approx(ref["minus_all"][j], abs=1e-8)
            points = np.array([float(row[key]) for key in ("p10", "median", "p90")])
            np.testing.assert_allclose(
                points, np.array(ref["p10_median_p90"])[:, j], rtol=0, atol=1e-8
            )
            parts = np.array([float(row["part_" + key]) for key in c.BLOCKS])
            np.testing.assert_allclose(
                parts, np.array(ref["components_vs_all"])[:, j], rtol=0, atol=1e-8
            )
            assert parts.sum() == pytest.approx(float(row["gap"]), abs=1e-8)


def test_comparing_independent_readings_matches_the_python_mixture_and_reverses():
    from human_worldmodel.trials import levels as l
    from human_worldmodel.trials import order

    result = node("""
        require('./hwm_trial_levels.js');
        const L=HWMStudio.TrialLevels;
        const [a,b]=T.generate({n:2});
        const rows=[];
        const request={tab:'cohort',trialPage:'individual',trialLens:'levels',order:true};
        for(const query of ['가상 임상시험 두 사람 비교','가상 환자 농도 비교','virtual trial order'])
          assert.deepEqual(T.request(query),request);
        assert.equal(T.request('가상 임상시험 농도 비교 78.3').invalid,true);
        const data=HWMStudio.TrialData.ordering;
        assert.equal(data.hours[24].brier.length,5);
        assert.ok(data.all.brier[1]<data.all.brier[3]);
        assert.ok(data.hours[24].brier[1]>data.hours[24].brier[3]);
        assert.equal(L.scaleChance(55,55),0.5);
        assert.throws(()=>L.scaleChance(0,78));
        assert.throws(()=>L.scaleChance(1,78,-1));
        assert.throws(()=>L.ratio(null,{}));
        const x=L.bank(a),y=L.bank(b);
        const left=L.condition(x),right=L.condition(y,[],'prior',L.alternative);
        assert.throws(()=>L.ratio(left,right));
        for(const z of L.ratio(left,left)){
           assert.ok(Math.abs(z.p-0.5)<1e-12);
           assert.ok(z.center===1&&z.p10<1&&z.p90>1);
        }
        for(const [mode,s,t,v] of [
           ['prior',[],[],L.variance],
           ['both',[115,110],[117,83],L.variance],
           ['early',[55],[233],L.variance],
           ['latest',[99],[44],L.alternative]]){
           const u=L.condition(x,s,mode,v),w=L.condition(y,t,mode,v);
           const f=L.ratio(u,w),rev=L.ratio(w,u);
           f.forEach(({p,p10,p90,center},i)=>{
             assert.ok(Math.abs(p+rev[i].p-1)<1e-11);
             assert.ok(Math.abs(center*rev[i].center-1)<1e-11);
             assert.ok(Math.abs(p10*rev[i].p90-1)<1e-6);
             assert.ok(p10<=p90&&p10>0&&p>=0&&p<=1);
           });
           rows.push({mode,s,t,v,f});
        }
        print({a,b,rows,scale:L.scaleChance(99,80)});
    """)
    a, b = (l.paths(l.profile_bank(result[k], n=4096)) for k in ("a", "b"))
    for row in result["rows"]:
        opts = {"source": row["mode"], "variance": row["v"]}
        target = order.ratio(
            l.condition(a, row["s"], **opts), l.condition(b, row["t"], **opts)
        )
        for js, py in [
            ("center", "ratio"),
            ("p", "p_above"),
            ("p10", "p10"),
            ("p90", "p90"),
        ]:
            y = [sample[js] for sample in row["f"]]
            np.testing.assert_allclose(y, target[py], rtol=2e-7, atol=1e-10)
    assert result["scale"] == pytest.approx(
        l.normal(np.log(99 / 80) / (2 * np.sqrt(l.VARIANCE)))
    )
    assert assets.ordering()["high"]["n"] == 147


def test_response_rates_including_strict_ties_and_the_background_coupling():
    from human_worldmodel.trials import threshold, variation

    x = node("""
        for(const k of ['variation','levels','targets']) require('./hwm_trial_'+k+'.js');
        const R=HWMStudio.TrialTargets;
        assert.deepEqual(T.request('가상 임상시험 도달률'),{tab:'cohort',targets:true});
        assert.deepEqual(T.request('virtual trial profile rates'),{tab:'cohort',trialPage:'individual',trialLens:'targets'});
        const pool=T.generate({n:5000}),one=pool[0];
        const runs=[];
        for(const [n,mg,weeks,limit,drift,sd] of [
           [500,10,24,7,0,.6],[5000,10,24,7,0,.05],
           [1,25,52,6.5,-.15,.4],[80,25,3,8.05,1,0],[212,10,0,7,.9,.42],
           [19,25,43,9,-1,2]]){
            const a=T.simulate(pool.slice(0,n),{mg,weeks});
            const out=R.evaluate(R.cohort(a.rows),{weeks,sd,drift});
            assert.deepEqual(out.rates(limit),{control:out.compare(limit).control,linked:out.compare(limit).linked});
            runs.push({n,mg,weeks,limit,drift,sd,v:out.compare(limit)});
        }
        const raw=R.draws([7,7.5,8,6.5],[0,-.5,-1,-1]);
        assert.equal(R.evaluate(raw,{sd:0}).rates(7).linked,.25);
        assert.equal(R.evaluate(raw).rates(7).control>=0,true);
        const tied=R.evaluate(R.draws([7],[0])).compare(7);
        assert.equal(tied.control,.5);
        const profile=q=>R.evaluate(R.profile(q)).compare(7);
        const original=profile(one);
        assert.deepEqual(original,profile({...one,group:(one.group+1)%5}));
        assert.deepEqual(original,profile({...one,effects:[0,0,0,0,0,0]}));
        assert.equal(original.independent,original.linked);
        assert.throws(()=>R.draws([6.4],[0]));
        assert.throws(()=>R.draws([7,8],[0]));
        assert.throws(()=>R.draws([],[]));
        assert.throws(()=>R.draws([8],[NaN]));
        assert.throws(()=>R.evaluate(raw,{sd:.01}));
        assert.throws(()=>R.evaluate(raw,{drift:1.01}));
        assert.throws(()=>R.evaluate(raw).compare(NaN));
        print({runs,original,edit:profile({...one,egfr:35,a1c:8.7}),tie:R.evaluate(raw,{sd:0}).compare(7)});
    """)

    def check(v, b, delta, **kw):
        py = threshold.compare(b, delta, **kw)
        for key, value in v.items():
            assert value == pytest.approx(py[key], abs=3e-9)

    for row in x["runs"]:
        q = g.generate(row["n"], seed=1245)
        d = r.response(r.parameters(q), row["mg"], row["weeks"])
        kw = {k: row[k] for k in ("limit", "drift", "sd")}
        if not row["weeks"]:
            kw.update(sd=0, drift=0)
        check(row["v"], q["a1c"], d["delta_a1c"], **kw)
    check(x["tie"], [7, 7.5, 8, 6.5], [0, -0.5, -1, -1], sd=0)
    for name in ("original", "edit"):
        q = g.generate(1, seed=1245)
        if name == "edit":
            q["egfr"][:] = 35
            q["a1c"][:] = 8.7
        sample = variation._repeat(q, variation.innovations())
        change = r.response(r.parameters(sample), 10, 24)
        check(x[name], sample["a1c"], change["delta_a1c"])


def test_six_study_responder_panel_keeps_study_specific_designs_and_scales():
    d = assets.responders()
    assert d["korea"] == ["NCT05566028", "NCT07076056"]
    assert len(d["designs"]) == 6
    for key, row in d["designs"].items():
        if key in d["korea"]:
            assert set(row["trained"]) == {"6.5", "7.0"}
            assert row["week"] == 24
        else:
            assert set(row["original"]) == {"7.0"}
            assert "trained" not in row
        for branch in {"original", "trained"} & row.keys():
            for rate in row[branch].values():
                assert set(row["n"]) == set(rate["observed"]) == set(rate["predicted"])
                assert len(set(rate["predicted"]["control"])) == 1
                for arm, models in rate["predicted"].items():
                    assert len(models) == 3
                    assert all(0 <= v <= 100 for v in models)
                    assert 0 <= rate["observed"][arm] <= 100
    lim = d["designs"][d["korea"][1]]
    assert lim["n"] == {"control": 76, "10": 76, "25": 74}
    r = lim["original"]["6.5"]
    assert r["observed"]["25"] == 13.51
    assert r["predicted"]["25"][0] == pytest.approx(28.85311346)
    assert d["max"] == pytest.approx(32.3077761)
    assert not d["passed"] and not d["omitCheck"]
    assert d["earlier"] == pytest.approx(
        [6.550383585, 4.169210152, 4.54191591, 4.400971409]
    )
    assert d["later"]["7.0"]["original"] == pytest.approx(
        [4.63531093, 2.9879988, 2.559045228, 2.729490362]
    )
    assert d["groups"]["age"]["rows"][0] == pytest.approx(
        [-0.698802, -0.63, -0.89, -0.36, 98, 46]
    )
    assert (
        node("""
    for(const command of ['가상 임상시험 한국 시험','virtual trial response checks'])
        assert.deepEqual(T.request(command),{tab:'cohort',trialPage:'evidence',korea:true});
    print(globalThis.HWMStudio.TrialData.responders);
    """)
        == d
    )


def test_paired_recruitment_matches_python_with_fixed_assays_and_shared_response_innovations():
    from human_worldmodel.trials import matching as m

    rows = node(r"""
    for(const k of ['variation','levels','targets','matching'])require('./hwm_trial_'+k+'.js');
    const X=HWMStudio.TrialMatching;
    const match={tab:'cohort',trialPage:'matching'};
    assert.deepEqual(T.request("가상 임상시험 두 집단 비교"),match);
    for (const s of ["virtual trial 68 male vs 48 female","가상 임상시험 68세 남성과 48세 여성 비교"])
      assert.deepEqual(T.request(s),{...match,trialStrata:[{age:68,female:false},{age:48,female:true}]});
    assert.equal(T.request("가상 임상시험 19세 여성과 51세 남성 비교").invalid,true);
    assert.equal(T.request("virtual trial 72 male vs 80 female").invalid,true);
    const a=T.generate({n:1})[0];
    const b={age:48,female:true,group:3}, c={age:68,female:false,group:1};
    const fixed=Object.fromEntries(HWMStudio.TrialData.generator.traits.map(k=>[k,a[k]]));
    const seq=[
      [b,{}], [b,{fixed}], [c,{}], [c,{mode:'pooled'}], [c,{fixed}],
      [{age:20,female:true,group:1},{sd:0,limit:7.5,mg:25,smoking:'former',weeks:49,n:513}],
      [{age:78,female:true,group:4},{mg:0,mode:'independent',n:48,seed:4294967295}],
      [b,{mode:'pooled',fixed:{fpg:139.3,a1c:8.6,egfr:44},n:31,mg:25,background:'metformin+su',variable:false,measured:true,sd:.49,drift:-.3}],
      [b,{fixed:{a1c:7},weeks:0,drift:-.1}],
    ];
    for (const options of [{fixed:{duration:29}},{fixed:{weight:95}},{fixed:{egfr:NaN}},{mode:'custom'},{n:0},{sd:0.02},{limit:9.1}])
        assert.throws(()=>X.compare(a,b,options),RangeError);
    for(const v of [{age:20.5},{female:0},{group:5}])
        assert.throws(()=>X.compare(a,{...b,...v}),RangeError);
    const initial=JSON.stringify(seq);
    const list=seq.map(([setting,options])=>{
      const result=X.compare(a,setting,options);
      const {rows,...stats}=result;
      assert.equal(rows.length,stats.n);
      assert.ok(rows.every(({a,b})=>a.q.id===b.q.id && a.q.effects.every((v,i)=>v===b.q.effects[i])));
      if(setting===c)assert.ok(Object.values(stats.endpoints).every(v=>v.direct===0));
      return {setting,options,stats,first:rows[0].b.q};
    });
    assert.equal(initial,JSON.stringify(seq));
    print(list)
    """)
    for item in rows:
        a = m.Stratum(68, False, "asian")
        obj = item["setting"]
        b = m.Stratum(obj["age"], obj["female"], g.GROUPS[obj["group"]])
        opts = item["options"]
        expected = m.compare(a, b, **opts)
        q = m.pairs(
            a,
            b,
            **{k: v for k, v in opts.items() if k in ("seed", "n", "mode", "fixed")},
        )[1]
        for key, values in q.items():
            np.testing.assert_allclose(values[0], item["first"][key], atol=1e-9)
        result = item["stats"]
        for key in ("n", "mode", "fixed", "one_order", "below_four"):
            assert result[key] == expected[key]
        for kind in ("endpoints", "inputs"):
            for k, stats in result[kind].items():
                column = {"deltaA1c": "delta_a1c", "deltaFpg": "delta_fpg"}.get(k, k)
                assert stats.keys() == expected[kind][column].keys()
                for key, v in stats.items():
                    np.testing.assert_allclose(
                        v, expected[kind][column][key], rtol=2e-10, atol=2e-9
                    )


def test_renal_input_never_reads_original_filtration_and_matches_all_scenarios():
    from human_worldmodel.trials import variation

    cases = node(r"""
    require('./hwm_trial_renal.js');
    const R=HWMStudio.TrialRenal;
    const spec={tab:'cohort',trialPage:'individual',trialLens:'kidney'};
    for (const cmd of ['가상 임상시험 eGFR 미상','virtual patients missing egfr','가상 환자 신장 기능 미상'])
        assert.deepEqual(T.request(cmd),spec);
    assert.equal(T.request("virtual trial bun 25").invalid,true);
    const people=T.generate({n:11});
    const q=people[0];
    for(const b of [0,1,Infinity,NaN,"15",76,null]) assert.throws(()=>R.levels(q,b),RangeError);
    for(const x of [{age:40.5},{female:1},{height:null},{duration:49},{bmi:10},{a1c:12}]){
        assert.throws(()=>R.levels({...q,...x},15),RangeError);
    }
    const specs=[
        [0,15,{}],
        [1,30,{mg:25,weeks:0,hour:0.2,background:'metformin',smoking:'former',steady:false}],
        [3,8.4,{mg:0,weeks:18,measured:true}],
        [8,41,{weeks:3.5,variable:false,smoking:'current',hour:19.45}],
        [10,2,{mg:25,hour:24,background:'pioglitazone'}],
        [0,75,{mg:10,background:'metformin+su',hour:8}],
    ];
    print(specs.map(([i,bun,options])=>{
        const original=people[i];
        const masked=new Proxy(original,{
           get(target,key){
             if(['egfr','scr','creatinine'].includes(key))throw Error('read a masked lab');
             return target[key];
           },set(){throw Error('modified the source profile');}
        });
        const other={...original,egfr:35,group:(original.group+1)%5};
        const x=R.scenarios(masked,bun,options);
        const extract=({egfr,p,y,curve,quantile})=>{
          if(!y)return {quantile,egfr,response:null};
          const at=curve.read(options.hour??1.5);
          return {quantile,egfr,response:{auc:y.auc,a1c:y.a1c,delta_a1c:y.deltaA1c,
                  delta_fpg:y.deltaFpg,cl:p.cl,plasma:at.plasma,cumulative:at.auc}};
        };
        assert.deepEqual(R.scenarios(other,bun,options).map(extract),x.map(extract));
        return {i,bun,options,rows:x.map(extract)};
    }));
    """)
    people = g.generate(n=11, seed=1245)
    for case in cases:
        i = case["i"]
        profile = {
            k: v[i : i + 1] for k, v in people.items() if k not in ("egfr", "group")
        }
        py = variation.renal_scenarios(profile, case["bun"], **case["options"])
        for a, b in zip(case["rows"], py, strict=True):
            assert a["quantile"] == b["quantile"]
            assert a["egfr"] == pytest.approx(b["egfr"], abs=1e-10)
            if b["response"] is None:
                assert a["response"] is None
            else:
                assert a["response"] == pytest.approx(b["response"], abs=1e-7)


def test_study_replay_matches_refits_without_identifiers_or_assessment_leakage():
    from human_worldmodel.trials import followup

    got = node("""
    require('./hwm_trial_followup.js');
    const X=HWMStudio.TrialFollowup;
    for(const command of ["가상 환자 12주 검사", "가상 임상시험 추적 검사", "virtual trial SAFE-PAK", "virtual patient follow-up"])
       assert.deepEqual(T.request(command),{tab:'cohort',trialPage:'individual',trialLens:'followup'});
    assert.equal(T.request("가상 환자 12주 검사 HbA1c 7.5").invalid,true);
    const people=T.generate({n:50,seed:1245});
    const opt=[{}, {active:false,week12:8.3,dpp4:true},
       {smoking:'former',week12:9.2,su:true},
       {week12:7.1,insulin:true,sensitivity:true},
       {week12:4,biguanide:false,su:true,smoking:'current',sensitivity:true},
       {active:false,week12:14,insulin:true}];
    for (const args of [{active:1},{dpp4:'yes'},{su:null},{week12:3.9},{week12:NaN},{week12:14.1}]){
      assert.throws(()=>X.replay(people[1],args),RangeError);
    }
    const rows=[];
    for (const [i,q] of people.entries()) for(const o of opt){
        const before=JSON.stringify(q);
        const m=X.replay(q,o), r=m.predictions;
        assert.deepEqual(r,X.replay({...q,group:(q.group+1)%5,effects:Array(6).fill(1)},o).predictions);
        assert.equal(m.curve(24).simulated,r.simulated);
        assert.equal(m.curve(24).updated,r.updated);
        assert.equal(m.curve(12).simulated,r.simulated12);
        assert.equal(m.curve(11.999).updated,null);
        assert.throws(()=>m.curve(-1),RangeError);
        if (o.active===false)assert.equal(r.simulated,q.a1c);
        if (o.week12!=null) assert.ok(Math.abs(m.curve(12).updated-o.week12)<1e-10);
        assert.equal(JSON.stringify(q),before);
        rows.push({i,o,r});
    }
    print(rows);
    """)
    people = g.generate(n=50, seed=1245)
    rare = set()
    for row in got:
        i = row["i"]
        # The Python forecast requires no row index, ethnicity or latent variation.
        q = {
            k: v[i : i + 1]
            for k, v in people.items()
            if k in (*followup.BOUNDS, "female")
        }
        actual = row["r"]
        py = followup.predict(q, **row["o"])
        assert set(actual.pop("outside")) == set(py.pop("outside"))
        pred, expect = actual.pop("learned"), py.pop("learned")
        assert actual == pytest.approx(py, abs=1e-8)
        if expect is None:
            assert pred is None
        else:
            assert pred == pytest.approx(expect, abs=1e-8)
            rare.add(pred["unusual"])
    assert rare == {True, False}


def test_pioneer_arm_archive_is_reproducible_and_separate_from_synthetic_edits():
    from tools.evidence import cohort_pioneer_browser as module

    assert module.ASSET.read_text() == module.render()
    archive = module.build()
    assert archive["main"]["visits"]["26"]["rates"]["7.0"]["yes"] == 158
    assert archive["main"]["visits"]["52"]["fpg"]["n"] == 378
    assert archive["registry"]["means"]["duration"] > 10
    assert archive["main"]["mae"]["simulated"] < archive["main"]["mae"]["adjusted"]
    assert sum(len(v["rows"]) for v in archive["groups"].values()) == 18
    assert sum(v["n"] for v in archive["sex"].values()) == 410
    assert all("observed" not in v for v in archive["sex"].values())
    assert archive["shape"]["26"]["rates"]["7.0"]["shape_contribution"] < -10


def test_finite_daily_plasma_and_personal_pioneer_projection_match_python():
    from human_worldmodel.trials import pioneer
    from tools.evidence import cohort_pioneer as model

    got = node("""
    for(const file of ['followup','pioneer_data','pioneer'])require('./hwm_trial_'+file+'.js');
    const M=HWMStudio.TrialPioneer;
    const fixed=JSON.stringify(HWMStudio.TrialPioneerData);
    for(const command of ["가상 임상시험 52주", "가상 환자 8주 전환", "PIONEER 2", "virtual trial pioneer 2", "virtual patient 52 weeks"])
        assert.deepEqual(T.request(command),{tab:'cohort',trialPage:'individual',trialLens:'pioneer'});
    assert.equal(T.request("가상 환자 52주 HbA1c 8.1").invalid,true);
    const people=T.generate({n:54,seed:1245});
    const q=people[1], m=M.project(q);
    for(const day of [null,NaN,Infinity,-1,1.23,'56',true,364])assert.throws(()=>m.day(day),RangeError);
    for(const w of [-1,'52',52.01,NaN])assert.throws(()=>m.predict(w),RangeError);
    for(const s of [null,0,'no',{},[]]){
        assert.throws(()=>m.day(1,s),RangeError);
        assert.throws(()=>m.predict(26,s),RangeError);
    }
    assert.throws(()=>m.day(56).curve.read(24.001),RangeError);
    assert.deepEqual(M.project({...q,egfr:59.9,duration:0}).excluded.sort(),['duration','egfr']);
    assert.equal(M.project({...q,egfr:59.9}).predict(26).adjusted,null);
    assert.equal(M.project({...q,duration:0}).predict(52).adjusted,null);
    const hours=[0,.001,.4999,.5,.5001,1.5,8,23.99,24];
    const days=[];
    const rows=people.map((q,i)=>{
        const before=JSON.stringify(q);
        const v=M.project(q);
        const other=M.project({...q,group:(q.group+1)%5,effects:Array(6).fill(-.5)});
        const results=[0,7.99,8,8.01,26,52].map(w=>{
            const a=v.predict(w),b=v.predict(w,false);
            assert.deepEqual(a,other.predict(w));
            assert.equal(b.adjusted,null);
            if(w!==26 && w!==52)assert.equal(a.adjusted,null);
            if(w<=8)assert.deepEqual(a,b);
            return {w,a,b};
        });
        if(i<4)for(const switched of [true,false]){
            for(const t of [0,1,54,55,56,57,181,363]){
                const {mg,y,carry,curve}=v.day(t,switched);
                assert.deepEqual(y,v.predict((t+1)/7,switched));
                assert.equal(mg,switched&&t>=56?25:10);
                assert.equal(carry+mg,curve.initial);
                if(t===0)assert.equal(carry,0);
                if(t>0) {
                    const prev=v.day(t-1,switched).curve.read(24);
                    assert.ok(Math.abs(prev.mass-carry)<1e-10);
                    assert.ok(Math.abs(prev.plasma-curve.read(0).plasma)<1e-9);
                }
                for(const d of curve.trace){
                    assert.ok(Math.abs(d.depot+d.central+d.peripheral+d.eliminated-curve.initial)<1e-10);
                    assert.ok(d.plasma<=curve.peak.plasma);
                }
                days.push({i,t,switched,initial:curve.initial,trace:hours.map(h=>curve.read(h))});
            }
        }
        assert.equal(before,JSON.stringify(q));
        return {i,results,excluded:v.excluded,unusual:v.unusual};
    });
    assert.equal(JSON.stringify(HWMStudio.TrialPioneerData),fixed);
    print({days,rows,hours});
    """)
    people = g.generate(n=54, seed=1245)
    eligible = model.screen(people)
    params = r.parameters(people, background="metformin", variable=False)
    vals = model.predictions({k: v[eligible] for k, v in people.items() if k != "group"})
    rank = eligible.cumsum() - 1
    assert eligible.any() and not eligible.all()
    for row in got["rows"]:
        i = row["i"]
        assert bool(row["excluded"]) != eligible[i]
        for x in row["results"]:
            w = x["w"]
            for key, switch in [("a", True), ("b", False)]:
                y = pioneer.change(params, w, switch=switch)
                z = x[key]
                assert z["a1c"] == pytest.approx(y["a1c"][i], abs=1e-9)
                assert z["deltaFpg"] == pytest.approx(y["delta_fpg"][i], abs=1e-9)
                if eligible[i] and switch and w in model.DATES:
                    expected = people["a1c"][i] + vals[w]["adjusted"][rank[i]]
                    assert z["adjusted"] == pytest.approx(expected, abs=1e-8)
                    assert row["unusual"] == vals[w]["unusual"][rank[i]]
                else:
                    assert z["adjusted"] is None
    for case in got["days"]:
        i = case["i"]
        p = {k: v[i : i + 1] for k, v in params.items()}
        y = pioneer.plasma_day(p, case["t"], got["hours"], switch=case["switched"])
        assert case["initial"] == pytest.approx(y.pop("opening").item(), abs=1e-9)
        for field, values in y.items():
            np.testing.assert_allclose(
                [x[field] for x in case["trace"]], values[0], rtol=1e-9, atol=1e-9
            )


def test_joint_distribution_asset_contains_rules_and_counts_and_rebuilds_the_locked_population():
    from tools.evidence import cohort_effisaem_browser as module
    from tools.evidence.cohort_korea import same

    asset = json.loads(
        module.ASSET.read_text()
        .split("TrialJointData = ", 1)[1]
        .strip()
        .removesuffix(";")
    )
    assert same(module.build(), asset)
    assert asset["n"] == 65536
    assert len(asset["weights"]["reference"]) == 27
    for axis in ("sex", "age"):
        assert len(asset["weights"][axis]) == 9
        assert all(len(z) == 30 for z in asset["weights"][axis].values())
    assert len(asset["study"]) == 14
    assert all(sum(v[2]) == asset["n"] for v in asset["grids"].values())
    assert not ({"people", "rows", "sex", "group", "subjects", "patients"} & set(asset))
    assert len(module.ASSET.read_bytes()) < 30000


def test_joint_scenarios_profiles_and_within_group_percentiles_match_python():
    from tools.evidence import cohort_effisaem as e
    from tools.evidence import cohort_effisaem_cases as cases

    result = node("""
    for(const k of ['joint_data','joint'])require('./hwm_trial_'+k+'.js');
    const J=globalThis.HWMStudio.TrialJoint,m=J.generate(),out={};
    let v,last=0;
    do {v=m.next(); if (!v.done){assert(v.value>last&&v.value<100);last=v.value;}}while(!v.done);
    const sim=v.value;
    for(const axis of ['sex','age']){
        const base=sim.evaluate({axis}),a=base.row(0,50),b=base.row(1,50);
        out[axis]={mean:base.mean, gap:base.gap, a,b,
            share:base.a.share,ess:base.a.ess, first:Array.from(base.a.bars),limits:{}};
        assert.equal(base.usable,true);assert.equal(base.filtered,false);
        assert(!Object.hasOwn(a.q,"group")&&!Object.hasOwn(a.y,"a1c"));
        assert.throws(()=>base.row(0,0));assert.throws(()=>base.row(0,100));
        for(const j of [0,1]){
            let x=0;
            for(let i=1;i<100;i++){
                const z=base.row(j,i);
                assert(z.q.fpg>=x);x=z.q.fpg;
                assert.equal(axis==='sex'?z.q.female:z.q.age<=50,!j);
            }
        }
        for(const hold of ['free','fpg','egfr','both']){
            const row=[];
            for(const shift of [-100,100]){
                const end=sim.evaluate({axis,hold,shift});
                const mid=sim.evaluate({axis,hold,shift:shift/2});
                assert(Math.abs(mid.gap-(base.gap+end.gap)/2)<1e-8);
                assert(Math.abs(end.divergence-.05)<1e-7&&mid.divergence<.05);
                for(const k of ['fpg','egfr']){
                    if(hold==='both'||k===hold)
                        assert(Math.abs(end.a[k]-end.b[k]-(base.a[k]-base.b[k]))<2e-6);
                }
                row.push(end.gap);
            }
            out[axis].limits[hold]=row;
        }
        const fit=sim.evaluate({axis,after:true});
        out[axis].after=[fit.gap,fit.mean,fit.divergence,fit.a.fpg-fit.b.fpg];
        const restricted=sim.evaluate({axis,renal:'low',minimum:230});
        assert(restricted.filtered&&restricted.usable&&restricted.mass<.4);
        assert(restricted.row(0,50).q.fpg>=230&&restricted.row(1,75).q.egfr<60);
        out[axis].filtered=[restricted.gap,restricted.mass];
        assert.equal(sim.evaluate({axis}).gap,base.gap);
    }
    for(const bad of [{axis:'__proto__'},{hold:'sex'},{shift:101},{after:1},{minimum:0},{minimum:NaN},{renal:'foo'}]){
       assert.throws(()=>sim.evaluate(bad));
    }
    assert.deepEqual(T.request('가상 임상시험 성별 차이'),{tab:'cohort',trialPage:'joint'});
    assert.deepEqual(T.request('EFFISAEM'),T.request('virtual trial sex gap'));
    assert.deepEqual(T.request('가상 환자 나이 차이'),{tab:'cohort',trialPage:'joint',byAge:true});
    print(out);
    """)
    b = e.src.read()
    ref = e.read()["main"]
    q = e.transported(b)
    w = e.margins.fit(e.matrix(e.constraints(q, b))).weights
    y = e.scenario(q, b)
    order = np.argsort(q["fpg"], kind="stable")
    for axis, keys in e.CONTRASTS.items():
        row = result[axis]
        assert row["mean"] == pytest.approx(ref["groups"]["all"]["a1c"], abs=1e-8)
        assert row["gap"] == pytest.approx(ref["contrast"][axis]["delta_a1c"], abs=1e-8)
        assert row["share"] == pytest.approx(ref["groups"][keys[0]]["share"], abs=1e-8)
        assert row["ess"] == pytest.approx(
            ref["groups"][keys[0]]["effective"], rel=1e-7
        )
        for k, tag in zip(keys, ("a", "b"), strict=True):
            sample = row[tag]
            group = e.strata(q)[k]
            u = w * group
            u /= u.sum()
            i = order[np.searchsorted(np.cumsum(u[order]), 0.5)]
            assert sample["id"] == f"J{i + 1:05d}"
            assert sample["y"]["deltaA1c"] == pytest.approx(y["a1c"][i])
            assert sample["y"]["deltaFpg"] == pytest.approx(y["fpg"][i])
            assert sample["y"]["auc"] == pytest.approx(y["auc"][i])
            for f in ("age", "fpg", "egfr", "duration", "bmi", "height", "weight"):
                assert sample["q"][f] == pytest.approx(q[f][i])
            if tag == "a":
                bins = np.histogram(y["a1c"], bins=36, range=(-1.8, 0), weights=u)[0]
                assert row["first"] == pytest.approx(bins, abs=1e-8)
        for k, z in row["limits"].items():
            sol = ref["stress"][axis][k]["0.05"]
            assert z == pytest.approx(
                [sol["lower"]["gap"], sol["upper"]["gap"]], abs=1e-8
            )
        nearest = cases.read()["nearest"][axis]
        assert row["after"] == pytest.approx(
            [
                nearest["contrast"]["delta_a1c"],
                nearest["overall"],
                nearest["kl"],
                nearest["contrast"]["fpg"],
            ],
            abs=1e-6,
        )
        keep = (q["egfr"] < 60) & (q["fpg"] >= 230)
        gap = e.contrasts(q, w * keep, y)[axis]["delta_a1c"]
        assert row["filtered"] == pytest.approx([gap, w @ keep], abs=1e-8)


REPLAY_ENGINE = """
for(const k of ['levels','followup','transfer_data','transfer'])
    require('./hwm_trial_'+k+'.js');
const A=globalThis.HWMStudio.TrialTransfer;
const D=globalThis.HWMStudio.TrialTransferData;
const P=T.generate();
"""


def test_browser_replay_freezes_measured_inputs_and_scores():
    from tools.evidence import cohort_transfer_browser as view

    assert view.ASSET.read_text() == view.render()
    data = view.build()
    peak = data["peak"]
    assert len(peak["mean"]) == 22
    assert (
        "CC BY-SA 4.0" in peak["source"] and "10.5281/zenodo.18480677" in peak["source"]
    )
    assert "https://" not in peak["source"]
    for k, y in peak["curves"].items():
        err = np.abs(np.array(y) - peak["mean"])
        assert err.mean() == pytest.approx(peak["scores"][k]["all"])
        assert err[np.array(peak["hours"]) > 12].mean() == pytest.approx(
            peak["scores"][k]["late"]
        )
    f = data["trials"]["fdc"]
    assert f["read"]["yes"] + f["copied"] == 1012
    midpoint = (f["models"]["wide"] + f["models"]["adjusted"]) / 2
    assert np.ceil(midpoint * f["n"] / 100 - f["read"]["yes"]) == 25


def test_browser_replay_text_rejects_partial_and_conflicting_conditions():
    out = node(
        REPLAY_ENGINE
        + """
    for(const [query,section] of [
      ['가상 임상시험 임상 비교','person'],['virtual patients study results','study'],
      ['가상 환자 연구 집단','cohort'],['가상 환자 채혈 곡선','plasma']
    ]){
      assert.deepEqual(T.request(query),{tab:'cohort',trialPage:'individual',trialLens:'transfer',trialSection:section});
    }
    const v=A.parse('58세 여성, BMI 27.4, HbA1c 8.4%, 공복혈당 158, eGFR 70, 진단 6년');
    assert.deepEqual(v,A.parse('Age 58, female, BMI 27.4, HbA1c 8.4%, FPG 158, eGFR 70, duration 6y'));
    assert.deepEqual(A.parse('만 63세 남성 키 170 cm 체중 83.7kg 당화혈색소 7.9%'),
       {age:63,female:false,height:170,weight:83.7,a1c:7.9});
    assert.deepEqual(A.parse('FPG 100 mg/dL eGFR 90 mL/min/1.73 m²'),{fpg:100,egfr:90});
    assert.deepEqual(A.parse('sex: woman; duration=0.5 years'),{female:true,duration:.5});
    const before=JSON.stringify(P);
    for(const value of ['',undefined,1,[],{},'   ','FPG 84.3 mmol/L','165cm',
       '80세','age 45 male male','eGFR 45 30','HbA1c 7, A1c 8',
       'BMI 27 weight 87kg','woman, 75세 개별 정보','하나 55세', 'female <b>42</b>',
       '55세 FPG 74','10000000000000세','weight 222','weight 76lb','eGFR 90 '.repeat(60),
       'age50.0', '성별 X','키 180 mm', '당화혈색소 8 mmol/mol']){
       assert.throws(()=>A.parse(value),RangeError);
    }
    assert.throws(()=>T.edit(P[1],A.parse('21세 진단 5년')),RangeError);
    assert.throws(()=>T.edit(P[1],A.parse('키 160cm 체중 220kg')),RangeError);
    for(const args of [['x','met','never'],['jp25','met','never'],['fdc','new','now']])
        assert.throws(()=>A.context(...args),RangeError);
    const cfg=A.context('fdc','met','never');
    const q=T.edit(P[1],v),y=A.forecast(q,cfg);
    for(let group=0;group<T.groups.length;group++){
      const r=A.forecast(T.edit(q,{group}),cfg);
      assert.deepEqual(r.p,y.p);
      assert.deepEqual(r.y,y.y);
    }
    for(const args of [[0],[27],[NaN],[15,Infinity],[12,4]])
        assert.throws(()=>y.at(...args),RangeError);
    assert.equal(before,JSON.stringify(P));
    print(v);
    """
    )
    assert out == {
        "age": 58,
        "female": True,
        "bmi": 27.4,
        "a1c": 8.4,
        "fpg": 158,
        "egfr": 70,
        "duration": 6,
    }


def test_browser_replay_uses_research_model_for_every_historical_branch():
    from human_worldmodel.trials import transfer
    from tools.evidence import cohort_transfer as sim

    cases = node(
        REPLAY_ENGINE
        + """
    const rows=[];
    for(const [study,priors] of Object.entries(A.choices))
      for(const prior of priors)
        for(const smoking of ['never','former','current']){
           const cfg=A.context(study,prior,smoking);
           for(const q of [P[1],T.edit(P[1],{female:true,age:76}),T.edit(P[1],{egfr:45,a1c:7.0,duration:.5,female:true})]){
             const view=A.forecast(q,cfg);
             const a=view.at(11,6.2);
             rows.push({study,prior,smoking,q,mg:view.mg,out:view.outside.length>0,unusual:view.unusual,values:[a,view.y]});
           }
        }
    print(rows);
    """
    )
    assert len(cases) == 90
    fit = sim.noise.read()["all"]["fit"]
    for case in cases:
        study, prior = case["study"], case["prior"]
        met = prior in ("met", "su", "both")
        bg = (
            "metformin+su"
            if prior == "su"
            else "metformin"
            if study == "fdc" or met
            else "none"
        )
        new = study == "fdc" and not met
        branch = transfer.Branch(
            1,
            bg,
            case["smoking"],
            prior_metformin=met,
            prior_su=prior == "su",
            active=prior not in ("both", "sglt"),
            shift_a1c=-0.63 if new else 0,
            shift_fpg=-12.6 if new else 0,
        )
        q = r.profile(
            **{
                k: case["q"][k]
                for k in ("age", "female", "bmi", "egfr", "duration", "fpg", "a1c")
            }
        )
        assert case["mg"] == (25 if study == "jp25" else 10)
        for z, week, cut in zip(
            case["values"],
            [11, sim.DATES[study]],
            [6.2, sim.PRIMARY.get(study, 7)],
            strict=True,
        ):
            assert z["week"] == week and z["cut"] == cut
            pred = transfer.project(q, (branch,), case["mg"], week, fit)
            assert bool(pred.support[0]) != case["out"]
            summary = pred.summary()
            assert bool(summary["leverage"][0]) == case["unusual"]
            assert z["deltaA1c"] == pytest.approx(summary["simulated"][0], abs=1e-9)
            assert z["adjusted"] == pytest.approx(
                q["a1c"][0] + summary["adjusted"][0], abs=1e-9
            )
            assert z["deltaFpg"] == pytest.approx(summary["fpg"][0], abs=1e-8)
            assert z["auc"] == pytest.approx(summary["auc"][0], abs=1e-7)
            assert z["rates"] == pytest.approx(
                {k: 100 * v[0] for k, v in pred.rates(cut).items()}, abs=1e-7
            )
            if case["out"]:
                assert z["sd"] == transfer.NOMINAL and z["adjusted"] == z["a1c"]


def test_browser_replay_mass_balance_at_new_input_and_periodic_boundary():
    from human_worldmodel.trials import split

    result = node(
        REPLAY_ENGINE
        + """
    const q=P[1],cfg=A.context('fdc','new','never');
    const row=A.forecast(q,cfg);
    const hours=[0,.25,.5,1.5,11.99,12,12.001,12.5,13.5,18,24];
    const paths=[];
    for(const day of [0,4,null])for(const twice of [true,false]){
      const {curve,other}=A.paths(row,day,twice);
      assert.notEqual(curve.read(1.5).plasma,other.read(1.5).plasma);
      assert.throws(()=>curve.read(-1),RangeError);
      assert.throws(()=>curve.read(24.01),RangeError);
      paths.push({twice,day,opening:curve.initial,points:hours.map(curve.read)});
    }
    for(const args of [[25,0,true],[10,-1,true],[10,4,0],[5,null,true]]){
       assert.throws(()=>A.plasma(row.p,...args),RangeError);
    }
    print({q,hours,paths});
    """
    )
    q = r.profile(
        **{
            k: result["q"][k]
            for k in ("age", "female", "bmi", "egfr", "duration", "fpg", "a1c")
        }
    )
    pk = r.parameters(q, background="metformin", variable=False)
    for x in result["paths"]:
        ref = split.plasma(pk, result["hours"], day=x["day"], split=x["twice"])
        assert x["opening"] == pytest.approx(ref["opening"][0, 0])
        for i, y in enumerate(x["points"]):
            assert y["mass"] + y["eliminated"] == pytest.approx(
                x["opening"] + y["added"], abs=1e-10
            )
            for k in ref.keys() - {"opening"}:
                assert y[k] == pytest.approx(ref[k][0, i], abs=1e-8)


def test_browser_replay_conditions_each_member_before_aggregation():
    out = node(
        REPLAY_ENGINE
        + """
    const signature=JSON.stringify(P);
    const rows=A.cohort(P,A.context('fdc','met','never')),total=A.summarize(rows);
    for(const axis of ['age','sex','origin','egfr','a1c']){
      const sections=[...A.group(rows,axis).values()],all=sections.map(A.summarize);
      assert.equal(sections.flat().length,500);
      assert.equal(new Set(sections.flat().map(x=>x.i)).size,500);
      for(const k of Object.keys(total.rates)){
        assert.ok(Math.abs(all.reduce((z,v)=>z+v.n*v.rates[k],0)/500-total.rates[k])<1e-9);
      }
      for(const z of all)for(let i=1;i<z.n;i++)assert.ok(z.sorted[i-1].y.adjusted<=z.sorted[i].y.adjusted);
    }
    assert.equal(JSON.stringify(P),signature);
    assert.throws(()=>A.summarize([]),RangeError);
    assert.throws(()=>A.group(rows,"unknown"),RangeError);
    print(total.rates);
    """
    )
    assert out["wide"] == pytest.approx(49.30964, abs=1e-5)


VISIT_ENGINE = (
    REPLAY_ENGINE
    + """
for (const k of ['record_data','record']) require('./hwm_trial_'+k+'.js');
const R=globalThis.HWMStudio.TrialRecord;
const Z=globalThis.HWMStudio.TrialRecordData;
"""
)


def test_new_record_routes_are_distinct_from_previous_protocols_and_text_is_local():
    data = node(
        VISIT_ENGINE
        + r"""
    for(const [s,k] of [
      ['가상 환자 경과 예측','visits'],['가상 임상시험 집단별 검증','equity'],
      ['virtual trial dapagliflozin','oral'],['Virtual clinical trial pilot calibration','pilot']])
        assert.deepEqual(T.request(s),{tab:'cohort',trialPage:'records',trialSection:k});
    for(const s of [
      '', 'mid 9.2 mid 7.4', 'age 61, MID 14.1', 'mid -6', '운동 8일',
      '58세 여성, 복약 75%, 복약 60%', 'age 76 mid 6.6 text', '환자번호 1 중간 7%',
      'height 160 BMI 22 weight 56', 'mid 6.7% dose 15', 'drug name', '.'.repeat(257),
      'adherence 101','diet nan', 'age 58, exercise -1','mid 5.4; <script>'
    ])assert.throws(()=>R.parse(s),RangeError);
    const q=R.parse('58세 여성, BMI 27, HbA1c 8.5%, 중간 7.3%, 진단 6년, 복약 90%, 식사 5.5일 운동 3일');
    const en=R.parse('Female, age 58, BMI 27, HbA1c 8.5%, mid 7.3%, duration 6 years, adherence 90%, diet 5.5 days, exercise 3 days');
    assert.deepEqual(q,en);
    print(q);
    """
    )
    assert data == {
        "profile": {"female": True, "age": 58, "bmi": 27, "a1c": 8.5, "duration": 6},
        "values": {"mid": 7.3, "adherence": 90, "diet": 5.5, "exercise": 3},
    }


def test_clinical_aggregates_are_reproducible_and_small_cells_stay_hidden():
    from tools.evidence import cohort_record_browser as rec

    assert rec.ASSET.read_text() == rec.render()
    care = rec.build()["care"]
    assert care["training"] == 174
    assert care["example"] == 195
    assert care["months18"] == 172
    assert len(care["midpoint"]) == 8
    for key, n in [("year1", 174), ("year2", 156)]:
        d = care[key]
        assert d["n"] == n
        assert d["rows"]["all"][:2] == [221, n]
        for vals in d["rows"].values():
            assert len(vals) == 10 and 15 <= vals[1] <= vals[0]
            assert vals[7] == pytest.approx(vals[3] - vals[2], abs=2e-5)
            assert vals[8] < vals[9]
    assert not any(
        k in rec.render() for k in ["study_id", "h18", "h24", "participant_id"]
    )
    got = node(
        VISIT_ENGINE
        + """
        let rows=[];
        for(const y of [1,2])for(const g of ['all','african_american','latino_hispanic'])
          for(const s of ['all','female','male'])for(const a of ['all','age_lt60','age_ge60']){
             const r=R.stratum(y,g,s,a);
             if (r) rows.push([y,r]);
          }
        assert.equal(R.stratum(2,'latino_hispanic','female','age_ge60'),null);
        assert.throws(()=>R.stratum(0),RangeError);
        for (const k of T.groups)assert.throws(()=>R.stratum(1,k),RangeError);
        print(rows);
    """
    )
    for year, row in got:
        assert list(row.values())[1:] == care[f"year{year}"]["rows"][row["k"]]
    assert len(got) == sum(
        sum("_first" not in k for k in care[y]["rows"]) for y in ("year1", "year2")
    )


def test_record_projections_match_the_first_year_design_for_both_sequences():
    from human_worldmodel.trials import landmark as lm
    from tools.evidence import cohort_record_browser as rec

    vals = node(
        VISIT_ENGINE
        + """
    const rows=[];
    for(let i=0;i<40;i++)for(const year of [1,2]){
      const q=P[i];
      const c={program:i%3===1,year,mid:5+i*.21,adherence:100-i,diet:i%8,exercise:(i+3)%8};
      const base=R.visits(q,c);
      assert.deepEqual(base,R.visits({...q,effects:null,group:(q.group+1)%5,egfr:0},c));
      const blank=R.visits(q,{...c,mid:null});
      assert.equal(blank.mid,null);assert.equal(blank.context,null);
      assert.equal(blank.current,base.entry);
      assert.equal(R.visits(q,{...c,mid:'example'}).mid,base.example);
      assert.equal(base.current,base.update);
      assert.equal(R.visits(q,{...c,adherence:50}).current,base.current);
      rows.push({q,c,base});
    }
    for(const z of [{year:0},{year:1.01},{mid:NaN},{mid:22},{exercise:-1},{program:1}]){
      assert.throws(()=>R.visits(P[0],z),RangeError);
    }
    print(rows);
    """
    )
    d = rec.build()["care"]
    for item in vals:
        q, c, z = item["q"], item["c"], item["base"]
        y = c["year"]
        x = {k: [q[k]] for k in ("age", "female", "bmi", "duration")}
        x.update({k: [c[k]] for k in ("adherence", "diet", "exercise")})
        x.update(
            {
                "first": [c["program"] == (y == 1)],
                f"h{12 * (y - 1)}": [q["a1c"]],
                f"h{12 * y - 6}": [c["mid"]],
            }
        )
        design = lm.period(x, y).design[0]
        for k, idx in lm.FEATURES.items():
            name = {"start_fit": "startFit", "two_labs": "twoLabs"}.get(k, k)
            assert z[name] == pytest.approx(design[list(idx)] @ d["fit"][k], abs=1e-12)
        assert z["example"] == pytest.approx(design[:8] @ d["midpoint"], abs=1e-12)


def test_record_uses_daily_amounts_and_matches_python_cumulative_mass_auc_and_hba1c():
    from human_worldmodel.trials import dapagliflozin as drug

    times = [
        (1, 0),
        (1, 1 / 60),
        (1, 0.55),
        (1, 24),
        (2, 0.001),
        (7, 2.6),
        (33, 1.51),
        (34, 16),
        (72, 11.7),
        (84, 24),
    ]
    kg = [30, 49, 77, 108, 118, 240]
    start = [5, 6.5, 7.44, 8.8, 10.5, 14]
    rows = node(
        VISIT_ENGINE
        + f"const times={json.dumps(times)},kg={kg!r},starts={start!r};"
        + """
      const values=[];
      for(const [i,weight]of kg.entries()){
        const a1c=starts[i],p=R.oral({weight,a1c});
        assert.equal(p.end,p.read(84,24).hba);
        assert.equal(p.outside,i===0||i>3);
        assert.throws(()=>p.read(0,0),RangeError);
        assert.throws(()=>p.read(1,24.01),RangeError);
        for(let j=1;j<=84;j++){
            const h=p.days[j];
            const y=p.read(j,0);
            assert(Math.abs(y.hba-p.days[j-1].hba)<1e-12);
            assert(Math.abs(y.central-(p.days[j-1].trough?.central??0))<1e-12);
            assert(Math.abs(y.depot-(p.days[j-1].trough?.depot??0)-10)<1e-12);
            assert(h.peak.plasma>h.read(h.peak.hour-.01).plasma);
            assert(h.peak.plasma>h.read(h.peak.hour+.01).plasma);
        }
        values.push(times.map(([d,h])=>{
            const s=p.read(d,h);
            assert(Math.abs(s.depot+s.central+s.removed-s.initial)<1e-10);
            assert(Math.abs(s.auc-24000*s.removed/p.clearance)<1e-10);
            return [s.depot,s.central,s.plasma,s.hba,s.auc,s.removed];
        }));
      }
      assert.throws(()=>R.oral({weight:29,a1c:7}),RangeError);
      print(values);
    """
    )
    t = np.array([(d - 1) * 24 + h for d, h in times])
    trace = drug.simulate(kg, start, t)
    earlier = drug.simulate(kg, start, [24 * (d - 1) for d, _ in times])
    for col, py in enumerate(
        [
            trace.depot_mg,
            trace.central_mg,
            trace.plasma_ng_ml,
            trace.hba1c_pct,
            trace.auc_ng_h_ml - earlier.auc_ng_h_ml,
            trace.removed_mg - earlier.removed_mg,
        ]
    ):
        np.testing.assert_allclose(
            np.asarray(rows)[:, :, col], py, rtol=1e-11, atol=2e-10
        )


def test_pilot_mse_at_one_and_all_other_donors_and_unavailable_models():
    n = node(
        VISIT_ENGINE
        + """
       let n=0;
       for(const [key,outcome] of Object.entries(Z.drug.reference))
         for(const [arm,a] of Object.entries(outcome))
           for(const model of Object.keys(a.methods)){
              assert.throws(()=>R.pilot(key,arm,model,0),RangeError);
              assert.throws(()=>R.pilot(key,arm,model,a.n),RangeError);
              const p=R.pilot(key,arm,model,1),last=R.pilot(key,arm,model,a.n-1);
              assert(Math.abs(p.expected**2-2*p.variance)<1e-8);
              assert(Math.abs(last.expected**2-(a.n/(a.n-1))*p.variance)<1e-8);
              for(const size of [1,4,12,a.n-1]){
                  const expected=R.pilot(key,arm,model,size).expected;
                  assert(expected<=p.expected&&expected>=last.expected);
              }
              assert(Math.abs((last.rmse**2-(last.predicted-last.measured)**2)*a.n/(a.n-1)-last.variance)<.0002);
              n++;
           }
       assert.throws(()=>R.pilot('fpg','dapagliflozin','kinetics',2),RangeError);
       assert.throws(()=>R.pilot('a1c','glibenclamide','kinetics',3),RangeError);
       print(n);
    """
    )
    assert n >= 20


def test_edits_sum_to_exact_forecast_change_and_group_labels_never_enter_model():
    node(
        VISIT_ENGINE
        + """
      for(let i=20;i<80;i++)for(const mid of [null,'example',6.5,9.7]){
        const subject=P[i],base=P[1],params={program:i%2===0,year:i%2+1,mid};
        const x=R.changes(subject,base,params);
        const sum=Object.values(x.delta).reduce((a,b)=>a+b);
        assert(Math.abs(sum-x.total)<1e-12);
        assert.equal(x.total,R.visits(subject,params).current-x.ref.current);
        assert(!('group' in x.delta));
        if(mid===null)assert.equal(x.delta.midpoint,0);
        assert.deepEqual(x,R.changes({...subject,group:(subject.group+2)%5},base,params));
      }
      print(true);
    """
    )


def test_unlinking_a_block_of_visits_preserves_measured_reference_and_interpolates():
    node(
        VISIT_ENGINE
        + """
        assert.equal(T.request('가상 환자 검사값 교환').trialSection,'linkage');
        for(const m of ['latest','update'])for(const k of ['care','start','demographic','combined']){
          const a=R.linkage(m,k,0),b=R.linkage(m,k,100);
          assert.equal(a.extra,0);assert.equal(a.moved,0);assert.equal(a.correct,b.correct);
          assert.equal(a.loss,a.correct);assert.equal(b.loss,b.shuffled);
          assert(Math.abs(a.loss-Z.care.year2.mae[m])<.00001);
          assert(b.moved>0&&b.moved<1);
          for(const mix of [10,25,73,90]){
             const c=R.linkage(m,k,mix);
             for(const key of ['extra','lo','hi','link','dispersion','moved'])
                 assert(Math.abs(c[key]-mix*b[key]/100)<1e-11);
             assert(Math.abs(c.link+c.dispersion-c.extra)<1e-10);
             assert(Math.abs(c.correct+c.extra-c.loss)<1e-10);
          }
        }
        assert.throws(()=>R.linkage('update','combined',101),RangeError);
        assert.throws(()=>R.linkage('update','black',10),RangeError);
        assert.throws(()=>R.linkage('wrong','care',10),RangeError);
        print(true);
        """
    )


DISPOSITION_ENGINE = (
    REPLAY_ENGINE
    + """
require('./hwm_trial_disposition.js');
const PK = globalThis.HWMStudio.TrialDisposition;
"""
)


def test_personal_plasma_accepts_explicit_absolute_crcl_only():
    node(
        DISPOSITION_ENGINE
        + r"""
        for(const s of ['가상 환자 혈장 추적','virtual trial disposition','virtual patient blood pk'])
            assert.deepEqual(T.request(s),{tab:'cohort',trialPage:'records',trialSection:'transport'});
        const test=PK.parse('58세 여성, 체중 69 kg, 크레아티닌 청소율 46 mL/min');
        assert.deepEqual(test,PK.parse('Female, age 58, weight 69 kg, CrCl-IBW 46'));
        assert.deepEqual(test,{profile:{age:58,female:true,weight:69},values:{},crcl:46});
        assert.equal(PK.parse('CrCl 32.75 mL/min').crcl,32.75);
        assert.equal(PK.parse('age 40').crcl,undefined);
        for(const text of ['','eGFR 80','CrCl 90 mL/min/1.73 m2','CrCl 80, eGFR 80',
              'CrCl 20 CrCl 50','age 22 dose 12','CrCl 14.9','CrCl 141','CrCl -90',
              '중간 검사 7.3%', 'HbA1c 8.7%, CrCl 100','age 65 <b>','CrCl .5'])
           assert.throws(()=>PK.parse(text),RangeError);
        const q=test.profile;
        for (const patch of [{age:17},{age:86},{weight:NaN},{weight:39.99},{weight:161},{female:0}])
            assert.throws(()=>PK.cycle({...q,...patch},80,1),RangeError);
        for(const cr of [0,14,140.5,NaN,'100'])assert.throws(()=>PK.cycle(q,cr,1),RangeError);
        for(const day of [-1,0,5.1,85])assert.throws(()=>PK.cycle(q,80,day),RangeError);
        const base=PK.cycle(q,100,5);
        for(const h of [-1e-8,25,Infinity])assert.throws(()=>base.read(h),RangeError);
        for(const group of T.groups)
           assert.deepEqual(PK.cycle({...q,group,egfr:15,a1c:9.2},100,5).read(4),base.read(4));
        for(const mod of [{age:65},{female:false},{weight:77}])
           assert.notEqual(PK.cycle({...q,...mod},100,5).read(4).plasma,base.read(4).plasma);
        assert.notEqual(PK.cycle(q,40,5).read(4).plasma,base.read(4).plasma);
        print(true);
        """
    )


def test_browser_compartment_ledger_and_trajectories_match_python():
    from human_worldmodel.trials import dapa_disposition as d

    data = node(
        DISPOSITION_ENGINE
        + """
        const keys=['gut','unavailable','central','tissue','urine','other','d3og','urineMet','plasma','metabolite','auc'];
        const persons=[[18,40,false,140],[85,160,true,15],[20,65.9,true,47.2],
                       [70,40,false,15],[53.5,70,false,80.14],[42.3,119,true,135.5]];
        let lo=15,hi=90;
        for(let j=0;j<58;j++){
          const mid=(lo+hi)/2,p=PK.parameters({age:60,weight:120,female:true},mid);
          if(p.elim>p.fast)hi=mid;
          else lo=mid;
        }
        persons.push([60,120,true,lo]);
        const rows=[];
        const times=[0,1e-8,1/60,0.18,0.5,1,1.38,1.75,2,3,5,6,12,18.27,24];
        for(const [age,weight,female,cl] of persons){
          const q={age,weight,female};
          for(const day of [1,5,42,84]){
            const model=PK.cycle(q,cl,day);
            const path=PK.series(model);
            const sum=z=>keys.slice(0,8).reduce((a,k)=>a+z[k],0);
            for(const z of path.points){
              assert(Math.abs(sum(z)-model.initial)<2e-10);
              assert(keys.every(k=>z[k]>=0));
              assert(z.plasma<=path.peak.plasma&&z.metabolite<=path.metPeak.metabolite);
            }
            for(let i=0;i<=1440;i++){
              const z=model.read(i/60);
              assert(z.plasma<=path.peak.plasma&&z.metabolite<=path.metPeak.metabolite);
            }
            if(day>1){
              const old=PK.cycle(q,cl,day-1).read(24);
              for(const k of ['central','tissue','plasma','d3og','metabolite'])
                  assert(Math.abs(model.read(0)[k]-old[k])<2e-9);
            }
            const measured=times.map(t=>{
               const z=model.inventory(t);
               assert(Math.abs(sum(z)-day*10)<2e-10);
               return keys.map(k=>z[k]);
            });
            rows.push({day,measured,cycle:times.map(t=>keys.map(k=>model.read(t)[k]))});
          }
        }
        print({persons,times,rows});
        """
    )
    age, kg, sex, cl = zip(*data["persons"], strict=True)
    p = d.cohort(age=age, kg=kg, female=sex, crcl_ibw=cl)
    assert (
        abs(
            p.terminal_rates[0][-1, 0]
            - (p.metabolite_clearance / p.metabolite_l)[-1, 0]
        )
        < 1e-13
    )
    for day in [1, 5, 42, 84]:
        ref = d.profile(p, data["times"], history=range(24 * (1 - day), 1, 24))
        expected = np.stack(
            [
                getattr(ref, k)
                for k in (
                    "gut_mg",
                    "unavailable_mg",
                    "central_mg",
                    "tissue_mg",
                    "urine_mg",
                    "other_mg",
                    "d3og_mg",
                    "urine_d3og_mg",
                    "plasma_ng_ml",
                    "d3og_ng_ml",
                    "auc_ng_h_ml",
                )
            ],
            axis=-1,
        )
        js = [x for x in data["rows"] if x["day"] == day]
        np.testing.assert_allclose(
            [x["measured"] for x in js], expected, atol=2e-9, rtol=1e-11
        )
        for k in [1, 4, 5, 7, 10]:
            expected[:, :, k] -= expected[:, :1, k].copy()
        np.testing.assert_allclose(
            [x["cycle"] for x in js], expected, atol=2e-9, rtol=1e-11
        )


def test_browser_decomposition_matches_all_twenty_four_switch_orders():
    node(
        DISPOSITION_ENGINE
        + """
        const a={age:40,female:false,weight:84.1,crcl:100};
        const b={age:58,female:true,weight:69,crcl:46};
        const permute=ks=>ks.length===0?[[]]:ks.flatMap(x=>
              permute(ks.filter(k=>k!==x)).map(p=>[x,...p]));
        const orders=permute(Object.keys(a));
        assert.equal(orders.length,24);
        for(const day of [1,42,84]){
          const result=PK.decompose(a,b,day);
          const delta={age:0,weight:0,female:0,crcl:0};
          for(const order of orders){
            const q={...a},calc=()=>PK.cycle(q,q.crcl,day).read(24).auc;
            for(const key of order){
              const prev=calc();
              q[key]=b[key];
              delta[key]+=(calc()-prev)/24;
            }
          }
          for(const k of Object.keys(delta))
            assert(Math.abs(delta[k]-result.auc.terms[k])<1e-9);
          for(const t of [0,.25,1,1.8,8,24])for(const k of ['plasma','metabolite']){
            const {before,after,terms}=result.at(t,k);
            const total=Object.values(terms).reduce((acc,x)=>acc+x);
            assert(Math.abs(after-before-total)<1e-10);
            assert.deepEqual(Object.keys(terms).sort(),Object.keys(delta).sort());
          }
          assert.throws(()=>result.at(1,'kidney'),RangeError);
          const own=PK.decompose(a,{...a,crcl:40,group:2},day);
          assert(own.auc.terms.crcl>0);
          for(const k of ['weight','female','age'])assert.equal(own.auc.terms[k],0);
        }
        print(true);
        """
    )


def test_plasma_study_errors_and_held_summary_are_reproducible():
    from tools.evidence import cohort_disposition_score as curves
    from tools.evidence import cohort_kinetic_score as personal
    from tools.evidence import cohort_pkcheck_browser as summary

    assert summary.ASSET.read_text() == summary.render()
    d = json.loads(curves.FILE.read_bytes())
    estimates = json.loads(personal.FILE.read_bytes())["primary"]
    tables = summary.build()
    assert tables["mean"]["credit"] == d["credit"]
    assert tables["mean"]["input"] == 165
    assert tables["personal"]["n"] == 6
    assert "per_person" not in summary.render()
    report = node(
        """
        for(const k of ['pkcheck_data','pkcheck'])require('./hwm_trial_'+k+'.js');
        const E=HWMStudio.TrialPKCheck,A=HWMStudio.TrialPKCheckData;
        for(const [key,text] of [['plasma-check','혈장 검증'],['sampling-check','채혈 검증']])
          assert.deepEqual(T.request('가상 임상시험 '+text),{tab:'cohort',trialPage:'records',trialSection:key});
        const detail={};
        for(const [id,arm] of Object.entries(A.mean.profiles)){
          detail[id]={};
          for(const k of Object.keys(arm.models)){
            const s=E.evaluate(id,k);
            assert.equal(Math.abs(s.delta[s.worst]),Math.max(...s.delta.map(Math.abs)));
            detail[id][k]=[s.normalized,s.mae,s.relative,...s.windows];
          }
        }
        assert.equal(E.area([0,3],[-1,2],0,3),2.5);
        assert.equal(E.area([0,3],[-1,2],0,1),0.5);
        assert.throws(()=>E.evaluate('constructor','virtual'),RangeError);
        assert.throws(()=>E.evaluate('yang_single_d3og','lag'),RangeError);
        for(const v of [-1,1.1,32])assert.throws(()=>E.select(v),RangeError);
        const changes=Array.from({length:32},(_,i)=>E.select(i));
        for(let i=0;i<32;i++){
            const a=changes[i];
            assert(a.change>0);
            assert.equal(a.other,changes[i^1].mae);
            a.predictions.forEach((v,j)=>assert.equal(v,-changes[i^1<<j].predictions[j]));
        }
        print({detail,changes,curves:E.curves(),subsets:E.combinations(),
               scores:Object.fromEntries(E.modes.map(k=>[k,E.main(k).average]))});
        """
    )
    for name, results in report["detail"].items():
        arm = d["profiles"][name]
        for method, arr in results.items():
            s = arm["scores"][method]
            windows = arm["windows"][method]
            np.testing.assert_allclose(
                arr,
                [
                    s["normalized"], s["mae"], s["relative_auc"],
                    *[a["absolute_area"] for a in windows.values()],
                ],
                atol=8e-5,
                rtol=1e-6,
            )
    for k, value in report["scores"].items():
        assert value == pytest.approx(d["primary"]["mean_normalized"][k], abs=1e-7)
    for i, k in ((0, "prior"), (31, "all_five"), (18, "pair"), (2, "early")):
        assert report["changes"][i]["mae"] == pytest.approx(
            estimates["summary"][k]["mae"], abs=1e-6
        )
    assert report["changes"][31]["change"] > 7.89
    assert tables["personal"]["matched"]["predose_minus_omit"] < -1.38
    rows = list(csv.DictReader(io.StringIO(report["curves"])))
    assert len(rows) == 163
    assert len({v["doi"] for v in rows}) == 7
    assert sum(v["input"] == "inserted first-dose zero" for v in rows) == 2
    subsets = list(csv.DictReader(io.StringIO(report["subsets"])))
    assert len(subsets) == 32 and subsets[31]["included_minutes"] == "0|30|60|90|120"
    for row in rows + subsets:
        assert row["reuse"] == "creativecommons.org/licenses/by-sa/4.0/"
        assert "zenodo.13987865" in row["credit"] and row["changes"]


def test_draw_generator_stays_local_and_weights_only_selected_early_labs():
    from tools.evidence import cohort_pkcheck_browser as summary

    cases = summary.build()["personal"]["intervals"]
    assert cases["all_five"]["latent"][0] == 7
    assert cases["all_five"]["measurement"][0] == 22
    assert cases["pair"]["latent"][2] < cases["pair"]["measurement"][2]
    values = node(
        """
        for(const key of ['disposition','draws'])require('./hwm_trial_'+key+'.js');
        const B=HWMStudio.TrialDraws;
        for(const s of ['virtual patient blood draw','가상 환자 가상 채혈'])
          assert.deepEqual(T.request(s), {tab:'cohort',trialPage:'records',trialSection:'blood-draw'});
        const person={age:40,weight:84.1,female:false,crcl:100};
        const a=B.example(person,22), y=a.labs.slice(0,5);
        assert.deepEqual(a,B.example({...person,group:5,egfr:60},22));
        assert.notDeepEqual(a,B.example(person,5022));
        for(const change of [{age:55},{weight:75},{female:true},{crcl:46}])
          assert.notDeepEqual(a,B.example({...person,...change},22));
        const bank=B.allocate(512);
        assert.equal(B.generate(bank,person,43),43);
        assert.throws(()=>B.generate(bank,null,128));
        assert.throws(()=>B.indexColumn(bank,3));
        assert.equal(B.generate(bank,person,600),512);
        assert.throws(()=>B.estimate(bank,y));
        B.finish(bank);
        const ignored=Array(5).fill(null);
        const describe=v=>B.estimate(bank,v);
        assert.equal(describe(ignored).ess,512);
        for(const bad of [a.labs,[5],new Array(5),[NaN,...y.slice(1)],[-1,...y.slice(1)],
                          [...y.slice(0,4),1001]])assert.throws(()=>describe(bad));
        const all=describe(y);
        a.labs.splice(5,4,100,100,100,100);
        assert.deepEqual(describe(a.labs.slice(0,5)),all);
        assert.equal(all.used,5);
        const strip=x=>x.map(([l,m,h])=>h-l);
        const low=describe([y[0],...ignored.slice(1)]);
        assert.equal(low.scale,null);
        assert.notDeepEqual(all.predictions,low.predictions);
        const rare=describe([999,...ignored.slice(1)]);
        assert.ok(rare.ess<10&&rare.share>.1);
        assert.equal(rare.used,1);
        const last=describe([...ignored.slice(1),y[4]]);
        assert.deepEqual(all.scale,last.scale);
        print({ess:all.ess,plasma:strip(all.predictions),lab:strip(all.laboratory)});
        """
    )
    assert 1 < values["ess"] < 512
    assert np.all(np.array(values["lab"]) > values["plasma"])


def test_synthetic_draw_quantiles_against_scipy():
    if not shutil.which("node"):
        pytest.skip("Node required to check browser calculations")
    pytest.importorskip("scipy")
    from tools.evidence import cohort_draws_verify as draws

    for profile in (None, {"age": 68, "weight": 57, "female": True, "crcl": 30}):
        gaps = draws.verify(256, profile)
        assert gaps["plasma"] < 1e-7
        assert gaps["reading"] < 2e-5
        assert gaps["relative_ess"] < 1e-8
