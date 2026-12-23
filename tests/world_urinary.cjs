// Pure geometry and water accounting, no GPU, private data or network.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
for (const mod of [
  'math',
  'atlas_data',
  'atlas_details',
  'skin_model',
  'atlas_renderer',
  'urinary_data',
  'water_data',
  'dynamics',
  'urinary',
  'water_studies',
  'home_uroflow',
  'home_uro_view',
])
  require(path.join(__dirname, '../src/human_worldmodel/studio3d/assets/hwm_' + mod + '.js'));
const { Urinary: U, Dynamics: D, WaterData: W } = globalThis.HWMStudio;
function near(x, y, eps = 1e-6) {
  assert.ok(Math.abs(x - y) < eps, x + ' vs ' + y);
}
const raw = U.anatomy();
assert.equal(raw.length, 48);
assert.equal(
  raw.reduce((s, r) => s + r.faces.length / 3, 0),
  55080,
);
const reference = {
  FJ3144: 16.17257,
  FJ3145: 103.74116,
  FJ3146: 15.52141,
  FJ3147: 106.8777,
  FJ3148: 0.37198,
  FJ3149: 76.4762,
};
for (const r of raw) {
  const { part, xyz, faces } = r;
  assert.ok(faces.every((v) => v < part.n));
  assert.ok(xyz.every(Number.isFinite));
  if (reference[part.key]) {
    const { volume } = U.measure(xyz, faces);
    near(volume / reference[part.key], 1, 0.0006);
  }
}
// Winding number by the signed solid angle of the closed shell.
function winding(point, v, f) {
  const at = (i) => [v[3 * i] - point[0], v[3 * i + 1] - point[1], v[3 * i + 2] - point[2]];
  const dot = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  let sum = 0;
  for (let i = 0; i < f.length; i += 3) {
    const a = at(f[i]),
      b = at(f[i + 1]),
      c = at(f[i + 2]),
      A = Math.hypot(...a),
      B = Math.hypot(...b),
      C = Math.hypot(...c);
    const n =
      a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    sum += Math.atan2(n, A * B * C + dot(a, b) * C + dot(b, c) * A + dot(c, a) * B);
  }
  return sum / (2 * Math.PI);
}
const outlet = [
  [-1, 870.63, -8.84],
  [24.25, 896.15, -14.07],
  [-10.06, 889.31, -15.01],
];
function checkTopology(row, passes) {
  const f = row.faces;
  near(U.measure(row.xyz, f).volume, row.original.volume);
  assert.equal(f.length, 3 * 226 * 4 ** passes);
  const edges = new Set();
  for (let i = 0; i < f.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = f[i + j],
        b = f[i + ((j + 1) % 3)];
      assert.ok(a !== b && !edges.has(a + ',' + b));
      edges.add(a + ',' + b);
    }
    // The centre is inside every face's inward half-space. Consequently
    // the homothetic cavity cannot pierce the outer wall at any volume.
    const point = (n) => row.center.map((x, j) => row.xyz[3 * f[i + n] + j] - x);
    const a = point(0),
      b = point(1),
      c = point(2);
    assert.ok(
      a.reduce((s, v, j) => s + v * (b[(j + 1) % 3] * c[(j + 2) % 3] - c[(j + 1) % 3] * b[(j + 2) % 3]), 0) > 0,
    );
  }
  for (const edge of edges) assert.ok(edges.has(edge.split(',').reverse().join(',')));
}
// Integrate each surface before moving on to the other one, then check
// both integrals again after the contour and solid-angle calculations.
function checkFilling(row, passes) {
  const f = row.faces;
  let prior = 0;
  for (const ml of [0, 50, 100, 200, 338, 500, 620]) {
    const state = U.shape(row, ml);
    const shell = U.shell(row, state);
    const cavity = U.shell(row, state, true);
    const volume = Math.min(550, Math.max(40, ml));
    const outer = U.measure(shell, f).volume;
    near(outer, volume + 44.6);
    const inner = U.measure(cavity, f);
    near(inner.volume, volume);
    near(outer - inner.volume, 44.6);
    const line = U.calipers(row, state);
    const jet = U.jetOrigin(row, state);
    assert.ok(jet[0] < state.center[0] && jet[1] < state.center[1]);
    near(winding([jet[0], jet[1], jet[2] + 0.01], cavity, f), 1);
    near(winding([jet[0], jet[1], jet[2] - 0.01], cavity, f), 0);
    near(U.measure(shell, f).volume, outer);
    near(U.measure(cavity, f).volume, inner.volume);
    assert.ok(line.length > prior);
    prior = line.length;
    near(line.length, Math.hypot(...line.front.map((v, i) => v - line.rear[i])));
    assert.ok(line.thickness > 1 && line.thickness < 6);
    for (const [side, p] of outlet.entries()) {
      const tip = side ? U.distal(...p, state, []) : p;
      near(winding(tip, shell, f), 1);
    }
    if (ml === 338 && passes === 3) {
      near(line.length, 106.77, 0.01);
      near(line.thickness, 2.191, 0.002);
      near(inner.si, 0.9425, 0.0001);
    }
  }
}
for (let passes = 1; passes <= 3; passes++) {
  const row = U.template(passes);
  checkTopology(row, passes);
  checkFilling(row, passes);
}
// The apartment overlay follows the cut triangles even after the view rotates.
const sectionEdges = U.contour(U.template(3), 2);
const loop = globalThis.HWMStudio.HomeUroView.outline(sectionEdges);
assert.equal(loop.length, sectionEdges.length);
assert.equal(loop.length, 212);
const edgeID = (a, b) => [a, b].map(p => p.map(v => v.toFixed(6)).slice(0, 2).join('/')).sort().join('|');
const fromMesh = new Set(sectionEdges.map(([a, b]) => edgeID(a, b)));
for (const [i, a] of loop.entries()) assert(fromMesh.delete(edgeID(a, loop[(i + 1) % loop.length])));
assert.deepEqual(globalThis.HWMStudio.HomeUroView.outline(sectionEdges.slice(1)), []);
assert.throws(() => U.shape(U.template(1), -1), /volume/);
assert.throws(() => U.shape(U.template(1), NaN), /volume/);
const run = D.plan({}, [D.makeEvent('water', 0, { amount: 500, duration: 20 })]);
const at = U.collected(run, 80, 20, 0.75);
near(at.baseline, 45);
near(at.total + run.data.diuresis[20] - 45, run.data.diuresis[80]);
near(U.collected(run, 45, 45, 1).total, 0);
for (const args of [
  [-1, 0, 1],
  [361, 0, 1],
  [64, 80, 1],
  [64, 0, NaN],
  [64, 0, -1],
])
  assert.throws(() => U.collected(run, ...args), /collection/);
assert.equal(W.survey[0].n, 7644);
assert.equal(
  W.survey[0].n,
  W.survey.slice(1).reduce((s, g) => s + g.n, 0),
);
for (const trial of W.trials) {
  const zero = Math.min(trial.start, ...trial.drinks.map(([t]) => t));
  const e = trial.drinks.map(([t, amount]) => D.makeEvent('water', t - zero, { amount }));
  const check = D.plan({}, e, trial.times.at(-1) - zero);
  trial.times.forEach((t, i) =>
    near(U.collected(check, t - zero, trial.start - zero, 1).total, trial.estimated[i], 0.00501),
  );
  if (trial.lookup) assert.ok(trial.lookup[0] < trial.score[0]);
}
const lab = globalThis.HWMStudio.WaterStudies;
const csv = lab.records().trim().split('\r\n');
assert.equal(csv.length, 1 + W.trials.reduce((s, g) => s + g.times.length, 0));
for (const row of csv) assert.equal(row.split(',').length, 13);
assert.equal(W.trials.length, 7);
for (const trial of W.trials) {
  for (const alt of trial.alternative ? [false, true] : [false]) {
    const r = lab.replay(trial, alt);
    const { score } = alt ? trial.alternative : trial;
    const errors = r.predicted.map((p, i) => p - trial.observed[i]);
    const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
    near(mean(errors.map(Math.abs)), score[0], 0.0051);
    near(mean(errors), score[1], 0.0051);
    if (r.transferred) {
      const copy = r.transferred.map((x, i) => x - trial.observed[i]);
      near(mean(copy.map(Math.abs)), trial.lookup[0], 0.0051);
    }
    near(r.at(0).total, 0);
    near(r.at(r.start).total, 0);
    let sum = 0;
    for (const [i, m] of r.samples.entries()) {
      near(r.intervals[i], r.at(m).total);
      sum += r.at(m).total;
      near(sum, r.predicted[i]);
      if (i < r.samples.length - 1) assert.ok(r.at(m + 1).total <= 15 + 1e-9);
    }
  }
}
