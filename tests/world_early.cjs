'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
for (const k of ['effort_data', 'effort_response', 'early_data', 'early_response'])
  require(path.resolve(__dirname, '../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js'));
const { EarlyResponse: E, EarlyData: A, EffortData: D, EffortResponse: M } = globalThis.HWMStudio;
const saved = E.save();
assert.deepEqual(JSON.parse(saved), A.fit);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' vs ' + b);
for (const [key, row] of Object.entries(D.replay)) {
  const early = A.replay[key];
  const state = M.issue(row.history, row.before, row.after);
  const observed = E.forecast(state, early);
  const blind = E.forecast({ ...state, after: state.before }, early);
  assert.deepEqual(Object.keys(observed.issued), E.keys);
  const q = E.forecast(state, { emg: early.emg });
  assert.deepEqual(Object.keys(q.issued), [
    'ridge',
    'emg',
    'shared',
    'blindRidge',
    'blindEmg',
    'blindShared',
  ]);
  assert.deepEqual(q.issued.emg, observed.issued.emg);
  assert.deepEqual(q.issued.blindEmg, observed.issued.blindEmg);
  assert.deepEqual(E.forecast(state).issued.ridge, observed.issued.ridge);
  for (const k of E.hidden) assert.deepEqual(observed.issued[k], blind.issued[k]);
  assert.ok(Object.isFrozen(observed.issued.emg[0]));
  observed.issued.ridge.flat().forEach((v, j) => close(v, state.first.ridge.slice(2).flat()[j]));
  assert.equal(early.trace.length, 15);
  assert.deepEqual(early.forecasts.ridge, row.revised.keep);
  const custom = structuredClone(early);
  custom.trace[0].fill(8);
  assert.deepEqual(E.forecast(state, custom), observed);
  const changed = structuredClone(early);
  changed.emg[7] = 5;
  assert.throws(() => E.forecast(state, changed));
  assert.throws(() => E.forecast(state, { motion: Array(4) }));
  assert.throws(() => E.forecast({ ...state, history: [row.history[0]] }, early));
  assert.equal(E.save(), saved);
}
assert.deepEqual(E.ratios([0.125, 0.25, 0.5, 1, 2, 4, 8], 7), [-3, -2, -1, 0, 1, 2, 3]);
assert.throws(() => E.ratios([0], 1));
assert.throws(() => E.ratios([8.0001], 1));
assert.throws(() => E.ratios([NaN], 1));
assert.throws(() => E.ratios([true], 1));
