"""The offline game replays the exact frozen holdout with no future predictors."""

import json
import shutil
import subprocess
from datetime import datetime

import pytest

from tools.evidence import outdoor_game as game
from tools.evidence import room_air_data as air


def test_preserve_gaps_and_year_cuts_before_emitting_any_targets():
    at = datetime(2020, 12, 31, 21)
    hours = {
        at + n * air.HOUR: air.StationHour(5.51, 24, 1.23)
        for n in [0, 1, 2, 3, 4, 5, 7, 8]
    }
    assert game.groups(hours) == [
        ["2020-12-31T21", *([551, 24, 123] * 3)],
        ["2021-01-01T00", *([551, 24, 123] * 3)],
    ]
    asset = game.ASSET.read_text().removeprefix(game.LICENSE).removeprefix(game.PREFIX)
    data = json.loads(asset.removesuffix(";\n"))
    report = json.loads(game.FIT.read_bytes())
    assert data["model"] == report["models"]["spread"]
    assert sum((len(row) - 1) // 3 - 2 for row in data["runs"]) == 1237
    assert len(data["runs"]) == 65


def test_independent_browser_game_scores_targets_once_and_replays_mass_balance():
    if not shutil.which("node"):
        pytest.skip("Node checks the browser solver")
    script = r"""
const assert = require('node:assert/strict');
for (const k of ['food_data','foods','dynamics','session']) require('./hwm_'+k+'.js');
for (const key of ['map','day','air','particles','ranges_data','ranges'])
  require('./hwm_home_'+key+'.js');
const {HomeRanges:R, HomeRangesData:data, HomeParticles:P, HomeAir:A}=HWMStudio;
const result=JSON.parse(process.argv[1]);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,[a,b]);
const rows=R.catalog(data.runs), targets=new Set();
let score=0, width=0, below=0, above=0;
for (const row of rows) {
  const {question:q,stamp}=row;
  assert.ok(!targets.has(stamp));
  targets.add(stamp);
  const {low,high}=R.predict(q);
  const actual=row.read();
  below+=actual<low;
  above+=actual>high;
  score+=R.loss({low,high},actual);
  width+=high-low;
}
assert.equal(rows.length,1237);
assert.equal(new Set([...targets].map(s=>s.slice(0,10))).size,63);
near(score/rows.length,result.score);
near(width/rows.length,result.width);
assert.equal(below,result.below);
assert.equal(above,result.above);
const future=['2021-11-30T22',240,25,133,220,24,99,1600,21,80];
const item=R.catalog([future])[0];
assert.equal(item.stamp,'2021-12-01T00');
const unchanged=R.predict(item.question);
future.splice(7,3,1000,25,4000);
assert.equal(item.read(),10);
assert.deepEqual(R.predict(R.catalog([future])[0].question),unchanged);
assert.deepEqual(item.question,{stamp:item.stamp,previous:2.4,mean:2.2,stations:24,spread:.99});
assert.equal(R.request('다음 한 시간 초미세먼지 예측'),'any');
assert.equal(R.request('next-hour PM2.5 challenge'),'any');
assert.equal(R.request('pm2.5 challenge 2021-12-07 9'),'2021-12-07T09');
assert.equal(R.request('초미세먼지 예측하고 물 마셔'),null);
assert.equal(R.request('서울 초미세먼지 2021-12-07'),null);
assert.throws(()=>R.create('2021-02-29T07'),/rangeDate/);
assert.throws(()=>R.range(NaN,1));
assert.throws(()=>R.range(1,-1));
assert.deepEqual(R.range(1,2),{low:0,high:3});
const run=R.create('2021-12-07T09',()=>0);
assert.equal(run.next(),false);
assert.equal(run.index,0);
for(let k=0;k<5;k++){
  assert.equal(run.index,k);
  const targets=run.log.map(r=>r.q.stamp);
  for(const stamp of targets) {
    assert.notEqual(run.current.stamp.slice(0,10),stamp.slice(0,10));
    assert.ok(Math.abs(Date.parse(run.current.stamp+':00Z')-Date.parse(stamp+':00Z'))>7200000);
  }
  assert.equal(run.result,undefined);
  run.reveal(R.range(34.02,3.01));
  assert.equal(run.log.length,k+1);
  const result=run.result;
  run.reveal(R.range(300,2));
  assert.strictEqual(run.result,result);
  if(k===0){
    near(result.actual,36.52);
    near(result.user.score,6.02);
    near(result.model.score,22.43781896433309);
  }
  assert.equal(run.next(),k<4);
}
// Independent closed-form integral for a constant hour. Replaying the
// observed value should monotonically reduce mass as filtration increases.
for (const opening of [0,1,45,100]){
  let last=Infinity;
  for (const cadr of [0,7,178,600]) {
    const room=Object.freeze({indoor:8.87,ventilation:12,maxAch:5.5,opening,cadr});
    const y=36.52, r=R.replay(room,y);
    const exchange=A.exchange(room);
    const k=exchange+P.surface+cadr/A.volume;
    const steady=y*(A.background*P.penetration+exchange-A.background)/k;
    const diff=room.indoor-steady;
    near(r.indoor,steady+diff*Math.exp(-k));
    near(r.inspired,(steady+diff*(1-Math.exp(-k))/k)*12*60/1000);
    assert.ok(r.inspired<last);
    last=r.inspired;
  }
}
"""
    expected = json.loads(game.FIT.read_text())["seoul"]["methods"]["spread"]
    subprocess.run(
        ["node", "-e", script, json.dumps(expected)],
        cwd=game.ASSET.parent,
        timeout=12,
        check=True,
    )
