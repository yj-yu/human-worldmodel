const assert = require('node:assert/strict');
require('../tools/atlas/renderer_probe.js');

const check = globalThis.checkSettledBath;
const a = Uint8Array.of(21, 54, 115, 255, 17, 54, 154, 255);
function change(i, delta = 1) {
  const copy = a.slice();
  copy[i] += delta;
  return copy;
}
const b = change(2);
for (const p of [a, b]) {
  let count = 0;
  const result = check(a, b, () => (++count === 3 ? [b, a] : [p, p.slice()]));
  assert.equal(count, 4);
  assert.deepEqual(result.initial, [115, 116]);
  assert.equal(result.stable, p[2]);
}
// A consistent single-bit difference, switching between two entire
// images and a new change in either renderer must all remain failures.
assert.throws(() => check(a, b, () => [a, b]), /identical/);
let n = 0;
assert.throws(() => check(a, b, () => (++n % 2 ? [a, a] : [b, b])), /identical/);
for (const mismatch of [change(1), change(2, 2), change(6), a.slice(4)]) {
  let draws = 0;
  assert.throws(() => check(a, b, () => (++draws === 4 ? [a, mismatch] : [a, a])), /New/);
}
const two = change(2);
two[6]++;
for (const mismatch of [change(0), change(1), change(2, 2), change(3, -1), two, b.slice(0, 4)]) {
  assert.throws(() => check(a, mismatch, () => [a, a]), /Unexpected/);
}
