"""Verify the aggregate release and the same JavaScript used by the simulator."""

from __future__ import annotations

import shutil
import subprocess

import pytest

from tools.evidence import intake_assets as assets


def node(script):
    if not shutil.which("node"):
        pytest.skip("Node is optional")
    prelude = """
    const assert=require('node:assert/strict');
    globalThis.HWMStudio={};
    require('./hwm_intake_data');
    require('./hwm_intake_model');
    const {IntakeModel:M}=HWMStudio;
    const close=(a,b)=>assert(Number.isFinite(a+b)&&Math.abs(a-b)<1e-9);
    const h=Array(24).fill(98);h[23]=102;h[1]=null;
    const a=[{at:0,minutes:20,grams:[50,14,4]},{at:37.5,minutes:14.8,grams:[20,3,9]}];
    const path=(items,stepMin=5)=>M.run(h,480,items,{stepMin});
    """
    subprocess.run(
        ["node", "-e", prelude + script], check=True, cwd=assets.ASSETS, timeout=20
    )


def test_release_pins_training_and_both_evaluation_stages():
    assert assets.DEST.read_text(encoding="utf-8") == assets.render()
    archive = assets.data()
    assert set(archive) == {"fit", "studies", "duration"}
    assert archive["fit"]["train"]["people"] == 56
    assert archive["fit"]["train"]["starts"] == 831
    assert len(archive["fit"]["readout"]) == 21
    assert archive["duration"]["starts"] == 65
    for k, n, m in [("brno", 594, 445), ("duke", 61, 44)]:
        part = archive["studies"][k]
        assert part["sequence"]["starts"] == n
        assert part["after"]["starts"] == m
        assert sum(part["phase"]) == pytest.approx(
            part["sequence"]["reference_minus"]["merged"]["mae"], abs=2e-7
        )
        assert part["effect"]["interval"][0] < 0 < part["effect"]["interval"][1]


def test_forecast_matches_at_all_clock_resolutions_and_adds_up():
    node("""
    const ref=path(a,1);
    close(ref[30].value,115.3891828886733);
    close(ref[60].value,116.72971904145291);
    close(ref[120].value,108.27365450129142);
    assert.deepEqual(ref[0].grams,[0,0,0]);
    const alternative=path(M.alternatives(a,'first'),1);
    for(const r of ref) {
      if (r.t<=37) assert.deepEqual(r,alternative[r.t]);
      const y=102+r.drift+r.byNutrient.reduce((x,y)=>x+y,0);
      close(r.value,y);
    }
    assert(Math.abs(alternative[60].value-ref[60].value)>1);
    for(const step of [2,3,4,5,6,8,10,120]){
      for(const r of path([...a].reverse(),step))close(ref[r.t].value,r.value);
    }
    assert.deepEqual(path(a),M.run(h,480+1440,a));
    """)


def test_overlapping_meals_splitting_and_right_censoring():
    node("""
    const source=JSON.stringify(a);
    for(const k of ['merged','spread','timed','midpoint','fixed']){
      const items=M.alternatives(a,k);
      assert.deepEqual(M.total(items),[70,17,13]);
      items[0].grams[1]=17;
      assert.equal(JSON.stringify(a),source);
    }
    const small={at:7.155,minutes:.00031,grams:[10,4,15]};
    const late={at:115,minutes:20,grams:[20,10,8]};
    const full=path([small,...a,late],1);
    const slices=Array.from({length:20},(_,i)=>({at:i,minutes:1,grams:[2.5,.7,.2]}));
    for (const r of path([late,...slices,small,a[1]],1))close(r.value,full[r.t].value);
    for (const [i,x] of [85,23.5,30].entries())close(full[120].grams[i],x);
    const delta=path([small],1).map(r=>r.value);
    const impulse=path(M.alternatives([small],'midpoint'),1);
    assert(delta.every((y,i)=>Math.abs(y-impulse[i].value)<1e-7));
    """)


def test_updates_do_not_revise_the_past_or_change_the_diary_contrast():
    node("""
    const first=path([a[0]]), both=path(a);
    const out=M.revision(first,both,35,130);
    for(const r of out) {
        const c=r.t>35?(130-first[7].value)*Math.exp(-(r.t-35)/30):0;
        close(r.shift,c);
        close(r.revised_logged,r.logged+c);
        close(r.revised_first,r.first+c);
        close(r.revised_logged-r.revised_first,r.logged-r.first);
    }
    assert.throws(()=>M.revision(first,both,40,130),/past/);
    assert.throws(()=>M.revision(first,both,31,130),/past/);
    assert.throws(()=>M.revision(first,both,30,NaN),/reading/);
    """)


def test_input_validation_and_missing_bins():
    node("""
    const check=(x)=>assert.throws(()=>M.run(x,480,a),/history/);
    const partial=h.slice();partial.fill(null,0,6);
    assert(M.validHistory(partial));
    partial[6]=null;check(partial);
    const sparse=h.slice();delete sparse[1];check(sparse);
    for(const v of [null,undefined,'110',39,401])check([...h.slice(0,-1),v]);
    for (const q of [{at:-.01},{minutes:Infinity},{grams:[1,-1,0]},{grams:[1,,3]}])
        assert.throws(()=>path([{...a[0],...q}]),RangeError);
    assert.throws(()=>path(a,7),RangeError);
    assert.throws(()=>M.alternatives(a,'constructor'),RangeError);
    assert.throws(()=>M.run(h,480,a,{w:Array(21)}),RangeError);
    """)
