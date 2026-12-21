"""Replaying isolated meals and testing an individual readout on a new pair."""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "src/human_worldmodel/studio3d/assets"
DOC = ROOT / "tools/evidence/meal_memory_results.json"


@pytest.mark.skipif(shutil.which("node") is None, reason="Node required")
def test_delayed_arrivals_personal_fits_and_reversible_replay():
    subprocess.run(
        [
            "node",
            "-e",
            r"""
const assert=require("node:assert/strict")
for(const f of process.argv.slice(1))require(f)
const M=HWMStudio.MealMemory, F=HWMStudio.FoodFilter
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,[a,b])
const rows=[
 [0,600,51,8,3,4,0,92,108,100],
 [201,401,30,10,15,3,25,86,122,87],
 [402,999,78,13,8,2,5,100,181,133],
 [603,805,55,16,17,4,0,95,144,123],
 [804,924,60,9,8,1,0,90,100,130],
 [1005,1125,47,1,0,0,7,91,121,147]
]
const txt=r=>"\ufeff"+[M.header,...r.map(x=>x.join(","))].join("\r\n")+"\r\n"
const episodes=M.parse(txt(rows))
const run=M.replay(episodes)
assert.deepEqual(run.slice(1).map(e=>e.index),[1,0,3,4,2,5])
assert.deepEqual(run.slice(1).map(e=>e.history),[0,0,2,2,1,5])
assert.deepEqual(run.slice(1).map(e=>e.levels.count),[0,0,1,2,3,4])
assert.deepEqual(run.slice(1).map(e=>e.pairs.count),[0,0,0,1,2,3])
const first=M.initial()
let latest=first
for(const i of [1,0,3,4,2,5]){
 const row=episodes[i]
 latest=M.observe(latest,row.meal,row.changes)
}
assert.deepEqual(M.weights(latest),run.at(-1).weights)
assert.equal(first.count,0)
const v=M.weights(first)
assert.deepEqual(v.population,v.adaptive)
assert.deepEqual(v.population,v.scale)
const reverse=episodes.reduce((fit,e)=>M.observe(fit,e.meal,e.changes),first)
for(const rule of ["scale","adaptive"]){
 M.weights(reverse)[rule].forEach((n,i)=>close(n,run.at(-1).weights[rule][i]))
}
// A measured response can affect future forecasts only on delivery.
for(const {index:i} of run.slice(1)){
 const other=rows.map(r=>r.slice())
 other[i][8]+=77
 const changed=M.replay(M.parse(txt(other)))
 const j=run.findIndex(s=>s.index===i)
 assert.deepEqual(changed.slice(0,j),run.slice(0,j))
 assert.notDeepEqual(changed[j].weights,run[j].weights)
 for(const p of changed.slice(1))if(rows[p.index][0]<rows[i][1]){
     assert.deepEqual(p.guess,run.find(s=>s.index===p.index).guess)
 }
}
// Reissue all forecasts against the fit from strictly prior labels.
const abs=(x)=>.5*(Math.abs(x[0])+Math.abs(x[1]))
const personal=[],pairs=[]
for(let i=0;i<episodes.length;i++){
 const r=episodes[i]
 const ready=episodes.filter(e=>e.available<=r.start)
 if(!ready.length)continue
 const fit=ready.reduce((f,e)=>M.observe(f,e.meal,e.changes),M.initial())
 const w=M.weights(fit).adaptive
 function error(e){
    const v=F.curve("macros",[{...e.meal,at:0,kind:"meal"}],120,w).values
    return [v[60]-e.changes[0],v[120]-e.changes[1]]
 }
 const a=error(r)
 personal.push(abs(a))
 if(i+1<episodes.length)pairs.push(abs(error(episodes[i+1]).map((e,j)=>e-a[j])))
}
for(const [key,err] of [["levels",personal],["pairs",pairs]]){
  close(run.at(-1)[key].errors.adaptive,err.reduce((s,x)=>s+x)/err.length)
}
const exact=rows.map(r=>r.slice())
exact[0][1]=201
exact[1][1]=402
assert.equal(M.replay(M.parse(txt(exact)))[2].history,1)
const invalid=[
 x=>x[1][0]=180,x=>x[1][1]=301,x=>x[1][2]=0,x=>x[1][3]=NaN,x=>x[1][4]=121,
 x=>x[1][5]=30,x=>x[1][6]=.5,x=>x[1][7]=10,x=>x[1][8]='=55+20',x=>x[1].push("name")
]
for(const edit of invalid){
 const x=rows.map(r=>r.slice())
 edit(x)
 assert.throws(()=>M.parse(txt(x)),e=>e instanceof RangeError&&e.row===3)
}
assert.throws(()=>M.parse("x".repeat(M.bytes+1)))
assert.throws(()=>M.parse(M.header))
assert.throws(()=>M.parse(txt(rows).replace("cg","bg")))
assert.throws(()=>M.parse(txt(Array(1001).fill(rows[0]))))
assert.throws(()=>M.observe(first,episodes[0].meal,[1]))
assert.throws(()=>M.observe(first,episodes[0].meal,[1,NaN]))
assert.deepEqual(M.replay(episodes),run)
""",
            *(
                str(ASSETS / ("hwm_" + key + ".js"))
                for key in (
                    "dynamics",
                    "food_filter_data",
                    "food_filter",
                    "meal_memory",
                )
            ),
        ],
        check=True,
    )


def test_consistent_tables_without_personal_records():
    doc = json.loads(DOC.read_bytes())
    assert doc["protocol"] == "adfb5946fddcc5b4b69bba1b9ebd90151bfc15c6"
    for name, people, visits in [("brno", 51, 56), ("duke", 9, 9)]:
        cohort = doc[name]
        assert (
            cohort["after3"]["people"] == people
            and cohort["after3"]["trials"] == visits
        )
        assert cohort["levels"]["trials"] == cohort["meals"] - cohort["records"]
        for setting in ["after3", "after6", "levels", "pairs"]:
            scores = cohort[setting]
            rows = scores["metrics"]
            for entries in rows.values():
                assert entries["mae"] == pytest.approx(
                    (entries["at60"] + entries["at120"]) / 2, abs=2e-10
                )
            if setting != "levels":
                assert rows["mean"]["mae"] == rows["zero"]["mae"]
            for method, others in scores["minus"].items():
                for comp, item in others.items():
                    a = item["mae"]
                    assert a["people"] == scores["people"]
                    assert a["delta"] == pytest.approx(
                        rows[method]["mae"] - rows[comp]["mae"], abs=2e-10
                    )
                    if comp == "other_" + method:
                        assert (
                            rows["postHocEnsemble_" + method]["mae"]
                            <= rows[comp]["mae"]
                        )


@pytest.fixture
def science():
    np = pytest.importorskip("numpy")
    from tools.evidence import meal_memory_verify as v

    m = v.m
    rng = np.random.default_rng(442122)
    w = m.frozen()
    data = []
    for subject in [3, 1, 3, 2, 4, 5, 6, 7, 1]:
        count = int(rng.integers(8, 14))
        food = rng.uniform([10, 0, 1, 0], [120, 30, 50, 9], (count, 4))
        episodes = m.f.design(food, "macros", m.TIMES) @ (w + 0.1 * subject)
        data.append(m.recording(subject, food, episodes + rng.normal(0, 8, (count, 2))))
    return v, w, data, np


@pytest.mark.skipif(shutil.which("node") is None, reason="Node required")
def test_node_filters_separate_sessions_and_enumerate_all_other_people(science):
    v, w, d, np = science
    report = v.study.cohort(d, w)
    assert report["after3"]["people"] == 7 and report["after3"]["trials"] == 9
    n, diff = v.verify(d, report)
    assert diff < 1e-9 and n == sum(len(r) - 1 for r in d)
    reordered = v.study.cohort(d[::-1], w)
    for k, value in report["after3"]["metrics"].items():
        for metric, score in value.items():
            assert score == pytest.approx(
                reordered["after3"]["metrics"][k][metric], abs=1e-10
            )
    assert np.isfinite(diff)


def test_guard_no_donations_from_replicate_sessions(science):
    v, w, d, np = science
    original = list(v.study.cross_person(d, w, 3))
    z = d.copy()
    y = d[2].y.copy()
    y[:3] += 100
    z[2] = v.replace(d[2], y=y)
    changed = list(v.study.cross_person(z, w, 3))
    assert d[2].person == d[0].person
    np.testing.assert_array_equal(
        original[0][1]["other_adaptive"], changed[0][1]["other_adaptive"]
    )
    assert not np.allclose(
        original[1][1]["other_adaptive"], changed[1][1]["other_adaptive"]
    )
    np.testing.assert_array_equal(original[1][1]["adaptive"], changed[1][1]["adaptive"])
    assert not np.allclose(original[2][1]["adaptive"], changed[2][1]["adaptive"])
    with pytest.raises(ValueError):
        list(v.study.cross_person(d[:4], w, 3))


def test_exact_fit_fixed_zero_and_checksums(science, tmp_path):
    v, w, data, np = science
    m = v.m
    log = data[0]
    initial = m.refit(log.x, log.x @ w, w)
    np.testing.assert_array_equal(initial, w)
    np.testing.assert_array_equal(m.refit(log.x[:0], log.y[:0], w), w)
    with pytest.raises(ValueError):
        m.refit(log.x, log.y, w, "free")
    with pytest.raises(ValueError):
        m.refit(log.x, np.full_like(log.y, np.nan), w)
    with pytest.raises(ValueError):
        m.predict(log, len(log) - 1, w)
    with pytest.raises(ValueError):
        m.learn(log, 0, w)
    other = tmp_path / "test"
    other.write_text("{}")
    with pytest.raises(ValueError):
        m.frozen(other)
    result = json.loads(DOC.read_text())
    assert v.study.browser(result) == v.study.ASSET.read_text()
    assert v.study.plot.render(result) == v.study.plot.PLOT.read_text()
