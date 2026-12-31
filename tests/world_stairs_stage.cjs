'use strict';
// Resolve the packed world and the full native anatomy as the standalone
// build does. These geometry tests don't require a display or network.
const assert = require('node:assert/strict');
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
const S = (globalThis.HWMStudio = {});
for (const f of 'math world_data atlas_data atlas_details skin_model atlas_renderer gait_data gait_rig reach_weights reach reach_props motion_jaw reach_bind reach_rig body body_finish breath_data lung_model thorax achilles_mesh muscle_oxygen muscle_oxygen_mesh exercise_step_mask cooldown_kit cooldown_hardware cooldown_gear stairs_data stairs_rig stairs_stage stairs_knee effort_viewport stairs_scene'.split(
  ' ',
))
  require(root + f + '.js');
const T = S.StairsStage,
  N = S.StairsKnee,
  R = S.StairsRig,
  G = S.GaitRig.skeleton;
const dist = (a, b) => G.norm(G.sub(a, b));
const m = N.mesh();
assert.equal(m, N.mesh());
assert.equal(Object.keys(m.names).length, 44);
assert.deepEqual(
  m.layers.map((p) => p.triangles),
  [0, 76704, 99424, 0, 0, 0, 0, 126184],
);
for (const layer of m.layers) {
  assert.ok(layer.vertices.every(Number.isFinite));
  assert.ok(layer.indices.every((i) => i < layer.count));
  for (let j = 0; j < layer.count * 8; j += 8) {
    const w = layer.weights;
    assert.equal(w[j + 4] + w[j + 5] + w[j + 6], 255);
  }
}
const boneMap = { 3365: 3, 3387: 4, 3366: 4, 3381: 15 };
const { vertices, weights, count } = m.layers[2];
for (let i = 0; i < count; i++) {
  const key = m.names[vertices[12 * i + 10] & 4095];
  assert.equal(weights[8 * i], boneMap[key]);
  assert.equal(weights[8 * i + 4], 255);
}
const labels = [3365, 3366, 3381, 3387, 1433, 1442, 2170, 2171];
for (const dir of ['up', 'down'])
  for (const mode of ['flight', 'loop']) {
    const g = R.reference(dir, 162, mode);
    const clock = R.time(g, mode === 'flight' ? 2.675 : 1.725);
    const pose = R.frame(g, clock);
    const p = N.prepare(pose);
    const q = T.wear(g, pose, dir === 'up', mode === 'flight', dir === 'down');
    assert.deepEqual(q.bones.slice(0, pose.bones.length), pose.bones);
    assert.equal(T.rig.joints * 8, q.bones.length);
    const anatomy = { find: (key) => S.Body.anatomy().ranges.get(key) };
    const ventricle = anatomy.find('FJ2428');
    assert.match(ventricle.name, /ventricle/);
    const at = (mode, breath) =>
      S.StairsScene.anchors(
        q,
        (_, en) => en,
        mode,
        { hr: 120, breath, tidal: 1400, breaths: 20 },
        anatomy,
      )[0][0];
    for (const breath of [0, 0.25, 0.65]) {
      const center = S.Thorax.center(ventricle, S.Thorax.frame(breath, 1400));
      const target = S.ReachRig.anchor(ventricle, q, center);
      assert.ok(dist(target, at('body', breath)) < 1e-8);
      assert.ok(dist(target, at('chest', breath)) < 1e-8);
    }
    assert.ok(dist(at('chest', 0), at('chest', 0.25)) > 0.002);
    assert.deepEqual(p.bones.slice(0, 17 * 8), pose.bones.slice(0, 17 * 8));
    assert.equal(q.props, T.mesh(g, dir === 'up', mode === 'flight', dir === 'down'));
    const { pivot, from, to } = N.arc(p);
    const unit = (x) => G.unit(G.sub(x, pivot));
    const angle = (Math.acos(G.dot(unit(from), unit(to))) * 180) / Math.PI;
    assert.ok(Math.abs(angle - pose.legs[0].flex) < 1e-6);
    for (const key of labels) assert.ok(m.anchor(key, p).every(Number.isFinite));
    for (const part of [1, 2, 7]) {
      const item = N.rig.deform(m.layers[part], p);
      assert.ok(item.vertices.every(Number.isFinite));
    }
    const { props } = q;
    assert.ok(props.vertices.every(Number.isFinite) && props.triangles > 20000);
    const shaded = T.rig.deform(props, q);
    let dark = 0;
    const levels = new Set();
    for (const k of props.treads) {
      const y = props.vertices[k + 1],
        z = props.vertices[k + 2];
      levels.add(Math.round(y * 1e3));
      // Either side of a step at an exact mesh boundary is valid.
      assert.ok([-1, 1].some((sign) => Math.abs(R.surface(g, z + sign * 1e-6) - y) < 1e-6));
      const actual = shaded.vertices.subarray(k, k + 3);
      const world = G.add(props.vertices.subarray(k, k + 3), q.offset);
      assert.ok(dist(actual, world) < 1e-6);
      dark += Number(shaded.vertices[k + 9] < props.vertices[k + 9]);
    }
    assert.ok(dark > 5);
    assert.equal(levels.size, T.schedule(g).length);
    if (!g.loop) assert.equal(levels.size, 5);
    for (const view of S.StairsScene.modes) {
      const v = S.StairsScene.start(view);
      const w = 360,
        h = 340;
      const f = S.Body.frame(S.StairsScene.center(v, w, h, N.prepare(pose)), w, h);
      const key =
        view === 'body'
          ? p.root
          : view === 'feet'
            ? p.markers[0].ankle
            : view === 'chest'
              ? G.point(p.bones.subarray(8, 16), [0, 1.2, 0])
              : m.anchor(3381, p);
      const [x, y] = f.project(key);
      assert.ok(x > 0 && x < w && y > 0 && y < h, view);
    }
  }
console.log('Checked 44 registered surfaces and two-way tread geometry.');
