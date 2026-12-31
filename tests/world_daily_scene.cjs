'use strict';
const assert = require('node:assert/strict');
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const k of 'math world_data atlas_data atlas_details skin_model atlas_renderer gait_data gait_rig reach_weights reach reach_props motion_jaw reach_bind reach_rig body body_finish breath_data lung_model thorax achilles_mesh muscle_oxygen muscle_oxygen_mesh exercise_step_mask cooldown_kit cooldown_arm cooldown_hardware cooldown_gear stairs_data stairs_rig stairs_stage stairs_knee effort_viewport stairs_scene dynamics gas_data gas_model cardio_clock exercise_step_data exercise_step_model exercise_step_run effort_data effort_response early_data early_response effort_task effort_run run_data run_model run_rig gait_timing walkway walkway_motion world_stride stride_transition incline_data incline pedal_data pedal_model pedal_rig pedal_props effort_motion effort_limb effort_recorder exercise_step_scene cooldown_scene effort_scene home_map chair_motion home_chair sit_motion onset_data daily_data daily_model daily_context_data daily_context daily_track daily_gear motion_layers daily_rig'.split(
  ' ',
))
  require(root + k + '.js');
const S = globalThis.HWMStudio,
  { DailyRig: R, DailyModel: M, Body: A } = S;
const { point, sidePoint, first, sub, norm } = S.GaitRig.skeleton;
const finite = (arr) => assert(arr.every(Number.isFinite));
const close = (a, b) => assert(Math.abs(a - b) < 2e-6, [a, b]);
function checkPose(pose) {
  const { bones, props } = pose;
  finite(bones);
  assert.equal(bones.length, 8 * R.rig.joints);
  for (const s of [-1, 1]) {
    const wrist = sidePoint('wrist', s),
      elbow = sidePoint('elbow', s);
    const at = (j, v) => point(bones.subarray(j * 8, j * 8 + 8), v);
    const lo = first(s) + 5;
    close(norm(sub(at(lo, wrist), at(s < 0 ? 17 : 24, wrist))), 0);
    close(norm(sub(at(lo, elbow), at(lo - 1, elbow))), 0);
    close(norm(sub(at(lo, wrist), at(lo, elbow))), norm(sub(wrist, elbow)));
  }
  assert.equal(props.sites.length, 2);
  assert.equal(props.sites[1].joint, first(-1));
  assert.equal(props.indices.length, props.triangles * 3);
}
for (const [i, kind] of M.actions.entries()) {
  assert.equal(R.pick(M.actions.map((_, j) => (j === i ? 1 : 0))), kind);
  const d = R.frame(kind, 30);
  checkPose(d.pose);
  const q = d.pose.props;
  finite(q.vertices);
  finite(q.weights);
  assert(q.indices.every((x) => x >= 0 && x < q.count));
  assert.equal(d.pins.length, 2);
  const original = d.pose.bones.slice();
  for (const [w, h] of [
    [710, 635],
    [298, 330],
  ]) {
    for (const mode of R.modes) {
      const view = R.initial(mode, kind);
      const camera = A.frame(R.camera(view, w, h, d), w, h);
      for (const [i, p] of d.pins.entries()) {
        finite(p);
        const [x, y] = camera.project(p);
        if (mode === 'body') assert(x > 0 && y > 0 && x < w && y < h, [kind, x, y]);
        else if (i === Number(mode === 'thigh')) {
          close(x, w / 2);
          close(y, h / 2);
        }
      }
    }
  }
  const z = R.frame(kind, 30, { detail: false });
  for (let j = 0; j < 2; j++) close(norm(sub(d.pins[j], z.pins[j])), 0);
  const b = R.frame(kind, 30, { layer: 'split', detail: false, split: 0.73 });
  if (kind !== 'cycle') assert(q.sites[1].xyz[2] > b.pose.props.sites[1].xyz[2] + 0.008);
  assert.equal(b.state.layerSplit.at, 0.73);
  assert.equal(b.state.layerSplit.axis, 'x');
  assert.notDeepEqual(b.state.levels, b.state.layerSplit.levels);
  assert.deepEqual(R.frame(kind, 30).pose.bones, original);
}
for (const from of ['walk', 'stand', 'sit', 'shuffle', 'run'])
  for (const kind of ['stand', 'walk', 'sit', 'shuffle', 'run']) {
    checkPose(R.frame(kind, 12.4, { from, age: 0.4, detail: false, layer: 'skeleton' }).pose);
  }
for (const layer of R.layers) assert(R.frame('walk', 3, { layer }).state.levels);
for (const bad of [{ from: 'x' }, { age: -1 }, { split: 1.1 }, { layer: 'x' }])
  assert.throws(() => R.frame('walk', 3, bad), RangeError);
assert.throws(() => R.frame('stand', NaN), RangeError);
assert.throws(() => R.frame('jump', 3), RangeError);
