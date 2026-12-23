// Compare the procedural head against a local copy of the public MediaPipe
// Face Geometry template. This is an art reference, not subject validation.
// See HOME.md for the exact input, licence, assumptions and units.
'use strict';
const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const source = fs.readFileSync(process.argv[2]);
assert.equal(
  crypto.createHash('sha256').update(source).digest('hex'),
  '8bac80443397e113f41a8b565ea72c59390bc031d9defab289dba7bc0c54e618',
);
const reference = source
  .toString()
  .split(/\r?\n/)
  .filter((line) => line.startsWith('v '))
  .map((line) =>
    line
      .split(/\s+/)
      .slice(1, 4)
      .map((x) => Number(x) * 10),
  );
assert.equal(reference.length, 468);
for (const mod of ['home_mesh', 'home_avatar'])
  require('../../src/human_worldmodel/studio3d/assets/hwm_' + mod + '.js');
const { HomeMesh: G, HomeAvatar: V } = globalThis.HWMStudio;
const m = G.create();
m.part(4, () => V.head(m, false, 0, 0, [0, -0.0015, -0.382]));
// The reference uses centimetres with +z forward. Use the average of
// both canthi of each eye, then the same scale and shear for all probes.
const center = [33, 133, 362, 263].reduce((c, i) => G.add(c, G.scale(reference[i], 0.25)), [0, 0, 0]);
const probes = reference.map((p) => {
  const [x, y, z] = G.sub(p, center);
  return [x, -1 + 0.885 * y, -(81.5 + z - 0.057 * y)];
});
// Nearest distance to a triangle. Use the orthogonal projection when
// it lies inside the face, otherwise the nearest of its three edges.
function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function edge(r, u, t, n) {
  const k = n > 0 ? Math.max(0, Math.min(1, t / n)) : 0;
  return dot(r, r) - k * (2 * t - k * n);
}
function gap2(p, a, b, c) {
  const r = G.sub(p, a),
    u = G.sub(b, a),
    v = G.sub(c, a);
  const x = dot(r, u),
    y = dot(r, v),
    l = dot(u, u),
    h = dot(v, v),
    m = dot(u, v);
  const det = l * h - m * m;
  const s = x * h - y * m,
    t = y * l - x * m;
  if (det > 1e-12 && s >= 0 && t >= 0 && s + t <= det) {
    return Math.max(0, dot(r, r) - (x * s + y * t) / det);
  }
  const q = G.sub(p, b),
    d = G.sub(c, b);
  return Math.max(0, Math.min(edge(r, u, x, l), edge(r, v, y, h), edge(q, d, dot(q, d), dot(d, d))));
}
const sample = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
];
assert.equal(gap2([0.125, 0.25, -2], ...sample), 4);
assert.equal(gap2([1, 1, 0], ...sample), 0.5);
assert.equal(gap2([2, 0, 0], ...sample), 1);
assert.equal(gap2([0, 0, 1], sample[0], sample[0], sample[0]), 1);
const best = new Float64Array(probes.length).fill(Infinity);
function visit(a, b, c) {
  const min = Math.min(a[1], b[1], c[1]),
    max = Math.max(a[1], b[1], c[1]);
  for (let k = 0; k < probes.length; k++) {
    const p = probes[k];
    const dy = Math.max(0, min - p[1], p[1] - max);
    if (dy * dy >= best[k]) continue;
    best[k] = Math.min(best[k], gap2(p, a, b, c));
  }
}
for (const patch of m.patches) {
  if (patch.m !== G.Mat.face && patch.m !== G.Mat.iris && !(patch.m === G.Mat.skin && patch.region)) continue;
  const { nx, ny, points } = patch;
  const point = (i) => [points[i] * 1000, points[i + 1] * 1000, points[i + 2] * 1000];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const at = 6 * (i + (nx + 1) * j),
        next = at + 6 * (nx + 1);
      const a = point(at),
        b = point(at + 6),
        c = point(next),
        d = point(next + 6);
      visit(a, b, c);
      visit(b, d, c);
    }
}
const distances = best.map(Math.sqrt).sort();
const percentile = (q) => {
  const i = (distances.length - 1) * q;
  const t = i - Math.floor(i);
  return distances[Math.floor(i)] * (1 - t) + distances[Math.ceil(i)] * t;
};
console.log({
  probes: probes.length,
  median_mm: percentile(0.5),
  p90_mm: percentile(0.9),
  max_mm: distances.at(-1),
});
