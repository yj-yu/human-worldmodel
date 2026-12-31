'use strict';
const assert = require('node:assert/strict');
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const k of [
  'dynamics',
  'breath_data',
  'lung_model',
  'cycle_breath_data',
  'cycle_breath_model',
  'cycle_breath_plot',
])
  require(root + k + '.js');
const { CycleBreathModel: M, CycleBreathData: F } = globalThis.HWMStudio;
for (const command of [
  '운동 호흡 보정 150W 80rpm',
  '자전거 호흡 예측 150와트 80회전',
  'Cycle breathing: 150 W, 80 rpm',
  'exercise breath lab 150 watts 80 rpm',
])
  assert.deepEqual(M.request(command), { watts: 150, rpm: 80 });
assert.deepEqual(M.request('운동 호흡 보정'), {});
assert.deepEqual(M.request('cycling breath 100 W'), { watts: 100 });
for (const bad of [
  '운동 호흡 보정 99W',
  'Cycle breathing 150W 111rpm',
  'exercise breath 200',
  '운동 호흡 예측 150W 20분',
  'cycle breathing 199.2W',
])
  assert.equal(M.request(bad).invalid, true);
for (const bad of [
  null,
  '실내 자전거 100W 20분',
  '운동 호흡 보정값',
  'cycle breathe',
  'cycle breath' + ' '.repeat(500),
])
  assert.equal(M.request(bad), null);
const frozen = JSON.stringify(F);
const rows = [];
for (const site of M.sites) {
  const base = M.example(site);
  for (const watts of [...new Set([...Object.keys(F.sites[site].loads).map(Number), 105, 178, 200])]) {
    const p = { ...base, watts };
    const y = M.predict(p);
    assert.deepEqual(y, M.predict({ ...p, rpm: 63 }));
    const delta = M.predict({ ...p, frequency: p.frequency + 1 });
    for (const k of ['ventilation', 'oxygen']) assert.equal(y.stages.personal[k], delta.stages.personal[k]);
    assert(
      Math.abs(delta.stages.personal.frequency - y.stages.personal.frequency - F.model.alpha[1]) < 1e-10,
    );
    assert.equal(y.measuredLoad, Object.hasOwn(F.sites[site].loads, watts));
    const z = y.stages.personal;
    const start = M.sample(z, y.hr, 80, 0);
    const peak = M.sample(z, y.hr, 80, 0.41 * start.period);
    const end = M.sample(z, y.hr, 80, start.period);
    assert(start.rising && start.volume === 0);
    assert(Math.abs(peak.volume - z.tidal * 1000) < 1e-8);
    assert(end.volume < 1e-8);
    assert(Math.abs(peak.crank - 100 * (((peak.seconds * 80) / 60) % 1)) < 1e-8);
    assert.equal(peak.beat, (peak.seconds * y.hr) / 60);
    assert.equal(z.tidal, z.ventilation / z.frequency);
    const sweep = globalThis.HWMStudio.CycleBreathPlot.sweep;
    const plot = sweep(z, y.low),
      swap = sweep(y.low, z);
    assert.equal(plot.seconds, swap.seconds);
    assert.equal(plot.depth, swap.depth);
    assert.equal(plot.max, swap.max);
    assert.deepEqual(plot.reference, [swap.rise, swap.fall]);
    assert.equal(plot.project(0, start).y, 98);
    assert(Math.abs(plot.project(peak.phase, peak).x - Number(plot.peakX)) < 0.001);
    assert(Math.abs(plot.project(peak.phase, peak).v - 62) < 1e-9);
    const eps = 1e-5,
      at = (t) => M.sample(z, y.hr, p.rpm, t * start.period);
    for (const phase of [0.1, 0.3, 0.52, 0.9]) {
      const b = at(phase);
      const derivative = (at(phase + eps).volume - at(phase - eps).volume) / (2 * eps * start.period);
      assert(Math.abs(b.flow - derivative) < 0.0001);
      const { x, y, u, v } = plot.project(b.phase, b);
      assert(x > 13 && x < 223 && y >= 27 && y < 98 && u > 267 && u <= 382 && v >= 26 && v <= 98);
    }
    rows.push({ p, y });
  }
}
for (const [key, [lo, hi]] of Object.entries(M.limits)) {
  for (const v of [NaN, Infinity, '55', null, lo - 0.01, hi + 0.01])
    assert.throws(() => M.predict({ ...M.example(), [key]: v }), RangeError);
}
assert.throws(() => M.example('__proto__'), RangeError);
assert.throws(() => M.predict({ ...M.example(), site: 'nope' }), RangeError);
assert.equal(JSON.stringify(F), frozen);
assert.deepEqual(M.bundle().model, F.model);
assert(!('sites' in M.bundle()));
assert(!('anchor' in M.bundle()));
console.log(JSON.stringify(rows));
