'use strict';
const assert = require('node:assert/strict');
for (const key of ['mesh', 'map', 'room', 'breeze', 'air'])
  require('../src/human_worldmodel/studio3d/assets/hwm_home_' + key + '.js');
const { HomeAir: A, HomeBreeze: B, HomeMesh: M, HomeRoom: R } = globalThis.HWMStudio;
const parts = R.build().filter((p) => p.breeze);
assert.equal(parts.filter((p) => p.breeze === 'curtain').length, 4);
assert.equal(parts.filter((p) => p.breeze === 'leaf').length, 75);
const { geometry, pose } = B.create(parts);
const now = geometry.vertices,
  rest = now.slice();
const baseline = M.arrays(parts);
assert.deepEqual(geometry.indices, baseline.indices);
const frame = (t, opening = 100, maxAch = 3, breezeReverse = false) =>
  B.sample({ opening, shown: { maxAch }, breezeTime: t, breezeReverse });
assert.equal(frame(0, 0), null);
assert.equal(pose(null), false);
assert.equal(B.sample({ opening: 100, cabinet: 1 }), null);
assert.equal(frame(0).gain, 1);
assert.ok(Math.abs(frame(0).flow - (2.5 * A.volume) / 3600) < 1e-13);
assert.equal(frame(0, 50).flow, 0.5 * frame(0).flow);
assert.ok(frame(0, 100, 3).gain < frame(0, 100, 10).gain);
assert.equal(
  B.sample({ opening: 50, shown: { maxAch: 4 }, maxAch: 2, weatherTime: 9 }).key,
  frame(9, 50, 2).key,
);

const length = (v, k, q) => Math.hypot(v[k] - v[q], v[k + 1] - v[q + 1], v[k + 2] - v[q + 2]);
let offset = 0;
const pins = [],
  links = [],
  tips = [];
for (const { nx, ny, breeze } of parts) {
  const cloth = breeze === 'curtain';
  const stride = (nx + 1) * 13;
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const k = offset + j * stride + 13 * i;
      for (let m = 0; m < 13; m++) {
        if (m === 9 || m === 10) {
          assert.equal(Math.floor(rest[k + m] + 0.25), baseline.vertices[k + m]);
        } else assert.equal(rest[k + m], baseline.vertices[k + m]);
      }
      // The row holding the rail or petiole never moves. Each warp
      // edge, midrib segment and leaf cross section keeps its length.
      if (j === (cloth ? ny : 0)) pins.push(k);
      if (j && (cloth || i === nx / 2)) links.push([k, k - stride, length(rest, k, k - stride)]);
      if (!cloth && i) links.push([k, k - 13, length(rest, k, k - 13)]);
    }
  }
  tips.push(offset + (cloth ? 0 : ny) * stride + 13 * (nx >> 1));
  offset += stride * (ny + 1);
}
const maxima = new Float64Array(parts.length);
let largestError = 0;
for (let j = 0; j < 180; j++) {
  const f = frame(
    j * 0.147,
    j < 80 ? 100 : 1 + ((37 * j) % 100),
    j < 80 ? 10 : 1 + 0.5 * (j % 19),
    !!(j % 2),
  );
  assert.ok(pose(f));
  assert.ok(!pose(f));
  for (const k of pins) for (let i = 0; i < 6; i++) assert.equal(now[k + i], rest[k + i]);
  for (let k = 0; k < now.length; k += 13) {
    assert.ok(Math.abs(Math.hypot(now[k + 3], now[k + 4], now[k + 5]) - 1) < 2e-6);
    for (let i = 6; i < 13; i++) assert.equal(now[k + i], rest[k + i]);
    if (now[k + 9] < 4) {
      assert.ok(now[k + 1] > 0.016);
      assert.ok(now[k + 2] > -3.698);
    }
  }
  for (const [a, b, target] of links)
    largestError = Math.max(largestError, Math.abs(length(now, a, b) - target));
  for (const [i, k] of tips.entries()) {
    const d = Math.hypot(now[k] - rest[k], now[k + 1] - rest[k + 1], now[k + 2] - rest[k + 2]);
    maxima[i] = Math.max(maxima[i], d);
  }
}
assert.ok(largestError < 1e-6);
assert.ok(maxima.every((x) => x > 0.001 && x < 0.42));
pose(frame(1.25));
const sample = now.slice();
const near = tips[2];
assert.ok(now[near + 2] - rest[near + 2] > 0.03);
pose(frame(1.25, 100, 3, true));
assert.ok(now[near + 2] < rest[near + 2]);
pose(frame(14));
pose(frame(1.25));
assert.deepEqual(now, sample);
assert.ok(pose(null));
assert.deepEqual(now, rest);

// Along the rail the fabric can unfold independently of the window.
// Check every slider stop without wind, then bend the same material.
const mesh = M.create();
R.curtains(mesh);
const cloth = mesh.patches;
const study = B.create(cloth);
const fabric = study.geometry.vertices;
const folded = fabric.slice();
assert.deepEqual(folded, rest.slice(0, folded.length));
const width = cloth[0].nx + 1,
  row = width * 13,
  count = (cloth[0].ny + 1) * row;
let gap = 0;
for (let curtains = 1; curtains <= 100; curtains++) {
  const s = B.sample({ curtains, opening: 0 });
  assert.ok(study.pose(s));
  assert.equal(s.flow, 0);
  assert.equal(study.pose(B.sample({ curtains, opening: 0, weatherTime: 99 })), false);
  assert.deepEqual(fabric.subarray(0, 2 * count), folded.subarray(0, 2 * count));
  const span = fabric[2 * count + row - 13] - fabric[2 * count];
  assert.ok(span > gap && span < 0.9);
  gap = span;
  const top = [];
  for (let p = count * 2; p < fabric.length; p += 13) {
    const onPanel = p % count;
    if (p % row) {
      assert.ok(fabric[p] > fabric[p - 13]);
      assert.ok(Math.abs(length(fabric, p, p - 13) - length(folded, p, p - 13)) < 2e-7);
    }
    if (onPanel >= row) assert.ok(Math.abs(length(fabric, p, p - row) - length(folded, p, p - row)) < 2e-7);
    if (onPanel >= count - row) top.push([p, fabric[p], fabric[p + 1], fabric[p + 2]]);
    assert.ok(Math.abs(Math.hypot(fabric[p + 3], fabric[p + 4], fabric[p + 5]) - 1) < 2e-6);
  }
  study.pose(B.sample({ curtains, opening: 100, breezeTime: curtains / 12, maxAch: 10 }));
  for (const [p, x, y, z] of top) assert.ok(fabric[p] === x && fabric[p + 1] === y && fabric[p + 2] === z);
  for (let p = count * 2; p < fabric.length; p += 13) {
    if (p % count >= row) assert.ok(Math.abs(length(fabric, p, p - row) - length(folded, p, p - row)) < 1e-6);
    assert.ok(fabric[p + 1] > 0.012 && fabric[p + 2] > -3.698);
  }
}
assert.ok(gap > 0.81);
study.pose(null);
assert.deepEqual(fabric, folded);
