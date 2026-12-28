// Integrity and offline rendering tests for the state overview. Run via pytest.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const assets = path.resolve(__dirname, '../src/human_worldmodel/studio3d/assets');
for (const file of [
  'math',
  'atlas_data',
  'atlas_details',
  'skin_model',
  'atlas_renderer',
  'world_data',
  'lv_data',
  'lv',
  'lv_exercise',
  'lv_trials',
  'breath_data',
  'lung_model',
  'body',
  'body_finish',
]) {
  require(path.join(assets, 'hwm_' + file + '.js'));
}
require(path.join(assets, 'hwm_sections.js'));
require(path.join(assets, 'hwm_studies.js'));
require(path.join(assets, 'hwm_surface_map.js'));
for (const file of ['dynamics', 'world_view', 'trial_map', 'arch_mesh', 'arch_data', 'arch']) {
  require(path.join(assets, 'hwm_' + file + '.js'));
}
const { TrialMap: trials } = globalThis.HWMStudio;
const { Body: B, AtlasRenderer: R, Sections } = globalThis.HWMStudio;
const d = B.anatomy(),
  atlas = R.decodeAtlas();
assert.equal(d.parts.length, 2145);
assert.equal(d.ranges.size, 2145);
assert.equal(d.layers.length, 8);
assert.equal(d.ranges.has('FJ1931'), false);
assert.equal(d.ranges.has('FJ1932'), false);
for (const [key, count, layer] of [
  ['FJ2563', 578, 4],
  ['FJ2564', 1810, 4],
  ['FJ2573', 1860, 4],
  ['FJ3499', 1100, 7],
  ['FJ3594', 478, 7],
]) {
  const part = d.ranges.get(key);
  assert.equal(part.m, count);
  assert.equal(part.layer, layer);
}
for (const id of [2554, 2555, 2556, 2557, 2558]) {
  const cartilage = d.ranges.get('FJ' + id);
  assert.equal(cartilage.layer, 2);
  assert.equal(cartilage.finish.type, 10);
  assert.ok(cartilage.m >= 366);
}
const smallBowel = Array.from({ length: 55 }, (_, i) => d.ranges.get('FJ' + (2574 + i)));
assert.equal(smallBowel.filter((p) => /ileum|jejunum/i.test(p.name)).length, 54);
assert.equal(d.ranges.get('FJ2599').name, 'Ileocecal junction');
assert.equal(
  smallBowel.reduce((n, p) => n + p.m, 0),
  4 * 14198,
);
for (const p of smallBowel) {
  assert.equal(p.layer, 4);
  assert.equal(p.m % 4, 0);
  assert.equal(p.m, 2 * p.n - 4);
}
for (const [key, count] of [
  ['FJ3413', 396],
  ['FJ3411', 670],
  ['FJ3427', 4562],
]) {
  const vessel = d.ranges.get(key);
  assert.equal(vessel.layer, 7);
  assert.equal(vessel.m, count);
}
assert.equal(
  d.layers.reduce((s, b) => s + b.triangles, 0),
  892616,
);
for (const p of d.parts) {
  const target = atlas.parts[p.id - 1];
  if (!target) {
    assert.match(p.group, /^lung-(left|right)-(upper|middle|lower)$/);
    assert.equal(p.layer, 5);
    assert.ok(p.bounds.min[1] > 1.15 && p.bounds.max[1] < 1.5);
    continue;
  }
  assert.deepEqual([p.key, p.fma, p.ko], [target.key, target.fma, target.ko]);
  assert.equal(d.ranges.get(p.key), p);
  assert.equal(d.byId[p.id], p);
  const shift = Math.hypot(...target.bounds.center.map((x, k) => x - p.bounds.center[k]));
  assert.ok(shift < 0.002, p.key + ' bounding centre drift');
}
assert.ok(!d.ranges.has('FJ1895') && !d.ranges.has('FJ1896'));
assert.ok(d.ranges.has('FJ2629') && d.ranges.has('FJ2630'));
assert.equal(d.ranges.get('FJ2811').layer, 0);
for (const id of ['FJ1297', 'FJ1348']) {
  const p = d.ranges.get(id);
  assert.equal(p.group, 'eyeball');
  assert.ok(p.m >= 1000);
}
for (const [index, layer] of d.layers.entries()) {
  const { vertices: v, indices: f } = layer;
  assert.ok(v.every(Number.isFinite));
  assert.equal(v.length, layer.count * 12);
  assert.equal(f.length, layer.triangles * 3);
  const touched = new Uint8Array(layer.count);
  for (let k = 0; k < f.length; k += 3) {
    const a = f[k] * 12,
      b = f[k + 1] * 12,
      c = f[k + 2] * 12;
    const id = v[a + 10] & 4095;
    assert.equal(d.byId[id].layer, index);
    assert.equal(v[b + 10] & 4095, id);
    assert.equal(v[c + 10] & 4095, id);
    assert.ok(v[a + 11] >= 0 && v[a + 11] <= 1);
    const x = v[b] - v[a],
      y = v[b + 1] - v[a + 1],
      z = v[b + 2] - v[a + 2];
    const i = v[c] - v[a],
      j = v[c + 1] - v[a + 1],
      l = v[c + 2] - v[a + 2];
    assert.ok(
      Math.hypot(y * l - z * j, z * i - x * l, x * j - y * i) > 1e-13,
      'Degenerate face in ' + d.byId[id].key,
    );
    touched[f[k]] = touched[f[k + 1]] = touched[f[k + 2]] = 1;
  }
  assert.ok(touched.every(Boolean));
}
for (const [index, layer] of B.anatomy(true).layers.entries()) {
  const seen = new Set();
  for (const i of layer.indices) {
    assert.ok(i < layer.count);
    const id = layer.vertices[12 * i + 10] & 4095;
    assert.equal(d.byId[id].layer, index);
    seen.add(id);
  }
  // Every searchable structure must remain available during playback.
  const ranges = B.partRanges(layer);
  assert.deepEqual(seen, new Set(d.parts.filter((p) => p.layer === index).map((p) => p.id)));
  assert.equal([...ranges.values()].reduce((s, [, count]) => s + count, 0), layer.indices.length);
  for (const id of seen) {
    const part = d.byId[id];
    const [offset, count] = ranges.get(id);
    if (['FJ1399', 'FJ1297', 'FJ2034'].includes(part.key)) {
      // Tiny muscle, iris and artery copied from the source surface.
      const src = d.layers[index];
      assert.equal(count, part.m * 3);
      for (let j = 0; j < count; ++j) {
        const a = layer.indices[offset + j] * 12;
        const b = src.indices[part.layerStart + j] * 12;
        assert.deepEqual(layer.vertices.subarray(a, a + 12), src.vertices.subarray(b, b + 12));
      }
    }
  }
}
for (const fn of [B.wave, B.expiration]) {
  for (let i = 0; i <= 100; i++) {
    const a = fn(i / 100),
      b = fn(i / 100 + 1);
    assert.ok(a >= 0 && a <= 1 && Math.abs(a - b) < 1e-10);
  }
}
assert.equal(B.wave(0), 0);
assert.equal(B.wave(0.325), 1);
const { Ventricle: LV } = globalThis.HWMStudio;
const { LVTrials, LVExercise } = globalThis.HWMStudio;
assert.equal(LVExercise.stages.length, 4);
for (const [g, stages] of LVExercise.stages.entries()) {
  assert.equal(stages.length, 3);
  for (const step of [1, 2]) {
    const reset = LVTrials.fit(g, step, 0);
    for (const [j, x] of [stages[0], stages[step]].entries()) {
      const beat = reset.states[j];
      assert.ok(Math.abs(LV.ml(beat, 0) - x.full[0]) < 1e-9);
      assert.ok(Math.abs(LV.ml(beat, LV.peak) - x.empty[0]) < 1e-9);
      assert.equal(beat.hr, x.hr[0]);
    }
    // Published EF is the mean of ratios. Do not use the ratio of group means.
    if (g) {
      const outcome = LVExercise.errors[(g - 1) * 2 + step];
      for (const option of [1, 2]) {
        const row = LVTrials.fit(g, step, option);
        const assumed = option === 1 ? row.fixed : row.adjusted;
        assert.ok(Math.abs(assumed - row.load.ef[0] - outcome[6 + option]) < 1e-9);
        assert.equal(row.states[0].stroke, row.states[1].stroke);
        assert.equal(row.states[0].hr, row.states[1].hr);
      }
    }
  }
}
assert.equal(LV.sample.period, 800);
assert.ok(Math.abs(LV.sample.output - 6.2925) < 1e-8);
assert.equal(LV.trace.length, 41);
assert.equal(LV.ml(LV.sample, LV.peak), 43.2);
assert.equal(LV.ml(LV.sample, 0), 127.1);
assert.equal(LV.cmr.ef[0], 70.8);
assert.deepEqual(
  LV.groups.map((x) => x.n),
  [4111, 221],
);
assert.throws(() => LV.beat(78, 80, 0), RangeError);
for (const [i, y] of LV.trace.entries()) {
  assert.ok(Math.abs(LV.ml(LV.sample, i / 40) - y) < 1e-9);
  for (let j = 0; i < 40 && j < 20; j++) {
    const phase = (i + j / 20) / 40;
    const now = LV.ml(LV.sample, phase);
    assert.ok(now >= Math.min(y, LV.trace[i + 1]) - 1e-8 && now <= Math.max(y, LV.trace[i + 1]) + 1e-8);
    assert.equal(B.wave(phase), LV.wave(phase));
  }
}
for (const index of [0, 1]) {
  const geometry = LV.model(index);
  assert.ok(Math.abs(geometry.cavity - LV.groups[index].volume) < 0.001);
  assert.throws(() => LV.section(geometry, 0.01), RangeError);
  for (const beat of [LV.sample, LV.beat(58, 50, 0.45 * 100), LV.beat(149, 155, 80)]) {
    for (let i = 0; i <= 40; i++) {
      const phase = i / 40;
      const v = LV.pose(geometry, phase, beat);
      assert.ok(Math.abs(LV.tissue(geometry, v) - geometry.wall) < 1e-7);
      assert.ok(Math.abs(LV.sideVolume(geometry, v) - LV.ml(beat, phase)) < 1e-7);
      for (const fraction of [0.12, 0.5, 0.9]) {
        const { inner, outer } = LV.section(geometry, fraction);
        assert.ok(inner.area > 0 && outer.area > inner.area);
        for (const contour of [outer, inner]) {
          let x = 0,
            z = 0;
          for (let i = 0; i < contour.segments.length; i += 4) {
            x += contour.segments[i] - contour.segments[i + 2];
            z += contour.segments[i + 1] - contour.segments[i + 3];
          }
          assert.ok(Math.hypot(x, z) < 1e-7);
        }
      }
    }
  }
}
assert.equal(B.expiration(0), 1);
assert.equal(B.expiration(0.41), 0);

// Each magnification is a fresh projection of the point under the lens.
// The ray and zoom scale must agree at arbitrary orientations and sizes.
for (const [width, height, x, y, size, power] of [
  [741, 627, 273, 135, 276, 2],
  [365, 403, 128, 15, 120, 3],
  [330, 200, 171, 182, 123, 1],
  [1200, 880, 655, 854, 386, 4],
]) {
  const view = { yaw: 1.17, pitch: -0.42, zoom: 2.18, x: -0.137, y: 0.205 };
  const camera = B.detailView(view, width, height, x, y, size, power);
  const ref = B.frame(view, width, height);
  const lens = B.frame(camera, size, size);
  for (const p of [
    [0.028, 1.298, 0.04],
    [-0.031, 1.596, 0.071],
    [0.054, 0.463, 0.011],
  ]) {
    const a = ref.project(p),
      b = lens.project(p);
    assert.ok(Math.abs((a[0] - x) * power + size / 2 - b[0]) < 1e-8);
    assert.ok(Math.abs((a[1] - y) * power + size / 2 - b[1]) < 1e-8);
    assert.equal(a[2], b[2]);
  }
}
// Exercise the real software rasterizer, including camera transforms,
// picking through an overlying organ, comparison colors and recovery.
let pixels, left, offset;
const ctx = {
  createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
  putImageData: (image, x) => {
    offset = x;
    pixels = image.data.slice();
    if (!x) left = pixels;
  },
};
function makeCanvas() {
  return {
    style: {},
    setAttribute() {},
    remove() {},
    getContext: (type) => (type === '2d' ? ctx : null),
    cloneNode: makeCanvas,
  };
}
const host = {
  clientWidth: 370,
  clientHeight: 720,
  ownerDocument: { createElement: makeCanvas },
  appendChild() {},
};
const body = B.create(host);
const view = B.initialView();
let f = body.draw(view);
const original = pixels;
const at = [0.026, 1.315, 0.054];
assert.equal(body.pick(...f.project(at)).layer, 6);
assert.equal(body.pick(0, 0), null);
assert.equal(body.pick(-1, 100), null);
assert.equal(body.pick(...f.project([0.033, 1.669, 0.06])).layer, 3);
assert.equal(body.info().backend, 'Canvas 2D');
const settings = { levels: [0, 0, 0, 0, 0, 0, 1, 0], reveal: false };
body.draw(view, settings);
const rest = pixels;
body.draw(view, { ...settings, beat: 0.31 });
assert.notDeepEqual(pixels, rest);
body.draw(view, { ...settings, delta: true, effects: [0, 0, 0, 0, 0, 0, 0.9, 0] });
assert.notDeepEqual(pixels, rest);
body.draw(view, { levels: Array(8).fill(0) });
assert.ok(!pixels.some(Boolean));
assert.equal(body.pick(...f.project(at)), null);
for (const yaw of [-0.7, 0.25, 1.5, 3.14]) {
  const v = { ...view, zoom: 2.2, y: -0.43, pitch: 0.14, yaw };
  body.draw(v, settings, true);
  f = body.draw(v, settings);
  assert.equal(body.pick(...f.project(at)).layer, 6);
}
f = body.draw({ ...view, yaw: 0, y: -0.736, zoom: 7 });
for (const [x, key] of [
  [0.026, 'FJ1297'],
  [-0.027, 'FJ1348'],
]) {
  assert.equal(body.pick(...f.project([x, 1.59585, 0.071]))?.key, key);
}
// Shared camera, independently resolved cardiac phases and picking buffers.
const pair = { ...settings, beat: 0.31, reference: { beat: 0 } };
f = body.draw(view, pair);
assert.equal(f.width, host.clientWidth / 2);
assert.equal(body.info().columns, 2);
assert.equal(offset, body.info().w / 2);
assert.notDeepEqual(left, pixels);
const [cx, cy] = f.project(at);
assert.equal(body.pick(cx, cy).layer, 6);
assert.equal(body.pick(cx + f.width, cy).layer, 6);
assert.equal(body.pick(f.width * 2, cy), null);
assert.equal(body.pick(f.width, 0), null);
let distinct = 0;
for (let i = 0; i < left.length; i += 4) {
  if (Boolean(left[i + 3]) === Boolean(pixels[i + 3])) continue;
  const x = ((((i / 4) % offset) + 0.5) * f.width) / offset,
    y = ((Math.floor(i / 4 / offset) + 0.5) * f.height) / body.info().h;
  assert.equal(!!body.pick(x, y), !!left[i + 3]);
  assert.equal(!!body.pick(f.width + x, y), !!pixels[i + 3]);
  distinct++;
}
assert.ok(distinct > 10);
body.draw(view, { ...pair, beat: 0 });
assert.deepEqual(left, pixels);
// Patient-independent measurements. A colored optical site must not leak
// into adjacent muscle geometries or alter which mesh is picked.
const [easy, hard] = trials.condition(-1, 'muscle');
assert.equal(easy.predicted, undefined);
assert.equal(hard.value, -29.181);
assert.equal(trials.replay(-1, 'muscle').signal, 'oxygen');
assert.deepEqual(
  trials.replay(0, 'hr').events.map((e) => e.amount),
  [34.1, 90, 145.6],
);
assert.equal(trials.replay(1, 'flow').pinned[0].humidity, 47.2);
const site = [-0.14575, 0.6021875, 0.033125];
const thigh = d.ranges.get('FJ1442');
const probe = (v) => ({ position: site, target: thigh.id, radius: 0.026, color: trials.dye(v) });
const yaw = -1.08;
const legView = {
  ...view,
  yaw,
  zoom: 3,
  x: -site[0] * Math.cos(yaw) + site[2] * Math.sin(yaw),
  y: 0.86 - site[1],
};
const muscles = { levels: [0.06, 1, 0.21, 0.02, 0, 0, 0, 0.1], focus: 1, reveal: false };
f = body.draw(legView, { ...muscles, spot: probe(hard.value), reference: { spot: probe(easy.value) } });
const [ax, ay] = f.project(site);
assert.equal(body.pick(ax, ay), thigh);
assert.equal(body.pick(ax + f.width, ay), thigh);
distinct = 0;
for (let i = 0; i < left.length; i += 4) {
  if (left[i] === pixels[i] && left[i + 1] === pixels[i + 1]) continue;
  const x = ((((i / 4) % offset) + 0.5) * f.width) / offset;
  const y = ((Math.floor(i / 4 / offset) + 0.5) * f.height) / body.info().h;
  assert.equal(body.pick(x, y), thigh);
  assert.ok(Math.hypot(x - ax, y - ay) < f.scale * 0.027);
  distinct++;
}
assert.ok(distinct > 60);
body.draw(legView, { ...muscles, reference: { spot: { ...probe(easy.value), target: 0 } } });
assert.deepEqual(left, pixels);
// A plane is expressed in model metres and applies to every ID, including
// animated parts in the other viewport. Flipping the normal swaps sides.
body.draw(view, { ...pair, plane: [0, 0, 0, -1] });
assert.equal(body.pick(cx, cy), null);
assert.equal(body.pick(cx + f.width, cy), null);
assert.ok(!pixels.some(Boolean) && !left.some(Boolean));
const straight = { ...view, yaw: 0, pitch: 0 };
for (const sign of [-1, 1]) {
  const slice = body.draw(straight, { ...settings, plane: [sign, 0, 0, -sign * at[0]] });
  let kept = 0;
  const [x] = slice.project(at);
  const { w } = body.info();
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    const px = ((((i / 4) % w) + 0.5) * slice.width) / w;
    assert.ok((px - x) * sign > -0.001);
    kept++;
  }
  assert.ok(kept > 50);
}
body.draw(view);
assert.equal(body.info().columns, 1);
assert.deepEqual(pixels, original);
body.dispose();

// Only final colour can be filtered. Validate the straight-alpha boundary,
// a fine vessel, an oblique plane and a fold with missing samples.
{
  const F = globalThis.HWMStudio.BodyFinish;
  const n = 17,
    mid = 8 * n + 8;
  const ids = new Uint16Array(n * n),
    data = new Uint8ClampedArray(ids.length * 4);
  function mark(i, alpha = 255) {
    ids[i] = 121;
    data.set([197, 107, 62, alpha], i * 4);
  }
  mark(mid);
  for (let j = 0; j < n; j++) mark(n * j + n - 1);
  const before = ids.slice();
  F.resolve(data, ids, n, n, data.slice());
  assert.deepEqual(ids, before);
  assert.ok(data[4 * mid + 3] > 180 && data[4 * mid + 3] < 255);
  assert.ok(data[4 * (mid + 1) + 3] > 0);
  let area = 0;
  for (let i = 0; i < ids.length; i++) {
    const alpha = data[4 * i + 3];
    if (alpha) assert.deepEqual(Array.from(data.slice(i * 4, i * 4 + 3)), [197, 107, 62]);
    if (i % n === 0) assert.equal(alpha, 0);
    area += alpha;
  }
  assert.ok(Math.abs(area - 255 * (1 + n)) <= 2);
  const depth = new Float32Array(n * n);
  ids.fill(27);
  const shadow = F.shadows({ width: n, height: n, scale: 1000 });
  function shade(x = 8, y = 8) {
    return shadow({ ids, depth }, y * n + x, x, y);
  }
  for (let i = 0; i < ids.length; i++) depth[i] = 0.002 * (i % n) - 0.0009 * Math.floor(i / n);
  assert.equal(shade(), 0);
  depth.fill(0.108);
  depth[mid] = 0.1;
  assert.ok(shade() > 0.75);
  assert.equal(shade(0, 8), 0);
  ids.fill(0);
  ids[mid] = 27;
  assert.equal(shade(), 0);
  ids.fill(27);
  depth.fill(0.14);
  depth[mid] = 0.1;
  assert.equal(shade(), 0);

  // The exact same surface sample, even after a large pose displacement,
  // receives identical grain. Subpixel high frequencies are suppressed.
  const face = new Float32Array(36);
  const source = { vertices: face, indices: new Uint32Array([0, 1, 2]) };
  for (let i = 0; i < 3; i++) {
    const start = 12 * i;
    face.set([0.04 + 0.07 * i, 1.12 + 0.05 * i, 0.106, 0, 0, 1, 0, 1, 0, 1, (2 << 12) | 121, 1], start);
  }
  const finish = F.create(1);
  const hit = finish.begin();
  hit[1] = 19661 | (22937 << 16);
  function sample(mesh, scale) {
    const buf = { rgba: new Uint8ClampedArray([171, 69, 70, 10]), ids: new Uint16Array([121]) };
    finish.finish(buf, mesh, { scale, m: [1, 0, 0, 0, 1, 0, 0, 0, 1] });
    assert.equal(buf.rgba[3], 10);
    return Array.from(buf.rgba);
  }
  const moved = face.slice();
  for (let i = 0; i < 3; i++) moved[i * 12] += 0.79;
  const base = sample(source, 3000);
  assert.deepEqual(sample({ ...source, vertices: moved, bindSource: source }, 3000), base);
  assert.deepEqual(sample(source, 80), [171, 69, 70, 10]);
  assert.notDeepEqual(base, sample(source, 80));

  // Compare every screen-space ID across the real eight-layer renderer.
  // Changing the finish, toggling a field or reusing cached geometry
  // must not change the chosen part or apply material grain twice.
  const h = { ...host, clientWidth: 226, clientHeight: 354 };
  const viewer = (studio) => B.create(h, { software: true, studio, pixels: 83000 });
  const plain = viewer(false),
    studio = viewer(true);
  const picked = (renderer) => {
    const { w, h: height } = renderer.info(),
      map = new Uint16Array(w * height);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < w; x++) {
        map[y * w + x] =
          renderer.pick(((x + 0.5) * h.clientWidth) / w, ((y + 0.5) * h.clientHeight) / height)?.id || 0;
      }
    return map;
  };
  plain.draw(view);
  const standard = pixels,
    selection = picked(plain);
  studio.draw(view);
  const refined = pixels;
  assert.deepEqual(picked(studio), selection);
  assert.ok(standard.reduce((n, x, i) => n + (Math.abs(x - refined[i]) >= 5), 0) > 2500);
  studio.draw(view);
  assert.deepEqual(pixels, refined);
  const field = { delta: true, effects: [0.4, 0.31, -0.45, 0, 1, 0.4, -0.7, 1] };
  plain.draw(view, field);
  const colors = pixels;
  studio.draw(view, field);
  assert.deepEqual(pixels, colors);
  studio.draw(view);
  assert.deepEqual(pixels, refined);
  studio.draw(view, { reference: {} });
  assert.deepEqual(pixels, left);
  plain.dispose();
  studio.dispose();
}

// A regional ID uses an independent namespace. Region zero, gray skin
// and empty background must remain distinguishable after rendering.
const { SurfaceMap: M, Studies } = globalThis.HWMStudio;
const { sweat, skin } = Studies.regions;
assert.equal(sweat.length, 28);
assert.equal(skin.length, 16);
assert.equal(M.value('sweat', 8, 0, 1), 613.5);
assert.equal(M.value('sweat', 8, 1, 1), 515.6);
assert.equal(M.value('skin', 7, 0, 3), 33.7);
assert.deepEqual(sweat[15].values.slice(0, 2), sweat[19].values.slice(0, 2));
assert.notDeepEqual(sweat[15].values[2], sweat[19].values[2]);
for (const [temperature, count] of [
  [false, 28],
  [true, 16],
]) {
  const regions = new Set(),
    v = d.layers[0].vertices;
  for (let j = 0; j < v.length; j += 12) {
    const id = M.regionAt(v[j], v[j + 1], v[j + 2], temperature);
    assert.equal(M.regionAt(-v[j], v[j + 1], v[j + 2], temperature), id);
    regions.add(id);
  }
  assert.deepEqual(
    [...regions].sort((a, b) => a - b),
    Array.from({ length: count + 1 }, (_, i) => i - 1),
  );
}
const map = B.create(host, { skinOverlay: M.overlay, software: true });
for (const mode of ['skin', 'sweat']) {
  const phase = mode === 'skin' ? 3 : 1;
  const cols = [0, 1].map((group) => ({ group, phase }));
  const ref = M.tints(mode, 0, cols, true);
  const plan = { ...M.tints(mode, 1, cols, true), reference: ref, levels: B.presets.surface };
  const g = map.draw({ ...view, yaw: Math.PI }, plan);
  assert.notDeepEqual(left, pixels);
  const [u, v] = g.project([0, 1.28, -0.1]);
  for (const x of [u, u + g.width]) {
    assert.equal(map.pick(x, v).region, mode === 'skin' ? 7 : 8);
    assert.equal(map.pick(x, g.project([0, 1.64, 0])[1]).region, -1);
  }
  assert.equal(map.pick(0, 0), null);
  map.draw(view, { ...ref, reference: ref, levels: B.presets.surface });
  assert.deepEqual(left, pixels);
}
map.dispose();

// Both columns use the same unposed skin coordinates. A calf stays
// separate from a thigh and the knee is not a sampled location.
require(path.join(assets, 'hwm_breaks_scene.js'));
{
  const legs = globalThis.HWMStudio.BreaksScene;
  const stage = B.create(host, { skinOverlay: legs.overlay, software: true });
  const ref = { focus: 2, tints: legs.tints(-0.5, 1) };
  const pair = { focus: 2, tints: legs.tints(0.5, -1), reference: ref, levels: B.presets.surface };
  const g = stage.draw({ ...view, yaw: Math.PI, pitch: 0 }, pair);
  assert.notDeepEqual(left, pixels);
  for (const sign of [-1, 1]) {
    for (const [height, region] of [
      [0.28, 1],
      [0.48, -1],
      [0.61, 0],
      [1.28, -1],
    ]) {
      const [x, y] = g.project([sign * 0.09, height, 0]);
      for (const dx of [0, g.width]) assert.equal(stage.pick(x + dx, y)?.region, region, sign + ' / ' + height);
    }
  }
  stage.draw(view, { ...ref, reference: ref, levels: B.presets.surface });
  assert.deepEqual(left, pixels);
  stage.dispose();
}

// The contour plane is in reference coordinates. Validate closed loops
// against a cube, open cuts against one triangle and nested hole picking.
const cube = {
  count: 8,
  indices: [
    0, 1, 2, 1, 3, 2, 4, 5, 6, 5, 7, 6, 0, 4, 5, 0, 5, 1, 2, 6, 7, 2, 7, 3, 0, 2, 4, 2, 4, 6, 1, 3, 5, 3, 5, 7,
  ],
};
const positions = Array.from({ length: 8 }, (_, i) => [i & 1, (i >> 1) & 1, (i >> 2) & 1]).flat();
const box = { layerStart: 0, m: 12, id: 91 };
for (let axis = 0; axis < 3; axis++) {
  const s = Sections.contours(cube, box, axis, 0.27, positions);
  assert.equal(s.curves.length, 1);
  assert.equal(s.segments, 8);
  assert.equal(s.curves[0].closed, true);
  const { xy } = s.curves[0];
  for (let i = 0; i < xy.length; i += 2) {
    assert.ok([0, 1].includes(xy[i]) || [0, 1].includes(xy[i + 1]));
  }
  assert.equal(Sections.pickShape([s], 0.5, 0.5, 0.01), box);
  assert.equal(Sections.pickShape([s], 1.005, 0.5, 0.01), box);
  assert.equal(Sections.pickShape([s], 1.05, 0.5, 0.01), null);
  s.curves.push({ xy: xy.map((value) => value * 0.5 + 0.25), closed: true });
  assert.equal(Sections.pickShape([s], 0.5, 0.5, 0.01), null);
  assert.equal(Sections.pickShape([s], 0.9, 0.5, 0.01), box);
}
const triangle = Sections.contours(cube, { layerStart: 0, m: 1 }, 0, 0.5, positions);
assert.equal(triangle.curves.length, 1);
assert.equal(triangle.curves[0].closed, false);
assert.equal(Sections.pickShape([triangle], 0.3, 0.05, 0.01), null);
assert.equal(Sections.contours(cube, box, 1, 2, positions), null);

const slice = Sections.slicer(d);
const chest = { axis: 1, at: 1298 };
const chestA = slice(chest, B.presets.state, 0, 0);
const chestB = slice(chest, B.presets.state, 0.31, 0.41);
const shape = (set, key) => set.find((s) => s.part.key === key);
assert.ok(chestA.length > 150);
assert.ok(chestA.every((s) => s.curves.every((c) => c.xy.every(Number.isFinite))));
for (const p of chestA.filter((s) => ![5, 6].includes(s.part.layer))) {
  assert.equal(shape(chestB, p.part.key), p);
}
const wall = shape(chestA, 'FJ2428');
assert.ok(wall.curves.some((c) => c.closed));
assert.notDeepEqual(wall.curves, shape(chestB, 'FJ2428').curves);
const lung = chestA.find((s) => s.part.finish.type === 6);
assert.notDeepEqual(lung.curves, shape(chestB, lung.part.key).curves);
assert.equal(Sections.pickShape([wall], ...wall.curves[0].xy.slice(0, 2), 1e-5).key, 'FJ2428');
const cardiac = slice(chest, settings.levels);
assert.ok(cardiac.length && cardiac.every((s) => s.part.layer === 6));
assert.deepEqual(slice(chest, Array(8).fill(0)), []);
for (const [axis, at] of [
  [0, 0],
  [2, -54],
  [1, 1618],
  [1, 882],
]) {
  const shapes = slice({ axis, at }, B.presets.state, 0.24, 0.52);
  assert.ok(shapes.length > 50);
  assert.equal(shapes.length, new Set(shapes.map((s) => s.part.id)).size);
  for (const { curves, part, segments } of shapes) {
    assert.equal(d.byId[part.id], part);
    assert.equal(
      curves.reduce((n, c) => n + c.xy.length / 2 - 1, 0),
      segments,
    );
  }
}

// Reconstruction for illustration is separate from the raw reference path.
{
  const { Arch } = globalThis.HWMStudio;
  const mesh = Arch.geometry();
  assert.equal(mesh.blood.triangles, 24000);
  assert.equal(mesh.blood.indices.length, 72000);
  assert.ok(mesh.blood.indices.every((id) => id < mesh.blood.count));
  assert.ok(mesh.blood.vertices.every(Number.isFinite));
  assert.ok(Math.abs(mesh.length - 118.088) < 0.002);
  assert.equal(mesh.points.length, 117);
  assert.ok(mesh.radii.every((r) => r > 10.9 && r < 12.4));
  assert.ok(mesh.s.every((v, i, a) => !i || v > a[i - 1]));
  assert.equal(mesh.route(0)[1], 1.346);
  assert.equal(mesh.route(1)[1], 1.346);
  assert.ok(mesh.route(0.5)[1] > 1.383);
  for (const [key, artery] of [
    ['FJ3411', true],
    ['FJ3413', true],
    ['FJ3427', true],
  ]) {
    const part = d.ranges.get(key);
    assert.equal(d.layers[7].vertices[12 * part.layerVertex + 6], Number(artery));
  }
  for (const p of d.parts.filter((p) => p.layer === 7)) {
    if (/vein|caval|portal/.test(p.group)) assert.equal(d.layers[7].vertices[12 * p.layerVertex + 6], 0);
    if (p.group.startsWith('pulmonary') && !p.group.includes('vein'))
      assert.equal(d.layers[7].vertices[12 * p.layerVertex + 6], 1);
  }
  assert.deepEqual(Arch.millimetres, [119, 22]);
  assert.deepEqual(
    Arch.groups.map((g) => g.n),
    [44, 27],
  );
  assert.deepEqual(
    Arch.groups.map((g) => g.speeds.map(([v]) => Math.round(Arch.transit(119, v) * 10))),
    [
      [290, 270, 216],
      [153, 147, 102],
    ],
  );
  assert.deepEqual(
    Arch.example.map((x) => x.times),
    [
      [22.5, 19, 10.1],
      [20.2, 10, 9.1],
    ],
  );
  const { ascending, descending } = Arch.example[0];
  assert.equal(ascending.length, 59);
  assert.equal(descending.length, 59);
  assert.equal(Arch.atFlow(ascending, 160), 378);
  assert.equal(Arch.atFlow(descending, 180), 242);
  assert.ok(ascending.some((x) => x < 0));
  assert.equal(Arch.atFlow(ascending, 170), 0.5 * (ascending[7] + ascending[8]));
  assert.ok(Math.abs(Arch.volume(ascending) - 72.26) < 0.001);
  assert.ok(Math.abs(Arch.volume(descending) - 33.53) < 0.001);

  const instrument = B.create(
    { ...host, clientWidth: 634, clientHeight: 316 },
    { studyLayers: mesh.layers, software: true },
  );
  const angle = Arch.camera(1.35, 0.08, 317, 316);
  const study = {
    levels: [0, 0, 0, 0, 0, 0, 0, 1],
    reveal: false,
    arch: [1, 0.25, 0.1, 0.2],
    reference: { arch: [1, 0.56, 0.1, 0.2] },
  };
  for (const moving of [false, true]) {
    const field = instrument.draw(angle, study, moving);
    assert.notDeepEqual(left, pixels);
    for (const [t, id] of [
      [0, 'FJ3413'],
      [0.5, 'FJ3411'],
      [1, 'FJ3427'],
    ]) {
      const [x, y] = field.project(mesh.route(t));
      assert.equal(instrument.pick(x, y).key, id);
      assert.equal(instrument.pick(x + field.width, y).key, id);
    }
  }
  instrument.draw(angle, { ...study, reference: null, arch: [2, -2, 0, 0] });
  const noFlow = pixels;
  instrument.draw(angle, { ...study, reference: null, arch: [2, -2, 1, 0.66] });
  assert.notDeepEqual(noFlow, pixels);
  instrument.dispose();
}

// Integrate the actual deformed surfaces using the scalar triple product.
// This does not depend on the signed y weights used by the calibration.
{
  const L = globalThis.HWMStudio.Lung;
  const original = R.pulmonaryStudy();
  // Phase markers must track the same surface after the renderer
  // switches between the motion mesh and its subdivided still.
  for (const id of [5, 6]) {
    const moving = L.model(true, original).meshes[id];
    const still = L.model(false, original).meshes[id];
    const route = L.airwayPath(moving);
    const smooth = L.airwayPath(still);
    assert.equal(smooth, L.airwayPath(still));
    assert.equal(route.length, moving.batch.count);
    assert.equal(smooth.length, still.batch.count);
    assert.deepEqual(route, smooth.subarray(0, route.length));
    for (const mesh of [moving, still]) {
      const values = L.airwayPath(mesh);
      const { indices: f, positions: p } = mesh.batch.geometry;
      const live = values.filter((v) => v >= 0);
      // Small isolated components without a path to the inlet remain dark.
      assert.ok(live.length > 0.998 * values.length && live.length < values.length);
      const first = live.reduce((x, y) => Math.min(x, y));
      const last = live.reduce((x, y) => Math.max(x, y));
      assert.ok(id === 5 ? first < 1 && last > 125 && last < 140 : first > 110 && last > 320 && last < 350);
      for (let i = 0; i < f.length; i++) {
        const a = f[i];
        const b = f[i % 3 === 2 ? i - 2 : i + 1];
        if (values[a] < 0 || values[b] < 0) {
          assert.equal(values[a], values[b]);
          continue;
        }
        const edge = Math.hypot(...[0, 1, 2].map((d) => p[3 * a + d] - p[3 * b + d])) * 1000;
        const slack = mesh === moving ? 0.001 : 0.12; // smoothed midpoints can move
        assert.ok(Math.abs(values[a] - values[b]) <= edge + slack);
      }
    }
  }
  assert.throws(() => L.breath(0, 430), RangeError);
  assert.throws(() => L.breath(14, NaN), RangeError);
  assert.throws(() => L.breath(14, 500, 1), RangeError);
  for (const [rate, depth, duty] of [
    [8, 200, 0.25],
    [14, 397, 0.41],
    [55, 3000, 0.6],
  ]) {
    const breath = L.breath(rate, depth, duty);
    assert.equal(breath.ventilation, (depth * rate) / 1000);
    assert.equal(L.sample(breath, 1).volume, 0);
    assert.equal(L.sample(breath, duty).volume, depth);
    const n = 4000;
    let gain = 0,
      loss = 0;
    for (let i = 0; i < n; i++) {
      const { volume, flow } = L.sample(breath, (i + 0.5) / n);
      assert.ok(volume >= 0 && volume <= depth);
      gain += (Math.max(0, flow) * breath.seconds) / n;
      loss += (Math.min(0, flow) * breath.seconds) / n;
    }
    assert.ok(Math.abs(gain - depth) < 0.003 && Math.abs(loss + depth) < 0.003);
  }
  for (const reduced of [false, true]) {
    const model = L.model(reduced, original);
    // Switching between the motion and still models must not lend a
    // neighbour's volume to another lobe. These values come from the same
    // closed-triangle integrations checked below, in mL, rounded to .0001.
    const expected = reduced
      ? [740.9263, 323.3446, 701.4386, 720.9563, 768.7956]
      : [743.3742, 323.3050, 702.0628, 722.9233, 769.2535];
    const again = L.model(reduced, original);
    const other = L.model(!reduced, original);
    for (const [i, lobe] of model.lobes.entries()) {
      assert.equal(again.lobes[i], lobe);
      assert.notEqual(other.lobes[i], lobe);
      assert.ok(Object.isFrozen(lobe) && Object.isFrozen(lobe.coefficients) && Object.isFrozen(lobe.pc));
      assert.ok(Math.abs(lobe.base - expected[i]) < 0.0001, [reduced, i, lobe.base, expected[i]].join('/'));
    }
    // A second study may have the same FMA IDs and different vertices.
    const key = reduced ? 'motion' : 'groups';
    const batches = new Map(original[key]);
    const lobe = original.parts[1].group;
    const { positions, indices } = batches.get(lobe).geometry;
    const taller = positions.map((x, i) => (i % 3 === 1 ? (x - 1.32) * 1.1 + 1.32 : x));
    batches.set(lobe, { geometry: { positions: taller, indices } });
    const changed = L.model(reduced, { ...original, [key]: batches });
    assert.ok(Math.abs(changed.lobes[1].base / model.lobes[1].base - 1.1) < 0.00001);
    assert.equal(changed.lobes[0], model.lobes[0]);
    assert.notEqual(changed.lobes[1], model.lobes[1]);
    assert.deepEqual(
      model.meshes.map((m) => m.fma),
      ['FMA7333', 'FMA7383', 'FMA7337', 'FMA7370', 'FMA7371', 'FMA7394', 'FMA7409', 'FMA66326', 'FMA66643'],
    );
    for (const [mode, limit] of [
      ['free', 3000],
      ['supine', 397],
      ['prone', 455],
    ]) {
      const cal = model.setup(mode);
      assert.ok(cal.base > 3250 && cal.base < 3270);
      assert.ok(Math.abs(cal.posteriorBase / cal.base - 0.5) < 0.0002);
      assert.equal(L.frame(cal, 5000).delta, 3000);
      assert.equal(L.frame(cal, -1).delta, 0);
      if (mode === 'supine') {
        for (const [j, x] of [61, 25, 125, 88, 95].entries()) assert.ok(Math.abs(cal.shares[j] - x / 394) < 1e-7);
        assert.ok(Math.abs(cal.posteriorRatio - 1.401) < 0.001);
      } else if (mode === 'prone') {
        assert.ok(Math.abs(1 / cal.posteriorRatio - 1.15) < 1e-8);
      } else assert.ok(Math.abs(cal.posteriorRatio - 1) < 1e-8);
      let minJ = 1e9,
        maxJ = 0,
        maxErr = 0;
      for (const p of model.meshes.slice(0, 5)) {
        const { positions: v, indices: f } = p.batch.geometry;
        const w = new Float64Array((4 * v.length) / 3),
          t = new Float64Array(v.length),
          tmp = new Float64Array(3);
        for (let j = 0; j < v.length; j += 3)
          L.field(cal.a, v[j] * 1000, v[j + 1] * 1000, v[j + 2] * 1000, w, (4 * j) / 3);
        for (const ratio of [0, 0.25, 0.5, 0.75, 1]) {
          const frame = L.frame(cal, ratio * limit);
          for (let j = 0; j < v.length; j += 3) {
            const k = (4 * j) / 3;
            L.point(v[j] * 1000, v[j + 1] * 1000, v[j + 2] * 1000, w, k, frame, tmp);
            t[j] = tmp[0];
            t[j + 1] = tmp[1] - 1320;
            t[j + 2] = tmp[2];
            const J = frame.radius ** 2 * (1 + frame.shift * w[k + 2]);
            minJ = Math.min(minJ, J);
            maxJ = Math.max(maxJ, J);
          }
          let vol = 0;
          for (let i = 0; i < f.length; i += 3) {
            const a = 3 * f[i],
              b = 3 * f[i + 1],
              c = 3 * f[i + 2];
            for (let j = 0; j < 3; j++) {
              const k = (j + 1) % 3,
                r = (j + 2) % 3;
              vol += t[a + j] * (t[b + k] * t[c + r] - t[b + r] * t[c + k]);
            }
          }
          maxErr = Math.max(
            maxErr,
            Math.abs(vol / 6000 - model.lobes[p.id].base - ratio * limit * cal.shares[p.id]),
          );
        }
      }
      assert.ok(minJ >= 0.9999 && maxJ < 2 && maxErr < 1e-6, [reduced, mode, minJ, maxJ, maxErr].join('/'));
    }
  }
}

// Re-integrate the moving geometry, including the closed volume display.
{
  for (const key of ['gastric_data', 'gastric', 'gastric_fill', 'gastric_render'])
    require(path.join(assets, 'hwm_' + key + '.js'));
  const { Gastric: G, GastricData: C, GastricFill: F, GastricRenderer: V } = globalThis.HWMStudio;
  function emittedVolume(m) {
    // Integrate signed tetrahedra after the display's float32 packing.
    const v = m.vertices,
      f = m.indices;
    let ml = 0;
    for (let i = 0; i < f.length; i += 3) {
      const a = f[i] * 12,
        b = f[i + 1] * 12,
        c = f[i + 2] * 12;
      for (let j = 0; j < 3; j++) {
        const k = (j + 1) % 3,
          q = (j + 2) % 3;
        ml += v[a + j] * (v[b + k] * v[c + q] - v[b + q] * v[c + k]);
      }
    }
    return ml / 6000;
  }
  for (let detail of [1, 2]) {
    const state = G.create(detail),
      m = state.meshes[0];
    assert.equal(m.faces.length / 3, detail === 1 ? 7240 : 28960);
    assert.ok(Math.abs(m.raw - 566.5149) < 0.0002);
    assert.ok(Math.abs(G.volume(m.rest, m.faces) - state.geo.base) < 1e-8);
    assert.equal(G.measured(C.volume.arms[1], 120), 429);
    assert.equal(G.measured(C.volume.arms[0], 0), 718.55);
    assert.throws(() => G.measured(C.volume.arms[0], 361));
    for (const study of C.motion) {
      const [speed] = study.speed,
        [cpm] = study.cpm;
      // The crest must move toward the pylorus with the specified delay.
      assert.ok(Math.abs(G.wave(0.25, study, 1) - G.wave(0.25 + cpm / 60, study, 1 - speed)) < 1e-9);
      const samples = [];
      for (let t = 0; t < 100; t++) {
        G.update(state, F.capacity, t / 100, study);
        assert.ok(Math.abs(G.volume(m.positions, m.faces) - F.capacity) < 1e-6);
        samples.push(G.slice(m).cm2);
        if (t % 10 === 0) {
          const ml = G.measured(C.volume.arms[t % 3], t * 4);
          for (const upright of [true, false]) {
            const plane = F.solve(m, ml, upright);
            const fill = F.contents(m, plane);
            assert.ok(plane.area > 0 && plane.level < plane.max && plane.level > plane.min);
            assert.ok(Math.abs(emittedVolume(fill) - ml) < 0.0001);
            assert.ok(Math.abs(F.integral(plane.v, plane.max).ml - F.capacity) < 1e-6);
            for (let i = 0; i < fill.vertices.length; i += 12) {
              const p = fill.vertices,
                h = p[i + 1] * plane.y + p[i + 2] * plane.z;
              assert.ok(h - plane.level < 1e-5);
              if (p[i + 9] === 8) assert.ok(Math.abs(h - plane.level) < 1e-5);
            }
          }
        }
      }
      const sorted = samples.slice().sort((a, b) => b - a),
        ref = (sorted[4] + sorted[5]) / 2;
      const mean = samples.reduce((a, v) => a + Math.max(0, 1 - v / ref), 0);
      assert.ok(Math.abs(mean - study.occlusion[0]) < (detail === 1 ? 1.8 : 0.5), String(mean));
    }
    const wall = V.update(state, V.topology(state, 'wall', 3));
    const probe = V.hit(wall, (x, y, z) => [x, y, z], 65, 0);
    assert.equal(probe.type, 2);
    assert.equal(probe.organ, 0);
    const [x, y] = probe.at();
    assert.ok(Math.abs(x - 65) < 1e-6 && Math.abs(y) < 1e-6);
    assert.equal(
      V.hit(wall, (x, y, z) => [x, y, z], 999, 999),
      null,
    );
    assert.ok(V.topology(state, 'outer', 3, true).indices.length > V.topology(state, 'outer', 3).indices.length);
  }
}

require(path.join(assets, 'hwm_sleep_data.js'));
require(path.join(assets, 'hwm_sleep_head.js'));
const { SleepHead: head, SleepData: sleep } = globalThis.HWMStudio;
const scalp = head.geometry();
assert.ok(scalp.path.total > 0.35 && scalp.path.total < 0.354);
assert.deepEqual(head.names, ['Fpz', 'Cz', 'Pz', 'Oz']);
for (const [i, site] of scalp.sites.entries()) {
  assert.ok(Math.abs(Math.hypot(...site.normal) - 1) < 1e-10);
  assert.deepEqual(site.point, scalp.path.at([0.1, 0.5, 0.7, 0.9][i]));
  if (i) assert.ok(site.point[2] < scalp.sites[i - 1].point[2]);
  const { project } = B.frame(head.camera(1.14, -0.29, 360, 320), 360, 320);
  const [x, y] = project(site.top);
  assert.ok(x > 0 && y > 0 && x < 360 && y < 320);
}
for (let k = 0; k <= 2; k++) {
  assert.ok(head.state(0, k).levels[6] > head.state(0, k).levels[5]);
  assert.ok(head.state(1, k).levels[6] < head.state(1, k).levels[5]);
}
for (const i of [5, 6]) {
  const layer = scalp.layers[i];
  assert.equal(layer.triangles * 3, layer.indices.length);
  assert.ok(layer.indices.every((x) => x < layer.count));
  assert.ok(layer.vertices.every(Number.isFinite));
}
assert.deepEqual(
  sleep.evaluation.map((q) => q.mae[2]),
  [17.6, 21.03],
);
assert.equal(sleep.fit.totalPeople + sleep.evaluation[0].totalPeople, 78);
for (const cohort of sleep.cohorts) {
  assert.equal(cohort.stage.length, 36);
  assert.ok(cohort.stage.every((s) => s.length === 5 && Math.abs(100 - s.reduce((a, b) => a + b)) < 0.03));
  for (const i of [0, 1]) {
    assert.equal(cohort.slow[i].length, 36);
    assert.ok(cohort.count[i].every((v) => v >= 10 && v <= cohort.people));
    assert.ok(cohort.bands[i].every((row) => row.length === 19 && row.every(Number.isFinite)));
  }
}
