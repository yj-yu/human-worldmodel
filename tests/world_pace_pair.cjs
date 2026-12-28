'use strict';
const assert = require('node:assert/strict');
const archive = require('../tools/evidence/pace_pair.cjs');
for (const k of ['pace_pair_data', 'pace_pair'])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
const { PacePair: T, PacePairData: raw, LiveMotion, MotionCompare } = globalThis.HWMStudio;
function replay(p, pair) {
  const { run, option } = T.trial(p, pair);
  assert.equal(run.events.length, 1);
  assert.equal(run.n, 8);
  assert.equal(run.start, 0);
  assert.equal(run.events[0].grade, 0);
  assert.equal(run.events[0].duration, 5);
  assert.equal(run.events[0].amount, 3.218688);
  assert.equal(option.amount, pair === 'primary' ? 4.828032 : 5.632704);
  const model = MotionCompare.compile(run, LiveMotion.compile(run), 0, option);
  assert.equal(model.stop, 300);
  assert.equal(model.to, 480);
  return T.means(model);
}
const cases = [
  { age: 25, hr: 60, fitness: 44, mass: 72, height: 170 },
  { age: 78, hr: 78, fitness: 30, mass: 81, height: 158 },
];
for (const pair of ['primary', 'secondary']) {
  for (const p of cases) {
    const expected = archive.means(Object.freeze(p), false, 2, pair === 'primary' ? 3 : 3.5);
    const got = replay(p, pair);
    for (const k of T.labels) {
      assert.deepEqual(got[k], {
        a: expected[0][k],
        b: expected[1][k],
        change: expected[1][k] - expected[0][k],
      });
      for (const band of ['middle', 'older']) {
        assert.ok(T.record(pair, band, k).observed.n >= 36);
        raw[pair][band][k].observed.mean = 99999;
        raw[pair][band][k].default.mean = -99999;
      }
    }
    assert.deepEqual(got, replay(p, pair));
  }
}
assert.equal(T.record('secondary', 'older', 'hr').observed.n, 36);
assert.equal(T.record('secondary', 'older', 'oxygen').observed.n, 47);
assert.throws(() => T.trial({}, '__proto__'), RangeError);
assert.throws(() => T.record('primary', 'young', 'hr'), RangeError);
assert.throws(() => T.record('primary', 'middle', 'glucose'), RangeError);
