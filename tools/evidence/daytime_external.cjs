// Prospective calculations for a retrospective external check. This program
// contains the protocols and fixed fits, and reads no evaluation outcomes.
'use strict';
const { solver, menus } = require('./daytime_probe.cjs');
const { strict: assert } = require('node:assert');
const models = { null: [0, 0], shipped: [0.22, 0], action: [0.33, 0], both: [0.33, 0.165] };
const fixed = { glucose: 46.748681898066785, insulin: 16.513761467889903 };
const snack = { duration: 5, amount: 47.6, protein: 1.5, fat: 0.7, sugars: 26.6, fiber: 2.3, gi: 0.65 };
const breakfast = {
  duration: 15,
  amount: 56.6,
  protein: 15.2,
  fat: 13.2,
  sugars: 23.2,
  fiber: 5.6,
  gi: 0.65,
};
const dinner = { duration: 15, amount: 90, protein: 34.2, fat: 32.2, sugars: 20.3, fiber: 9.9, gi: 0.65 };
const shift = { duration: 15, amount: 75, fat: 23.3, protein: 22.5, gi: 0.65 };
const day = [480, 780, 1080, 1320];
const night = [1080, 1320, 1620, 1920];
function condition(model, time, menu, options = {}) {
  const { low = 0, high = 120, method = 'signed', measure = 'glucose', prior = [], base = 0 } = options;
  const start = prior[0]?.[0] ?? time;
  const t = time - start;
  const meals = [...prior, [time, menu]].map(([at, data]) => model.makeEvent('meal', at - start, data));
  const vals = model.plan({}, meals, t + high, start % 1440).data[measure];
  let zero = method === 'total' ? 0 : vals[t];
  if (base < 0 && t) zero = vals[t + base];
  if (base > 0 && t) zero = vals.slice(t - base, t).reduce((a, b) => a + b, 0) / base;
  let sum = 0;
  for (let i = low; i <= high; i++) {
    const y = vals[i + t] - zero;
    sum += (i === low || i === high ? 0.5 : 1) * (method === 'positive' ? Math.max(0, y) : y);
  }
  return sum;
}
function predict(model) {
  const records = [];
  function record(id, measure, protocol, day, night) {
    const denominator = Math.abs(day) + Math.abs(night);
    const contrast = denominator ? (200 * (night - day)) / denominator : 0;
    records.push({ id, measure, protocol, day, night, contrast });
  }
  for (const prep of [false, true]) {
    const v = (at, delay, menu) =>
      condition(model, at, snack, { base: 30, prior: prep ? [[at - delay, menu]] : [] });
    record('snack', 'glucose', prep ? 'history' : 'fresh', v(625, 150, breakfast), v(1275, 180, dinner));
  }
  record(
    'chronotype',
    'glucose',
    'fresh',
    ...[420, 1200].map((at) => condition(model, at, menus.higher, { method: 'positive' })),
  );
  for (const measure of ['glucose', 'insulin']) {
    record(
      'oral',
      measure,
      'fresh',
      ...[480, 1200].map((at) => condition(model, at, menus.oral, { measure, method: 'total' })),
    );
    for (const pattern of ['fresh', 'day', 'night']) {
      const schedule = pattern === 'night' ? night : day;
      const areas = [480, 1320].map((clock) => {
        const at = schedule.find((x) => x % 1440 === clock);
        const prior = pattern === 'fresh' ? [] : schedule.filter((x) => x < at).map((x) => [x, shift]);
        return condition(model, at, shift, { measure, low: 30, high: 210, base: -30, prior });
      });
      record('shift', measure, pattern, ...areas);
    }
  }
  return records;
}
function generate() {
  const forecasts = {};
  for (const [key, [a, b]] of Object.entries(models)) forecasts[key] = predict(solver(a, b));
  for (const r of forecasts.null) if (r.protocol === 'fresh') assert.equal(r.contrast, 0);
  return { models, fixed, forecasts };
}
if (require.main === module) process.stdout.write(JSON.stringify(generate()) + '\n');
else module.exports = { generate };
