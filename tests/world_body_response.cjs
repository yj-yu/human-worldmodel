'use strict';
const assert = require('node:assert/strict');
for (const name of 'math food_data foods dynamics prompt atlas_data atlas_details skin_model atlas_renderer world_data body body_response body_response_mesh'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const {
  Dynamics: D,
  BodyResponse: R,
  BodyResponseMesh: M,
  Body: B,
  ScenarioPrompt: P,
} = globalThis.HWMStudio;
const near = (a, b, e = 1e-8) => assert.ok(Number.isFinite(a) && Math.abs(a - b) < e, a + ' vs ' + b);
const person = { mass: 71.92, height: 175, hr: 57.31, glucose: 88.9, fitness: 44, flow: 3.7 };
const meal = D.makeEvent('meal'),
  walk = D.makeEvent('walk', 30, { amount: 5.5 }),
  water = D.makeEvent('water', 10, { amount: 250 });
const run = D.plan(person, [meal, walk]);
const original = JSON.stringify(run);
const solver = R.create(run);
assert.strictEqual(R.create(run), solver);
assert.deepEqual(solver.progress(), { ready: false, done: 2, total: 4 });
assert.equal(solver.read('glucose', 45).parts, null);
assert.equal(solver.read('glucose', 45, 0).change, null);
assert.throws(() => solver.csv('hr'), /pending/);
assert.equal(solver.advance(0), false);
assert.equal(solver.advance(0), true);
const result = solver.read('glucose', 45);
near(result.delta, 30.314305093);
near(result.parts[0].share, 34.95816616);
near(result.parts[1].share, -4.643861068);
near(result.parts[1].removal, run.data.glucose[45] - D.plan(person, [meal]).data.glucose[45]);
near(result.parts[1].alone, D.plan(person, [walk]).data.glucose[45] - result.base);
near(result.parts[1].share, 0.5 * (result.parts[1].alone + result.parts[1].removal));
assert.equal(solver.peak('glucose'), 41);
assert.equal(solver.peak('hr', 0), null);
assert.equal(solver.peak('hr', 1), 60);
assert.throws(() => solver.read('invalid', 1), RangeError);
assert.throws(() => solver.read('hr', -1), RangeError);
assert.throws(() => solver.read('hr', 0, 5), RangeError);
assert.equal(original, JSON.stringify(run));

// Exhaustively check all minutes in each channel. No contribution may
// appear before its event, and the signed total must recover the day.
function check(run) {
  const engine = R.create(run);
  engine.advance();
  const base = D.plan(run.person, [], run.n, run.start);
  for (const key of R.fields) {
    const { actual, delta, parts } = engine.series(key);
    assert.equal(actual.length, run.n + 1);
    assert.equal(parts.length, engine.groups.length);
    for (let t = 0; t <= run.n; t++) {
      if (actual[t] != null && run.data[key] && key !== 'voided') near(actual[t], run.data[key][t]);
      if (delta[t] != null && base.data[key] && key !== 'voided')
        near(delta[t], actual[t] - base.data[key][t]);
      if (parts.some((row) => row.share[t] == null)) {
        assert.ok(parts.every((row) => row.share[t] == null));
        continue;
      }
      if (delta[t] == null) continue;
      near(
        parts.reduce((sum, row) => sum + row.share[t], 0),
        delta[t],
        1e-7,
      );
      for (const [i, row] of parts.entries()) {
        if (t < engine.groups[i].at) near(row.share[t], 0);
      }
    }
  }
  return engine;
}
check(run);
const empty = check(D.plan(person, [], 24));
assert.equal(empty.read('hr', 0).change, 0);
assert.equal(empty.read('excreted', 0).actual, null);
assert.equal(empty.csv('hr').trim().split('\r\n').length, 26);
const three = check(D.plan(person, [meal, walk, water], 122));
// Independent reference by explicitly integrating all six input orders.
// Insertion order never changes onset, dose or ordering inside the run.
const perms = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];
const target = Array(3).fill(0),
  items = [meal, walk, water];
for (const order of perms) {
  let used = [],
    prev = D.plan(person, [], 122).data.glucose[45];
  for (const i of order) {
    used.push(i);
    const next = D.plan(
      person,
      items.filter((e, j) => used.includes(j)),
      122,
    ).data.glucose[45];
    target[i] += (next - prev) / 6;
    prev = next;
  }
}
target.forEach((x, i) => near(three.read('glucose', 45, i).change, x));
const reversed = check(D.plan(person, [water, walk, meal], 122));
target.forEach((x, i) => near(reversed.read('glucose', 45, 2 - i).change, x));

const text = '초코파이 한 상자 먹고 한 시간 뒤에 소변';
const schedule = P.parse(text, { start: 480 });
assert.ok(schedule.ok);
const snack = D.plan(person, schedule.events, 150);
const bar = check(snack);
const sample = snack.samples[0];
assert.equal(sample.at, 80);
near(bar.read('released', 80).actual, sample.mg);
near(bar.read('voided', 80).actual, sample.ml);
near(bar.read('voided', 81).actual, 0);
near(bar.read('concentration', 80).actual / 1000, sample.weightVolumePct);
near(bar.read('bladder', 80).actual, sample.remaining);
near(bar.read('concentration', 80, 1).change, 0);
assert.ok(bar.read('bladder', 80, 1).change < 0);
const csv = bar.csv('concentration');
assert.ok(!/초코파이|height|meal|duration|NaN|undefined|[0-9]:[0-9]/.test(csv));
const lines = csv
  .trim()
  .split('\r\n')
  .map((v) => v.split(','));
assert.equal(lines.length, 303);
assert.ok(lines.every((row) => row.length === 13));
near(+lines[161][4], sample.mgDl);
const zero = D.plan({ ...person, renal: { initial: 0 } }, [D.makeEvent('void', 0)], 18);
const missing = check(zero).read('concentration', 0);
assert.equal(missing.actual, null);
assert.equal(missing.parts[0].share, null);
assert.equal(R.create(zero).csv('concentration').split('\r\n')[1].split(',')[4], '');
const large = D.plan(
  { ...person, renal: { delay: 7, initial: 35 } },
  [
    meal,
    walk,
    water,
    D.makeEvent('heat', 34, { duration: 12 }),
    D.makeEvent('void', 70, { amount: 55 }),
    D.makeEvent('coffee', 71),
    D.makeEvent('stress', 35),
    D.makeEvent('meal', 80),
    D.makeEvent('void', 92),
  ],
  120,
);
const grouped = check(large);
assert.equal(grouped.groups.length, 6);
assert.equal(grouped.progress().total, 64);
assert.deepEqual(
  grouped.groups.flatMap((g) => g.members).sort((a, b) => a - b),
  large.events.map((e, i) => i),
);
assert.deepEqual(grouped.groups[0].members, [0, 7]);
for (const k of Object.keys(D.events)) assert.ok(R.inputs([D.makeEvent(k)])[0].type);

// The fallback and the GPU consume the exact same body part mapping.
const { words, codes } = M.ids(),
  parts = B.anatomy().parts;
for (const [key, id] of Object.entries(M.tissue)) {
  assert.ok(R.fields.includes(key));
  if (id) assert.ok(codes.includes(id));
  const opts = M.options(key, { [key]: -0.38 }, 1, null);
  if (id) near(opts.response.signals[id * 4], -0.38, 1e-6);
  assert.ok(opts.levels.every((x) => x >= 0 && x <= 1));
}
assert.equal(R.fields.length, Object.keys(M.tissue).length);
for (const part of parts) {
  assert.equal(M.code(part), codes[part.id]);
  assert.equal((words[part.id >> 3] >>> (4 * (part.id & 7))) & 15, codes[part.id]);
}
M.sites.forEach(([, id], i) => {
  const p = parts.find((p) => p.key === id);
  assert.ok(p, id);
  if (i) assert.equal(M.code(p), i, id);
});
