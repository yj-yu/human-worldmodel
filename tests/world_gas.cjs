'use strict';
const assert = require('node:assert/strict');
for (const name of 'dynamics breath_data lung_model gas_data gas_model'.split(' '))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { Dynamics: D, Gas: G, GasData: training } = globalThis.HWMStudio;
const near = (x, y, eps = 1e-8) => assert.ok(Math.abs(x - y) < eps, x + ' vs ' + y);
const person = { mass: 71.92, height: 175, hr: 57.31, glucose: 88.9, fitness: 44, flow: 3.7 };
const run = D.plan(person, [
  D.makeEvent('meal'),
  D.makeEvent('walk', 30, { amount: 5.5 }),
  D.makeEvent('run', 80, { amount: 9, duration: 25 }),
]);
const before = JSON.stringify(run.data);
const now = G.frame(run, 45);
assert.equal(now.method, 'fixed');
near(now.u, 910.986665, 1e-6);
near(now.c, 774.3386655, 1e-6);
near(now.flow.feCO2, 4.031419, 1e-6);
near(now.flow.feO2, 16.381958, 1e-6);
near(now.flow.output, 34.394096, 1e-6);
assert.equal(training.useLag, false);
assert.deepEqual(now.outside, []);
assert.deepEqual(G.frame(run, 45, { method: 'manual', uptake: 160, ventilation: 40, ratio: 1.4 }).outside, [
  'o2',
  'co2',
]);
assert.ok(training.transfer.mae.lag > training.transfer.mae.ratio);
let rows = 0;
for (const method of G.methods) {
  const values = G.series(run, { method, ratio: 0.93 });
  assert.equal(values.length, run.n + 1);
  for (let t = 0; t <= run.n; t++) {
    const row = G.frame(run, t, { method, ratio: 0.93 });
    const a = row.flow;
    assert(a);
    near(values[t].c, row.c);
    near(values[t].u, row.u);
    assert.equal(row.warm, method === 'lag' && !t);
    near(row.ve, (row.rr * row.tidal) / 1000);
    near(a.expired, (((1000 * row.ve * (760 - 47)) / 760) * 273.15) / 310.15);
    near(a.inspired - a.expired, row.u - row.c);
    near(a.inO - a.outO, row.u / row.rr);
    near(a.outC - a.inC, row.c / row.rr);
    near(a.outO + a.outC + a.inert, a.expired / row.rr);
    near(a.inO + a.inC + a.inert, a.inspired / row.rr);
    for (const p of [0, 0.13, 0.4, 0.41, 0.79, 1]) {
      const v = G.at(row, p);
      const k = v.balance;
      assert(k);
      near(
        k.storedO + k.storedC + k.storedInert,
        (a.inspired * v.inhale - a.expired * v.exhale) / row.rr - k.uptake + k.output,
      );
      near(k.storedO + k.uptake + k.outO, k.inO);
      near(k.storedC + k.outC, k.output + k.inC);
      if (p === 0 || p === 1) {
        for (const name of ['storedO', 'storedC', 'storedInert', 'rate']) near(k[name], 0);
        near(v.volume, 0);
      }
    }
    near(G.at(row, 0.41).volume, row.tidal);
    rows++;
  }
  for (const t of [0, 30, 31, 45, 61, 80, 81, 105, 106, run.n]) {
    const q = G.frame(run, t, { method });
    let pos = 0,
      neg = 0;
    const count = 4000;
    for (let k = 0; k < count; k++) {
      const f = (G.at(q, (k + 0.5) / count).balance.rate * q.breath.seconds) / count;
      if (f >= 0) pos += f;
      else neg -= f;
    }
    near(pos, q.flow.inspired / q.rr, 0.002);
    near(neg, q.flow.expired / q.rr, 0.002);
  }
}
const lowAir = structuredClone(run);
lowAir.data.ventilation[45] = 0.5;
const impossible = G.frame(lowAir, 45);
assert.equal(impossible.flow, null);
assert.equal(impossible.next, null);
assert.equal(G.at(impossible, 0.3).balance, null);
assert(G.frame(run, 45, { ventilation: 40, uptake: 160, method: 'manual', ratio: 1.4 }).flow.feO2 > 0);
const trial = G.frame(run, 45, {
  method: 'manual',
  frequency: 70,
  ratio: 0.89,
  ventilation: 130,
  uptake: 90,
});
near(trial.u, now.u * 0.9);
near(trial.c, trial.u * 0.89);
near(trial.tidal, (now.tidal * 1.3) / 0.7);
near(trial.rr, 0.7 * now.rr);
assert.equal(JSON.stringify(run.data), before);
const alt = structuredClone(run);
alt.data.oxygen[46] *= 1.8;
alt.data.ventilation[46] *= 0.75;
for (const method of G.methods) assert.deepEqual(G.frame(alt, 45, { method }), G.frame(run, 45, { method }));
alt.data.oxygen[44] *= 0.15;
assert.notEqual(G.frame(alt, 45, { method: 'lag' }).c, G.frame(run, 45, { method: 'lag' }).c);
assert.equal(G.frame(alt, 45, { method: 'ratio' }).c, G.frame(run, 45, { method: 'ratio' }).c);
for (const [k, value] of [
  ['method', 'future'],
  ['ratio', 2],
  ['ventilation', NaN],
  ['frequency', 0],
  ['uptake', '80'],
])
  assert.throws(() => G.frame(run, 0, { [k]: value }), RangeError);
for (const bad of [NaN, 1.5, -1]) {
  assert.throws(() => G.at(now, bad), RangeError);
  assert.throws(() => G.frame(run, bad), RangeError);
}
for (const cycle of [true, false]) {
  const s = G.csv(run, 45, { method: 'lag' }, cycle);
  assert(!/undefined|NaN|Infinity|patient|prompt|glucose/.test(s));
  const table = s
    .trim()
    .split('\r\n')
    .map((row) => row.split(','));
  assert.equal(table.length, cycle ? 102 : run.n + 2);
  assert(table.every((r) => r.length === table[0].length));
  if (cycle) near(+table.at(-1)[table[0].indexOf('delta_inert_ml')], 0);
  const header = table[0];
  const local = G.csv(run, 45, { method: 'manual', uptake: 160, ventilation: 40, ratio: 1.4 }, cycle)
    .trim()
    .split('\r\n');
  const sample = local[cycle ? 1 : 46].split(',');
  assert(sample[header.indexOf('outside_training_p01_p99')].includes('co2'));
  near(+sample[header.indexOf('manual_ratio')], 1.4);
  near(+sample[header.indexOf('ventilation_pct')], 40);
}
console.log(
  rows,
  'whole body gas balances, four methods, phase integrals and forecast information verified.',
);
