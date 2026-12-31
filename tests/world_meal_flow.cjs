'use strict';
const assert = require('node:assert/strict');
const S = (globalThis.HWMStudio = {});
for (const key of [
  'math',
  'dynamics',
  'lv_data',
  'lv',
  'pulse_data',
  'pulse_wave',
  'perfusion_data',
  'perfusion',
  'meal_flow_data',
  'meal_flow',
]) {
  require(__dirname + '/../src/human_worldmodel/studio3d/assets/hwm_' + key + '.js');
}
const P = S.PulseWave,
  M = S.MealFlow;

const D = S.Dynamics,
  F = S.Perfusion;
const profile = { hr: 57, mass: 71.92, flow: 3.7, fitness: 44 };
const food = (amount, at = 0, duration = 0, rest = {}) =>
  D.makeEvent('meal', at, { amount, duration, ...rest });
const exercise = D.makeEvent('walk', 30, { amount: 5.5, duration: 30 });
const make = (...events) => D.plan(profile, events, 240);
const day = make(food(60), exercise);
const near = (a, b, e = 1e-8) => assert.ok(Number.isFinite(a) && Math.abs(a - b) < e, a + ' vs ' + b);
const sum = (v) => v.reduce((s, x) => s + x, 0);
const prior = structuredClone(day.data);
const events = structuredClone(day.events);
const model = P.tree(),
  base = P.meanFractions(model);
const inputs = food(100, 2, 15, { fat: 10, protein: 20, fiber: 10 });
near(M.energy(inputs), 530);
near(M.energy(D.serve(inputs, 9)), 318);
for (const args of [
  [-1, 2],
  [Infinity, 0],
  [1, 2, 1.1],
  [1, 4, 0, 'unknown'],
])
  assert.throws(() => M.curve(...args), RangeError);
for (const args of [
  [35, 1, 0],
  [832, 40, 10],
  [610, 40, 16],
  [500, -1, 12],
  [500, 131, 10],
]) {
  assert.throws(() => M.preview(day, 0, 'clock', ...args), RangeError);
}
assert.equal(M.supported(239, 0), 'size');
assert.equal(M.supported(1000 / 4.184, 0), 'ok');
assert.equal(M.supported(717, 15), 'ok');
assert.equal(M.supported(717.1, 0), 'size');
assert.throws(() => P.scaleLoad(model, 1, 2), RangeError);
assert.throws(() => P.scaleLoad(model, 34, 0), RangeError);
assert.throws(() => M.balance(model, 4000, 0, 4000), RangeError);
assert.throws(() => M.solve(day, -1), RangeError);
assert.throws(() => M.solve(day, 1, 'energy'), RangeError);
assert.throws(() => M.solve(day, 45, 'clock', 0, 0.655), RangeError);
const scheduled = make(food(70, 30), food(75, 110, 15));
assert.equal(M.select(scheduled, 0).status, 'before');
assert.equal(M.select(scheduled, 30).index, 0);
assert.equal(M.select(scheduled, 110).index, 1);
assert.equal(M.select(scheduled, 110, 0).index, 0);
assert.equal(M.select(scheduled, 110, 0).overlap, true);
assert.equal(M.select(scheduled, 110).overlap, true);
assert.equal(M.select(scheduled, 151).overlap, false);
assert.equal(M.select(scheduled, 151, 0).status, 'late');
assert.equal(M.select(scheduled, 151, 99).index, 1);
// Holding or omitting the response keeps the original solver and all harmonics.
for (const [d, t, mode, status] of [
  [make(), 0, 'dose', 'empty'],
  [make(food(42)), 30, 'clock', 'size'],
  [make(food(140, 0, 0, { fat: 32 })), 60, 'dose', 'size'],
  [make(food(95, 0, 17)), 1, 'dose', 'duration'],
  [scheduled, 15, 'clock', 'before'],
  [make(food(95)), 121, 'clock', 'late'],
  [day, 45, 'off', 'ok'],
]) {
  const baseline = F.calculate(d, t);
  const data = M.solve(d, t, mode);
  assert.equal(data.info.status, status);
  assert.equal(data.info.active, false);
  assert.equal(data.run, baseline.run);
  near(data.info.output, d.data.flow[t]);
  near(data.info.after.sma, data.info.before.sma);
}
// With unspecified duration the solver and the gut must use identical
// weights. The locked study's t=0 glucose bolus retains its own clock.
for (const mode of ['clock', 'dose']) {
  for (const t of [0, 1, 6, 20, 45, 88, 120]) {
    const observed = M.scheduled(517, t, 0, mode);
    const expected = [0, 0, 0];
    const meal = food(60);
    for (let j = 0; j < t; j++) {
      const w = D.intakeRate(meal, j, 1);
      M.curve(517, t - j - 0.5, 0, mode).forEach((v, k) => (expected[k] += v * w));
    }
    observed.forEach((v, i) => near(v, expected[i]));
    assert.deepEqual(M.scheduled(517, t, 5, mode), M.curve(517, t, 5, mode));
  }
  assert.ok(M.scheduled(517, 1, 0, mode)[0] < M.curve(517, 1, 0, mode)[0]);
  assert.deepEqual(M.curve(0, 48, 10, mode), [0, 0, 0]);
}
for (const [k, v] of Object.entries(S.MealFlowData.external)) {
  const i = S.MealFlowData.outputs.indexOf(k);
  const mae = (values) =>
    sum(
      values.map(
        (x, j) => Math.abs(x - v.observed[j]) * (i === 0 ? [0.5, 0.25, 0.25][j] : 1 / values.length),
      ),
    );
  near(mae(v.observed.map(() => 0)), v.mae.none);
  for (const mode of ['clock', 'dose']) {
    const curves = {
      Balks: M.curve(650, 40, 10, mode)[i],
      Muller15: M.curve(800, 30, 15, mode)[i],
      Muller30: M.curve(800, 45, 15, mode)[i],
      Siebner: Math.max(...Array.from({ length: 46 }, (_, j) => M.curve(398, 2 + j, 2, mode)[i])),
      Gasbjerg: sum(Array.from({ length: 9 }, (_, j) => M.curve(300, 10 + j * 10, 0, mode)[i])) / 9,
    };
    v.order.forEach((name, j) => near(v[mode][j], curves[name]));
    near(mae(v[mode]), v.mae[mode]);
  }
}
// Every harmonic is continuous across the bifurcations. The means
// of the two recruited leg beds include their extra runoff.
function network(run, info) {
  const {
    width,
    p,
    q,
    model: { rows, legG },
  } = run;
  near(run.mean * 60, info.after.output);
  near(info.hr * info.stroke, info.after.output);
  near(sum(info.after.regions), info.after.output);
  near(info.after.sma + info.after.outside, info.after.output);
  for (const r of rows.slice(1)) {
    const j = r.end * width;
    near(q[j] * 60, info.after.branches[r.id]);
    if (r.load) {
      near(p[j], r.load.resistance * q[j]);
      assert.ok(r.load.r1 > 0 && r.load.r2 >= 0);
      continue;
    }
    const g = [44, 50].includes(r.id) ? legG : 0;
    for (let k = 0; k < width; k++) {
      const [u, v] = r.children.map((i) => rows[i].first * width + k);
      near(p[u], p[j + k]);
      near(p[v], p[j + k]);
      near(q[u] + q[v] + p[j + k] * g, q[j + k]);
    }
  }
}
for (const [d, t, pick, speed] of [
  [day, 0, 0, 1],
  [day, 45, 0, 0.75],
  [day, 120, 0, 1.25],
  [scheduled, 126, 1, 1],
  [scheduled, 126, 0, 1],
]) {
  for (const mode of ['clock', 'dose']) {
    const a = M.solve(d, t, mode, pick, speed);
    const b = M.solve(d, t, mode, pick, speed, true);
    const { kcal, time, duration } = a.info.meal;
    const [h, q, s] = M.scheduled(kcal, time, duration, mode);
    for (const { run, info } of [a, b]) {
      network(run, info);
      const expected = M.preview(d, t, mode, kcal, time, duration, speed, info.hold);
      assert.deepEqual(info.after, expected.after);
      near(info.hr - d.data.hr[t], h);
      near(info.output - d.data.flow[t], q);
      near(info.after.sma - info.before.sma, s);
      near(info.after.outside - info.before.outside, 1000 * q - s);
    }
    for (const i of [36, 38]) near(b.info.before.branches[i], b.info.after.branches[i]);
    near(a.info.after.sma, b.info.after.sma);
    near(a.info.after.output, b.info.after.output);
    if (time > 0) assert.ok(a.info.after.kidneys > b.info.after.kidneys);
  }
}
near(M.solve(day, 45).info.after.sma, 989.63058, 0.0001);
assert.deepEqual(P.meanFractions(model), base);
assert.deepEqual(prior, day.data);
assert.deepEqual(events, day.events);
