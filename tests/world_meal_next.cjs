'use strict';
const assert = require('node:assert/strict');
globalThis.HWMStudio = {};
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const module of ['meal_hour', 'meal_day', 'meal_next']) {
  for (const suffix of ['_data', '_model']) require(root + module + suffix + '.js');
}
const { MealNextModel: M, MealNextData: A, MealDayModel: D } = globalThis.HWMStudio;
assert.equal(A.initial, 'hold');
for (const cmd of ['식후 15분씩 보정', '다음 15분 예측', '식후 실시간 보정', 'meal next:']) {
  assert.equal(M.request(cmd).mealNext, true);
  assert.equal(M.request(cmd + ' 초코파이 두 개').updateText, '초코파이 두 개');
}
for (const cmd of [null, 'meal nexts', '식후 15분씩 예측과', 'meal next: ' + '가'.repeat(480)])
  assert.equal(M.request(cmd), null);

const file = D.template(true);
const record = D.read(file);
assert.deepEqual(record.middleReading, { at: 45, value: 131 });
assert.equal(D.read(D.template()).middleReading, null);
assert.equal(D.read(file.replace('45,131', '40,111\n45.1,121')).middleReading, null);
assert.deepEqual(D.read(file.replace('45,131', '40.1,130\n41.5,121\n41.5,125')).middleReading, {
  at: 41.5,
  value: 123,
});
assert.throws(() => D.read(file + '75,130\n'));
const profile = M.context(false, record, record.median, record.iqr);
assert.deepEqual(profile, M.history(record.timeline));
assert.equal(profile.count, 86);
assert.equal(M.context(false, null, 95, 15).local, null);
assert.equal(M.context(true, null, 20, 580).local, null);
assert.equal(M.context(true, null, 126, 10).median, 126);
assert.equal(M.context(true, null, 100, 0).spread, 5);
const day = Array(95).fill(112);
assert.deepEqual(M.history(day).local, A.model.pooled);
const broken = day.map((x, i) => (i % 5 === 4 ? null : x));
assert.equal(M.history(broken).local, null);
assert.equal(M.history(broken).count, 19);
for (const invalid of [
  day.slice(1),
  Array(95),
  [...day.slice(1), NaN],
  [...day.slice(1), 601],
  [...day.slice(1), 19],
  [...broken.slice(1), null],
])
  assert.throws(() => M.history(invalid));
for (const invalid of [Array(3), [], [100, 200, NaN], [100, 92, 19], [100, 95, 125, 128]])
  assert.throws(() => M.issue(profile, 96, invalid, 60));
assert.throws(() => M.issue(profile, 96, [100, 95, 125], 120));
assert.throws(() => M.replay(profile, 96, [110, 124, 125], Array(4).fill(null), 59));
const p = [120, 131, 125];
const truth = [35, 18, 9, -2];
const all = M.replay(profile, 96, p, truth, 120);
const csv = M.csv(all);
assert.equal(csv.trim().split('\n').length, 17);
assert.deepEqual(M.replay(profile, 96, p, [35, 18, 9, 333], 120), all);
for (const age of [60, 74, 75, 89, 90, 95, 105, 119, 120]) {
  const prefix = truth.slice();
  const due = Math.min(4, Math.floor((age - 60) / 15) + 1);
  for (let j = due - 1; j < 4; j++)
    Object.defineProperty(prefix, j, {
      get() {
        throw new Error('Read future outcome');
      },
    });
  const forecasts = M.replay(profile, 96, p, prefix, age);
  assert.deepEqual(forecasts.slice(0, due), all.slice(0, due));
  assert.ok(forecasts.slice(due).every((r) => r === null));
  assert.ok(csv.startsWith(M.csv(forecasts)));
}
const partial = M.replay(profile, 96, [120, null, 125], truth, 120);
assert.deepEqual(Object.keys(partial[0].values), ['hold']);
assert.deepEqual(Object.keys(partial[1].values), ['hold', 'trend']);
assert.deepEqual(partial.slice(2), all.slice(2));
const gap = M.replay(profile, 96, p, [null, 15, 11, 8], 120);
assert.equal(gap[1], null);
assert.deepEqual(Object.keys(gap[2].values), ['hold']);
assert.deepEqual(Object.keys(gap[3].values), ['hold', 'trend']);
const summary = M.replay(M.context(false, null, 95, 15), 96, p, truth, 120);
assert.ok(summary.every((r) => !r.values.local && r.values.pooled.half === null));
assert.ok(
  M.csv(summary)
    .trim()
    .split('\n')
    .slice(1)
    .every((r) => r.endsWith(',,') || r.endsWith(',,\r')),
);
const cases = [];
for (let i = 0; i < 32; i++) {
  const history = day.map((v, j) =>
    i === 0
      ? v
      : i === 1
        ? j % 2 === 0
          ? 20
          : 600
        : (j + i) % 12 === 7
          ? null
          : 115 + 44 * Math.sin(j / ((i % 5) + 1)) + i,
  );
  const levels = Array.from({ length: 7 }, (_, j) =>
    i === 1 ? (j % 2 === 0 ? 600 : 20) : 92 + 2 * i + 35 * Math.cos(i + 0.8 * j),
  );
  const base = 82 + i;
  const state = M.history(history);
  const rows = M.replay(
    state,
    base,
    levels.slice(0, 3),
    levels.slice(3).map((x) => x - base),
    120,
  );
  cases.push({ history, levels, base, state, rows });
}
process.stdout.write(JSON.stringify(cases));
