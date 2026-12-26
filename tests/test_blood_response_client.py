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
