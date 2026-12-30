'use strict';
// Synthetic inputs and aggregate coefficients only. Send all cases back to Python for parity.
const assert = require('node:assert/strict');
const dir = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const k of [
  'food_data',
  'foods',
  'dynamics',
  'prompt',
  'tissue_signal',
  'fruit_data',
  'fruit_model',
  'fruit_prompt',
  'meal_update_data',
  'meal_update_model',
  'meal_hour_data',
  'meal_hour_model',
])
  require(dir + k + '.js');
const {
  Dynamics: D,
  FruitModel: F,
  MealUpdateModel: M,
  MealHourModel: H,
  MealHourData: A,
} = globalThis.HWMStudio;
const original = D.plan({}, [D.makeEvent('meal', 20)], 150, 480);
const prompt = H.request('식후 한 시간 보정 초코파이 한 상자 먹고 30분 뒤 20분 걷기');
assert.ok(prompt.tissue && prompt.mealUpdate && prompt.mealHour);
assert.equal(H.request('meal hour: slow smoothie').updateText, 'slow smoothie');
assert.equal(H.request('식후 60분 예측').updateText, '');
assert.equal(H.request('식후 1시간 보정').mealHour, true);
for (const s of [
  'meal hourly',
  '식후 30분 예측',
  '식후 60분 예측량',
  '식후 보정',
  'meal hour ' + 'z'.repeat(481),
  null,
])
  assert.equal(H.request(s), null);
const plan = M.parse(prompt.updateText, original).run;
const lap = M.create(plan);
assert.equal(lap.sample(60).total, 300);
assert.ok(H.outside(lap));
assert.ok(H.outside(M.create(D.plan({}, [D.makeEvent('meal', 0), D.makeEvent('meal', 120)], 240, 480))));
assert.ok(H.outside(M.create(D.plan({}, [D.makeEvent('meal', 0), D.makeEvent('walk', 80)], 120, 480))));
assert.ok(!H.outside(M.create(original)));
assert.throws(() => lap.reading(45), /reading/);
for (const wrong of [[88, 90, 102, 167, 244], [NaN], Array(4), ['98'], [19.9], [601], [], undefined])
  assert.throws(() => H.validate(wrong), /readings/);
assert.deepEqual(H.validate([20, 24, 98.5, 600]), [4, 78.5, 580]);
for (const age of [-1, 120.1, 21.5, NaN]) assert.throws(() => H.time(age), /minute/);
for (const age of [0, 14, 15, 29, 30, 59, 60, 119, 120]) {
  const clock = H.time(age);
  assert.deepEqual(
    clock,
    [0, 15, 30, 60].filter((x) => x <= age),
  );
  const rows = H.replay(lap.ref, clock.map(lap.reading), 'residual', age);
  assert.equal(rows.length, +(age >= 30) + +(age >= 60));
  if (age < 60)
    assert.throws(() => H.replay(lap.ref, [...clock.map(lap.reading), 98], 'residual', age), /future/);
}
assert.throws(() => H.issue(lap.ref, [0, 2], 'unknown'), /method/);
for (const bad of [[0], [1, 2, 3, 4], [0, NaN], [], [0, null]])
  assert.throws(() => H.issue(lap.ref, bad, 'signals'), /prefix/);
assert.throws(() => H.issue(Array(8), [0, 2], 'residual'), /reference/);
const checks = [];
for (const code of F.foods) {
  const session = M.create(M.menu(code));
  const b = Object.freeze(session.ref.slice());
  const body = session.sample(60);
  assert.deepEqual(session.mock(2), H.clock.slice(0, 3).map(session.reading));
  for (const v of [
    [90, 112, 150, 117],
    [90, 75, 42, 44],
    [100, 100, 100, 100],
    [93.5, 105.25, 122, 139.5],
  ]) {
    const raw = Object.freeze(v);
    for (const kind of H.methods) {
      const rows = H.replay(b, raw, kind, 60);
      const first = H.replay(b, raw.slice(0, 3), kind, 30);
      assert.deepEqual(first, [rows[0]]);
      assert.deepEqual(
        rows,
        H.replay(
          b,
          raw.map((x) => x + 20),
          kind,
          120,
        ),
      );
      const later = H.replay(b, [...raw.slice(0, 3), raw[3] + 60], kind, 60);
      assert.deepEqual(rows[0], later[0]);
      assert.notEqual(rows[1].center, later[1].center);
      if (kind === 'signals')
        assert.deepEqual(
          rows,
          H.replay(
            b.map((x) => x + 30),
            raw,
            kind,
            60,
          ),
        );
      if (kind === 'decay')
        assert.equal(rows[0].center, M.forecast(b, M.observed(v.slice(0, 3)), kind).center[5]);
      const lines = H.csv(rows).trim().split('\r\n');
      assert.equal(lines.length, 3);
      assert.doesNotMatch(lines[0], /outcome|actual|raw|baseline|observed_value/);
      assert.deepEqual(
        lines.slice(1).map((line) => line.split(',').slice(1, 4)),
        [
          ['30', '120', '90'],
          ['60', '120', '60'],
        ],
      );
      for (const r of rows) {
        assert.ok(r.low < r.center && r.center < r.high);
        const { body, remaining, adjustment } = r.terms;
        assert.equal(body + remaining + adjustment, r.center);
        if (kind === 'signals') assert.equal(body, 0);
        if (kind === 'decay') assert.equal(adjustment, 0);
      }
      checks.push([code, H.validate(raw), rows]);
    }
  }
  assert.deepEqual(session.sample(60), body);
}
process.stdout.write(JSON.stringify({ fit: A.model.fit, checks }));
