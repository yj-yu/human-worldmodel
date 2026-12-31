'use strict';
const assert = require('node:assert/strict');
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
for (let key of 'math world_data atlas_data atlas_details skin_model atlas_renderer gait_data gait_rig reach_weights reach reach_props motion_jaw reach_bind reach_rig body body_finish breath_data lung_model thorax achilles_mesh muscle_oxygen muscle_oxygen_mesh exercise_step_mask cooldown_kit cooldown_arm cooldown_hardware cooldown_gear stairs_data stairs_rig stairs_stage stairs_knee effort_viewport stairs_scene dynamics gas_data gas_model cardio_clock exercise_step_data exercise_step_model exercise_step_run effort_data effort_response early_data early_response effort_task effort_run run_data run_model run_rig gait_timing walkway walkway_motion world_stride stride_transition incline_data incline pedal_data pedal_model pedal_rig pedal_props effort_motion'.split(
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

const near = (x, y, eps = 1e-6) => assert.ok(Math.abs(x - y) <= eps, x + ' != ' + y);
const dense = process.argv.includes('--dense');
const shoes = [false, true].map((detail) => {
  const builder = { ...H.builder(detail), grip: true };
  for (const side of [-1, 1]) K.buildShoe(side, builder);
  return builder.finish();
});
let floor = 1,
  ceiling = -1,
  side = 0,
  length = 0,
  total = 0;
function checkShoe(f, p) {
  const up = G.turn(G.qx((-f.angle * Math.PI) / 180), [0, 1, 0]);
  const z = G.turn(G.qx((-f.angle * Math.PI) / 180), [0, 0, 1]);
  return shoes.map((m) => {
    const v = S.GaitRig.deform(m, p, 0, 0, m.weights).vertices;
    let low = Infinity;
    for (let i = 0; i < v.length; i += 12) {
      const above = v[i + 1] * up[1] + v[i + 2] * up[2];
      low = Math.min(low, above);
      length = Math.max(length, Math.abs(v[i + 1] * z[1] + v[i + 2] * z[2]));
      side = Math.max(side, Math.abs(v[i]));
    }
    const diff = low - f.clearance - H.stripe;
    floor = Math.min(floor, diff);
    ceiling = Math.max(ceiling, diff);
    total++;
    return diff;
  });
}
const maxima = { hip: 0, knee: 0, ankle: 0 };
const separation = (p, q) => G.norm(G.sub(p, q));
const info = { frames: 0, poses: 0, flight: 0, largestFlight: 0, tracks: 0 };
function belt(f, detail) {
  const base = f.pose.bones.slice();
  const p = Q.wear(f, detail);
  assert.deepEqual(base, f.pose.bones);
  assert.equal(p.bones.length, 8 * H.count);
  assert.ok(!p.props.vent && p.plainKit);
  const up = G.turn(G.qx((-f.angle * Math.PI) / 180), [0, 1, 0]);
  const d = K.heightOfTread(p.bones, up) - f.clearance - H.stripe;
  near(d, 0.00005, 1e-6);
  const mark = G.point(p.bones.subarray(H.belt * 8, H.belt * 8 + 8), [0, H.stripe, 0]);
  near(G.dot(mark, up), H.stripe);
  const along = G.turn(G.qx((f.angle * Math.PI) / 180), mark)[2];
  assert.ok(along <= 1e-6 && along >= -H.pitch - 1e-6);
  for (const value of checkShoe(f, p)) {
    near(value, 0.00005, 1e-6);
  }
  if (f.clearance > 0.001) {
    info.flight++;
    info.largestFlight = Math.max(info.largestFlight, f.clearance);
  }
  info.frames++;
  return p;
}
const anchors = (p) => p.markers.flatMap((m) => [m.hip, m.knee, m.ankle]);
for (const task of M.tasks)
  for (const source of task)
    for (const target of task) {
      const clock = Q.clock(source, target);
      const { a, b, settings, frame } = clock;
      assert.equal(a.task, b.task);
      near(settings(0).rate, a.rate);
      near(settings(Q.seconds).rate, b.rate);
      assert.equal(a, Q.template(source));
      assert.equal(b, Q.template(target));
      for (const s of [-1, 0, 0.333, 0.625, 1, 1.25, 19, 118]) {
        const eps = 0.0001;
        const u = settings(s - eps),
          v = settings(s + eps),
          at = settings(s);
        near(((v.cycles - u.cycles) * 60 * a.perCycle) / (2 * eps), at.rate, 0.00001);
        if (a.track) near(((v.travel - u.travel) * a.sign) / (2 * eps), at.speed);
      }
      const base = frame(0.501);
      assert.ok(base.pose.bones.every(Number.isFinite));
      assert.ok(base.phase >= 0 && base.phase < 100);
      if (!a.track) {
        assert.ok(Q.wear(base, false).props);
        continue;
      }
      info.tracks++;
      const duration = source === target ? 120 / a.rate : Q.seconds;
      const count = dense ? Math.ceil(duration * 96) : source === target ? 6 : 2;
      let last;
      for (let j = 0; j <= count; j++) {
        const f = frame((duration * j) / count);
        const p = belt(f, j % 2 === 0);
        info.poses++;
        if (!j || j === count) {
          const q = Q.wear(f, j % 2 !== 0, false);
          assert.deepEqual(q.bones, p.bones);
          assert.deepEqual(anchors(q), anchors(p));
          const adjacent = frame(f.u === 0 ? -1e-6 : duration + 1e-6);
          const next = Q.wear(adjacent);
          const m = anchors(p),
            n = anchors(next);
          for (let i = 0; i < m.length; i++) assert.ok(separation(m[i], n[i]) < 0.0001);
        }
        if (last) {
          for (const k of Object.keys(maxima))
            for (let side = 0; side < 2; side++) {
              const v = (separation(last[side][k], p.markers[side][k]) * count) / duration;
              maxima[k] = Math.max(maxima[k], v);
            }
        }
        last = p.markers;
      }
    }
near(Q.template(7).angle, 9);
assert.equal(Q.template(6).source, 'template');
assert.equal(Q.template(8).sign, -1);
assert.equal(Q.template(18).rate, 100);
near(Q.template(19).rate, 26.484375);
assert.equal(Q.template(14).source, 'ankle');
assert.throws(() => Q.clock(3, 13));
assert.throws(() => S.Incline.group(4.32, Math.tan((9 * Math.PI) / 180) * 100));
assert.throws(() => S.Incline.laboratory(4.32, 10.01));
assert.ok(side < 0.2 && length < 0.82);
assert.ok(maxima.hip < 3 && maxima.knee < 5 && maxima.ankle < 8);
assert.ok(info.flight > 0 && info.largestFlight > 0.004);
log({ total, floor, ceiling, side, length, maxima, info });
