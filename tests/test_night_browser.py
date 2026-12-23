"""Cross-check the offline transition model at every forecast origin."""

import json
import subprocess

import numpy as np

from tools.evidence import night_export as export

study = export.study
base = study.base
k = study.k


def node(program, payload=None):
    js = (
        """
for(const f of ['dynamics','home_night_data','home_night'])require('./hwm_'+f+'.js');
const N=globalThis.HWMStudio.HomeNight,D=globalThis.HWMStudio.Dynamics;
const assert=require('node:assert/strict');
const input=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
"""
        + program
    )
    result = subprocess.run(
        ["node", "-e", js],
        check=False,
        cwd=export.ASSET.parent,
        text=True,
        capture_output=True,
        input=json.dumps(payload),
    )
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


def test_frozen_weights_and_every_browser_forecast_match_numpy():
    assert export.ASSET.read_text() == export.render()
    cfg = [["age", a] for a in (18, 27, 53, 68, 95, 101)] + [[m, 40] for m in k.METHODS]
    rng = np.random.default_rng(81652)
    # All classes, rapid switches and long runs. A restart can never carry
    # GRU or occupation state across generators.
    truth = np.r_[np.zeros(140, int), rng.integers(5, size=400), np.full(420, 4)]
    results = node(
        """
console.log(JSON.stringify(input.cfg.map(([model,age])=>{
  const net=N.create(model,age);
  const forced=input.y.map((v,i)=>{
    const p=net.probabilities();
    if(i%10===0){const copy=net.probabilities();copy[0]=0;assert.deepEqual(p,net.probabilities())}
    net.observe(v);
    return p;
  });
  assert.throws(()=>net.probabilities(),RangeError);
  const drawn=N.draw({age,model,seed:65123,n:960});
  // Advance through a prefix without reading intermediate forecasts.
  const skip=N.create(model,age);
  for(const v of input.y.slice(0,459))skip.observe(v);
  assert.deepEqual(skip.probabilities(),forced[459]);
  return [forced,drawn.predicted,drawn.labels];
})));
""",
        {"cfg": cfg, "y": truth.tolist()},
    )
    for (method, years), (forced, predicted, labels) in zip(cfg, results, strict=True):
        model = (
            study.age.generator(study.frozen(), years)
            if method == "age"
            else base.trained()
        )
        chosen = "memory" if method == "age" else method
        obs = k.design(
            [study.data.Night(0, truth), study.data.Night(1, np.array(labels))]
        )
        expected = model.observe(chosen, obs)
        np.testing.assert_allclose(
            np.stack((forced, predicted), axis=1), expected, rtol=0, atol=1e-12
        )


def test_fork_replays_both_paths_without_altering_the_home_day():
    report = node("""
const shown={at:225,start:1240,log:[{at:15,action:{kind:'asleep'}}],run:{data:{pressure:Array.from({length:226},(_,i)=>40+i*.1)}}};
const saved=JSON.stringify(shown);
const origins=N.origins(shown);
assert.equal(origins.now.minute,1465);
assert.equal(origins.recent.minute,1255);
assert.equal(origins.evening.minute,2790);
assert.equal(origins.recent.drive,.415);
assert.equal(origins.evening.drive,D.sleepStep(.625,1325/60,false));
for(const age of [-1,35,101])assert.ok([25,35,95].includes(N.bucket(age)));
for (const invalid of [{n:1.4},{drive:-1},{n:961},{model:'unknown'},{age:NaN},{seed:1.3},{force:{at:-1,length:1}},{force:{at:1,length:0}}])assert.throws(()=>N.draw(invalid),RangeError);
let n=0, max=0;
const run={drive:origins.recent.drive,seed:5};
for (const seed of [0,1,67,89,15491]) {
  const original=N.draw({...run,seed});
  assert.deepEqual(N.draw({...run,seed,n:163}).labels,original.labels.slice(0,163));
  assert.equal(N.compare({...run,seed}).difference,0);
  for(const at of [0,77,138,432,719]) {
    const {a,b,difference}=N.compare({...run,seed,force:{at,length:10}});
    assert.deepEqual(a,original);
    assert.deepEqual(b.labels.slice(0,at),a.labels.slice(0,at));
    assert.deepEqual(b.predicted.slice(0,at+1),a.predicted.slice(0,at+1));
    assert.deepEqual(b.pressure.slice(0,at+1),a.pressure.slice(0,at+1));
    assert.ok(b.labels.slice(at,at+10).every(z=>z===0));
    assert.equal(b.fixed.filter(Boolean).length,Math.min(720-at,10));
    assert.equal(b.minutes.reduce((s,x)=>s+x),360);
    assert.equal(b.pressure.length,721);
    for(let i=0;i<720;i++){
      assert.equal(b.pressure[i+1],D.sleepStep(b.pressure[i],1/120,b.labels[i]!==0));
      assert.ok(Math.abs(b.predicted[i].reduce((s,x)=>s+x)-1)<1e-13);
    }
    assert.equal(difference,b.labels.filter((x,i)=>x!==a.labels[i]).length/2);
    max=Math.max(max,difference);
    n++;
  }
}
assert.equal(JSON.stringify(shown),saved);
const result=N.compare({...run,model:'age',age:37,force:{at:173,length:10}});
N.csv(result,1255).text().then(text=>{
  const [fields,...rows]=text.trim().split(/\\r?\\n/).map(row=>row.split(','));
  assert.equal(rows.length,1440);
  assert.ok(rows.every(row=>row.length===fields.length&&row[1]==='1'));
  assert.equal(rows.filter(row=>row[8]==='1').length,10);
  assert.equal(rows[0][0],'A');
  assert.equal(rows.at(-1)[0],'B');
  assert.equal(rows.at(-1)[5],'35');
  assert.equal(Number(rows.at(-1).at(-1)),result.b.pressure.at(-1));
  console.log(JSON.stringify({n,max}));
});
""")
    assert report["n"] == 25 and report["max"] > 5
