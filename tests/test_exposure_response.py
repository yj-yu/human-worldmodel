"""Cross-check browser glucose histories against the locked study calculations."""

import csv
import io
import json
import shutil
import subprocess

import numpy as np
import pytest

from tools.evidence import exposure_response as v

ASSETS = v.TARGET.parent


def test_input_rebuild_and_marker_provenance():
    assert v.render() == v.TARGET.read_text()
    d = v.portable()
    assert list(d["study"]["external"]) == ["triangle", "circle", "square"]
    assert d["versions"]["external"].startswith("e8a5762f")
    for trials in d["study"].values():
        for group in trials.values():
            assert all(len(p) == 2 for p in group["fit"].values())
            assert len(group["y"]) == 8
    assert d["kidney"]["groups"]["T2D"]["y"]["placebo"][0] is None
    start = 2 * v.f.OFFSET
    for key, source in [
        ("cp", v.m.exposure(steps=2)),
        ("clearance", v.m.exposure(v.m.RATIO, "clearance", steps=2)),
    ]:
        assert len(d["oral"][key]) == 481
        assert d["oral"][key] == pytest.approx(
            source[0][start : start + 481], rel=0, abs=5.01e-8
        )


@pytest.fixture(scope="module")
def browser():
    if not shutil.which("node"):
        pytest.skip("Needs node for independent browser arithmetic")
    script = r"""
    const assert=require("node:assert/strict");
    globalThis.HWMStudio={};
    for(const k of ['_data','_flow','','_response_data','_response','_graph','_view','_lab'])require('./hwm_exposure'+k+'.js');
    const R=HWMStudio.ExposureResponse,D=HWMStudio.ExposureResponseData;
    const out={forecast:{},renal:{},oral:{},visits:{}};
    for(const k of ['median','external']){
      out.forecast[k]={};
      for(const a of Object.keys(D.study[k])){
        const x=R.forecast(k,a);
        const csv=R.exportCsv(x);
        const before=JSON.stringify(x.models);
        const y=D.study[k][a].y;
        const old=y[7];
        y[7]=123.456;
        const changed=R.forecast(k,a);
        assert.equal(JSON.stringify(changed.models),before);
        assert.notEqual(changed.scores.gamma.errors[7],x.scores.gamma.errors[7]);
        y[7]=old;
        for(const [m,rows] of Object.entries(x.models)){
          if(m==='hold')continue;
          for(const r of rows)assert.ok(Math.abs(r.source-r.mass-r.renal-r.other)<1e-8&&r.glucose>0);
        }
        out.forecast[k][a]={scores:x.scores,csv};
      }
    }
    for(const k of Object.keys(D.oral.fit))out.oral[k]=R.exportCsv(R.challenge(k));
    for(const k of Object.keys(D.visits))out.visits[k]=R.visits(k);
    for(const g of Object.keys(D.kidney.groups)){
      out.renal[g]={};
      for(const m of R.rules){
        const x=R.clamp(g,m);
        assert.ok(x.rows.every(r=>Math.abs(r.filtered-r.recovered-r.active)<1e-9));
        assert.deepEqual([0,104,105,171,172,231,232,291,292,300].map(k=>x.rows[k].period),[0,0,1,1,2,2,3,3,-1,-1]);
        assert.ok(x.model.residual<1e-8);
        const custom=R.clamp(g,m,{gfr:160,load:[5,22,19]});
        assert.equal(custom.observed,null);
        assert.ok(custom.windows.every(w=>!w.obs));
        assert.ok(R.exportCsv(custom).trim().endsWith(',,,'));
        out.renal[g][m]={windows:x.windows,sums:x.sums};
      }
    }
    for(const act of [()=>R.forecast("median","square"),()=>R.challenge("signal",{k:NaN,fraction:.5}),
       ()=>R.clamp('MODY','ghost'),()=>R.clamp('MODY','base',{gfr:190,load:[10,11,12]}),
       ()=>R.clamp('T2D','base',{gfr:100,load:[8,9]}),()=>R.visits('MODY')]){
       assert.throws(act,RangeError);
    }
    for(const [word,k] of [['혈당 반응','median'],['외부 검증','external'],['요당 검증','clamp'],['당부하 검사','ogtt'],['14일째','visit']]){
       assert.deepEqual(HWMStudio.ExposureLab.request("약물 실험실 "+word),{tab:'response',response:k});
    }
    console.log(JSON.stringify(out));
    """
    result = subprocess.run(
        ["node", "-e", script], cwd=ASSETS, check=False, text=True, capture_output=True
    )
    assert not result.returncode, result.stderr
    return json.loads(result.stdout)


def test_every_oral_sample_and_glucose_mass_stream(browser):
    with v.m.OUT.with_suffix(".csv").open() as stream:
        target = list(csv.reader(stream))[1:]
    for k, text in browser["oral"].items():
        actual = list(csv.reader(io.StringIO(text)))[1:]
        block = [r for r in target if r[0] == k]
        assert len(actual) == len(block) == 241
        assert all(r[1] == "false" for r in actual)
        np.testing.assert_allclose(
            np.array(actual)[:, 4:].astype(float),
            np.array(block)[:, 1:].astype(float),
            rtol=0,
            atol=1e-6,
        )


@pytest.mark.parametrize(
    "key,source", [("median", "delay_score"), ("external", "mixture_score")]
)
def test_all_late_errors_and_csv_identity(browser, key, source):
    truth = v.b.load(source)["scores"]
    for a, methods in truth.items():
        row = browser["forecast"][key][a]
        samples = list(csv.DictReader(io.StringIO(row["csv"])))
        assert len(samples) == 8 * len(methods)
        assert all(r["group"] == a for r in samples)
        for method, z in methods.items():
            score = row["scores"][method]
            assert score["mae"] == pytest.approx(z["mae"], abs=1e-6)
            assert score["errors"][5:] == pytest.approx(z["late"], abs=1e-6)
            held = [
                float(r["residual_mg_dl"])
                for r in samples
                if r["role"] == "later" and r["model"] == method
            ]
            assert held == pytest.approx(z["late"], abs=1e-6)
            if method == "hold":
                assert score["errors"][:4] == [None] * 4


def test_renal_collections_and_visit_scores(browser):
    original = v.b.load("clamp")["clamp"]["collection"]["predictions"]
    shape = v.b.load("shape")
    for k, methods in browser["renal"].items():
        groups = {m: original[m][k] for m in v.c.RULES}
        groups.update(
            graded=shape["fixed_t0"]["groups"][k],
            borrowed=shape["group_t0"]["groups"][k],
        )
        assert set(methods) == set(groups)
        for m, p in groups.items():
            rows = methods[m]
            assert rows["sums"] == pytest.approx(p["total_g"], abs=1e-6)
            for actual, target in zip(
                rows["windows"], [p["fasting"], *p["steps"]], strict=True
            ):
                for col, x in target.items():
                    assert actual[col] == pytest.approx(x, abs=1e-6)
    for name, z in browser["visits"].items():
        assert z["y"]["day14"] == shape["observed"]["day14"][name]
        for key, pred in z["pred"].items():
            mae = np.mean(np.abs(np.subtract(pred, z["y"]["day14"])))
            assert mae == pytest.approx(z["scores"][key]["mae"])
