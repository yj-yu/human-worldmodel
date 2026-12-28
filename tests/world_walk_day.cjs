'use strict';
const assert = require('node:assert/strict');
for (const name of 'food_data foods dynamics prompt specimen oral_label meal_breaks walk_day'.split(' ')) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
}
const { Dynamics: D, WalkDay: W, MealBreaks: M, ScenarioPrompt: P, OralLabel: L } = globalThis.HWMStudio;
const e = D.makeEvent;
const near = (a, b, eps = 1e-8) => assert(Number.isFinite(a) && Math.abs(a - b) < eps, a + ' vs ' + b);
const person = {
  mass: 71.92,
  height: 175,
  hr: 57.31,
  glucose: 88.9,
  fitness: 44,
  flow: 3.7,
  renal: D.kidney(),
};
const sentence = '초코파이 한 상자 먹고 한 시간 뒤에 소변';
const request = W.request(sentence + ', 30분마다 2분씩 걷는 경우와 비교해줘');
assert.deepEqual(request, { text: sentence, options: { interval: 30, duration: 2 }, signal: 'glucose' });
const parsed = P.parse(request.text, { start: 480, height: 175, inspectBody: true });
const en = W.request(
  'eat a box of choco pies and pee one hour later, compare with 2 minutes of walking every 30 minutes',
);
assert.deepEqual(P.parse(en.text, { inspectBody: true }).events, parsed.events);
assert.deepEqual(en.options, request.options);
assert.deepEqual(W.request('내 일정에 45분마다 3분씩 시속 4km로 경사 5% 걷고 인슐린 비교해줘'), {
  text: '',
  options: { interval: 45, duration: 3, speed: 4, grade: 5 },
  signal: 'insulin',
});
assert.deepEqual(
  W.request('compare my day with 3 minutes of walking every 45 minutes at 4 km/h on a 5% grade').options,
  { interval: 45, duration: 3, speed: 4, grade: 5 },
);
for (const phrase of [
  '식후 30분마다 2분 걷기 실측 비교 보여줘',
  '30분마다 2분 걷기',
  '걷기 비교',
  '내 일정에 20분마다 2분 걷기 비교',
  '내 일정에 30분마다 2분 걷기 비교 후 달리기',
  '내 일정에 30분마다 30분 걷기 추가 비교',
  '보행 비교 10분 뒤 5분 걷기 vs 30분 뒤 5분 걷기',
  '내 일정에 30분마다 2분 걷기 경사 17% 비교',
  'compare my day with walking breaks every 45 minutes on a 22% grade',
  '물 500mL 마시고 1시간 뒤에 소변',
  'compare my day with running every 30 minutes',
  null,
  {},
])
  assert.equal(W.request(phrase), null, String(phrase));
const a = D.plan(person, parsed.events, 360);
const untouched = structuredClone(a);
const pair = W.trial(a, request.options);
assert.deepEqual(a, untouched);
assert.equal(pair.a, a);
assert(pair.a.flags.includes('mealRange') && pair.b.flags.includes('mealRange'));
assert.equal(pair.walks.length, 11);
assert.deepEqual(
  pair.a.events,
  pair.b.events.filter((q) => q.kind !== 'walk'),
);
assert.deepEqual(pair.a.person, pair.b.person);
assert.deepEqual(
  pair.samples.map((s) => s.at),
  [80],
);
assert.equal(pair.b.start, 480);
assert.equal(pair.grid.length, 361);
const run = D.plan(
  person,
  [...parsed.events, e('walk', 30, { amount: 4, duration: 2 }), e('walk', 60, { amount: 4, duration: 2 })],
  360,
);
assert.deepEqual(pair.b.samples, run.samples);
const sample = W.read(pair, 80),
  trace = W.trace(pair, 80);
assert.equal(sample.scheduled, true);
assert.deepEqual(trace, W.marked(pair));
near(sample.a.mg, 9.7995437582);
near(sample.b.mg, 8.669250485);
near(trace.a.mg, 3.9195557766);
near(trace.b.mg, 3.0241874991);
near(trace.b.fraction, trace.b.mg / sample.b.mg);
near(M.effect(pair, 'glucose').percent, -0.569177226);
near(M.effect(pair, 'insulin').percent, -1.866831699);
const chart = W.concentrations(pair);
for (const k of ['a', 'b']) {
  near(sample[k].ml, 164);
  near(sample[k].weightVolumePct, sample[k].mgDl / 1000);
  near(chart[k][80], sample[k].mgDl);
  near(W.read(pair, 79)[k].ml, 163.2);
  near(W.read(pair, 81)[k].ml, 0.8);
  assert(trace[k].low <= trace[k].mg && trace[k].mg <= trace[k].high);
  const daily = pair[k].data.glucose;
  let sum = 0;
  for (let m = 1; m < daily.length; m++) sum += (daily[m] + daily[m - 1]) * 0.5;
  near(M.effect(pair, 'glucose')[k], sum);
}
const csv = W.csv(pair)
  .trim()
  .split('\n')
  .map((r) => r.split(','));
assert.equal(csv.length, 3);
assert.deepEqual(
  csv.map((r) => r.length),
  [13, 13, 13],
);
assert.equal(csv[1][0], 'simulation');
assert.deepEqual(
  csv.slice(1).map((r) => Number(r[12])),
  [0, 2],
);
for (const key of ['grade', 'interval', 'speed', 'duration', 'anchor', 'carbs'])
  assert.throws(() => W.trial(a, { [key]: -1 }), RangeError);
for (const options of [
  { speed: 3.65 },
  { interval: 29 },
  { interval: 120.1 },
  { duration: 20 },
  { grade: NaN },
  { anchor: a.n },
  { anchor: 45.1 },
  { first: true },
]) {
  assert.throws(() => W.schedule(a, options), RangeError);
}
for (const minute of [-1, 1.5, 361, NaN]) {
  assert.throws(() => W.read(pair, minute), RangeError);
  assert.throws(() => W.trace(pair, minute), RangeError);
}
const delayed = W.trial(a, { anchor: 80 });
assert.deepEqual(delayed.samples[0].a, delayed.samples[0].b);
assert.equal(delayed.walks[0].at, 110);
assert.equal(delayed.walks.length, 9);
const other = [
  e('walk', 28, { amount: 4, duration: 5 }),
  e('water', 44, { amount: 350 }),
  e('void', 60, { amount: 40 }),
  e('asleep', 90, { duration: 25 }),
  e('coffee', 121),
  e('run', 150),
  e('cycle', 180, { duration: 30 }),
];
const busy = D.plan(person, [...parsed.events, ...other], 360, 1300);
const occupied = W.trial(busy);
assert.deepEqual(
  occupied.skipped.map((s) => s.kind),
  ['walk', 'void', 'asleep', 'coffee', 'run', 'cycle'],
);
assert.equal(occupied.walks[0].at, 210);
assert.equal(occupied.b.start, 1300);
assert.equal(occupied.samples.length, 2);
assert.deepEqual(occupied.a.samples, occupied.b.samples);
for (const k of Object.keys(occupied.a.data))
  assert.deepEqual(occupied.a.data[k].slice(0, 210), occupied.b.data[k].slice(0, 210), k);
const lower = W.read(occupied, 60);
near(lower.a.ml / 0.4, lower.a.ml + lower.a.remaining);
near(lower.a.mg / 0.4, lower.a.mg + lower.a.residual);
const full = W.trial(
  D.plan(
    person,
    Array.from({ length: D.maxEvents }, (_, i) => e('water', i, { amount: 12 })),
    240,
  ),
);
assert(!full.walks.length && full.skipped.every((s) => s.kind === 'limit'));
assert.deepEqual(full.a.data, full.b.data);
const small = W.trial(D.plan(person, [e('heat', 0, { duration: 6 })], 8));
assert(!small.walks.length && !small.samples.length);
assert.equal(W.trace(small, 5), null);
assert.equal(M.effect(small, 'glucose').percent, 0);
const opening = W.trial(D.plan({ ...person, renal: { initial: 0 } }, [e('void'), ...parsed.events], 220));
assert.equal(W.read(opening, 0).a.mgDl, null);
assert.equal(W.read(opening, 0).a.weightVolumePct, null);
assert.equal(W.trace(opening, 0).b.fraction, null);
assert.equal(W.concentrations(opening).b[0], null);
assert(!/NaN|undefined|Infinity|null/.test(W.csv(opening)));
const mixed = W.trial(D.plan(person, [e('meal', 120), e('void', 190), e('meal', 15), e('water', 10)], 285));
assert.equal(mixed.options.anchor, 15);
for (const k of ['a', 'b']) {
  const i = mixed[k].events.filter((e) => e.kind === 'meal').findIndex((e) => e.at === 15);
  const first = L.frame(L.solve(L.source(mixed[k], i)), 190);
  near(W.marked(mixed)[k].mg, first.tagged.mg);
  const shares = [0, 1].map((m) => W.marked(mixed, 0, m)[k].mg);
  assert(shares[0] + shares[1] <= mixed[k].samples[0].mg + 1e-8);
}
assert.deepEqual(a, untouched);
