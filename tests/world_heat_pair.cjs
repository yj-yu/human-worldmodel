// Numerical contracts for the two interactive exposures. These are solver
// consistency checks, not observations of people or evidence of health effects.
'use strict';
const assert = require('node:assert/strict');
for (const name of 'dynamics thermal_network regional_heat sweat_budget heat_pair'.split(' '))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { Dynamics: D, RegionalHeat: H, HeatPair: P, SweatBudget: Q } = globalThis.HWMStudio;
const near = (a, b, tol = 1e-8) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b);
const person = { mass: 71.92, height: 175, hr: 57.31, glucose: 88.9, fitness: 44, flow: 3.7 };
const events = [D.makeEvent('meal'), D.makeEvent('walk', 30, { amount: 5.5 })];
const run = D.plan(person, events);
const original = JSON.stringify(run);
const input = P.initial(run, 45),
  pair = P.solve(run, {}, input);
for (const prompt of [
  '33도에서 습도 40%와 70%를 15분 비교해줘',
  '기온 33℃ 상대습도 40% vs 70% 15분간 비교해주세요',
  'Compare 40% vs 70% humidity at 33°C for 15 min.',
]) {
  assert.deepEqual({ at: 45, ...P.parse(prompt) }, input);
}
assert.deepEqual(
  P.parse('32.5도에서 습도 35%와 55%를 풍속 0.7m/s 10분 비교해줘'),
  P.parse('compare humidity 35% and 55% at 32.5 C and 0.7 m/s for 10 minutes'),
);
assert.equal(P.parse('32.5도에서 습도 35%와 55%를 풍속 0.7m/s 10분 비교해줘').rooms[1].air, 0.7);
for (const line of [
  '33도에서 습도 4 0%와 70%를 15분 비교해줘',
  '33도에서 습도 40%와 70%를 15분 비교해줘 그리고 물 200mL',
  'Compare 40% vs 70% humidity at 33°C for 15 min with fever',
  null,
])
  assert.equal(P.parse(line), null);
assert.throws(
  () => P.windowFor(run, { at: 45, ...P.parse('33도에서 습도 40%와 110%를 15분 비교해줘') }),
  RangeError,
);
assert.equal(pair.experiment.apply, 'add');
assert.equal(pair.experiment.at, 45);
assert.equal(pair.experiment.end, 60);
assert.equal(pair.experiment.wind, false);
assert.equal(P.initial(run, run.n).at, run.n - 15);
assert.equal(P.initial(D.plan({}, [], 8), 8).duration, 8);
const before = H.trace(run);
function replay(pair, common, choices) {
  for (const [i, branch] of pair.branches.entries()) {
    const event = pair.experiment.events[i];
    // Use an actual scheduled event in a freshly simulated day as the reference.
    const day = D.plan(pair.run.person, [...common, event], pair.run.n, pair.run.start);
    const reference = H.trace(day, choices);
    assert.equal(branch.heat.points.length, pair.run.n + 1);
    assert.equal(branch.heat.points[0].nodes.length, 85);
    assert.deepEqual(branch.heat, reference);
    assert.deepEqual(branch.sweat, Q.timeline(reference));
  }
}
replay(pair, events, {});
for (const { heat } of pair.branches) {
  assert.deepEqual(heat.points.slice(0, 46), before.points.slice(0, 46));
  assert.equal(heat.points[46].room.temperature, 33);
  assert.equal(heat.points[60].room.temperature, 33);
  assert.equal(heat.points[61].room.temperature, 22);
  assert.notDeepEqual(heat.points[65].skin, before.points[65].skin);
}
const margin = P.read(pair, 60, 'gap');
near(margin.values[0][3], -0.06188559);
near(margin.values[1][3], 0.13576582);
near(margin.readings[0].step.sweat, 3.83775, 0.0001);
near(margin.readings[1].step.sweat, 3.469, 0.0001);
near(P.read(pair, 65, 'skin').values[1][3], 33.293556, 0.00001);
assert.equal(P.fields.length, 10);
for (const field of P.fields) {
  const initial = P.read(pair, 45, field);
  assert.equal(initial.largest, null);
  assert.deepEqual(...initial.values);
  const { values, largest, blocked } = P.read(pair, 60, field);
  assert.equal(blocked, null);
  const diff = values[0].map((v, i) => Math.abs(values[1][i] - v));
  assert.equal(largest, diff.indexOf(Math.max(...diff)));
}
assert.equal(P.read(pair, 0, 'gap').blocked, 'start');
assert.equal(P.read(pair, 0, 'skin').blocked, null);
assert.throws(() => P.read(pair, 60, 'not a field'), RangeError);
const rooms = input.rooms;
const same = P.solve(run, {}, { ...input, rooms: [rooms[0], rooms[0]] }, pair);
assert.strictEqual(same.branches[0], same.branches[1]);
assert.strictEqual(same.branches[0], pair.branches[0]);
assert.equal(P.read(same, 60, 'gap').largest, null);
const changed = P.solve(run, {}, { ...input, rooms: [rooms[0], { ...rooms[1], humidity: 55 }] }, pair);
assert.strictEqual(changed.branches[0], pair.branches[0]);
assert.notStrictEqual(changed.branches[1], pair.branches[1]);
const choices = { clo: 0.4, collar: true, sex: 'female', fat: 25 };
assert.notStrictEqual(P.solve(run, choices, input, pair).branches[0], pair.branches[0]);
// Wind overrides both rooms during its scheduled subinterval. An exact
// replacement must not lose the adjacent exposure or the scheduled headwind.
const common = [
  ...events,
  D.makeEvent('wind', 49, { amount: 2, duration: 4 }),
  D.makeEvent('heat', 37, { duration: 8 }),
];
const scheduled = D.plan(person, [...common, pair.experiment.events[1]], 120);
const existing = P.initial(scheduled, 60);
assert.deepEqual(existing, input);
assert.equal(P.initial(scheduled, 45).at, 37);
const counter = P.solve(scheduled, choices, existing, pair);
assert.equal(counter.experiment.apply, 'replace');
assert.equal(counter.experiment.wind, true);
for (const { heat } of counter.branches) {
  assert.equal(heat.points[50].room.air, 2);
  assert.equal(heat.points[54].room.air, 0.2);
}
replay(counter, common, choices);
assert.equal(P.windowFor(scheduled, { ...existing, at: 48 }).apply, 'overlap');
assert.equal(P.windowFor(scheduled, { ...existing, at: 60 }).apply, 'add');
const full = D.plan(
  person,
  Array.from({ length: D.maxEvents }, (_, i) => D.makeEvent('water', i, { amount: 100 })),
);
assert.equal(P.windowFor(full, input).apply, 'count');
for (const swap of [
  { at: -1 },
  { at: 45.5 },
  { at: run.n },
  { duration: 0 },
  { duration: 2.25 },
  { duration: 481 },
  { rooms: [] },
  { rooms: [rooms[1]] },
  ...[
    { amount: 43 },
    { humidity: 101 },
    { air: 0 },
    { amount: '25' },
    { humidity: NaN },
    { air: Infinity },
  ].map((change) => ({ rooms: [rooms[0], { ...rooms[1], ...change }] })),
])
  assert.throws(() => P.solve(run, {}, { ...input, ...swap }), RangeError);

// When one arm leaves the vapor domain, preserve the other one and keep
// missing values missing, including in the minute export after the stop.
const extreme = P.solve(
  run,
  {},
  { ...input, rooms: [rooms[0], { amount: 35, humidity: 90, air: 0.2 }] },
  pair,
);
const stopped = P.read(extreme, 60, 'gap');
assert.deepEqual(stopped.reasons, [null, 'vapor']);
assert.equal(stopped.values[1], null);
assert.equal(stopped.largest, null);
assert.deepEqual(stopped.values[0], margin.values[0]);
const csv = P.csv(extreme, 3);
const rows = csv
  .trim()
  .split('\r\n')
  .map((s) => s.split(','));
assert.equal(rows.length, 1 + 2 * (run.n + 1));
assert.ok(rows.every((row) => row.length === rows[0].length));
assert.doesNotMatch(csv, /null|undefined|Infinity|NaN|[0-9]+:[0-9]+|walk|meal|height|age|mass/);
const row = (minute, b) => rows[1 + minute * 2 + Number(b)];
assert.deepEqual(row(45, 1).slice(0, 6), ['simulation', 'B', '3', '0', 'before', 'ok']);
assert.deepEqual(row(46, 1).slice(3, 6), ['1', 'exposure', 'vapor']);
assert.deepEqual(row(61, 1).slice(3, 6), ['16', 'after', 'vapor']);
assert.ok(
  row(run.n, 1)
    .slice(6)
    .every((v) => v === ''),
);
assert.equal(row(60, 0)[4], 'exposure');
near(+row(60, 0)[15], margin.readings[0].step.demand[3]);
near(+row(60, 0)[17], margin.readings[0].step.effective[3]);
assert.throws(() => P.csv(pair, -1), RangeError);
assert.equal(JSON.stringify(run), original);

// Grid regression at 1-minute resolution including cool-down. Surface rates
// in mg/cm²/min must integrate to the whole-body g/min value at every step.
const short = D.plan(person, events, 120);
let done = 0,
  stops = 0,
  prior;
for (const amount of [26, 29, 33, 35])
  for (const humidity of [30, 40, 50, 60, 70, 80, 90])
    for (const air of [0.2, 1, 2]) {
      prior = P.solve(short, {}, { ...input, rooms: [rooms[0], { amount, humidity, air }] }, prior);
      const { heat, sweat } = prior.branches[1];
      if (heat.blocked) {
        assert.equal(heat.blocked, 'vapor');
        assert.deepEqual([amount, humidity, heat.points.length], [35, 90, 46]);
        stops++;
      } else {
        assert.equal(heat.points.length, 121);
        done++;
      }
      for (let t = 1; t < heat.points.length; t++) {
        const rate = sweat[t];
        near(
          rate.effective.reduce((x, v, j) => x + v * heat.area[j] * 10, 0),
          rate.sweat,
        );
        for (const [i, x] of rate.effective.entries()) near(x, Math.min(rate.demand[i], rate.capacity[i]));
        near(heat.points[t].residual, 0, 1e-5);
      }
    }
assert.deepEqual([done, stops], [81, 3]);
