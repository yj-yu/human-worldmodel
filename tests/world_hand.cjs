'use strict';
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body gait_data walkway_motion gait_rig reach_props reach_bind hand_data hand_signals hand_mesh'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio;
const { HandSignals: G, HandData: D, HandMesh: H, GaitRig: R } = S;
const { norm, sub, unit, dot, cross } = R.skeleton;
const near = (x, y, tol = 1e-7) => assert.ok(Math.abs(x - y) < tol, x + ' vs ' + y);
assert.equal(D.accepted, false);
assert.equal(D.people, 63);
assert.deepEqual(Object.keys(G.gestures), Object.keys(D.gestures));
assert.equal(G.limits.length, 22);
assert.equal(G.digitChannels.flat().length, 17);
for (const d of G.digitChannels.slice(1, 5)) {
  assert.deepEqual(
    d.map((i) => G.limits[i]),
    [
      [-12, 85],
      [-6, 105],
      [-6, 70],
    ],
  );
}
for (const i of [10, 14, 18]) assert.deepEqual(G.limits[i], [-50, 30]);
for (const k of ['bad', 'B12', '__proto__', 'C0']) assert.throws(() => G.load(k), RangeError);
const m = H.mesh(),
  { vertices: rest } = m.source;
assert.equal(m.ranges.size, 107);
assert.equal(m.ranges.has('FJ1469'), false);
assert.deepEqual(
  [...new Set([...m.ranges.values()].map((v) => v.type))].sort((a, b) => a - b),
  [3, 8, 28, 29, 30],
);
assert.equal([...m.ranges.values()].filter((v) => v.type === 3).length, 29);
assert.equal(m.layers.cut.triangles, m.layers.deep.triangles + m.layers.skin.triangles);
assert.ok(m.layers.bone.triangles < m.layers.blood.triangles);
for (const key of H.modes) {
  const layer = m.layers[key];
  assert.ok(
    layer.indices.every((i) => i < m.source.count),
    key,
  );
  assert.equal(layer.indices.length, 3 * layer.triangles);
}
const weights = m.weights;
for (let i = 0; i < weights.length; i += 8) {
  assert.equal(weights[i + 4] + weights[i + 5] + weights[i + 6], 255);
  assert.ok(weights[i] > 0 && weights[i] < S.ReachBinding.joints);
}
for (const c of H.chains)
  for (const s of c.segments) {
    const r = m.ranges.get(s.key);
    assert.equal(r.type, 3);
    for (let i = r.first; i < r.first + r.n; i++) {
      assert.equal(weights[i * 8], s.id);
      assert.equal(weights[i * 8 + 4], 255);
    }
  }
const restBefore = rest.slice();
for (const k of Object.keys(G.gestures)) {
  const model = G.load(k.toLowerCase()),
    { knots } = model,
    at = model.peak;
  const end = (D.gestures[k].frames - 1) / 39.6;
  near(model.end, end);
  assert.ok(at > 0 && at < end);
  near(model.sample(-1).t, 0);
  near(model.sample(20).t, end);
  assert.throws(() => model.sample(NaN), RangeError);
  const last = knots.at(-1),
    penultimate = knots.at(-2);
  const interpolated = model.sample((last.t + penultimate.t) / 2);
  assert.equal(knots.length, k.startsWith('C') ? 133 : 67);
  for (let i = 0; i < last.mean.length; i++) {
    near(model.sample(end).mean[i], last.mean[i]);
    near(interpolated.mean[i], 0.5 * (last.mean[i] + penultimate.mean[i]));
  }
  const r = model.sample(at),
    a = model.target(r);
  const [digit, joint] = G.focus(k);
  assert.ok(G.digitChannels[digit][joint] != null);
  if (model.axis) {
    const c = model.axis;
    near(a[c], r.mean[c + 2] - knots[0].mean[c + 2]);
    near(model.target(r, {}, true)[c], r.mean[c] - knots[0].mean[c]);
  } else assert.deepEqual(a.slice(20), [0, 0]);
  const changed = model.target(r, { 5: 230, 6: -150 });
  near(changed[5], 105);
  near(changed[6], -6);
  assert.deepEqual(model.target(r), a);
  for (const p of knots) {
    const angles = model.target(p),
      q = H.pose(angles);
    assert.ok(Number.isFinite(q.gap));
    // Pivots coincide after articulation. Each phalanx keeps its length.
    for (const [d, c] of H.chains.entries()) {
      const joints = q.joints[d];
      for (const [i, s] of c.segments.entries()) {
        const bone = q.bones.subarray(s.id * 8, s.id * 8 + 8);
        near(norm(sub(joints[i + 1], joints[i])), s.len);
        near(norm(sub(R.point(bone, s.a), joints[i])), 0, 3e-7);
        near(norm(sub(R.point(bone, s.b), joints[i + 1])), 0, 3e-7);
      }
      // The middle and distal rotations are independent of the fan angle,
      // wrist tilt, and simultaneous flexion of every other digit.
      if (d)
        for (const i of [1, 2]) {
          const x = unit(sub(joints[i], joints[i - 1])),
            y = unit(sub(joints[i + 1], joints[i]));
          near(
            (Math.atan2(norm(cross(x, y)), dot(x, y)) * 180) / Math.PI,
            Math.abs(angles[c.channels[i]]),
            1e-5,
          );
        }
    }
  }
  const frame = m.frame(a, 'cut', 35);
  assert.equal(frame.revision, m.frame(a, 'cut', 65).revision);
  assert.notEqual(frame.plane[3], m.frame(a, 'cut', 65).plane[3]);
  assert.ok(frame.layer.vertices.every(Number.isFinite), k);
  // Limit shear at the thumb web. Measure added edge length in mm.
  let max = 0;
  function length(v, i, j) {
    return Math.sqrt((v[i] - v[j]) ** 2 + (v[i + 1] - v[j + 1]) ** 2 + (v[i + 2] - v[j + 2]) ** 2);
  }
  const f = m.layers.skin.indices;
  for (let i = 0; i < f.length; i++) {
    const x = 12 * f[i],
      y = 12 * f[i % 3 === 2 ? i - 2 : i + 1];
    max = Math.max(max, length(frame.layer.vertices, x, y) - length(rest, x, y));
  }
  assert.ok(max < 0.005, k + ' skin stretch ' + max * 1e3);
}
assert.deepEqual(restBefore, rest);
const open = G.load('B5'),
  fist = G.load('B6');
const view = (g) => m.frame(g.target(g.sample(g.peak)), 'skin');
assert.ok(view(open).gap > view(fist).gap + 33);
for (const k of ['B13', 'B14']) {
  const g = G.load(k),
    p = g.sample(g.peak);
  assert.ok(g.target(p, {}, true)[20] > 0);
  assert.equal(g.target(p)[20] < 0, k === 'B14');
}
const a = view(open),
  before = a.layer.vertices.slice();
view(fist);
assert.deepEqual(view(open).layer.vertices, before);
