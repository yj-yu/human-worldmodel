"""Check local refitting, projection and the distinct study and example exports."""

import json
import shutil
import subprocess

import pytest

from tools.evidence import humet_observer_assets as assets


def test_released_inputs_are_cross_products_and_group_statistics():
    assert assets.DEST.read_text() == assets.render()
    data = assets.stored()
    assert data["people"] == 15 and data["rows"] == 90
    for item in data["learners"].values():
        assert set(item) == {"xx", "xy", "weights"}
        assert len(item["weights"]) == 6
        assert len(item["xx"]) == len(item["xy"]) == 2
    assert len(data["evaluation"]) == 4
    for cohort in data["evaluation"].values():
        assert all(rec["n"] >= 5 for rec in cohort.values())


def run_node(script, source=None):
    if not shutil.which("node"):
        pytest.skip("Node required")
    prefix = """
    const assert=require('node:assert/strict');
    for(const file of ['data','','scene'])require('./hwm_observer'+(file?'_'+file:'')+'.js');
    const o=globalThis.HWMStudio.Observer, scene=globalThis.HWMStudio.ObserverScene;
    const read=()=>JSON.parse(require("fs").readFileSync(0,"utf8"));
    """
    value = subprocess.run(
        ["node", "-e", prefix + script],
        check=True,
        cwd=assets.DEST.parent,
        input=json.dumps(source),
        text=True,
        capture_output=True,
        timeout=20,
    )
    return json.loads(value.stdout or "null")


def test_bounded_lab_language_and_inverse_projection():
    run_node("""
    const base=o.defaults();
    const q=o.request('두 끼 비교 점심 식전 혈당 89, 한시간 뒤 혈당 145 mg/dL, 인슐린 33.4 µIU/mL, 저녁 혈당 117');
    assert.deepEqual(o.parse(q.input).rows,[[89,11,145,33.4],[95,14,117,64]]);
    assert.deepEqual(o.parse('dinner before glucose 100, after one hour insulin 50 mU/L').rows[1],[100,14,116,50]);
    for(const bad of ['','점심','점심 식전','저녁 인슐린','점심 혈당 91 mmol/L','dinner glucose 111 mg',
        '혈당 123','저녁 인슐린 2 인슐린 4','점심 물 30','저녁 혈당 -5','점심 혈당 201','lunch insulin 2e3','lunch insulin 55.9uIU/mL junk'])assert(o.parse(bad,base).error,bad);
    assert.deepEqual(base,o.defaults());
    assert.equal(o.request('두 끼를 먹고 10분 걷기'),null);
    assert(o.request('검사값 보정 실측 평가').evaluation);
    let count=0;
    for(const [w,h] of [[750,330],[289,225],[600,220]])for(let k=0;k<96;k++){
        const map=scene.projection(w,h,{yaw:k*.18,pitch:.22+k%5*.16});
        for(let i=0;i<20;i++){
            const x=Math.sin(9*i+.23*k), y=Math.cos(i-k*.21);
            const [u,v]=map.inverse(...map.forward(x,y));assert(Math.max(Math.abs(x-u),Math.abs(y-v))<1e-10);count++;
        }
    }
    assert.equal(count,5760);
    assert.throws(()=>o.train("trajectory",0));
    assert.throws(()=>o.issue(o.train("hourly"),[110,8,140,20,105,7]));
    assert.throws(()=>o.archive("trajectory","__proto__","lunch_breakfast"));
    const a=o.archive("trajectory","High Pro","dinner_lunch");
    const score=o.resultsCSV(a);
    assert.equal(score.trim().split("\\n").length,15);
    assert(score.includes("2.23473074")&&!score.includes("hypothetical"));
    const v=o.compare(o.train("trajectory"),o.defaults());
    const csv=o.csv(v);
    assert.equal(csv.trim().split("\\n").length,17);
    assert(!csv.includes("Warwick")&&csv.includes("hypothetical"));
    for(const k of o.methods)for(const dose of o.doses){
      const result=o.compare(o.train(k,dose),base);
      for(const side of [0,1]) for(const j of [0,1]){
        const z=scene.surface(result,side,j);
        for(const key of ['replace','correct']){
          const y=z.sample(key,(base[side][2]-125)/75,(base[side][3]-65)/65);
          assert(Math.abs(y-result.gap[key][j])<1e-9);
          assert(Math.abs(y)<=z.range+1e-9);
        }
      }
    }
    """)


def test_refitted_observer_matches_all_python_models_and_assays():
    np = pytest.importorskip("numpy")
    from tools.evidence import humet_observer as o

    samples = np.random.default_rng(10021).uniform(
        [50, 0, 50, 0], [200, 130, 200, 130], size=(45, 4)
    )
    result = run_node(
        """
    const rows=read();
    const res=o.methods.flatMap(method=>o.doses.map(penalty=>{
       const model=o.train(method,penalty);
       return {method,penalty,rows:rows.map(x=>o.issue(model,x).outputs)};
    }));
    console.log(JSON.stringify(res))
    """,
        samples.tolist(),
    )
    frozen = o.load()
    products = assets.stored()["learners"]
    assert len(result) == 12
    for record in result:
        key = record["method"]
        params = products[key]
        k = np.linalg.solve(
            np.array(params["xx"]) + record["penalty"] * np.eye(2), params["xy"]
        )
        if record["penalty"] == 1:
            np.testing.assert_allclose(k, frozen[key].correction, rtol=0, atol=1e-9)
        model = o.Observer(frozen[key].weights, k, frozen[key].lactate)
        check = model.issue(samples.reshape(len(samples), 2, 2))
        for policy in o.POLICIES:
            for field, expected in [
                ("raw", check.raw(policy)),
                ("final", check.final(policy)),
                ("terms", check.terms[policy]),
            ]:
                actual = np.array([r[policy][field] for r in record["rows"]])
                np.testing.assert_allclose(actual, expected, rtol=0, atol=1e-9)
