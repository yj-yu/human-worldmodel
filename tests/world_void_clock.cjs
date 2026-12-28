'use strict';
const assert = require('node:assert/strict');
for (const name of 'dynamics home_uroflow void_curve_data void_clock'.split(' '))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { Dynamics: D, HomeUroflow: U, VoidClock: C, VoidCurveData: data } = globalThis.HWMStudio;
function near(a, b, tol = 1e-8) {
  assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b + ' tolerance ' + tol);
}
const plans = [
  D.makeEvent('void', 0, { amount: 50 }),
  D.makeEvent('water', 0, { amount: 240 }),
  D.makeEvent('meal', 1, { amount: 122 }),
  D.makeEvent('void', 6, { amount: 25 }),
  D.makeEvent('void', 30, { amount: 65 }),
  D.makeEvent('void', 76, { amount: 100 }),
  D.makeEvent('void', 120, { amount: 80 }),
];
function ledger(settings) {
  const run = D.plan({ renal: settings }, plans);
  return D.metabolism(run).renal;
}
const r = ledger({ delay: 5, initial: 80, concentration: 17 });
let n = 0;
for (const system of [
  r,
  ledger({ delay: 0, initial: 0 }),
  ledger({ delay: 15, trace: 0, initial: 600, concentration: 0 }),
  ledger({ delay: 3, threshold: 135, initial: 0, trace: 0.1 }),
]) {
  const copy = JSON.stringify(system);
  for (const t of [0, 1, 3, 5, 6, 7, 30, 61, 76, 77, 120, 121, 145]) {
    for (const pct of [null, 37, 100]) {
      const state = C.inventory(system, t, pct),
        a = state.sample;
      assert.equal(state.rows.length, t + 1);
      const parts = C.split(state, Math.floor(t / 3), Math.floor((2 * t) / 3));
      for (const group of [state.rows, parts]) {
        const sum = (k) => group.reduce((s, p) => s + p[k], 0);
        near(sum('ml'), system.beforeVolume[t]);
        near(sum('mg'), system.beforeMass[t]);
        near(sum('out'), a.ml);
        near(sum('released'), a.mg);
      }
      assert.equal(a.preview, !system.samples.some((x) => x.at === t && (pct == null || x.percent === pct)));
      near(a.ml + a.remaining, system.beforeVolume[t]);
      near(a.mg + a.residual, system.beforeMass[t]);
      if (!a.preview) {
        near(a.remaining, system.volume[t]);
        near(a.residual, system.mass[t]);
      }
      for (const row of state.rows) {
        if (row.kind === 'formed') {
          assert.equal(row.origin + state.delay, row.minute);
          near(row.water, system.formed[row.origin]);
          near(row.glucose, system.excreted[row.origin]);
        }
        if (row.minute < t && row.minute <= 76 && t > 76) assert.equal(row.survival, 0);
      }
      for (const key of ['volumeShare', 'massShare']) {
        const count = key === 'volumeShare' ? state.ml : state.mg;
        if (count)
          near(
            parts.reduce((s, p) => s + p[key], 0),
            1,
          );
        else assert.ok(parts.every((p) => p[key] === null));
      }
      n++;
    }
  }
  assert.equal(JSON.stringify(system), copy);
}
// Partial void at zero, then partial at t=6, including the first non-fasting arrival.
const state = C.inventory(r, 30);
const [start, prior] = C.split(state);
near(start.ml, 80 * 0.5 * 0.75);
near(start.mg, 80 * 0.17 * 0.5 * 0.75);
near(prior.ml, 5 * r.settings.background * 0.75);
near(state.rows[6].survival, 0.75);
near(state.rows[7].survival, 1);
assert.equal(state.rows[5].origin, null);
assert.equal(state.rows[6].origin, 1);
assert.equal(state.rows[30].origin, 25);
assert.equal(C.inventoryCsv(state).trim().split('\r\n').length, 32);
assert.throws(() => C.split(state, -1, 0), RangeError);
assert.throws(() => C.split(state, 4, 31), RangeError);
assert.throws(() => C.inventory(r, -1), RangeError);
assert.throws(() => C.inventory(r, 1, 0), RangeError);

const sample = {
  ml: 164,
  mg: 9.8,
  remaining: 32,
  residual: (32 * 9.8) / 164,
  at: 80,
  percent: 164 / 1.96,
  preview: false,
};
const priorProfile = U.profile(sample);
const basic = C.profile(sample);
for (let i = 0; i < 130; i++) assert.deepEqual(C.frame(basic, i / 8), U.frame(priorProfile, i / 8));
const expected = {
  game: 164 / 11.47,
  firstTime: 250 / 12,
  firstRoot: Math.sqrt(250 * 164) / 12,
  firstRate: 164 / 12,
};
for (const clock of C.timing)
  for (const shape of C.shapes) {
    const p = C.profile(sample, { clock, shape });
    if (clock === 'root') near(p.central, Math.sqrt(sample.ml) * data.scale);
    else if (clock === 'median') near(p.central, data.seconds);
    else near(p.total, expected[clock]);
    near(C.frame(p, p.start).fraction, 0.05);
    near(C.frame(p, p.end).fraction, 0.95);
    near(C.frame(p, -1).rate, 0);
    near(C.frame(p, p.total + 2).rate, 0);
    if (shape === 'pooled') {
      data.fraction.forEach((f, i) => {
        const t = p.start + (p.central * i) / 100;
        near(C.frame(p, t).fraction, f);
        near(C.frame(p, t - 1e-9).rate, C.frame(p, t + 1e-9).rate, 2e-6);
      });
    }
    const peak = C.frame(p, p.peak);
    let last = 0,
      total = 0;
    for (let i = 0; i <= 50000; i++) {
      const t = (p.total * i) / 50000;
      const x = C.frame(p, t);
      assert.ok(x.fraction >= last && x.rate >= 0 && x.rate <= peak.rate + 1e-8);
      total += (x.rate * p.total) / 50000;
      last = x.fraction;
      near(x.glucose + x.mass, sample.mg + sample.residual);
      near(x.out + x.left, sample.ml + sample.remaining);
      near(x.mgSec, (x.rate * 9.8) / 164);
      if (i % 1000 === 0) {
        const u = C.atFraction(p, x.fraction);
        near(u, t, 1e-6);
        near(C.frame(basic, C.atFraction(basic, x.fraction)).out, x.out);
      }
    }
    near(total, sample.ml, 2e-5);
    const trace = C.trace(p);
    assert.ok(trace.some((q) => q.t === p.peak));
    assert.equal(trace[0].cup, null);
    assert.equal(trace.at(-1).out, sample.ml);
    assert.equal(trace.at(-1).left, sample.remaining);
    const csv = C.csv(p)
      .trim()
      .split('\r\n')
      .map((s) => s.split(','));
    assert.equal(csv.length, trace.length + 1);
    assert.ok(csv.every((row) => row.length === csv[0].length));
    assert.equal(csv[1][5], p.calibrated ? '250' : '');
    assert.equal(csv[1][15], '');
    near(+csv.at(-1)[16], sample.mg / sample.ml / 10);
    const zero = C.profile({ ml: 0, mg: 0, remaining: 0, residual: 0 }, { clock, shape });
    assert.equal(zero.total, 0);
    assert.equal(C.frame(zero, 1).bladder, null);
    assert.equal(C.frame(zero, 1).cup, null);
  }
const tiny = { ...sample, ml: 12 };
assert.ok(C.profile(tiny, { clock: 'root' }).outside);
assert.ok(C.profile(tiny, { shape: 'pooled' }).outside);
assert.ok(!C.profile(tiny).outside);
for (const bad of [{ v0: 0 }, { q0: NaN }, { shape: 'unknown' }, { clock: 'other' }])
  assert.throws(() => C.profile(sample, bad), RangeError);
assert.throws(() => C.frame(basic, NaN), RangeError);
assert.throws(() => C.atFraction(basic, 1.1), RangeError);
console.log('Preserved', n, 'solver inventories, all timing / shape combinations and both CSV exports.');
