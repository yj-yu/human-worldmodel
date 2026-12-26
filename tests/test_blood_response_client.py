"""Cross-language checks for the four-marker browser release."""

from __future__ import annotations

import csv
import json
import shutil
import subprocess
from io import StringIO

import pytest

from tools.evidence import blood_assets as a


def node(script):
    if not shutil.which("node"):
        pytest.skip("Node is optional")
    bootstrap = """
    const assert=require("node:assert/strict");
    for(const name of ["blood_data","blood","blood_train","blood_prompt"])require("./hwm_"+name);
    const {BloodResponse:B,BloodTrain:T,BloodPrompt:P}=HWMStudio;
    """
    return subprocess.run(
        ["node", "-e", bootstrap + script],
        cwd=a.DEST.parent,
        capture_output=True,
        text=True,
        check=True,
    ).stdout


def test_release_contains_only_the_aggregate_fit_inputs():
    assert a.render() == a.DEST.read_text(encoding="utf-8")
    s = a.stored()
    assert set(s["stats"]) == {"n", "center", "common", "covX", "covXY"}
    assert s["stats"]["n"] == 93
    assert "https:" not in a.render()
    assert "person" not in a.render().lower()


def test_independent_browser_fit_matches_held_out_python_on_synthetic_people():
    np = pytest.importorskip("numpy")
    from tools.evidence import blood_response as study

    raw = json.loads(
        node("""
      const text=T.sample(), pack=T.train(text,"synthetic"),p=B.reference();
      const selected=[1.88,7.29,3.61,.64].map(Math.log);
      const query=selected.map(v=>v+.12);
      const summary=B.predict(p.model,selected);
      const saved=JSON.stringify(pack);
      B.predict(pack.model,query);
      assert.equal(saved,JSON.stringify(pack));
      console.log(JSON.stringify([text,pack,B.weights(p),selected,summary]));
    """)
    )
    text, pack, reference, prefix, forecast = raw
    panel = np.array(
        [list(map(float, row[1:])) for row in list(csv.reader(StringIO(text)))[1:]]
    ).reshape(-1, 3, 4)
    py = study.Response.fit(panel)
    for k in ("own", "center", "scale", "weights", "common"):
        np.testing.assert_allclose(pack["model"][k], getattr(py, k), atol=1e-11)
    expected = study.evaluate(panel, study.held_out(panel))
    scores = pack["scores"]["primary"]
    assert scores["mae"][0] == pytest.approx(expected["joint"]["mae"])
    for j, m in enumerate(study.MARKERS):
        assert pack["errors"][j] == pytest.approx(expected["markers"][m]["error_band"])
        assert scores["mae"][j + 1] == pytest.approx(expected["markers"][m]["mae"])
    full = json.loads(study.OUTPUT.read_bytes())["training"]["model"]
    model = study.Response(
        **{k: np.asarray(v) if isinstance(v, list) else v for k, v in full.items()}
    )
    np.testing.assert_allclose(reference["weights"], model.weights, atol=1e-8)
    np.testing.assert_allclose(forecast["terms"], model.corrections(prefix), atol=1e-8)
    for k, y in model.predict_log(prefix).items():
        np.testing.assert_allclose(forecast[k], y, atol=1e-8)


def test_local_fit_checks_records_and_rejects_future_or_incomplete_prompts():
    node("""
    const sample=T.sample().trim(),lines=sample.split("\\n");
    for(const v of [sample.slice(1),lines.slice(0,3).join("\\n"),sample+"\\n"+lines[1],
      sample.replace("demo_2","DEMO_1"),sample.replace("demo_1","<svg>"),
      sample.replace(/demo_2,[^,]+/,"demo_2,NaN"),sample.replace(/demo_2,[^,]+/,"demo_2,0"),
      sample.replace(/demo_3,[^,]+/,"demo_3,=3+2")])assert.throws(()=>T.train(v),RangeError);
    const constant=T.train([T.columns,...["a","b","c"].map(k=>[k,...Array(12).fill(1)].join(","))].join("\\n"));
    const q=B.predict(constant.model,[0,0,0,0]);
    for (const k of B.methods)assert.deepEqual(q[k],[0,0,0,0]);
    assert.throws(()=>B.predict(constant.model,[NaN,0,0,0]));
    assert.throws(()=>B.predict(constant.model,[0,0,0,0,0]));
    assert.equal(P.request("chocolate pie after walking"),null);
    for(const text of ["혈액 반응 30분 혈당 125", "blood response 120 min glucose 1.6x",
        "blood response 50g", "혈액 반응 인슐린 2배 인슐린 3배", "blood response glucose 1.5x then walk"])
      assert(P.request(text).bad,text);
    const en=P.request("blood response 30 min glucose 1.7x, insulin 8x, C-peptide 2x glucagon 0.7x");
    const ko=P.request("혈액 반응 공복 대비 30분 혈당 1.7배 인슐린 8배 C-펩타이드 2배 글루카곤 0.7배");
    assert.deepEqual(ko.entered,[1.7,8,2,.7].map(Math.log));
    assert.deepEqual(ko,en);
    """)


def test_transfer_summary_can_recover_the_frozen_and_calibrated_study():
    from tools.evidence import blood_transfer_assets

    assert "https:" not in blood_transfer_assets.render()
    assert blood_transfer_assets.render() == blood_transfer_assets.DEST.read_text(
        encoding="utf-8"
    )
    raw = json.loads(
        (a.HERE / "blood_transfer_results.json").read_text(encoding="utf-8")
    )
    result = json.loads(
        node("""
      require("./hwm_blood_transfer_data");
      require("./hwm_blood_transfer");
      const {TransferData:D,BloodTransfer:Q}=HWMStudio;
      assert.equal(P.request("혈액 반응 집단 보정").section,3);
      assert.equal(P.request("blood response transfer").section,3);
      const out={};
      for(const key of Q.keys){
        const r=D.routes[key];
        assert.deepEqual(Object.keys(r).sort(),["errors","n","train"]);
        for(const k of [0,1.5,r.n])assert.throws(()=>Q.score(r,"context",k,1,0));
        const values={};
        for(const method of B.methods) {
          values[method]=[0,0.5,1].map(a=>Q.markers.map((_,i)=>{
            const s=Q.score(r,method,D.k,a,i);
            assert.ok(s.systematic>=0 && s.residual>=0 && s.cost>=0);
            if(a===1)assert.equal(s.systematic,0);
            if(a===0)assert.equal(s.cost,0);
            return s.total;
          }));
        }
        out[key]=values;
      }
      console.log(JSON.stringify(out));
    """)
    )
    assert result.keys() == raw["routes"].keys()
    for route, rows in result.items():
        expected = raw["routes"][route]["mse"]
        for method, scores in rows.items():
            for key, actual in zip(["frozen", "half", "local"], scores, strict=True):
                assert actual == pytest.approx(expected[key][method], abs=3e-10)


def test_csv_covers_all_disjoint_sizes_without_exposing_people():
    body = node("""
      require("./hwm_blood_transfer_data");
      require("./hwm_blood_transfer");
      process.stdout.write(HWMStudio.BloodTransfer.csv("sugar_to_isaksen",4,0.5));
    """)
    rows = list(csv.DictReader(StringIO(body)))
    assert len(rows) == 56 * 3 * 4 * 2
    assert {int(v["reference_n"]) for v in rows} == set(range(1, 57))
    assert {v["reference_n"] for v in rows if v["selected"] == "1"} == {"4"}
    assert {v["correction_fraction"] for v in rows} == {"0", "0.5"}
    for row in rows:
        assert sum(
            float(row[k])
            for k in ["remaining_bias_squared", "residual_spread", "reference_cost"]
        ) == pytest.approx(float(row["mean_squared_log_error"]))


def test_v1_round_trip_restores_only_coefficients_for_nonpublic_files():
    node("""
        require("./hwm_blood_portable");
        const R=HWMStudio.BloodPortable, x=[0.12,2.54,1.14,-0.2];
        const models=[T.train(T.sample()),T.train(T.sample(),"synthetic"),B.reference()];
        for (const pack of models){
            const original=B.weights(pack);
            const restored=R.restore(JSON.stringify(original));
            assert.deepEqual(restored.model,pack.model);
            assert.deepEqual(B.predict(restored.model,x),B.predict(pack.model,x));
            if(pack.kind==="public"){
                assert.deepEqual(restored,pack);
                continue;
            }
            assert.equal(restored.kind,"imported");
            assert.equal(restored.errors,null);
            assert.deepEqual(restored.scores,{});
            for(const row of B.csv(restored,x).trim().split("\\n").slice(1))
                assert.deepEqual(row.split(",").slice(11,13),["",""]);
            const again=R.restore(JSON.stringify(B.weights(restored)));
            assert.deepEqual(restored,again);
            const held=T.assess(restored.model,T.sample(true),true);
            assert.equal(held.n,36);
            assert.deepEqual(restored.model,pack.model);
            assert.equal(held.example,true);
            assert.ok(!JSON.stringify(held).includes("test_"));
            assert.ok(!JSON.stringify(restored).includes("demo_"));
        }
        const z=Array(12).fill(1).join(",");
        const original=B.reference();
        original.errors=original.errors.map(()=>[-1000,1000]);
        assert.equal(B.errorBand(original,B.predict(original.model,x),0),null);
        assert.ok(!B.csv(original,x).includes("Infinity"));
        const constant=T.train([T.columns,"a,"+z,"b,"+z,"c,"+z].join("\\n"));
        const fixed=R.restore(JSON.stringify(B.weights(constant)));
        assert.deepEqual(fixed.model,constant.model);
        assert.deepEqual(fixed.cuts[0],fixed.cuts[4]);
        assert.equal(T.assess(fixed.model,T.sample(true)).outside,36);
    """)


def test_reject_invalid_unexpected_and_mislabeled_parameters():
    node("""
      require("./hwm_blood_portable");
      const R=HWMStudio.BloodPortable, p=B.weights(T.train(T.sample()));
      for (const bad of [null,"","{}","{", "0".repeat(R.bytes+1)])
        assert.throws(()=>R.restore(bad), RangeError);
      for(const edit of [
        q=>q.format="v2", q=>q.protocol="foo", q=>q.equation=false,
        q=>q.scale[0]=-1, q=>q.scale[0]=0, q=>q.common[0]="1",
        q=>q.source="https://example.invalid",q=>q.source=HWMStudio.BloodData.source.sugar,
        q=>q.penalty=0, q=>q.own[2]=99, q=>q.weights.pop(),q=>q.weights[1].push(0),
        q=>q.weights[1][2]=1e9,q=>q.n=2,q=>q.n=32.6,q=>q.n=3001,q=>q.own=null,
        q=>q.markers.reverse(),q=>q.center.splice(1,1),q=>q.center[2]=NaN,
        q=>q.scale[0]=10,q=>q.credit="<img>",q=>q.scores={"primary":{}},
        q=>q.errors=[],q=>q.text="private_id"
      ]) {
        const values=JSON.parse(JSON.stringify(p));
        edit(values);
        assert.throws(()=>R.restore(JSON.stringify(values)), RangeError);
      }
      assert.throws(()=>R.restore(JSON.stringify(p).replace('"n":48','"n":1e999')),RangeError);
      const pub=B.weights(B.reference());
      pub.center[1]+=0.001;
      assert.throws(()=>R.restore(JSON.stringify(pub)),RangeError);
    """)


def test_external_scoring_matches_frozen_python_predictions():
    np = pytest.importorskip("numpy")
    from human_worldmodel.learning.blood_response import Response, changes

    train, test, scores, report = json.loads(
        node("""
      const train=T.sample(),test=T.sample(true),fit=T.train(train);
      const metric=T.assess(fit.model,test);
      console.log(JSON.stringify([train,test,metric,T.report(fit,metric)]));
    """)
    )

    def unpack(body):
        return np.array(
            [r[1:] for r in list(csv.reader(StringIO(body)))[1:]], dtype=float
        ).reshape(-1, 3, 4)

    model = Response.fit(unpack(train))
    x, y = changes(unpack(test))
    results = model.predict_log(x)
    assert len(x) == scores["n"] == 36
    rows = list(csv.DictReader(StringIO(report)))
    assert len(rows) == 5 and "test_" not in report and "demo_" not in report
    for key, prediction in results.items():
        losses = np.abs(prediction - y)
        expected = [losses.mean(), *losses.mean(axis=0)]
        np.testing.assert_allclose(
            [row[key] for row in scores["mae"]], expected, atol=1e-11
        )
        np.testing.assert_allclose(
            [float(r[f"{key}_mae_log"]) for r in rows], expected, atol=1e-11
        )
    assert rows[0]["beat_common_n"] == str(scores["vs"]["common"]["better"])
    assert rows[-1]["beat_common_n"] == ""


def test_partial_inputs_choose_refits_and_remove_unmeasured_values_from_reports():
    node("""
    const text=T.sample(),p=T.train(text),m=B.reference(), x=[0.3,1,0.75,-0.1];
    assert.deepEqual(P.request('혈액 반응 30분 혈당만 1.7배').entered,[Math.log(1.7),null,null,null]);
    assert.deepEqual(P.request('blood response 30 min glucose only 1.7x').entered,[Math.log(1.7),null,null,null]);
    assert(P.request('혈액 반응 혈당만 1.2배 인슐린 8배').bad);
    assert(P.request('blood response glucose 1.3x, insulin only 4x').bad);
    for (const a of [null,x.slice(1),x.concat(0),[,0,1,2],[0,NaN,0,0],[null,null,Infinity,0],[false,0,0,0]])
      assert.throws(()=>B.observe(m,a),RangeError);
    for(const mask of [-1,1.5,16,'1',true,null,Infinity])
      assert.throws(()=>B.fit(HWMStudio.BloodData.stats,mask),RangeError);
    for(const pack of [m,p]){
      assert.deepEqual(B.observe(pack,x),B.predict(pack.model,x));
      const common=B.observe(pack,[null,null,null,null]);
      assert.deepEqual(common.context,common.common);
      assert.deepEqual(common.own,Array(4).fill(null));
      const q=B.observe(pack,[x[0],null,null,null]);
      assert.equal(q.context[0],q.own[0]);
      assert.notDeepEqual(B.predict(pack.model,[x[0],...pack.model.center.slice(1)]).context,q.context);
      const saved=JSON.stringify(pack);
      for(let mask=0;mask<16;mask++){
        const readings=x.map((v,j)=>mask & (1<<j)?v:null);
        const res=B.observe(pack,readings);
        const csv=B.csv(pack,readings).trimEnd().split('\\n').slice(1);
        assert.equal(res.mask,mask);
        for(const j of B.ids){
          const row=csv[j].split(',');
          assert.equal(+row[17],mask);
          assert.equal(+row[19],pack.subsets[mask].mae[j+1]);
          assert.equal(+row[10],Math.exp(res.context[j]));
          const band=mask===15 ? pack.errors[j] : pack.subsets[mask].errors[j];
          assert.deepEqual(B.errorBand(pack,res,j),band);
          assert.deepEqual(row.slice(11,13).map(Number),band.map(Math.exp));
          if(readings[j]===null){
            assert.equal(res.own[j],null);
            for(const k of [6,8,9]) assert.equal(row[k],'');
            for(const i of B.ids){
              assert.equal(res.terms[j][i],0);
              assert.equal(csv[i].split(',')[13+j],'');
            }
          }
        }
      }
      assert.equal(JSON.stringify(pack),saved);
    }
    """)


def test_v2_preserves_every_subset_and_validates_reduced_matrices():
    node("""
    require('./hwm_blood_portable');
    const R=HWMStudio.BloodPortable,x=[Math.log(1.3),1.3,.24,.03];
    const z=Array(12).fill(1).join(',');
    const fixed=T.train([T.columns,'a,'+z,'b,'+z,'c,'+z].join('\\n'));
    for(const pack of [B.reference(),T.train(T.sample()),T.train(T.sample(),'synthetic'),fixed]){
      const body=JSON.stringify(R.exportModel(pack),null,2);
      assert(body.length<R.bytes);
      assert(!body.includes('demo_'));
      for (const key of ['scores','errors','subsets','covX','cuts'])
        assert(!(key in JSON.parse(body)));
      const restored=R.restore(body);
      assert.equal(restored.reduced.length,14);
      for(let m=0;m<16;m++){
        const q=x.map((v,j)=>m & (1<<j) ? v : null);
        assert.deepEqual(B.observe(restored,q),B.observe(pack,q));
        if(pack.kind!=='public')assert.equal(B.errorBand(restored,B.observe(restored,q),0),null);
      }
      if(pack.kind==='public')assert.deepEqual(restored,pack);
      else {
        assert(!restored.subsets);
        const legacy=R.restore(JSON.stringify(B.weights(pack)));
        assert(!legacy.reduced);
        assert.throws(()=>B.observe(legacy,[0,null,0,0]),RangeError);
        assert.equal(R.exportModel(legacy).format,'hwm-blood-response-v1');
      }
    }
    for(const edit of [
      v=>v.reduced.pop(),v=>v.reduced[3]=null,v=>v.reduced[2].push([]),
      v=>v.reduced[1][0][0]=1,v=>v.reduced[1][1][1]+=0.01,
      v=>v.reduced[1][1][0]=1e6,v=>v.reduced[9][3][3]=null,
      v=>delete v.selection,v=>v.selection='mask',v=>v.subsets=[],
      v=>delete v.reduced,v=>v.format='hwm-blood-response-v1',
    ]){
      const copy=R.exportModel(T.train(T.sample()));
      edit(copy);
      assert.throws(()=>R.restore(JSON.stringify(copy)),RangeError);
    }
    const changed=R.exportModel(B.reference());
    changed.reduced[0][0][1]+=0.001;
    assert.throws(()=>R.restore(JSON.stringify(changed)),RangeError);
    const constant=R.exportModel(fixed);
    constant.reduced[2][1][0]=0.01;
    assert.throws(()=>R.restore(JSON.stringify(constant)),RangeError);
    """)


def test_held_out_and_frozen_subset_scores_and_quantiles_match_python():
    np = pytest.importorskip("numpy")
    from human_worldmodel.learning.blood_partial import PartialResponse
    from human_worldmodel.learning.blood_response import changes

    train, evaluation, summaries, scored, report = json.loads(
        node("""
        const a=T.sample(),b=T.sample(true),p=T.train(a),raw=JSON.stringify(p);
        const test=T.assess(p.model,b,true,p.reduced);
        assert.equal(JSON.stringify(p),raw);
        console.log(JSON.stringify([a,b,p.subsets,test.subsets,T.combinations(p,test)]));
        """)
    )

    def panel(body):
        return np.array(
            [r[1:] for r in list(csv.reader(StringIO(body)))[1:]], dtype=float
        ).reshape(-1, 3, 4)

    fit, test = panel(train), panel(evaluation)
    rows = list(csv.DictReader(StringIO(report)))
    assert len(rows) == 160 and "demo_" not in report and "test_" not in report
    for label, scores, people in [
        ("leave_one_out", summaries, fit),
        ("synthetic", scored, test),
    ]:
        x, y = changes(people)
        for mask, score in enumerate(scores):
            errors = []
            for i, sample in enumerate(x):
                training = np.delete(fit, i, axis=0) if people is fit else fit
                model = PartialResponse.fit(training, mask)
                errors.append(y[i] - model.predict_log(sample[list(model.inputs)]))
            mae = np.abs(errors)
            np.testing.assert_allclose(
                score["mae"], [mae.mean(), *mae.mean(axis=0)], atol=1e-11
            )
            np.testing.assert_allclose(
                score["errors"], np.quantile(errors, [0.1, 0.9], axis=0).T, atol=1e-11
            )
            subset = [
                r
                for r in rows
                if r["evaluation"] == label and int(r["observed_mask"]) == mask
            ]
            assert [float(r["mae_log"]) for r in subset] == pytest.approx(score["mae"])
            assert all(int(r["evaluated_n"]) == len(people) for r in subset)
