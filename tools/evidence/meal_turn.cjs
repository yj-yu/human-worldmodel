// Exploratory stress test following MEAL_TIME_PROTOCOL.md. Repeat each
// schedule from scratch after inserting the extra event. This script
// does not alter the original 96 whole-meal comparisons.
'use strict';
const assert = require('node:assert/strict');
for (const k of 'food_data foods dynamics specimen oral_label jet_clock jet_allocation jet_trace jet_sources'.split(
  ' ',
))
  require('../../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
const { Dynamics: D, Foods: F, Jets: J, JetTrace: T, JetSources: U } = globalThis.HWMStudio;
const e = D.makeEvent;
const person = {
  mass: 71.92,
  height: 175,
  hr: 57.31,
  glucose: 88.9,
  fitness: 44,
  flow: 3.7,
  renal: D.kidney(),
};
let error = 0;
const near = (a, b) => {
  if (a === b) return;
  assert(Number.isFinite(a) && Number.isFinite(b));
  error = Math.max(error, Math.abs(a - b));
  assert(Math.abs(a - b) < 2e-7, a + ' ≠ ' + b);
};
function run(grams, exchange, minute, gap = 0, percent = 100) {
  const meal = e(
    'meal',
    0,
    grams === 300 ? F.meal([F.entry('pie', 1, 'box')]) : { amount: grams, duration: 20, gi: 0.65 },
  );
  const events = [meal];
  if (gap && percent) events.push(e('void', minute - gap, { amount: percent }));
  events.push(e('void', minute));
  const day = D.plan(person, events, minute + 1);
  const audit = D.metabolism(day),
    plan = J.create(audit.renal);
  const trace = T.create(day, plan, { audit, exchange });
  const q = trace.at(minute * 60),
    history = trace.history(q);
  const sheet = U.sheet(trace, q, history, 16);
  const shift = sheet.kept.center - sheet.entry.center;
  return { trace, q, sheet, shift };
}
function compare(start, gate, modified, percent) {
  const calc = gate.at(percent);
  const rerun = modified.q.target;
  for (const key of ['ml', 'mg', 'marked', 'share', 'mgDl']) near(rerun[key], calc[key]);
  const c = modified.sheet.c;
  for (let i = 0; i < c.n; i++) {
    near(c.input[i], start.sheet.c.input[i]);
    near(c.minutes[i], calc.minutes[i]);
  }
  near(modified.shift, calc.delta);
}
const results = [],
  reference = [];
for (const grams of [30, 75, 120, 300])
  for (const exchange of [0, 5])
    for (const minute of [50, 80, 140, 200, 260]) {
      const base = run(grams, exchange, minute);
      for (const gap of [90, 60, 45, 30, 15, 5, 1]) {
        if (gap >= minute) continue;
        const gate = U.earlier(base.trace, base.q, base.sheet, (minute - gap) * 60);
        const test = run(grams, exchange, minute, gap);
        compare(base, gate, test, 100);
        results.push({
          grams,
          exchange,
          minute,
          gap,
          base: base.shift,
          changed: test.shift,
          ml: test.q.target.ml,
          marked: test.q.target.marked,
          crossing: gate.crossing,
        });
        if (grams === 75 && exchange === 0 && minute === 140 && gap === 60) {
          for (const percent of [0, 40, 60, 80, 81, 82, 83, 90, 100]) {
            const result = run(grams, exchange, minute, gap, percent);
            compare(base, gate, result, percent);
            reference.push({
              percent,
              entry: result.sheet.entry.center,
              cup: result.sheet.kept.center,
              shift: result.shift,
              ...result.q.target,
            });
          }
        }
      }
    }
const flips = results.filter((r) => r.base < -1 && r.changed > 1);
const exemplar = flips.find((r) => r.grams === 75 && r.exchange === 0 && r.minute === 140 && r.gap === 60);
assert(exemplar);
const counts = {
  n: results.length,
  flips: flips.length,
  flips_30_120: flips.filter((r) => r.grams < 300).length,
  max_absolute_difference: error,
};
console.log(
  JSON.stringify(
    { counts, exemplar, reference, ...(process.argv.includes('--all') ? { results } : {}) },
    null,
    2,
  ),
);
