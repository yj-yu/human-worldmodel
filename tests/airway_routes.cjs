'use strict';
const assert = require('node:assert/strict');
const meta = require('../tools/atlas/airway_check.json');
for (const key of 'math atlas_data atlas_details skin_model atlas_renderer world_data body lv_data lv lv_render breath_data lung_model lung_surface lung_render airway_data airway_distal_data airway_routes expiration_data expiration_model expiration_tracers expiration_scene'.split(
  ' ',
)) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + key + '.js');
}
const S = globalThis.HWMStudio,
  R = S.AirwayRoutes,
  L = S.Lung,
  M = S.ExpirationModel,
  C = S.ExpirationScene;
const near = (a, b, eps = 1e-9) => assert(Math.abs(a - b) < eps, [a, b].join(' vs '));
const scenario = M.run(S.ExpirationData.profiles[3]);
const course = C.initial(),
  f0 = C.frame(scenario, 0),
  f6 = C.frame(scenario, 6);
near(f0.volume, C.maximum);
near(f6.volume, 0);
assert(f0.volume <= L.LIMIT);
const record = require('../tools/atlas/airway_distal_check.json');
for (const low of [true, false])
  for (const fine of [false, true]) {
    const cal = L.model(low).setup('free'),
      tree = R.prepare(cal, fine),
      { nodes, paths } = tree;
    assert.equal(nodes.length, fine ? 12170 : meta.nodes);
    assert.equal(paths.length, fine ? 4966 : meta.terminals);
    const first = nodes[0];
    assert.equal(first.branchCount, paths.length);
    near(first.weight, 1);
    assert.equal(first.mask, 31);
    const sum = nodes.map(() => 0),
      counts = nodes.map(() => 0);
    for (const a of nodes.slice(1)) {
      const b = nodes[a.up];
      assert(b.id < a.id);
      assert(a.distance > b.distance && a.cost > b.cost);
      sum[b.id] += a.weight;
      counts[b.id] += a.branchCount;
    }
    for (const a of nodes) {
      if (a.lobe < 0) {
        near(sum[a.id], a.weight);
        assert.equal(counts[a.id], a.branchCount);
      } else assert.equal(sum[a.id], 0);
    }
    for (let l = 0; l < 5; l++) {
      const tips = paths.map((p) => p.tip).filter((t) => t.lobe === l);
      assert.equal(tips.length, fine ? record[l].tips : S.AirwayData.counts[l]);
      assert.equal(record[l].startsAtReferenceTips, meta.byLobe[l]);
      assert.equal(record[l].segments, S.AirwayDistalData.sizes[l]);
      assert.equal(record[l].boundaryCrossings, 0);
      assert(record[l].largestAngle < 90);
      near(
        tips.reduce((v, a) => v + a.weight, 0),
        cal.shares[l],
      );
      assert(tips.every((t) => Math.sign(t.x) === (l < 3 ? -1 : 1)));
    }
    for (const p of paths) {
      assert.deepEqual([0, ...R.branch(tree, p.tip.id).reverse()], p.ids);
      for (const fraction of [0, 0.05, 0.4, 0.56, 0.73, 1]) {
        const d = fraction * p.tip.cost,
          { a, b, t } = R.locate(nodes, p.ids, d);
        assert.equal(nodes[b].up, a);
        near(nodes[a].cost * (1 - t) + nodes[b].cost * t, d);
      }
    }
    function render(t, active = -1) {
      const state = C.frame(scenario, t);
      const result = [];
      R.markers(tree, state.sample.volume, active, (path, v, u, i) =>
        result.push([i, path.tip.id, path.tip.lobe, v, u.k, u.t]),
      );
      return result;
    }
    const before = render(0.216),
      after = render(0.217);
    assert(before.length > 200 && before.length < (fine ? 2600 : 500), String(before.length));
    assert.deepEqual(before, render(0.216));
    assert.deepEqual(
      render(0.216, 3),
      before.filter((v) => v[2] === 3),
    );
    let shared = 0;
    for (const [key, id, , v] of before) {
      const same = after.find((z) => z[0] === key);
      if (same) {
        shared++;
        assert.equal(id, same[1]);
        assert(v > same[3]);
      }
    }
    assert(shared > before.length * 0.95);
    for (const t of [0.01, 0.26, 1.4, 5.9]) {
      const { volume } = C.frame(scenario, t),
        { state, extent } = C.settings(course, volume);
      const cam = S.LVRenderer.camera({ ...course, pitch: t * 0.1, yaw: t, roll: 0 }, 913, 682, extent);
      const p = R.project(tree, cal, volume, cam, state.origin);
      const frame = L.frame(cal, volume);
      for (const a of nodes.filter((v) => v.id % 9 === 0)) {
        const point = [],
          field = [];
        L.field(cal.a, a.x, a.y, a.z, field);
        L.point(a.x, a.y, a.z, field, 0, frame, point);
        const pos = cam.project(...point.map((v, i) => v - state.origin[i]));
        pos.forEach((v, j) => near(v, p[3 * a.id + j], 1e-4));
        if (a.lobe >= 0 && a.id % 7 === 0) assert(R.nearest(tree, p, pos[0], pos[1], 0.01, a.lobe));
      }
    }
  }
console.log('All five lobes, both resolutions, registered projections and conservative tracer paths passed');
