'use strict';
const check = require('node:assert/strict');
globalThis.HWMStudio = {};
for (const key of ['food_data', 'foods', 'dynamics', 'rollout_data', 'rollout', 'replay', 'rollout_world']) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + key + '.js');
}
const { SensorReplay: R, Rollout: P } = globalThis.HWMStudio;
const base = R.template(1).replaceAll(',,', ',111,72.5');
const blank = R.sensorRows(Array.from({ length: 24 }, (_, n) => [5 * (n - 23), 5 * (n - 23), 110, 70]));
const cold = R.run(blank, 35);
check.equal(cold.flow.issued, 1);
check.equal(cold.frames[0].clock, 35);
check.deepEqual(cold.frames[0].fixed, cold.frames[0].linear);
check.deepEqual(cold.frames[0].fixed, cold.frames[0].offset);
check.throws(() => R.run(blank, 1440), /clock/);
check.throws(() => R.run(blank, 0, { phase: 30 }), /phase/);
check.throws(() => R.template(32), /days/);
check.throws(() => R.parse(R.template()), /coverage/);
check.throws(() => R.parse(' '.repeat(R.MAX_BYTES + 1)), /rows/);
check.throws(() => R.parse(base.replace('mg_dl', 'mmol_l')), /header/);
for (const [issue, newRow] of [
  ['time', '-1,0,111,72.5'],
  ['time', '-5,-6,111,72.5'],
  ['time', '5,5,111,72.5'],
  ['bounds', '-5,0,111,34.9'],
  ['bounds', '-5,0,401,72.5'],
  ['bounds', '-5,0,1e2,73'],
  ['bounds', '-5,0,=3+9,111'],
  ['time', '-5,3,111,72.5'],
  ['rows', '-5,0,111,72.5,extra'],
  ['time', '-44640,0,111,72.5'],
]) {
  check.throws(() => R.parse(base.replace('-5,-5,111,72.5', newRow)), new RegExp(issue));
}
check.throws(() => R.parse(base + '-5,0,,77\n'), /duplicate/);
check.throws(() => R.evaluations(cold, 121, 0), /horizon/);
check.throws(() => R.evaluations(cold, 120, 2), /horizon/);
check.throws(() => R.evaluations(cold, 120, 0, 30), /time/);

const earlier = R.run(R.parse('\ufeff' + base), 10);
const later = R.run(R.parse(base.replace('-30,-30,111,72.5', '-30,-30,111,\n-30,-3,,120')), 10);
check.equal(earlier.flow.candidates, 45);
check.equal(later.flow.last, 1);
check.equal(later.frames.at(-1).clock, 10);
check.equal(later.frames.at(-2).clock, 1390);
check.deepEqual(later.frames.slice(0, -1), earlier.frames.slice(0, -2));
const last = later.frames.at(-1);
check.deepEqual(last.history.at(-7), [111, 120]);
check.deepEqual(last.prior[5], [43, 43]);
check.deepEqual(last.prior[11], [43, 43]);
check.equal(R.evaluations(later, 30, 1, -4).at(-1).observed, null);
check.equal(R.evaluations(later, 30, 1, -3).at(-1).observed, 120);
check.equal(R.evaluations(later, 30, 0, -30).at(-1).observed, 111);
const late = R.run(R.parse(base.replace('-30,-30,111,72.5', '-30,-30,111,')), 10);
check.deepEqual(late.frames.at(-1).prior[5], [43, 42]);
check.deepEqual(late.frames.at(-1).history.at(-7), [111, null]);
check.deepEqual(late.frames.at(-2), later.frames.at(-2));
check.notDeepEqual(late.frames.at(-1).linear, last.linear);

// Arrival order is the only order that counts. No diary information.
const fields = base.trim().split(/\r?\n/).slice(1);
const reverse = [R.CSV, ...fields.reverse()].join('\n');
check.deepEqual(R.run(R.parse(reverse), 10), earlier);
const empty = Array.from({ length: 24 }, () => ({
  meals_known: false,
  activity_known: false,
  sleep_known: false,
}));
for (const row of earlier.frames) {
  const state = P.prime(row.clock, row.history, empty);
  check.deepEqual(P.forecast(state, empty, 'H').values, row.fixed);
}
const middle = earlier.frames[20];
check.deepEqual(middle.prior[0], [20, 20]);
check.deepEqual(middle.prior[5], [20, 20]);
check.deepEqual(middle.prior[11], [19, 19]);
check.deepEqual(middle.prior[23], [17, 17]);
for (const i of [0, 5, 11, 23]) {
  const vals = R.evaluations(earlier, (i + 1) * 5, 0, middle.at).filter((x) => x.observed !== null);
  const sum = vals.reduce((n, v) => n + Math.min(40, Math.max(-40, v.observed - v.fixed)), 0);
  check.ok(Math.abs(sum / (vals.length + 32) + middle.fixed[i][0] - middle.offset[i][0]) < 1e-10);
}
async function background() {
  check.equal(await R.runAsync(blank, 10, { stop: () => true }), null);
  check.deepEqual(await R.runAsync(R.parse(base), 10), earlier);
}
background().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

// The replay clock includes unscored and skipped windows. Rewinding cannot
// reveal the value or the release time of a measurement that is still due.
check.equal(later.timeline.length, 45);
check.deepEqual(later.timeline.at(-2), { at: -30, frame: undefined, skip: 'last' });
check.equal(later.timeline.at(-1).frame, last);
check.equal(R.evaluations(later, 30, 1, -4).at(-1).available, null);
check.equal(R.evaluations(later, 30, 1, -4).length, 43);
check.equal(R.evaluations(earlier, 60, 0, earlier.timeline[0].at).length, 1);

const { WorldRollout: L, Dynamics: D } = globalThis.HWMStudio;
const e = D.makeEvent;
const before = e('meal', 22, { amount: 60, fat: 12, protein: 18 });
const events = [before, e('walk', 41, { duration: 33 }), e('coffee', 12)];
const run = D.plan({}, events, 360, 1410);
const day = R.run(L.practice(run), run.start);
check.equal(day.flow.candidates, 45);
check.equal(day.frames.at(-1).clock, run.start);
check.equal(day.timeline.at(-1).at, 0);
const sensorData = R.parse(R.template().replaceAll(',,', ',112,67'));
const practice = R.run(sensorData, 10);
const end = practice.frames.at(-1);
check.equal(practice.flow.issued, 93);
check.deepEqual(
  [5, 11, 23].map((i) => end.prior[i][0]),
  [92, 91, 89],
);
const shared = L.compareLearned(run, 40, end);
check.deepEqual(shared.b, end.linear);
check.equal(shared.held, 0);
check.deepEqual(shared.log.ignored, []);
check.ok(shared.log.past.every((b) => !b.meals_known && !b.activity_known && !b.sleep_known));
check.deepEqual(shared.history, end.history);
check.deepEqual(shared.prior, end.prior);
check.notDeepEqual(shared.a, shared.b);
check.throws(() => L.compareLearned(run, 41, end), /clock/);
check.throws(() => L.compareLearned(run, 40, practice.frames.at(-2)), /clock/);
check.throws(() => L.compareLearned(run, 40, { ...end, fixed: earlier.frames.at(-1).fixed }), /anchor/);
check.throws(
  () => L.compareLearned(run, 40, { ...end, linear: end.fixed.map(([g, p]) => [g, p + 16]) }),
  /adjustment/,
);
const other = D.plan({}, [before, e('run', 61, { duration: 30 })], 360, 1410);
const pair = L.compareLearned(run, 40, end, { changed: other });
const rawA = P.forecast(shared.state, pair.log.future, 'F').values;
const rawB = P.forecast(shared.state, pair.right.future, 'F').values;
check.deepEqual(shared.a, pair.a);
check.notDeepEqual(pair.a, pair.b);
for (let i = 0; i < 24; i++)
  for (let k = 0; k < 2; k++) {
    check.ok(Math.abs(pair.a[i][k] - pair.b[i][k] - (rawA[i][k] - rawB[i][k])) < 1e-10);
    check.ok(Math.abs(pair.delta[i][k]) <= [20, 15][k]);
  }
const compared = L.csv(pair).trim().split(/\r?\n/);
check.equal(compared.length, 25);
check.ok(compared.slice(1).every((row) => row.includes(',local_linear,F,changed,')));
check.ok(!compared[0].includes('available_min'));
check.deepEqual(R.run(sensorData, 10), practice);

check.deepEqual(
  L.outsideChannels(
    [
      [40, 35],
      [400, 220],
    ],
    undefined,
  ),
  [],
);
check.deepEqual(L.outsideChannels([[40, 34.99]]), [1]);
check.deepEqual(L.outsideChannels([[39.99, 57]], [[110, 221]]), [0, 1]);
