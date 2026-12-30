'use strict';
const assert = require('node:assert/strict');
const base = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const moduleName of [
  'food_data',
  'foods',
  'dynamics',
  'prompt',
  'rollout_data',
  'rollout',
  'replay',
  'rollout_world',
  'calibration_data',
  'calibration',
  'calibration_session',
])
  require(base + moduleName + '.js');
const {
  Dynamics: D,
  CalibrationSession: L,
  CalibratedSensors: C,
  WorldRollout: W,
  SensorReplay: R,
  ScenarioPrompt: P,
} = globalThis.HWMStudio;
const e = D.makeEvent;
const run = D.plan(
  {},
  [e('meal', 12, { amount: 54, fat: 7, protein: 12 }), e('walk', 72, { duration: 25 })],
  360,
  1380,
);
const at = L.simulated(run, 45);
assert.equal(at.held, 75);
assert.equal(at.clock, 1425);
assert.deepEqual(at.history, W.simulated(run, 45));
assert.equal(L.simulated(run, 360).history.length, 72);
assert.equal(L.simulated(run, 122).history.length, 24);
const truth = L.outcomes(run, 45);
assert.equal(truth.length, 24);
assert.deepEqual(truth[0], W.simulated(run, 50).at(-1));
assert.deepEqual(L.outcomes(run, 359), Array(24).fill([null, null]));
const blind = L.compare(at);
assert.equal(blind.mode, 'blind');
assert.equal(blind.control, null);
const known = L.compare(at, 'plan', W.actions(run.events, 45));
assert.equal(known.mode, 'plan');
assert.notDeepEqual(known.point, blind.point);
const other = D.plan({}, [e('meal', 12, { amount: 54, fat: 7, protein: 12 }), e('run', 72)], 360, 1380);
assert.deepEqual(L.compare(L.simulated(other, 45)), blind);
assert.notDeepEqual(L.outcomes(other, 45), truth);
const delayed = L.numbers({ duration: 15, start: 30 });
const walk = L.compare(at, 'edit', delayed);
assert.deepEqual(walk.point.slice(0, 6), walk.control.slice(0, 6));
assert.notDeepEqual(walk.point.slice(6), walk.control.slice(6));
const both = L.numbers({ carb: 50, protein: 8, fat: 10, duration: 25, start: 30 });
assert.equal(both.future[0].carb, 50);
assert.equal(both.future[0].protein, 8);
assert.equal(both.future[6].walk, 1);
assert.equal(both.future[11].walk, undefined);
assert.throws(() => L.numbers({ carb: 160 }), /dose/);
assert.throws(() => L.numbers({ start: 110, duration: 15 }), /horizon/);
assert.throws(() => L.numbers({ start: 20, duration: 13 }), /action/);
assert.throws(() => L.edit([e('water', 1)]), /action/);
assert.throws(() => L.edit([e('walk', 118)]), /horizon/);
assert.throws(() => L.edit([]), /action/);
assert.throws(() => L.compare(at, 'plan', W.actions([e('meal', 43, { amount: 300 })], 45)), /dose/);
assert.equal(L.compare(at, 'past', W.actions([e('meal', 120, { amount: 300 })], 45)).mode, 'past');
const crossed = [
  e('meal', 35, { amount: 35, protein: 11, fat: 6 }),
  e('walk', 40, { duration: 10 }),
  e('meal', 50, { amount: 400 }),
  e('water', 45),
];
const before = W.actions(crossed, 45, 'past');
const after = W.actions(crossed, 45, 'future');
assert.equal(before.zeros, false);
assert.deepEqual(before.ignored, []);
assert.deepEqual(before.clipped, []);
assert.equal(before.past.at(-1).walk, 1);
assert.ok(before.future.every((v) => !Object.keys(v).length));
assert.ok(after.past.every((v) => !Object.keys(v).length));
assert.equal(after.future[0].walk, 1);
assert.deepEqual(after.ignored, ['water']);
assert.equal(after.zeros, true);
assert.equal(after.clipped.length, 1);
assert.equal(L.request('AI 보정 초코파이 두 개 먹기').text, '초코파이 두 개 먹기');
assert.equal(L.request(' Calibrate sensors: walk 15 min ').text, 'walk 15 min');
assert.equal(L.request('센서 보정').text, '');
assert.equal(L.request('개인 센서 보정').text, '');
assert.equal(L.request('개인 보정'), null); // Reserved for the original memory experiment.
assert.equal(L.request('병원에 가기'), null);
assert.equal(L.request('AI 보정기'), null);
const parse = (q) => P.parse(q, { start: at.clock, after: 0, height: 170 }).events;
assert.throws(() => L.edit(parse('초코파이 한상자 먹기')), /dose/);
assert.equal(L.edit(parse('초코파이 2개 먹고 30분 뒤 20분 걷기')).future[0].carb, 50);

function mock(late, future) {
  const rows = [];
  for (let i = -1595; i <= 0; i += 5) {
    if (i === -150) {
      rows.push([i, i, '', 65], [i, -74, late, '']);
    } else if (i === -5) {
      rows.push([i, 0, 95, 65]);
    } else if (i === 0) {
      rows.push([i, i, '', 65]);
    } else {
      rows.push([i, i, i <= -120 ? 100 : future, 65]);
    }
  }
  return [R.CSV, ...rows.reverse().map((r) => r.join(','))].join('\r\n');
}
const record = L.read(mock(98, 100));
const changed = L.read(mock(145, 155));
assert.equal(record.start, -1600);
assert.equal(record.latest(), -10);
assert.equal(record.latest(-111), -115);
assert.throws(() => record.issue(20, 0), /coverage/);
assert.throws(() => record.issue(20, -5), /coverage/);
assert.throws(() => record.issue(20, -11), /coverage/);
assert.throws(() => record.issue(1440, -10), /clock/);
const a = record.issue(20, -120);
assert.equal(a.clock, 1340);
assert.equal(a.history.length, 288);
assert.deepEqual(a.history.at(-7), [null, 65]); // CGM delivered too late
assert.deepEqual(a, changed.issue(20, -120));
assert.deepEqual(L.compare(a), L.compare(changed.issue(20, -120)));
assert.notDeepEqual(record.outcomes(-120), changed.outcomes(-120));
const b = record.issue(20, -65);
assert.deepEqual(b.history.at(-18), [98, 65]);
assert.notDeepEqual(L.compare(b), L.compare(changed.issue(20, -65)));
assert.deepEqual(L.compare(a, 'blind', null, true).point, C.predict(a.history.slice(-24), a.clock).point);
assert.throws(() => L.compare(a, 'plan', W.actions(run.events, 45)), /policy/);
assert.equal(L.compare(a, 'edit', both).mode, 'future');
const csv = L.csv(a, L.compare(a, 'edit', both))
  .trim()
  .split('\r\n');
assert.equal(csv.length, 25);
assert.ok(csv[0].includes('cgm_mg_dl_lower90'));
assert.equal(csv[1].split(',').slice(0, 5).join(','), '5,file,edited_future,1440,0');
assert.equal(csv[24].split(',').length, csv[0].split(',').length);
assert.ok(!csv.join('\n').includes('available_min'));
const lengths = (r) => {
  const [keys, row] = L.csv(a, r)
    .split('\r\n')
    .map((x) => x.split(','));
  return ['history_min', 'comparison_history_min'].map((k) => +row[keys.indexOf(k)]);
};
assert.deepEqual(lengths(L.compare(a)), [1440, 120]);
assert.deepEqual(lengths(L.compare(a, 'blind', null, false, 'gru')), [120, 1440]);
assert.deepEqual(lengths(L.compare(a, 'blind', null, true)), [120, 120]);
assert.throws(() => L.read('name,' + mock(98, 99)), /header/);
assert.throws(() => L.read(mock(95, 95) + '\n-100,-100,102,63'), /duplicate/);
assert.throws(() => L.read(R.template()), /coverage/);
assert.throws(() => L.read(R.CSV + '\n-125,-126,80,72'), /time/);
assert.throws(() => L.read(R.CSV + '\n-125,-125,4,72'), /bounds/);
const evaluate = (r) => {
  const gen = L.evaluate(r, 480);
  let step = -1;
  for (;;) {
    const q = gen.next();
    if (q.done) return q.value;
    assert.ok(q.value > step && q.value <= 1);
    step = q.value;
  }
};
const scores = evaluate(record);
assert.deepEqual(
  scores.map((q) => q.issues),
  [47, 46, 44],
);
assert.deepEqual(
  scores.map((q) => q.pairs),
  [46, 45, 43],
);
assert.equal(scores[1].channels[1].last, 0);
assert.ok(scores[1].channels[1].width > 0);
const simulated = L.practice(run);
assert.equal(simulated.issue(120, -60).kind, 'practice');
assert.equal(simulated.issue(120, 0).history.length, 288);
assert.deepEqual(
  evaluate(simulated).map((q) => q.pairs),
  [44, 43, 41],
);
const empty = L.read(
  [R.CSV, ...Array.from({ length: 24 }, (_, i) => [(i - 23) * 5, (i - 23) * 5, 98, 65].join(','))].join('\n'),
);
const first = evaluate(empty)[0];
assert.equal(first.issues, 0);
assert.equal(first.channels[0].mae, null);
console.log('ok');
