'use strict';
// Compare the seconds view to the untouched solver and the two-body
// inventory at the same fraction. A rate change cannot double-spend fluid.
const assert = require('node:assert/strict');
for (const k of 'math food_data foods dynamics session home_map home_sun home_day home_air home_hob home_pedal meal_model pathway pair_organs home_uroflow'.split(
  ' ',
)) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
}
const S = globalThis.HWMStudio,
  { HomeDay: H, HomeMap: M, HomeUroflow: U, Foods: F } = S;
const near = (a, b, eps = 2e-10) => assert(Math.abs(a - b) < eps, [a, b].join(' vs '));
for (const phrase of [
  '최근 배뇨 과정 보여 줘',
  '요속 곡선',
  '소변 기록',
  'replay my last uroflow',
  'urine flow',
  'show void replay',
])
  assert(U.request(phrase));
for (const phrase of [
  '소변',
  '물 200mL 마시고 소변',
  '최근 배뇨 과정 보고 밥 먹기',
  'void in an hour',
  'pee',
  'urine flow 2',
])
  assert(!U.request(phrase));
const at = (d, id, action) => H.use(d, M.stations[id][0], id, action);
const start = H.initial({ start: 1420 });
const meal = at(start, 'table', { kind: 'meal', ...F.meal([F.entry('pie', 12)]) });
const one = at(H.wait(meal, 60), 'toilet', { kind: 'void', amount: 54 });
const day = at(H.wait(one, 40), 'toilet', { kind: 'void', amount: 100 });
const saved = JSON.stringify(day),
  ledger = S.Pathway.ledger(day.run);
assert.equal(day.at, 122);
assert.equal(U.samples({ ...day, at: 79 }).length, 0);
assert.equal(U.samples({ ...day, at: 90 }).length, 1);
const rows = U.samples(day);
assert.equal(rows.length, 2);
assert.equal(rows[0].at, 80);
near(rows[0].ml, 164 * 0.54);
for (const s of rows) {
  const a = s.at;
  for (const mean of [2, 11.47, 30]) {
    for (const peak of [15, 35, 80]) {
      for (const gap of [0, 0.5, 3, 8]) {
        const p = U.profile(s, { mean, peak, gap });
        near(p.total, s.ml / mean + gap);
        const trace = U.trace(p);
        const before = U.frame(p, 0),
          after = U.frame(p, p.total);
        assert.deepEqual(U.frame(p, -10), before);
        assert.deepEqual(U.frame(p, p.total + 10), after);
        assert.deepEqual(trace[0], before);
        assert.deepEqual(trace.at(-1), after);
        near(before.left, ledger.renal.beforeVolume[a]);
        near(before.mass, ledger.renal.beforeMass[a]);
        assert.equal(before.cup, null);
        assert.equal(before.rate, 0);
        assert.equal(after.rate, 0);
        near(after.out, s.ml);
        near(after.glucose, s.mg);
        near(after.cup, s.mgDl);
        assert.equal(after.left, s.remaining);
        assert.equal(after.mass, s.residual);
        assert.equal(after.bladder === null, s.percent === 100);
        if (gap) {
          const paused = U.frame(p, p.pulses[0].end + gap / 2);
          assert.equal(paused.rate, 0);
          assert.equal(paused.mgSec, 0);
          near(paused.out, s.ml * 0.6);
        }
        for (const pulse of p.pulses) {
          near(U.frame(p, pulse.top).rate, 2 * mean);
          near(U.frame(p, pulse.top).fraction, pulse.base + (peak * pulse.share) / 100);
          near(U.frame(p, pulse.start).rate, 0);
          near(U.frame(p, pulse.end).rate, 0);
          // Integrate each half independently of the analytic cumulative formula.
          for (const [a, b] of [
            [pulse.start, pulse.top],
            [pulse.top, pulse.end],
          ]) {
            const dt = (b - a) / 100;
            let ml = 0,
              mg = 0;
            for (let i = 0; i < 100; i++) {
              const f = U.frame(p, a + (i + 0.5) * dt);
              ml += dt * f.rate;
              mg += dt * f.mgSec;
            }
            near(ml, U.frame(p, b).out - U.frame(p, a).out);
            near(mg, U.frame(p, b).glucose - U.frame(p, a).glucose);
          }
        }
        let last = -1,
          previous = -1;
        for (const v of trace) {
          assert(v.t > last && v.out >= previous && v.rate >= 0);
          previous = v.out;
          last = v.t;
          const compare = S.PairOrgans.during(ledger, a, v.fraction);
          near(v.mass, compare.mass);
          near(v.left, compare.volume);
          near(v.mass + v.glucose, before.mass);
          near(v.left + v.out, before.left);
          if (v.left > 0) near(v.bladder, s.mgDl);
          if (v.out > 0) near(v.cup, s.mgDl);
        }
        const csv = U.csv(p)
          .trimEnd()
          .split('\r\n')
          .map((row) => row.split(','));
        assert.equal(csv.length, trace.length + 1);
        assert(
          csv.every(
            (row) => row.length === csv[0].length && !row.some((s) => /null|undefined|NaN|Infinity/.test(s)),
          ),
        );
        assert.equal(csv[1][11], '');
        near(Number(csv.at(-1)[12]), s.weightVolumePct);
        if (!s.remaining) assert.equal(csv.at(-1)[13], '');
      }
    }
  }
}
const empty = U.profile({ at: 0, ml: 0, mg: 0, remaining: 0, residual: 0 }, { gap: 3 });
assert.equal(empty.total, 0);
assert.equal(U.trace(empty).length, 1);
assert.equal(U.frame(empty, 1).bladder, null);
assert.equal(U.frame(empty, 1).cup, null);
assert.throws(() => U.frame(empty, NaN), RangeError);
for (const opts of [{ mean: 0 }, { gap: NaN }, { peak: 100 }, { mean: Infinity }])
  assert.throws(() => U.profile(rows[0], opts), RangeError);
assert.equal(saved, JSON.stringify(day));
