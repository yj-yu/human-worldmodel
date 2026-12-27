'use strict';
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body gait_data walkway_motion gait_rig reach_props reach_bind hand_data hand_signals hand_mesh hand_body'.split(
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

// The gesture does not include shoulder or elbow measurements.
// Moving those controls must be a rigid change of basis for the hand.
const A = S.HandBody,
  T = S.ReachBinding;
const { point, qmul, turn, sidePoint, add } = R.skeleton;
const upper = sub(sidePoint('elbow', -1), sidePoint('shoulder', -1));
const forearm = sub(H.wrist, sidePoint('elbow', -1));
const armCases = [
  A.initial,
  ...[12, 80].flatMap((lift) => [5, 120].flatMap((bend) => [0, 85].map((roll) => ({ lift, bend, roll })))),
];
const rotation = (pose, j) => Array.from(pose.bones.slice(8 * j, 8 * j + 4));
for (const key of Object.keys(D.gestures)) {
  const g = G.load(key),
    a = g.target(g.sample(g.peak)),
    local = H.pose(a);
  for (const params of armCases) {
    const p = A.frame(a, params),
      { arm } = p;
    assert.ok(p.bones.every(Number.isFinite));
    const ab = sub(arm.elbow, arm.shoulder),
      bc = sub(arm.wrist, arm.elbow);
    near(norm(ab), norm(upper));
    near(norm(bc), norm(forearm));
    near((Math.acos(-unit(ab)[1]) * 180) / Math.PI, params.lift);
    near((Math.acos(dot(unit(ab), unit(bc))) * 180) / Math.PI, params.bend);
    for (const id of [8, 17])
      near(norm(sub(point(p.bones.slice(id * 8, id * 8 + 8), H.wrist), arm.wrist)), 0, 4e-7);
    const [x, y, z, w] = rotation(local, 8);
    const map = qmul(rotation(p, 8), [-x, -y, -z, w]);
    near(local.gap, p.gap);
    for (const [d, chain] of p.joints.entries()) {
      for (const [j, pivot] of chain.entries()) {
        const expected = add(arm.wrist, turn(map, sub(local.joints[d][j], local.joints[5][0])));
        near(norm(sub(pivot, expected)), 0, 2e-7);
      }
    }
    // A standing cursor, projected into a half-width phone viewport.
    const box = A.scene(p, 'cut', 44, S.Body.initialView(), false, 162, 528, 32, 184, 0);
    for (const v of [[0, 1.69, 0], [0, 0, 0], ...p.joints.flat()]) {
      const [x, y] = box.projection.project(v);
      assert.ok(x > 0 && x < 162 && y > 32 && y < 528 - 184, key + ' ' + x + ',' + y);
    }
  }
}
assert.throws(() => A.frame([], { lift: NaN }), RangeError);
const full = S.Body.anatomy(),
  bones = full.layers[2],
  weightsFull = T.bind(bones);
const checked = new Set();
for (let i = 0; i < bones.count; i++) {
  const key = full.byId[bones.vertices[i * 12 + 10] & 4095]?.key,
    part = m.ranges.get(key);
  if (part?.type !== 3) continue;
  assert.equal(weightsFull[8 * i], m.weights[part.first * 8], key);
  assert.equal(weightsFull[8 * i + 4], 255, key);
  checked.add(key);
}
assert.equal(checked.size, 29);

const handOpen = open.target(open.sample(open.peak));
const handClosed = fist.target(fist.sample(fist.peak));
// A regression bound on additional edge length, not a material property.
// Check the playback LOD too, where the first part ID is a different ear.
function edgeStrain(layer, out) {
  const { indices: f, vertices: v } = layer;
  function length(a, i, j) {
    const x = a[i] - a[j],
      y = a[i + 1] - a[j + 1],
      z = a[i + 2] - a[j + 2];
    return Math.sqrt(x * x + y * y + z * z);
  }
  let max = 0;
  for (let k = 0; k < f.length; k++) {
    const i = f[k] * 12,
      j = f[k % 3 === 2 ? k - 2 : k + 1] * 12;
    if (v[i] > -0.04 || v[i + 1] < 0.94 || v[i + 1] > 1.52) continue;
    max = Math.max(max, length(out, i, j) - length(v, i, j));
  }
  return max;
}
for (const preview of [false, true]) {
  const atlas = S.Body.anatomy(preview),
    skin = atlas.layers[0],
    rest = skin.vertices.slice();
  assert.ok(A.exterior(skin));
  assert.ok(atlas.layers.slice(1).every((l) => !A.exterior(l)));
  const weights = T.bind(skin),
    saved = weights.slice();
  const p = A.frame(handOpen),
    q = A.frame(handClosed),
    a = A.surface(skin, p);
  const posed = a.vertices.slice();
  assert.equal(A.surface(skin, q), a);
  assert.deepEqual(a.vertices, posed);
  assert.notEqual(a.vertices, skin.vertices);
  const before = T.deform(skin, p).vertices.slice();
  // Neither the opposite arm nor the right thigh can borrow the right
  // shoulder's rotation, even on a skin bound for sitting and walking.
  for (let j = 0; j < before.length; j += 12) {
    if (rest[j] > -0.04 || rest[j + 1] < 0.675)
      near(norm(sub(before.slice(j, j + 3), rest.slice(j, j + 3))), 0, 1e-6);
  }
  assert.notDeepEqual(T.deform(skin, q).vertices, before);
  for (const params of armCases) {
    const pose = A.frame(handOpen, params);
    const out = T.deform(skin, pose).vertices;
    assert.ok(out.every(Number.isFinite));
    const max = edgeStrain(skin, out);
    assert.ok(max < (preview ? 0.046 : 0.037), 'skin LOD ' + preview + ' stretch ' + max);
  }
  const recovered = T.deform(skin, p);
  assert.deepEqual(recovered.vertices, before);
  assert.deepEqual(skin.vertices, rest);
  assert.deepEqual(T.bind(skin), saved);
}
