'use strict';
const check = require('node:assert/strict');
for (const module of ['food_data', 'foods', 'dynamics', 'prompt', 'session', 'scenario']) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + module + '.js');
}
const { WorldSession: W, Dynamics: D, ScenarioPrompt: Q, ScenarioFile: Files } = globalThis.HWMStudio;
const e = D.makeEvent,
  close = (a, b) => check.ok(Math.abs(a - b) < 1e-8, a + ' != ' + b);
const person = D.personOf({
  glucose: 93,
  renal: { initial: 173, delay: 7, threshold: 168, concentration: 7.4 },
  thermalSweat: true,
  walkGlucose: true,
});
const meal = e('meal', 1, { amount: 89, fat: 14, protein: 10, fiber: 6, moisture: 45, duration: 27 }),
  water = e('water', 6, { amount: 467, duration: 20 }),
  coffee = e('coffee', 3, { amount: 80, duration: 8 }),
  walk = e('walk', 12, { amount: 4.7, duration: 39 }),
  air = e('heat', 5, { amount: 34, humidity: 78, air: 0.5, duration: 62 }),
  stress = e('stress', 1, { duration: 32, amount: 8 }),
  sample = e('void', 76, { amount: 54 }),
  later = e('run', 90, { duration: 12 });
const events = [meal, water, coffee, walk, air, stress, sample, later];
const run = D.plan(person, events, D.span(events), 1407);
const world = W.reset(run);
check.equal(world.view().minute, 0);
check.throws(() => world.view(1), /future/);
const a = world.advance(20);
check.deepEqual(a.environment, { temperature: 34, humidity: 78, air: 0.5 });
check.equal(a.intake.kind, 'water');
close(a.intake.rate, 467 / 20);
check.equal(world.view(5).intake.kind, 'coffee');
check.equal(world.forecast(27).intake.kind, 'meal');
check.equal(world.forecast(28).intake, null);
for (const event of [meal, water, coffee, e('meal', 11), e('water', 23), e('coffee', 32)]) {
  const rates = Array.from({ length: 180 }, (_, t) => D.intakeRate(event, t));
  close(
    rates.reduce((m, x) => m + x, 0),
    event.amount,
  );
  check.ok(rates.slice(0, event.at).every((v) => v === 0));
}
check.equal(W.movements([e('meal', 41)], 51).intake.kind, 'meal');
check.equal(W.movements([e('meal', 41)], 87).intake, null);
check.deepEqual(W.reset(world.schedule()).view(), a);
check.equal(a.movement.elapsed, 8);
check.ok(a.tract.stomach > 0 && a.urinary.transitGlucose > 0);
check.throws(() => world.advance(19), /time/);
const baseline = world.forecast(75);
const history = world.view(19);
const observed = { method: 'CGM', value: 109, minute: 20, unit: 'mg/dL' };
for (const mod of [{ minute: 19 }, { minute: 21 }, { unit: 'mmol/L' }, { method: 'fingerstick' }, { value: 800 }])
  check.throws(() => world.observe({ ...observed, ...mod }));
check.equal(world.observe(observed), true);
check.equal(world.observe(observed), false);
check.throws(() => world.observe({ ...observed, value: 115 }), /duplicate/);
check.equal(world.view().sensor.value, 109);
check.deepEqual(world.view(19), history);
const after = world.forecast(75);
check.deepEqual(after.values, baseline.values);
check.deepEqual(after.urinary, baseline.urinary);
close(after.sensor.offset, (109 - a.values.glucose) * Math.exp(-55 / 45));
const fork = world.branch(20, { stop: ['exercise'] });
check.equal(fork.schedule().events.find((v) => v.kind === 'walk').duration, 8);
check.equal(fork.view().movement, null);
check.deepEqual(fork.view(19), history);
check.deepEqual(fork.view().tract, a.tract);
check.deepEqual(fork.view().urinary, a.urinary);
const forgotten = world.branch(19);
check.equal(forgotten.forecast(76).sensor.offset, 0);
const base = world.schedule();
base.events[0].amount = 0;
base.person.renal.delay = 1;
check.deepEqual(world.schedule().person, person);
check.deepEqual(world.schedule().events, events);
const beforeChange = fork.schedule();
for (const event of [
  e('water', 10),
  e('void', 76),
  { ...e('coffee', 23), units: 'bag' },
  e('run', 32, { amount: 77 }),
  e('heat', 25),
]) {
  check.throws(() => fork.apply('e1', event));
  check.deepEqual(fork.schedule(), beforeChange);
}
check.equal(fork.apply('e1', { kind: 'run', duration: 8, amount: 9 }), true);
fork.advance(24);
check.equal(fork.apply('e1', { kind: 'run', duration: 8, amount: 9 }), false);
check.throws(() => fork.apply('e1', { kind: 'run', duration: 6, amount: 9 }), /duplicate/);
check.equal(fork.view().movement.kind, 'run');
check.deepEqual(world.forecast(75), after);
const child = fork.branch();
check.equal(child.apply('e1', { kind: 'run', duration: 8, amount: 9 }), false);
child.observe({ ...observed, minute: 24, value: 122 });
check.equal(child.view().sensor.value, 122);
check.notEqual(fork.view().sensor.value, 122);
check.equal(child.view(20).sensor.value, 109);
const final = world.advance(115);
check.equal(final.clock, 82);
for (let t = 0; t <= 115; t++) {
  const v = world.view(t);
  for (const key in v.values) close(v.values[key], run.data[key][t]);
}
check.deepEqual(world.view(76).urinary.sample, run.samples[0]);
check.deepEqual(world.branch(20).advance(115), final);
const switched = W.intervene(run, 20, { mode: 'replace', events: [e('cycle', 20), e('void', 60)] });
check.deepEqual(switched.after.events.slice(0, 3), [meal, water, coffee]);
check.equal(switched.differences.hr.begin, 21);
check.equal(switched.first, 20);
check.deepEqual(switched.removed, [walk, air, stress, sample, later]);
check.equal(switched.after.samples[0].at, 60);
check.throws(() => W.intervene(run, 20, { mode: 'add', events: [e('cycle', 20)] }), /overlap/);
check.throws(() => W.intervene(run, 20, { mode: 'add', events: [e('water', 4)] }), /past/);
check.throws(() => W.intervene(run, 0, { events: [e('sleep', 0)] }), /past/);
check.throws(() => W.intervene(run, 20, { mode: 'add' }), /unchanged/);
check.throws(() => W.intervene(run, 0, { mode: 'stop', stop: ['exercise'] }), /inactive/);
check.throws(() => W.compare(run, switched.after, 30), /history/);
const variant = W.intervene(run, 18, { mode: 'stop', stop: ['heat'] });
check.equal(variant.after.events.find((v) => v.kind === 'walk').duration, 39);
check.equal(variant.after.events.find((v) => v.kind === 'heat').duration, 13);
check.equal(variant.before.samples.length, 1);
check.equal(variant.after.samples.length, 1);
const plan = Q.parse(W.relative('지금부터 15분 뒤 걷기 20분').text, { start: 480, after: 45 });
check.equal(plan.events[0].at, 60);
check.equal(W.stopRequest('운동을 멈춰'), 'exercise');
check.equal(W.relative('from now walk for 25 min').text, 'walk for 25 min');
check.equal(W.relative('지금부터 35도').text, '35도');
check.equal(W.relative('일단 15분 걷기').explicit, false);
check.equal(W.stopRequest('스트레스 중단'), 'stress');
check.equal(W.stopRequest('그냥 수영을 해'), null);
check.throws(() => W.reset({ events: [{ ...meal, units: 'g' }] }), /event/);
check.throws(() => W.intervene(run, 10, { events: [{ ...e('water', 10), weight: 1 }] }), /event/);
check.throws(() => W.reset().apply('lastNight', e('sleep', 0)), /past/);
check.throws(() => W.reset({ n: 20, events: [walk] }), /time/);
const prior = W.reset({ events: [e('sleep', 0, { amount: 4, earlier: [7, 5, 6] }), meal, walk] });
const change0 = prior.branch(0, { replace: true });
check.equal(change0.schedule().events.length, 1);
check.deepEqual(change0.view(), prior.view());
const last = W.intervene(D.plan(person, [], 1440), 1439, { events: [e('water', 1439)] });
check.equal(last.after.n, 1440);
check.ok(last.differences.water.begin === 1440);
check.throws(() => W.intervene(last.after, 1440, { events: [e('water', 1440)] }), /branch/);
for (const input of [
  '걷기를 멈추고 물을 250mL 마셔',
  '운동 그만하고 물을 250mL',
  'From now, stop walking and drink 250 mL of water',
]) {
  const { channel, text } = W.instructions(input, events, 20);
  check.equal(channel, 'exercise');
  check.deepEqual(Q.parse(text, { start: 480, after: 20 }).events, [e('water', 20, { amount: 250 })]);
}
check.throws(() => W.instructions('달리기 중단', events, 20), /inactive/);
check.throws(() => W.instructions('Stop walking', events, 80), /inactive/);
check.equal(W.instructions('식사 중단', events, 20).channel, 'meal');
check.throws(() => W.instructions('식사 중단', [e('meal', 20)], 20), /inactive/);
check.throws(() => W.instructions('10분 뒤 걷기 중단', events, 20), /interruption/);
check.equal(W.instructions('열 노출만 중단', events, 20).channel, 'heat');
check.deepEqual(run.events, events);
// Round-trip through the ordinary paired schedule, with and without a
// personal profile. No observations, user prompts or predicted output.
const saved = {
  ...switched.after,
  minute: 60,
  horizon: run.n,
  shortRun: false,
  referencePerson: null,
  metric: 'hr',
  assumed: switched.assumptions,
  pinned: run.events,
  pair: true,
  delta: false,
};
for (const profiles of [true, false]) {
  const encoded = Files.serialize(saved, profiles);
  check.ok(!/sensor|CGM|109\.0|observations/.test(encoded));
  const state = Files.settings(Files.parse(encoded), person, profiles);
  const replay = D.compare(state.person, state.events, state.pinned, state.start, state.horizon);
  check.deepEqual(replay.base.data, run.data);
  check.deepEqual(replay.current.data, switched.after.data);
}
// Exhaust the boundaries around ingestion, weather, changing work and
// voids. Every measured signal remains identical on the shared prefix.
for (const at of [0, 1, 5, 11, 12, 13, 20, 25, 30, 50, 51, 52, 66, 67, 75, 76, 77, 110, 200, 359]) {
  const a = W.intervene(run, at, {
    mode: 'replace',
    events: [e('heat', at, { amount: 29 }), e('water', at, { amount: 80 })],
  });
  check.ok(a.first === null || a.first >= at);
  const L = D.metabolism(a.before),
    R = D.metabolism(a.after);
  for (const group of ['terms', 'mass', 'renal'])
    for (const k of Object.keys(L[group])) {
      const column = L[group][k];
      if (!ArrayBuffer.isView(column)) continue;
      check.deepEqual(column.slice(0, at), R[group][k].slice(0, at));
    }
}
console.log('World session replay, clock, history, idempotency, sensors and paired futures passed');

// A stopped input publishes what was delivered. Keep the original rate
// exactly even if the fraction or a food sheet cannot round-trip in decimals.
const F = globalThis.HWMStudio.Foods;
const pie = e('meal', 0, F.meal([F.entry('pie', 1, 'box')]));
const mealText = '초코파이 한 상자를 20분 동안 먹다가 10분 만에 멈추고 한 시간 뒤 소변';
const cutPlan = Q.parse(mealText);
check.ok(cutPlan.ok);
check.deepEqual(cutPlan.events, [D.serve(pie, 10), e('void', 70)]);
check.equal(cutPlan.inspect, 70);
check.equal(cutPlan.events[0].items[0].grams, 234);
check.equal(cutPlan.events[0].sugars, 84);
check.deepEqual(Q.parse('동작 재생 ' + mealText).events, cutPlan.events);
check.deepEqual(
  Q.parse(mealText, { after: 87 }).events,
  cutPlan.events.map((x) => ({ ...x, at: x.at + 87 })),
);
check.deepEqual(
  Q.parse('Eat 4 Choco Pies over 20 min, stop eating after 10 minutes, then void 60 min later').events.map((r) => [
    r.amount,
    r.at,
  ]),
  [
    [50, 0],
    [100, 70],
  ],
);
check.deepEqual(Q.parse('물 400mL를 20분 동안 마시다가 5분 만에 멈춤').events, [
  D.serve(e('water', 0, { duration: 20, amount: 400 }), 5),
]);
check.deepEqual(
  Q.parse('커피 80mg을 10분 동안 마시다가 5분에 중단하고 15분 뒤 20분 걷기').events.map((r) => [r.amount, r.at]),
  [
    [40, 0],
    [4.8, 20],
  ],
);
for (const bad of [
  '초코파이 한 상자를 20분 동안 먹다가 0분 만에 멈추고 한 시간 뒤 소변',
  '초코파이 한 상자를 20분 동안 먹다가 21분 만에 멈추고 물 300mL',
  '물 300mL 마시다가 10분 만에 멈춤',
  'Drink 400 mL of water over 30 min but stop eating after 10 minutes',
  'Walk for 30 minutes but stop drinking after 10 min',
  mealText + ' 그리고 수영',
  'Eat 4 Choco Pies over 20 min, stop after 10 min then take medication',
])
  check.equal(Q.parse(bad).ok, false, bad);
for (const [input, channel] of [
  ['그만 먹고 한 시간 뒤 소변', 'meal'],
  ['지금부터 식사 중단', 'meal'],
  ['stop eating', 'meal'],
  ['커피 그만 마셔', 'coffee'],
  ['From now stop drinking coffee', 'coffee'],
  ['물 마시기 중단', 'water'],
  ['end drinking water', 'water'],
])
  check.equal(W.instructions(input, events, 8).channel, channel);
check.throws(() => W.instructions('그만 먹고 물 400mL', events, 28), /inactive/);
check.throws(() => W.instructions('10분 뒤 식사 중단', events, 8), /interruption/);
check.throws(() => W.intervene(run, 20, { mode: 'stop', stop: ['meal', 'coffee'] }), /inactive/);

function uninterrupted(r, at, stop) {
  const pair = W.intervene(r, at, { mode: 'stop', stop });
  check.ok(pair.first == null || pair.first > at);
  const x = D.metabolism(pair.before),
    y = D.metabolism(pair.after);
  for (const k of Object.keys(D.metrics))
    check.deepEqual(r.data[k].slice(0, at + 1), pair.after.data[k].slice(0, at + 1));
  for (const group of ['mass', 'terms', 'renal'])
    for (const [key, field] of Object.entries(x[group])) {
      if (ArrayBuffer.isView(field))
        check.deepEqual(field.slice(0, at + 1), y[group][key].slice(0, at + 1), group + '.' + key);
    }
  for (let j = 0; j <= at; j++) {
    check.deepEqual(W.movements(r.events, j - 1), W.movements(pair.after.events, j - 1));
  }
  for (let j = at; j <= r.n; ++j) {
    close(y.mass.consumed[j], y.mass.stomach[j] + y.mass.intestine[j] + y.mass.absorbed[j]);
  }
  return pair;
}
for (const at of [2, 4, 6, 7, 8, 10, 12, 15, 17, 19, 23, 25, 27]) {
  const stop = events
    .filter((row) => ['coffee', 'meal', 'water'].includes(row.kind) && W.ongoing(row, at))
    .map((r) => r.kind);
  const branch = uninterrupted(run, at, stop);
  check.deepEqual(D.plan(person, branch.after.events, run.n, run.start).data, branch.after.data);
}
for (const event of [
  pie,
  e('meal', 0, { duration: 17, amount: 53.23, drinkRate: 2.4 }),
  e('meal', 0, F.meal([F.entry('apple', 1), F.entry('pie', 2)], 29)),
  e('coffee', 0, { amount: 74.6, duration: 23 }),
  e('water', 0, { amount: 231, duration: 31 }),
  e('water', 0, { amount: 10, duration: 240 }),
  e('coffee', 0, { amount: 1, duration: 120 }),
  e('meal', 0, { amount: 0.1, fiber: 0.07, duration: 120 }),
]) {
  const initial = D.plan(person, [event, e('void', 58), e('void', 110)], 270);
  for (const at of [1, 7, event.duration - 1]) {
    const pair = uninterrupted(initial, at, [event.kind]);
    const kept = pair.after.events[0];
    close(kept.amount, (event.amount * at) / event.duration);
    check.deepEqual(D.offered(kept), event);
    const text = Files.serialize(
      { ...saved, events: pair.after.events, assumed: pair.assumptions, pinned: initial.events },
      true,
    );
    check.deepEqual(Files.parse(text).events, pair.after.events);
    check.throws(() => D.check([{ ...kept, amount: kept.amount + 1 }]), /portion|recipe/);
    check.throws(() => D.check([{ ...kept, offer: { ...kept.offer, offer: {} } }]), /portion/);
    if (at > 1) check.deepEqual(D.serve(kept, 1), D.serve(event, 1));
    if (event.kind === 'meal')
      check.ok(D.metabolism(pair.after).mass.absorbed[at + 4] > D.metabolism(pair.after).mass.absorbed[at]);
  }
}
const cut = W.reset({ person });
cut.apply('first', pie);
cut.advance(8);
cut.observe({ minute: 8, method: 'CGM', value: 104, unit: 'mg/dL' });
cut.advance(13);
const again = cut.branch(13, { stop: ['meal'] });
check.equal(again.apply('first', pie), false);
check.deepEqual(again.view(8), cut.view(8));
const sooner = again.branch(7, { stop: ['meal'] });
check.equal(sooner.schedule().events[0].duration, 7);
check.deepEqual(sooner.view(6), cut.view(6));
check.equal(again.schedule().events[0].duration, 13);
check.equal(cut.schedule().events[0].duration, 20);

// Independent schedules with the same rates must agree across contiguous
// tracts, not just across a branch that carries the original denominator.
const divided = (q, at, duration) =>
  e('meal', at, {
    duration,
    amount: q * 83.3,
    fat: q * 19.2,
    protein: q * 7.6,
    moisture: q * 142.9,
    fiber: q * 5.16,
  });
const whole = D.plan(person, [divided(1, 1, 19), sample], 180);
const planned = D.plan(person, [divided(7 / 19, 1, 7), divided(12 / 19, 8, 12), sample], 180);
const paused = D.plan(person, [divided(7 / 19, 1, 7), sample], 180);
for (const k of Object.keys(D.metrics)) {
  for (let i = 0; i <= 180; i++) close(whole.data[k][i], planned.data[k][i]);
  for (let i = 0; i <= 8; i++) close(whole.data[k][i], paused.data[k][i]);
}
check.ok(whole.data.glucose[50] > paused.data.glucose[50]);
const beforeWater = D.drinking(whole.events, 180);
const afterWater = D.drinking(paused.events, 180);
close(beforeWater.intake[80], 142.9);
close(afterWater.intake[80], (142.9 * 7) / 19);
check.equal(D.mealDelay(whole.events, 180)[2], 1);
check.ok(D.mealDelay(whole.events, 180)[4] > 1);
console.log('Paced intake tests passed');
