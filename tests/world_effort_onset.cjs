'use strict';
const assert = require('node:assert/strict');
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const key of 'effort_data effort_response onset_data effort_onset'.split(' '))
  require(root + key + '.js');
const S = globalThis.HWMStudio;
const { EffortOnset: O, OnsetData: D } = S;
const eq = assert.deepEqual;

const fit = JSON.parse(O.save());
assert(!fit.replay);
eq(fit.bins, { now: 9, later: 12 });
assert.equal(Object.keys(D.replay).length, 10);
for (const [key, group] of Object.entries(D.replay)) {
  assert(group.n >= 5);
  const items = O.observed(key, 225);
  assert.equal(items.length, 16);
  for (const [i, item] of items.entries()) {
    const { issued, series } = item;
    eq(issued, (i - 7) * 15);
    assert.equal(O.observed(key, issued - 0.001).length, i);
    const now = O.observed(key, issued).at(-1);
    eq(now.later, null);
    eq(now.series, series.slice(0, 9));
    eq(O.observed(key, issued + 14.999).at(-1), now);
    eq(O.observed(key, issued + 15)[i], item);
    eq(item.series.length, 12);
    for (const mode of ['now', 'later']) {
      const seq = series.slice(0, fit.bins[mode]);
      const result = O.issue(seq, mode);
      const emg = O.issue(
        seq.map((r) => r.slice(0, 8)),
        mode,
        'emg',
      );
      const motion = O.issue(
        seq.map((r) => r.slice(8)),
        mode,
        'motion',
      );
      const waist = O.issue(
        seq.map((r) => [r[8]]),
        mode,
        'waist',
      );
      eq(emg, { emg: result.emg });
      eq(motion, { motion: result.motion, waist: result.waist });
      eq(waist, { waist: result.waist });
      for (const name of O.views) {
        assert(item[mode][name] >= 0 && item[mode][name] <= 1);
        assert(result[name] > 0 && result[name] < 1);
      }
    }
  }
}
const saved = O.observed('11-13', 30)[8];
eq(saved.now.both, D.replay['11-13'].frames[8].scores.now_both);
assert(saved.now.both > 0.74 && saved.later.both > 0.92);
assert.notEqual(O.issue(saved.series, 'later').both, saved.later.both);
assert.throws(() => O.observed('__proto__', 30));
assert.throws(() => O.observed('11-13', NaN));
assert.throws(() => O.issue(saved.series, 'now'));
assert.throws(() => O.issue(saved.series.slice(0, 9), 'later'));
assert.throws(() => O.issue(saved.series, 'later', '__proto__'));
assert.throws(() => O.issue(saved.series, 'later', 'emg'));
for (const bad of [null, undefined, NaN, Infinity, 3.0001, '2']) {
  const series = saved.series.map((r) => r.slice());
  series[8][11] = bad;
  assert.throws(() => O.issue(series, 'later'));
}
const incomplete = saved.series.slice();
delete incomplete[5];
assert.throws(() => O.issue(incomplete, 'later'));
eq(JSON.parse(O.save()), fit);
