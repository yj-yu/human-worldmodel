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

// Both renderers share surface data, a common signed depth axis and
// independent projections in micrometres (micro) and millimetres (macro).
for (const s of ['urinary_data', 'urinary', 'renal_surfaces', 'renal_renderer'])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + s + '.js');
const { RenalSurfaces: R, RenalRenderer: draw } = globalThis.HWMStudio;
const tiny = R.corpuscle(),
  full = R.tract();
assert.deepEqual(
  tiny.meshes.map((m) => m.layer),
  ['blood', 'cells', 'shell'],
);
const types = new Set();
for (const m of tiny.meshes.concat(full.meshes)) {
  const { positions, indices, normals, data } = m;
  const len = positions.length / 3;
  assert.equal(data.length, 4 * len);
  assert.equal(normals.length, len * 3);
  assert(indices.every((i) => i < len));
  assert(data.every(Number.isFinite) && positions.every(Number.isFinite));
  for (let j = 0; j < len; j++) {
    assert(Math.abs(1 - Math.hypot(...normals.subarray(3 * j, 3 * j + 3))) < 1e-4);
    types.add(data[4 * j]);
  }
}
assert.deepEqual(
  [...types].sort((a, b) => a - b),
  Array.from({ length: 19 }, (_, i) => i),
);
const reservoir = full.meshes.find((m) => m.data[0] === 16);
const vol = () => globalThis.HWMStudio.Urinary.measure(reservoir.positions, reservoir.indices).volume;
const initial = vol();
full.fill(320);
assert(Math.abs(vol() - initial - 170) < 0.001);
full.fill(0);
const lowest = vol();
full.fill(40);
assert.equal(vol(), lowest);
full.fill(700);
const highest = vol();
full.fill(550);
assert.equal(vol(), highest);
const canvas = {
  getContext: () => ({
    createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: (image) => {
      canvas.image = image;
    },
  }),
};
const renderer = draw.create(canvas, true);
const pose = draw.origin(),
  w = 224,
  h = 156;
function visible(overrides) {
  const v = { ...pose, ...overrides };
  const a = renderer.render(v, w, h);
  const kinds = new Set();
  for (let j = 0; j < w; j++) for (let i = 0; i < h; i++) kinds.add(renderer.pick(j, i));
  const center = renderer.pick(w / 2, h / 2);
  assert(Math.abs(a.point([0, 0, 0])[0] - w / 2) < 1e-5);
  assert.equal(canvas.image.data.filter((_, i) => i % 4 === 3 && canvas.image.data[i] === 255).length, w * h);
  return { kinds, center };
}
const baseView = visible({});
for (const i of [-1, 0, 3, 6, 7, 8, 9, 10, 11, 18]) assert(baseView.kinds.has(i));
const before = canvas.image.data.slice();
const pulse = visible({ phase: 0.45 });
assert.equal(pulse.center, baseView.center);
assert.notDeepEqual(canvas.image.data, before);
const slice = visible({ hidden: ['shell', 'cells'], section: -12 });
assert(slice.kinds.has(3) && ![7, 8, 9, 10].some((i) => slice.kinds.has(i)));
assert.equal(visible({ opening: 121 }).center, 9);
const large = visible({ ...draw.origin(true), ml: 250 });
for (const i of [12, 13, 14, 15, 16]) assert(large.kinds.has(i));
assert.deepEqual([...visible({ hidden: ['cells', 'blood', 'shell'] }).kinds], [-1]);
renderer.dispose();
