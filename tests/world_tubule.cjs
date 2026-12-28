'use strict';
const assert = require('node:assert/strict');
for (const module of ['food_data', 'foods', 'dynamics', 'specimen', 'tubule'])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + module + '.js');
const { Dynamics: D, Foods: F, Tubule: T, Specimen: S } = globalThis.HWMStudio;
const e = D.makeEvent;
const near = (x, y, tol = 1e-8) => assert.ok(Math.abs(x - y) < tol, `${x} vs ${y}`);
const profile = { mass: 71.92, height: 175, hr: 57.31, glucose: 88.9, fitness: 44, flow: 3.7 };
const pie = e('meal', 0, F.meal([F.entry('pie', 1, 'box')]));
const schedule = [pie, e('void', 80)];
const run = (renal = {}, events = schedule, n = 210) =>
  D.plan({ ...profile, renal: D.kidney(renal) }, events, n);
const b = T.build(run());
assert.equal(b.renal.glucoseStages.length, 4 * b.n);
assert.equal(b.minutes[0], null);
assert.equal(b.first, 39);
assert.equal(b.peak, 46);
const f = T.frame(b, 80),
  s = f.sample;
assert.equal(f.arrival, 85);
assert.equal(s.scheduled, true);
assert.equal(s.largest, 46);
near(s.value.ml, 164);
near(s.value.mg, 9.79954375824306);
near(s.value.mgDl, 5.97533155990429);
near(s.bladder.mg, 4.0005);
near(s.transit.mg, 0.16002);
near(s.trace, 4.102416599198277);
near(s.overflow, 1.5366071590447798);
near(f.minute.overflow, 0);
near(f.minute.filtered, 167.0375628552584);
assert.equal(s.contribution[75], 1);
assert.equal(s.contribution[76], 0);
assert.equal(s.contribution[80], 0);
assert.equal(b.renal.volume[80], 0);
assert.equal(T.frame(b, 81).sample.scheduled, false);
// Quadrature of the positive part of the uniform distribution independent
// of the model's analytic expression. Cover every kink and plateau.
const mean = 33700 / 139;
for (const threshold of [135, 171, 190, 230]) {
  const width = 2 * (mean - threshold);
  for (const trace of [0, 0.03, 0.12]) {
    const p = { threshold, trace, filtration: threshold === 171 ? 55 : 180 };
    for (const g of [
      0,
      10,
      threshold,
      threshold + 1e-9,
      threshold + width / 3,
      mean,
      threshold + width,
      431,
      600,
    ]) {
      const a = T.at(g, p),
        expected = D.filtrationAt(g, p);
      const steps = 16384;
      let integral = 0;
      for (let j = 0; j < steps; j++)
        integral += Math.max(0, g - threshold - ((j + 0.5) * width) / steps) / steps;
      near(a.overflow, (integral * p.filtration) / 100, 2e-7);
      near(a.trace, ((a.filtered - a.overflow) * trace) / 100);
      near(a.excreted, expected.excreted);
      near(a.reabsorbed, expected.reabsorbed);
      if (g >= threshold + width) near(a.reabsorbed, expected.maximum);
      if (g === 0) assert.equal(a.fraction, null);
      assert(a.saturated >= 0 && a.saturated <= 1);
    }
  }
}
// At a threshold crossing, using end glucose, or the mean glucose in
// place of the actual four values, cannot reproduce the RK4 total.
const first = b.minutes[39],
  stages = b.renal.glucoseStages.slice(4 * 38, 4 * 39);
assert(Math.min(...stages) < 190 && Math.max(...stages) > 190);
assert(first.overflow > T.at(first.filtered / 1.2).overflow);
near(
  first.overflow,
  stages.reduce((a, g, j) => a + ([1, 2, 2, 1][j] * T.at(g).overflow) / 6, 0),
);
const old = JSON.stringify(b.run);
const edited = T.compare(b, { threshold: 171 });
assert.equal(JSON.stringify(b.run), old);
assert.deepEqual(edited.run.events, b.run.events);
assert.deepEqual(edited.run.data.glucose, run({ threshold: 171 }).data.glucose);
near(T.frame(edited, 80).sample.value.mgDl, 28.856643946024448);
assert(edited.data.glucose[b.peak] < b.data.glucose[b.peak]);
// Partial voids, an empty opening bladder, opening urine unrelated to
// fasting glucose, a wide range of delays, and more than one meal.
const changes = [
  e('void', 0, { amount: 50 }),
  pie,
  e('void', 12, { amount: 30 }),
  e('water', 20, { amount: 340 }),
  e('void', 51, { amount: 25 }),
  e('walk', 55, { amount: 4.8 }),
  e('void', 73, { amount: 75 }),
  e('meal', 85, { amount: 70 }),
  e('void', 104),
  e('void', 146, { amount: 65 }),
];
for (const delay of [0, 1, 5, 15])
  for (const initial of [0, 320]) {
    const a = T.build(
      run(
        {
          threshold: 135,
          filtration: delay ? 55 : 180,
          initial,
          delay,
          trace: initial ? 0 : 0.12,
          concentration: 531.7,
        },
        changes,
      ),
    );
    for (const t of [0, 1, 12, 29, 39, 46, 50, 51, 52, 73, 74, 104, 105, 146, 162, 210]) {
      const v = T.frame(a, t),
        y = v.sample;
      assert.equal(v.bands.length, 12);
      const src = v.minute || v.instant;
      for (const [j, z] of v.bands.entries()) {
        if (j > 0) {
          near(z.low, v.bands[j - 1].high);
          assert(z.overflow <= v.bands[j - 1].overflow + 1e-10);
        }
        near(z.filtered, src.filtered / 12);
        near(z.filtered, z.reabsorbed + z.trace + z.overflow);
        assert(z.saturated >= 0 && z.saturated <= 1 + 1e-10);
      }
      if (!t) {
        assert.equal(v.minute, null);
        assert.equal(v.arrival, null);
        if (!initial) assert.equal(y.value.mgDl, null);
      }
      let sum = y.opening;
      for (let j = 1; j <= t; j++) {
        const mark = S.tagged(a, j, t);
        const amount = (y.scheduled ? mark.collected : mark.retained).mg;
        near(amount, a.minutes[j].excreted * y.contribution[j]);
        sum += amount;
      }
      near(sum, y.value.mg);
      const [cols, ...rows] = T.csv(a, t)
        .trim()
        .split('\n')
        .map((l) => l.split(','));
      assert.equal(rows.length, 2 + t);
      assert(
        rows.every(
          (l) =>
            l.length === cols.length && !l.some((v) => ['null', 'NaN', 'undefined', 'Infinity'].includes(v)),
        ),
      );
      for (const k of ['water_ml', 'opening_mg', 'overflow_mg', 'trace_mg', 'total_mg']) {
        const j = cols.indexOf('target_' + k);
        assert(j > 0);
        near(
          rows.reduce((x, r) => x + Number(r[j]), 0),
          {
            water_ml: y.value.ml,
            opening_mg: y.opening,
            overflow_mg: y.overflow,
            trace_mg: y.trace,
            total_mg: y.value.mg,
          }[k],
        );
      }
    }
  }
const uncoupled = T.build(D.plan(profile, schedule, 210));
assert.equal(T.frame(uncoupled, 40).coupled, false);
assert.equal(uncoupled.run.person.renal, undefined);
assert(!('glucoseStages' in uncoupled.run));
assert.throws(() => T.build(run(), D.metabolism(run({ threshold: 135 }))), RangeError);
for (const t of [undefined, -1, NaN, 1.3, b.n + 1]) assert.throws(() => T.frame(b, t), RangeError);
for (const option of [null, [], { delay: 1 }, { threshold: 300 }, { trace: 0.121 }, { filtration: NaN }])
  assert.throws(() => T.compare(b, option), RangeError);
assert.throws(() => T.at(-0.01), RangeError);
