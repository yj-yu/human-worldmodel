'use strict';
// Independently check the intact posed atlas and exact extraction of the fluid boundary.
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections dynamics world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_ray body_finish depth_raster depth_catalog depth_signals depth_outline depth_reading depth_view food_data foods projection_geometry projection_physics projection_scan projection_model projection_files'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');

const S = globalThis.HWMStudio,
  M = S.ProjectionModel,
  P = S.ProjectionPhysics,
  R = S.ProjectionScan;

function near(actual, expected, tolerance = 1e-6) {
  assert(Math.abs(actual - expected) < tolerance, actual + ' vs ' + expected + ' tol ' + tolerance);
}
// Oriented tetrahedra integrated in metres, converted to millilitres.
// Every directed edge must have exactly the opposite contribution after
// welding coincident vertices. Duplicate indexing does not create a leak.
function meshVolumes(mesh, topology = false) {
  const { position: p, faces: f, parts } = mesh;
  const volumes = new Float64Array(7);
  for (const { key, m, first, last } of parts) {
    const ids = new Map(),
      edge = new Map();
    const vertices = new Map();
    function vertex(i) {
      if (vertices.has(i)) return vertices.get(i);
      const a = 3 * i,
        token = [p[a], p[a + 1], p[a + 2]].join('/');
      if (!ids.has(token)) ids.set(token, ids.size);
      const v = ids.get(token);
      vertices.set(i, v);
      return v;
    }
    function visit(a, b) {
      if (a === b) return;
      const e = Math.min(a, b) * 1000000 + Math.max(a, b);
      const d = (edge.get(e) || 0) + (a < b ? 1 : -1);
      if (d === 0) edge.delete(e);
      else edge.set(e, d);
    }
    for (let i = first; i < last; i++) {
      const a = 3 * f[3 * i],
        b = 3 * f[3 * i + 1],
        c = 3 * f[3 * i + 2];
      if (topology) {
        const x = vertex(a / 3),
          y = vertex(b / 3),
          z = vertex(c / 3);
        visit(x, y);
        visit(y, z);
        visit(z, x);
      }
      volumes[m] +=
        p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) +
        p[a + 1] * (p[b + 2] * p[c] - p[b] * p[c + 2]) +
        p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
    }
    if (topology) assert.equal(edge.size, 0, key);
  }
  return Array.from(volumes, (x) => (x * 1e6) / 6);
}
function integral(frame, scan) {
  const sums = new Float64Array(7);
  for (let i = 0; i < scan.mm.length; i += 7) for (let k = 0; k < 7; k++) sums[k] += scan.mm[i + k];
  return Array.from(sums, (n) => (n * 1000) / frame.scale ** 2);
}
// Independent Möller–Trumbore line intersections (in metres). No
// sorting by scanline, projection, viewport rejection or spatial index.
function direct({ faces, position: p, labels }, f, col, row) {
  const start = S.BodyRay.onRay(f, col + 0.5, row + 0.5),
    [u, v, w] = [f.m[2], f.m[5], f.m[8]];
  const cuts = [];
  for (let i = 0; i < labels.length; i++) {
    const a = faces[3 * i] * 3,
      b = faces[3 * i + 1] * 3,
      c = faces[3 * i + 2] * 3;
    const x = p[b] - p[a],
      y = p[b + 1] - p[a + 1],
      z = p[b + 2] - p[a + 2];
    const r = p[c] - p[a],
      s = p[c + 1] - p[a + 1],
      t = p[c + 2] - p[a + 2];
    const h = v * t - w * s,
      j = w * r - u * t,
      l = u * s - v * r;
    const d = x * h + y * j + z * l;
    if (Math.abs(d) < 1e-15) continue;
    const q = start[0] - p[a],
      o = start[1] - p[a + 1],
      n = start[2] - p[a + 2];
    const alpha = (q * h + o * j + n * l) / d;
    if (alpha < 0 || alpha > 1) continue;
    const e = o * z - n * y,
      g = n * x - q * z,
      k = q * y - o * x;
    const beta = (e * u + g * v + k * w) / d;
    if (beta < 0 || alpha + beta > 1) continue;
    cuts.push({ z: ((e * r + g * s + k * t) / d) * 1000, kind: labels[i], sign: d > 0 ? -1 : 1 });
  }
  cuts.sort((a, b) => b.z - a.z);
  const inside = Array(7).fill(0),
    distances = inside.slice();
  let top = 0;
  for (const event of cuts) {
    if (inside[0]) distances[inside.findLastIndex(Boolean)] += top - event.z;
    inside[event.kind] += event.sign;
    top = event.z;
  }
  assert(inside.every((n) => !n));
  return distances;
}
const D = S.Dynamics,
  F = S.Foods,
  e = D.makeEvent;
const profile = {
  mass: 71.92,
  height: 175,
  hr: 57.31,
  glucose: 88.9,
  fitness: 44,
  flow: 3.7,
  renal: D.kidney({}),
};
const meal = e('meal', 0, F.meal([F.entry('pie', 1, 'box')]));
const run = D.plan(profile, [meal, e('void', 80)], 360);
const subject = M.create(run, { minute: 80, beat: 0.115, breath: 0 }),
  state = subject.read();
assert(state.pre);
near(state.volume, 164, 0.001);
const next = subject.read({ ...subject.control, before: false });
assert(!next.pre);
near(next.volume, 0);
assert.equal(next.concentration, null);
near(state.concentration, (100 * state.mass) / state.volume);
near(state.ratio, state.concentration / 1000);
const breath = subject.read({ ...subject.control, breath: 0.41 });
near(state.gas, 0.7);
near((breath.rest + breath.shown) * (1 - breath.gas), state.rest * (1 - state.gas));
near(breath.shown, state.tidal, 0.001);
const source = subject.geometry(state),
  volumes = meshVolumes(source, true);
assert.equal(source.parts.length, 353);
assert.equal(source.labels.length, 239062);
near(volumes[4], state.volume, 0.0005);
near(volumes[1], state.rest, 0.003);
const inspiration = meshVolumes(subject.geometry(breath));
near(inspiration[1] - volumes[1], breath.shown, 0.002);
near(inspiration[4], volumes[4]);
const after = subject.geometry(next);
near(meshVolumes(after)[4], 0);
for (const ml of [0, 12, 40, 245, 550, 622]) {
  const { shown, labels } = subject.geometry({ ...state, id: 'test' + ml, volume: ml });
  near(shown, Math.min(ml, 550));
  assert.equal(labels.includes(4), ml > 0);
}
// Compare every packed bit against a fresh refit of all atlas surfaces.
// Start from a nonzero pulse, cross the fluid visibility threshold twice,
// and move the thoracic field while changing the urinary volume.
const atlas = S.BodyRay.build();
const follow = M.create(run, { minute: 80, beat: 0.163, breath: 0.36 });
for (const [i, [beat, breath, tidal, volume]] of [
  [0.163, 0.36, 500, 164],
  [0, 0.83, 2187, 330],
  [0.187, 0.41, 3000, 11],
  [0.48, 0.05, 900, 580],
  [0.825, 0, 0, 0],
  [0.04, 0.295, 1022, 0],
  [0.55, 0.73, 335, 45],
  [0.36, 0.08, 2500, 13],
].entries()) {
  const fast = follow.geometry({ beat, breath, tidal, volume, id: 'v' + i });
  atlas.set(beat, breath, tidal, volume);
  const reference = S.ProjectionGeometry.assemble(atlas.surfaceRows(), volume);
  assert.equal(fast.shown, reference.shown);
  for (const k of ['position', 'labels', 'faces']) {
    const a = fast[k],
      b = reference[k];
    if (!Buffer.from(a.buffer).equals(Buffer.from(b.buffer))) {
      const j = a.findIndex((x, j) => !Object.is(x, b[j]));
      assert.fail('Frame ' + i + ' ' + k + '[' + j + '] ' + a[j] + ' vs ' + b[j]);
    }
  }
}
const audit = process.argv.includes('--audit');
const widths = audit ? [384, 768, 1280] : [384];
const rows = [],
  probes = [];
for (const yaw of [0, 0.818, Math.PI / 2, Math.PI]) {
  for (const width of widths) {
    const view = { ...M.region('whole'), yaw };
    const f = M.camera(view, width, Math.round(2.25 * width));
    const image = R.scan(source, f);
    assert.equal(image.rejected, 0);
    const ml = integral(f, image),
      body = ml.reduce((a, b) => a + b, 0);
    near(ml[4], state.volume, 0.22);
    // The overlap-clipped body is a union. The small ear overlaps the scalp.
    assert(Math.abs(body - volumes[0]) < 45);
    rows.push({
      yaw,
      width,
      height: f.height,
      spacing: 1000 / f.scale,
      total: body,
      ml,
      rejected: image.rejected,
    });
  }
}
for (const key of Object.keys(M.presets))
  for (const [yaw, pitch] of [
    [0, 0],
    [0.642, -0.278],
  ]) {
    const view = { ...M.region(key), yaw, pitch };
    const f = M.camera(view, 481, 627);
    const [x, y] = f.project(view.probe),
      col = Math.floor(x),
      row = Math.floor(y);
    const line = R.slice(source, f, row);
    assert.equal(line.rejected, 0);
    const q = P.sample(line, col, 0, state.mu);
    assert(q.total > 0, key);
    const check = direct(source, f, col, row);
    const discrepancy = Math.max(...check.map((d, i) => Math.abs(q.lengths[i] - d)));
    assert(discrepancy < 0.00015, discrepancy + ' at ' + key);
    near(
      q.total,
      P.intervals(line, col).reduce((n, k) => n + k.near - k.far, 0),
      0.0001,
    );
    probes.push({ key, yaw, col, row, mm: q.total, delta: discrepancy });
    if (key === 'pelvis' && !yaw) {
      const empty = R.slice(after, f, row);
      const a = P.sample(empty, col, 0, next.mu);
      assert(q.lengths[4] > 55);
      near(a.lengths[4], 0);
      near(a.total, q.total, 0.0002);
      // Replacing water with soft tissue raises attenuation slightly.
      assert(a.primary < q.primary);
      const settings = subject.control;
      const job = {
        frame: f,
        row,
        col,
        current: state,
        baseline: next,
        settings,
        view,
        point: view.probe,
        result: { line, other: empty, rejected: 0, omitted: 0 },
      };
      const table = S.ProjectionFiles.csv(job, String)
        .trim()
        .split('\n')
        .map((x) => x.split(','));
      assert.equal(table.length, 2 * f.width + 1);
      assert(table.every((row) => row.length === table[0].length));
      const aux = JSON.parse(S.ProjectionFiles.record(job, String));
      near(aux.current.probe.primary, q.primary, 1e-12);
      near(aux.reference.probe.primary, a.primary, 1e-12);
      assert.equal(aux.reference.concentration, null);
      near(aux.current.drawn, 164, 0.001);
      near(aux.reference.drawn, 0);
    }
  }
const v = M.region('pelvis'),
  a = M.camera(v, 730, 712);
const p = S.BodyRay.onRay(a, 284, 493, 0.018);
M.zoom(v, a, 1.85, 284, 493);
const b = M.camera(v, 730, 712);
near(b.project(p)[0], 284);
near(b.project(p)[1], 493);
M.pan(v, b, -12, 14);
const c = M.camera(v, 730, 712);
near(c.project(p)[0], 272);
near(c.project(p)[1], 507);
if (audit) console.log(JSON.stringify({ state, next, breath, volumes, inspiration, rows, probes }, null, 2));

// Align optical centres across odd/even and portrait/pair configurations.
// All seven path lengths, not just the total, must stay fixed on resize.
for (const [key, yaw, pitch] of [
  ['pelvis', 0, 0],
  ['chest', 0.17, 0.15],
  ['whole', -0.21, -0.55],
]) {
  const v = { ...M.region(key), yaw, pitch };
  let previous;
  for (const [w, h] of [
    [917, 861],
    [461, 772],
    [334, 252],
    [279, 440],
    [800, 602],
  ]) {
    const camera = M.camera(v, w, h, v.probe);
    const [u, r, z] = camera.project(v.probe),
      col = Math.floor(u),
      row = Math.floor(r);
    near(u, col + 0.5, 1e-8);
    near(r, row + 0.5, 1e-8);
    const p = S.BodyRay.onRay(camera, col + 0.5, row + 0.5, z);
    p.forEach((a, i) => near(a, v.probe[i], 1e-9));
    const now = P.sample(R.slice(source, camera, row), col, 0, state.mu);
    assert(now && now.total > 0);
    if (previous) now.lengths.forEach((x, i) => near(x, previous[i], 0.00001));
    previous = now.lengths;
  }
}
