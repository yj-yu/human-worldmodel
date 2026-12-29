'use strict';
const assert = require('node:assert/strict');
const summary = require('../tools/atlas/airway_joint.json');
for (const key of 'math atlas_data atlas_details skin_model atlas_renderer breath_data lung_model airway_data airway_distal_data airway_routes airway_joint airway_travel airway_shell airway_raster airway_probe airway_flow airway_material airway_shaders airway_gl'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + key + '.js');
const S = globalThis.HWMStudio,
  T = S.AirwayTravel,
  L = S.Lung,
  R = S.AirwayRoutes,
  P = S.AirwayProbe,
  F = S.AirwayFlow;
const close = (x, y, t = 1e-8) => assert(Math.abs(x - y) < t, [x, y].join(' vs '));
const xyz = (a, b, t) => a.forEach((v, i) => close(v, b[i], t));
const dot = (a, b) => a.reduce((r, x, i) => r + x * b[i], 0);
const distance = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
const radii = F.limits();
assert.deepEqual([Math.min(...radii), Math.max(...radii)], summary.offsetRadiiMM);
assert.equal(S.AirwayJoint.source, summary.source);
assert(S.AirwayRaster.near < 0.25 * Math.min(...radii));
function closed({ v, faces: f, count, join }, stats) {
  assert.equal(v.length, count * 8);
  assert(v.every(Number.isFinite));
  assert.equal(f.length, 3 * stats.triangles);
  assert(join > 0 && join < f.length);
  assert(f.every((i) => i < count));
  assert.equal(new Set(f).size, stats.vertices);
  assert.equal(stats.vertices - f.length / 2 + stats.triangles, 2);
  const edges = new Set();
  for (let i = 0; i < f.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = f[i + j],
        b = f[i + ((j + 1) % 3)];
      const code = count * a + b;
      if (a === b || edges.has(code)) assert.fail('collapsed or repeated half-edge');
      if (!edges.delete(count * b + a)) edges.add(code);
    }
  }
  assert.equal(edges.size, 0);
}
function directions(graph, cal, base, large) {
  const { tree, paths, fork, byLobe } = graph;
  assert.deepEqual(
    byLobe.map((list) => list.length),
    [21, 8, 22, 20, 20],
  );
  assert.equal(fork.id, 46);
  const link = graph.junction(graph.choose(), 0);
  assert.equal(link.at, fork);
  assert.equal(link.branches.length, 2);
  assert.equal(link.branches.filter((a) => a.on).length, 1);
  assert.equal(graph.shared(...link.branches.map((a) => a.route)), fork);
  const { nodes } = tree;
  const seen = new Set();
  for (const p of paths) {
    assert.equal(graph.choose(p.tip), p);
    assert.equal(graph.choose(0, -1, p), p);
    assert.equal(graph.junction(p, p.end), null);
    const frames = T.frames(p);
    const vector = F.seed(p.id + 130);
    for (let i = 0; i < p.stops.length; i++) {
      const node = p.stops[i],
        last = i === p.stops.length - 1;
      const a = frames[i];
      close(dot(a.right, a.front), 0);
      close(Math.hypot(...a.front), 1);
      close(Math.hypot(...a.right), 1);
      assert.equal(graph.through[node.id].length, node.branchCount);
      if (last) continue;
      assert(dot(a.right, frames[i + 1].right) > 0);
      const d = 0.5 * (node.distance + p.stops[i + 1].distance);
      const q = T.station(p, d);
      assert.equal(q.i, i);
      close(q.t, 0.5);
      const mark = F.position(p, { k: i, t: 0.5 }, vector);
      assert(distance(mark, q.point) <= 0.72 * Math.max(radii[node.id], radii[q.edge.id]) + 1e-7);
      seen.add(q.edge.id);
    }
    const cam = T.camera(p, p.end + 1, large, 1.91, -0.42);
    assert.equal(cam.at.node.id, p.tip);
    close(dot(cam.front, cam.right), 0);
    close(dot(cam.front, cam.up), 0);
    close(Math.hypot(...cam.up), 1);
    close(T.camera(p, -10, base).d, 0);
  }
  assert.equal(seen.size, nodes.length - 1);
  const field = new Float64Array(4),
    frame = L.frame(cal, 2100);
  for (const v of nodes) {
    const p = [v.x, v.y - S.AirwayJoint.y, v.z];
    const q = T.deform(p, large);
    xyz(T.unwarp(q, large), p);
    L.field(cal.a, v.x, v.y, v.z, field);
    const ref = L.point(v.x, v.y, v.z, field, 0, frame, []);
    ref[1] -= S.AirwayJoint.y;
    xyz(q, ref);
  }
}
function render(graph, surface, base, large) {
  const raster = S.AirwayRaster.raster(surface),
    exam = P.examiner(surface);
  const w = 101,
    h = 67,
    f = 42;
  for (const [k, d] of [0, 23, 64, 83, 90, 104, 128, 165, 236, 330].entries()) {
    const path = graph.choose(0, k % 5);
    const cam = T.camera(path, d, k % 2 ? large : base, k === 9 ? Math.PI : 0);
    const shot = raster.draw(cam, w, h, f);
    assert(shot.depth.every((z) => z > 0 && Number.isFinite(z)));
    for (let j = 1; j < h; j += 13)
      for (let i = 2; i < w; i += 16) {
        const x = (i - 50) / f,
          y = (33 - j) / f;
        const p = P.ray(cam, x, y);
        const hit = exam.hit(cam, p);
        assert(hit);
        const point = P.project(cam, hit);
        close(point.x, x);
        close(point.y, -y);
        close(hit.range, point.d);
        close(Math.hypot(1, x, y) / shot.depth[j * w + i], hit.range, 0.003);
        assert.equal(hit.patch, shot.g[(j * w + i) * 5 + 4] > 1.5);
      }
    const pin = P.ray(cam, 0.15, -0.13);
    const hit = exam.hit(cam, pin);
    assert(exam.visible(cam, P.project(cam, hit)));
    const second = exam.hit(cam, P.ray(cam, -0.28, 0.32));
    assert(P.span(hit, second, large) >= P.span(hit, second, base) - 1e-6);
    assert(!exam.visible(cam, { x: 0.15, y: 0.13, z: 200 }));
  }
  const cam = T.camera(graph.choose(), 82, large);
  const shot = raster.draw(cam, w, h, f);
  const colors = [0, 1, 2].map((mode) =>
    S.AirwayMaterial.shade(shot, new Uint8ClampedArray(w * h * 4), mode),
  );
  assert.notDeepEqual(colors[0], colors[1]);
  assert.notDeepEqual(colors[0], colors[2]);
  const spray = F.spray(graph);
  const sample = { volume: 1.12, flow: 5.8 };
  const a = spray.create(cam, sample, w, h, f).slice();
  assert(a.length > 0 && a.every(Number.isFinite));
  spray.create(cam, { volume: 0, flow: -2 }, w, h, f);
  assert.deepEqual(spray.create(cam, sample, w, h, f), a);
  const before = colors[0].slice();
  F.composite(shot, colors[0], a);
  assert.notDeepEqual(colors[0], before);
  // All behind-wall, no glow can leak through.
  F.composite(shot, colors[1], [50, 30, 500, 20, 1]);
  assert.deepEqual(S.AirwayMaterial.shade(shot, new Uint8ClampedArray(w * h * 4), 1), colors[1]);
}
for (const low of [true, false]) {
  const model = L.model(low),
    cal = model.setup('free');
  const originals = model.meshes.slice(5, 7).map((m) => m.batch.geometry.positions.slice());
  const surface = S.AirwayShell.surface(model);
  assert.equal(surface.full, !low);
  closed(surface, low ? summary.base : summary.batch);
  const base = T.stretch(cal, 0),
    large = T.stretch(cal, 2100);
  const graph = T.graph(R.prepare(cal));
  assert.throws(() => T.graph(R.prepare(cal, true)), /inside-tested/);
  directions(graph, cal, base, large);
  render(graph, surface, base, large);
  originals.forEach((copy, i) => assert.deepEqual(copy, model.meshes[5 + i].batch.geometry.positions));
}
console.log('91 paths and two walls verified');
