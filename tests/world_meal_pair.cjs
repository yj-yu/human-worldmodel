'use strict';
const assert = require('node:assert/strict');
globalThis.HWMStudio = {};
for (const suffix of ['data', 'model'])
  require('../src/human_worldmodel/studio3d/assets/hwm_meal_pair_' + suffix + '.js');
const { MealPairModel: M, MealPairData: A } = globalThis.HWMStudio;
assert.deepEqual(M.times, [30, 45, 60, 90, 120]);
for (const cmd of ['식후 혈액 비교', '혈액과 센서 비교', '식후 두 지표 예측', 'Meal Pair:']) {
  const r = M.request(cmd);
  assert.ok(r.mealPair && r.tissue && r.mealUpdate);
  assert.equal(r.updateText, '');
  assert.equal(M.request(cmd + ' 초코파이 두 개').updateText, '초코파이 두 개');
}
for (const txt of ['meal pairs', '혈액 비교 아님', '식후 혈액 비교는', null, 'meal pair: ' + 'x'.repeat(480)])
  assert.equal(M.request(txt), null);
const anchors = [
  { at: 35, index: 0, available: 28 },
  { at: 70, index: 1, available: 20 },
  { at: 80, index: 2, available: 0 },
];
assert.equal(M.schedule([], 100), null);
assert.deepEqual(M.schedule(anchors, 30), { index: 0, age: 0 });
assert.deepEqual(M.schedule(anchors, 55), { index: 0, age: 20 });
assert.deepEqual(M.schedule(anchors, 95), { index: 1, age: 25 });
assert.deepEqual(M.schedule(anchors, 255), { index: 1, age: 120 });
for (const v of [NaN, null, 19, 601, Infinity, '42']) assert.equal(M.valid(v), false);
for (const v of [20, 132.2, 600]) assert.ok(M.valid(v));
for (const bad of [Array(2), [], [1, NaN], [1, 600]]) assert.throws(() => M.issue(30, 0, 15, bad, 'paired'));
assert.throws(() => M.issue(75, 0, 15, [40, 50], 'history'));
assert.throws(() => M.issue(30, 0, 15, [40, 50], '__proto__'));
assert.throws(() => M.points({ age: 120, method: 'paired', menu: '__proto__' }));
assert.throws(() => M.points({ age: 121, method: 'paired' }));
assert.throws(() => M.csv([], 'hold', 'private'));
assert.equal(M.issue(90, null, 8, [17, 18], 'history'), null);
assert.equal(M.issue(90, 3, null, [17, 18], 'paired'), null);
assert.deepEqual(M.issue(90, null, 8, [17, 18], 'hold').values, [8, 8]);
assert.deepEqual(M.issue(90, null, null, [17, 18], 'body').values, [17, 18]);
const projected = (t) => [t / 3 + 5, t / 2 - 8.2];
const recorded = (age) => (t) => {
  assert.ok(t <= age && t % 15 === 0 && t > 0, 'unavailable reading');
  return Math.sin(t / 37) * 32;
};
const all = [];
for (const method of M.methods) {
  const last = {};
  for (let age = 0; age <= 120; age++) {
    const reading = recorded(age);
    const rows = M.points({ age, method, reading, body: projected, measure: reading });
    const scoreOnly = M.points({ age, method, reading, body: projected, measure: () => null });
    assert.equal(M.csv(rows, method, 'manual'), M.csv(scoreOnly, method, 'manual'));
    assert.equal(
      M.focus(rows, age)?.at ?? null,
      age < 15
        ? null
        : (M.times.find((t) => t >= age && t - 15 <= age) ?? M.times.filter((t) => t <= age).at(-1)),
    );
    for (const [i, at] of M.times.entries()) {
      const row = rows[i];
      if (at - 15 > age) {
        assert.equal(row, null);
        continue;
      }
      assert.equal(row.from, at - 15);
      if (!last[at]) last[at] = row.result;
      assert.deepEqual(row.result, last[at]);
      assert.deepEqual(row.observed, at > age ? [null, null] : [reading(at), reading(at)]);
      assert.equal(
        row.errors.every((v) => v === null),
        at > age,
      );
      if (method === 'paired') {
        assert.equal(row.result.half, A.model.half[i]);
        assert.equal(row.result.terms.length, 5);
      } else assert.equal(row.result.half, null);
    }
  }
  for (const [menu, table] of Object.entries(A.menu)) {
    const rows = M.points({ age: 120, menu, method });
    assert.deepEqual(
      rows.map((v) => v.result.values),
      table.methods[method].point,
    );
    assert.deepEqual(
      rows.map((v) => v.observed),
      table.observed,
    );
    assert.deepEqual(
      rows.map((v) => v.errors),
      table.methods[method].error,
    );
    for (const age of [0, 15, 30, 44, 60, 75, 105, 119]) {
      const part = M.points({ age, menu, method });
      for (const item of part.filter(Boolean)) {
        assert.ok(item.from <= age);
        if (item.at > age)
          assert.deepEqual(
            [item.errors, item.observed],
            [
              [null, null],
              [null, null],
            ],
          );
      }
    }
  }
  for (const at of M.times)
    for (const [early, latest, blood, fluid] of [
      [13, 40, 22, 16.4],
      [-4.9, -15.2, 5.6, -21.1],
      [200, -301, -240, 350],
      [0, 0, 0, 0],
    ]) {
      const prev = at === 30 ? 0 : early;
      const { values, terms } = M.issue(at, prev, latest, [blood, fluid], method);
      if (terms)
        assert.deepEqual(
          [0, 1].map((i) => terms.reduce((n, x) => n + x[i], 0)),
          values,
        );
      all.push({ at, prev, latest, blood, fluid, method, values });
    }
}
process.stdout.write(JSON.stringify(all));
