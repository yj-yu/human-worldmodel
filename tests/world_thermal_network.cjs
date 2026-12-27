'use strict';
const assert = require('node:assert/strict');
globalThis.HWMStudio = {};
require('../src/human_worldmodel/studio3d/assets/hwm_thermal_network.js');
require('../src/human_worldmodel/studio3d/assets/hwm_sweat_budget.js');
const budget = HWMStudio.SweatBudget.minute;
const T = HWMStudio.ThermalNetwork,
  reference = require('./thermal_reference.json');
function near(x, y, limit = 1e-8) {
  assert.ok(Math.abs(x - y) < limit, x + ' vs ' + y);
}
const sum = (v) => v.reduce((a, b) => a + b, 0);
let readings = 0,
  peak = 0,
  shiver = 0;
for (const { person, neutral, bmr, trials } of reference) {
  const m = T.create(person),
    env = {};
  near(m.neutral, neutral);
  near(m.bmr, bmr);
  const start = m.initial.nodes.slice();
  let x = m.initial;
  for (const q of trials) {
    Object.assign(env, q.inputs);
    for (let i = 0; i < q.steps; i++) {
      x = m.step(env, q.seconds);
      near(x.storage + sum(x.sensible) + sum(x.evaporation) + x.respiration, sum(x.heat));
      near(x.mean, sum(x.skin.map((v, i) => v * m.area[i])) / m.bsa);
      assert.ok(x.skinFlow.every((f) => f >= 0));
      shiver = Math.max(shiver, x.shivering);
    }
    assert.equal(q.nodes.length, 85);
    q.nodes.forEach((v, i) => {
      near(v, x.nodes[i], 1e-7);
      readings++;
      peak = Math.max(peak, Math.abs(v - x.nodes[i]));
    });
    const w = budget(x, m.area);
    assert.ok(w);
    near(w.reference / 60, q.gramsPerSecond, 0.000005001);
    near(w.skin, 0.94 * w.sweat + w.diffusion);
    near(w.sweat + w.diffusion + w.breath, w.reference);
    near(w.liquid, 10 * sum(w.demand.map((v, i) => v * m.area[i])));
    q.effective.forEach((a, i) => near(a, (w.effective[i] * m.area[i] * 10 * 2418) / 60, 0.005001));
    near(q.cardiac, x.cardiac, 0.050001);
    for (const key of ['generation', 'respiration', 'respiratoryVapor']) near(q[key], x[key], 0.005001);
    for (const key of ['skinFlow', 'evaporation', 'sweatCapacity'])
      q[key].forEach((v, i) => near(v, x[key][i], 0.005001));
  }
  assert.deepEqual(m.initial.nodes, start);
}
assert.equal(readings, 4080);
assert.ok(shiver > 1);
const m = T.create(),
  other = T.create();
m.initial.nodes.fill(-10);
assert.deepEqual(m.step({}), other.step({}));
for (const [key, value] of [
  ['v', -1],
  ['par', 0.9],
  ['v', Infinity],
  ['clo', Array(16).fill(0.5)],
  ['rh', NaN],
  ['tdb', 80],
  ['posture', 'bad'],
]) {
  assert.throws(() => m.step({ [key]: value }), RangeError);
}
assert.deepEqual(m.step({}), other.step({}));
const a = T.create(),
  b = T.create();
let x, y;
const v = Array(17).fill(0.1),
  clo = Array(17).fill(0.6);
for (let t = 0; t < 35; t++) {
  if (t === 30) v[1] = 3;
  clo[1] = 0;
  x = a.step({ v, clo });
  y = b.step({ v, clo: 0.6 });
  for (let i = 5; i < 8; i++) near(x.skin[i], x.skin[i + 3]);
}
assert.ok(x.skin[1] < y.skin[1] - 1);
const wet = T.create().step({ tdb: 40, rh: 100 });
assert.equal(wet.condensation, true);
assert.equal(budget(wet, m.area), null);
console.log(readings, 'node temperatures, peak residual', peak, '°C');
