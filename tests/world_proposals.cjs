'use strict';
const check = require('node:assert/strict');
globalThis.HWMStudio = {};
for (const k of ['rollout_data', 'rollout', 'replay', 'proposals']) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
}
const { SensorReplay: R, Proposals: P } = globalThis.HWMStudio;
const values = R.template(1).replaceAll(',,', ',122,72');
const base = R.run(R.parse(values), 100);
const test = R.run(R.parse(values.replace('-60,-60,122,72', '-60,-60,122,\n-60,-5,,140')), 100);
const blank = () => Array.from({ length: 24 }, P.blank);
const walk = () => blank().map((v, j) => (j >= 3 && j < 8 ? { ...v, activity_known: true, walk: 1 } : v));
const results = P.run(test, walk);
const noLogs = P.run(test, blank);
check.equal(results.frames.length, test.frames.length);
check.deepEqual(results.frames[0].history, results.frames[0].weighted);
check.ok(noLogs.frames.every((f) => f.first === -1));
check.throws(() => P.run(test, () => []), /bins/);
for (const f of results.frames) {
  check.equal(f.first, 3);
  check.equal(results.byTime.get(f.at), f);
  check.deepEqual(f.history.slice(0, 3), f.literal.slice(0, 3));
  check.notDeepEqual(f.history.slice(3), f.literal.slice(3));
  const other = noLogs.byTime.get(f.at);
  check.deepEqual(other.history, other.literal);
  check.deepEqual(other.weighted, other.history);
}
const a = P.run(base, walk);
check.deepEqual(
  results.frames.filter((f) => f.at < -60),
  a.frames.filter((f) => f.at < -60),
);
check.notDeepEqual(results.frames.at(-1), a.frames.at(-1));
const early = P.run(test, (at) => (at <= -240 ? walk() : blank()));
check.deepEqual(
  results.frames.filter((f) => f.at <= -240),
  early.frames.filter((f) => f.at <= -240),
);
check.deepEqual(P.run(test, walk, { start: -120 }).frames[0].weighted, results.byTime.get(-120).history);
check.equal(P.evaluations(test, results, 60, 1, -10).find((r) => r.end === -60).observed, null);
check.equal(P.evaluations(test, results, 60, 1, -5).find((r) => r.end === -60).observed, 140);
for (const row of results.frames) {
  for (const k of [0, 1])
    for (const h of [5, 20, 30, 55, 60, 120]) {
      const scale = k ? 15 : 20;
      const prior = P.evaluations(test, results, h, k, row.at).filter(
        (r) => r.observed != null && r.literal !== r.history,
      );
      const xz = prior.reduce(
        (s, r) =>
          s + ((r.literal - r.history) / scale) * Math.min(2, Math.max(-2, (r.observed - r.history) / scale)),
        0,
      );
      const xx = prior.reduce((s, r) => s + ((r.literal - r.history) / scale) ** 2, 4);
      const slope = Math.min(1, Math.max(0, xz / xx));
      const j = h / 5 - 1;
      check.equal(row.prior[j][k], prior.length);
      check.ok(Math.abs(row.weight[j][k] - slope) < 1e-10);
      check.ok(
        Math.abs(row.weighted[j][k] - (row.history[j][k] + slope * (row.literal[j][k] - row.history[j][k]))) <
          1e-9,
      );
    }
}
async function background() {
  check.equal(await P.runAsync(test, walk, { stop: () => true }), null);
  check.deepEqual(await P.runAsync(test, walk), results);
}
background().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
