'use strict';
const assert = require('node:assert/strict');
globalThis.HWMStudio = {};
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const k of ['sweat_budget', 'scapula_data', 'thermal_network']) require(root + k + '.js');
const { SweatBudget: W, ThermalNetwork: T, ScapulaData: record } = HWMStudio;
function near(x, y) {
  assert.ok(Math.abs(x - y) < 1e-8, x + ' vs ' + y);
}
const all = (x) => Float64Array.from({ length: 17 }, () => x);
const area = all(0.1);
function specimen(power, cap) {
  return {
    sweatDemand: all(power),
    sweatCapacity: all(cap),
    evaporation: all(0.06 * cap + 0.94 * Math.min(power, cap)),
    respiratoryVapor: 8,
  };
}
const state = specimen(40.3, 20.15),
  x = W.minute(state, area);
near(x.liquid, 17);
near(x.sweat, 8.5);
near(x.demand[3], 1);
near(x.capacity[3], 0.5);
near(x.effective[3], 0.5);
near(x.skin, 8.5);
near(x.reference, 8.5 + 0.06 * 8.5 + 8 / 40.3);
const nil = W.minute(specimen(0, 20.15), area);
near(nil.skin, 0.06 * 8.5);
near(nil.liquid, 0);
near(nil.sweat, 0);
for (const q of [
  null,
  {},
  specimen(1, -1),
  specimen(0, 0),
  specimen(-1, 2),
  specimen(Infinity, 30),
  { ...state, condensation: true },
  { ...state, respiratoryVapor: NaN },
]) {
  assert.equal(W.minute(q, area), null);
}
const list = W.timeline({ points: [{}, specimen(0, 20.15), ...Array(5).fill(state), null, state], area });
assert.equal(list.length, 7);
near(list[6].total.liquid, 85);
near(list[6].total.sweat, 42.5);
assert.equal(W.windowMean(list, 4, 3), null);
assert.equal(W.windowMean(list, 7, 3), null);
assert.equal(W.windowMean(list, 6, 17), null);
near(W.windowMean(list, 5, 3).demand, 0.8);
near(W.windowMean(list, 6, 3).effective, 0.5);
const ref = record.visits.patch[0];
const prediction = W.estimate(ref[1]);
near(prediction[0], ref[2]);
near(prediction[1], ref[3]);
assert.deepEqual(W.estimate(0, [0, 3, 1, 2]), [0, 0]);
assert.equal(W.estimate(-1), null);
assert.equal(W.estimate(Infinity), null);
const env = T.create();
let limited = 0;
for (let t = 0; t < 35; t++) {
  const q = W.minute(env.step({ tdb: 33, tr: 33, rh: 85, par: 5, clo: 0.6, v: 0.2 }), env.area);
  assert.ok(q && q.liquid >= q.sweat);
  if (q.liquid > q.sweat) limited++;
  near(q.skin, 0.94 * q.sweat + q.diffusion);
}
assert.ok(limited > 0);
