'use strict';
// Exhaustive screen-space reference. Use the renderer's own simulation
// transforms but no culling, ray tests or bounding boxes from BodyRay.
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections dynamics world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_ray body_finish depth_raster depth_catalog depth_signals depth_outline depth_reading depth_view food_data foods'.split(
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

// Compare a read-only pose of every selectable part with a second,
// independent refit of all eight layers. No live buffer may change.
{
  const current = { beat: 0.18, breath: 0.4, tidal: 500, volume: 485 };
  const prior = { beat: 0.05, breath: 0.91, tidal: 996, volume: 0 };
  model.set(current.beat, current.breath, current.tidal, current.volume);
  assert.equal(model.alternative('invalid', current), null);
  const poses = A.parts.map((p) => {
    const before = model.alternative(p.key, current);
    assert.equal(before.shift, 0, p.key);
    const alt = model.alternative(p.key, prior);
    let max = 0;
    for (const id of alt.indices) {
      const j = 3 * (id - alt.first);
      max = Math.max(
        max,
        Math.hypot(...[0, 1, 2].map((i) => before.positions[i + j] - alt.positions[i + j])),
      );
    }
    near(max, alt.shift, 1e-8);
    assert.ok(Number.isFinite(alt.shift));
    return alt;
  });
  near(model.alternative('FJ3149', current).shift, 0);
  const row = new Map(model.surfaceRows().flatMap((l) => l.runs.map((r) => [r.part.key, r])));
  model.set(prior.beat, prior.breath, prior.tidal, prior.volume);
  for (const [index, p] of A.parts.entries()) {
    const { xyz } = row.get(p.key);
    const { indices, first, positions, shift } = poses[index];
    if (['FJ3149', 'FJ2428', 'lung-right-upper'].includes(p.key)) assert.ok(shift > 0.001, p.key);
    // Referenced vertices only. Dental, nerve and paired atlas surfaces
    // are not required to occupy a contiguous range of indices.
    for (const id of indices)
      for (let j = 0; j < 3; j++) assert.equal(positions[3 * (id - first) + j], xyz[id * 3 + j], p.key);
  }
}
{
  const O = S.DepthOutline;
  // Four strips forming an annulus with both windings, shifted by the HUD.
  const positions = [],
    indices = [];
  function strip(x, y, w, h) {
    const k = 16 + positions.length / 3;
    for (const [u, v] of [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ])
      positions.push((u - 60) / 100, 0.86 + (50 - v) / 100, 0);
    indices.push(k, k + 1, k + 2, k + 3, k + 2, k);
  }
  strip(20, 10, 80, 10);
  strip(20, 20, 15, 50);
  strip(85, 20, 15, 50);
  strip(20, 70, 80, 10);
  const mesh = { positions, indices, first: 16 },
    frame = { x: 0, y: 0, scale: 100, height: 100, m: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
  const grid = O.mask(mesh, frame, 120, 88, 7, 2);
  const test = (x, y) =>
    grid.bitmap[Math.floor((y - grid.up) * 2) * grid.W + Math.floor((x - grid.left) * 2)];
  assert.equal(test(30, 40), 1);
  assert.equal(test(65, 40), 0);
  assert.equal(test(65, 71), 1);
  assert.equal(test(65, 5), 1);
  assert.equal(
    grid.bitmap.reduce((a, b) => a + b, 0),
    4 * (80 * 20 + 2 * 15 * 50),
  );
  const contours = O.contours(grid);
  assert.equal(contours.length, 2);
  assert.ok(contours.every((c) => c.closed));
  assert.equal(
    contours.reduce((sum, path) => sum + path.points.length / 2, 0),
    2 * (2 * 150 + 2 * 100),
  );
  const open = O.contours({ bitmap: [1, 0, 0, 0], W: 2, H: 2, left: 0, up: 0, scalePx: 1 });
  assert.equal(open[0].closed, false);
  assert.equal(open[0].points.length, 4);
  assert.equal(O.mask(mesh, { ...frame, x: 10 }, 120, 88, 7, 2), null);
  // Diagonal corners must not merge two separate silhouettes.
  const pair = O.contours({
    bitmap: [0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
    W: 4,
    H: 4,
    left: -3,
    up: 2,
    scalePx: 1,
  });
  assert.equal(pair.length, 2);
  assert.ok(pair.every((p) => p.closed && p.points.length === 8));
}
{
  const M = S.DepthSignals,
    D = S.Dynamics,
    F = S.Foods,
    e = D.makeEvent;
  const profile = {
    mass: 71.92,
    height: 175,
    hr: 57.31,
    glucose: 88.9,
    fitness: 44,
    flow: 3.7,
    renal: D.kidney({}),
  };
  const meal = e('meal', 0, F.meal([F.entry('pie', 1, 'box')]));
  const run = D.plan(profile, [meal, e('void', 80)], 360);
  const src = M.source(run),
    flow = D.metabolism(run).renal;
  const metric = new Set(A.parts.flatMap(M.channels));
  for (const k of metric) {
    for (const ko of [true, false]) {
      const desc = M.description(k, S.WorldView.strings(ko));
      for (const field of ['scope', 'name', 'unit', 'id']) assert.ok(desc[field], k + ' ' + field);
      assert.ok(Number.isInteger(desc.digits));
    }
    const hist = src.series(k);
    assert.ok(
      hist.points.every((v) => v.x === null || Number.isFinite(v.x)),
      k,
    );
    const seq = hist.points.filter((p) => p.x != null);
    assert.ok(seq.length >= run.n - 1, k);
    assert.equal(hist.high, Math.max(...seq.map((p) => p.x)), k);
    assert.equal(hist.low, Math.min(...seq.map((p) => p.x)), k);
    assert.deepEqual(
      hist.peak,
      seq.find((p) => p.x === hist.high),
    );
    assert.strictEqual(hist, src.series(k));
  }
  const pre = src.read('ratio', 80, true, 0, 0.38);
  assert.equal(pre.pair, true);
  near(pre.at.volume, 164);
  near(pre.current, 0.00597533156, 1e-10);
  assert.equal(pre.prior, null);
  assert.equal(pre.delta, null);
  const post = src.read('stored', 80, false, 0, 0.38);
  assert.equal(post.current, 0);
  near(post.prior, 164);
  near(post.delta, -164);
  assert.equal(src.value('ratio', 80), null);
  assert.equal(src.value('sugar', 80), 0);
  for (const k of ['filtered', 'excreted', 'reabsorbed']) {
    assert.equal(src.value(k, 0), null);
    assert.equal(src.value(k, 80), flow[k][80]);
    assert.equal(src.read(k, 80, false, 0.3, 0.4).ref.t, 1);
  }
  near(src.value('filtered', 80) - src.value('reabsorbed', 80), src.value('excreted', 80));
  const pinned = src.read('sugar', 164, false, 0.93, 0.7, pre.at);
  assert.equal(pinned.pair, false);
  near(pinned.prior, post.event.mg);
  assert.equal(pinned.ref.breath, 0.38);
  for (const [k, phase] of [
    ['FJ2428', 'beat'],
    ['lung-right-upper', 'breath'],
  ]) {
    const p = A.ranges.get(k),
      ref = src.point(80, false, 0, 0);
    const peak = M.cycle(p, run, ref, ref).peak;
    const state = M.cycle(p, run, { ...ref, [phase]: peak }, ref);
    assert.equal(state.key, phase);
    near(state.current - state.prior, phase === 'beat' ? -run.data.stroke[80] : run.data.tidal[80]);
  }
  const mixed = D.plan(
    profile,
    [e('void', 0, { amount: 25 }), meal, e('void', 47, { amount: 60 }), e('void', 120)],
    360,
  );
  const mix = M.source(mixed);
  const led = D.metabolism(mixed).renal;
  for (const { at, ml, mg, mgDl } of mixed.samples) {
    near(mix.value('stored', at, true), led.beforeVolume[at]);
    near(mix.value('stored', at, true) - mix.value('stored', at), ml);
    near(mix.value('sugar', at, true), led.beforeMass[at]);
    near(mix.value('sugar', at, true) - mix.value('sugar', at), mg);
    near(mix.value('concentration', at, true), mgDl);
    if (at !== 120) near(mix.value('concentration', at), mgDl);
  }
  const hist = mix.series('ratio').points;
  assert.equal(hist.length, 364);
  assert.deepEqual(
    hist.filter((p) => p.pre).map((p) => p.t),
    [0, 47, 120],
  );
  assert.equal(mix.value('ratio', 120), null);
  // A pin is a time and a phase. Re-resolve the values in the new run.
  const recomputed = mix.read('stored', 90, false, 0, 0, pre.at);
  assert.equal(recomputed.ref.pre, false);
  assert.notEqual(recomputed.prior, pre.at.volume);
  near(recomputed.prior, mixed.data.bladder[80]);
}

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
