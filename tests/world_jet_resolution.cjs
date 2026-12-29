'use strict';
const assert = require('node:assert/strict');
globalThis.HWMStudio = {};
require('../src/human_worldmodel/studio3d/assets/hwm_jet_resolution.js');
const R = HWMStudio.JetResolution;
const near = (a, b, tol = 1e-8) => assert(Math.abs(a - b) < tol, a + ' != ' + b);

// A separate endpoint assignment. Each retained unit is included
// in the full input mean, the rest goes to the opposite edge.
function compare(input, ref, alt, seconds, width) {
  const S = R.create(input, ref, alt, seconds, width);
  for (const f of [0, 0.012, 8.94, 27, 38.7, 67, 76.7, 87, 91, 98.7, 99.995, 100]) {
    const kept = ref.map((x, i) => x + ((alt[i] - x) * f) / 100);
    let left = 0,
      right = 0,
      total = 0,
      mass = 0,
      otherL = 0,
      otherR = 0;
    for (let i = 0; i < input.length; i++) {
      const l = i - (i % width),
        r = Math.min(l + width, seconds / 60);
      left += kept[i] * l;
      right += kept[i] * r;
      mass += kept[i];
      total += input[i];
      otherL += (input[i] - kept[i]) * l;
      otherR += (input[i] - kept[i]) * r;
    }
    const p = S.at(f);
    if (mass < 1e-16) {
      assert.equal(p, null);
      continue;
    }
    near(p.low, left / mass - (left + otherR) / total);
    near(p.high, right / mass - (right + otherL) / total);
    if (Math.abs(p.low) > 1e-7 && Math.abs(p.high) > 1e-7) {
      assert.equal(
        S.windows.some(([a, b]) => f >= a && f <= b),
        p.direction === 0,
      );
    }
  }
}
let seed = 142;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (const width of R.widths) {
  for (let trial = 0; trial < 63; trial++) {
    const n = 1 + Math.floor(random() * 199);
    const a = Array.from({ length: n }, () => random() ** 4);
    const c = a.map((x) => x * random() * (trial % 2 ? 0.00016 : 1));
    compare(
      a,
      c,
      c.map((x) => x * random()),
      60 * (n - random()),
      width,
    );
  }
  compare([1, 2, 0, 0, 1, 3, 2], [0, 1, 0, 0, 0, 2, 1], [0, 0, 0, 0, 0, 0, 1], 420, width);
}
assert.deepEqual(R.create([1], [1], [1], 19, 1).windows, [[0, 100]]);
assert.equal(R.create([1], [0.5], [0], 53).at(100), null);
assert.equal(R.create([0], [0], [0], 51).at(1), null);
assert.deepEqual(R.create([], [], [], 0).windows, []);
assert.throws(() => R.create([0], [1], [0], 1), RangeError);
assert.throws(() => R.create([1], [1], [1], 121), RangeError);
assert.throws(() => R.create([1], [1], [1], 1, 7), RangeError);
assert.throws(() => R.create([1], [1], [1], 1).at(-1), RangeError);
