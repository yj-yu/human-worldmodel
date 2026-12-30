'use strict';
const assert = require('node:assert/strict');
globalThis.HWMStudio = {};
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const name of ['meal_hour_data', 'meal_hour_model', 'meal_path_data', 'meal_path_model'])
  require(root + name + '.js');
const { MealPathModel: M, MealPathData: A } = globalThis.HWMStudio;
assert.deepEqual(M.steps, [75, 90, 105, 120]);
assert.equal(A.initial, 'linear');
for (const text of ['식후 경로 예측', '식후 곡선 예측', '식후 두 시간 경로', 'meal path:']) {
  const r = M.request(text + ' slow smoothie');
  assert.equal(r.updateText, 'slow smoothie');
  assert.equal(r.mealPath, true);
}
for (const text of ['meal paths', '식후 두 시간 경로도', 'meal hour', null, 'x'.repeat(500)])
  assert.equal(M.request(text), null);
const ref = [1, 10, 18, 21, 19, 17, 15, 12],
  raw = [92, 103, 117, 116];
for (const t of [0, 45, 59, 121, 60.5]) assert.throws(() => M.issue(ref, raw, 100, 20, t));
assert.throws(() => M.issue(ref, [...raw, 120], 100, 20, 120));
assert.throws(() => M.issue(ref, raw.slice(0, 3), 100, 20, 60));
assert.throws(() => M.issue(ref.slice(0, 7), raw, 100, 20, 60));
assert.throws(() => M.issue(ref, raw, 100, NaN, 60));
assert.throws(() => M.issue(ref, raw, 601, 20, 60));
const base = M.issue(ref, raw, 100, 20, 60);
assert.deepEqual(base, M.issue(ref, raw, 100, 20, 120));
assert.deepEqual(
  base.sensor,
  M.issue(
    ref.map((x) => x + 17),
    raw,
    100,
    20,
    60,
  ).sensor,
);
assert.deepEqual(M.issue(ref, raw, 152, 60, 60), M.issue(ref, raw, 310, 100, 60));
const later = M.issue([...ref.slice(0, 7), -20], raw, 100, 20, 60);
for (const k of M.methods) {
  assert.deepEqual(base[k].slice(0, 3), later[k].slice(0, 3));
  assert.deepEqual(
    base[k].map((r) => r.at),
    M.steps,
  );
  assert.ok(base[k].every((r) => r.low < r.center && r.center < r.high));
}
assert.equal(M.csv(base).trim().split('\n').length, 25);
const cases = [];
for (let i = 0; i < 24; i++) {
  const body = ref.map((b, j) => Math.sin(0.45 * i + j / 5) * 1.43 * b + i * 0.61);
  const values = [61 + 4 * i, 76 + i * 5, 172 - i * 3, 92 + 3 * i];
  const median = 65 + 3 * i,
    iqr = 4 * i;
  cases.push({ body, values, median, iqr, result: M.issue(body, values, median, iqr, 60) });
}
process.stdout.write(JSON.stringify(cases));
