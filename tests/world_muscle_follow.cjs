'use strict';
// Check the muscle-site mapping in each reference, its gait-phase
// inverse, and the labelled triangles at both atlas resolutions.
const assert = require('node:assert/strict');
for (const name of 'dynamics cardio_clock math atlas_data atlas_details skin_model atlas_renderer world_data body gait_rig gait_data gait_timing walkway walkway_motion reach_weights reach reach_props reach_bind reach_rig run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion muscle_follow'.split(
  ' ',
)) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
}
const { Dynamics: D, GaitRig: R, Body: B, ReachRig: H, LiveMotion: M, MuscleFollow: F } = HWMStudio;
const groups = [
  ...HWMStudio.GaitData.speeds,
  ...HWMStudio.WalkwayMotion.speeds,
  ...[9, 12, 15].map((s) => HWMStudio.RunRig.group(s, 0)),
];

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b);
const phases = [0, 0.1, 3, 17.5, 49.99, 63, 73.1, 99, 99.9];
assert.equal(F.site('FJ1437M'), null);
assert.equal(F.path('#world/motion/FJ1437M'), null);
assert.equal(F.path('#world/motion/FJ1437/x'), null);
assert.equal(F.path('#world/motion/fj1439m'), 'FJ1439M');
assert.equal(F.path('#world/motion/FJ1421'), null);
assert.equal(F.path('#world/motion/constructor'), null);
const sites = R.sites.map((k) => F.site(k));
for (const quick of [true, false]) {
  const layer = B.anatomy(quick).layers[1];
  const spans = B.partRanges(layer);
  const totals = new Map();
  for (let i = 0; i < layer.indices.length; i += 3) {
    const key = layer.vertices[12 * layer.indices[i] + 10] & 4095;
    totals.set(key, (totals.get(key) || 0) + 3);
  }
  for (const s of sites) {
    assert.equal(s.part.layer, 1);
    assert.ok(Number.isFinite(s.yaw));
    assert.equal(F.path('#world/motion/' + s.key), s.key);
    const id = s.part.id;
    assert.ok(spans.has(id), s.key + ' in ' + (quick ? 'preview' : 'full atlas'));
    const [first, count] = spans.get(id);
    assert.equal(count, totals.get(id));
    assert.ok(count > 0);
    for (let j = first; j < first + count; j++)
      assert.equal(layer.vertices[12 * layer.indices[j] + 10] & 4095, id);
  }
}
for (const g of groups) {
  const present = g.running ? [] : g.emg.sites || R.parts;
  for (const s of sites) {
    const p = F.profile(g, s),
      i = present.indexOf(s.key);
    if (i === -1) {
      assert.equal(p, null);
      continue;
    }
    assert.equal(p.n, g.emg.n);
    assert.equal(p.index, i);
    const length = p.bands.reduce((sum, [a, b]) => sum + b - a, 0);
    near(length, s.side ? (g.motion.leftStance ?? g.motion.stance) : g.motion.stance);
    near(F.reading(p, p.peak).value, Math.max(...p.values));
    assert.equal(p.peak, g.emg.peak[i]);
    for (const t of phases) {
      const r = F.reading(p, t);
      assert.ok(r.low <= r.value + 1e-9 && r.value <= r.high + 1e-9);
      assert.ok(r.microvolts >= 0);
      const q = R.frame(g, t);
      near(q.signal[R.sites.indexOf(s.key)] * 100, r.value, 1e-5);
      assert.equal(
        F.knee(q, s.side).stance,
        p.bands.some(([a, b]) => t >= a && t < b),
      );
    }
  }
}
const left = F.profile(groups[0], F.site('FJ1439M'));
near(left.values[23], left.values[50]);
assert.equal(left.peak, 50);
assert.equal(left.sensitivity, 29);
const shin = F.profile(groups[4], F.site('FJ1439'));
const apex = F.reading(shin, shin.peak);
assert.equal(apex.phase, 3);
assert.equal(apex.value, 104.7);
assert.equal(apex.microvolts, 145.44);
assert.equal(apex.n, 40);
const e = D.makeEvent;
const actions = [1.8, 2.7, 3.6, 4.2, 5].map((amount, i) => e('walk', i * 2, { amount, duration: 2 }));
actions.push(e('run', 10, { amount: 12, duration: 3 }));
const run = D.plan({}, actions),
  day = M.compile(run);
for (let i = 0; i < 5; i++) {
  const range = day.windowFor(i);
  for (const elapsed of [1.251, 17.345, 118.74]) {
    const row = day.frame(i * 120 + elapsed, true);
    assert.ok(row.channels.length);
    for (const v of phases) {
      const t = F.timeAt(day, row, range, v);
      assert.notEqual(t, null);
      const point = day.frame(t, true);
      assert.equal(point.bout.index, i);
      assert.equal(point.transition, null);
      near(point.phase, v);
      for (const ch of point.channels) {
        const s = F.site(ch.key),
          u = F.profile(point.item.group, s);
        near(F.reading(u, v).value, ch.value, 1e-5);
        const k = F.knee(point.pose, s.side);
        assert.ok(k.degrees >= 0 && k.degrees < 180);
        assert.ok(H.anchor(s.part, point.pose).every(Number.isFinite));
      }
      assert.deepEqual(point.state, day.clock.frame(t));
    }
  }
}
for (const sec of [0, 0.23, 120.76, 635, 779.55, 860]) {
  const row = day.frame(sec, true);
  assert.equal(row.channels.length, 0);
  assert.equal(F.timeAt(day, row, day.windowFor(null), 54), null);
}
