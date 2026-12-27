'use strict';
// Exercise the exact triangle stream used by the body and magnifier.
// Nothing here requires a clinical record, a network or a GPU.
const assert = require('node:assert/strict');
for (const file of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections dynamics world_view pair_organs tract_view gait_rig home_section home_lumen home_slice'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + file + '.js');
const {
  Body: B,
  BodyTract: T,
  TractView: V,
  Dynamics: D,
  Urinary: U,
  GaitRig: R,
  Sections,
} = globalThis.HWMStudio;
const near = (x, y, e = 1e-6) => assert.ok(Math.abs(x - y) < e, x + ' vs ' + y);
const model = B.anatomy(),
  tract = T.build(),
  bladder = model.ranges.get('FJ3149');
assert.equal(tract.members.size, 6);
assert.equal(tract.ranges.get(bladder.key).m, 14464);
const pick = (id) => model.byId[id];
const raw = model.layers[4].vertices.slice();
for (const coarse of [false, true]) {
  const original = B.anatomy(coarse).layers;
  const layers = T.layers(original);
  assert.ok(layers.every((l, i) => (i === 4 ? l !== original[i] : l === original[i])));
  const { indices, vertices, tract: s } = layers[4];
  for (const [i, j] of indices.entries()) {
    assert.ok(12 * j < vertices.length);
    assert.equal(T.contains(pick(vertices[j * 12 + 10] & 4095)), i < s.limit);
  }
  const pose = R.bind(layers[4]);
  const row = tract.ranges.get(bladder.key);
  const start = original[4].count + row.layerVertex;
  const faces = indices.slice(row.layerStart, row.layerStart + row.m * 3).map((i) => i - start);
  assert.ok(faces.every((i) => i < row.n));
  for (let i = start; i < start + row.n; i++) {
    assert.equal(pose[8 * i], 0);
    assert.equal(pose[8 * i + 4], 255);
  }
  for (const volume of [0, 39.99, 40, 60, 100, 173.4, 296.73, 500, 550, 890, 60]) {
    const state = T.shape(volume),
      { vertices: v } = s.project(volume, false);
    const coords = Float64Array.from(
      { length: 3 * row.n },
      (_, i) => v[(start + Math.floor(i / 3)) * 12 + (i % 3)] * 1000,
    );
    const outer = U.measure(coords, faces).volume;
    near(outer - U.wall, state.shown, 0.0001);
    near(outer * state.inner ** 3, state.shown, 0.0001);
    near(Math.min(...coords.filter((_, i) => i % 3 === 1)), U.pivot[1], 0.0001);
    assert.deepEqual(v.subarray(s.offset / 4), s.vertices(volume));
    assert.deepEqual(
      T.center(bladder, volume),
      state.center.map((x) => x * 0.001),
    );
    assert.ok(s.project(volume, true).indices.length === s.limit);
  }
  assert.deepEqual(model.layers[4].vertices, raw);
}
const view = B.presets.tract,
  slice = Sections.slicer();
const at = (mm, ml, only = true) => slice({ axis: 1, at: mm }, view, 0, 0.38, 550, ml, only);
const part = (shapes) => shapes.find((s) => s.part === bladder);
assert.ok(!part(at(925, 40)));
assert.ok(part(at(925, 425)).curves.every((c) => c.closed));
assert.ok(!part(at(925, 40)));
assert.ok(at(1102, 340).every((s) => s.part.layer !== 4 || T.contains(s.part)));
assert.ok(at(1102, 340, false).some((s) => s.part.layer === 4 && !T.contains(s.part)));
// The one-minute ledger must never send a future sample into the anatomy.
const events = [
  D.makeEvent('water', 0, { amount: 430 }),
  D.makeEvent('meal', 4, { amount: 60, duration: 12 }),
  D.makeEvent('void', 80, { amount: 60 }),
  D.makeEvent('void', 110, { amount: 100 }),
];
const run = D.plan({}, events),
  prefix = D.plan({}, events.slice(0, 2), run.n);
const before = Array.from(run.data.bladder);
for (const t of [0, 4, 8, 30, 77, 79]) assert.deepEqual(V.read(run, t), V.read(prefix, t));
for (const sample of run.samples) {
  const t = sample.at,
    pre = V.read(run, t, 0);
  for (let j = 0; j <= 100; j++) {
    const q = V.read(run, t, j / 100);
    near(q.volume + q.output, pre.volume);
    near(q.glucose + q.mass, pre.mass);
    if (q.volume > 0) near(q.bladder, pre.bladder);
    else assert.equal(q.bladder, null);
  }
  near(V.read(run, t).volume, sample.remaining);
  near(V.read(run, t).volume, run.data.bladder[t]);
  near(V.read(run, t).glucose, sample.mg);
}
assert.deepEqual(Array.from(run.data.bladder), before);
assert.throws(() => V.read(run, -1), RangeError);
assert.throws(() => V.read(run, 0, 1.1), RangeError);
assert.throws(() => T.shape(-1), RangeError);
// Exercise the actual software projection. Swapping the panes must
// invalidate the old depth / pick image even when the camera is fixed.
// The section shader receives two disjoint meshes, both pickable as
// FJ3149. Compare rendered triangle areas with separate integrals on
// the full 3D shells. Reversing the camera swaps the two partitions.
for (const v of [40, 73.8, 164, 256.722, 526, 550]) {
  for (const [axis, at] of [
    [0, 0],
    [0, -17],
    [1, 896],
    [2, 0],
    [1, 904],
    [2, -8],
    [1, 865],
    [1, 921],
    [1, 941],
    [2, 36],
  ]) {
    const a = T.split(v, 9.8, { axis, at, flip: false });
    const b = T.split(v, 9.8, { axis, at, flip: true });
    near(a.left + b.left, v);
    near(a.leftMass + b.leftMass, 9.8);
    near(a.left, b.removed);
    near(a.wall, b.wall);
    near(a.fluid, b.fluid);
    const plane = [0, 0, 0, at * 0.001];
    plane[axis] = -1;
    const cap = T.section(v, plane);
    assert.equal(
      T.section(
        v,
        plane.map((x) => -x),
      ),
      cap,
    );
    if (!cap) {
      near(a.fluid + a.wall, 0);
      continue;
    }
    const areas = [0, 0];
    const x = cap.vertices;
    assert.equal(x.length % 36, 0);
    const u = (axis + 1) % 3,
      w = (axis + 2) % 3;
    for (let j = 0; j < x.length; j += 36) {
      const kind = Math.floor(x[j + 10] / 4096) - 16;
      assert.ok(kind === 0 || kind === 1);
      for (let k = j; k < j + 36; k += 12) {
        near(x[k + axis] * 1000, at, 0.0001);
        assert.equal(x[k + 10], bladder.id + 4096 * (16 + kind));
      }
      const diff = (i, l) => x[j + i + l] - x[j + i];
      areas[kind] += 5e5 * Math.abs(diff(u, 12) * diff(w, 24) - diff(u, 24) * diff(w, 12));
    }
    near(areas[0], a.wall, 0.014);
    near(areas[1], a.fluid, 0.014);
    near(cap.wall, a.wall, 0.01);
    near(cap.fluid, a.fluid, 0.01);
  }
}
assert.equal(T.section(330, [0, 0, 0, 1]), null);
assert.ok(part(at(896, 164)).fluid.curves.every((c) => c.closed));
for (const v of [0, 39.99, 550.01, 999]) {
  assert.equal(T.section(v, [0, -1, 0, 0.896]), null);
  assert.equal(T.split(v, 0, { axis: 1, at: 896 }), null);
  assert.ok(!part(at(896, v)).fluid);
}

let shot;
const ctx = {
  createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
  putImageData(image) {
    shot = image;
  },
};
function canvas() {
  return {
    style: {},
    setAttribute() {},
    remove() {},
    getContext: (k) => (k === '2d' ? ctx : null),
    cloneNode: canvas,
  };
}
const host = {
  clientWidth: 580,
  clientHeight: 472,
  ownerDocument: { createElement: canvas },
  appendChild() {},
};
const body = B.create(host, { software: true, tract: true });
const camera = { ...B.initialView(), yaw: 0, y: -0.066, zoom: 4 };
const isBladder = (frame, column) => {
  const [x, y] = frame.project([0, 0.925, 0]);
  return body.pick(x + column * frame.width, y)?.key === bladder.key;
};
const lens = { levels: view, bladder: 440, tractOnly: true, reveal: false };
for (const [a, b] of [
  [40, 440],
  [440, 40],
  [40, 40],
  [440, 440],
]) {
  const frame = body.draw(camera, { ...lens, bladder: b, reference: { bladder: a } });
  assert.equal(isBladder(frame, 0), a === 440);
  assert.equal(isBladder(frame, 1), b === 440);
}
const systems = Array.from({ length: 3 }, () => ({ levels: view, reveal: false }));
for (const fill of [40, 440, 40]) {
  const frame = body.draw(camera, { ...lens, systems, bladder: fill });
  for (let i = 0; i < 3; i++) assert.equal(isBladder(frame, i), fill === 440);
}
// The cap must be visible in the actual software fallback and share
// the wall's identity. It disappears at the empty-shape limit.
const top = { ...camera, y: 0, zoom: 6, pitch: -Math.PI / 2 };
function checkCap(v) {
  const frame = body.draw(top, {
    ...lens,
    levels: [0, 0, 0, 0, 1, 0, 0, 0],
    bladder: v,
    plane: [0, -1, 0, 0.896],
  });
  const [x, y] = frame.project([0, 0.896, 0]);
  assert.equal(body.pick(x, y)?.key, bladder.key);
  const i =
    4 *
    (Math.floor((y * shot.height) / frame.height) * shot.width + Math.floor((x * shot.width) / frame.width));
  const [red, green] = shot.data.slice(i, i + 2);
  assert.equal(green > red, v >= 40 && v <= 550);
}
for (const v of [164, 0, 264, 40, 0]) checkCap(v);
body.dispose();
