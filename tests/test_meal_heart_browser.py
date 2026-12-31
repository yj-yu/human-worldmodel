"""Cross-runtime checks on synthetic sensor input only."""

from __future__ import annotations

import json
import shutil
import subprocess

import pytest

from tools.evidence import meal_innovation_assets as data


def browser(code, rows=None):
    node = shutil.which("node")
    if node is None:
        pytest.skip("browser parity needs Node")
    path = data.TARGET.parent
    source = """
    globalThis.HWMStudio = {};
    for (const name of ['meal_heart_data','meal_heart']) require('./hwm_'+name+'.js');
    const M = HWMStudio.MealHeart;
    const input = JSON.parse(require('node:fs').readFileSync(0,'utf8'));
    const assert = require('node:assert/strict');
    """
    return subprocess.run(
        [node, "-e", source + code],
        cwd=path,
        input=json.dumps(rows),
        capture_output=True,
        check=True,
        text=True,
    ).stdout


def test_bundled_fits_match_source_report():
    assert data.render() == data.TARGET.read_text(encoding="utf-8")


def test_strict_record_summaries_are_minute_weighted_and_deny_extra_columns():
    browser(r"""
    const point=(i,x)=>i+','+x;
    const window=(start,x,n)=>Array.from({length:n},(_,i)=>point(start+i,x+i));
    const make=(...rows)=>['minute,bpm',...rows].join('\r\n');
    const pre=window(-10,70,10);
    const file=make(...pre,...window(20,83,7),...window(50,90,6),...window(81,60,9),
                  ...window(110,70,10),...Array(500).fill('22,85'),'19,132','30,110');
    const v=M.parse(file);
    assert.deepEqual(v.counts,[10,7,6,9,10]);
    assert.deepEqual(v.values,[74.5,86,null,64,74.5]);
    assert.deepEqual(M.parse('\uFEFFminute,bpm\n'+pre.reverse().join('\n')).values,[74.5,null,null,null,null]);
    for (const s of ['','minute,bpm','time,bpm\n12,76',make(...pre.slice(1)),
        ...['120,78','-16,74','22,29.9','25.5,60','20,220.1','20,87,17','20,=42+42','20,NaN'].map(v=>make(...pre,v))])
        assert.throws(()=>M.parse(s));
    """)


def test_prompt_order_and_future_leakage():
    browser(r"""
    const a={minute:480,baseline:74,kcal:448,readings:[86]};
    assert.deepEqual(M.request('식후 맥박 보정 08:00 448 kcal 74 bpm 86').input,a);
    assert.deepEqual(M.request('Post-meal pulse update 8:00 448 74 86').input,a);
    assert.deepEqual(M.request('식후 심박수 보정'),{});
    assert.equal(M.request('초코파이 두 개 먹고 식후 혈류'),null);
    for(const tail of ['04:59 448 74','5:60 448 68','11:00 712 70','7:00 448 60 28',
      '08:00 449 73','08:30 608','8:00 268 80 81 82 83 84','8:00 448 7e1'])
        assert.ok(M.request('아침 맥박 보정 '+tail).invalid);
    const f=M.forecast(a);
    const out=M.csv(f);
    assert.match(out,/08:00,448,74,30,86,,,60,/);
    assert.equal(out.trim().split('\n').length,4);
    assert.equal(f.k,1);
    assert.equal(f.bands.updated.length,3);
    assert.equal(M.forecast({...a,readings:[]}).bands.ridge[0],null);
    assert.deepEqual(M.forecast({...a,later:[101,102,103]}),f);
    for(const readings of [null,[undefined],['70'],new Array(1),[99,82,null],[85,86,87,87]])
        assert.throws(()=>M.forecast({...a,readings}));
    """)


def test_all_bundled_predictors_agree_with_python_without_retraining():
    np = pytest.importorskip("numpy")
    from tools.evidence import meal_innovation_fit as model

    params = json.loads((data.ROOT / "meal_innovation_fit.json").read_text())
    rng = np.random.default_rng(2234)
    rows = []
    for _ in range(7):
        for food in data.RECIPES:
            for k in (0, 1, 2, 3):
                rows.append(
                    {
                        "minute": int(rng.integers(300, 660)),
                        "kcal": food[0],
                        "baseline": rng.uniform(54, 128),
                        "readings": rng.uniform(60, 124, size=k).tolist(),
                    }
                )
    results = json.loads(
        browser("console.log(JSON.stringify(input.map(M.forecast)))", rows)
    )
    for item, got in zip(rows, results, strict=True):
        time = item["minute"] * np.pi / 720
        baseline = item["baseline"]
        food = next(f for f in data.RECIPES if f[0] == item["kcal"])
        x = np.array([[baseline, np.sin(time), np.cos(time), *food]])
        obs = np.array([item["readings"]]) - baseline
        assert np.allclose(
            got["before"],
            baseline + model.apply(x, params["ridge"]),
            atol=1e-10,
            rtol=0,
        )
        if obs.size:
            want = model.predict(params, x, obs)
        else:
            want = {
                "ridge": model.apply(x, params["ridge"]),
                "context": model.apply(x, params["context"]),
                "carry": np.zeros((1, 4)),
            }
        assert set(got["predictions"]) == set(want)
        for key, values in want.items():
            np.testing.assert_allclose(
                got["predictions"][key], baseline + values[0], rtol=0, atol=1e-10
            )
