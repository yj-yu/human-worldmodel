"""Distinguish local reading sensitivity from observed treatment effects."""

import json
import shutil
import subprocess

import numpy as np
import pytest

from tools.evidence import exposure_offsets as a

f, e, m, d = a.f, a.e, a.m, a.d


def test_derivative_and_nonlocal_changes_are_independent_of_future_means():
    pytest.importorskip("scipy")
    prior = e.net("fast", 19000, log_n=3)
    mask = np.ones_like(prior.weights, dtype=bool)
    mask[::8] = False
    v = e.cases()["rif"]
    record = f.inspect(prior, v, m.MAIN, mask, True)
    assert record["max_difference"] < 1e-5
    assert record["outlying_prob"] > 0
    first = a.outcomes(prior, v, m.MAIN, (36, 48), record)
    revised = {**v, "later": {36: 24.0, 48: 9.0}}
    other = a.outcomes(prior, revised, m.MAIN, (36, 48), record)
    np.testing.assert_array_equal(first["edits"], other["edits"])
    panel = m.panel("both", 24)
    x = [v["early"][h] for h in panel]
    shifted = [*x[:2], x[2] * 0.95, *x[3:]]
    want = m.observe(prior, v["mg"], panel, shifted)[0]
    np.testing.assert_allclose(
        first["edits"][2, 0], want[[m.CLOCK.index(h) for h in (36, 48)]]
    )
    with pytest.raises(ValueError):
        a.shift(prior, 10, panel, x, -1, 5)
    with pytest.raises(ValueError):
        a.shift(prior, 10, panel, x, 0, 6)
    with pytest.raises(ValueError):
        f.inspect(prior, v, m.MAIN, ~np.ones_like(mask))
    with pytest.raises(ValueError):
        f.differences(prior, 10, panel, x, 0.7)
    # Numerical stability at severe upper truncation.
    assert f.upper(-41.0) == pytest.approx(41.02436, abs=0.0001)


def test_derivative_columns_match_the_panel_and_bounded_integration():
    result = json.loads(f.OUT.read_text())
    source = json.loads(e.OUT.read_text())["pooled"]["groups"]
    assert set(result) == set(source) and len(result) == 27
    for k, entry in result.items():
        for mode, row in entry.items():
            n = len(row["late"])
            assert np.shape(row["derivative"]) == (n, len(row["panel"]))
            estimates = {
                float(h): v for h, v in source[k]["fit"][mode]["later"].items()
            }
            np.testing.assert_allclose(
                row["estimates"], [estimates[h] for h in row["late"]], atol=1e-9
            )
            assert 0 <= row["outlying_prob"] < 0.03
            assert max(abs(np.array(row["trimmed"]) - row["estimates"])) < 0.035
        if k in f.CHECK:
            assert entry[m.MAIN]["max_difference"] < 2e-6
    y = result["rif"][m.MAIN]
    assert y["derivative"][1][2] == pytest.approx(3.228, abs=0.001)
    assert y["derivative"][1][3] == pytest.approx(-2.996, abs=0.001)
    assert result["rif"]["wide_last"]["at12"] == pytest.approx(30.74, abs=0.01)


def test_every_shift_is_a_single_input_and_percent_applies_to_the_ratio():
    asset = json.loads(a.ASSET.read_text().split(" = ", 1)[1].rstrip(";\n"))
    assert a.render(asset) == a.ASSET.read_text()
    derivative = json.loads(f.OUT.read_text())
    count = 0
    for k, key in d.PAIRS.items():
        for method in d.MODES:
            for arm, g in (("alone", k + "0"), ("together", k)):
                x = asset["replays"][key][method][arm]
                row = derivative[g][method]
                assert x["hours"] == row["panel"]
                np.testing.assert_allclose(
                    x["baseline"], row["estimates"][:2], atol=1e-8
                )
                np.testing.assert_allclose(
                    x["gradient"], row["derivative"][:2], atol=1e-8
                )
                arr = np.asarray(x["edits"])
                assert arr.shape == (len(row["panel"]), 4, 2)
                assert np.isfinite(arr).all() and arr.min() > 0
                count += arr.size // 2
    assert count == 608
    if not (node := shutil.which("node")):
        pytest.skip("Browser module needs Node")
    subprocess.run(
        [
            node,
            "-e",
            r"""
const assert=require("node:assert/strict");
for(const k of ['data','flow','routes_data','paired_data','offsets_data','routes','paired','offsets'])
    require('./hwm_exposure_'+k+'.js');
const S=globalThis.HWMStudio,O=S.ExposureOffsets,P=S.ExposurePaired;
const close=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<t,a+' vs '+b);
let n=0;
for(const key of Object.keys(S.ExposurePairedData.pairs)) for(const mode of P.modes){
 const paired=P.create(key,mode),before=P.exportCsv(paired);
 const table=O.csv(paired).trim().split('\n');
 n+=table.length-1;
 assert.equal(table.length,1+paired.panel.length*16);
 for(const index of [0,1])for(const pct of [-5,-1,1,5])for(const q of O.edits(paired,index,pct)){
     assert.equal(paired.draw(q.h).role,'input');
     assert.equal(q.late,paired.late[index].h);
     close(q.edited,q.reading*(1+pct/100));
     const move=q.adjusted/q.predicted;
     close(q.ratio/q.base,q.arm==='alone'?1/move:move);
     close(q.percent,(q.ratio/q.base-1)*100);
 }
 assert.equal(before,P.exportCsv(paired));
}
assert.equal(n,1216);
const rif=P.create('rifampicin');
assert.throws(()=>O.edits(rif,2,1),RangeError);
assert.throws(()=>O.edits(rif,1,3),RangeError);
const q=O.edits(rif,1,5);
close(q[5].percent,16.57,.01);
close(q[7].percent,-13.35,.01);
""",
        ],
        cwd=a.ASSET.parent,
        check=True,
    )
