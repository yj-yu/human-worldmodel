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
check.throws(() => W.instructions('식사 중단', events, 20), /interruption/);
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
