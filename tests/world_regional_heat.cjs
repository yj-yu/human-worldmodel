'use strict';
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body gait_data walkway_motion gait_rig achilles_data achilles achilles_mesh reach_props reach_bind hand_data hand_signals hand_mesh reach_rig hand_body pedal_data pedal_model pedal_props pedal_rig muscle_oxygen_data muscle_oxygen muscle_oxygen_mesh dynamics thermal_network regional_heat_data regional_heat thermal_mesh world_stride'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio,
  { RegionalHeat: H, Body: B } = S;
const near = (x, y, tol = 1e-7) => assert.ok(Math.abs(x - y) < tol, x + ' vs ' + y);

const M = S.ThermalMesh,
  D = S.Dynamics,
  R = S.GaitRig;
const run = D.plan(
  {},
  [
    D.makeEvent('walk', 30, { amount: 5.5 }),
    D.makeEvent('ergometer', 70, { amount: 150, rpm: 90, duration: 12 }),
  ],
  360,
);
const skin = B.anatomy().layers[0];
for (let minute of [38, 76])
  for (let phase of [0, 27, 52, 75]) {
    const sample = S.WorldStride.sample(run, minute),
      pose = S.ReachRig.walk(S.WorldStride.makePose(sample, phase));
    const points = S.ReachRig.deform(skin, pose, 0, 0).vertices;
    let errs = M.anchors().map(({ layerVertex }, j) => {
      let a = M.anchor(j === 17 ? 1 : j, pose, j === 17);
      const b = points.subarray(12 * layerVertex, 12 * layerVertex + 3);
      return Math.hypot(...a.map((v, i) => v - b[i]));
    });
    near(Math.max(...errs), 0, 1e-6);
  }
// The blended color code does not change identity. Every point and its
// neighbour fit the two bytes used by WebGL and the CPU rasterizer.
assert.equal(M.anchors().length, 18);
M.anchors().forEach(({ bounds: { center } }, i) => assert.equal(M.tagged(...center), i === 17 ? 3 : i + 2));
for (const coarse of [false, true]) {
  const { layers } = B.anatomy(coarse),
    surface = layers[0],
    arm = R.skinArms(surface);
  const v = surface.vertices,
    counts = Array(17).fill(0);
  let edges = 0;
  for (let i = 0; i < surface.count; i++) {
    const x = v[i * 12],
      y = v[i * 12 + 1],
      z = v[i * 12 + 2];
    const tag = M.tagged(x, y, z),
      k = M.region(x, y, z);
    assert.ok(k >= 0 && k < 17 && tag >> 8 <= 254);
    assert.equal(tag & 255, k + 2);
    if (tag >> 8) edges++;
    counts[k]++;
    if (y < 1.195) assert.equal(k >= 5 && k <= 10, !!arm[i]);
  }
  assert.ok(counts.every((n) => n > 0) && edges > 50);
  const vessels = layers[7],
    a = M.subset(vessels, 3).indices,
    b = M.subset(vessels, 4).indices;
  assert.equal(a.length + b.length, vessels.indices.length);
  for (const [indices, flag] of [
    [a, 1],
    [b, 0],
  ]) {
    assert.ok(indices.length > 0 && indices.length % 3 === 0);
    assert.ok(indices.every((i) => vessels.vertices[12 * i + 6] === flag));
  }
}

const metabolism = Array.from(run.data.glucose);
const normal = H.trace(run);
assert.equal(normal.blocked, null);
assert.equal(normal.points.length, run.n + 1);
const fan = { at: 40, duration: 5, speed: 3, region: 1 };
const local = H.trace(run, { fan }),
  all = H.trace(run, { fan: { ...fan, region: -1 } });
const coverage = H.trace(run, { fan, collar: true });
const c = normal.points,
  l = local.points;
assert.equal(c[30].room.posture, 'sitting');
assert.equal(c[31].room.posture, 'standing');
assert.equal(c[72].room.posture, 'sitting');
assert.equal(l[41].room.fan, 3);
assert.equal(l[45].room.fan, 3);
assert.equal(l[46].room.fan, null);
assert.deepEqual(l.slice(0, 41), c.slice(0, 41));
assert.deepEqual(Array.from(run.data.glucose), metabolism);
near(c[45].room.generated, S.Dynamics.thermalAt(run, 44).generated);
assert.ok(c[45].skin[1] - l[45].skin[1] > 1);
assert.ok(coverage.points[45].skin[1] > l[45].skin[1]);
assert.ok(all.points[45].skin[2] < l[45].skin[2]);
assert.ok(l[45].mean < c[45].mean && c[50].skin[1] > l[50].skin[1]);
for (let i = 1; i < c.length; i++) {
  const p = H.pair(normal, null, 'exchange', i),
    b = p.budget;
  const total = (a) => a.reduce((s, x, j) => s + normal.area[j] * x, 0);
  near(total(p.values[0]) / 1000, b.perfusion);
  near(total(p.values[1]), b.dry + b.evaporation);
  near(b.generated - b.dry - b.evaporation - b.respiration, b.stored);
}
assert.equal(H.pair(normal, null, 'exchange', 0).blocked, 'start');
for (const mode of ['layers', 'vessels']) {
  const first = H.pair(normal, null, mode, 0),
    later = H.pair(normal, null, mode, 70),
    delta = H.pair(normal, null, mode, 70, true);
  delta.values.forEach((row, j) => row.forEach((x, i) => near(x, later.values[j][i] - first.values[j][i])));
}
const comparison = H.pair(normal, local, 'fan', 45);
assert.deepEqual(comparison.values, [c[45].skin, l[45].skin]);
const hot = H.trace(D.plan({}, [run.events[0], D.makeEvent('heat', 55, { amount: 42, humidity: 100 })], 360));
assert.deepEqual(hot.points.slice(0, 56), c.slice(0, 56));
assert.equal(hot.points.length, 56);
assert.equal(H.pair(hot, null, 'layers', 56).blocked, 'vapor');
assert.equal(H.pair(normal, hot, 'fan', 58).values[1], null);
const sleep = H.trace(D.plan({}, [D.makeEvent('asleep', 0)], 360), { clo: 0.9, fat: 25, sex: 'female' });
assert.equal(sleep.points[3].room.posture, 'lying');
assert.notEqual(sleep.basal, normal.basal);

for (const condition of H.fixtures) {
  const measured = H.measured(condition, 'local'),
    study = condition === 'fan';
  assert.equal(measured.series.length, study ? 21 : 31);
  for (const k of [0, 3, 4, 7, 10, 11, 12, 13, 14, 15, 16]) {
    for (const r of measured.series) {
      assert.equal(r.observed[k], null);
      assert.equal(r.model[k], null);
      assert.equal(r.low[k], null);
    }
  }
  const r = measured.series[3];
  assert.equal(r.minute, 45);
  assert.equal(r.observed[5], r.observed[8]);
  assert.equal(r.model[6], r.model[9]);
  assert.equal(r.observed[1], study ? -1.4923 : null);
  if (study) assert.equal(r.model[1], -0.2719);
  const heat = M.material('records', 0, r.observed, 1, null, false).regional;
  assert.equal(heat.blend, false);
  assert.ok(heat.palette.every(Number.isFinite));
}
const bare = H.measured('fan', 'collar').series[3];
assert.equal(bare.model[1], -1.7276);
assert.equal(bare.model.filter(Number.isFinite).length, 1);
assert.throws(() => H.measured('no-record', 'local'), RangeError);
