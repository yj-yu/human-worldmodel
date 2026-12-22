'use strict';
const assert = require('node:assert/strict');
for (const module of ['food_data', 'foods', 'dynamics', 'prompt', 'session', 'response', 'response_language']) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + module + '.js');
}
const {
  Dynamics: D,
  WorldSession: W,
  ScenarioPrompt: Q,
  WorldResponse: R,
  ResponseLanguage: L,
} = globalThis.HWMStudio;
const e = D.makeEvent;
const person = D.personOf({ mass: 71.92, glucose: 88.9, renal: {} });
const plan = (events = [], n = 360, profile = person) => D.plan(profile, events, n, 480);
const rule = (metric, op, level, action, hold = 0) => ({ metric, op, level, hold, ...action });
const voiding = { events: [e('void', 0)] };
const atLevel = (level, hold = 0) => rule('bladder', 'ge', level, voiding, hold);
function run(s, initial = plan(), user = {}) {
  assert.ok(L.matches(s), s);
  const cmd = L.prepare(s, initial, user);
  const base = cmd.basis || initial;
  const rules = L.rules(cmd.gate, cmd.text, base);
  const outcome = R.run(base, rules, { from: cmd.from, history: cmd.assumed });
  return { ...outcome, rules, cmd };
}
const times = (result) => result.records.map((row) => row.hit?.minute ?? null);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' vs ' + b);
const noChange = (a, b, t) => {
  for (const key of Object.keys(D.metrics)) for (let j = 0; j < t; j++) near(a.data[key][j], b.data[key][j]);
};
const flow = plan([e('water', 0, { amount: 400 })]);
const original = structuredClone(flow);
for (const [level, hold, expected] of [
  [200, 0, 42],
  [250, 0, 58],
  [250, 2, 60],
]) {
  const rule = atLevel(level, hold);
  const hit = R.run(flow, [rule], { until: expected });
  const {
    trial: { before, after },
    records,
  } = hit;
  assert.deepEqual(times(hit), [expected]);
  assert.equal(records[0].hit.since, expected - hold);
  assert.equal(records[0].hit.previous.minute, expected - 1);
  noChange(before, after, expected);
  assert.equal(after.data.bladder[expected], 0);
  assert.equal(after.samples.length, 1);
  near(records[0].hit.value, before.data.bladder[expected]);
  near(after.samples[0].ml, records[0].hit.value);
  const early = R.run(flow, [rule], { until: expected - 1 });
  assert.equal(early.trial, null);
  assert.equal(early.records[0].status, 'waiting');
  assert.equal(early.records[0].max.minute, expected - 1);
}
assert.deepEqual(flow, original);
const drink = run('물 400mL 마시고 방광에 소변이 200mL 차면 쉬해');
assert.deepEqual(times(run('40 min walking, when my pulse hits 80 bpm stop walking')), [1]);
assert.deepEqual(times(run('Drink 400 mL of water. When bladder reaches 200 mL, void.')), [42]);
const english = run('Drink 400 mL of water, when my bladder reaches 200 mL then void');
assert.deepEqual(times(drink), [42]);
assert.deepEqual(drink.trial.after.events, english.trial.after.events);
assert.deepEqual(drink.records, english.records);
// At a boundary, inspect the existing plan first. A previously planned
// void at minute 42 has priority and resets the current bladder state.
const existing = plan([...flow.events, e('void', 42)]);
const next = R.run(existing, [atLevel(200)]);
assert.ok(next.records[0].hit.minute > 42 && next.trial.after.samples.length === 2);
assert.deepEqual(next.trial.after.samples[0], existing.samples[0]);
const twice = R.run(flow, [atLevel(200), atLevel(200)]);
assert.deepEqual(times(twice), [42, next.records[0].hit.minute]);
assert.deepEqual(twice.trial.after.samples, next.trial.after.samples);
// Never use the later plan to set the decision minute or its record.
const future = plan([...flow.events, e('water', 43), e('walk', 54), e('meal', 91)]);
const extended = R.run(future, drink.rules, { until: 780 });
assert.equal(extended.trial.after.n, 780);
assert.deepEqual(extended.records, drink.records);
assert.equal(extended.trial.after.events[1].at, 43);
assert.deepEqual(
  R.run(plan(), [atLevel(200)]).records.map((r) => r.hit.minute),
  [125],
);
assert.deepEqual(times(R.run(plan(), [{ ...atLevel(200), op: 'gt' }])), [126]);
assert.equal(R.run(plan(), [atLevel(200)], { from: 140 }).records[0].hit.previous, null);
// All four operators obey the same boundary rule. A hold spans a
// duration, not a count of samples. Switching targets resets it.
for (const [op, val, expect] of [
  ['ge', 80, true],
  ['gt', 80, false],
  ['le', 80, true],
  ['lt', 80, false],
  ['gt', 80.0001, true],
  ['lt', 79.9999, true],
]) {
  const m = R.watch({ metric: 'hr', level: 80, op });
  assert.equal(!!m.step(0, val), expect);
}
const monitor = R.watch({ metric: 'hr', op: 'ge', level: 80, hold: 2 }, 3);
assert.throws(() => monitor.step(4, 81), /ruleTime/);
for (const [i, v, id] of [
  [3, 81, 'a'],
  [4, 79, 'a'],
  [5, 82, 'a'],
  [6, 87, 'a'],
  [7, 90, 'b'],
  [8, 97, null],
  [9, 86, 'b'],
  [10, 87, 'b'],
]) {
  assert.equal(monitor.step(i, v, id), null);
}
assert.throws(() => monitor.step(11, NaN, 'b'), /ruleValue/);
const event = monitor.step(11, 88, 'b');
assert.equal(event.since, 9);
event.previous.value = 0;
assert.equal(monitor.report().hit.previous.value, 87);
assert.throws(() => monitor.step(12, 95, 'b'), /ruleTime/);
// Stop the meal based on the evolving curve. The observation is obtained
// before the action. No nutrient or observation is brought back in time.
const meal = run('초코파이 한 상자를 먹다가 혈당이 95를 넘으면 그만 먹고 한 시간 뒤 소변');
const again = run(
  'Eat one box of Choco Pies over 20 min, if blood glucose exceeds 95 mg/dL stop eating and void 60 min later',
);
assert.deepEqual(again.trial.after.events, meal.trial.after.events);
assert.deepEqual(times(meal), [10]);
assert.equal(meal.trial.after.events[0].amount, 150);
assert.equal(meal.trial.after.samples[0].at, 70);
assert.equal(meal.trial.after.samples[0].weightVolumePct.toFixed(5), '0.00466');
noChange(meal.trial.before, meal.trial.after, 11);
assert.ok(meal.trial.after.data.glucose[40] < meal.trial.before.data.glucose[40]);
const later = run('초코파이 한 상자를 먹다가 혈당이 105를 넘으면 식사 중단하고 한 시간 뒤 소변');
assert.ok(times(later)[0] > 10);
assert.ok(later.trial.after.events[0].amount > 150);
assert.equal(later.trial.after.samples[0].at, times(later)[0] + 60);
const missed = run('초코파이 한상자 먹다가 혈당이 160 이상이면 그만 먹자');
assert.ok(Math.max(...meal.trial.before.data.glucose) > 160);
assert.equal(missed.trial, null);
assert.equal(missed.records[0].count, 20);
assert.ok(missed.records[0].max.value < 160);
// The second rule sees falling pulse following the first change, not
// the counterfactual exercise that would have continued until minute 40.
const chain = run(
  '40분 걷다가 심박수가 87bpm 이상이 3분간 유지되면 걷기를 멈추고; 심박수가 66 미만이면 물 300mL; 방광이 200mL 차면 비워',
);
assert.deepEqual(times(chain), [5, 9, 61]);
assert.deepEqual(
  chain.trial.after.events.map((v) => [v.kind, v.at, v.duration]),
  [
    ['walk', 0, 5],
    ['water', 9, undefined],
    ['void', 61, undefined],
  ],
);
assert.ok(chain.trial.before.data.hr[9] > 80);
assert.ok(chain.records[1].hit.value < 66);
assert.ok(chain.trial.before.data.bladder[61] < 200);
const fromLog = plan(chain.trial.after.events, chain.trial.after.n);
assert.deepEqual(fromLog.data, chain.trial.after.data);
const replay = W.reset(chain.trial.after);
near(replay.advance(61).urinary.sample.ml, chain.records[2].hit.value);
assert.equal(replay.view(4).movement.kind, 'walk');
assert.equal(replay.view(5).movement, null);
const steps = run('시속 5km로 40분 걷다가 걸음수가 1000보가 되면 걷기를 멈춰');
assert.deepEqual(times(steps), [9]);
assert.equal(steps.trial.after.events[0].duration, 9);
const unavailable = run('30분 걷다가 심박수 80 이상이면 달리기 중단; 방광이 150mL 차면 소변');
assert.deepEqual(
  unavailable.records.map((r) => r.status),
  ['inactive', 'blocked'],
);
assert.equal(unavailable.trial, null);
assert.deepEqual(
  R.run(flow, [atLevel(200), atLevel(250)], { until: 42 }).records.map((r) => r.status),
  ['fired', 'window'],
);
const delayed = run('물 400mL 마시고 방광이 200mL 차면 15분 뒤 소변');
assert.deepEqual(times(delayed), [42]);
assert.equal(delayed.trial.after.samples[0].at, 57);
assert.equal(run('동작 재생 방광이 200mL 차면 소변', flow, { from: 43 }).cmd.animate, true);
const append = run('물 400mL 마시고 방광이 200mL 차면 소변', plan([e('walk', 0, { duration: 10 })]), {
  append: true,
});
assert.equal(append.from, 10);
assert.equal(append.trial.before.events[1].at, 10);
assert.equal(run('지금부터 방광이 200mL 차면 배뇨', flow, { from: 50 }).trial.at, 50);
for (const plain of [
  'What if I have coffee and run for 30 minutes?',
  '혈당 110 수면 8시간',
  '혈당 110 물 400mL 마시면?',
  '초코파이 한상자 먹고 한시간 뒤에 쉬를 할때',
])
  assert.ok(!L.matches(plain), plain);
assert.ok(Q.parse('What if I have coffee and run for 30 minutes?').ok);
// Invalid predicates must not be reinterpreted as unconditional events.
for (const message of [
  '혈당이 90 mL 이상이면 식사 중단',
  '심박수 100mg/dL 이상이면 10분 걷기',
  'If glucose exceeds 5 mmol/L then walk for 30 minutes',
  'if bladder is above 200 bpm void',
  'if glucose > 90kg drink 20mL water',
  'if pulse > 90 and glucose 100 then walk',
  'if glucose > 90 degrees walk 20 minutes',
  '혈당 > 95킬로그램 15분 걷기',
  'walk 40 min if pulse > 95.2.5 stop walking',
  'if heart rate > 80 for 3 hours drink 200 mL water',
  '방광이 250mL 차면 배뇨하지 마',
  '혈당이 150 미만이면 그만 먹지 마',
  '혈당이 100 이상이면 인슐린 10단위 투여',
  '혈당이 150 이상이면 심박수가 85 이상이면 물 200mL',
  '방광이 200mL 차면 오후 4시 걷기',
  '방광이 200mL 차면',
  '방광이 200mL이면 소변',
  'If I am thirsty drink 200mL water',
  '몸무게가 90 이상이면 물 250mL',
  'if heart rate exceeds 80 bpm for 121 minutes then stop walking',
  '혈당이 100을 넘으면 식사 중단; 오늘은 물 200mL',
  '혈당이 100 이상이면 10분 뒤 식사 중단',
]) {
  assert.ok(L.matches(message), message);
  assert.equal(Q.parse(message).ok, false, message);
  assert.throws(() => run(message), RangeError, message);
}
for (const malformed of [
  {},
  null,
  { ...atLevel(200), op: 'constructor' },
  { ...atLevel(200), metric: 'future' },
  { ...atLevel(200), duration: 13 },
  { ...atLevel(200), hold: 1.1 },
  { ...atLevel(200), stop: 'run' },
  { ...atLevel(200), events: [e('sleep')] },
  { ...atLevel(200), level: Infinity },
  { ...atLevel(200), events: [{ ...e('water'), note: 'not an input' }] },
  { ...atLevel(200), events: [] },
])
  assert.throws(() => R.run(flow, [malformed]), RangeError);
assert.throws(() => R.run(flow, Array(5).fill(atLevel(20))), /ruleCount/);
assert.throws(() => R.run(flow, [atLevel(200)], { from: 60, until: 59 }), /ruleTime/);
assert.throws(() => R.run(flow, [atLevel(1)], { from: 1440 }), /ruleTime/);
assert.throws(() => R.run(plan([e('walk')]), [{ ...atLevel(30), events: [e('cycle')] }]), /overlap/);
assert.deepEqual(flow, original);
console.log('State-dependent responses OK');
