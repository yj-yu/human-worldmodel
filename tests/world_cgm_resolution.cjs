'use strict';
const assert = require('node:assert/strict');
globalThis.HWMStudio = {};
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const key of ['meal_hour', 'meal_day', 'meal_next', 'cgm_resolution']) {
  for (const suffix of ['_data', '_model']) require(root + key + suffix + '.js');
}
const {
  CgmResolutionModel: M,
  CgmResolutionData: A,
  MealNextData: N,
  MealDayModel: D,
} = globalThis.HWMStudio;
require(root + 'cgm_resolution_plot.js');
const plot = HWMStudio.CgmResolutionPlot;
for (const c of ['식후 5분 보정', '식후 5분씩 예측', '5분 센서 보정', 'meal five:']) {
  assert.equal(M.request(c).mealFive, true);
  assert.equal(M.request(c + ' 초코파이 두 개').updateText, '초코파이 두 개');
}
for (const bad of [null, '식후 15분 보정', '식후 5분 보정값', 'meal fives', 'meal five: ' + 'a'.repeat(490)])
  assert.equal(M.request(bad), null);
assert.deepEqual(A.model.previous, N.model.pooled);
const sample = M.template(),
  f = M.read(sample);
assert.equal('example' in f, false);
assert.equal(f.profile.count, 258);
assert.equal(f.profile.filled, 276);
for (const text of [
  sample + 'contact,110\n',
  sample.replace('glucose', 'email,glucose'),
  sample.replace('30,', '30,=1+'),
  sample + '125,105\n',
  sample + '60,601\n',
  sample.replace(/\n50,.*\n/, '\n'),
  sample.replace(/\n-1\d{3},.*/g, ''),
  sample + '\n'.repeat(D.limit),
])
  assert.throws(() => M.read(text), RangeError);
assert.throws(() => f.observe(65, 64), RangeError);
const old = M.bins(
  D.group(
    'minute,glucose\n-1440,100\n-1435,120\n-1435,130\n-1426,112\n-15,444\n30,88\n30,90\n30.1,91\n35.1,100',
    120,
  ),
);
assert.deepEqual(old.fine.slice(0, 3), [100, 125, 112]);
assert.equal(old.coarse[0], 112);
assert.equal(old.fine.at(-1), null);
assert.deepEqual(old.later.get(30), { minute: 30, value: 89 });
assert.deepEqual(old.later.get(35), { minute: 30.1, value: 91 });
const full = M.replay(f.profile, f.observe, 120);
assert.equal(full.scored.length, 10);
const edited = M.csv(full.rows, (t) => (t > 70 ? 'edited' : 'sim'));
assert(edited.startsWith(M.csv(full.rows.slice(0, 3), 'sim')));
assert.throws(() => M.csv(full.rows, () => 'anything'), RangeError);
const hole = M.read(sample.replace(/\n75,.*\n/, '\n'));
const sparse = M.replay(hole.profile, hole.observe, 120);
assert.deepEqual(
  sparse.rows.map((r) => r.from),
  [60, 65, 70],
);
assert.deepEqual(
  sparse.scored.map((r) => r.at),
  [80, 85],
);
assert(!sparse.current);
for (let age = 0; age <= 120; age++) {
  const res = M.replay(
    f.profile,
    (t, a) => {
      assert.equal(a, age);
      assert(t <= age);
      return f.observe(t, age);
    },
    age,
  );
  assert.deepEqual(
    res.rows,
    full.rows.filter((r) => r.from <= age),
  );
  assert.deepEqual(
    res.scored,
    full.scored.filter((r) => r.at <= age),
  );
  assert.equal(M.csv(res.rows, 'file').trim().split('\n').length, 1 + res.rows.length * 6);
  assert(!/NaN|undefined|Infinity/.test(plot.plot(res, 'previous', true) + plot.spark(res)));
}
const altered = M.read(sample.replace(/\n75,.*/, '\n75,210.1173'));
assert.deepEqual(altered.profile, f.profile);
assert.deepEqual(M.replay(altered.profile, altered.observe, 74), M.replay(f.profile, f.observe, 74));
assert.notDeepEqual(M.replay(altered.profile, altered.observe, 75).current, full.rows[3]);
assert.deepEqual(
  M.simulate(98, 0).slopes.local.map((v) => v.toFixed(9)),
  A.model.shared.map((v) => v.toFixed(9)),
);
assert.throws(
  () =>
    M.train(
      Array(95).fill(100),
      Array.from({ length: 285 }, (_, i) => (i % 6 ? 110 : null)),
    ),
  RangeError,
);
const cases = [];
for (let j = 0; j < 9; j++) {
  const seq = Array.from({ length: 285 }, (_, i) =>
    j === 0
      ? 123
      : (i + 5 * j) % 47 < 2
        ? null
        : 112 + 51 * Math.sin(i * 0.75 + j) + 21 * Math.cos(i * 0.31 + j),
  );
  const legacy = Array.from({ length: 95 }, (_, i) =>
    i % 13 === j ? null : 105 + 62 * Math.cos(i * 0.39 + 0.42 * j),
  );
  const profile = M.train(legacy, seq),
    points = M.times.map((at) => [
      at,
      j === 0
        ? 96
        : j === 1
          ? at % 10
            ? 20
            : 600
          : 111 + 44 * Math.sin(j + at / 14) + 39 * Math.cos(at / 4),
    ]);
  const panel = M.replay(profile, (t) => ({ minute: t, value: points.find((p) => p[0] === t)[1] }), 120);
  for (const key of M.methods)
    for (const r of panel.rows) assert(Math.abs(r.values[key].center - r.origin) <= 60.00001);
  cases.push({ legacy, seq, profile, inputs: panel.inputs.map((p) => p.value), rows: panel.rows });
}
process.stdout.write(JSON.stringify(cases));
