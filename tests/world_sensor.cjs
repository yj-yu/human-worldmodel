/* The isolated-meal forecast is observational. No hidden labels feed it. */
'use strict';
const assert = require('node:assert/strict');
for (const name of [
  'food_data',
  'foods',
  'dynamics',
  'meal_model',
  'pathway',
  'sensor_weights',
  'meal_sensor',
  'sensor_records',
  'prompt',
  'session',
]) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
}
const { Dynamics: D, MealSensor: A, SensorRecords: B, WorldSession: H } = globalThis.HWMStudio;
const meal = D.makeEvent('meal', 20, { amount: 70, fat: 14, protein: 10, fiber: 4 });
const run = D.plan(D.personOf(), [meal]);
const input = B.read(B.template());
assert.equal(input.baseline, 95);
assert.equal(input.kind, 'demo');
assert.equal(input.source, 'median');
const start = B.manual(95);
const synthetic = B.reference(run, meal);
assert.deepEqual(
  synthetic.points.map((x) => x.minute),
  [5, 10, 15, 20, 25, 30, 60, 120],
);
assert.equal(B.existing(run, meal, [{ minute: 15, hr: 50 }]), null);
assert.equal(
  B.existing(run, meal, [
    { minute: 15, glucose: 100 },
    { minute: 8, glucose: 102 },
    { minute: 39, glucose: 120 },
  ]).baseline,
  101,
);
assert.equal(B.existing(run, meal, [{ minute: 40, glucose: 120 }]).source, 'assumed');
const inspect = B.read('minute,glucose\n60,108\n60,110\n30,140\n10,110\n0,92\n59,127');
assert.equal(inspect.baseline, 92);
assert.equal(inspect.source, 'zero');
assert.equal(B.later(inspect, 60).glucose, 109);
assert.equal(B.later(inspect, 120), null);
assert.equal(B.later(B.read('minute,glucose\n0,92\n10,103\n62,105\n58,116'), 60).minute, 58);
assert.deepEqual(
  inspect.points.map((p) => p.minute),
  [10, 30, 59, 60],
);
for (const payload of [
  '',
  'minute,glucose\n0,90',
  'minute,glucose\n30,90',
  'm,g\n0,90\n30,100',
  'minute,glucose\n0,90\n31,100',
  'minute,glucose\n0,90\n5,101\n5,NaN',
  'minute,glucose\n0,88\n10,89\n20,=123',
  'minute,glucose\n0,88\n20,1e3',
  'minute,glucose\n0,88,4\n20,100',
  'minute,glucose\n0,88\n20,103\n123,103',
  'minute,glucose\n-16,88\n20,103\n0,91',
  'minute,glucose\n0,88\n' + '12,105\n'.repeat(301),
  'X'.repeat(70000),
]) {
  assert.throws(() => B.read(payload), RangeError);
}
assert.throws(() => B.edit(start, 30.001, 109), RangeError);
assert.throws(() => B.edit(start, 0, null), RangeError);
const changed = B.edit(input, 20, 150);
assert.equal(changed.kind, 'edited');
assert.equal(changed.points.length, input.points.length);
assert.equal(input.points[3].glucose, 108);
assert.equal(B.edit(changed, 20, null).points.length, input.points.length - 1);
const p = (state, cutoff = 30, e = meal) => A.project(e, state.baseline, state.points, cutoff);
const forecast = p(input);
assert.equal(forecast.count, 6);
assert.ok(forecast.at(60).band.action > 0);
assert.ok(forecast.at(120).band.timing > 0);
assert.deepEqual(forecast.at(90).band, {});
assert.throws(() => forecast.at(29), RangeError);
assert.throws(() => forecast.at(121), RangeError);
assert.deepEqual(p(input, 25).at(60).band, {});
assert.deepEqual(p(start).at(60).band, {});
assert.equal(p(start).at(60).fixed, p(start).at(60).fixed_update);
assert.ok(p(input, 30, D.makeEvent('meal', 0, { amount: 300 })).at(60).outside);
assert.deepEqual(p(input, 30, D.makeEvent('meal', 0, { amount: 300 })).at(60).band, {});
assert.deepEqual(p(changed, 19).targets(), p(input, 19).targets());
assert.notDeepEqual(p(changed, 20).targets(), p(input, 20).targets());
const future = { ...input, points: input.points.map((p) => (p.minute > 30 ? { ...p, glucose: 599 } : p)) };
assert.deepEqual(p(future).targets(), forecast.targets());
assert.equal(B.csv(forecast, future, false), B.csv(forecast, input, false));
assert.notEqual(B.csv(forecast, future, true), B.csv(forecast, input, true));
assert.equal(B.csv(forecast, future, true).trim().split('\n').length, 7);
const tracker = A.tracker(meal, 95);
tracker.observe(25, 115);
const first = tracker.forecast(60);
for (const args of [
  [20, 80],
  [25, 110],
  [31, 60],
  [30, NaN],
  [30, 601],
  [NaN, 100],
]) {
  assert.throws(() => tracker.observe(...args), RangeError);
}
assert.deepEqual(tracker.forecast(60), first);
assert.throws(() => tracker.forecast(24), RangeError);

// Changing readings after branching never edits the physical state or
// predictions on another branch. Clocks remain relative to this meal.
const session = H.reset({ events: [meal] });
const read = (m, y, w = session) => {
  w.advance(m);
  w.observe({ minute: m, value: y, method: 'CGM', unit: 'mg/dL' });
};
assert.throws(() => session.forecastMeal(0, 90), /meal/);
read(5, 87);
read(15, 93);
session.advance(20);
assert.equal(session.forecastMeal(0).baseline, 90);
assert.equal(session.forecastMeal(0).cutoff, 0);
assert.throws(() => session.forecastMeal(1, 90), /meal/);
read(25, 98);
const twin = session.branch();
const origin = twin.forecastMeal(0);
read(50, 120);
assert.deepEqual(twin.forecastMeal(0), origin);
read(50, 138, twin);
const a = session.forecastMeal(0),
  b = twin.forecastMeal(0);
assert.notDeepEqual(a.targets, b.targets);
assert.equal(a.targets[0].latest, 30);
assert.equal(b.targets[0].count, 2);
for (const key of ['values', 'urinary', 'tract'])
  assert.deepEqual(session.forecast(100)[key], twin.forecast(100)[key]);
assert.deepEqual(session.schedule(), twin.schedule());
read(80, 201);
assert.deepEqual(session.forecastMeal(0), a);
assert.equal(session.forecastMeal(0, 91).source, 'manual');
const absent = H.reset({ events: [meal], at: 20 });
assert.throws(() => absent.forecastMeal(0), /baseline/);

// The natural language path carries measurements to the dialog. Never turn
// a glucose reading into a nutrition field, event time or extra meal.
const parseSensor = (s) => globalThis.HWMStudio.ScenarioPrompt.parse(s);
const command = parseSensor('탄수화물 70g 먹고 식전 95, 15분 115, 30분 138 혈당 예측');
assert.equal(command.view, 'sensor-lab');
assert.equal(command.focus, 'glucose');
assert.equal(command.events.length, 1);
assert.equal(command.events[0].amount, 70);
assert.equal(command.events[0].at, 0);
assert.deepEqual(command.panel, {
  explicit: true,
  baseline: 95,
  points: [
    { minute: 15, glucose: 115 },
    { minute: 30, glucose: 138 },
  ],
});
const compare = parseSensor('sensor forecast baseline 95, at 30 min 138mg/dL, at 15 min 115');
assert.equal(compare.keep, true);
assert.deepEqual(compare.panel, { ...command.panel, explicit: false });
assert.equal(parseSensor('혈당 예측').keep, true);
assert.equal(parseSensor('forecast glucose for an apple').events[0].items[0].id, 'apple');
assert.equal(parseSensor('초코파이 한 상자 먹고 혈당 예측').events[0].amount, 300);
assert.equal(parseSensor('센서 예측 0분 95, 25.5분 130.5').panel.baseline, 95);
for (const obs of [
  '식전 88, 식전 90',
  '식전 92, 0분 100',
  '식전 99, 40분 130',
  '식전 4000',
  '15분 89, 15분 100',
  '20분 10.5mmol/L',
  '15분 100mg',
  '15분 100mg/L',
  '15분 100%',
  '15분 100mM',
  '15분 100 kg',
  '10분 100mL',
  '-15분 100',
  '15분 1e2',
  '식전 110, 15분 -130',
  '센서 105',
]) {
  assert.equal(parseSensor('초코파이 한 상자 ' + obs + ' 혈당 예측').error, 'sensor', obs);
}
