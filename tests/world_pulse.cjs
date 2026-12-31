'use strict';
// Transmission lines, not a clinical reference. Check each harmonic
// independently of the presentation and rendering paths.
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body lv_data lv pulse_data pulse_wave pulse_mesh world_view pulse_view'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio,
  P = S.PulseWave;
const near = (x, y, e = 1e-9) => assert.ok(Math.abs(x - y) < e, x + ' vs ' + y);
const model = P.tree(),
  rows = model.rows.slice(1);
const terminals = rows.filter((r) => r.load);
assert.equal(rows.length, 55);
assert.equal(model.total, 773);
assert.equal(terminals.length, 28);
assert.ok(
  rows.every(
    (r) => (r.parent === 0) === (r.id === 1) && r.parent < r.id && r.children.length === (r.load ? 0 : 2),
  ),
);
assert.deepEqual(
  terminals.filter((r) => r.load.r2 === 0).map((r) => r.id),
  [17],
);
assert.throws(() => P.tree(0.74), RangeError);
assert.throws(() => P.tree(1, 0), RangeError);
for (const args of [
  [0, 70],
  [72, Infinity],
  [301, 66],
  [61, 0],
  [61, 70, 1.26],
]) {
  assert.throws(() => P.solve(...args), RangeError);
}
// Compare the computed transfer matrix against the closed-form
// lossless line. Check the reciprocal lossy case by its determinant.
for (const r of rows) {
  let ms = 0;
  for (let i = 0; i < 4096; i++) {
    ms += (1000 * r.length) / (4096 * (r.c0 + ((r.c1 - r.c0) * (i + 0.5)) / 4096));
  }
  near(P.transit(r), ms, 1e-7);
  assert.ok(Math.abs(r.d0 - r.d1) <= r.n * 0.025 * Math.min(r.d0, r.d1) + 1e-12);
  near(r.start, r.parent ? model.rows[r.parent].arrival : 0);
  for (let k = r.first; k < r.end; k++) {
    const { R, L, C } = model.cells[k];
    assert.ok(R > 0 && L > 0 && C > 0);
    const w = 2 * Math.PI * 19.8,
      Z = Math.sqrt(L / C);
    const phi = w * Math.sqrt(L * C);
    const [[re, im], [br, bi], [cr, ci]] = P.matrix({ R: 0, L, C }, w);
    near(re, Math.cos(phi));
    near(im, 0);
    near(br, 0);
    near(cr, 0);
    near(bi, Z * Math.sin(phi));
    near(ci, Math.sin(phi) / Z);
    const [[d, e], [b, f], [c, g]] = P.matrix({ R, L, C }, w);
    near(d * d - e * e - b * c + f * g, 1);
    near(2 * d * e - b * g - c * f, 0);
  }
}
function check(run) {
  const {
    p,
    q,
    width,
    mean,
    model: { rows, total },
  } = run;
  const power = (i) => p[i] * q[i] + p[i + 1] * q[i + 1];
  near(q[0], mean);
  near(mean, (run.hr * run.stroke) / 60);
  near(
    rows
      .slice(1)
      .filter((r) => r.load)
      .reduce((s, r) => s + q[r.end * width], 0),
    mean,
  );
  const field = run.field(0.21, new Float64Array(total));
  for (const r of rows.slice(1)) {
    const end = r.end * width;
    near(run.at(r.id, 1, 0.21).delta, field[r.end]);
    near(q[r.first * width], q[end]);
    near(run.at(r.id, 0, -0.125).flow, run.at(r.id, 0, 0.875).flow);
    if (r.load) {
      assert.ok(r.load.r1 > 0 && r.load.r2 >= 0 && r.load.compliance > 0);
      near(p[end], r.load.resistance * q[end]);
    }
    for (let n = 0; n < width; n += 2) {
      const i = end + n;
      // A passive artery can only dissipate real power. At a junction
      // pressure is continuous, and volume flow splits without losses.
      assert.ok(power(i) >= -1e-8);
      assert.ok(power(r.first * width + n) + 1e-8 >= power(i));
      if (!r.load) {
        const [a, b] = r.children.map((j) => rows[j].first * width + n);
        for (let k = 0; k < 2; k++) {
          near(p[i + k], p[a + k]);
          near(p[i + k], p[b + k]);
          near(q[i + k], q[a + k] + q[b + k]);
        }
      }
    }
  }
  // A uniform quadrature over one period integrates the band-limited
  // signal exactly, including any brief negative or reflected flows.
  let volume = 0,
    pressure = 0;
  for (let i = 0; i < 256; i++) {
    const sample = run.at(1, 0, i / 256);
    volume += (sample.flow * 60) / (run.hr * 256);
    pressure += sample.delta / 256;
  }
  near(volume, run.stroke);
  near(pressure, 0);
}
const reference = P.solve(63, 83);
assert.equal(reference, P.solve(63, 83));
check(reference);
assert.throws(() => reference.at(0, 0, 0), RangeError);
assert.throws(() => reference.at(22, 1.1, 0), RangeError);
assert.throws(() => reference.at(22, 1, NaN), RangeError);
for (const [hr, stroke, scale] of [
  [45, 62, 0.75],
  [152, 110, 1.25],
  [212, 84, 1],
]) {
  const run = P.solve(hr, stroke, scale);
  check(run);
  for (const r of rows) near(run.at(r.id, 1, 0).ms * scale, r.arrival);
}
// Convergence under spatial refinement and sensitivity to the single
// load with Zc above the tabulated R. Alter only the proximal split.
const fine = P.response(P.tree(1, 0.001875), 63, 83);
const alternative = P.tree(),
  load = alternative.rows[17].load;
load.r1 = load.r2 = load.resistance / 2;
const other = P.response(alternative, 63, 83);
for (const id of [1, 5, 8, 15, 22, 29, 36, 38, 44, 45, 48, 50, 51, 54]) {
  const u = id === 1 ? 0 : 1;
  let high = -Infinity,
    low = Infinity,
    max = 0;
  for (let i = 0; i < 256; i++) {
    const a = reference.at(id, u, i / 256),
      b = fine.at(id, u, i / 256);
    near(a.delta, b.delta, 0.01);
    // The additional celiac probe carries the combined inflow to
    // three terminal branches. Refining the grid changes its peak
    // sample by up to 0.00422 mL/s at the reference settings.
    near(a.flow, b.flow, id === 29 ? 0.005 : 0.003);
    high = Math.max(high, a.delta);
    low = Math.min(low, a.delta);
    max = Math.max(max, Math.abs(a.delta - other.at(id, u, i / 256).delta));
  }
  if (id === 22 || id === 48) assert.ok(max / (high - low) < 0.0002);
}

// Surface stations and pulse strength come from the same model. With
// the visibility aid off there must be no displacement of the atlas.
const mesh = S.PulseMesh.mesh();
assert.equal(mesh.byKey.size, 39);
assert.equal(mesh.locations.size, 19);
assert.equal(mesh.arterial, 79182);
assert.equal(mesh.isolated.triangles, 158208);
assert.equal(new Set(mesh.row).size, 43);
const { vertices: v } = mesh.isolated,
  frame = (phase, emphasis = false, branches = false, run = reference) =>
    mesh.frame({ run, phase, emphasis, branches }, 300);
const base = frame(0);
assert.equal(base.layer, mesh.isolated);
let maxMove = 0;
const samples = [
  [15, 35.428],
  [5, 31.897],
  [22, 107.156],
  [8, 102.343],
  [29, 55.25],
  [44, 112.084],
  [50, 112.084],
  [45, 100.542],
  [51, 100.542],
  [36, 68.992],
  [38, 72.38],
  [48, 179.008],
  [54, 179.008],
];
for (const [id, ms] of samples) {
  const loc = mesh.locations.get(id);
  near(reference.at(id, loc.u, 0).ms, ms, 0.001);
  const right = reference.model.rows[id].name.startsWith('R.');
  assert.equal(loc.point[0] < 0, right);
  const { peak } = S.PulseView.curve(reference, loc);
  const t = (peak * reference.hr) / 60000,
    p = reference.at(id, loc.u, t).delta;
  assert.ok(ms < peak && peak * reference.hr < 60000);
  for (let k = 0; k < 512; k++) assert.ok(p + 0.001 >= reference.at(id, loc.u, k / 512).delta);
}
const main = new Set();
for (let j = 0; j < mesh.arterial; j++) {
  const id = mesh.row[j],
    u = mesh.frac[j];
  for (let l = 0; l < 3; l++) assert.equal(v[12 * j + l], mesh.original[3 * j + l]);
  assert.ok(u >= 0 && u <= 1);
  assert.equal(v[12 * j + 10] >> 12, 26);
  main.add(v[12 * j + 10] & 4095);
  if (j % 19 === 0) near(mesh.arrival[j], reference.at(id, u, 0).ms, 0.00002);
}
assert.equal(main.size, 39);
for (const [id, key, at] of [
  [31, 'FJ3081', 61.594],
  [32, 'FJ3499', 62.07],
  [33, 'FJ3640', 62.413],
  [34, 'FJ3644', 63.676],
  [40, 'FJ3442', 88.724],
]) {
  const site = mesh.locations.get(id);
  assert.equal(site.key, key);
  near(reference.at(id, site.u, 0).ms, at, 0.001);
  const stations = Array.from(mesh.frac.filter((_, j) => mesh.row[j] === id));
  assert.ok(stations.length > 240);
  near(Math.min(...stations), 0);
  near(Math.max(...stations), 1);
  assert.ok(site.point[1] > 0.97 && site.point[1] < 1.21);
}
const duplicates = new Set(
  ['FJ1928', 'FJ2011', 'FJ2562', 'FJ2013'].map((key) => S.Body.anatomy().ranges.get(key)?.id),
);
for (const i of mesh.full.indices.subarray(mesh.isolated.indices.length)) {
  const kind = v[12 * i + 10];
  assert.equal(kind >> 12, 27);
  assert.ok(!main.has(kind & 4095));
  assert.ok(!duplicates.has(kind & 4095));
}
const wrist = (reference.at(22, 1, 0).ms * reference.hr) / 60000;
const lit = frame(wrist, true, true);
assert.equal(lit.layer, mesh.full);
assert.ok(lit.revision > base.revision);
assert.equal(frame(wrist, true, false).revision, lit.revision);
let white = 0;
for (let j = 0; j < mesh.arterial; j++) {
  const i = 12 * j,
    d = mesh.arrival[j] - (wrist * 60000) / reference.hr;
  near(v[i + 7], Math.max(0, 1 - 0.075 * Math.abs(d)) ** 2, 1e-6);
  if (mesh.row[j] === 22 && v[i + 7] > 0.95) white++;

  for (let k = 0; k < 3; k++) maxMove = Math.max(maxMove, Math.abs(v[i + k] - mesh.original[3 * j + k]));
}
assert.ok(white > 0 && maxMove > 0 && maxMove < 0.005);
// A white arrival precedes the pressure maximum. Compare brightness
// with reconstructed pressure at a later phase, not at the front.
const peakPhase = (S.PulseView.curve(reference, mesh.locations.get(22)).peak * reference.hr) / 60000;
frame(peakPhase);
const amplitude = Math.max(...Array.from({ length: 128 }, (_, i) => reference.at(1, 0, i / 128).delta));
let red = 0;
for (let j = 0; j < mesh.arterial; j += 13) {
  const pressure = reference.at(mesh.row[j], mesh.frac[j], peakPhase).delta;
  const strength = Math.max(0, Math.min(1, pressure / amplitude));
  near(v[12 * j + 6], strength, 1e-6);
  if (mesh.row[j] === 22 && strength > 0.9) red++;
}
assert.ok(red > 0);
const updated = frame(wrist, false, false, fine);
assert.ok(updated.revision > lit.revision);
for (let j = 0; j < mesh.arterial; j += 17) {
  near(v[12 * j + 1], mesh.original[3 * j + 1]);
  const row = fine.model.rows[mesh.row[j]];
  near(mesh.index[j] + mesh.weight[j], row.first + mesh.frac[j] * row.n, 1e-6);
}
