/* Simulation only. The Node process has no study identifiers or outcomes. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
// The study predates the tracer observer. Use the exact study bytes even
// in a shallow checkout, independently of the interactive day's version.
const engine = path.join(__dirname, 'frozen', 'hwm_dynamics_meal_breaks.js');
const schedule = path.join(__dirname, 'frozen', 'hwm_meal_breaks.js');
const hash = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const digest = hash(engine);
if (digest !== '51d9e960486aa02de0a841dad82c32415a577d12e104269eb7d44f8b6c4cec00') {
  throw new Error('Reproduce with the locked dynamics file in MEAL_BREAKS_PLAN.md');
}
if (hash(schedule) !== '33bdd4730774d1ed405a0c4504c34dc8213ad032622056121711f5088ebffbb1') {
  throw new Error('Reproduce with the archived schedule in frozen/README.md');
}
require(engine);
require(schedule);
const M = globalThis.HWMStudio.MealBreaks;
const dense = Array.from({ length: M.minutes + 1 }, (_, i) => i);
const options = {
  primary: {},
  half: { share: 0.5 },
  four_fifths: { share: 0.8 },
  gi45: { gi: 0.45 },
  gi85: { gi: 0.85 },
  fast_meal: { eat: 5 },
  alternative: { carbs: 180, fat: 33, protein: 26 },
  level: { grade: 0 },
  extra_break: { first: true },
};
const profiles = JSON.parse(fs.readFileSync(0, 'utf8'));
if (!Array.isArray(profiles) || !profiles.length) throw new Error('profiles');
function predict(input) {
  if (
    Object.keys(input).sort().join(',') !== 'age,height,mass' ||
    !Object.values(input).every(Number.isFinite)
  )
    throw new Error('profile keys');
  const results = {};
  for (const [name, config] of Object.entries(options)) {
    const pair = M.trial(input, config);
    if (pair.walks.length !== (config.first ? 12 : 11)) throw new Error('schedule');
    const entry = (results[name] = {});
    for (const key of M.endpoints) {
      const summary = M.effect(pair, key);
      const value = (entry[key] = { log: summary.log });
      if (name === 'primary') {
        value.sample = [pair.a, pair.b].map((run) => M.draws.map((min) => run.data[key][min]));
        value.dense = M.effect(pair, key, dense).log;
      }
    }
  }
  return results;
}
process.stdout.write(
  JSON.stringify({
    engine: digest,
    grid: M.draws,
    inputs: M.defaults,
    settings: options,
    predictions: profiles.map(predict),
  }),
);
