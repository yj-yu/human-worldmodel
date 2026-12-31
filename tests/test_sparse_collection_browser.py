"""Cross-language checks on generated plasma histories, no source records."""

import json
import shutil
import subprocess

import numpy as np
import pytest

from tools.evidence import sparse_collection as s
from tools.evidence import sparse_collection_assets as assets
from tools.evidence import sparse_collection_fit as fit


def run(js, data=None):
    if shutil.which("node") is None:
        pytest.skip("Requires Node")
    return subprocess.run(
        [
            "node",
            "-e",
            """const assert=require("node:assert/strict");
for (const k of ['dynamics','collection','sparse_collection_data','sparse_collection']) require('./hwm_'+k+'.js');const M=HWMStudio.SparseCollection;
    const data=JSON.parse(require("node:fs").readFileSync(0,"utf8"));"""
            + js,
        ],
        cwd=assets.TARGET.parent,
        text=True,
        input=json.dumps(data, allow_nan=False),
        check=True,
        capture_output=True,
        timeout=35,
    ).stdout


def test_aggregate_inputs_and_parse():
    assert assets.render() == assets.TARGET.read_text()
    run("""
    for(const text of ["혈당 복원 90 210 100","75g 혈당 90, 210, 100 mg/dL","glucose reconstruction 90 210 100"])
        assert.deepEqual(M.request(text),{tab:3,mask:"t60",visible:[90,210,100]});
    assert.equal(M.request("75 g 요당 연구").page,"study");
    assert.equal(M.request("혈당 복원 90 120").mask,"ends");
    assert.equal(M.request("혈당 복원 90 165 205.2 178 106").mask,"five");
    assert.equal(M.request("초코파이 한 상자 먹고 한 시간 뒤에 소변"),null);
    assert.equal(M.request("물 75g 마시고 15분 운동"),null);
    for(const x of ["90","-1 90 100","90 99 97 110","NaN 90","98 450","90 92 미래"])
        assert.equal(M.request("혈당 복원 "+x).invalid,true);
    for(const v of [[90,100,105],[1,99],[101,Infinity],[88,411],[88,NaN],[90,,]])
        assert.throws(()=>M.solve("ends",v));
    for(const k of ["__proto__","etc","valueOf"])assert.throws(()=>M.solve(k,[95,100]));
    assert.throws(()=>M.solve("ends",[95,100],"ridge",{initial:80}));
    const z=M.solve("t60",[90,210,100]);
    assert.equal(z.curves.ridge[2],210);
    assert(Math.abs(z.active.collected-28.11182001656)<1e-9);
    assert.equal(M.at(z,0).solute[0],null);
    assert.throws(()=>M.at(z,120.5));
    assert.throws(()=>M.at(z,121));
    assert.equal(M.csv(z).trim().split("\\n").length,122);
    assert(!M.csv(z).includes("NaN"));
    """)


def test_curves_mass_bounds_and_3d_transit():
    rng = np.random.default_rng(7502)
    data = []
    frozen = fit.read()
    for mask, idx in {**s.VISIBLE, "five": (0, 1, 2, 3, 4)}.items():
        x = rng.uniform(40, 400, (32, len(idx)))
        x[:3] = [[90] * len(idx), [40] * len(idx), [400] * len(idx)]
        curves = frozen[mask].predict(x, n=None)[0] if mask != "five" else {"line": x}
        times = np.asarray(s.CLOCK)[list(idx)]
        for i, values in enumerate(x):
            speed = [0, 8, 3, 1.25, 12][i % 5] if i else 0
            custom = (
                {}
                if i % 4 < 2
                else (
                    {"threshold": 135, "trace": 0, "filtration": 55, "delay": 0}
                    if i % 4 == 2
                    else {
                        "threshold": 230,
                        "trace": 0.12,
                        "filtration": 180,
                        "delay": 15,
                    }
                )
            )
            need = np.max(np.abs(np.diff(values)) / np.diff(times))
            if need <= speed and not custom:
                bounds = s.envelope(values, speed, times).tolist()
            else:
                bounds = None
            paths = {
                k: [v[i].tolist(), float(s.mass(v[i], **custom))]
                for k, v in curves.items()
            }
            data.append(
                [mask, values.tolist(), speed, custom, float(need), bounds, paths]
            )
    run(
        """
      const eq=(a,b)=>assert(Math.abs(a-b)<2e-8, a+' differs from '+b);
      const tint=c=>Math.min(1,Math.log10(1+c)/3);
      for (const [mask,x,speed,custom,need,bounds,paths] of data){
        const r=M.solve(mask,x,'ridge',custom,speed);
        const {settings:s,active:a}=r;
        for (const [name,[curve,mg]] of Object.entries(paths)) {
          for(let i=0;i<5;i++)eq(r.curves[name][i],curve[i]);
          eq(r.paths[name].collected,mg);
        }
        eq(r.trace+r.spill,a.collected);
        eq(r.bounds.need,need);
        assert.equal(r.bounds.compatible,need<=speed);
        if (bounds){
          eq(r.bounds.lower.mg,bounds[0]);eq(r.bounds.upper.mg,bounds[1]);
          assert(bounds[0]-2e-8<=r.paths.line.collected && r.paths.line.collected<=bounds[1]+2e-8)
        }
        let total=s.delay*r.initial;
        for(let t=0;t<=120;t++){
           const h=M.at(r,t),d=s.delay;
           total+=a.formed[t];
           eq(total,h.stock.mg+h.moving.mg);
           eq(h.stock.ml,t*s.background);eq(h.moving.ml,d*s.background);
           if(!d){eq(h.moving.mg,0);assert.equal(h.solute[1],null)}
           eq(h.filtered-h.rate,h.returned);
           assert.equal(h.stain.length,17);assert.equal(h.stain[0],d);
           assert.equal(h.stain[1],t ? Math.fround(tint(h.solute[0])) : -1);
           assert.equal(h.stain[2],Math.fround(tint(h.solute[2])));
           if(t>0)eq(h.delivered,t<=d ? r.initial : a.formed[t-d]);
           for (let j=1;j<d;j++){
             const mg=t<=j?r.initial:a.formed[t-j];
             assert.equal(h.stain[2+j],Math.fround(tint(100*mg/s.background)));
           }
        }
        eq(M.at(r,120).stock.mg,a.collected);
        const lines=M.csv(r).trim().split('\\r\\n').slice(1).map(x=>x.split(','));
        assert.deepEqual(lines.filter(a=>a[4] !== '').map(a=>Number(a[4])),x);
        assert.equal(lines[0][18],'');
        eq(Number(lines[120][19]),a.mgDl/1000);
      }
      const z=M.solve("ends",[87,89],"line",{trace:0,delay:0},5);
      assert.equal(z.active.collected,0);
      assert.equal(M.at(z,60).stain[1],0);
      assert.equal(z.bounds.lower.path.filter(([t,g])=>!g).length,2);
    """,
        data,
    )
