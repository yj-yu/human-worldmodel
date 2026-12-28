'use strict';
// Exhaustive screen-space reference. Use the renderer's own simulation
// transforms but no culling, ray tests or bounding boxes from BodyRay.
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections dynamics world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_ray depth_raster depth_catalog depth_view'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio,
  B = S.Body,
  R = S.BodyRay,
  A = B.anatomy();
const model = R.build(),
  base = S.Thorax.layers(S.BodyTract.layers(S.BodyDigestive.layers(A.layers)));
assert.equal(model.size, A.parts.length);
assert.equal(model.size, 2145);
assert.equal(
  base.reduce((a, l) => a + l.indices.length / 3, 0),
  1003782,
);
const near = (a, b, e = 1e-7) => assert.ok(Math.abs(a - b) <= e, a + ' vs ' + b);
function brute(frame, point, [beat, breath, tidal, volume]) {
  const chest = tidal > 0 ? S.Thorax.frame(breath, tidal) : S.Thorax.expansion(0);
  const pump = B.wave(beat),
    temp = new Float64Array(5);
  const [cx, cy] = frame.project(point);
  const first = new Map();
  for (const row of base) {
    const layer = row.vent.project(row.tract?.project(volume, false) ?? row, chest, false);
    const v = layer.vertices,
      id = layer.indices;
    const q = new Float64Array(layer.count * 3);
    for (let j = 0, i = 0; j < v.length; j += 12, i += 3) {
      B.pose(v[j], v[j + 1], v[j + 2], v[j + 10] >> 12, pump, 0, temp);
      const [x, y, z] = frame.project(temp);
      q[i] = x - cx;
      q[i + 1] = y - cy;
      q[i + 2] = z;
    }
    for (let i = 0; i < id.length; i += 3) {
      const a = 3 * id[i],
        b = 3 * id[i + 1],
        c = 3 * id[i + 2];
      const sa = q[b] * q[c + 1] - q[b + 1] * q[c],
        sb = q[c] * q[a + 1] - q[c + 1] * q[a],
        sc = q[a] * q[b + 1] - q[a + 1] * q[b];
      if (sa * sb < 0 || sa * sc < 0 || sb * sc < 0) continue;
      const det = sa + sb + sc;
      if (Math.abs(det) < 1e-13) continue;
      const z = (sa * q[a + 2] + sb * q[b + 2] + sc * q[c + 2]) / det;
      const part = v[12 * id[i] + 10] & 4095;
      if (!first.has(part) || z > first.get(part)) first.set(part, z);
    }
  }
  return first;
}
for (let i = 0; i < 9; i++) {
  const state = [(i * 0.19) % 1, i / 12, [0, 480, 2500][i % 3], [40, 94, 237, 550][i % 4]];
  model.set(...state);
  const frame = B.frame(
    {
      yaw: ((i % 3) * Math.PI) / 2 + 0.07 * Math.floor(i / 3),
      pitch: Math.sin(i) * 0.4,
      x: 0.03,
      y: -0.47,
      zoom: 3.1,
    },
    817,
    664,
  );
  const pos = model.aim(
    frame,
    ['FJ2428', 'FJ3149', 'FJ3147', 'FJ2564', 'FJ2629', 'lung-right-upper', 'FJ3411', 'FJ2428', 'FJ3149'][i],
  );
  const q = frame.project(pos);
  R.onRay(frame, ...q).forEach((v, k) => near(v, pos[k]));
  const expected = brute(frame, pos, state);
  const hits = model.through(frame, pos);
  assert.ok(hits.length > 3);
  assert.equal(hits.length, expected.size);
  for (const [j, hit] of hits.entries()) {
    near(hit.depth, expected.get(hit.part.id));
    const [x, y, z] = frame.project(hit.point);
    near(x, q[0], 1e-5);
    near(y, q[1], 1e-5);
    near(z, hit.depth);
    near(hit.mm, (hits[0].depth - hit.depth) * 1000);
    if (j) assert.ok(hit.mm >= hits[j - 1].mm);
    assert.strictEqual(hit.part, A.byId[hit.part.id]);
    assert.equal(hit.anchor.key, hit.part.key);
    assert.equal(hit.distances[0], hit.depth);
    assert.ok(hit.distances.every((v, n) => !n || v < hit.distances[n - 1]));
  }
  assert.deepEqual(model.through(frame, [3, 4, 5]), []);
}
const f = B.frame(B.initialView(), 420, 712);
const key = 'FJ3149';
model.set(0, 0, 500, 50);
const small = model.through(f, model.aim(f, key)).find((x) => x.part.key === key);
model.set(0.18, 0.4, 500, 485);
const moved = model.point(small.anchor);
assert.ok(Math.hypot(...moved.map((v, i) => v - small.point[i])) > 0.005);
assert.ok(model.through(f, moved).some((row) => row.part.key === key));
assert.equal(model.point({ ...small.anchor, face: -3 }), null);
assert.equal(model.aim(f, 'invalid'), null);
assert.equal(model.point({ key: 'invalid' }), null);

// Even a small nerve or a C-shaped rib should have a reachable surface.
for (const [i, part] of A.parts.entries()) {
  const v = B.frame(
    { ...B.initialView(), yaw: Math.sin(i * 0.87) * 2.8, pitch: Math.cos(i * 0.2) * 0.39 },
    640,
    760,
  );
  const q = model.aim(v, part.key);
  assert.ok(q, part.key);
  assert.equal(model.through(v, q, part.key)[0]?.part.key, part.key);
}

// All selectable keys can be reopened, including paired left/right parts.
// No arbitrary text is parsed as part of the depth URL.
const catalog = S.DepthCatalog;
for (const part of A.parts) assert.ok(S.DepthView.path('#world/depth/' + part.key), part.key);
for (const path of [
  '#world/depth/',
  '#world/depth/FJ3149?a=b',
  '#world/depth/../FJ3149',
  '#world/depth/eat',
  '#world/depth/12',
  '#world/depth/%3Ctag%3E',
])
  assert.ok(!S.DepthView.path(path));
const look = (s) => catalog.search(s).map((p) => p.key);
assert.deepEqual(look(' FmA 13884 '), ['FJ2428']);
assert.equal(look('심장')[0], 'FJ2428');
assert.equal(look('Heart')[0], 'FJ2428');
assert.equal(look('오른쪽 콩팥')[0], 'FJ3147');
assert.equal(look('이자')[0], 'FJ2629');
assert.deepEqual(look('FJ 1397M'), ['FJ1397M']);
assert.deepEqual(look('   '), []);
assert.deepEqual(look('아무거나171717'), []);
assert.equal(new Set(look('동맥')).size, look('동맥').length);
assert.equal(catalog.sites.length, new Set(catalog.sites.map(([key]) => key)).size);
for (const [key, ko, en, yaw, diameter] of catalog.sites) {
  const p = A.ranges.get(key);
  assert.deepEqual(catalog.preset(p), { key, yaw, diameter });
  assert.ok(look(ko).includes(key) && look(en).includes(key), key);
  const [command, caption] = catalog.inspect(p, (a, b) => b);
  assert.ok(command && caption);
  const view = B.frame({ ...B.initialView(), yaw, pitch: 0 }, 664, 720);
  const line = model.through(view, model.aim(view, key));
  assert.ok(line.some((r) => r.part === p));
  for (let i = 0; i < line.length; i++) {
    const row = line[i];
    near((line[0].depth - row.depth) * 1000, row.mm, 1e-6);
    assert.ok(i === 0 || row.mm >= line[i - 1].mm);
  }
}

// A software WebGL implementation and a browser without WebGL share
// the deferred CPU window. Compare pixel centres with whole-ray queries,
// including points near the aperture edge and behind hidden tissue.
function checkImage(view, pos, state, key, mode) {
  const { width: w, height: h } = view;
  const scene = S.DepthRaster.buffer(w, h);
  const target = model.through(view, pos, key)[0];
  const [x, y] = view.project(pos);
  const aperture = mode === 0 ? null : [x, y, 39.6, mode === 2 ? -2 : target.depth - 1e-6, target.part.id];
  const opts = {
    aperture,
    part: aperture ? target.part.id : 0,
    focus: target.part.layer,
    pump: B.wave(state[0]),
    levels: [0.53],
  };
  const rows = model.surfaceRows();
  S.DepthRaster.surfaces(scene, view, rows, aperture);
  const samples = [];
  for (const [dx, dy] of [
    [0, 0],
    [7, -2],
    [-12, 6],
    [4, 29],
    [-21, -23],
    [39, 1],
    [40, 1],
    [-41, -17],
    [62, 5],
    [91, 42],
  ]) {
    const a = Math.floor(x) + dx,
      b = Math.floor(y) + dy;
    const crop = aperture && Math.hypot(a + 0.5 - x, b + 0.5 - y) < aperture[2];
    const line = model.through(view, R.onRay(view, a + 0.5, b + 0.5));
    let id = 0,
      z = -Infinity;
    for (const row of line)
      for (const distance of row.distances) {
        if (crop && row.part.id !== target.part.id && distance > aperture[3]) continue;
        if (distance > z) {
          z = distance;
          id = row.part.id;
        }
      }
    const i = b * w + a;
    const depth = Math.max(scene.skin.z[i], scene.deep.z[i]);
    if (id) near(depth, z, 3e-7);
    else assert.equal(depth, -Infinity);
    samples.push([i, id]);
  }
  for (const quick of [false, true]) {
    S.DepthRaster.shade(scene, view, rows, opts, quick);
    if (!quick) {
      const screen = new Uint8ClampedArray(scene.image.length);
      const old = scene.image.slice();
      S.DepthRaster.smoothEdges(scene, screen);
      assert.deepEqual(scene.image, old);
      assert.notDeepEqual(scene.image, screen);
    }
    for (const [i, id] of samples) {
      assert.equal(scene.ids[i], id);
      assert.equal(scene.image[i * 4 + 3] > 0, id > 0);
    }
    if (aperture) assert.equal(scene.ids[(h >> 1) * w + (w >> 1)], target.part.id);
  }
}
for (const [k, key] of ['FJ2428', 'FJ3147', 'FJ3149', 'FJ2629', 'lung-right-upper', 'FJ3411'].entries()) {
  const state = [0.1 * k, 0.13 * k, 759, 47 + k * 65];
  model.set(...state);
  const spec = { ...B.initialView(), yaw: 0.05 + 1.13 * k, pitch: 0.18 * Math.sin(k), zoom: 4 };
  let cam = B.frame(spec, 193, 163);
  const point = model.aim(cam, key);
  const [x, y] = cam.project(point);
  spec.x = (193 / 2 - x) / cam.scale;
  spec.y = (y - 163 / 2) / cam.scale;
  cam = B.frame(spec, 193, 163);
  checkImage(cam, point, state, key, 1);
  if (!k) {
    checkImage(cam, point, state, key, 0);
    checkImage(cam, point, state, key, 2);
  }
}

// Front and rear surfaces within one layer. Removing the front fragment
// must reveal the rear ID, not clear the colour after the depth pass.
const layer = { vertices: new Float32Array(6 * 12), indices: new Uint32Array([0, 1, 2, 3, 4, 5]) };
const projected = new Float32Array(6 * 8);
for (let k = 0; k < 6; k++) {
  const j = k % 3;
  projected.set([j === 1 ? 13 : -1, j === 2 ? 13 : -1, k < 3 ? 0.2 : 0.1, 80, 100, 155, 0.85, 1], k * 8);
  layer.vertices[k * 12 + 10] = k < 3 ? 105 : 208;
}
const buf = { depth: new Float32Array(36), ids: new Uint16Array(36), rgba: new Uint8ClampedArray(144) };
const cut = (...args) =>
  B.rasterize(layer, projected, 6, 6, buf, true, null, false, args.length ? args : null);
cut();
assert.equal(buf.ids[14], 105);
cut(2.5, 2.5, 1.2, 0.15, 208);
assert.equal(buf.ids[14], 208);
near(buf.depth[14], 0.1);
assert.equal(buf.ids[12], 105);
cut(2.5, 2.5, 1.2, -2, 105);
assert.equal(buf.ids[14], 105);
cut(2.5, 2.5, 1.2, -2, 1717);
assert.equal(buf.ids[14], 0);
assert.equal(buf.ids[12], 105);
