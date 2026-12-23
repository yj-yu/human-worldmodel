"""Cross-check the offline transition model at every forecast origin."""

import itertools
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


def test_repetition_replays_the_selected_prefix_and_exports_the_selected_future():
    out = node("""
require('./hwm_home_night_trials');
const T=HWMStudio.HomeNightTrials;
const cfg={drive:.77,seed:1,model:'memory',age:65,force:{at:310,length:10}};
for(const keep of [-1,.5,720,NaN])assert.throws(()=>N.branch(cfg,5,keep),RangeError);
for(const seed of [NaN,1.3,undefined])assert.throws(()=>N.trial(cfg,seed),RangeError);
assert.deepEqual([T.next(999998,0),T.next(999998,1),T.next(999998,2)],[999999,1,2]);
for(const model of N.models){
  const start={...cfg,model};
  const baseline=N.compare(start);
  for(const keep of [0,1,310,317,620,719]){
    const copy=N.branch(start,1,keep), revived=N.branch(start,9,keep);
    const row=N.trial(start,9,keep);
    assert.equal(row.difference,revived.difference);
    assert.deepEqual([row.seed,row.keep,revived.prefixSeed],[9,keep,1]);
    for(const key of ['a','b']){
      const first=baseline[key], path=revived[key], summary=row[key];
      assert.deepEqual(copy[key],first);
      assert.equal(path.seed,9);
      assert.deepEqual(path.labels.slice(0,keep),first.labels.slice(0,keep));
      assert.deepEqual(path.pressure.slice(0,keep+1),first.pressure.slice(0,keep+1));
      assert.deepEqual(path.predicted.slice(0,keep+1),first.predicted.slice(0,keep+1));
      assert.deepEqual(path.fixed,first.fixed);
      if(!keep)assert.deepEqual(path,N.compare({...start,seed:9})[key]);
      assert.deepEqual(summary,{minutes:path.minutes,pressure:path.pressure.at(-1),changes:path.changes});
    }
  }
}
const get=(keep)=>Array.from({length:T.count},(_,i)=>N.trial(cfg,T.next(cfg.seed,i),keep));
const rows=get(310);
assert.equal(rows.length,128);
for(const [key,value] of Object.entries({sleep:r=>360-r.minutes[0],slow:r=>r.minutes[3],rem:r=>r.minutes[4],
    changes:r=>r.changes,pressure:r=>100*r.pressure})){
  const q=T.stats(rows,key);
  assert.equal(new Set(q.indices).size,128);
  assert.deepEqual(q.d,q.indices.map(i=>value(rows[i].b)-value(rows[i].a)));
  assert.deepEqual(q.range,[q.d[6],q.d[121]]);
  assert.ok(q.d.every((v,i)=>!i||v>=q.d[i-1]));
  assert.ok(Math.abs(q.delta-q.b+q.a)<1e-11);
}
const q=T.stats(rows,'sleep'), all=T.stats(get(0),'sleep');
const max=rows[q.indices.at(-1)];
Promise.all([T.csv(rows,cfg,1350).text(),N.csv(N.branch(cfg,max.seed,max.keep),1350).text()]).then(list=>{
  for(const [i,text] of list.entries()){
    const [fields,...data]=text.trim().split(/\\r?\\n/).map(s=>s.split(','));
    assert.equal(data.length,[128,1440][i]);
    assert.ok(data.every(r=>r.length===fields.length&&r[fields.indexOf('prefix_seed')]==='1'
        &&r[fields.indexOf('preserved_epochs')]==='310'));
    if(!i)assert.ok(data.every((r,j)=>+r[fields.indexOf('suffix_seed')]===j+2));
    else assert.ok(data.every(r=>+r[fields.indexOf('seed')]===max.seed));
  }
  const terms=r=>[r.a,r.b,r.lower,r.equal,r.upper,r.delta,...r.bounds,...r.range];
  console.log(JSON.stringify([terms(q),terms(all),max.seed,q.d.at(-1)]));
});
""")
    assert out == [
        [331.72265625, 311.67578125, 123, 2, 3, -20.046875, 52, 128, -65.5, -1],
        [292.421875, 271.4609375, 117, 9, 2, -20.9609375, 33, 127, -75, 0],
        4,
        76.5,
    ]


def test_bounds_include_ties_and_attain_both_extremes_over_all_permutations():
    pairs = []
    for n in range(1, 7):
        values = list(itertools.combinations_with_replacement(range(3), n))
        pairs.extend(itertools.product(values, repeat=2))
    answer = node(
        """
require('./hwm_home_night_trials');
const {bounds}=HWMStudio.HomeNightTrials;
for(const [a,b] of [[[],[]],[[0],[]],[[NaN],[2]],[[1],[Infinity]]])
  assert.throws(()=>bounds(a,b),RangeError);
console.log(JSON.stringify(input.map(([a,b])=>bounds(a.reverse(),b))));
""",
        pairs,
    )
    for (a, b), bounds in zip(pairs, answer, strict=True):
        possible = {
            sum(y < x for x, y in zip(a, permuted, strict=True))
            for permuted in set(itertools.permutations(b))
        }
        assert bounds == [min(possible), max(possible)]


def test_sleep_pulse_has_the_frozen_30_second_response_at_every_boundary():
    from tools.evidence import night_pulse_model, night_pulse_study

    report = node("""
const run={seed:1,model:'memory',age:40,drive:.6,force:{at:310,length:10}};
const result=N.compare(run);
const snapshot=JSON.stringify(result);
for(const r of [39.99,105.01,NaN,undefined,'60'])assert.throws(()=>N.pulse(result,r),RangeError);
assert.throws(()=>N.pulse(result,60,'invalid'),RangeError);
const checks=[];
for(const pair of [result,N.branch(run,4,310),N.compare({...run,model:'recurrent'})]){
 const rows=[];
 for(const model of ['none','sleep','stages']){
    for(const reference of [40,57.3,105]){
      const p=N.pulse(pair,reference,model);
      assert.equal(p.a.length,721);
      assert.equal(p.b.length,721);
      const gap=p.b.map((v,i)=>Math.abs(v-p.a[i]));
      assert.equal(p.peak,gap.indexOf(Math.max(...gap)));
      if(model==='none')assert.equal(p.peak,0);
      if(pair.b.model==='memory')assert.deepEqual(p.a.slice(0,311),p.b.slice(0,311));
      rows.push(p);
    }
 }
 checks.push({labels:[pair.a.labels,pair.b.labels],rows});
}
assert.equal(JSON.stringify(result),snapshot);
const p=N.pulse(result,57.3);
assert.equal(p.peak,315);
assert.equal(p.b[310].toFixed(1),'53.8');
assert.equal(p.b[311].toFixed(1),'55.7');
// A final forced wake with no earlier difference has a gap at boundary 720 only.
const before={labels:new Array(720).fill(2)};
const after={labels:[...before.labels.slice(0,719),0]};
assert.equal(N.pulse({a:before,b:after},60).peak,720);
N.csv(result,1350,p).text().then(text=>{
  const [head,...rows]=text.trim().split(/\\r?\\n/).map(s=>s.split(','));
  assert.deepEqual(head.slice(-4),['waking_bpm','pulse_model','pulse_start_bpm','pulse_end_bpm']);
  rows.forEach((row,j)=>{
    assert.equal(row.length,head.length);
    const series=j<720?p.a:p.b;
    assert.equal(+row.at(-4),57.3);
    assert.equal(row.at(-3),'sleep');
    assert.equal(+row.at(-2),series[j%720]);
    assert.equal(+row.at(-1),series[j%720+1]);
  });
  console.log(JSON.stringify({offsets:D.sleepOffsets,checks}));
});
""")
    offsets = night_pulse_study.frozen()["contrasts"]["bpm"]
    assert report["offsets"] == offsets
    for pair in report["checks"]:
        for labels, side in zip(pair["labels"], ("a", "b"), strict=True):
            for row in pair["rows"]:
                expected = np.zeros(721)
                if row["model"] != "none":
                    expected[1:] = night_pulse_model.response(
                        labels, offsets, binary=row["model"] == "sleep"
                    )
                np.testing.assert_allclose(
                    row[side], row["rest"] + expected, atol=2e-12, rtol=0
                )
