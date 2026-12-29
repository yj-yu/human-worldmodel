'use strict';
// Verify joint closure, grip and surface clearance on the moving atlas.
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections dynamics world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_finish body_playback cardio_clock gait_data gait_timing walkway walkway_motion reach_weights reach reach_props reach_bind reach_rig run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion motion_playback muscle_follow motion_compare motion_layers home_map chair_motion home_chair incline_data incline meal_breaks walk_day motion_sip sit_motion'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio,
  B = S.Body;
const D = S.Dynamics,
  C = S.MotionCompare,
  e = D.makeEvent;

const R = S.ReachRig,
  P = S.ReachProps,
  K = S.GaitRig.skeleton,
  I = S.MotionSip,
  rest = S.SitMotion.transfer('rise', 0);
const at = (pose, i, p) => K.point(pose.bones.subarray(i * 8, i * 8 + 8), p);
const near = (a, b, tol = 1e-6) => assert(Math.abs(a - b) <= tol, a + ' vs ' + b);
const match = (a, b, tol) => near(K.norm(K.sub(a, b)), 0, tol);
const schedule = [e('meal', 0, { duration: 20, amount: 90 }), e('void', 80, { amount: 65 })];
const a = D.plan({ renal: D.kidney() }, schedule, 180);
const trial = S.WalkDay.trial(a, { mode: 'both', water: 400, drinkAt: 20 });
const paired = C.breaks(trial, S.SitMotion.compile(a, true));
const original = JSON.stringify(trial.b);
const program = paired.peer.drinks;
assert.equal(program.length, 1);
const [clip] = program;
near(clip.end - clip.start, I.total());
near(clip.peak - clip.start, I.moment('contact'));
const before = paired.sample(clip.start - 0.001).second;
assert.equal(before.posture, 'seated');
assert.equal(paired.sample(clip.end + 0.001).second.posture, 'seated');
assert.equal(paired.sample(30 * 60 + 6).second.bout.kind, 'walk');
assert.equal(paired.sample(clip.peak).second.pose.drink.stage, 'sip');
assert.equal(paired.sample(clip.peak).second.pose.drink.contact, 1);
assert.deepEqual(S.SitMotion.compile(a, true).drinks, []);
assert.throws(() => I.pose(rest, NaN), RangeError);
assert.throws(() => I.pose({}, 1), RangeError);
const p = e('water', 3, { amount: 150 });
const afterWalk = D.plan({}, [e('walk', 0, { duration: 3 }), p], 90);
const two = S.SitMotion.compile(afterWalk, true);
near(two.drinks[0].start, 180 + S.HomeChair.seconds('lower'));
const noSip = D.plan({}, [e('walk', 0, { duration: 4 }), p], 90);
assert.equal(S.SitMotion.compile(noSip, true).drinks.length, 0);
assert.deepEqual(
  S.SitMotion.compile(D.plan({}, [p, p], 90), true).drinks.map((d) => d.at),
  [3],
);
const A = R,
  Body = B,
  skin = Body.anatomy().layers[0],
  snapshot = skin.vertices,
  { turn, sub, norm } = K;
// Rendered vertices constrain the day seat. The tray and stool share a
// frame across meals and sips. The base stays fixed through both transfers.
const stool = P.mesh('empty', 'stool');
assert.equal(before.pose.props, stool);
assert.notEqual(stool, P.mesh('empty', true));
const base = at(before.pose, P.still, P.dayBase);
near(base[1], 0, 0.0005);
const fixed = paired.sample(clip.peak).second.pose;
const mount = (pose) => at(pose, P.still, P.dayBase);
match(mount(fixed), base);
const topOfSeat = R.deform(stool, before.pose).vertices.reduce(
  (h, v, i) => (i % 12 === 1 ? Math.max(h, v) : h),
  0,
);
function cushion(pose) {
  match(mount(pose), base);
  const skinPoints = R.deform(skin, pose).vertices;
  let clearance = Infinity;
  for (let i = 0; i < skinPoints.length; i += 12) {
    if (Math.hypot(skinPoints[i] - base[0], skinPoints[i + 2] - base[2]) < 0.191)
      clearance = Math.min(clearance, skinPoints[i + 1] - topOfSeat);
  }
  assert.ok(clearance >= -0.001, 'seat overlap ' + clearance);
  return clearance;
}
near(cushion(before.pose), 0, 0.001);
near(cushion(fixed), 0, 0.001);
const walkDay = S.SitMotion.compile(D.plan({}, [e('walk', 2, { duration: 3 })], 90), true);
for (let i = 1; i < 10; i++) {
  for (const [dir, t] of [
    ['rise', 120 - i * 0.1 * S.HomeChair.seconds('rise')],
    ['lower', 300 + i * 0.1 * S.HomeChair.seconds('lower')],
  ]) {
    const pass = walkDay.frame(t);
    assert.equal(pass.posture, dir);
    assert.equal(pass.pose.props, stool);
    cushion(pass.pose);
  }
}
const xyz = (v, i) => v.subarray(i, i + 3);
const value = (p, i) => p.bones.subarray(i * 8, i * 8 + 8);
const vertices = [],
  weights = [],
  binding = A.bind(skin, true);
for (let i = 0, j = 0; i < snapshot.length; i += 12, j += 8) {
  if (
    binding[j] < 17 &&
    !(
      snapshot[i + 1] > 1.47 &&
      snapshot[i + 1] < 1.605 &&
      Math.abs(snapshot[i]) < 0.055 &&
      snapshot[i + 2] > 0.06
    )
  )
    continue;
  vertices.push(...snapshot.subarray(i, i + 12));
  weights.push(...binding.subarray(j, j + 8));
}
const sample = { vertices: new Float32Array(vertices), weights: new Uint8Array(weights) };
// Point-to-cylinder distances use the skin vertices bound by the rendering rig.
// Sample the gripped glass every frame and the entire body at 83 instants.
function contact(p) {
  const { r, h } = P.vessel.glass;
  const v = R.deform(sample, p).vertices;
  const [x, y, z, w] = value(p, P.held),
    inverse = [-x, -y, -z, w];
  const gaps = [Infinity, Infinity, Infinity];
  for (let j = 0, k = 0; j < v.length; j += 12, k += 8) {
    const id = sample.weights[k];
    const [a, b, c] = turn(inverse, sub(xyz(v, j), p.drink.prop));
    const dist = Math.max(Math.abs(b) - h, Math.hypot(a, c) - r);
    const type = id < 17 ? 0 : id >= 21 && id <= 23 ? 1 : 2;
    gaps[type] = Math.min(gaps[type], dist);
  }
  assert.ok(gaps.every((g) => g > -0.0025));
  if (p.drink.grip >= 0.9999) assert.ok(Math.max(gaps[1], gaps[2]) < 0.0025);
  if (p.drink.contact === 1) assert.ok(gaps[0] < 0.0025);
}
const gap = [Infinity, Infinity, Infinity, Infinity];
function clearance(pose) {
  const v = R.deform(skin, pose).vertices;
  const center = at(pose, P.still, [0, 0, 0]);
  const cylinders = [
    [-0.312, 0.367, 0.108, -0.025, -0.007],
    [-0.229, 0.367, 0.015, -0.009, P.top - 0.023],
    [-0.128, 0.359, 0.119, P.top - 0.023, P.top - 0.005],
    [-0.101, 0.31, 0.054, P.top - 0.005, P.top],
  ];
  for (let i = 0; i < v.length; i += 12) {
    const x = v[i] - center[0],
      y = v[i + 1] - center[1],
      z = v[i + 2] - center[2];
    if (y > 0.77 || x > 0.02 || z < 0.12) continue;
    for (let j = 0; j < cylinders.length; j++) {
      const [a, b, r, lo, hi] = cylinders[j];
      const dx = Math.max(0, Math.hypot(x - a, z - b) - r),
        dy = Math.max(0, lo - y, y - hi);
      gap[j] = Math.min(gap[j], Math.hypot(dx, dy));
    }
  }
}
let last = null,
  count = 0;
for (let i = 0; i <= 266; i++) {
  const sec = clip.start + (I.total() * i) / 266;
  const { first, second } = paired.sample(sec);
  assert.equal(first.posture, 'seated');
  assert.equal(second.posture, 'drink');
  const pose = second.pose;
  const d = pose.drink;
  if (d.contact === 1) count++;
  assert.ok(pose.bones.every(Number.isFinite));
  assert.equal(pose.props, P.mesh('glass', 'tray'));
  assert.notEqual(pose.props, P.mesh('glass', true));
  match(at(pose, 2, R.mouth), d.lip);
  match(at(pose, P.held, [0, 0, 0]), d.prop);
  if (!d.grip) near(d.prop[1] - P.vessel.glass.h, at(pose, P.still, [0, P.top, 0])[1]);
  const [u, v] = turn(value(pose, P.held), K.unit([pose.sx, 1, pose.sz]));
  near(u, 0);
  near(v, 1);
  contact(pose);
  for (const s of [-1, 1]) {
    const j = K.first(s);
    for (const [joint, parent, child] of [
      ['shoulder', 1, j + 4],
      ['elbow', j + 4, j + 5],
      ['wrist', j + 5, s < 0 ? 17 : 24],
    ]) {
      const pivot = K.sidePoint(joint, s);
      match(at(pose, parent, pivot), at(pose, child, pivot));
    }
    for (const [id, ...joints] of S.ReachBinding.fingerPivots) {
      let parent = s < 0 ? 17 : 24;
      for (const [k, [x, y, z]] of joints.entries()) {
        const child = s === -1 ? id + k : S.ReachBinding.opposite(id + k),
          pt = [-s * x, y, z];
        match(at(pose, parent, pt), at(pose, child, pt));
        parent = child;
      }
    }
    for (const [joint, bone] of [
      ['hip', 0],
      ['knee', j],
      ['ankle', j + 2],
    ])
      match(at(pose, bone, K.sidePoint(joint, s)), at(rest, bone, K.sidePoint(joint, s)));
    const wrist = K.sidePoint('wrist', s);
    if (last) match(at(pose, j + 5, wrist), at(last, j + 5, wrist), 0.022);
    if (i === 0 || i === 266) match(at(pose, j + 5, wrist), at(rest, j + 5, wrist));
  }
  last = pose;
}
assert(count > 5);
for (let j = 0; j <= 82; j++) clearance(I.pose(rest, (I.total() * j) / 82));
assert(
  gap.every((x) => Number.isFinite(x) && x > 0.007),
  JSON.stringify(gap),
);
assert.equal(JSON.stringify(trial.b), original);
console.log({ contactFrames: count, clearanceMM: gap.map((v) => 1000 * v) });
