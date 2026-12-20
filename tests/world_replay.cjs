'use strict';
const check = require('node:assert/strict');
globalThis.HWMStudio = {};
for (const key of ['rollout_data', 'rollout', 'replay']) {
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
