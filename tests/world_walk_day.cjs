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

// Keep drinks in the common prefix. Only an explicit comparison adds a drink to B.
const waterRequest = W.request(
  '초코파이 한 상자 먹고 한 시간 뒤에 소변, 시작 20분 후 물 400mL 추가해서 비교해줘',
);
const drinkOpts = { mode: 'water', water: 400, drinkAt: 20 };
assert.deepEqual(waterRequest, { text: sentence, options: drinkOpts, signal: 'bladder' });
assert.deepEqual(W.request('내 일정에 시작 20분 뒤 물 0.4리터를 더 마신 경우와 비교해줘').options, drinkOpts);
assert.deepEqual(W.request('compare my schedule with 0.4 L of water at minute 20').options, drinkOpts);
const bothOpts = { ...drinkOpts, mode: 'both', duration: 2, interval: 30 };
assert.deepEqual(
  W.request('내 일정에 시작 20분 뒤 물 400mL 추가하고 30분마다 2분씩 걷는 경우와 비교해줘').options,
  bothOpts,
);
assert.deepEqual(
  W.request('compare my day with 400 mL of water at minute 20 and 2 minutes of walking every 30 minutes')
    .options,
  bothOpts,
);
assert.equal(
  W.request('물 400mL 마시고 60분 뒤 소변, 30분마다 2분씩 걷기 비교해줘').text,
  '물 400mL 마시고 60분 뒤 소변',
);
for (const text of [
  '내 일정에 물 400mL 마시기',
  '내 일정에 물 2L 추가해서 비교해줘',
  '물 0mL 더 마신 경우와 비교해줘',
  'compare my day with 1.501 L of water',
  'compare my day with 400mL water at minute 1440',
  'compare my day with 400ml water and something else',
  'compare my day with 30.2ml water',
])
  assert.equal(W.request(text), null);
for (const opt of [
  { mode: 'unknown' },
  { water: 9 },
  { water: 1501 },
  { water: 53.9 },
  { drinkAt: -1 },
  { drinkAt: 1.1 },
  { drinkAt: 1440 },
])
  assert.throws(() => W.schedule(a, opt), RangeError);
const water = W.trial(a, drinkOpts),
  both = W.trial(a, bothOpts);
assert.equal(water.walks.length, 0);
assert.equal(both.walks.length, 11);
assert.deepEqual(water.drink, e('water', 20, { amount: 400 }));
assert.deepEqual(
  water.b.events.filter((x) => x.kind !== 'water'),
  a.events,
);
assert.deepEqual(W.checkpoint(a, water.drink), { minute: 79, voidAt: 80 });
assert.deepEqual(W.checkpoint(a, { at: 355 }), { minute: 360, voidAt: null });
assert.equal(W.condition(water), 'added_water');
assert.equal(W.condition(both), 'added_water_and_walks');
assert.equal(W.condition(pair), 'added_walks');
assert.equal(W.schedule(a, { ...drinkOpts, drinkAt: 80 }).blocked, 'void');
assert.equal(W.schedule(a, { ...drinkOpts, drinkAt: 360 }).blocked, 'late');
assert.equal(W.schedule(full.a, drinkOpts).blocked, 'limit');
assert.equal(
  W.schedule(D.plan(person, [e('asleep', 12, { duration: 30 })], 60), drinkOpts).blocked,
  'asleep',
);
assert.equal(W.schedule(D.plan(person, [e('walk', 20)], 50), drinkOpts).blocked, 'walk');
const clash = W.schedule(a, { ...bothOpts, drinkAt: 30 });
assert.deepEqual(clash.skipped, [{ kind: 'water', at: 30 }]);
assert.deepEqual(clash.walks, pair.walks.slice(1));
for (const [test, ml, mg] of [
  [water, 275.1194360618, 9.79954375824],
  [both, 266.2226421693, 8.66925048503],
]) {
  const sample = W.read(test, 80);
  near(sample.b.ml, ml);
  near(sample.b.mg, mg);
  const terms = W.terms(sample);
  near(terms.total, terms.volume + terms.mass);
  near(terms.total, (100 * mg) / ml - sample.a.mgDl);
  if (test === water) near(terms.mass, 0);
  const csv = W.csv(test)
    .trim()
    .split('\n')
    .map((r) => r.split(','));
  assert(csv.every((r) => r.length === 17));
  assert.equal(csv[2][2], W.condition(test));
  near(+csv[2][13], 400);
  near(+csv[2][14], 20);
  near(+csv[2][15] + +csv[2][16], terms.total);
}
assert.equal(W.terms(W.read(opening, 0)), null);
const extremes = (delay) =>
  W.trial(
    D.plan(
      { ...person, renal: { delay, initial: 0 } },
      [
        e('water', 3, { amount: 200, duration: 13 }),
        e('void', 20, { amount: 15 }),
        e('water', 50, { amount: 80 }),
        e('void', 91, { amount: 65 }),
        e('void', 119),
      ],
      120,
      1400,
    ),
    { ...bothOpts, drinkAt: 5, water: 1500 },
  );
for (const test of [water, both, pair, opening, extremes(0), extremes(15)]) {
  const rows = W.waterCsv(test).trim().split('\n');
  assert.equal(rows.length, 1 + test.grid.length * 3);
  for (const t of test.grid) {
    const state = W.balance(test, t);
    const d = state.delta;
    near(state.residual, 0, 1e-7);
    near(d.intake, test.drink && test.drink.at < t ? test.drink.amount : 0);
    near(d.intake, d.gut + d.absorbed);
    near(d.absorbed, d.sweat + d.produced + d.retained);
    near(d.produced, d.transit + d.stored + d.voided);
    const cols = rows[3 * (t + 1)].split(',');
    assert.equal(cols.length, 14);
    assert.deepEqual(cols.slice(0, 3), ['simulation', String(t), 'B-A']);
    near(+cols.at(-1), d.voided);
    const s = W.read(test, t),
      parts = W.terms(s);
    if (parts) {
      const inverse = W.terms({ a: s.b, b: s.a });
      near(parts.volume + parts.mass, s.b.mgDl - s.a.mgDl, 1e-7);
      near(parts.mass, -inverse.mass);
      near(parts.volume, -inverse.volume);
    } else assert.equal(s.a.ml * s.b.ml, 0);
  }
  assert.throws(() => W.balance(test, -1), RangeError);
}
assert.deepEqual(a, untouched);
