'use strict';
// These checks operate on the atlas surfaces, independent of the
// numbers in the viewer. The subject and the reference atlas differ.
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer lv_data lv cardiac_data cardiac_motion body_heart dynamics world_view heart_view'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio;
const { Ventricle: V, CardiacMotion: C } = S;
const m = C.model();
assert.equal(m.parts.length, 84);
assert.equal(
  m.parts.reduce((s, p) => s + p.m, 0),
  560976,
);
assert.equal(m.parts.filter((p) => p.group === 'valves').length, 11);
assert.equal(m.byId.size, m.parts.length);
assert.equal(m.byKey.size, m.parts.length);
assert.throws(() => m.read(1.2), RangeError);
assert.throws(() => m.read(NaN), RangeError);
const near = (x, y, e = 0.001) => assert.ok(Math.abs(x - y) < e, x + ' vs ' + y);
// Integrate oriented areas times the X-coordinate of their centroids.
// This uses the divergence theorem with field (x, 0, 0).
function integral(part, t, orientation = false) {
  const { positions: r, indices: f } = part.geometry;
  const v = m.pose(part, t);
  let sum = 0;
  for (let i = 0; i < f.length; i += 3) {
    const a = 3 * f[i],
      b = 3 * f[i + 1],
      c = 3 * f[i + 2];
    const ux = v[b] - v[a],
      uy = v[b + 1] - v[a + 1],
      uz = v[b + 2] - v[a + 2];
    const vx = v[c] - v[a],
      vy = v[c + 1] - v[a + 1],
      vz = v[c + 2] - v[a + 2];
    const area = uy * vz - uz * vy;
    sum += (v[a] + v[b] + v[c]) * area;
    if (!orientation) continue;
    const U = r[b] - r[a],
      T = r[b + 1] - r[a + 1],
      W = r[b + 2] - r[a + 2];
    const P = r[c] - r[a],
      Q = r[c + 1] - r[a + 1],
      R = r[c + 2] - r[a + 2];
    const cos =
      area * (T * R - W * Q) + (uz * vx - ux * vz) * (W * P - U * R) + (ux * vy - uy * vx) * (U * Q - T * P);
    if (!(cos > 0)) assert.fail(part.key + ' changes triangle orientation at ' + t);
  }
  return sum * (1e6 / 6);
}
const initial = C.keys.map((key) => integral(m.byKey.get(key), 0));
[98.637565, 117.576311, 52.402465, 84.819795].forEach((v, i) => near(initial[i], v, 1e-5));
for (let i = 0; i <= 40; i++) {
  const t = i / 40;
  const { ml, diastole, leftFraction, ejected, rightEjected } = m.read(t);
  const dv = ((initial[0] * V.sample.ef) / 100) * t;
  const changes = [-dv, -dv, (dv * 21.8) / 51.9, (dv * 26.9) / 50.6];
  near(ejected, rightEjected);
  near(leftFraction, 1 - (V.sample.ef / 100) * t, 0.00001);
  for (const [j, key] of C.keys.entries()) {
    const x = integral(m.byKey.get(key), t);
    near(diastole[j], initial[j], 1e-6);
    near(ml[j], x, 1e-7);
    near(x, initial[j] + changes[j]);
  }
}
for (const p of m.parts) {
  const { positions: r } = p.geometry;
  assert.equal(S.AtlasData.REF_INDEX[p.id - 1][0], p.key);
  assert.deepEqual(m.pose(p, 0), r);
  const wall = ['heart', 'valves'].includes(p.group),
    size = integral(p, 0);
  for (const phase of [0.05, 0.25, 0.5, 0.75, 0.9, 1]) {
    const vol = integral(p, phase, true);
    if (wall) near(vol, size);
    const point = m.point(r.subarray(0, 3), phase);
    const moved = m.pose(p, phase);
    point.forEach((value, k) => near(moved[k], value, 1e-7));
  }
  assert.deepEqual(m.pose(p, 0), r);
}
for (const phase of [0, 0.01, 0.18, V.peak, 0.41, 0.59, 0.704, 0.87, 0.93, 1]) {
  const pump = V.wave(phase);
  const q = m.read(pump);
  for (const sv of [48, 82, 105]) {
    const subject = V.beat(74, sv);
    near(q.leftFraction * subject.full, V.ml(subject, phase));
  }
}

// Direct oriented intersection sum, independent of the renderer's plane
// basis, crossing sort, cap triangles, and sweep. Cast coordinates are metres.
function directSection(part, t, plane) {
  const p = m.pose(part, t);
  const f = part.geometry.indices;
  const [a, b, c, d] = plane;
  const dist = new Float64Array(p.length / 3);
  for (let i = 0; i < p.length; i += 3) dist[i / 3] = a * p[i] + b * p[i + 1] + c * p[i + 2] + d;
  let total = 0;
  for (let i = 0; i < f.length; i += 3) {
    let start = null,
      end = null;
    for (let j = 0; j < 3; j++) {
      const x = f[i + j],
        y = f[i + ((j + 1) % 3)];
      if (dist[x] < 0 === dist[y] < 0) continue;
      const k = dist[x] / (dist[x] - dist[y]);
      const pos = [0, 1, 2].map((h) => p[x * 3 + h] + k * (p[y * 3 + h] - p[x * 3 + h]));
      if (dist[x] < 0) start = pos;
      else end = pos;
    }
    if (!start) continue;
    const [x, y, z] = start,
      [u, v, w] = end;
    total += a * (y * w - z * v) + b * (z * u - x * w) + c * (x * v - y * u);
  }
  return Math.abs(total) * 5000;
}
const H = S.BodyHeart;
for (const kind of ['four', 'short']) {
  for (const depth of [-24, -7, 0, 11, 24]) {
    for (const pump of [0, 0.41, 1]) {
      const frame = H.scene(kind, pump, depth);
      assert.equal(frame, H.scene(kind, pump, depth));
      const { clip, cap, layer } = frame;
      const dist = (v, i = 0) => v[i] * clip[0] + v[i + 1] * clip[1] + v[i + 2] * clip[2] + clip[3];
      assert.equal(layer.triangles, 533184);
      assert.equal(layer.pump, pump);
      assert.equal(layer.records.length, 80);
      assert.ok(cap.count > 0 && cap.count % 3 === 0);
      near(Math.hypot(...clip.slice(0, 3)), 1, 1e-10);
      for (const [j, key] of C.keys.entries()) {
        const x = directSection(m.byKey.get(key), pump, clip);
        near(cap.areas[j], x, 0.0002);
        if (x > 0.05) {
          assert.ok(cap.markers[j]);
          near(dist(cap.markers[j]), 0, 1e-7);
        }
      }
      const v = cap.vertices;
      for (let i = 0; i < v.length; i += 12) {
        near(dist(v, i), 0, 1e-7);
        near(v[i + 3] * clip[0] + v[i + 4] * clip[1] + v[i + 5] * clip[2], -1, 1e-7);
        assert.ok(m.byId.has(v[i + 10] % 4096));
      }
    }
  }
}
for (const [kind, n, t] of [
  ['valves', 16, 155168],
  ['casts', 4, 27792],
  ['surface', 69, 394072],
]) {
  const f = H.scene(kind, 0.85);
  assert.equal(f.cap, null);
  assert.deepEqual(f.clip, [0, 0, 0, 1]);
  assert.equal(f.layer.triangles, t);
  assert.equal(f.layer.records.length, n);
  assert.equal(f.layer.indices.length, 3 * t);
  for (let i = 0; i < f.layer.count; i += 173) {
    const v = f.layer.vertices,
      j = i * 12;
    near(Math.hypot(v[j + 3], v[j + 4], v[j + 5]), 1, 1e-6);
  }
}
assert.throws(() => H.scene('unknown', 0.5), RangeError);
assert.throws(() => H.scene('four', 0.5, 25), RangeError);
assert.throws(() => H.scene('short', -1), RangeError);
assert.throws(() => H.scene('casts', NaN), RangeError);
// Preparing a second phase must never overwrite the first panel.
const bytes = (v) => Buffer.from(v.buffer, v.byteOffset, v.byteLength);
for (const mode of ['four', 'short', 'surface', 'casts', 'valves']) {
  const main = H.scene(mode, 0.1);
  const before = main.layer.vertices.slice();
  const reference = H.scene(mode, 0.96, 0, true);
  assert.equal(reference.layer.indices, main.layer.indices);
  assert.notEqual(reference.layer.vertices.buffer, main.layer.vertices.buffer);
  assert.equal(main.layer.pump, 0.1);
  assert.ok(bytes(main.layer.vertices).equals(bytes(before)));
  assert.equal(H.scene(mode, 0.1), main);
  assert.ok(!bytes(reference.layer.vertices).equals(bytes(main.layer.vertices)));
  const second = reference.layer.vertices.slice();
  H.scene(mode, 0.4);
  assert.ok(bytes(reference.layer.vertices).equals(bytes(second)));
  assert.equal(H.scene(mode, 0.96, 0, true), reference);
}
const view = S.HeartView;
const breath = { hr: 92, rate: 21, phase: 0.93 };
const forward = view.seek(breath, 0.1, 0.6);
near(forward.seconds, 30 / 92, 1e-10);
near(forward.breath, 0.93 + 10.5 / 92 - 1, 1e-10);
near(view.seek({ ...breath, phase: forward.breath }, 0.6, 0.1).breath, 0.93, 1e-10);
assert.throws(() => view.seek(breath, 0.5, 1.1), RangeError);
assert.throws(() => view.seek(breath, NaN, 0.5), RangeError);
