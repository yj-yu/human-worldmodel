'use strict';
const assert = require('node:assert/strict');
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
for (let key of 'math world_data atlas_data atlas_details skin_model atlas_renderer gait_data gait_rig reach_weights reach reach_props motion_jaw reach_bind reach_rig body body_finish breath_data lung_model thorax achilles_mesh muscle_oxygen muscle_oxygen_mesh exercise_step_mask cooldown_kit cooldown_arm cooldown_hardware cooldown_gear stairs_data stairs_rig stairs_stage stairs_knee effort_viewport stairs_scene dynamics gas_data gas_model cardio_clock exercise_step_data exercise_step_model exercise_step_run effort_data effort_response early_data early_response effort_task effort_run run_data run_model run_rig gait_timing walkway walkway_motion world_stride stride_transition incline_data incline pedal_data pedal_model pedal_rig pedal_props effort_motion effort_limb effort_recorder exercise_step_scene cooldown_scene effort_scene'.split(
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
const View = S.EffortScene;
const geometry = { find: (key) => S.Body.anatomy().ranges.get(key) };
const t = (ko, en) => en;
const opts = { site: 2, recorder: 0, bones: 0.42, other: 0.23, skin: 'kit' };
for (const key of R.groups) {
  const trial = R.group(key);
  const v = R.snapshot(trial, 15, { input: 'emg' }),
    f = Q.clock(v.before, v.after).frame(15);
  for (const mode of View.modes.filter((k) => k !== 'sac')) {
    const d = View.prepare(f, v, mode, opts, false);
    assert.ok(d.pose.bones.every(Number.isFinite));
    const camera = View.camera(View.start(mode), 717, 596, f, d, opts);
    const frame = S.Body.frame(camera, 717, 596);
    const pins = View.labels(t, f, v, mode, d, opts, geometry);
    for (const a of pins) {
      const [x, y] = frame.project(a[0]);
      assert.ok(x >= 0 && y >= 0 && x < 717 && y < 596);
    }
    const save = f.pose.bones.slice();
    const alternate = View.prepare(f, v, mode, opts, true);
    assert.deepEqual(alternate.pose.bones, d.pose.bones);
    assert.deepEqual(f.pose.bones, save);
    if (mode === 'sensors' || mode === 'body') {
      assert.deepEqual(alternate.pods, d.pods);
      assert.equal(d.pods.length, 4);
      const props = d.pose.props;
      const chest = d.chest,
        footprint = S.EffortRecorder.model(true);
      assert.equal(props.vent.end - props.vent.first, footprint.end);
      assert.equal(props.count - props.vent.first, footprint.mesh.count);
      const full = props.vent.project(props, chest).vertices;
      const start = props.vent.first * 12,
        end = props.vent.end * 12;
      assert.notDeepEqual(full.subarray(start, end), props.vertices.subarray(start, end));
      assert.deepEqual(full.subarray(end), props.vertices.subarray(end));
      const rec = S.EffortRecorder;
      assert.deepEqual(rec.anchors(d.pose, chest), d.pods);
      assert.equal(rec.model(true).pins.length, 4);
      const held = rec.anchors(d.pose, S.Thorax.frame(0.0, 750));
      const inhaled = rec.anchors(d.pose, S.Thorax.frame(0.41, 750));
      assert.notDeepEqual(held[1], inhaled[1]);
      assert.deepEqual(held.slice(2), inhaled.slice(2));
      assert.ok(props.weights.length === props.count * 8);
      assert.ok(props.indices.every((x) => x < props.count));
      for (let j = props.vent.first; j < props.count; j++) {
        let w = props.weights;
        assert.equal(w[8 * j + 4] + w[8 * j + 5] + w[8 * j + 6], 255);
      }
    }
  }
}
const pods = S.EffortRecorder;
assert.deepEqual(pods.model(true).pins, pods.model(false).pins);
assert.ok(pods.model(true).mesh.count > pods.model(false).mesh.count);
