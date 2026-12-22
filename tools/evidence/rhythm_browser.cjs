/* Local numerical check. Return only counts and maximum discrepancies. */
'use strict';
const fs = require('node:fs');
globalThis.HWMStudio = {};
require('../../src/human_worldmodel/studio3d/assets/hwm_rhythm_data.js');
require('../../src/human_worldmodel/studio3d/assets/hwm_rhythm.js');
const R = HWMStudio.Rhythm;
const input = JSON.parse(fs.readFileSync(0, 'utf8'));
const report = {};
function check(k, values, expected) {
  const item = (report[k] ??= { n: 0, missing: 0, max: 0 });
  if (values.length !== expected.length) throw new Error(k);
  for (let j = 0; j < values.length; j++) {
    const v = values[j],
      ref = expected[j];
    if (v === null && ref === null) {
      item.missing++;
      continue;
    }
    if (!Number.isFinite(v) || !Number.isFinite(ref) || Math.abs(v - ref) > 1e-9) throw new Error(k);
    item.max = Math.max(item.max, Math.abs(v - ref));
    item.n++;
  }
}
const keys = ['b', 'q', 'o', 'h', 'v'];
const encode = (arr) => Object.fromEntries(keys.map((k, i) => [k, arr[i]]));
const values = (y) => keys.map((k) => y[k]);
for (const [free, cadence, steps, early, expected] of input.walk) {
  for (const [method, ref] of Object.entries(expected))
    check(method, values(R.forecast(encode(free), cadence, steps, method, encode(early))), ref);
}
for (const [anchor, steps, previous, ref] of input.transfer)
  check(previous == null ? 'fixed' : 'successive', values(R.transfer(encode(anchor), steps, previous)), ref);
for (const [hz, chest, cue, expected] of input.phase) {
  for (const [t, y, v, z] of expected) {
    const next = R.transition({ chest, cue }, hz, t);
    check('transition', [...next.chest, ...next.cue], [...y, ...v]);
    check('equilibrium', R.target(next.cue, hz), z);
  }
}
process.stdout.write(JSON.stringify(report));
