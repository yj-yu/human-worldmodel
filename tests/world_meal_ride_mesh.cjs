'use strict';
const assert = require('node:assert/strict');
for (const file of ['math', 'micro_mesh', 'gas_mesh', 'glut4_data', 'meal_ride_mesh'])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + file + '.js');
const S = globalThis.HWMStudio,
  M = S.MealRideMesh;
const types = new Set(Object.values(M.K));
const store = {},
  state = { beats: 0, structure: 0, posture: 0, length: 1, lipids: true };
function view(mode, patch = {}, low = true, cache = store) {
  return M.layers(cache, { mode }, { ...state, ...patch }, low);
}
for (const mode of ['fiber', 'unit', 'glut']) {
  for (const low of [true, false]) {
    let tris = 0;
    const draws = view(mode, {}, low, {});
    for (const { mesh, pose } of draws) {
      assert.equal(mesh.positions.length, mesh.normals.length);
      assert.equal(mesh.values.length, mesh.normals.length);
      for (const a of [
        mesh.positions,
        mesh.normals,
        mesh.values,
        pose.center,
        pose.right,
        pose.up,
        pose.front,
      ])
        assert(a.every(Number.isFinite));
      assert(mesh.indices.every((i) => i >= 0 && 3 * i < mesh.positions.length));
      assert(mesh.values.every((v, i) => i % 3 || types.has(v)));
      tris += mesh.indices.length / 3;
    }
    assert(tris > (low ? 15000 : 100000));
  }
}
const still = view('fiber'),
  moved = view('fiber', { beats: 0.29 });
assert(still[0].fixed);
assert.equal(still[0].mesh, moved[0].mesh);
assert.equal(still[1].mesh, moved[1].mesh);
assert(!moved[1].fixed);
assert.notDeepEqual(still[1].pose.center, moved[1].pose.center);
for (const i of [0, 1]) {
  const A = M.geometry(i, 0),
    B = M.geometry(i, 2);
  assert.equal(A.z * 2, [2.84, 3.17][i]);
  assert(Math.abs(B.overlap - A.overlap - 0.18) < 1e-12);
  assert(B.overlap < 0.825 && A.overlap > 0);
  const trace = M.points(i);
  assert.equal(trace.length, [464, 463][i]);
  const a = view('glut', { structure: i, lipids: true }),
    b = view('glut', { structure: i, lipids: false, beats: 15 });
  assert.equal(a.length, 2);
  assert.equal(b.length, 1);
  assert.equal(a[0].mesh, b[0].mesh);
  const m = view('unit', { posture: i })[0].mesh;
  assert.equal(m, view('unit', { posture: i, beats: 88 })[0].mesh);
  const z = [],
    x = [];
  for (let j = 0; j < m.values.length; j += 3) {
    if (m.values[j] === M.K.zdisk) z.push(Math.abs(m.positions[j]));
    if (m.values[j] === M.K.actin) x.push(Math.abs(m.positions[j]));
  }
  assert(Math.abs(Math.max(...z) - A.z) < 0.1 && Math.abs(Math.min(...z) - A.z) < 0.1);
  assert(Math.abs(Math.min(...x) - M.geometry(i, 1).end) < 0.02);
}
assert.throws(() => M.geometry(2), RangeError);
assert.throws(() => M.geometry(0, 3), RangeError);
assert.notEqual(view('glut', { structure: 0 })[0].mesh, view('glut', { structure: 1 })[0].mesh);
assert.notEqual(view('unit', { posture: 0 })[0].mesh, view('unit', { posture: 1 })[0].mesh);
assert.notEqual(view('unit', { length: 0 })[0].mesh, view('unit', { length: 1 })[0].mesh);
