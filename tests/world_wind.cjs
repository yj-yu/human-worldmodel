/* Test signed environmental events as inputs to the actual integrator. */
'use strict';
const assert = require('node:assert/strict');
for (const name of ['food_data', 'foods', 'dynamics', 'prompt', 'session', 'scenario']) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
}
const { WorldSession: W, Dynamics: D, ScenarioPrompt: P, ScenarioFile: Files } = globalThis.HWMStudio;
const model = require('../tools/evidence/wind_fit.json');
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, x + ' != ' + y);
const event = D.makeEvent;
const wind = (at, u, duration) => event('wind', at, { amount: u, duration });
for (const kind of ['walk', 'run']) {
  const speed = model.belt_m_s[kind] * 3.6;
  for (const u of [-12.5, -5.4, -2, 0, 0.1, 1.5, 4, 6, 12.5]) {
    const effect = D.windEffect(kind, speed, u);
    assert.equal(effect.atFitSpeed, true);
    for (const name of ['cost', 'drag', 'duty', 'stride'])
      close(effect[name], model.gaits[kind][name].coefficients[u < 0 ? 'back' : 'front'] * u * u);
    close(effect.oxygen, (effect.cost * speed * 60) / 3.6 / model.joules_per_ml);
    close(effect.work, (effect.drag * speed) / 3.6);
  }
}
assert.throws(() => D.windEffect('cycle', 20, 4), /wind/);
for (const u of [-12.51, 12.51, NaN, Infinity, '3']) {
  assert.throws(() => D.check([wind(2, u, 20)]), /wind/);
}
assert.throws(() => D.check([wind(0, 4, 30), wind(29, -2, 14)]), /overlap/);
assert.equal(D.check([wind(0, 4, 30), wind(30, -2, 14)]).length, 2);

const testPerson = D.personOf({ fitness: 57, thermalSweat: true, walkGlucose: true });
const walk = event('walk', 2, { amount: 5.4, duration: 40 });
const run = event('run', 2, { amount: 9, duration: 40 });
const room = event('heat', 1, { amount: 29, air: 1.4, humidity: 40, duration: 50 });
for (const effort of [walk, run]) {
  const seq = [event('meal', 0), room, effort, event('water', 13), event('void', 25)];
  const ref = D.plan(testPerson, seq);
  const front = D.plan(testPerson, [...seq, wind(8, 6, 20)]);
  const rear = D.plan(testPerson, [...seq, wind(8, -6, 20)]);
  const at = (t) => D.thermalAt(front, t);
  assert.equal(at(7).air, 1.4);
  assert.equal(at(8).air, 4);
  assert.equal(at(27).wind.u, 6);
  assert.equal(at(28).air, 1.4);
  assert.equal(D.windAt(front, 28), null);
  for (const k of Object.keys(D.metrics)) {
    assert.deepEqual(front.data[k].slice(0, 8), ref.data[k].slice(0, 8), k);
    assert.deepEqual(rear.data[k].slice(0, 8), front.data[k].slice(0, 8), k);
    if (!['ceiling', 'evap'].includes(k)) assert.equal(front.data[k][8], rear.data[k][8], k);
    assert.ok(front.data[k].every(Number.isFinite), k);
  }
  for (const r of [front, rear]) {
    const z = D.thermalAt(r, 27);
    close(z.generated, z.metabolic - z.work);
    close(z.work, z.wind.effect.work * testPerson.mass);
    const steady = (z.metabolic * 60) / 20.5 / testPerson.mass;
    close(steady - D.demand(effort, testPerson.mass), z.wind.effect.oxygen);
    const from = r.data.oxygen[8],
      tau = steady > from ? 0.75 : 1.2;
    close(r.data.oxygen[27], steady + (from - steady) * Math.exp(-19 / tau));
    close(r.data.stepRate[27] - ref.data.stepRate[27], 120 * z.wind.effect.stride);
    close(r.data.steps[28] - ref.data.steps[28], 20 * 120 * z.wind.effect.stride);
    close(r.data.stepRate[29], ref.data.stepRate[29]);
    assert.ok(r.flags.includes('windLimit'));
  }
  for (const k of ['oxygen', 'energy', 'flow', 'hr', 'breaths', 'ventilation']) {
    assert.ok(front.data[k][27] > ref.data[k][27], k);
    assert.ok(ref.data[k][27] > rear.data[k][27], k);
  }
  assert.notEqual(front.data.oxygen[28], rear.data.oxygen[28]);
  assert.ok(Math.abs(front.data.oxygen[40] - rear.data.oxygen[40]) < 0.001);
  const alt = W.intervene(front, 17, { mode: 'stop', stop: ['wind'], events: [wind(17, -5, 11)] });
  assert.equal(alt.differences.oxygen.begin, 18);
  assert.equal(alt.before.events.at(-1).duration, 20);
  assert.equal(D.windAt(alt.after, 16).u, 6);
  assert.equal(D.windAt(alt.after, 17).u, -5);
  assert.deepEqual(
    alt.after.events.filter((e) => e.kind === effort.kind),
    [effort],
  );
  assert.equal(W.reset(alt.after).advance(17).environment.wind.u, -5);
  const saved = {
    ...alt.after,
    minute: 22,
    horizon: front.n,
    shortRun: false,
    referencePerson: null,
    metric: 'oxygen',
    assumed: alt.assumptions,
    pinned: front.events,
    pair: true,
    delta: false,
  };
  const state = Files.settings(Files.parse(Files.serialize(saved, true)), testPerson, true);
  assert.deepEqual(D.plan(state.person, state.events, state.horizon, state.start).data, alt.after.data);
}
const rest = D.plan(testPerson, [wind(0, -10, 7)]);
assert.equal(D.windAt(rest, 0).effect, null);
assert.equal(rest.data.oxygen[6], 3.5);
assert.equal(D.thermalAt(rest, 1).air, 4);
assert.equal(D.thermalAt(D.plan(testPerson, [wind(0, 0, 30)]), 8).air, 0.1);
assert.equal(D.thermalAt(D.plan({ fitness: 30 }, [run, wind(3, 10, 20)]), 10).capped, true);

function events(s) {
  const p = P.parse(s);
  assert.ok(p.ok, s + ': ' + p.error);
  return p.events;
}
const jog = event('run', 0, { amount: 9, duration: 20 });
assert.deepEqual(events('맞바람 6m/s에서 시속 9km로 20분 달리기'), [wind(0, 6, 20), jog]);
assert.deepEqual(events('run at 9 km/h for 20 minutes in a 6 m/s headwind'), [jog, wind(0, 6, 20)]);
assert.deepEqual(events('달리기 20분, 초속 6미터 뒷바람'), [jog, wind(0, -6, 20)]);
assert.deepEqual(events('run for 20 minutes with no wind'), [jog, wind(0, 0, 20)]);
assert.deepEqual(events('맞바람 6m/s 10분 후 뒷바람 4m/s 20분'), [wind(0, 6, 10), wind(10, -4, 20)]);
assert.deepEqual(events('10분 걷고 맞바람 6m/s로 15분 달리기'), [
  event('walk', 0, { duration: 10 }),
  wind(10, 6, 15),
  event('run', 10, { duration: 15 }),
]);
assert.deepEqual(events('초코파이 한 상자 먹고 1시간 뒤 맞바람 6m/s에서 시속 5km 걷기 15분').slice(1), [
  wind(80, 6, 15),
  event('walk', 80, { amount: 5, duration: 15 }),
]);
assert.deepEqual(events('기온 27도, 습도 50%, 맞바람 6m/s에서 20분 달리기'), [
  event('heat', 0, { amount: 27, humidity: 50, duration: 20 }),
  wind(0, 6, 20),
  jog,
]);
assert.equal(W.instructions('지금부터 바람을 멈추고 물 200ml', [wind(0, 6, 20)], 11).channel, 'wind');
for (const q of [
  '맞바람 13m/s',
  '시속 7km로 뒷바람',
  'headwind 20 mph',
  '맞바람 6m/s 뒷바람 2m/s',
  '횡풍 4m/s 23도',
  'run in a crosswind',
  '초속 6m 맞바람에 30분 걷기 초속 4m',
])
  assert.equal(P.parse(q).ok, false, q);

// Editing ambient conditions keeps independent weather and action streams.
// A tailwind already in the forecast must resume, even between two later
// actions. The full history, including an unfinished meal, remains causal.
const weather = [
  wind(4, 6, 18),
  wind(24, -3, 16),
  walk,
  event('heat', 1, { amount: 32, humidity: 45, air: 0.5, duration: 19 }),
  event('heat', 22, { amount: 30, humidity: 80, air: 0.8, duration: 20 }),
  event('meal', 1, { duration: 19 }),
  event('void', 21),
  event('water', 18, { duration: 14 }),
];
const sky = D.plan(testPerson, weather, 80);
const history = weather.map((_, i) => ['old' + i]);
const field = W.expose(sky, 11, { duration: 19, wind: -5, temperature: 38, history });
assert.equal(field.end, 30);
assert.equal(field.before.n, field.after.n);
assert.equal(field.first, 11);
assert.equal(field.before.data.hr[11], field.after.data.hr[11]);
assert.equal(field.before.data.oxygen[11], field.after.data.oxygen[11]);
for (const m of Array.from({ length: 60 }, (_, i) => i)) {
  const a = D.thermalAt(sky, m),
    b = D.thermalAt(field.after, m);
  if (m < 11 || m >= 30) assert.deepEqual(b, a);
  else {
    assert.equal(b.wind.u, -5);
    assert.equal(b.temperature, 38);
    assert.equal(b.humidity, a.humidity);
  }
}
for (const key of Object.keys(D.metrics)) {
  assert.deepEqual(sky.data[key].slice(0, 11), field.after.data[key].slice(0, 11));
}
assert.deepEqual(
  field.after.events.filter((e) => !['wind', 'heat'].includes(e.kind)),
  weather.filter((e) => !['wind', 'heat'].includes(e.kind)),
);
assert.deepEqual(field.assumptions.slice(0, 2), history.slice(0, 2));
assert.equal(field.assumptions.length, field.after.events.length);
assert.deepEqual(history[0], ['old0']);
assert.deepEqual(sky.events, weather);
const tempOnly = W.expose(sky, 10, { duration: 26, humidity: 27 });
for (let m = 10; m < 36; m++) {
  const a = D.thermalAt(sky, m),
    b = D.thermalAt(tempOnly.after, m);
  assert.equal(a.air, b.air);
  assert.equal(a.temperature, b.temperature);
  assert.equal(b.humidity, 27);
  assert.deepEqual(b.wind, a.wind);
}
const still = W.expose(sky, 0, { wind: 0, duration: 60 });
assert.equal(D.windAt(still.after, 58).u, 0);
assert.equal(D.windAt(still.after, 60), null);
assert.throws(() => W.expose(sky, 12, { wind: 6, duration: 10 }), /unchanged/);
assert.throws(() => W.expose(sky, 12, { temperature: 32, duration: 2 }), /unchanged/);
assert.throws(() => W.expose(sky, 12, { duration: 2 }), /environment/);
assert.throws(() => W.expose(sky, 10, { wind: 15, duration: 1 }), /wind/);
assert.throws(() => W.expose(sky, 10, { temperature: 18, duration: 1 }), /heat/);
assert.throws(() => W.expose(sky, 10, { humidity: 101, duration: 1 }), /humidity/);
assert.throws(() => W.expose(sky, 10, { wind: 0, duration: 481 }), /time/);
assert.throws(() => W.expose(sky, 81, { wind: 1, duration: 3 }), /time/);
assert.throws(() => W.expose(sky, 65, { wind: 2, duration: 32, history: [] }), /assumptions/);
const late = D.plan({}, [], 1440);
assert.equal(W.expose(late, 1439, { duration: 1, wind: 5 }).end, 1440);
assert.throws(() => W.expose(late, 1439, { duration: 2, wind: 5 }), /time/);
const full = D.plan(
  {},
  Array.from({ length: 16 }, (_, i) => wind(i * 10, 2, 10)),
);
assert.throws(() => W.expose(full, 3, { wind: 4, duration: 1 }), /count/);
assert.throws(() => W.expose(full, 8, { wind: 2, duration: 5 }), /unchanged/);
for (const q of ['바람 실험', '풍동', '환경 설정 열어줘', 'Wind tunnel', 'climate controls']) {
  const p = P.parse(q);
  assert.equal(p.view, 'environment');
  assert.equal(p.keep, true);
}
