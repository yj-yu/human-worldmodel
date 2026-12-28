'use strict';
// Internal kinematic consistency. The starts/stops are geometric transitions,
// not new observations or claims of subject-specific gait accuracy.
const assert = require('node:assert/strict');
for (const name of 'dynamics cardio_clock math atlas_data atlas_details skin_model atlas_renderer world_data body gait_rig gait_data gait_timing walkway walkway_motion reach_weights reach reach_props reach_bind reach_rig run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion'.split(
  ' ',
)) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
}
const {
  Dynamics: D,
  GaitRig: R,
  Body: B,
  ReachRig: H,
  StrideTransition: T,
  WorldStride: W,
  LiveMotion: M,
  Footing: F,
} = HWMStudio;
const K = R.skeleton;
const groups = [
  ...HWMStudio.GaitData.speeds,
  ...HWMStudio.WalkwayMotion.speeds,
  ...[9, 12, 15].map((s) => HWMStudio.RunRig.group(s, 0)),
];
const sample = (index, t) => W.makePose({ group: groups[index] }, t);
const surface = [B.anatomy().layers[0], B.anatomy(true).layers[0]];
function near(a, b, tol = 1e-6) {
  assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b);
}
const close = (a, b, tol = 1e-6) => near(K.norm(K.sub(a, b)), 0, tol);
function point(p, j, a) {
  return K.point(p.bones.subarray(j * 8, j * 8 + 8), a);
}
function check(raw, checkSkin = false) {
  const pose = H.walk(raw);
  assert.ok(pose.bones.every(Number.isFinite));
  assert.ok(pose.coordinates.every(Number.isFinite));
  if (pose.track.transition) {
    assert.equal(pose.activity, false);
    assert.ok(pose.signal.every((x) => x === -1));
    assert.deepEqual(F.routes(pose), []);
  }
  for (const [i, s] of [-1, 1].entries()) {
    const m = pose.markers[i],
      j = K.first(s);
    assert.ok(m.knee[0] * s > 0);
    close(m.hip, point(pose, 0, K.sidePoint('hip', s)));
    for (const [index, key] of ['hip', 'knee', 'ankle', 'ball'].entries()) {
      const pivot = K.sidePoint(key, s);
      close(m[key], point(pose, j + index, pivot));
      if (index) close(m[key], point(pose, j + index - 1, pivot));
    }
    const shoulder = K.sidePoint('shoulder', s),
      elbow = K.sidePoint('elbow', s);
    close(point(pose, 1, shoulder), point(pose, j + 4, shoulder));
    close(point(pose, j + 4, elbow), point(pose, j + 5, elbow));
    close(point(pose, 1, K.neck), point(pose, 2, K.neck));
    assert.ok(m.contact[1] > -1e-7);
  }
  if (checkSkin)
    for (const layer of surface) {
      const v = H.deform(layer, pose).vertices;
      let lowest = 1;
      for (let i = 1; i < v.length; i += 12) lowest = Math.min(lowest, v[i]);
      assert.ok(lowest >= -0.00001, lowest + ' below ground');
      if (pose.track.transition && pose.markers.some((m) => m.stance))
        assert.ok(lowest < 0.002, lowest + ' above ground');
    }
}
for (const [a, b] of [...groups.map((_, i) => [null, i]), [1, 4], [4, 6], [7, 3], [6, 8], [5, 3], [4, 5]]) {
  for (let v = 0; v < 100; v += 10) {
    const p = a === null ? null : sample(a, v + 0.51),
      q = sample(b, v + 0.51);
    const copy = q.bones.slice();
    const end = T.join(p, q, 1);
    check(end, v % 50 === 0);
    for (const t of [0.0001, 0.14, 0.3, 0.5, 0.7, 0.98, 0.99999]) {
      const r = T.join(p, q, t);
      check(r, v % 50 === 0 && [0.3, 0.5].includes(t));
      if (t === 0.99999) {
        for (const [i, m] of r.markers.entries()) {
          for (const key of ['hip', 'knee', 'ankle', 'ball']) close(m[key], end.markers[i][key], 1e-6);
        }
      }
      const reverse = T.join(q, p, 1 - t);
      for (let i = 0; i < r.bones.length; i++) near(reverse.bones[i], r.bones[i], 2e-6);
    }
    assert.deepEqual(q.bones, copy);
  }
}
// Moving to the running bind at the midpoint used to displace the
// exterior by centimetres while the bone endpoints remained unchanged.
const still = null,
  walk = sample(4, 53.5),
  jog = sample(7, 53.5);
for (const [p, q] of [
  [still, jog],
  [walk, jog],
  [jog, walk],
  [jog, still],
]) {
  for (const layer of surface) {
    const points = (t) => H.deform(layer, H.walk(T.join(p, q, t))).vertices;
    const before = points(0.5 - 1e-7).slice(),
      after = points(0.5 + 1e-7);
    let worst = 0;
    for (let i = 0; i < before.length; i += 12) {
      const x = before[i] - after[i],
        y = before[i + 1] - after[i + 1],
        z = before[i + 2] - after[i + 2];
      worst = Math.max(worst, x * x + y * y + z * z);
    }
    assert.ok(Math.sqrt(worst) < 1e-6, 'skin follows the transition within one micrometre');
  }
}
const e = D.makeEvent;
const run = D.plan({}, [
  e('meal'),
  e('walk', 1, { amount: 3.6, duration: 4 }),
  e('walk', 5, { amount: 5.6, duration: 4 }),
  e('run', 9, { amount: 11, duration: 4 }),
  e('walk', 16, { amount: 4, grade: 6, duration: 3 }),
]);
const live = M.compile(run);
assert.equal(live.nearest(300), 2);
assert.equal(live.windowFor(1).from, 55);
assert.equal(live.windowFor(1).zero, 300);
assert.equal(live.windowFor(2).to, 720);
assert.equal(live.windowFor(null).to, run.n * 60);
assert.equal(live.frame(60).pose, null);
for (const [sec, status] of [
  [60.5, 'start'],
  [300.1, 'change'],
  [540.1, 'change'],
  [779.8, 'stop'],
]) {
  const z = live.frame(sec, true);
  assert.equal(z.transition, status);
  assert.equal(z.channels.length, 0);
  assert.equal(z.pose.activity, false);
}
assert.equal(live.frame(780).pose, null);
assert.equal(live.frame(980).pose, null);
const snap = live.frame(201.345, true);
for (const [s, n] of [
  [192.3, 12],
  [312, 8],
  [623, 0],
]) {
  const r = live.frame(s, true);
  assert.equal(r.channels.length, n);
  assert.equal(r.pose.activity, n > 0);
  assert.equal(live.frame(s).pose.activity, false);
  for (const row of r.channels) {
    assert.equal(R.sites[row.index], row.key);
    near(r.pose.signal[row.index] * 100, row.value);
    if (n === 8) assert.ok(!row.key.endsWith('M'));
  }
  const mark = live.marks(s);
  for (const key of Object.keys(mark)) {
    assert.ok(mark[key].length > 0);
    for (const at of mark[key]) {
      assert.ok(at >= s - 6 && at <= s);
      const q = live.clock.frame(at)[key];
      near(q, Math.round(q));
    }
  }
}
assert.equal(live.marks(820).steps.length, 0);
assert.deepEqual(live.frame(201.345, true), snap);
assert.equal(live.frame(900).state.steps, live.frame(780).state.steps);
assert.ok(live.frame(800).state.breaths < live.frame(780).state.breaths);
