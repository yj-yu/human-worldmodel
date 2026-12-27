'use strict';
const assert = require('node:assert/strict');
globalThis.HWMStudio = {};
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const k of ['sweat_budget', 'scapula_data', 'thermal_network']) require(root + k + '.js');
const { SweatBudget: W, ThermalNetwork: T, ScapulaData: record } = HWMStudio;
function near(x, y) {
  assert.ok(Math.abs(x - y) < 1e-8, x + ' vs ' + y);
}
const all = (x) => Float64Array.from({ length: 17 }, () => x);
const area = all(0.1);
function specimen(power, cap) {
  return {
    sweatDemand: all(power),
    sweatCapacity: all(cap),
    evaporation: all(0.06 * cap + 0.94 * Math.min(power, cap)),
    respiratoryVapor: 8,
  };
}
const state = specimen(40.3, 20.15),
  x = W.minute(state, area);
near(x.liquid, 17);
near(x.sweat, 8.5);
near(x.demand[3], 1);
near(x.capacity[3], 0.5);
near(x.effective[3], 0.5);
near(x.skin, 8.5);
near(x.reference, 8.5 + 0.06 * 8.5 + 8 / 40.3);
const nil = W.minute(specimen(0, 20.15), area);
near(nil.skin, 0.06 * 8.5);
near(nil.liquid, 0);
near(nil.sweat, 0);
for (const q of [
  null,
  {},
  specimen(1, -1),
  specimen(0, 0),
  specimen(-1, 2),
  specimen(Infinity, 30),
  { ...state, condensation: true },
  { ...state, respiratoryVapor: NaN },
]) {
  assert.equal(W.minute(q, area), null);
}
const list = W.timeline({ points: [{}, specimen(0, 20.15), ...Array(5).fill(state), null, state], area });
assert.equal(list.length, 7);
near(list[6].total.liquid, 85);
near(list[6].total.sweat, 42.5);
assert.equal(W.windowMean(list, 4, 3), null);
assert.equal(W.windowMean(list, 7, 3), null);
assert.equal(W.windowMean(list, 6, 17), null);
near(W.windowMean(list, 5, 3).demand, 0.8);
near(W.windowMean(list, 6, 3).effective, 0.5);
const ref = record.visits.patch[0];
const prediction = W.estimate(ref[1]);
near(prediction[0], ref[2]);
near(prediction[1], ref[3]);
assert.deepEqual(W.estimate(0, [0, 3, 1, 2]), [0, 0]);
assert.deepEqual(W.estimate(3, [0, 2, 4, 5], [0.5, 2]), [4.5, 7]);
assert.equal(W.estimate(1, ref, [-1, 2]), null);
near(W.estimate(ref[1] + 1, ref, record.slopes)[1], ref[3] + record.slopes[1]);
assert.equal(W.estimate(-1), null);
assert.equal(W.estimate(Infinity), null);
const env = T.create();
let limited = 0;
for (let t = 0; t < 35; t++) {
  const q = W.minute(env.step({ tdb: 33, tr: 33, rh: 85, par: 5, clo: 0.6, v: 0.2 }), env.area);
  assert.ok(q && q.liquid >= q.sweat);
  if (q.liquid > q.sweat) limited++;
  near(q.skin, 0.94 * q.sweat + q.diffusion);
}
assert.ok(limited > 0);
// The cutaway retains the genuine atlas duct, bore and blind end at both
// resolutions. The replay animation may change pixels, never the heat field.
for (const m of [
  'math',
  'atlas_data',
  'atlas_details',
  'skin_model',
  'eccrine',
  'atlas_renderer',
  'world_data',
  'body',
])
  require(root + m + '.js');
HWMStudio.WorldView = {};
require(root + 'patch_study.js');
const { Skin, Eccrine: E, PatchStudy } = HWMStudio;
for (const coarse of [false, true]) {
  const gland = Skin.buildEccrineBlock(coarse);
  assert.deepEqual(
    [...gland.keys()],
    E.parts.map((id) => 'skin-' + id),
  );
  const atlas = Skin.buildSkinModel(0, coarse).get('skin-sweat').geometry;
  for (const { geometry: g } of gland.values()) {
    assert.equal(g.fibers.length * 3, g.positions.length * 4);
    assert.ok(g.normals.every(Number.isFinite));
    assert.ok(g.indices.every((i) => i * 3 < g.positions.length));
  }
  const duct = gland.get('skin-sweat').geometry;
  assert.deepEqual(duct.positions, atlas.positions.subarray(0, duct.positions.length));
  assert.deepEqual(duct.indices, atlas.indices.subarray(0, duct.indices.length));
  const last = duct.fibers.filter((x, i) => i % 4 === 2).reduce((m, a) => Math.max(m, a));
  assert.ok(last > 6.85 && last < 7);
  const outlet = [0, 0, 0];
  let count = 0;
  for (let i = 0; i < duct.fibers.length / 4; i++) {
    if (duct.fibers[4 * i + 2] !== last) continue;
    for (let j = 0; j < 3; j++) outlet[j] += duct.positions[i * 3 + j] * 1000;
    count++;
  }
  near(outlet[0] / count, 0.47);
  near(outlet[2] / count, 0.375);
  assert.ok(Math.abs(outlet[1] / count - 1.241) < 0.0002);
  const top = gland.get('skin-epidermis').geometry.positions;
  const base = gland.get('skin-dermis').geometry.positions;
  assert.ok(top.every(Number.isFinite) && base.every(Number.isFinite));
}
const n = E.plate(E.initial(), 264, 224);
assert.ok(n.ids.length > 700);
const v1 = new Uint8ClampedArray(n.rgba.length);
const v2 = v1.slice();
E.animate(n, v1, 0, 0.38, 2);
assert.deepEqual(v1, n.rgba);
E.animate(n, v1, 0.48, 0.38, 0);
E.animate(n, v2, 0.48, 0.38, 0.75);
assert.ok(v1.reduce((a, value, i) => a + Number(value !== v2[i]), 0) > 460);
for (const layer of [0, 1, 2]) {
  const view = { ...E.initial(), layer, yaw: -0.38 };
  const plate = E.plate(view, 208, 203, true);
  const tissues = new Set();
  plate.face.forEach((id, i) => {
    if (plate.depth[i] > -10) tissues.add(id >>> 24);
  });
  assert.ok(tissues.has(6));
  assert.equal(tissues.has(0), layer === 0);
  assert.equal(tissues.has(3), layer < 2);
  const [x, y] = plate.cam.project([0.47, 1.241, 0.375]);
  assert.ok(x > 0 && x < 208 && y > 0 && y < 203);
}
const [left, right] = PatchStudy.locations();
for (const [k, p] of [left, right].entries()) {
  const extent = (i) => Math.max(...p.rim.map((v) => v[i])) - Math.min(...p.rim.map((v) => v[i]));
  near(extent(0), k ? 0.09 : 0.05);
  near(extent(1), k ? 0.09 : 0.055);
  assert.ok(p.rim.every(([x, y, z]) => (k ? x < 0 : x > 0) && y > 1.2 && z < -0.05 && z > -0.15));
  assert.ok(new Set(p.rim.map((a) => a[2])).size > 20);
}
