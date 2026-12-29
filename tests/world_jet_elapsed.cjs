'use strict';
// Analytic continuous pool checks independent of the oral-label implementation.
const assert = require('node:assert/strict');
globalThis.HWMStudio = {};
require('../src/human_worldmodel/studio3d/assets/hwm_jet_elapsed.js');
const { JetElapsed: E } = globalThis.HWMStudio;
function check(x, y, tol = 2e-11) {
  assert.ok(Math.abs(x - y) <= tol * Math.max(1, Math.abs(y)), x + ' vs ' + y);
}
function fixture(r, irregular) {
  const n = 45,
    massKg = 75,
    B = 8600,
    I = 143,
    L = 17,
    U = 2.3,
    k = (I + r * massKg) / B;
  const cumulative = (lag, end = n) => {
    const open = Math.max(0, end - lag / 60);
    return ((U * L) / (I + r * massKg)) * Math.exp((-k * lag) / 60) * (open + Math.expm1(-k * open) / k);
  };
  const steps = [];
  for (let m = 0; m < n; m++) {
    let a = m * 60;
    for (const within of irregular ? [0.005, 15.47, 38.11, 51, 60] : [60]) {
      const b = m * 60 + within,
        dt = (b - a) / 60;
      steps.push({
        a,
        b,
        m,
        b0: B,
        b1: B,
        supply: I * dt,
        loss: I * dt,
        marked: L * dt,
        urine: U * dt,
        l: 0.52,
        r: 0.48,
      });
      a = b;
    }
  }
  const mg = cumulative(0),
    clock = { n, mg, massKg, r, steps };
  const curve = E.create(clock);
  for (const tau of [0, 0.000001, 2.66, 60, 120, 600.25, 900, 940.4123, 2611.1, 2699.9, 2700, 3500]) {
    check(curve.tail(tau), cumulative(tau) / mg);
    const { renal, share, mg: amount } = curve.profile(tau);
    check(amount, cumulative(tau));
    check(share, curve.tail(tau));
    let sum = 0;
    for (let j = 0; j < n; j++) {
      sum += renal[j];
      check(sum, cumulative(tau, j + 1));
    }
  }
  assert.equal(curve.inventory(0).share(0), null);
  const label = (t) => (L / (I + r * massKg)) * -Math.expm1((-k * t) / 60);
  for (const at of [1e-4, 0.005, 1, 57.9, 60, 70.13, 1102, 2699.8, 2700]) {
    const blood = curve.inventory(at),
      f = label(at);
    check(blood.mg, f * B);
    check(blood.retained, (f * U * -Math.expm1(-k * (n - at / 60))) / k);
    for (const age of [0, 0.1, 0.55 * at, 1.05 * at, 900]) {
      const share = age >= at ? 0 : (label(at - age) * Math.exp((-k * age) / 60)) / f;
      check(blood.share(age), share);
    }
  }
  assert.throws(() => curve.inventory(curve.end + 1), RangeError);
  assert.throws(() => curve.inventory(1).share(-1), RangeError);
  assert.equal(curve.tail(0), 1);
  const median = curve.median(0);
  check(cumulative(median) / mg, 0.5, 1e-9);
  check(median, E.create(clock).median(), 1.1e-6);
  for (const fail of [-1, NaN, Infinity]) assert.throws(() => curve.profile(fail), RangeError);
  assert.throws(() => E.create({ ...clock, mg: mg * 1.2 }), RangeError);
  assert.throws(() => E.create({ ...clock, steps: steps.slice(1) }), RangeError);
  return median;
}
for (const rate of [0, 1, 5]) check(fixture(rate, true), fixture(rate, false), 1e-7);
// All marked input precedes the lone loss. No input and no loss in
// the middle minute. The final minute drains a uniformly mixed pool.
{
  const s = (m, b0, b1, supply, loss, marked, urine) => ({
    m,
    a: 60 * m,
    b: 60 * m + 60,
    b0,
    b1,
    supply,
    loss,
    marked,
    urine,
    l: 1,
    r: 0,
  });
  const steps = [s(0, 400, 600, 200, 0, 200, 0), s(1, 600, 600, 0, 0, 0, 0), s(2, 600, 540, 0, 60, 0, 15)];
  const clock = { steps, n: 3, massKg: 70, r: 0, mg: 5 };
  const curve = E.create(clock);
  for (const d of [0, 60, 70, 90, 120, 130, 165, 180]) {
    const u = d / 60;
    const expected = u <= 1 ? 1 : u <= 2 ? 1 - 0.5 * (u - 1) ** 2 : 0.5 * (3 - u) ** 2;
    check(curve.tail(d), expected);
  }
  check(curve.median(2), 120, 1e-6);
  assert.throws(() => E.create({ ...clock, massKg: 0 }), RangeError);
  assert.throws(() => E.create({ ...clock, n: 2 }), RangeError);
  assert.throws(() => E.create({ ...clock, mg: 0 }), RangeError);
}
console.log('Continuous tails, all prefixes, median, boundaries and independent split invariance checked.');
