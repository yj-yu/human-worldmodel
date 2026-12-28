'use strict';
// Real template and projection. No synthetic sphere in place of the bladder.
const assert = require('node:assert/strict');
for (const name of (
  'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary ' +
  'pathway_mesh body_tract sections dynamics world_view pair_organs tract_view gait_rig home_section home_lumen ' +
  'home_slice void_mesh food_data foods specimen oral_label body_response_mesh oral_lumen oral_map'
).split(' '))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const {
  OralLumen: O,
  OralMap: M,
  OralLabel: L,
  Urinary: U,
  Body: B,
  VoidMesh: V,
  Foods: F,
  Dynamics: D,
} = globalThis.HWMStudio;
const near = (x, y, tol = 1e-8) => assert.ok(Math.abs(x - y) <= tol, [x, y].join(' vs '));
const ref = U.reference(),
  radial = V.shellRadius(ref),
  mesh = O.geometry();
assert.equal(mesh.points.length, 200);
assert.equal(mesh.edges.length, 2 * ref.faces.length);
assert.equal(O.geometry(), mesh);
for (const p of mesh.points) assert.ok(radial(...p) < 0.914);
for (const [i, p] of mesh.points.entries())
  for (let j = 0; j < i; j++) assert.ok(Math.hypot(...mesh.points[j].map((x, k) => x - p[k])) > 4);

function inside(rings, p) {
  let n = 0;
  for (const ring of rings)
    for (const [j, a] of ring.entries()) {
      const b = ring[(j + 1) % ring.length];
      if (a[1] <= p.y === b[1] <= p.y) continue;
      const x = a[0] + ((p.y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
      if (x > p.x) n += b[1] > a[1] ? 1 : -1;
    }
  return n !== 0;
}
for (let i = 0; i < 52; i++) {
  const state = U.shape(ref, [40, 85, 164, 321, 550][i % 5]);
  const frame = B.frame({ ...B.initialView(), yaw: i * 0.65, pitch: Math.sin(i * 0.2), zoom: 4 }, 625, 544);
  const visible = O.project(frame, state, null, 73);
  let front = -Infinity;
  assert.ok(visible.width > 0 && visible.height > 0 && visible.rings.length > 0);
  for (const p of visible.dots) {
    assert.ok(p.z >= front);
    front = p.z;
    assert.ok(inside(visible.rings, p), 'Marker escaped inner shell at angle ' + i);
    const [x, y, z] = frame.project(
      mesh.points[p.id].map((value, k) => (state.center[k] + state.scale[k] * state.inner * value) / 1000),
    );
    near(p.x, x);
    near(p.y, y - 73);
    near(p.z, z);
  }
}
const e = D.makeEvent,
  profile = { mass: 71.92, height: 175, hr: 57.31, glucose: 88.9, fitness: 44, flow: 3.7 };
const box = e('meal', 0, F.meal([F.entry('pie', 1, 'box')]));
const make = (events, p = {}) => {
  const run = D.plan({ ...profile, renal: D.kidney(p) }, events, 230);
  const audit = D.metabolism(run);
  return M.build(L.source(run, 0, { audit }), audit, 0);
};
const book = make([box, e('void', 80)]);
const frame = M.read(book, 80);
const c = O.composition(book.v, frame.record);
assert.deepEqual(c.counts, [80, 85, 35]);
assert.equal(c.primary, 46);
assert.equal(c.last, 75);
assert.equal(book.voids[0], 80);
near(frame.row[2].fraction, book.v.fraction[80]);
near(frame.row[5].tag, frame.record.tagged.mg);
near(frame.row[5].fraction, frame.record.fraction);
near(frame.row[3].tag, book.v.excreted[80]);
const model = O.project(B.frame(B.initialView(), 650, 700), U.shape(ref, 164), null);
const dot = model.dots.at(-1);
assert.deepEqual(O.pick(model, c, dot.x, dot.y), c.assignments[dot.id]);
assert.equal(O.pick(model, c, 0, 0), null);
assert.equal(O.pick(null, c, 0, 0), null);

for (const p of [
  { delay: 0 },
  { delay: 15, concentration: 0 },
  { trace: 0, threshold: 230, initial: 0 },
  { concentration: 320, initial: 200 },
]) {
  const b = make(
    [box, e('void', 0, { amount: 50 }), e('void', 39), e('void', 80, { amount: 23 }), e('void', 191)],
    p,
  );
  for (const t of [0, 1, 5, 23, 39, 40, 80, 81, 90, 191, 192, 209]) {
    const f = M.read(b, t);
    const z = O.composition(b.v, f.record);
    near(
      z.total.reduce((a, c) => a + c, 0),
      f.record.sample.mg,
    );
    near(
      z.marked.reduce((a, c) => a + c, 0),
      f.record.tagged.mg,
    );
    assert.equal(z.assignments.length, f.record.sample.mg > 0 ? O.count : 0);
    for (const [k, n] of z.counts.entries())
      assert.equal(n, z.assignments.filter((a) => a.kind === k).length);
    for (const { kind, origin } of z.assignments) {
      assert.ok(origin >= 0 && origin <= z.last);
      if (kind === 1) assert.equal(origin, 0);
      if (kind === 0) assert.ok(z.marked[origin] > 0);
      if (kind === 2) assert.ok(z.other[origin] > 0);
    }
    for (const item of f.row) if (item.fraction !== null) assert.ok(item.fraction >= 0 && item.fraction <= 1);
  }
}
for (const [key, line] of Object.entries(globalThis.HWMStudio.PathwayMesh.routes(B.anatomy()))) {
  const path = M.resample(line);
  assert.equal(path.length, 81, key);
  assert.ok(path.flat().every(Number.isFinite));
  for (let k = 0; k < 3; k++) {
    near(path[0][k], line[0][k]);
    near(path.at(-1)[k], line.at(-1)[k]);
  }
}
