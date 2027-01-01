"""Check data separation and the predeclared PET comparisons."""

import json
import math
import shutil
import subprocess

import numpy as np
import pytest

from tools.evidence import exposure_pet as p
from tools.evidence import exposure_pet_verify as independent


def synthetic():
    # Deliberately unlike the source values. Both visits are held out together.
    rng = np.random.default_rng(738)
    pairs = rng.uniform(50, 200, size=(12, 2, 8))
    pairs[:, 0, 1] *= 2
    pairs[:, 1, 1] *= 0.8
    pairs[-1, 1, 3] = np.nan
    return pairs


def test_excluding_both_visits_and_never_conditioning_on_organs():
    raw = synthetic()
    a = p.crossfit(raw)
    changed = raw.copy()
    changed[3, 1, 1:] *= 1.5
    b = p.crossfit(changed)
    for method in p.METHODS:
        np.testing.assert_array_equal(a[method][3], b[method][3])
    changed[3, 1, 0] *= 1.25
    c = p.crossfit(changed)
    for method in p.BEFORE:
        np.testing.assert_array_equal(a[method][3], c[method][3])
    for method in p.GIVEN:
        np.testing.assert_allclose(a[method][3] * 1.25, c[method][3])
    assert a[p.REPLACE][2, 1] != b[p.REPLACE][2, 1]
    changed[3, 0, 1] *= 1.3
    d = p.crossfit(changed)
    assert d["second_mean"][3, 1] == a["second_mean"][3, 1]
    assert d[p.BUDGET][3, 1] != a[p.BUDGET][3, 1]


def test_integrated_tracer_budget_and_unobserved_tissue():
    raw = synthetic()
    out = p.crossfit(raw)
    for estimate in p.GIVEN:
        np.testing.assert_allclose(out[estimate][:, 0], raw[:, 1, 0])
    a = raw[:, 0, :]
    y = out[p.BUDGET]
    v = (p.WINDOW - p.FRACTION * a[:, 1]) / a[:, 0]
    np.testing.assert_allclose(a[:, 2:] / a[:, [0]], y[:, 2:] / y[:, [0]])
    np.testing.assert_allclose(y[:, 0] * v + p.FRACTION * y[:, 1], p.WINDOW)
    subset = raw.copy()
    subset[-1, 0, 3] = np.nan
    scores = p.score(subset)
    assert scores["paired_change"]["spleen"]["n"] == 11
    assert scores["pool_partition"]["tissues"]["n"] == 83
    with pytest.raises(ValueError):
        p.crossfit(raw, f=0.5)
    with pytest.raises(ValueError):
        p.crossfit(raw, W=0)
    with pytest.raises(ValueError):
        p.crossfit(raw[:1])
    with pytest.raises(ValueError):
        p.crossfit(raw * 0)


def test_independent_scalar_formulas_and_reordering():
    raw = synthetic()
    first = p.score(raw)
    samples = [
        [[float(v) if np.isfinite(v) else None for v in cells] for cells in row]
        for row in raw
    ]
    assert independent.verify(samples, first) == 408
    assert p.format_report(p.report(raw, {})) == p.format_report(
        p.report(raw[::-1], {})
    )
    for k in p.GIVEN:
        assert "blood" not in first[k]
    assert first[p.REPLACE]["kidney"] == first["same_partition"]["kidney"]
    assert first["pool_partition"]["liver"] == first[p.REPLACE]["liver"]


def test_archived_group_report_retains_failed_and_successful_methods():
    d = json.loads(p.OUT.read_text())
    assert d["archive"] == p.SHA and d["extraction"]["scans"] == 26
    assert not d["extraction"]["outside_rounding"]
    assert d["extraction"]["ratios"] == 180
    assert d["observed"]["blood"]["change_pct"] == pytest.approx(24.1, abs=0.02)
    assert d["observed"]["liver"]["change_pct"] == pytest.approx(-49.74, abs=0.02)
    assert d["observed"]["liver"]["decrease"] == 10
    assert d["observed"]["brain"]["n"] == 9
    assert d["observed"]["spleen"]["n"] == 10
    assert d["passes"] == {p.BUDGET: False, p.REPLACE: True}
    assert len(d["budgets"]) == 5 and all(v["minimum_v"] > 0 for v in d["budgets"])
    z = d["scores"]
    for method in z:
        assert z[method]["tissues"]["n"] == 69
        x = [math.log(z[method][r]["factor"]) for r in p.REGIONS[1:]]
        assert math.exp(sum(x) / 7) == pytest.approx(z[method]["tissues"]["factor"])
    assert z[p.REPLACE]["liver"]["correct"] == 10
    assert z["same_partition"]["liver"]["correct"] == 1
    assert z[p.BUDGET]["blood"]["factor"] > z["second_mean"]["blood"]["factor"]
    assert z["pool_partition"]["tissues"]["factor"] < z[p.REPLACE]["tissues"]["factor"]
    assert z["pool_partition"]["spleen"]["factor"] > z[p.REPLACE]["spleen"]["factor"]


def test_wrong_article_fails_before_parse(tmp_path):
    q = tmp_path / "other.pdf"
    q.write_bytes(b"Unrelated text")
    with pytest.raises(ValueError, match="supplement"):
        p.read_supplement(q)
    with pytest.raises(ValueError, match="supplement"):
        independent.read(q)


def test_offline_tracer_data_exposes_only_paired_aggregates():
    from tools.evidence import exposure_pet_data as assets

    assert assets.OUT.read_text(encoding="utf-8") == assets.render()
    source = json.loads(assets.REPORT.read_text())
    compact = assets.compact(source)
    assert set(compact) == {"doi", "observed", "scores", "budgets", "contrasts"}
    assert list(compact["observed"]) == list(p.REGIONS)
    for method in p.METHODS:
        values = compact["scores"][method]
        assert ("blood" in values) == (method in p.BEFORE)
        for key, row in values.items():
            assert set(row) == (
                set(assets.FIELDS[:3]) if key == "tissues" else set(assets.FIELDS)
            )
            for field, num in row.items():
                assert num == pytest.approx(
                    source["scores"][method][key][field], abs=5.1e-7
                )
    assert len(compact["budgets"]) == 5


def test_anatomical_targets_packed_for_both_renderers_and_input_not_scored():
    if not (node := shutil.which("node")):
        pytest.skip("Requires Node")
    from tools.evidence import exposure_pet_data as assets

    js = r"""
    const assert=require('node:assert/strict');
    for(const k of ['math','world_data','atlas_data','atlas_details','skin_model','atlas_renderer',
        'gait_data','gait_rig','body','body_finish','exposure_pet_data','exposure_pet','exposure_scene'])
        require('./hwm_'+k+'.js');
    const S=globalThis.HWMStudio, A=S.ExposureScene,P=S.ExposurePet, M=S.Body.anatomy();
    const {codes,words,surfaces}=P.atlas();
    const tagged=new Set(), included=new Set(surfaces.flat());
    for(const p of M.ranges.values()){
        const n=codes[p.id];
        assert.equal(n,(words[p.id>>3]>>>((p.id&7)*4))&15);
        assert.equal(included.has(p.id),n>0);
        if(!n)continue;
        const site=P.sites[n-1];tagged.add(site);
        assert.equal(site,P.region(p));
        assert.ok(surfaces[p.layer].includes(p.id));
        if(site==='blood')assert.ok(['FJ3411','FJ3413'].includes(p.key));
        if(site==='pancreas')assert.equal(p.key,'FJ2629');
        if(site==='myocardium')assert.equal(p.layer,6);
    }
    assert.equal(tagged.size,8);
    const vascular=A.membership(true);
    assert.equal(vascular.codes[surfaces[7][0]],5);
    assert.equal(vascular.codes[surfaces[6][0]],0);
    assert.equal(vascular.codes[surfaces[1][0]],0);
    assert.throws(()=>A.mapSites([...P.sites,'extra'],P.region),RangeError);
    const t=(_,en)=>en;
    for(const mode of ['baseline','given']){
        for(const method of P.modes[mode]){
            const view=P.overlay(t,method,'estimate',true);
            const csv=P.csv(method).trim().split('\r\n');
            assert.equal(csv.length,9);
            assert.equal(csv[1].split(',').slice(12,18).every(x=>!x),mode==='given');
            for(const k of P.sites){
               const mask=view.tints(k,'body'),j=P.sites.indexOf(k);
               assert.equal(mask.rgba.length,32);
               assert.equal(mask.rgba[4*j+3],1);
               assert.ok(mask.rgba.every(Number.isFinite));
               for(const list of mask.surfaces)if(list?.some(i=>codes[i]===j+1))
                  assert.ok(list.every(i=>codes[i]===j+1));
               const exp=P.read(method,k,'estimate'),obs=P.read(method,k,'observed');
               if(mode==='given'&&k==='blood'){
                  assert.equal(exp,null);
                  assert.equal(view.label(k),'Input');
                  assert.equal(P.read(method,k,'gap'),null);
               }else{
                  assert.ok(Number.isFinite(exp));
                  assert.ok(Math.abs(P.read(method,k,'gap')-(exp-obs))<1e-9);
               }
            }
        }
    }
    assert.equal(P.read('same_partition','liver','estimate'),P.read('unchanged','blood','observed'));
    assert.ok(P.read('replace_liver','liver','estimate')<0);
    assert.equal(P.read('same_partition','kidney','estimate'),P.read('replace_liver','kidney','estimate'));
    """
    subprocess.run(
        [node, "--unhandled-rejections=strict", "-e", js],
        cwd=assets.OUT.parent,
        check=True,
    )
