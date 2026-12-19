'use strict';
const assert = require('node:assert/strict');
require('../src/human_worldmodel/studio3d/assets/hwm_dynamics.js');
const D = globalThis.HWMStudio.Dynamics;
const p = D.personOf();
const e = D.makeEvent;
const eq = (a, b, tol = 1e-8) => assert.ok(Math.abs(a - b) < tol, a + ' != ' + b);

const { person, used, excluded } = D.fromPayload({
  subject: { body_mass_kg: 68.5 },
  world_state: { scales: { physiology: { resting_hr_bpm: 52, fasting_glucose_mg_dl: 333 } } },
});
assert.equal(person.hr, 52);
assert.equal(person.mass, 68.5);
assert.equal(person.glucose, p.glucose);
assert.deepEqual(used, ['mass', 'hr']);
assert.deepEqual(excluded, ['glucose']);
const rest = D.plan(p, [], 1440);
for (const [key, value] of Object.entries({
  hr: p.hr,
  glucose: p.glucose,
  energy: 0,
  breaths: p.breaths,
  flow: p.flow,
  insulin: 6.5,
  water: 0,
  sweat: 0,
  caffeine: 0,
})) {
  assert.ok(
    rest.data[key].every((x) => x === value),
    key + ' drifts at rest',
  );
}

const meal = e('meal', 20),
  walk = e('walk', 50),
  run = e('run', 60);
const fed = D.plan(p, [meal]).data;
const both = D.compare(p, [meal, walk], [meal]);
const workout = D.plan(p, [run]).data;
assert.ok(fed.glucose.slice(0, 21).every((g) => g === p.glucose));
assert.ok(fed.gut[20] === 0 && fed.gut[21] > 0);
assert.ok(fed.glucose[72] > fed.glucose[45] && fed.glucose[72] > fed.glucose[120]);
assert.ok(fed.insulin[90] > 6.5 && fed.insulin[340] < 7);
assert.ok(Math.max(...fed.glucose) > Math.max(...both.current.data.glucose));
assert.ok(both.current.data.glucose[75] < fed.glucose[75]);
assert.deepEqual(both.current.data.glucose.slice(0, 51), fed.glucose.slice(0, 51));
assert.ok(both.effects.glucose.delta < 0);
assert.ok(Math.max(...D.plan(p, [{ ...meal, gi: 0.35 }]).data.glucose) < Math.max(...fed.glucose));
assert.ok(Math.max(...D.plan(p, [meal], 360, 1140).data.glucose) > Math.max(...fed.glucose));
assert.ok(Math.max(...D.plan(p, [meal, e('sleep', 0, { amount: 4 })]).data.glucose) > Math.max(...fed.glucose));
assert.ok(D.plan(p, [e('sleep', 0, { amount: 4 })]).data.pressure[0] > rest.data.pressure[0]);
assert.ok(D.plan(p, [e('stress')]).data.glucose[30] > p.glucose);
assert.ok(workout.glucose[88] < p.glucose && workout.glucose[88] > p.glucose - 12);
assert.ok(workout.hr[60] === p.hr && workout.hr[62] > p.hr && workout.hr[90] > workout.hr[62]);
assert.ok(workout.hr[91] < workout.hr[90] && workout.hr[150] < p.hr + 0.01);
assert.ok(D.plan({ ...p, fitness: 58 }, [run]).data.hr[85] < workout.hr[85]);
assert.ok(D.plan(p, [e('heat'), { ...run, at: 15 }]).data.hr[40] > workout.hr[85]);
assert.ok(workout.energy[60] === 0 && workout.energy[120] > workout.energy[90]);
eq(workout.oxygen[85], 33.5);
eq(workout.flow[85], p.flow + (5 * 30 * p.mass) / 1000);
eq(workout.sweat.at(-1), 500 * (0.4 + (0.9 * 33.5) / p.fitness));
eq(workout.sweat.at(-1), -workout.water.at(-1));
const w = D.plan(p, [e('water', 5)]).data.water;
eq(w[5], 0);
assert.ok(w[6] > 0 && w[6] < 300);
eq(w.at(-1), 300, 1e-5);
const java = D.plan(p, [e('coffee', 5), e('coffee', 60)]).data.caffeine;
eq(java[5], 0);
eq(java[60], D.caffeine(55, 100, p.mass));
eq(java[240], D.caffeine(235, 100, p.mass) + D.caffeine(180, 100, p.mass));
assert.ok(java.at(-1) < java[135]);

const impacts = D.contributions(both.current);
for (const id of Object.keys(D.metrics)) {
  eq(impacts[1].data[id][75], both.current.data[id][75] - both.base.data[id][75]);
}
assert.ok(both.bands.hr.high[72] > both.bands.hr.low[72]);
assert.deepEqual(both, D.compare(p, [meal, walk], [meal]));
const all = [
  e('sleep', 0, { amount: 3 }),
  meal,
  e('coffee', 5),
  walk,
  run,
  e('heat'),
  e('water', 240),
  e('lift', 900),
  e('cycle', 1060),
  e('stress', 75),
];
assert.throws(() => D.check(all), /overlap/);
const full = D.compare(
  p,
  all.map((a) => (a === run ? { ...run, at: 80 } : a)),
  [],
  420,
  1440,
);
for (const [key, values] of Object.entries(full.current.data)) {
  const { low, high } = full.bands[key];
  for (let i = 0; i <= 1440; i++) {
    assert.ok(Number.isFinite(values[i]) && low[i] <= values[i] && high[i] >= values[i], key + ' at ' + i);
    if (key !== 'water') assert.ok(values[i] >= 0);
  }
}
assert.ok(D.plan({ ...p, fitness: 19 }, [run]).flags.includes('capacity'));
assert.ok(D.plan(p, [e('meal', 1439)]).flags.includes('tail'));
for (const bad of [
  [e('run', 0, { amount: 40 })],
  [e('meal', 0, { gi: 0 })],
  [e('walk', 0, { duration: NaN })],
  [e('lift', 0, { duration: 1.5 })],
  [e('coffee', -1)],
  [e('coffee', 3000)],
  [e('water', 0, { amount: Infinity })],
  [e('sleep', 3)],
  [e('sleep'), e('sleep')],
  [{ kind: 'constructor' }],
  [...Array(17).fill(e('water'))],
])
  assert.throws(() => D.check(bad), RangeError);
assert.throws(() => D.plan({ hr: 0 }, []), /hr/);
assert.throws(() => D.plan(p, [run], 70), /time/);

const obs = D.parseMeasurements('\uFEFFminute,hr,glucose\r\n90,,87\r\n0,65,95\r\n90,68,');
assert.deepEqual(obs, [
  { minute: 0, hr: 65, glucose: 95 },
  { minute: 90, hr: 68, glucose: 87 },
]);
assert.deepEqual(D.evaluate(rest, obs, 'glucose'), { count: 2, mae: 4, bias: -1 });
assert.equal(D.evaluate(rest, [], 'hr'), null);
assert.equal(D.evaluate(D.plan(p, [], 60), obs, 'hr').count, 1);
for (const bad of [
  'name,hr\n0,65',
  'minute,glucose\n0,=1+2',
  'minute,hr\n0,65\n0,66',
  'minute,hr\n0,-1',
  'minute,hr\n1.5,53',
  'minute,hr\n1441,54',
  'minute,glucose\n0,',
  'minute,hr,glucose\n1,50,abc',
])
  assert.throws(() => D.parseMeasurements(bad), RangeError);
