'use strict';
const assert = require('node:assert/strict');
const S = (globalThis.HWMStudio = {});
for (const name of ['lv_data', 'lv', 'pulse_data', 'pulse_wave', 'renal_inlet'])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const R = S.RenalInlet,
  P = S.PulseWave;
const near = (v, t, epsilon = 1e-8) => assert.ok(Math.abs(v - t) < epsilon, [v, t].join(' != '));
const before = P.solve(70, 72);
const base = R.solve({ events: null });
assert.deepEqual(before.q, base.beat.q);
assert.deepEqual(before.p, base.beat.p);
assert.deepEqual(R.ids, [38, 36]);
const delayed = R.solve({ events: [65, 138, 352, 1.5] });
const ordinary = R.solve();
for (let j = 0; j < 2; j++) {
  for (let ms = -10; ms < 863; ms += 9) {
    near(ordinary.at(j, ms).velocity, delayed.at(j, ms + 10).velocity);
    near(ordinary.at(j, ms).mean, base.at(j, ms).mean);
  }
}
const { share, diameter } = R.fixed;
for (const speed of [0.75, 1, 1.25]) {
  const scaled = R.solve({ width: diameter, fraction: share, speed });
  const { beat } = scaled;
  const rate = [0, 1].map((s) => scaled.at(s, 0).mean * 60);
  near(rate[0] + rate[1], 826);
  near(((scaled.at(0, 0).mean + scaled.at(1, 0).mean) * 500) / scaled.at(0, 0).area, 253.5);
  near(scaled.at(0, 320).diameter, diameter);
  near(scaled.at(1, 250).diameter, diameter);
  const ends = beat.model.rows.slice(1).filter((r) => r.load);
  near(
    ends.reduce((sum, r) => sum + beat.at(r.id, 1, 0.2).mean * 60, 0),
    70 * 72,
  );
  let stroke = 0;
  for (let k = 0; k < 256; k++) {
    const phase = k / 256;
    stroke += (beat.at(1, 0, phase).flow * 60) / (70 * 256);
    if (k % 17) continue;
    for (const row of beat.model.rows.slice(1)) {
      if (row.load) continue;
      const { flow, delta } = beat.at(row.id, 1, phase);
      let total = 0;
      for (const id of row.children) {
        const x = beat.at(id, 0, phase);
        total += x.flow;
        near(x.delta, delta);
      }
      near(total, flow);
    }
  }
  near(stroke, 72);
}
assert.strictEqual(P.solve(70, 72), before);
assert.deepEqual(before.model, P.tree());
for (const events of [
  [-1, 100, 300, 1],
  [0, 0, 320, 2],
  [60, 325, 325, 1],
  [55, 150, 865, 1],
  [44, 90, 286, NaN],
  [42, 200],
]) {
  assert.throws(() => R.inlet(events), RangeError);
}
for (const bad of [{ width: 0 }, { width: 8.4 }, { fraction: 0 }, { speed: 0 }, { fraction: NaN }])
  assert.throws(() => R.geometry(bad), RangeError);
for (const bad of [[], [[2, 0], ...R.inlet().slice(1)], [...R.inlet().slice(0, -1), [2, 2]]])
  assert.throws(() => P.response(before.model, 70, 72, bad), RangeError);
assert.throws(() => base.at(0, 20, 45), RangeError);
assert.throws(() => base.at(2, 20), RangeError);
