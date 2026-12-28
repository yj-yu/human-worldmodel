'use strict';
// The floor coordinate system, sole projection and moving pose all use the
// selected leg. The pressure path remains on the ground during heel lift.
const assert = require('node:assert/strict');
for (const name of 'dynamics cardio_clock math atlas_data atlas_details skin_model atlas_renderer world_data body gait_rig gait_data gait_timing walkway walkway_motion reach_weights reach reach_props reach_bind reach_rig run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion muscle_follow sole_data sole_support sole_scan sole_glyph'.split(
  ' ',
)) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
}
const {
  Dynamics: D,
  GaitRig: R,
  Body: B,
  Footing: P,
  LiveMotion: M,
  SoleSupport: U,
  SoleScan: A,
  SoleGlyph: J,
} = HWMStudio;
const groups = [
  ...HWMStudio.GaitData.speeds,
  ...HWMStudio.WalkwayMotion.speeds,
  ...[9, 12, 15].map((s) => HWMStudio.RunRig.group(s, 0)),
];

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b);

const dot = (x, y) => x.reduce((sum, a, i) => sum + a * y[i], 0);
const diff = (x, y) => x.map((a, i) => a - y[i]);
for (const [slug, side] of [
  ['right', 'R'],
  ['left', 'L'],
  ['right/predict', 'R'],
  ['left/predict', 'L'],
  ['left/predict/2', null],
  ['up', null],
  ['left/x', null],
  ['R', null],
  ['__proto__', null],
]) {
  assert.equal(U.path('#world/motion/foot/' + slug), side);
}
assert.equal(U.path('#world/motion/FJ1437'), null);
assert.equal(A.create('other'), null);
assert.equal(U.frame({}, 'R', 73).reason, 'idle');
assert.equal(U.frame({ bout: {} }, 'L', 73).reason, 'unsupported');
const all = B.anatomy().layers[0];
let contacts = 0,
  seams = 0;
for (const group of groups)
  for (const side of ['R', 'L']) {
    const slot = side === 'R' ? 0 : 1,
      sign = slot ? 1 : -1;
    const p = U.profile(group, side);
    assert.equal(U.profile(group, side), p);
    if (!HWMStudio.WalkwayMotion.speeds.includes(group)) {
      assert.equal(p, null);
      assert.equal(U.frame({ item: { group } }, side, 73).reason, 'unsupported');
      continue;
    }
    assert.equal(p.slot, slot);
    const { span, u, v, stride } = p.space;
    near(dot(u, u), 1);
    near(dot(v, v), 1);
    near(dot(u, v), 0);
    assert.ok(u[2] > 0.97 && sign * v[0] < -0.97);
    assert.ok(span > 0.149 && span < 0.153);
    assert.equal(p.series.vertical[0][p.peak - 10], Math.max(...p.series.vertical[0]));
    const scan = A.create(side);
    assert.equal(scan, A.create(side));
    assert.equal(scan.width, 960);
    assert.equal(scan.height, 408);
    assert.equal(scan.rgba.length, 4 * scan.width * scan.height);
    near(scan.span, span, 2e-5);
    const origin = scan.point(0, 0);
    assert.equal(Math.sign(scan.point(0, 10)[1] - origin[1]), -sign);
    assert.ok(scan.point(100, 0)[0] > origin[0] + 150);
    function pose(percent) {
      const phase = R.loop(p.start + (percent * p.duty) / 100);
      return { item: { group }, phase, pose: R.frame(group, phase) };
    }
    const project = B.frame({ ...B.initialView(), yaw: sign * 1.2, pitch: -0.5, zoom: 5 }, 716, 638);
    const reference = U.position(p, 0, 0, 0);
    let prior = null;
    for (let percent = 10; percent <= 90; percent++) {
      const row = pose(percent);
      const f = U.frame(row, side, 72);
      contacts++;
      near(f.percent, percent);
      assert.equal(f.reason, 'loaded');
      assert.equal(f.point[1], 0);
      const base = U.position(p, f.elapsed, 0, 0);
      near(base[2] + stride * f.elapsed * 0.01, reference[2]);
      near((dot(diff(f.point, base), u) * 100) / span, f.value.forward);
      near((dot(diff(f.point, base), v) * 100) / span, f.value.medial);
      near(dot(f.vector, u), f.value.propulsion);
      near(dot(f.vector, v), f.value.inward);
      near(f.vector[1], f.value.vertical);
      near(f.newtons, 72 * 9.80665 * f.value.vertical * 0.01);
      near(U.frame(row, side, 36).newtons, f.newtons / 2);
      assert.equal(U.frame(row, side, 0).newtons, null);
      for (let k = 0; k < 3; k++) near(f.tip[k] - f.point[k], 0.0016 * f.vector[k]);
      for (const k of U.axes) {
        const [a, b] = f.bounds[k];
        assert.ok(a <= b + 1e-9);
        near(f.value[k], p.series[k][0][percent - 10]);
      }
      if (prior) {
        const step = Math.hypot(...diff(f.point, prior.point));
        assert.ok(step < 0.016, step);
        if (row.phase < prior.phase) {
          seams++;
          assert.equal(side, 'L');
        }
      }
      prior = { point: f.point, phase: row.phase };
      const [sx, sy] = scan.point(f.value.forward, f.value.medial);
      assert.ok(scan.rgba[4 * (Math.round(sx * 3) + scan.width * Math.round(sy * 3)) + 3] > 120);
      const { a, paths } = J.geometry(f, project, 63);
      assert.equal(paths.length, 11);
      assert.ok(paths.every((d) => !/NaN|Infinity/.test(d)));
      near(a[0], project.project(f.point)[0]);
      near(a[1], project.project(f.point)[1] - 63);
      assert.ok(U.center(row.pose, side).every(Number.isFinite));
      // The surface and the force centre need not touch. Check that their
      // projected positions stay close using the *deformed* scan itself.
      if (percent % 5) continue;
      const mesh = R.deform(all, row.pose).vertices;
      let gap = Infinity;
      for (let j = 0; j < mesh.length; j += 12) {
        if (all.vertices[j] * sign <= 0 || all.vertices[j + 1] > 0.115) continue;
        gap = Math.min(gap, Math.hypot(mesh[j] - f.point[0], mesh[j + 1], mesh[j + 2] - f.point[2]));
      }
      assert.ok(gap < 0.013, gap);
    }
    for (const [q, reason] of [
      [4, 'edge'],
      [9.99, 'edge'],
      [90.01, 'edge'],
      [98, 'edge'],
      [122, 'swing'],
    ]) {
      const r = U.frame(pose(q), side, 74);
      assert.equal(r.reason, reason);
      assert.equal(r.value, null);
      assert.equal(J.geometry(r, project), null);
    }
    const transition = U.frame({ ...pose(50), transition: 'stop' }, side, 73);
    assert.equal(transition.reason, 'transition');
    assert.equal(transition.value, null);
    const half = U.frame(pose(32.5), side, 74);
    for (const k of U.axes) near(half.value[k], (p.series[k][0][22] + p.series[k][0][23]) / 2);
    const edge = J.geometry(half, { scale: 700, project: () => [120, 114] }, 0);
    assert.deepEqual(edge.paths.slice(-4), ['', '', '', '']);
  }
assert.equal(contacts, 6 * 81);
assert.equal(seams, 3);
const e = D.makeEvent;
const day = M.compile(
  D.plan({}, [
    e('walk', 0, { amount: 4.2, duration: 2 }),
    e('walk', 2, { amount: 5.5, duration: 2 }),
    e('run', 4, { amount: 12, duration: 2 }),
    e('walk', 7, { amount: 3.5, duration: 2 }),
  ]),
);
for (const i of [0, 1, 3])
  for (const side of 'RL') {
    const range = day.windowFor(i);
    const initial = day.frame(range.zero - 45.836);
    assert.equal(initial.item.group.condition, ['C4', 'C5', null, 'C3'][i]);
    let row = initial,
      lastTime = null;
    for (const q of [10, 15, 24.8, 50, 72, 84, 88, 89.99, 90]) {
      const t = U.seek(day, row, range, side, q);
      assert.ok(t != null);
      row = day.frame(t);
      assert.equal(row.bout.index, i);
      assert.deepEqual(row.state, day.clock.frame(t));
      near(U.frame(row, side, 74).percent, q);
      if (lastTime != null) assert.ok(t > lastTime && t - lastTime < 0.3);
      lastTime = t;
    }
    for (const q of [-1, 9.99, 91, NaN, Infinity]) assert.equal(U.seek(day, row, range, side, q), null);
  }
for (const time of [0, 0.2, 120.2, 264, 360, 383]) {
  const row = day.frame(time);
  assert.equal(U.frame(row, 'R', 74).value, null);
  assert.equal(U.seek(day, row, day.windowFor(null), 'L', 50), null);
}
