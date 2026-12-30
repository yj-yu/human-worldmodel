'use strict';
// Simulated menus and synthetic observations only. No device records enter Node.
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
])
  require(dir + k + '.js');
const { Dynamics: D, FruitModel: F, MealUpdateModel: M, MealUpdateData: A } = globalThis.HWMStudio;
const close = (a, b) => assert.ok(Number.isFinite(a) && Math.abs(a - b) < 1e-8, [a, b].join(' != '));
const original = D.plan({}, [D.makeEvent('meal', 5), D.makeEvent('water', 25)], 60, 480);
const snapshot = JSON.stringify(original.events);
assert.equal(M.request('음식 먹고 30분 걷기'), null);
assert.equal(M.request('식후 보정량'), null);
assert.equal(M.request('식후 실험 스무디'), null);
assert.equal(M.request('식후 30분 예측').updateText, '');
assert.equal(M.request('meal update: slow smoothie').updateText, 'slow smoothie');
const prompt = M.request('식후 보정 초코파이 한 상자 먹고 30분 뒤 20분 걷기');
assert.ok(prompt.mealUpdate && prompt.tissue);
const day = M.parse(prompt.updateText, original);
assert.equal(day.item, 'sentence');
assert.deepEqual(
  day.run.events.map((e) => [e.kind, e.at, e.duration]),
  [
    ['meal', 0, 20],
    ['walk', 50, 20],
  ],
);
const run = M.create(day.run);
assert.equal(run.sample(20).total, 300);
assert.equal(run.outside, true);
assert.ok(run.sample(60).pulse > run.sample(45).pulse);
const two = M.parse('초코파이 두 개 먹고 30분 뒤 20분 걷기', original);
assert.equal(M.anchors(two.run)[0].available, 50);
const custom = M.parse('스무디 탄수화물 40g 식이섬유 6g 과당비 1.5 20분', original);
assert.equal(custom.item, 'custom');
assert.equal(M.create(custom.run).sample(15).total, 40);
assert.equal(M.parse('Slow smoothie', original).item, 'SLOW');
for (const s of ['', '?', '20분 걷기', '스무디 400g', '기본 스무디 vs 느린 스무디', 'x'.repeat(501)])
  assert.throws(() => M.parse(s, original), RangeError);
assert.equal(M.menu('world', original), original);
const trial = M.create(original);
assert.equal(trial.start, 5);
assert.ok(trial.body.n >= 125);
assert.equal(original.n, 60);
assert.equal(JSON.stringify(original.events), snapshot);
assert.throws(() => M.create(original, 1), /meal/);
const mixed = D.plan(
  {},
  [
    D.makeEvent('meal', 0, { amount: 60, fiber: 4, duration: 30 }),
    D.makeEvent('meal', 22, { amount: 35, fat: 5 }),
    D.makeEvent('meal', 1330),
  ],
  1440,
  360,
);
assert.deepEqual(M.anchors(mixed), [
  { index: 0, at: 0, available: 56 },
  { index: 1, at: 22, available: 35 },
]);
const lap = M.create(mixed, 1);
assert.ok(lap.outside);
assert.equal(lap.sample(5).minute, 27);
assert.throws(() => M.create(mixed, 2), /meal/);
assert.throws(() => lap.sample(125), /minute/);
assert.throws(() => lap.sample(0.5), /minute/);
for (const row of [lap, run, trial, M.create(custom.run), ...F.foods.map((f) => M.create(M.menu(f)))]) {
  const zero = row.sample(0);
  for (let i = 0; i <= 120; i++) {
    const r = row.sample(i);
    assert.equal(r.age, i);
    assert.equal(r.minute, row.start + i);
    assert.ok(r.pulse > 0 && r.breaths > 0);
    assert.ok(r.consumed >= -1e-9 && r.consumed <= r.total + 1e-9);
    close(r.consumed, r.stomach + r.intestine + r.absorbed);
    if (i % 15 === 0 && i > 0) close(row.ref[i / 15 - 1], r.fluid - zero.fluid);
  }
  const frozen = row.sample(60);
  assert.equal(row.answer().length, 6);
  assert.throws(() => row.mock(3), /cutoff/);
  for (let n = 0; n <= 2; n++) {
    const raw = row.mock(n);
    assert.equal(raw.length, n + 1);
    assert.deepEqual(raw, row.mock(2).slice(0, n + 1));
    for (const method of M.methods) {
      const p = M.forecast(row.ref, M.observed(raw), method);
      assert.deepEqual(p.time, [45, 60, 75, 90, 105, 120]);
      assert.equal(p.cutoff, n * 15);
      const lines = M.csv(p, row.ref).trim().split('\r\n');
      assert.equal(lines.length, 7);
      assert.equal(Number(lines[1].split(',')[3]), 45 - 15 * n);
      assert.doesNotMatch(lines[0], /baseline|raw|observed_value/);
      assert.ok(p.center.every(Number.isFinite));
      if (method === 'decay') {
        assert.equal(p.low, null);
        if (!n) assert.deepEqual(p.center, row.ref.slice(2));
      } else {
        assert.ok(p.low.every((a, i) => a < p.center[i] && p.center[i] < p.high[i]));
        if (method === 'signals')
          assert.deepEqual(
            p,
            M.forecast(
              row.ref.map((x) => x + 300),
              M.observed(raw),
              method,
            ),
          );
      }
    }
  }
  assert.deepEqual(row.sample(60), frozen);
}
for (const invalid of [[90, null], [19.99], [601], [NaN], ['90'], [], [90, 110, 140, 185]])
  assert.throws(() => M.observed(invalid), /readings/);
assert.deepEqual(M.observed([20, 30, 600]), [10, 580]);
assert.throws(() => M.observed(Array(2)), /readings/);
assert.throws(() => M.forecast(Array(8), [], 'signals'), /body/);
assert.throws(() => M.forecast(lap.ref, [0, 0, 0], 'signals'), /prefix/);
assert.throws(() => M.forecast(lap.ref, lap.answer(), 'signals'), /prefix/);
assert.throws(() => M.forecast(lap.ref, [1, Infinity], 'decay'), /prefix/);
assert.throws(() => M.forecast(lap.ref.slice(0, 7), [], 'decay'), /body/);
assert.throws(() => M.forecast(lap.ref, [], 'unknown'), /method/);
const checks = [];
for (const code of F.foods) {
  const session = M.create(M.menu(code));
  for (const early of [
    [22, 60],
    [-15, -48],
    [0, 0],
    [15.5, 35.25],
  ]) {
    const prefix = Object.freeze(early.slice());
    const b = Object.freeze(session.ref.slice());
    for (let n = 0; n <= 2; n++)
      for (const method of M.methods) {
        const out = M.forecast(b, prefix.slice(0, n), method);
        checks.push([code, early, n, out]);
      }
  }
}
process.stdout.write(JSON.stringify({ fit: A.fit, checks }));
