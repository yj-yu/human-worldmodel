'use strict';
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body gait_data walkway_motion gait_rig reach_props reach_bind hand_data hand_signals hand_mesh hand_body home_section motion_jaw mouth_mesh motor_foot motor_effector'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio;

// The same illustrated geometry serves both sides. Check that mirrored
// gestures, topological identity and cycle closure survive a layer switch.
const E = S.MotorEffector;
const pose = E.prepare();
const foot = S.MotorFoot.model();
assert.equal(foot.parts, 14);
assert.equal(S.MotorFoot.chains.length, 5);
const layer = foot.frame(0, 'bone').layer;
const f = layer.indices;
const rest = layer.vertices.slice();
const flexed = foot.frame(1, 'bone').layer.vertices.slice();
const moved = new Set();
const delta = (v, i, j) => Math.hypot(v[i] - v[j], v[i + 1] - v[j + 1], v[i + 2] - v[j + 2]);
for (let j = 0; j < f.length; j += 3) {
  for (let m = 0; m < 3; m++) {
    const a = 12 * f[j + m],
      b = 12 * f[j + ((m + 1) % 3)];
    if (Math.abs(flexed[a + 1] - rest[a + 1]) > 1e-5) moved.add(flexed[a + 10] & 4095);
    assert(Math.abs(delta(rest, a, b) - delta(flexed, a, b)) < 1e-6);
  }
}
assert.equal(moved.size, 14);
assert.equal(foot.frame(0, 'deep').layer.vertices.length, rest.length);
assert.deepEqual(layer.vertices, rest);
const shift = (a, b, i) => Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]);
for (const code of [1, 3, 5]) {
  const v = pose(code, 0, 'skin').layer.vertices.slice();
  const q = pose(code, 0.46, 'skin').layer;
  assert.equal(v.length, q.count * 12);
  assert.equal(q.indices.length, q.triangles * 3);
  assert(q.vertices.every(Number.isFinite));
  const back = pose(code, 1, 'skin').layer.vertices.slice();
  const middle = pose(code, 0.46, 'skin').layer;
  let max = 0;
  for (const id of new Set(middle.indices)) {
    const i = 12 * id;
    max = Math.max(max, shift(v, middle.vertices, i));
    assert(shift(v, back, i) < 1e-6);
  }
  assert(max > 0.003 && max < 0.23, 'implausible excursion ' + code + ' ' + max);
  if (code === 5) assert(max < 0.008);
  const lens = {};
  E.reset(lens, code);
  for (const mode of ['skin', 'deep', 'bone', ...(code === 5 ? [] : ['blood'])]) {
    const o = pose(code, 0.46, mode);
    assert(o.layer.triangles > 600);
    assert(o.layer.vertices.every(Number.isFinite));
    for (const [w, h] of [
      [158, 258],
      [408, 546],
    ]) {
      const view = E.lens(w, h, lens, code, mode);
      assert(view.zoom > 1 && Object.values(view).every(Number.isFinite));
    }
  }
}
assert.equal(E.mirror(1), true);
assert.equal(E.mirror(2), false);
assert.equal(E.mirror(3), false);
assert.equal(E.mirror(4), true);
assert.equal(E.mirror(5), false);
assert.throws(() => pose(3, NaN, 'skin'));
assert.throws(() => pose(2, 1.1, 'bone'));
assert.throws(() => pose(0, 0.5, 'deep'));
