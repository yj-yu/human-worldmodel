/* Forecast the aggregate 30-minute contrasts for Moore et al. (2024).
 * Keep this comparator fixed. The lift event is only the pre-existing
 * interface for passing a generic MET workload to the glucose equations.
 * Neither the animation nor any measured response supplies an input. */
'use strict';
const path = '../../src/human_worldmodel/studio3d/assets/hwm_';
for (const key of ['food_data', 'foods', 'dynamics']) require(path + key + '.js');
const D = globalThis.HWMStudio.Dynamics;
const profile = { age: 23.7, mass: 69.6, height: 170.7, glucose: 91 };
const durations = [0, 1, 3, 10];
const main = { spm: 100, eating: 15, gi: 0.65 };
const variants = [
  main,
  { ...main, spm: 90 },
  { ...main, spm: 110 },
  { ...main, eating: 5 },
  { ...main, gi: 0.5 },
  { ...main, gi: 0.8 },
];
function terms({ eating, spm, gi }, minutes, live = false) {
  const meal = D.makeEvent('meal', 0, {
    duration: eating,
    amount: (650 * 0.53) / 4,
    protein: (650 * 0.14) / 4,
    fat: (650 * 0.33) / 9,
    gi,
  });
  const oxygen = 3.5 + spm * (0.1 * 0.3 + (1.8 * 0.15 * (1 + 0.33)) / 2);
  const demand = oxygen / 3.5;
  if (!durations.includes(minutes) || !(3 <= demand && demand <= 8)) throw RangeError('Workload');
  const events = [meal];
  if (minutes > 0) {
    const at = eating + 28 - minutes;
    events.push(
      live
        ? D.makeEvent('stairs', at, { direction: 'both', rise: 150, amount: spm, duration: minutes })
        : D.makeEvent('lift', at, { amount: demand, duration: minutes }),
    );
  }
  return events;
}
function predict(variant, live = false) {
  const rows = durations.map((duration) => {
    const run = D.plan(profile, terms(variant, duration, live), 120, 540);
    const t = variant.eating + 30;
    const delta = (key) => run.data[key][t] - run.data[key][0];
    return { duration, glucose: delta('glucose'), insulin: delta('insulin') };
  });
  const cells = rows.map(({ duration, glucose, insulin }) => ({
    duration,
    glucose,
    insulin,
    contrastG: glucose - rows[0].glucose,
    contrastI: insulin - rows[0].insulin,
  }));
  return { ...variant, cells };
}
function report(live = false) {
  return (
    JSON.stringify(
      {
        engine: 'cfbf4152260dceaaefcb3f9e7016a1ba7efc5461',
        profile,
        variants: variants.map((row) => predict(row, live)),
      },
      (k, v) => (typeof v === 'number' ? Number(v.toFixed(6)) : v),
      2,
    ) + '\n'
  );
}
if (require.main === module) {
  const out = report();
  if (process.argv.includes('--check')) {
    const exact = require('node:fs').readFileSync(__dirname + '/meal_stairs_prior.json', 'utf8');
    require('node:assert/strict').equal(out, exact);
    if (process.argv.includes('--live')) require('node:assert/strict').equal(report(true), exact);
    console.log('Frozen mixed-meal forecasts match.');
  } else process.stdout.write(out);
}
module.exports = { terms, predict, report, profile, durations, variants };
