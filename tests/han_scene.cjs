'use strict';
// CPU-only checks of the meshes actually passed to WebGL. Ray-test
// every 38 cm or less at the centre, 36 cm either side, and at both ends.
const assert = require('node:assert/strict');
for (const mod of 'math home_sun han_data han_parks han_route han_geometry han_camera han_relief han_blocks han_cover han_district han_metro han_shore han_city han_bridges han_green han_signs han_pavilions han_garden han_lights han_motion han_shaders han_render'.split(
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
  const mainMesh = m.finish(),
    fineMesh = d.finish();
  const { vertices: vs, indices: ii } = mainMesh;
  const samples = [],
    grid = new Map();
  const index = (x, z) => Math.floor(x / 4) * 65536 + Math.floor(z / 4);
  for (const edge of edges) {
    const a = edge.a.p,
      b = edge.b.p;
    const side = H.unit([a[2] - b[2], 0, b[0] - a[0]]);
    for (const offset of [-0.36, 0, 0.36])
      for (let it = 0, n = Math.ceil(edge.length / 0.38); it <= n; it++) {
        const p = H.add(P.mix(a, b, it / n), side, offset),
          id = index(p[0], p[2]);
        const row = { x: p[0], h: p[1], z: p[2], way: edge.way, base: -100 };
        if (!grid.has(id)) grid.set(id, []);
        grid.get(id).push(row);
        samples.push(row);
      }
  }
  for (const mesh of [mainMesh, fineMesh]) {
    const { vertices: vs, indices: ii } = mesh;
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
                p.source = (mesh === fineMesh ? 'detail' : sources.find((s) => s[0] > ii[k])[1]) + '/' + mat;
              }
            }
          }
        }
    }
  }
  assert.ok(samples.length > 30000);
  const bad = samples.filter((p) => p.base < 0.07 || p.base > 0.21);
  assert.deepEqual(bad.slice(0, 4), []);
  const field = S.HanLights.ground(g, green, traffic);
  assert.equal(field.length, 4 * S.HanLights.size ** 2);
  assert.ok(field.includes(255));
  // Source points remain along the crest and the same waterline drives
  // the mesh and the alpha mask. Each outer band forms a simple loop.
  const coast = S.HanShore.profile(g);
  const { sections } = coast;
  assert.ok(sections.length > 300 && coast.length > 1550);
  for (const [x, z] of g.outline) {
    assert.ok(sections.some((q) => q.p[0] === x && q.p[2] === z));
  }
  const orient = (a, b, c) => Math.sign((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]));
  for (const band of ['sill', 'slope', 'lip', 'water', 'base']) {
    const n = sections.length;
    for (let i = 0; i < n; i++) {
      const a = sections[i][band],
        b = sections[(i + 1) % n][band];
      assert.ok(a.every(Number.isFinite) && orient(a, b, sections[i].p) > 0);
      for (let j = i + 2; j < n; j++) {
        const c = sections[j][band],
          d = sections[(j + 1) % n][band];
        const crosses = orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0;
        assert.ok(!crosses, band + ' folds over at ' + i + '/' + j);
      }
    }
  }
  const size = S.HanLights.size;
  function alpha([x, , z]) {
    return field[4 * (Math.floor(z + size * 0.5) * size + Math.floor(x + size * 0.5)) + 3];
  }
  for (const { sill, slope, base, water, lip } of sections) {
    near(water[1], 0);
    assert.ok(sill[1] > slope[1] && slope[1] > lip[1] && lip[1] > 0 && base[1] < 0);
    assert.ok(!P.inside([water[0], water[2]], g.outline));
    assert.ok(alpha(water) >= 243);
  }
  assert.equal(alpha(g.center), 0);
  const lod = H.distant({ vertices: vs, indices: ii });
  assert.ok(lod.length > 0 && lod.length < ii.length * 0.82 && lod.every((i) => i < vs.length / 12));
  for (const { vertices, indices } of [
    { vertices: vs, indices: ii },
    fineMesh,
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
  const metro = S.HanMetro,
    terrainGrid = metro.surface(g);
  // The CPU building elevations and the submitted DSM share one triangulation.
  const surface = S.HanCity.relief(g).vertices;
  for (let i = 0; i < terrainGrid.points.length; i += 17) {
    const [x, y, z] = terrainGrid.points[i];
    near(surface[12 * i + 1], y, 0.0001);
    if (i % terrainGrid.w !== terrainGrid.w - 1 && i + terrainGrid.w < terrainGrid.points.length)
      near(terrainGrid.sample(x, z), y, 0.00001);
  }
  const world = metro.placements(g);
  assert.ok(world.every(Number.isFinite));
  assert.equal(world.length / 7, g.nodeul ? 20254 : 23085);
  for (let i = 0; i < world.length; i += 7) {
    const [x, y, z, a, w, h, d] = world.subarray(i, i + 7);
    assert.ok(w >= d && d > 0 && h > 0 && a >= 0 && a < Math.PI);
    assert.ok(y + h >= Math.max(4.58, terrainGrid.sample(x, z)) - 0.02);
    assert.ok(Math.hypot(x, z) <= 7550.1);
  }
  assert.equal(green.distant.length % 7, 0);
  for (let i = 0; i < green.distant.length; i += 7) {
    const [x, y, z, tile, w, h, color] = green.distant.slice(i, i + 7);
    assert.ok([x, y, z, w, h].every(Number.isFinite));
    assert.ok(w > 0 && h > 0 && y > 0 && [0, 2, 3].includes(tile));
    assert.ok(Number.isInteger(color) && color > 0 && color <= 0xffffff);
  }
  let canopies = 0;
  const trees = metro.trees(green.distant, (mesh, kind) => {
    assert.equal(kind, 4);
    assert.ok(mesh.vertices.every(Number.isFinite));
    assert.equal(mesh.vertices.length, 48);
    assert.equal(mesh.indices.length, 6);
    assert.ok(mesh.indices.every((i) => i < 4));
    return {
      place(rows) {
        canopies = rows.length / 7;
      },
      draw() {},
    };
  });
  assert.equal(trees.count, green.distant.length / 7);
  assert.ok(trees.count > 20000);
  const sample = metro.cover(g);
  assert.equal(sample.pixels.length, 4 * sample.width * sample.height);
  const uv = sample.crop;
  const [lat, lon] = g.data.origin;
  near((uv[0] + (126.9856 - lon) * g.data.units[0] * uv[2]) * sample.width, 278.4);
  near((uv[1] + (lat - 37.5515) * g.data.units[1] * uv[3]) * sample.height, 108.75);
  let drawn = -1;
  const buildings = metro.scene(g, (mesh, kind) => {
    assert.equal(kind, 3);
    assert.equal(mesh.indices.length, 30);
    return {
      place(rows) {
        drawn = rows.length / 7;
      },
      draw() {},
    };
  });
  for (const v of S.HanDistrict.vistas(g)) {
    const view = C.optic(g, { ...C.initial(g), ...v }, R.pose(route, 0), 1400, 900);
    const visible = trees.draw({}, view.vp);
    assert.ok(visible > 0 && visible < trees.count && visible === canopies);
    const draft = trees.draw({}, view.vp, 0.004);
    assert.ok(draft > 0 && draft <= visible);
    assert.equal(visible, trees.draw({}, view.vp));
    const count = buildings.draw({}, view.vp);
    assert.ok(count > 0 && count < buildings.count && count === drawn);
    const coarse = buildings.draw({}, view.vp, 0.0058);
    assert.ok(coarse > 0 && coarse <= count);
    assert.equal(count, buildings.draw({}, view.vp));
  }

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
