'use strict';
// Unit-flow constraints on the same network used by both viewers.
const assert = require('node:assert/strict');
for (const k of 'math dynamics atlas_data atlas_details skin_model atlas_renderer world_data body lv_data lv pulse_data pulse_wave perfusion_data perfusion'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
const { Dynamics: D, PulseWave: P, Perfusion: F, PerfusionData: T, Body: B } = globalThis.HWMStudio;
const near = (x, y, tol = 1e-9) => assert.ok(Math.abs(x - y) < tol, x + ' vs ' + y);
const root = P.tree(),
  base = P.meanFractions(root),
  unit = P.solve(60, 1);
const fixed = P.fixedShare();
near(T.share, 0.651456);
near(fixed, base[44] + base[50]);
near(fixed, F.fixed()[5]);
assert.equal(F.regions.length, 6);
// Every path must cross exactly one reported region. Include the
// intercostal terminal even though it has no separate arterial probe.
const cuts = F.regions.flatMap((r) => r.ids);
let leaves = 0;
for (const end of root.rows.slice(1).filter((r) => r.load)) {
  let count = 0;
  leaves++;
  for (let i = end.id; i; i = root.rows[i].parent) count += cuts.filter((k) => k === i).length;
  assert.equal(count, 1, end.name);
}
assert.equal(leaves, 28);
near(
  F.fixed().reduce((a, b) => a + b),
  1,
);
near(F.fixed()[2], base[26] + base[29] + base[34] + base[40]);
assert.equal(P.recruit(root), root);
for (const share of [NaN, Infinity, -1, fixed - 1e-7, 1, 2])
  assert.throws(() => P.recruit(root, share), RangeError);
for (const x of [NaN, -1, 1.1]) assert.throws(() => P.recruit(root, T.share, x), RangeError);
assert.throws(() => P.recruit(P.recruit(root, T.share), T.share), RangeError);

function balance(run, share, floor) {
  const { p, q, mean, width, model } = run,
    { rows, legG } = model;
  const result = F.distribution(run);
  assert.equal(F.distribution(run), result);
  assert.ok(Object.isFrozen(result) && result.every(Object.isFrozen));
  near(
    result.reduce((v, r) => v + r.litres, 0),
    (run.hr * run.stroke) / 1e3,
  );
  near(
    result.reduce((v, r) => v + r.share, 0),
    1,
  );
  near(result[5].share, share);
  near(q[0], mean);
  near(q[rows[44].end * width], (mean * share) / 2);
  near(q[rows[50].end * width], (mean * share) / 2);
  assert.ok(legG >= 0 && p[0] / mean + 1e-10 >= unit.p[0] * floor);
  if (model.lift > 0) near(p[0] / mean, unit.p[0] * floor);
  const power = (i) => p[i] * q[i] + p[i + 1] * q[i + 1];
  let total = 0;
  for (const r of rows.slice(1)) {
    const j = r.end * width,
      h = r.first * width;
    near(q[j], q[h]);
    const g = r.id === 44 || r.id === 50 ? legG : 0;
    total += g * p[j];
    if (r.load) {
      assert.ok(r.load.r1 > 0 && r.load.r2 >= 0 && r.load.compliance > 0);
      near(p[j], r.load.resistance * q[j]);
      total += q[j];
    }
    for (let k = 0; k < width; k += 2) {
      const i = j + k;
      assert.ok(power(i) >= -1e-8 && power(h + k) + 1e-8 >= power(i));
      if (r.load) continue;
      const [a, b] = r.children.map((id) => rows[id].first * width + k);
      for (const l of [0, 1]) {
        near(p[i + l], p[a + l]);
        near(p[i + l], p[b + l]);
        near(q[i + l], q[a + l] + q[b + l] + g * p[i + l]);
      }
    }
  }
  near(total, mean);
}

for (const [hr, sv, scale] of [
  [44, 47, 0.75],
  [100, 115, 1],
  [184, 76, 1.25],
]) {
  for (const [target, floor] of [
    [0, 0],
    [fixed + 1e-9, 0.999999],
    [0.167, 0.99],
    [0.39, 0.5],
    [T.share, 1],
    [T.share, 0.24],
  ]) {
    const run = P.solve(hr, sv, scale, target, floor);
    assert.equal(P.solve(hr, sv, scale, target, floor), run);
    balance(run, target || fixed, floor);
    const fractions = P.meanFractions(run.model);
    near(fractions[44] + fractions[50], target || fixed);
    for (const r of run.model.rows.slice(1)) {
      near(r.arrival * scale, root.rows[r.id].arrival);
      near(fractions[r.id] * run.mean, run.q[run.width * r.first]);
    }
  }
}
// The illustrative floor is an offset upstream of the loads, preserving
// all regional totals while increasing the unit inlet pressure gradient.
const high = P.solve(63, 83, 1, T.share, 0.9),
  free = P.solve(63, 83, 1, T.share);
assert.ok(high.model.lift > 0 && high.model.legG < free.model.legG);
F.distribution(high).forEach((r, i) => near(r.share, F.distribution(free)[i].share));
const fine = P.response(P.recruit(P.tree(1, 0.001875), T.share, 0.9), 63, 83);
for (const id of [1, 5, 8, 15, 22, 29, 36, 38, 44, 45, 48, 50, 51, 54])
  for (let k = 0; k < 256; k++) {
    const u = id === 1 ? 0 : 1,
      x = high.at(id, u, k / 256),
      y = fine.at(id, u, k / 256);
    near(x.delta, y.delta, 0.012);
    near(x.flow, y.flow, 0.007);
  }
assert.deepEqual(P.meanFractions(root), base);

// Exercise demand rises from the scheduled start and recovers after the
// last active minute. Neither later events nor a changed display can
// reach back and change earlier oxygen uptake or any model output.
const profile = { hr: 57, mass: 71.92, flow: 3.7, fitness: 44 };
const make = (kind, amount, at = 0) => D.makeEvent(kind, at, { amount, duration: 20 });
const walk = make('walk', 5.5),
  day = D.plan(profile, [walk], 60);
const original = structuredClone(day.data);
assert.throws(() => F.drive(day, -1), RangeError);
assert.throws(() => F.drive(day, 0.1), RangeError);
assert.throws(() => F.drive(day, 61), RangeError);
const next = D.plan(profile, [walk, make('ergometer', 100, 28)], 60);
for (let i = 0; i <= 28; i++) assert.deepEqual(F.drive(next, i), F.drive(day, i));
for (const [i, litres] of [
  [0, 0.3484],
  [1, 2.474],
  [20, 3.60045],
  [21, 1.421],
  [24, 0.417],
  [60, 0.3484],
]) {
  const { run, drive: d } = F.calculate(day, i);
  near(F.distribution(run)[5].litres, litres, 0.001);
  const alt = F.calculate(day, i, 1, false);
  near(F.distribution(alt.run)[5].share, fixed);
  near(run.mean, alt.run.mean);
  near(run.hr, alt.run.hr);
  near(run.stroke, alt.run.stroke);
  near(run.at(44, 1, 0.3).ms, alt.run.at(44, 1, 0.3).ms);
  F.alternative(alt.drive).forEach((v, k) => near(v, F.distribution(run)[k].share));
  assert.equal(d.recovering, [21, 24].includes(i));
  assert.equal(d.activity, i === 0 || i === 60 ? 'rest' : 'gait');
}
assert.deepEqual(day.data, original);
for (const [kind, amount, activity] of [
  ['run', 11, 'gait'],
  ['cycle', 15, 'pedal'],
  ['ergometer', 100, 'pedal'],
  ['lift', 5, 'rest'],
  ['cook', 2, 'rest'],
  ['heat', 36, 'rest'],
]) {
  const test = D.plan(profile, [make(kind, amount)], 60);
  const { run, drive: d } = F.calculate(test, 15);
  assert.equal(d.activity, activity);
  if (kind === 'ergometer' || kind === 'run') near(d.target, T.share);
  if (activity === 'rest') near(d.target, fixed);
  near(F.distribution(run)[5].share, d.target);
}
const hot = D.plan(profile, [walk, make('heat', 36)], 60);
assert.ok(F.drive(hot, 15).exposure < F.drive(day, 15).exposure);
const extreme = D.plan(
  { age: 80, hr: 40, mass: 160, flow: 8, fitness: 85, flowGain: 7 },
  [D.makeEvent('run', 0, { duration: 20, amount: 20, grade: 10 })],
  60,
);
const x = F.calculate(extreme, 20);
assert.ok(x.drive.high && x.run.stroke > 500);
near(x.drive.output, x.run.mean * 0.06);
balance(x.run, T.share, x.drive.restFraction);

// Native IDs must select identical regions on the CPU and in packed
// WebGL uniforms. Unassigned body parts must stay unassigned.
const palette = F.tints(high, 5);
const counts = new Uint32Array(7);
for (const p of B.anatomy().ranges.values()) {
  const i = F.classify(p);
  counts[i]++;
  assert.equal(i, palette.codes[p.id]);
  assert.equal(i, (palette.words[p.id >> 3] >>> (4 * (p.id & 7))) & 15);
  if (p.group === 'kidney') assert.equal(i, 4);
  if (p.key === 'FJ1451') assert.equal(i, 3);
  if (p.group === 'quadriceps') assert.equal(i, 6);
}
assert.ok(counts.every((n) => n > 0));
assert.ok(palette.rgba.every(Number.isFinite));
assert.ok(palette.rgba[23] > F.tints(unit, 5).rgba[23]);
