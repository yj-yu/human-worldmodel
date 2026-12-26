'use strict';
// CPU-only checks of the meshes actually passed to WebGL. Ray-test
// at most 38 cm apart, including both ends of every walkable edge.
const assert = require('node:assert/strict');
for (const mod of 'math home_sun han_data han_parks han_route han_geometry han_camera han_relief han_district han_city han_bridges han_green han_signs han_pavilions han_garden han_lights han_motion han_shaders han_render'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + mod + '.js');
const { HanParks: P, HanRoute: R, HanCamera: C } = globalThis.HWMStudio;
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, [a, b].join(' vs '));
for (const key of ['nodeul', 'seonyudo']) {
  const g = P.create(key),
    { edges } = g;
  const S = globalThis.HWMStudio,
    H = S.HanGeo,
    m = H.writer(),
    d = H.writer(),
    green = S.HanGreen.create(g);
  const traffic = [],
    sources = [];
  function scene(key, fn) {
    fn();
    sources.push([m.count(), key]);
  }
  scene('land', () => S.HanCity.terrain(m, g));
  scene('path', () => S.HanCity.paths(m, g));
  scene('bridge', () => S.HanBridges.draw(m, g, traffic));
  scene('district', () => S.HanDistrict.structures(m, g, traffic));
  scene('rooms', () => S.HanPavilions.draw(m, d, g, green));
  scene('garden', () => S.HanGarden.draw(m, d, g, green));
  scene('forest', () => green.grow(m, d));
  const { vertices: vs, indices: ii } = m.finish();
  const samples = [],
    grid = new Map();
  const index = (x, z) => Math.floor(x / 4) * 65536 + Math.floor(z / 4);
  for (const edge of edges) {
    for (let it = 0, n = Math.ceil(edge.length / 0.38); it <= n; it++) {
      const p = P.mix(edge.a.p, edge.b.p, it / n),
        id = index(p[0], p[2]);
      const row = { x: p[0], h: p[1], z: p[2], way: edge.way, base: -100 };
      if (!grid.has(id)) grid.set(id, []);
      grid.get(id).push(row);
      samples.push(row);
    }
  }
  for (let k = 0; k < ii.length; k += 3) {
    const i = 12 * ii[k],
      j = 12 * ii[k + 1],
      t = 12 * ii[k + 2];
    const mat = vs[i + 9];
    if (mat === H.M.leaf) continue;
    const a = vs[i],
      b = vs[i + 2],
      c = vs[j],
      d = vs[j + 2],
      e = vs[t],
      f = vs[t + 2];
    const dx = c - a,
      dz = d - b,
      ex = e - a,
      ez = f - b,
      det = dx * ez - ex * dz;
    if (Math.abs(det) < 1e-7) continue;
    const minX = Math.floor(Math.min(a, c, e) / 4),
      maxX = Math.floor(Math.max(a, c, e) / 4);
    const minZ = Math.floor(Math.min(b, d, f) / 4),
      maxZ = Math.floor(Math.max(b, d, f) / 4);
    for (let x = minX; x <= maxX; x++)
      for (let z = minZ; z <= maxZ; z++) {
        const nearby = grid.get(x * 65536 + z);
        if (!nearby) continue;
        for (const p of nearby) {
          const u = ((p.x - a) * ez - (p.z - b) * ex) / det,
            v = ((p.z - b) * dx - (p.x - a) * dz) / det;
          if (u >= -0.0001 && v >= -0.0001 && u + v <= 1.0001) {
            const top = vs[i + 1] * (1 - u - v) + vs[j + 1] * u + vs[t + 1] * v - p.h;
            if (top <= 2.03 && top > p.base) {
              p.base = top;
              p.source = sources.find((s) => s[0] > ii[k])[1] + '/' + mat;
            }
          }
        }
      }
  }

  assert.ok(samples.length > 10000);
  const bad = samples.filter((p) => p.base < 0.07 || p.base > 0.21);
  assert.deepEqual(bad.slice(0, 4), []);
  const field = S.HanLights.ground(g, green, traffic);
  assert.equal(field.length, 4 * S.HanLights.size ** 2);
  assert.ok(field.includes(255));
  const lod = H.distant({ vertices: vs, indices: ii });
  assert.ok(lod.length > 0 && lod.length < ii.length * 0.82 && lod.every((i) => i < vs.length / 12));
  for (const { vertices, indices } of [
    { vertices: vs, indices: ii },
    d.finish(),
    green.distant.finish(),
    S.HanCity.relief(g),
    S.HanCity.context(g),
    ...['bus', 'car', 'train'].map(S.HanMotion.vehicle),
    S.HanMotion.pedestrian(2),
  ]) {
    assert.ok(vertices.length && indices.length);
    assert.equal((vertices.length % 12) + (indices.length % 3), 0);
    assert.ok(vertices.every(Number.isFinite));
    assert.ok(indices.every((i) => i < vertices.length / 12));
  }
  for (const { rows, t } of S.HanMotion.fleet(g, traffic)) {
    assert.ok(rows.length && t.length > 600);
    for (const { center } of rows) {
      const [p, yaw] = t.at(center % t.length);
      assert.ok([...p, yaw].every(Number.isFinite));
    }
  }
  for (const q of [
    g.outline,
    ...g.banks,
    ...g.data.far.map((b) => P.pairs(b, 1)),
    ...g.wood.map(g.way),
    ...g.lawns.map(g.way),
    ...g.structures.map(g.way),
    ...g.data.city.map((b) => P.pairs(b.slice(2), 1)),
    ...S.HanDistrict.data(g).fields.map((q) => q.line),
    ...S.HanDistrict.data(g).towers.map((q) => q.line),
    ...S.HanDistrict.data(g).docks,
  ]) {
    const p = P.polygon(q);
    const order = H.ears(p);
    let a = 0;
    for (let i = 0; i < order.length; i += 3) a += Math.abs(H.area(order.slice(i, i + 3).map((j) => p[j])));
    near(Math.abs(H.area(p)), a);
  }
  if (!g.nodeul) {
    // The tanks cut actual holes through all of the grass layers.
    // Recover their removed area from the packed float mesh.
    const cap = H.writer();
    S.HanGarden.surface(cap, g.outline, 9.89, 0x00ff00, H.M.grass);
    const { vertices, indices } = cap.finish();
    let area = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const tri = [0, 1, 2].map((k) => [vertices[12 * indices[i + k]], vertices[12 * indices[i + k] + 2]]);
      area += Math.abs(H.area(tri));
    }
    const pits = S.HanGarden.pits.reduce((a, [x, z, u, v]) => a + (u - x) * (v - z), 0);
    near(area + pits, Math.abs(H.area(g.outline)), 0.35);
  }
  const route = R.circuit(g);
  for (const map of [false, true])
    for (const size of [
      [375, 812],
      [1417, 769],
    ]) {
      const view = C.optic(g, C.initial(g), R.pose(route, 0), ...size, map, [0.07, -0.05]);
      let matches = 0;
      for (const edge of edges) {
        const q = R.point(edge, 0.425);
        const pt = view.project(q.p);
        if (!pt) continue;
        const [x, z] = view.ground(pt[0], pt[1], q.p[1]);
        near(Math.hypot(q.p[0] - x, q.p[2] - z), 0, 0.05);
        const pick = C.closest(g, view, pt[0], pt[1], 0.001);
        assert.ok(pick);
        if (pick.edge !== edge) continue;
        near(pick.u, q.u, 0.00003);
        matches++;
      }
      assert.ok(matches > 0.95 * g.edges.length);
    }
}
