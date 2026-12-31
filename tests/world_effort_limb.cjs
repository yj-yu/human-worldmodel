'use strict';
const assert = require('node:assert/strict');
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
for (let key of 'math world_data atlas_data atlas_details skin_model atlas_renderer gait_data gait_rig reach_weights reach reach_props motion_jaw reach_bind reach_rig body body_finish breath_data lung_model thorax achilles_mesh muscle_oxygen muscle_oxygen_mesh exercise_step_mask cooldown_kit cooldown_arm cooldown_hardware cooldown_gear stairs_data stairs_rig stairs_stage stairs_knee effort_viewport stairs_scene dynamics gas_data gas_model cardio_clock exercise_step_data exercise_step_model exercise_step_run effort_data effort_response early_data early_response effort_task effort_run run_data run_model run_rig gait_timing walkway walkway_motion world_stride stride_transition incline_data incline pedal_data pedal_model pedal_rig pedal_props effort_motion effort_limb'.split(
  ' ',
))
  require(root + key + '.js');
const S = globalThis.HWMStudio;
const {
    EffortMotion: Q,
    EffortTask: T,
    CooldownKit: K,
    CooldownHardware: H,
    EffortResponse: M,
    EffortRun: R,
  } = S,
  G = S.GaitRig.skeleton;
const log = console.log;
const B = S.Body.anatomy(),
  rows = S.EffortLimb.native();
const full = S.AtlasRenderer.decodeAtlas(false, true);
let checks = 0,
  points = 0,
  tris = 0;
for (const p of rows) {
  const collection = full.groups.get(p.group);
  const page = (collection.pages || [collection]).find((b) => b.parts.some((a) => a.id === p.id));
  const it = page.parts.find((a) => a.id === p.id);
  assert.equal(it.key, p.key);
  const g = page.geometry;
  for (const [name, step] of [
    ['positions', 3],
    ['normals', 3],
    ['uvs', 2],
  ]) {
    const base = step * it.vertex;
    assert.deepEqual(p.geometry[name], g[name].subarray(base, base + step * it.n));
  }
  let q = g.indices.slice(it.start, it.start + 3 * it.m);
  for (let i = 0; i < q.length; i++) q[i] -= it.vertex;
  assert.deepEqual(q, p.geometry.indices);
  checks++;
  points += p.n;
  tris += p.m;
}
log({ checks, points, tris });

const L = S.EffortLimb,
  l = L.mesh();
const assertN = (a, b, e = 2e-6) => assert.ok(Math.abs(a - b) < e, a + ' vs ' + b);
assert.equal(l.parts, 181);
assert.equal(l, l && L.mesh());
assert.equal(l.idsByPart.size, 18);
assert.equal(l.all.triangles, 70144);
assert.equal(
  l.singles.reduce((s, x) => s + x.triangles, 0),
  70144,
);
assert.equal(
  l.layers.reduce((s, x) => s + x.triangles, l.all.triangles),
  717534,
);
assert.throws(() => S.AtlasRenderer.studySurfaces(['FJ1439M'], null, new Map()));
assert.throws(() =>
  S.AtlasRenderer.studySurfaces(['FJ1439M'], null, new Map([['FJ1439', new Uint8Array(12)]])),
);
const seen = new Set();
for (const layer of [...l.layers, l.all]) {
  const { weights: w, vertices: v } = layer;
  for (let j = 0; j < layer.count; j++) {
    const id = v[12 * j + 10] & 4095;
    assert.equal(w[8 * j + 3], (l.idsByPart.get(id) ?? -1) + 1);
    assert.equal(w[8 * j + 4] + w[8 * j + 5] + w[8 * j + 6], 255);
    for (let k = 0; k < 3; k++) assert.ok(w[8 * j + k] < S.ReachRig.joints);
    seen.add(id);
  }
}
assert.equal(seen.size, 181);
for (let i = 0; i < 8; i++) {
  const tagged = new Set();
  for (const j of l.singles[i].indices) {
    assert.equal(l.all.weights[j * 8 + 3], i + 1);
    tagged.add(l.all.vertices[j * 12 + 10] & 4095);
  }
  assert.equal(tagged.size, i === 4 ? 4 : 2);
  for (const side of [-1, 1]) assert.ok(tagged.has(B.ranges.get(L.key(i, side)).id));
}
assert.equal(L.color(0), L.color(Math.log2(1)));
assert.equal(L.color(2), L.color(3));
assert.equal(L.color(-2), L.color(-3));
for (const key of R.groups) {
  const step = R.group(key);
  const c = Q.clock(step.state.before, step.state.after);
  const kin = c.frame(15);
  const p = Q.wear(kin, false);
  const save = p.bones.slice();
  const heat = R.snapshot(step, 15).measures.heat;
  const full = l.frame(p, heat);
  const silent = l.frame(p, null);
  assert.equal(full.pose.bones.length, 8 * S.ReachRig.joints);
  assert.equal(full.pose.props, null);
  assert.equal(full.pose.activity, true);
  assert.equal(silent.pose.activity, false);
  assert.equal(full.pose.signal.length, 16);
  assert.deepEqual(p.bones, save);
  const moved = S.ReachRig.deform(full.layer, full.pose, 0, 0).vertices;
  assert.ok(moved.every(Number.isFinite));
  for (let i = 0; i < 8; i++) {
    const pick = l.frame(p, heat, i, true, 0.18, 0.64);
    assert.deepEqual(pick.levels, [0, 1, 0.18, 0, 0, 0, 0, 0]);
    assert.equal(pick.layer, l.singles[i]);
    assertN(pick.pose.signal[i], L.tone(heat[i]));
    for (const [j, at] of pick.anchors.entries()) {
      const id = B.ranges.get(L.key(i, 2 * j - 1)).id;
      let best = Infinity;
      for (const ix of pick.layer.indices) {
        const base = ix * 12;
        if ((moved[base + 10] & 4095) !== id) continue;
        best = Math.min(best, Math.hypot(...at.map((u, k) => u - moved[base + k])));
        if (best < 2e-6) break;
      }
      assert.ok(best < 2e-6);
    }
  }
  assert.throws(() => l.frame(p, [2]));
}
