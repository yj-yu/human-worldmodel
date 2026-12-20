'use strict';
const check = require('node:assert/strict');
for (const name of [
  'food_data',
  'foods',
  'dynamics',
  'prompt',
  'rollout_data',
  'rollout',
  'rollout_world',
  'session',
]) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
}
const { Rollout: R, WorldSession: W, WorldRollout: L, Dynamics: D } = globalThis.HWMStudio;
const e = D.makeEvent;
const meal = e('meal', 17, { amount: 44, fat: 10, protein: 18, duration: 20 });
const run = D.plan(
  {},
  [
    e('sleep', 0, { amount: 1 }),
    e('coffee', 6),
    e('walk', 3, { duration: 27 }),
    meal,
    e('cycle', 63),
    e('lift', 150),
  ],
  360,
  1414,
);
const world = W.reset({ ...run, at: 25 });
const a = world.forecastSensors();
check.equal(a.held, 95);
check.equal(a.clock, 1439);
check.equal(a.terminal.clock, 119);
check.equal(a.state.clock, 1439);
check.equal(a.values.length, 24);
check.deepEqual(a.history[0], [90, 60]);
check.deepEqual(
  a.history.at(-1),
  ['glucose', 'hr'].map((k) => Array.from(run.data[k].slice(20, 25)).sort((a, b) => a - b)[2]),
);
check.equal(a.log.past.filter((b) => b.sleep).length, 12);
check.equal(a.log.past.at(-5).walk, 2 / 5);
check.deepEqual(a.log.ignored, ['coffee']);
check.equal(a.log.past.at(-2).carb, 44);
check.equal(a.log.past.at(-1).meal, undefined);
check.deepEqual(a.log.future[0], { walk: 1 });
check.deepEqual(a.log.future[7], { cycle: 2 / 5 });
check.equal(a.log.future.filter((b) => b.strength).length, 0);
check.equal(a.log.zeros, false);
check.deepEqual(a.values, world.forecastSensors().values);
check.deepEqual(a.state, world.forecastSensors(undefined, 'M').state);
check.notDeepEqual(a.values, world.forecastSensors(undefined, 'H').values);

const old = structuredClone(a.state);
const p = R.transition(a.state, a.log.future[0]);
check.deepEqual(a.state, old);
check.deepEqual(a.values[0], p.estimate);
check.deepEqual(p.state.level, a.state.level);
check.deepEqual(p.state.age, [1, 1]);
const q = R.transition(a.state, a.log.future[0], [141, null]);
check.equal(q.estimate, null);
check.equal(q.state.level[0], 2.05);
check.deepEqual(q.state.age, [0, 1]);
check.notDeepEqual(R.forecast(q.state, a.log.future.slice(1)).values, a.values.slice(1));
check.deepEqual(R.forecast(p.state, a.log.future.slice(1)).values, a.values.slice(1));
check.throws(() => R.forecast(a.state, a.log.future, 'J'), /policy/);
check.throws(() => R.transition(a.state, {}, [Infinity, 70]), /reading/);
check.throws(() => R.transition(a.state, { insulin: 0 }), /action/);
check.throws(() => R.encode(5, { walk: -1 }), /action/);
check.throws(() => R.encode(0, { carb: 10 }), /dose/);
check.throws(() => R.prime(0, []), /history/);
check.throws(() => R.forecast(a.state, Array(25)), /horizon/);
check.deepEqual(R.encode(5, { meal: true, carb: 300, fat: 70, protein: 24 }).slice(2, 6), [1, 3, 3, 0.96]);
check.deepEqual(R.encode(15, { meal: true, carb: 23, dose_known: false }).slice(2, 6), [1, 0, 0, 0]);
check.deepEqual(R.encode(5, { walk: 1 }, 'H').slice(2), Array(14).fill(0));
check.notDeepEqual(R.encode(10, {}, 'H'), R.encode(10, {}, 'F'));

// An unfamiliar sequence changes only its bin and subsequent estimates.
const event = e('meal', 41, { amount: 51, protein: 22, fat: 7 });
const branch = world.branch();
branch.apply('new-meal', event);
branch.apply('jog', e('run', 47, { amount: 9.6, duration: 7 }));
const b = branch.forecastSensors();
check.deepEqual(b.state, a.state);
check.deepEqual(b.values.slice(0, 3), a.values.slice(0, 3));
check.notDeepEqual(b.values[3], a.values[3]);
check.deepEqual(world.forecastSensors(null, 'H').values, branch.forecastSensors(null, 'H').values);
check.deepEqual(a.values, world.forecastSensors().values);
const trial = W.intervene(run, 25, { events: [event, e('run', 47, { amount: 9.6, duration: 7 })] });
const pair = L.compare(run, 25, { changed: trial.after });
check.deepEqual(pair.a, a.values);
check.deepEqual(pair.b, b.values);
check.throws(() => L.compare(run, 25, { changed: D.plan({}, []) }), /history/);
check.equal(L.csv(pair).trim().split('\n').length, 25);
const clipped = L.actions([e('meal', 8, { amount: 300, fat: 84, protein: 24 })], 3);
check.deepEqual(clipped.clipped, [
  { offset: 5, key: 'carb', grams: 300, limit: 150 },
  { offset: 5, key: 'fat', grams: 84, limit: 60 },
]);
const hot = W.intervene(run, 25, { events: [e('heat', 25), e('wind', 25), e('stress', 25)] });
const same = L.compare(run, 25, { changed: hot.after });
check.deepEqual(same.a, same.b);
check.notDeepEqual(hot.before.data.hr, hot.after.data.hr);

// Forbidden reads after the forecast origin throw, even on a later branch.
const guarded = { ...run, data: {} };
for (const k of ['glucose', 'hr']) {
  guarded.data[k] = new Proxy(
    {},
    {
      get: (_, i) => {
        check.ok(Number(i) < 25);
        return run.data[k][i];
      },
    },
  );
}
check.deepEqual(L.fromRun(guarded, 25).values, a.values);
const raw = L.template().replaceAll(',,', ',107.5,84').replace('-110,107.5,84', '-110,,84');
const data = L.parse('\ufeff' + raw);
const personal = L.fromRun({ ...run, data: null }, 25, data);
check.equal(personal.external, true);
check.equal(personal.held, 0);
check.equal(data[2][0], null);
check.deepEqual(world.forecastSensors(data), personal);
check.notDeepEqual(a.values, personal.values);
check.throws(() => L.parse(L.template()), /coverage/);
check.throws(() => L.parse(raw.replace('-5,', '0,')), /offset/);
check.throws(() => L.parse(raw.replace('-5,107.5,84', '-5,107.5,')), /coverage/);
check.throws(() => L.parse(raw.replace('mg_dl', 'mmol_l')), /header/);
check.throws(() => L.parse(raw.replace('107.5', '1e2')), /bounds/);
check.throws(() => L.parse(raw.replace('107.5', '401')), /bounds/);
check.throws(() => L.parse(raw.replaceAll('107.5', '')), /coverage/);
check.throws(() => L.parse(raw + '0,100,80'), /rows/);
check.throws(() => L.parse(' '.repeat(8500)), /rows/);
check.throws(() => L.parse(raw.replace('107.5', '<html>')), /bounds/);
check.throws(() => world.forecastSensors(data.slice(1)), /rows/);
