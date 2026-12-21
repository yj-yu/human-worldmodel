'use strict';
const assert = require('node:assert/strict');
for (const s of ['math', 'atlas_data', 'skin_model', 'atlas_renderer', 'glomerulus_data'])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + s + '.js');
const {
  AtlasRenderer,
  GlomerularCast: { meta, cells },
} = globalThis.HWMStudio;
const { positions: p, indices: t, normals: n, extra, uv } = AtlasRenderer.decodeGlomerulus();
const count = p.length / 3;
assert.equal(count, meta.surface.vertices);
assert.equal(t.length / 3, meta.surface.triangles);
assert.equal(extra.length, 2 * count);
const seen = new Set();
const components = Int32Array.from({ length: count }, (_, i) => i);
function leader(i) {
  while (i !== components[i]) {
    components[i] = components[components[i]];
    i = components[i];
  }
  return i;
}
function edge(a, b) {
  assert.ok(a < count && a !== b);
  const k = a * count + b;
  assert(!seen.has(k));
  seen.add(k);
  components[leader(a)] = leader(b);
}
let volume6 = 0;
for (let k = 0; k < t.length; k += 3) {
  const a = t[k],
    b = t[k + 1],
    c = t[k + 2];
  edge(a, b);
  edge(b, c);
  edge(c, a);
  const [x, y, z] = p.subarray(a * 3, a * 3 + 3);
  const [i, j, h] = p.subarray(b * 3, b * 3 + 3);
  const [u, v, w] = p.subarray(c * 3, c * 3 + 3);
  volume6 += x * (j * w - h * v) + y * (h * u - i * w) + z * (i * v - j * u);
}
for (const k of seen) assert(seen.has((k % count) * count + Math.floor(k / count)));
assert.equal(Math.round(volume6 / 6), meta.surface.volume);
assert(Math.abs(volume6 / 6 / meta.source.volume - 1) < 0.002);
assert.equal(1 - (count - seen.size / 2 + t.length / 3) / 2, meta.links - meta.nodes + 1);
const ranges = Array.from({ length: 7 }, () => [Infinity, -Infinity]);
for (let k = 0; k < count; k++) {
  assert.equal(leader(k), leader(0));
  assert(Math.abs(Math.hypot(...n.subarray(k * 3, k * 3 + 3)) - 1) < 0.00001);
  assert(uv[k * 2 + 1] >= 0.25 && uv[k * 2 + 1] <= 1);
  const a = ranges[extra[k * 2]],
    phase = extra[k * 2 + 1];
  a[0] = Math.min(a[0], phase);
  a[1] = Math.max(a[1], phase);
}
assert.equal(ranges[0][0], 0);
assert.equal(ranges[6][1], 255);
for (let i = 1; i < 7; i++) {
  assert(ranges[i][0] > ranges[i - 1][0]);
  assert(ranges[i][1] > ranges[i - 1][1]);
}
assert.equal(cells.length, 112);
for (const c of cells) {
  assert([93, 114].includes(c.length));
  for (const k of [3, 6]) assert(Math.abs(Math.hypot(...c.slice(k, k + 3)) - 64) < 1);
  for (let i = 9; i < c.length; i += 21) {
    assert.deepEqual(c.slice(i, i + 3), c.slice(9, 12));
    for (let k = i + 3; k < i + 21; k += 3)
      assert(Math.hypot(...c.slice(k, k + 3).map((a, j) => a - c[k + j - 3])) < 6 * 64);
  }
}
