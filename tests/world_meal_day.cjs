'use strict';
const assert = require('node:assert/strict');
globalThis.HWMStudio = {};
for (const name of ['meal_hour_data', 'meal_hour_model', 'meal_day_data', 'meal_day_model', 'meal_probe'])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { MealDayModel: D, MealHourModel: H } = globalThis.HWMStudio;
const prompt = D.request('식전 하루 보정 초코파이 두 개 먹고 30분 뒤 20분 걷기');
assert.equal(prompt.mealDay, true);
assert.equal(prompt.updateText, '초코파이 두 개 먹고 30분 뒤 20분 걷기');
assert.equal(D.request('meal day: slow smoothie').updateText, 'slow smoothie');
assert.equal(D.request('직전 하루 보정').mealHour, true);
assert.equal(D.request('식전 24시간 보정').mealUpdate, true);
for (const s of [
  'meal daydream',
  '식전 하루 보정제',
  'meal hour',
  '식전 하루',
  'meal day ' + 'a'.repeat(481),
])
  assert.equal(D.request(s), null);
const demo = D.template();
const a = D.read(demo);
assert.equal(a.example, true);
assert.equal(a.timeline.length, 95);
assert.equal(a.filled, 92);
assert.deepEqual(a.raw, [96, 100, 120, 125]);
const day = Array.from({ length: 76 }, (_, i) => [i * 15 - 1440, i + 70]);
const tail = [
  [-15, 90],
  [-10, 95],
  [0, 122],
  [10, 345],
  [10.001, 107],
  [15, 116],
  [25.01, 113],
  [25.01, 123],
  [55, 125],
  [56, 127],
  [60, 145],
];
const file = (rows) => 'minute,glucose\n' + rows.map((row) => row.join(',')).join('\n');
const test = D.read(file([...day, ...tail].reverse()));
assert.deepEqual(test.raw, [92.5, 116, 118, 145]);
assert.equal(test.median, 107.5);
assert.equal(test.iqr, 37.5);
assert.deepEqual(a.moments, [0, 15, 30, 60]);
assert.deepEqual(test.moments, [0, 15, 25.01, 60]);
const { align } = globalThis.HWMStudio.MealProbe;
// Only simulation rows at or before the cursor may be read. Observation
// times are a display attribute. The inputs to the fit are still a prefix.
for (let minute = 0; minute <= 120; minute++) {
  const visits = [];
  const sample = (at) => {
    visits.push(at);
    assert.ok(at <= minute && Number.isInteger(at));
    return { blood: 80 + 2 * at, fluid: 105 + at };
  };
  const count = H.time(minute).length;
  const row = align(sample, minute, test.raw.slice(0, count), test.moments.slice(0, count), null);
  assert.equal(row.path.length, minute + 1);
  assert.deepEqual(
    visits,
    Array.from({ length: minute + 1 }, (_, i) => i),
  );
  assert.equal(row.dots.length, count);
  assert.equal(row.current.sensor === undefined, !H.clock.includes(minute));
  if (minute === 30) {
    assert.equal(row.current.sensor, 25.5);
    assert.equal(row.current.at, 25.01);
    assert.ok(Math.abs(row.current.fluid - 25.01) < 1e-10);
    assert.ok(Math.abs(row.current.difference - 0.49) < 1e-10);
    assert.ok(Math.abs(row.current.blood - 50.02) < 1e-10);
  }
  if (minute === 120) {
    const checked = align(sample, 120, test.raw, test.moments, -7);
    assert.deepEqual(checked.path, row.path);
    assert.deepEqual(checked.dots.slice(0, 4), row.dots);
    assert.equal(checked.current.difference, -127);
  }
}
const steady = () => ({ blood: 90, fluid: 84 });
assert.throws(() => align(steady, 59, a.raw, a.moments, null), /future/);
assert.throws(() => align(steady, 119, a.raw, a.moments, 33), /outcome/);
assert.throws(() => align(steady, 120, null, null, 1), /outcome/);
for (const bad of [NaN, 55, 60.01]) {
  assert.throws(() => align(steady, 60, a.raw, [0, 15, 30, bad], null), /time/);
}
assert.equal(align(steady, 60, null, null, null).dots.length, 0);

assert.equal(test.timeline.filter((x) => x === null).length, 19);
assert.equal(D.read(file([...day.slice(0, 75), [-15.01, 145], ...tail])).filled, 76);
for (const [key, f] of [
  ['columns', demo.replace('minute,glucose', 'name,day')],
  ['columns', demo + '0,<x>\n'],
  ['columns', demo + 'a,1,3\n'],
  ['time', demo + '60.0001,110\n'],
  ['time', demo + '120,219\n'],
  ['time', demo + '-1440.1,119\n'],
  ['level', demo + '1,602\n'],
  ['history', file([...day.slice(1), [-1202, 86], ...tail])],
  ['baseline', file([...day, ...tail.slice(1), [-10, 97]])],
  ['early', file([...day, ...tail.slice(0, -2)])],
  ['size', 'z'.repeat(D.limit + 1)],
])
  assert.throws(() => D.read(f), { name: 'RangeError', message: key });
const cases = [];
for (const start of [85, 140, 235]) {
  const raw = [start, start + 35, start + 42, start + 20],
    ref = [5, 9, 13, 11, 7, 9, 10, 8];
  for (const median of [40, 110, 195]) {
    for (const iqr of [0, 35, 64]) {
      const predictions = {};
      for (const k of D.comparisons) {
        const [old, regular] = D.forecast(ref, raw, median, iqr, k, false, 60);
        const [base, scaled] = D.forecast(ref, raw, median, iqr, k, true, 120);
        assert.equal(regular.center, scaled.center);
        assert.deepEqual(base, old);
        assert.equal(old.cutoff, 60);
        for (const r of [base, regular, scaled]) {
          assert.equal(r.target, 120);
          assert.ok(Math.abs(Object.values(r.terms).reduce((a, b) => a + b) - r.center) < 1e-8);
          predictions[r.method] = [r.center, r.high - r.center, r.center - r.low];
        }
        const csv = H.csv([base, scaled]);
        assert.equal(csv.trim().split('\n').length, 3);
        assert.ok(csv.includes(k + ',60,120,60,'));
      }
      cases.push({ start, median, iqr, raw, ref, predictions });
    }
  }
  for (const age of [0, 30, 59, 121])
    assert.throws(() => D.forecast(ref, raw, 100, 20, 'fixed', false, age), RangeError);
  for (const bad of [raw.slice(0, 3), [...raw, 122], [90, 105, 123, NaN]])
    assert.throws(() => D.forecast(ref, bad, 100, 20, 'fixed', false, 60), RangeError);
  for (const [median, iqr] of [
    [19, 2],
    [NaN, 5],
    [110, -1],
    [110, Infinity],
  ])
    assert.throws(() => D.forecast(ref, raw, median, iqr, 'matched', false, 60), RangeError);
}
process.stdout.write(JSON.stringify({ cases, demo, example: a }));
