"""Local learning on numeric meal diaries. All examples are synthetic."""

import io
import json
import os
from dataclasses import replace

import pytest

np = pytest.importorskip("numpy")
from human_worldmodel.learning import meal_training as t
from human_worldmodel.learning.passage import MealWorld, Portion, SensorModel


@pytest.fixture(scope="module")
def data():
    return list(t.sample())


@pytest.fixture(scope="module")
def fitted(data):
    return t.train(reversed(data))


def test_roundtrip_and_balanced_report(data, fitted):
    m, r = fitted
    assert len(data) == 80 and r.source == "synthetic"
    assert r.people == r.folds == r.scored_people == 8
    assert r.split == "person" and r.embargoed == 0 and not r.rank_warning
    assert r.meals == r.scored_meals == r.complete_hours == 80
    assert r.full_score == pytest.approx(0.07876122308, abs=1e-9)
    assert r.frequency_score == pytest.approx(0.12966411565, abs=1e-9)
    assert 0 < r.predicted_by_60 < 1 and r.observed_by_60 == pytest.approx(73 / 80)
    assert SensorModel.loads(m.dumps()) == m
    assert set(json.loads(m.dumps())) == {"source", "format", "second", "weights"}
    assert not hasattr(r, "person")
    assert len(m.dumps()) < 4096 and "response" not in repr(data[0])
    rows = io.StringIO()
    t.write_csv(rows, data)
    rows.seek(0)
    assert list(t.read_csv(rows)) == data


def test_missing_bins_small_offsets_and_partial_future(data):
    a = data[0]
    b = replace(
        a,
        intake=Portion(1e-7, 120, 11, 0, 1e-8),
        history=(None,) * 6 + a.history[6:],
        response=(None,) * 4 + a.response[4:],
    )
    io_data = io.StringIO()
    t.write_csv(io_data, [b])
    io_data.seek(0)
    assert list(t.read_csv(io_data)) == [b]
    partial = replace(data[1], response=data[1].response[:20] + (None,) * 4)
    m, r = t.train([b, partial, *data[2:20]])
    assert r.scored_meals == 19 and r.complete_hours == 19 and r.meals == 20
    assert r.rank_warning and r.scored_people == 2
    assert np.isfinite(m.second).all()
    for options in (
        {"response": (None,) * 5 + a.response[5:]},
        {"history": a.history[:-1] + (None,)},
        {"response": (401,) * 24},
        {"intake": Portion(5, 20, 40)},
        {"intake": Portion(0, 10, 9)},
        {"start": 1},
        {"person": 2**31},
    ):
        with pytest.raises(ValueError):
            replace(a, **options)


def test_fold_split_guards_future_and_unseen_people(data):
    series = t._Series.assemble(data[:20])
    for take, test in t._folds(series):
        assert not set(series.people[take]).intersection(series.people[test])
        before, _ = t._fit(series, take)
        series.delta[test] += 10
        after, _ = t._fit(series, take)
        assert before == after
        series.delta[test] -= 10
    sparse = [replace(e, person=3, start=i * 120) for i, e in enumerate(data[:8])]
    forward = t._Series.assemble(sparse)
    ((take, test),) = t._folds(forward)
    assert take.sum() == 5 and test.sum() == 2
    assert max(forward.times[take]) + 120 == min(forward.times[test]) - 120
    model, r = t.train(sparse)
    assert r.scored_meals == 2 and r.split == "forward" and r.embargoed == 1
    assert r.rank_warning and model == t._fit(forward, np.ones(8, bool))[0]
    with pytest.raises(ValueError, match="embargo"):
        t.train(sparse[:2])
    with pytest.raises(ValueError, match="time split"):
        t.train(sparse[:1])
    with pytest.raises(ValueError, match="both sides"):
        t.train(
            [
                replace(sparse[0], person=1),
                replace(sparse[1], response=(None,) + sparse[1].response[1:]),
            ]
        )
    many = t._Series.assemble([replace(e, person=i) for i, e in enumerate(data)])
    folds = list(t._folds(many))
    assert len(folds) == 10 and np.all(np.sum([f[1] for f in folds], axis=0) == 1)


def test_incompatible_groups_and_duplicates(data):
    with pytest.raises(ValueError, match="one source"):
        t.train([])
    with pytest.raises(ValueError, match="one source"):
        t.train([replace(data[0], source="local"), data[1]])
    for gap in [0, 5, 115]:
        with pytest.raises(ValueError, match="duplicate"):
            t.train([data[0], replace(data[1], start=data[0].start + gap)])


def test_model_is_active_on_all_continuations(fitted):
    m, _ = fitted
    prior = MealWorld((100.0,) * 24, 480, (Portion(0, 40, 80),))
    learner = replace(prior, model=SensorModel.loads(m.dumps()))
    assert learner.forecast().expected != prior.forecast().expected
    obs = learner.observe(5, 99).observe(10, 101)
    b = obs.fork((Portion(0, 10, 20),))
    assert b.model == obs.model == m and b.observed == (99, 101)
    assert b.forecast().expected != obs.forecast().expected
    assert b.rollout([0] * 10).generated == b.forecast().expected

    def change(frame):
        if frame.minute == 15:
            return [Portion(0, 15, 30)]

    route = obs.rollout([0] * 10, change)
    assert route.generated[0] == pytest.approx(obs.forecast().expected[0])
    assert route.changed == (15,) and route.generated[-1] != obs.forecast().expected[-1]
    with pytest.raises(ValueError, match="checked"):
        replace(prior, model=json.loads(m.dumps()))


def test_private_schema_is_closed(data):
    original = io.StringIO()
    t.write_csv(original, data[:1])
    header, values = original.getvalue().splitlines()
    for record in [
        header + ",private\n" + values + ",private",
        header + "\n" + values + ",private",
        header + "\n" + values.replace("synthetic", "private"),
        header + "\n" + values.replace("synthetic,1,", "local,private,"),
        header + "\n" + values.rsplit(",", 1)[0] + ",private",
        header + "\n" + values.rsplit(",", 1)[0] + ",NaN",
    ]:
        with pytest.raises(ValueError) as exc:
            list(t.read_csv(io.StringIO(record)))
        assert "private" not in str(exc.value)


def test_invalid_model_file(fitted):
    m, _ = fitted
    good = json.loads(m.dumps())
    for invalid in [
        {"format": "other"},
        {"source": "brno"},
        {"extra": 17},
        {"weights": [46] * 21},
        {"weights": [False] * 21},
        {"weights": []},
        {"weights": [1e200] * 21},
        {"weights": [float("nan")] * 21},
        {"second": np.zeros((12, 12)).tolist()},
        {"second": (np.eye(12) * 1e-9).tolist()},
        {"second": (np.eye(12) * 1e10).tolist()},
        {"second": (np.eye(12) + np.eye(12, k=1)).tolist()},
        {"second": [[2] * 11] * 11},
    ]:
        with pytest.raises(ValueError):
            SensorModel.loads(json.dumps(good | invalid))
    for text in [
        "{}",
        "null",
        "[]",
        "0",
        m.dumps() + " " * 32768,
        "[" * 1800 + "]" * 1800,
    ]:
        with pytest.raises(ValueError):
            SensorModel.loads(text)


def test_cli_exclusive_synthetic_template_and_fit(tmp_path, capsys, fitted):
    files = [
        tmp_path / x
        for x in (
            "demo.hwm-episodes.csv",
            "demo.hwm-model.json",
            "demo.hwm-report.json",
        )
    ]
    raw, out, report = map(str, files)
    t.main(["sample", raw])
    for args in [
        ["sample", raw],
        ["fit", raw, out, "--report", out],
        ["fit", raw, out, "--report", raw],
        ["fit", raw, out, "--report", str(tmp_path / "missing" / "report.json")],
    ]:
        with pytest.raises(SystemExit):
            t.main(args)
    assert not files[1].exists()
    t.main(["fit", raw, out, "--report", report])
    snap, metrics = fitted
    assert SensorModel.loads(files[1].read_text()) == snap
    assert files[2].read_text().strip() == metrics.dumps()
    assert "Research only" in capsys.readouterr().out
    if os.name == "posix":
        for path in files:
            assert path.stat().st_mode & 0o077 == 0
    with pytest.raises(SystemExit):
        t.main(["fit", raw, out])
    assert files[1].read_text().strip() == snap.dumps()


def test_browser_training_example_is_synthetic_only():
    from tools.evidence import meal_template

    assert meal_template.DEST.read_text(encoding="utf-8") == meal_template.render()


def test_second_runtime_training_on_held_out_people_and_time(data):
    import shutil
    import subprocess
    from pathlib import Path

    if shutil.which("node") is None:
        pytest.skip("Node is optional")
    program = Path(__file__).resolve().parents[1] / "tools/evidence/meal_parity.cjs"
    missing = replace(
        data[0],
        history=(None,) * 5 + data[0].history[5:],
        response=(None,) * 2 + data[0].response[2:],
        intake=Portion(3.2, 12.5, 37.1, 11, 2),
    )
    for examples in [
        [missing, *data[1:]],
        [replace(e, start=j * 120, source="local") for j, e in enumerate(data[:10])],
        [replace(e, person=j) for j, e in enumerate(data)],
    ]:
        out = io.StringIO()
        t.write_csv(out, examples)
        model, report = t.train(examples)
        other = json.loads(
            subprocess.run(
                ["node", program],
                input=out.getvalue(),
                text=True,
                capture_output=True,
                check=True,
                timeout=20,
            ).stdout
        )
        assert other["report"] == pytest.approx(json.loads(report.dumps()), abs=1e-12)
        ref = SensorModel.loads(json.dumps(other["model"]))
        assert ref.source == model.source
        np.testing.assert_allclose(ref.weights, model.weights, atol=1e-10, rtol=0)
        np.testing.assert_allclose(ref.second, model.second, atol=1e-9, rtol=0)


def test_browser_import_schema_privacy_and_cancel(fitted):
    import shutil
    import subprocess

    from tools.evidence import meal_template

    if shutil.which("node") is None:
        pytest.skip("Node is optional")
    program = """
    'use strict';
    globalThis.HWMStudio={};
    for(const k of ['intake_data','intake_model','passage_data','passage','passage_training','meal_sample']){
        require('./hwm_'+k);
    }
    const assert=require('node:assert/strict');
    const {Passage:P,PassageTrainer:T,MealSample:csv}=HWMStudio;
    const raw=require('node:fs').readFileSync(0,'utf8');
    const m=P.local(raw);
    assert.ok(Object.isFrozen(m.weights)&&Object.isFrozen(m.second[0]));
    assert.throws(()=>{m.weights[0]=0;});
    const a=[{at:0,minutes:40,grams:[80,0,0]}];
    const run=model=>P.compute(Array(24).fill(100),480,a,[102,104,110],"full",model);
    const ref=run().visit();
    assert.ok(Math.abs(run(m).mu[12]-136.53737977)<1e-8);
    assert.deepEqual(run().visit(),ref);
    assert.throws(()=>run({...m}));
    for (const invalid of [
        {subject:'private'},{format:'test'},{source:'unknown'},{second:[[42]]},
        {weights:[...m.weights,false]},{weights:Array(21).fill(50)},
        {second:m.second.map((r,i)=>r.map((v,j)=>i===0&&j===1?v+1:v))},
        {second:m.second.map((r,i)=>r.map((v,j)=>i===j?1e-9:0))},
        {second:m.second.map(r=>r.map(()=>0))},
    ])assert.throws(()=>P.local(JSON.stringify({...m,...invalid})));
    assert.throws(()=>P.local(raw+' '.repeat(32768)));
    async function check(){
      const [h,row,other]=csv.split('\\n');
      const only=[h,row].join('\\n');
      for(const bad of [
        only,only+'\\n'+row,only+'\\n'+other.replace('synthetic','local'),
        csv.replace('person','private'),csv.replace('synthetic,1','local,private'),
        csv.replace('synthetic,1','synthetic,3.1'),csv.replace('synthetic,1,480','synthetic,1,481'),
        csv.replace('synthetic,1,480,0','synthetic,1,480,5'),csv.replace('synthetic,1,480,0','synthetic,1,480,NaN'),
        'x'.repeat(T.maxBytes+1),only+'\\n'.repeat(T.maxRows+1),
      ])await assert.rejects(()=>T.train(bad),e=>e instanceof RangeError&&!e.message.includes('private'));
      const controller=new AbortController();
      await assert.rejects(()=>T.train(csv,{signal:controller.signal,progress:q=>{if(q>.1)controller.abort();}}),{name:'AbortError'});
    }
    check().catch(e=>{console.error(e);process.exitCode=1;});
    """
    subprocess.run(
        ["node", "-e", program],
        cwd=meal_template.DEST.parent,
        input=fitted[0].dumps(),
        text=True,
        check=True,
        timeout=20,
    )
