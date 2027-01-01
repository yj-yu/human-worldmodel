"""Check offline plasma and urinary paths against archived trial estimates."""

import json
import shutil
import subprocess

import numpy as np
import pytest

from tools.evidence import exposure_routes as routes


def node(script):
    if not (executable := shutil.which("node")):
        pytest.skip("Requires Node for browser calculations")
    before = """
const assert=require('node:assert/strict');
for (const suffix of ['exposure_data','exposure_flow','specimen','exposure_routes_data','exposure_routes'])
    require('./hwm_'+suffix+'.js');
const S=globalThis.HWMStudio, R=S.ExposureRoutes;
const close=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<=tol,a+' vs '+b);
const print=a=>console.log(JSON.stringify(a));
"""
    return subprocess.run(
        [executable, "--unhandled-rejections=strict", "-e", before + script],
        cwd=routes.ASSET.parent,
        text=True,
        check=True,
        stdout=subprocess.PIPE,
    ).stdout.strip()


def test_browser_paths_match_frozen_reports_across_all_studies_and_mass_balances():
    exported = json.loads(routes.ASSET.read_text().split(" = ", 1)[1].rstrip(";\n"))
    assert exported["clock"] == list(routes.CLOCK)
    assert exported["scale"] == routes.SCALE and exported["fields"] == list(
        routes.NAMES
    )
    assert routes.render(exported) == routes.ASSET.read_text()
    results = json.loads(
        node("""
const out={};
for(const [key,v] of Object.entries(R.profiles)){
 const total=v.mg*v.events;
 out[key]={};
 for(const name of Object.keys(v.models)){
   const {m,prior,comparison,since}=R.compare(key,name);
   assert.notEqual(m.mode,prior.mode);
   assert.equal(since,Math.max(6,m.cut));
   const model=R.collect(m);
   const errors=m.errors();
   assert.ok(errors.n>0 && Number.isFinite(errors.mae));
   let last=0;
   for(const h of m.hours){
     const r=m.at(h);
     assert.ok(r.parent>=last);
     last=r.parent;
     close(r.sample.plasma,m.plasma[m.hours.indexOf(h)],.0003);
     close(r.percent,m.percent[m.hours.indexOf(h)]);
   }
   for(let t=0;t<=model.minuteCount;t+=7){
     const r=m.at(t/60),stock=model.at(t);
     const masses=Object.values(r.mass);
     assert.ok([...masses,...r.flows].every(x=>Number.isFinite(x)&&x>=0));
     close(masses.reduce((a,b)=>a+b,0),total);
     close(stock.moving+stock.bladder+stock.total,r.parent);
     close(stock.ml+stock.water,40+t);
   }
   assert.ok(model.drift<1e-9);
   assert.equal(!!m.at(0).mass.urine,v.events===5);
   assert.equal(m.at(0).parent,0);
   assert.equal(m.urineAt(m.horizon),comparison[0].end.observed);
   out[key][name]=[comparison[0].end.estimated,errors.normalized];
 }
}
print(out);
""")
    )
    assert len(results) == 19 and sum(map(len, results.values())) == 95
    assert sorted(results) == sorted(exported["profiles"])
    for k, v in exported["profiles"].items():
        methods = list(routes.variants(k, v))
        assert sorted(results[k]) == sorted(row[0] for row in methods)
        assert [h for h, _ in v["plasma"] if h in (1, 2, 6)] == [1, 2, 6]
        assert v["urine"][-1][0] == v["through"]
        for mode, archive, percent, peak in methods:
            np.testing.assert_allclose(
                results[k][mode], [percent, peak], rtol=0, atol=1.1e-6
            )
            frozen = v["models"][mode]
            for field in ("area", "rate", "interval"):
                np.testing.assert_allclose(
                    frozen[field], archive[field], atol=1.1e-7, rtol=0
                )
            z = np.asarray(frozen["trajectory"]) / routes.SCALE
            assert z.shape == (routes.CLOCK.index(v["through"]) + 1, len(routes.NAMES))
            assert np.isfinite(z).all() and z.min() >= 0
            assert np.max(abs(z[:, :-4].sum(axis=1) - v["events"] * v["mg"])) < 1e-6


def test_active_parent_transport_preserves_dose_and_does_not_change_the_trial():
    node("""
const t=R.compare('ckd_moderate','linear'),m=t.m;
const before=R.csv(m);
const stop=m.at(2);
close(stop.parent,0.447,0.0005);
const run=R.collect(m,{},[120,120,180]);
const first=run.at(120);
assert.equal(first.count,1);
assert.equal(first.ml,40);
assert.equal(first.latest.automatic,false);
close(first.latest.mgL,2.6336478,1e-6);
close(first.latest.mgL,first.mgL);
close(first.latest.volume,120);
close(first.latest.amount,first.total);
close(first.total+first.bladder,m.at(115/60).parent);
assert.equal(run.at(180).count,2);
assert.equal(run.at(180).latest.automatic,true);
assert.equal(run.at(119).latest,null);
for(const [flow,concentration] of [[0.4,4.79],[1.4,2.03]]){
  const x=R.collect(m,{flow},[120]).at(120);
  close(x.latest.mgL,concentration,0.005);
  close(x.total+x.bladder+x.moving,stop.parent);
}
for(const kind of ['mixed','shift']){
  for(const delay of [0,1,5,15]){
    const x=R.collect(m,{flow:1.4,period:360,kind,delay},[29,35,64,65]);
    assert.ok(x.drift<1e-9);
    const p=x.at(27);
    if(!delay)close(p.moving,0);
    if(kind==='shift')close(p.bladder,m.at((27-delay)/60).parent);
    else close(p.a+p.b,p.moving);
    close(x.at(65).latest.volume,1.4);
    for(const y of x.stock){
      assert.ok(y.bladder>=0 && y.moving>=0 && y.ml>=40 && y.ml<=544.001);
    }
  }
}
assert.equal(R.csv(m),before);
for(const invalid of [{flow:0},{flow:Infinity},{delay:-1},{delay:16},{delay:2.3},{period:0},{residual:0},{kind:'swapped'}])
  assert.throws(()=>R.collect(m,invalid),RangeError);
for(const manual of [[-1],[0],[15.5],[5761]])assert.throws(()=>R.collect(m,{},manual),RangeError);
for(const bad of [-1,NaN,Infinity,96.1])assert.throws(()=>m.at(bad),RangeError);
assert.throws(()=>R.compare('__proto__','varied'),RangeError);
assert.throws(()=>R.compare('jp_severe','urine4'),RangeError);
assert.throws(()=>run.at(42.5),RangeError);
""")


def test_input_labels_recovery_and_hypothetical_collections_are_separate():
    node(r"""
const t=R.compare('brand','urine4'),m=t.m;
assert.equal(t.since,6);
assert.equal(t.before,4);
assert.equal(t.prior.mode,'varied');
assert.equal(m.group.events,5);
close(m.error(4).estimated,m.error().estimated-m.at(4).percent);
const read=s=>s.trim().split('\n').map(s=>s.split(','));
const [fields,...rows]=read(R.csv(m));
assert.ok(fields.includes('urine_mg') && fields.includes('renal_loss_mg_h'));
assert.ok(rows.every(row=>row.length===fields.length));
assert.deepEqual(rows.filter(r=>+r[10]).map(r=>+r[7]),[1,2,6]);
assert.deepEqual(rows.filter(r=>+r[13]).map(r=>+r[7]),[4]);
assert.equal(+rows[0][14],0);
assert.ok(+rows[0][fields.indexOf('urine_mg')]>0);
assert.equal(+rows.at(-1)[12],m.urineAt(24));
const [header,...times]=read(R.urineCsv(m,R.collect(m,{delay:10,kind:'mixed'},[170])));
assert.ok(!header.includes('observed_percent'));
assert.equal(times.length,1441);
assert.ok(times.every(row=>row.length===header.length));
assert.equal(times[169].at(-1),'');
assert.equal(times[170].at(-1),'0');
assert.equal(times[180].at(-1),'1');
const u=R.compare('seman25','urine12');
assert.equal(u.since,12);
assert.equal(u.before,12);
assert.equal(u.m.errors().n,u.m.group.plasma.filter(p=>p[0]>12).length);
assert.ok(Math.abs(u.m.error().difference)>Math.abs(u.prior.error().difference));
const a=R.compare('ckd_moderate','linear').comparison;
const b=R.compare('jp_moderate','linear').comparison;
assert.ok(Math.abs(a[0].end.difference)<Math.abs(a[1].end.difference));
assert.ok(Math.abs(b[0].end.difference)>Math.abs(b[1].end.difference));
""")


def test_direct_clock_and_reconstruction_diagnostics_are_independent():
    from tools.evidence import exposure_route_display as display

    batches = display.runs()
    stats = json.loads(display.OUT.read_text())
    rows = [k[3] for k, items in batches.items() for item in items]
    assert len(rows) == stats["methods"] == 95
    assert sum(60 * t + 1 for t in rows) == stats["minutes"] == 326975
    assert set(stats["errors"]) == set(display.COLUMNS)
    # Test the solver separately from interpolation. The fifth study day
    # starts with systemic carry-over and zero new recovery.
    spec = next(k for k in batches if k[0] == 5 and k[1] == "linked")
    group = batches[spec]
    trace = display.direct(spec, group, order=1)
    for key, mg, _, _ in group:
        path = trace[key]
        assert path.shape == (1441, len(display.COLUMNS))
        assert path[0, 0] > 0 and path[0, 1] == 0
        assert np.min(np.diff(path[:, 1])) >= 0
        np.testing.assert_allclose(path[:, 4], path[:, 9] - path[:, 10] - path[:, 3])
        assert np.all(path[:, 8] <= mg * 5)
        np.testing.assert_allclose(
            np.sum(path[:-1, 3] + path[1:, 3]) / 120,
            mg * path[-1, 1] / 100,
            atol=0.00005,
            rtol=0,
        )
    assert stats["errors"]["plasma_ng_ml"]["max"] < 0.035
    assert stats["errors"]["recovered_percent"]["max"] < 0.00016
    assert stats["errors"]["storage_mg_h"]["max"] < 0.00009
    checks = json.loads(
        node(
            """
const out={};
for(const [k,v] of Object.entries(R.profiles)){
 for(const mode of Object.keys(v.models)){
    const {m,points,worst,since}=R.compare(k,mode);
    const later=points.filter(p=>p.later && p.kind==='plasma');
    assert.equal(later.length,m.errors().n);
    assert.ok(worst.h>since && !worst.known);
    assert.equal(Math.abs(worst.residual),Math.max(...later.map(x=>Math.abs(x.residual))));
    assert.equal(points.filter(p=>p.known).length,3+(m.cut?1:0));
 }
}
for(const [k,v] of Object.entries("""
            + json.dumps(stats["errors"])
            + """)){
  const r=R.measure(...v.case.split('/')).at(v.minute/60);
  const z=r.mass,f=r.flows;
  out[k]=[r.sample.plasma,r.percent,z.kidney,f[2],r.net,z.liver,z.fat,z.muscle,r.retained,...[f[0],f[1],f[3]]];
}
print(out);
"""
        )
    )
    for index, name in enumerate(display.COLUMNS):
        report = stats["errors"][name]
        assert checks[name][index] == pytest.approx(report["display"], abs=1e-8)
        assert abs(report["display"] - report["direct"]) == pytest.approx(
            report["max"], abs=1.1e-10
        )
