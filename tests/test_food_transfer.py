"""Pure browser tests and synthetic checks of the dual food-person exclusion."""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "src/human_worldmodel/studio3d/assets"
EVIDENCE = ROOT / "tools/evidence"


@pytest.mark.skipif(shutil.which("node") is None, reason="Node required")
def test_arbitrary_meals_stream_fork_resume_and_split():
    subprocess.run(
        [
            "node",
            "-e",
            r"""
const assert=require("node:assert/strict")
for(const path of process.argv.slice(1))require(path)
const F=HWMStudio.FoodFilter, data=HWMStudio.FoodFilterData
const a=Object.freeze({kind:"meal",at:6,duration:48,amount:32,fat:3.61,protein:10.45,fiber:4.23,sugars:11.67,index:31})
const b={...a,at:19,duration:0,amount:57,fat:22,protein:4.4,fiber:5,sugars:18,index:73}
const c={...b,at:71,duration:1}
const cut=(portion,event)=>{
 const x={...event}
 for (const k of ["amount","sugars","fiber","protein","fat"])x[k]*=portion
 return x
}
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,[x,y])
assert.deepEqual(Object.keys(data.weights).sort(),["available","index","label","macros","total"])
for(const [key,w] of Object.entries(data.weights)){
 const curve=(meals,n=200)=>F.curve(key,meals,n)
 const {values:ab}=curve([a,b])
 const {values:abc}=curve([a,b,c])
 const {values:single}=curve([a])
 const {values:rest}=curve([b])
 assert.deepEqual(curve([]).values,new Array(201).fill(0))
 assert.deepEqual(ab.slice(0,72),abc.slice(0,72))
 assert.deepEqual(single.slice(0,b.at+1),ab.slice(0,b.at+1))
 assert.deepEqual(curve([{...a,at:0}],194).values,single.slice(6))
 assert.deepEqual(curve([b,a]).values,ab)
 const split=curve([cut(.37,a),cut(.63,a),cut(.2,b),cut(.8,b)]).values
 let state=F.frame(key)
 const u=F.schedule(key,[a,b])
 for(let t=0;t<=200;t++){
    close(ab[t],single[t]+rest[t])
    close(ab[t],split[t])
    close(ab[t],F.predict(F.basis(state),w))
    state=F.step(state,u(t))
 }
 for(const t of [0,5,6,17,26,54,66,178,200]){
   const first=curve([a,b],t)
   const checkpoint=JSON.parse(JSON.stringify(first.state))
   const next=F.curve(key,[a,b,c],200,w,checkpoint)
   const other=F.curve(key,[a,b],200,w,checkpoint)
   // c is a single minute. Adding it after that minute has passed
   // cannot rewrite the checkpoint. Rewind to 71 to change the past.
   assert.deepEqual(next.values,(t<=c.at?abc:ab).slice(t))
   assert.deepEqual(other.values,ab.slice(t))
   assert.deepEqual(checkpoint,first.state)
 }
 // Each unit pulse peaks exactly at the chosen delay and decays.
 for(const [j,tau] of [20,50,105].entries()){
   const weights=w.map((_,i)=>+(i===j))
   const v=F.curve(key,[{...a,at:0,duration:1}],1440,weights).values
   assert.equal(v.indexOf(Math.max(...v)),tau)
   close(v[tau],F.features(key,a)[0])
   assert.ok(Math.abs(v.at(-1))<1e-7)
 }
}
assert.deepEqual(F.features("total",{amount:25}),[.5])
assert.deepEqual(F.features("available",{amount:26,fiber:1}),[.5])
assert.throws(()=>F.features("label",{...a,sugars:undefined}))
assert.throws(()=>F.features("label",{...a,sugars:32}))
assert.throws(()=>F.features("macros",{...a,protein:NaN}))
assert.throws(()=>F.features("index",{...a,index:undefined,gi:.7}))
assert.throws(()=>F.features("index",{...a,index:101}))
assert.throws(()=>F.features("constructor",a))
assert.throws(()=>F.curve("label",[{...a,at:.2}],20))
assert.throws(()=>F.curve("label",[{...a,kind:"water"}],20))
assert.throws(()=>F.curve("label",[{...a,duration:121}],20))
assert.throws(()=>F.curve("label",[a],-1))
assert.throws(()=>F.curve("label",[a],60,[0,1,2]))
assert.throws(()=>F.curve("label",[a],60,undefined,F.frame("available")))
assert.throws(()=>F.step(F.frame("label"),[0,1,2,3,NaN]))
assert.throws(()=>F.basis({...F.frame("total"),cells:new Array(9)}))
assert.throws(()=>F.basis({...F.frame("index"),minute:NaN}))
""",
            *(
                str(ASSETS / p)
                for p in (
                    "hwm_dynamics.js",
                    "hwm_food_filter.js",
                    "hwm_food_filter_data.js",
                )
            ),
        ],
        check=True,
    )


def test_aggregate_matches_planned_contrasts_and_other_release():
    reference = json.loads((EVIDENCE / "meal_repeats_results.json").read_text())[
        "results"
    ]
    doc = json.loads((EVIDENCE / "food_transfer_results.json").read_text())
    assert doc["protocol"] == "6319befb5dbff65dd2495b682d9b1a95be314a7a"
    assert len(doc["remove"]) == 7
    assert doc["wu"]["pairs"] == doc["familiar"]["pairs"] == 278
    assert doc["wu"]["people"] == 36
    assert doc["hall"]["pairs"] == 24
    assert doc["duke"]["meals"] == 150
    assert not {"index", "label", "gru"} & set(doc["duke"]["metrics"])
    assert not {"index", "known"} & set(doc["hall"]["metrics"])
    for k in ("wu", "familiar", "first", "average", "hall"):
        table = doc[k]["metrics"]
        assert (
            table["zero"]["mae"]
            == table["mean"]["mae"]
            == doc[k]["observedAbsoluteGap"]
        )
        for name, row in table.items():
            assert row["mae"] == pytest.approx(sum(row["byMinute"]) / 8, abs=2e-10)
            if name != "available":
                assert doc[k]["minusAvailable"][name]["delta"] == pytest.approx(
                    row["mae"] - table["available"]["mae"], abs=2e-10
                )
    assert (
        doc["wu"]["metrics"]["known"]["byMinute"]
        == reference["wu"]["metrics"]["mean"]["byMinute"]
    )
    m = doc["postHocMatched"]
    groups = m["includedTestFoods"]
    assert [groups[str(n)]["subsets"] for n in range(3)] == [1, 10, 10]
    assert groups["0"]["labelMinusAvailable"] == doc["wu"]["minusAvailable"]["label"]
    assert m["noSharedMinusBothShared"]["delta"] == pytest.approx(
        groups["0"]["labelMinusAvailable"]["delta"]
        - groups["2"]["labelMinusAvailable"]["delta"]
    )


@pytest.fixture()
def science():
    np = pytest.importorskip("numpy")
    pytest.importorskip("scipy")
    from tools.evidence import food_transfer_verify as v

    food = np.array(
        [
            [40, 0, 3, 6, 4, 50],
            [52, 10, 12, 0, 50, 70],
            [48, 8, 8, 13, 22, 25],
            [51, 3, 14, 1, 10, 60],
            [61, 17, 17, 2, 8, 43],
        ],
        dtype=float,
    )
    y = np.random.default_rng(31).normal(22, 7, (8, 5, 2, 8))
    y[0, 3] = np.nan
    y[0, 1, 0] = np.nan
    y[1, 4, 1] = np.nan
    y[2, :3] = np.nan
    y[-1, :, 0] = np.nan
    return np, v, food, y


def test_blind_perturbation_balanced_weights_and_independent_objective(science):
    np, v, food, y = science
    f, s = v.f, v.study
    a = f.aggregate(y, 0, (1, 4))
    assert a.mass[1] == a.mass[4] == 0
    assert a.mass.sum() == pytest.approx(1)
    assert a.mass[3] == pytest.approx((6 / 3 + 1) / 7)
    assert a.mass[0] == pytest.approx((6 / 3) / 7)
    assert np.isnan(a.by_food[[1, 4]]).all()
    assert np.isfinite(a.average).all()
    with pytest.raises(ValueError):
        f.aggregate(y, 0, tuple(range(len(food))))
    for familiar in (False, True):
        tests = list(s.pairs(y, food, {}, familiar=familiar))
        assert len(tests) == 3 + 6 + 1 + 4 * 10
        assert v.independent(y, food, tests, familiar) < 1e-9
        for case in tests:
            assert np.array_equal(case.outcomes, y[case.person, list(case.foods)])
    matched = s.matched(y, food)
    assert v.verify_matched(y, food, matched) < 1e-9
    assert matched["includedTestFoods"]["0"]["label"] == pytest.approx(
        s.scores(list(s.pairs(y, food, {})))["metrics"]["label"]["mae"]
    )


def test_food_order_and_repeated_meal_labels(science):
    np, v, food, y = science
    f, s = v.f, v.study
    original = list(s.pairs(y, food, {}))
    expected = s.scores(original)
    reverse = s.scores(list(s.pairs(y[:, ::-1], food[::-1], {})))
    first = s.scores(original, 0)
    swapped = s.scores(list(s.pairs(y[:, :, ::-1], food, {})))
    for name, entry in expected["metrics"].items():
        for key, values in entry.items():
            np.testing.assert_allclose(values, reverse["metrics"][name][key], atol=1e-9)
            np.testing.assert_allclose(
                first["metrics"][name][key], swapped["metrics"][name][key], atol=1e-9
            )
    for k in f.DIM:
        feat = f.features(food, k)
        scaled = food.copy()
        scaled[:, :5] *= 0.34
        np.testing.assert_allclose(0.34 * feat, f.features(scaled, k), atol=1e-14)
        np.testing.assert_allclose(0, f.design(food, k, [-15, -1, 0]))
        with pytest.raises(ValueError):
            f.features([[30, 1, 2, 1, 30, 70]], k)
    with pytest.raises(ValueError):
        f.features(food[:, :4], "label")
    with pytest.raises(ValueError):
        f.features([[30, 1, 2, 1, 16, 102]], "index")


@pytest.mark.skipif(shutil.which("node") is None, reason="Node required")
def test_synthetic_convolution_and_js_regression(science, tmp_path):
    _, v, food, y = science
    f, s = v.f, v.study
    fits = f.fit(f.aggregate(y), f.grid(food))
    assert v.schedules(fits) < 1e-8
    tests = list(s.pairs(y, food, {}))
    diff, count = v.audit_pairs(tests, food, s.scores(tests))
    assert diff < 1e-9 and count == len(tests) * 2 * 5
    f.check_assets()
    (tmp_path / "hwm_dynamics.js").write_text("changed")
    with pytest.raises(ValueError, match="frozen"):
        f.check_assets(tmp_path)
    with pytest.raises(ValueError, match="Clipped"):
        s.fixed.frozen([[151, 1, 3, 1]])


def test_rebuild_without_people(science):
    _, v, _, _ = science
    s = v.study
    d = json.loads(s.OUT.read_bytes())
    assert s.ASSET.read_text() == s.browser(d)
    assert s.plot.PLOT.read_text() == s.plot.render(d)
