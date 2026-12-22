'use strict';
const assert = require('node:assert/strict');
for (const name of ['math', 'renal_surfaces', 'renal_renderer', 'villus_geometry', 'villus_material']) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
}
const {
  VillusGeometry: G,
  VillusMaterial: style,
  TissueRenderer: renderer,
  RenalRenderer: renal,
} = globalThis.HWMStudio;
const canvas = {
  getContext: () => ({
    createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: (m) => {
      assert.ok(m.data.some((v) => v > 51 && v < 255));
    },
  }),
};
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-4, [a, b].join(' vs '));
const W = 460,
  H = 433;
const render = renderer.create(canvas, true, style);
const n = (s, k, f) =>
  s.meshes.flatMap((m) => {
    const values = [];
    for (let i = 0; i < m.data.length; i += 4) if (m.data[i] === k) values.push(m.positions[3 * (i / 4) + 1]);
    return values.length ? [f(...values)] : [];
  });
for (const [height, depth, angle] of [
  [425, 115, 0],
  [450, 130, 145],
  [525, 150, 250],
]) {
  const s = G.build({ height, depth, angle });
  const kinds = new Set();
  for (const m of s.meshes) {
    const { data, positions, indices, normals } = m;
    assert.equal(positions.length, normals.length);
    assert.equal(positions.length * 4, data.length * 3);
    assert.ok(indices.every((i) => 3 * i < positions.length));
    assert.ok(positions.every(Number.isFinite) && data.every(Number.isFinite));
    for (let i = 0; i < positions.length; i += 3) {
      close(Math.hypot(normals[i], normals[i + 1], normals[i + 2]), 1);
      kinds.add(data[(4 * i) / 3]);
    }
  }
  const origin = s.world([0, 0, 0])[1];
  close((Math.max(...n(s, 20, Math.max)) - origin) / G.drawScale, height);
  close((origin - Math.min(...n(s, 24, Math.min))) / G.drawScale, depth);
  assert.ok(Math.max(...n(s, 28, Math.max)) < Math.max(...n(s, 25, Math.max)));
  const blood = s.meshes.find((m) => m.layer === 'blood');
  const cap = [];
  for (let i = 0; i < blood.data.length; i += 4) {
    if (blood.data[i] === 25) cap.push(blood.positions.subarray((3 * i) / 4, (3 * i) / 4 + 3));
  }
  for (const { end } of s.channels) {
    assert.ok(cap.some((p) => Math.hypot(...p.map((x, i) => end[i] - x)) < 3.1));
  }
  const v = { ...renal.origin(), yaw: -0.14, pitch: 0.135, extent: s.extent };
  const p = render.render(v, W, H, s.meshes, String(angle));
  const x0 = p.point(s.world([0, 0, 0])),
    x1 = p.point(s.world([0, height, 0]));
  close(Math.hypot(x1[0] - x0[0], x1[1] - x0[1], (x1[2] - x0[2]) * p.unit), height * G.drawScale * p.unit);
  const screen = new Set();
  for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) screen.add(render.pick(i, j));
  screen.delete(-1);
  assert.deepEqual(screen, kinds);
  assert.equal(render.pick(230, 215), angle ? 28 : 20);
  render.render({ ...v, hidden: ['field', 'wall', 'crypt', 'lymph'] }, W, H, s.meshes, String(angle));
  const isolated = new Set();
  for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) isolated.add(render.pick(i, j));
  assert.deepEqual(isolated, new Set([-1, 25, 26, 27]));
  for (const m of s.meshes) render.release(m);
}
render.dispose();
for (const [k, [lo, , hi]] of Object.entries(G.limits)) {
  for (const v of [NaN, Infinity, lo - 1, hi + 1, String(lo), null])
    assert.throws(() => G.build({ [k]: v }), RangeError);
}
