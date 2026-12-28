'use strict';
const assert = require('node:assert/strict');
for (const name of ['math', 'micro_mesh', 'gas_mesh'])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const {
  GasMesh: M,
  Math: { Vec3: V },
} = globalThis.HWMStudio;
const near = (a, b, e = 1e-6) => assert(Math.abs(a - b) <= e, a + ' vs ' + b);
const { disc, duct, material } = M;
const integral = ({ positions: p, indices: f }) => {
  let vol = 0,
    area = 0,
    minimum = Infinity;
  for (let i = 0; i < f.length; i += 3) {
    const a = 3 * f[i],
      b = 3 * f[i + 1],
      c = 3 * f[i + 2];
    const x = p[b] - p[a],
      y = p[b + 1] - p[a + 1],
      z = p[b + 2] - p[a + 2];
    const u = p[c] - p[a],
      v = p[c + 1] - p[a + 1],
      w = p[c + 2] - p[a + 2];
    const nx = y * w - v * z,
      ny = z * u - w * x,
      nz = x * v - y * u;
    vol += nx * p[a] + ny * p[a + 1] + nz * p[a + 2];
    const mag = Math.hypot(nx, ny, nz);
    area += mag / 2;
    minimum = Math.min(mag / 2, minimum);
  }
  return { volume: vol / 6, area, minimum };
};

function checkMesh(m) {
  const { positions: p, indices: idx, normals: n, values: v } = m;
  assert(p.length === n.length && v.length === n.length && p.length % 3 === 0);
  assert(idx.every((k) => k < p.length / 3));
  for (let i = 0; i < p.length; i += 3) {
    near(Math.hypot(n[i], n[i + 1], n[i + 2]), 1);
    assert(Number.isInteger(v[i]) && v[i] >= 0 && v[i] <= 9);
  }
  assert(v.every(Number.isFinite));
  assert(integral(m).minimum > 1e-9);
}
// Closed orientable sphere topology, including the two points on the axis.
function closed({ positions: p, indices: f }) {
  const seen = new Set();
  for (let i = 0; i < f.length; i += 3)
    for (let j = 0; j < 3; j++) {
      const key = f[i + j] + '_' + f[i + ((j + 1) % 3)];
      assert(!seen.has(key));
      seen.add(key);
    }
  for (const key of seen) assert(seen.has(key.split('_').reverse().join('_')));
  assert.equal(p.length / 3 - seen.size / 2 + f.length / 3, 2);
}
near(M.thickness(0), 0.81);
near(M.thickness(2.76), 2.52);
near(M.thickness(3.91), 0);
assert.throws(() => M.thickness(4), RangeError);
let area = 0,
  vol = 0;
const N = 10000;
for (let j = 1; j <= N; j++) {
  const a = (disc.radius * (j - 1)) / N,
    b = (disc.radius * j) / N;
  const r = 0.5 * (a + b),
    h = M.thickness(r);
  assert(h <= disc.thick);
  vol += 2 * Math.PI * r * h * (b - a);
  area += 4 * Math.PI * r * Math.hypot((M.thickness(b) - M.thickness(a)) / 2, b - a);
}
let count = 0;
const d = M.depth();
near(M.volume(M.surface(0, 0, d)), 4200000, 50);
near(M.volume(M.surface(0, 0, d), 144, 72), 4200000, 10000);
near(2 * (d + duct.radius), 700, 5);
const rims = new Map();
for (let j = -2; j <= 2; j++) {
  const shift = (Math.abs(j) % 2) * 0.5;
  for (let i = -1 - shift; i <= 1 + shift; i++) {
    const f = M.surface(i * M.width, j * M.height, d),
      v = M.volume(f);
    assert(v > 3300000 && v < 4800000);
    for (let k = 0; k < 6; k++) {
      const id = f((k + 0.5) / 6, 1)
        .map(Math.round)
        .join(':');
      const shared = rims.get(id);
      if (!shared) rims.set(id, (t) => f((k + t) / 6, 1));
      else {
        for (let n = 0; n <= 10; n++) near(V.distance(shared(n / 10), f((k + 1 - n / 10) / 6, 1)), 0);
        count++;
      }
    }
  }
}
assert.equal(17 * 6 - count, rims.size);
assert(count > 32);
const r = (p) => Math.hypot(p[0], duct.radius - p[2]);
const center = M.surface(0, 0, d)(0, 0);
assert(r(M.breathing(center, 1)) < r(center));
near(r(M.breathing([0, 0, 0], 1)), 1.035 * duct.radius);
// Sample interiors as well as vertices. A chord between two points on a
// curved vessel can pass into the lumen at reduced tessellation.
function gap(mesh) {
  const f = mesh.indices,
    p = mesh.positions;
  let min = 100;

  for (let i = 0; i < f.length; i += 3) {
    const a = 3 * f[i],
      b = 3 * f[i + 1],
      c = 3 * f[i + 2];
    if (
      mesh.values[a] !== M.material.vessel ||
      Math.abs(mesh.values[a + 1]) !== 1 ||
      Math.abs(mesh.values[b + 1]) !== 1 ||
      Math.abs(mesh.values[c + 1]) !== 1
    )
      continue;
    for (let j = 0; j <= 4; j++)
      for (let k = 0; k <= 4 - j; k++) {
        const x = (p[a] * j + p[b] * k + p[c] * (4 - j - k)) * 0.25,
          y = (p[a + 1] * j + p[b + 1] * k + p[c + 1] * (4 - j - k)) * 0.25,
          z = (p[a + 2] * j + p[b + 2] * k + p[c + 2] * (4 - j - k)) * 0.25;
        for (let l = -10; l <= 10; l++) {
          const q = M.channel(x + l * 0.25);
          const d = Math.hypot(q[0] - x, q[1] - y, q[2] - z);
          min = Math.min(min, d);
        }
      }
  }
  return min;
}
for (const low of [true, false]) {
  const s = M.scene('sac', low);
  const c = M.scene('cell', low);
  const cut = M.scene('profile', low).main;
  checkMesh(cut);
  near(integral(cut).volume * 2, integral(c.main).volume, 1e-5);
  // The cut has a sharp shading discontinuity. Match the duplicate
  // coordinates and check the resulting closed surface for cracks.
  const weld = new Map(),
    points = [],
    ids = [];
  for (let i = 0; i < cut.positions.length; i += 3) {
    const a = cut.positions.slice(i, i + 3);
    assert(a[1] <= 0);
    const k = Array.from(a, (x) => Math.round(x * 1e5)).join();
    if (!weld.has(k)) {
      weld.set(k, points.length / 3);
      points.push(...a);
    }
    ids.push(weld.get(k));
  }
  closed({ positions: points, indices: cut.indices.map((i) => ids[i]) });
  const vessel = M.scene('vessel', low);
  assert(gap(vessel.main) > M.lumen + 0.11);
  for (const scene of [s, c, vessel]) for (const mesh of Object.values(scene)) checkMesh(mesh);
  for (const mesh of [c.main, vessel.cell, vessel.oxygen, vessel.carbon]) closed(mesh);
  const metrics = integral(c.main);
  near(metrics.volume, vol, 0.5);
  near(metrics.area, area, 0.4);
  for (let i = 0; i < c.main.positions.length; i += 3) {
    const [x, y, z] = c.main.positions.subarray(i, i + 3);
    const radius = Math.min(disc.radius, Math.hypot(x, y));
    near(Math.abs(z) * 2, M.thickness(radius), 0.002);
  }
  // Check positions throughout the bend, not just bounding radii in the flat plane.
  for (let j = 0; j <= 80; j++) {
    const poses = M.instances(vessel, j / 80, false).slice(1);
    assert(poses.length >= 9);
    for (let k = 0; k < poses.length; k++) {
      const { mesh, pose } = poses[k],
        { right, up, front, center } = pose;
      assert(mesh === vessel.cell);
      near(V.dot(V.cross(right, up), front), 1);
      if (k) assert(V.distance(center, poses[k - 1].pose.center) > 2 * disc.radius);
      const p = mesh.positions;
      for (let i = 0; i < p.length; i += 9) {
        const a = p[i],
          b = p[i + 1],
          c = p[i + 2];
        const x = center[0] + a * right[0] + b * up[0] + c * front[0];
        const y = center[1] + a * right[1] + b * up[1] + c * front[1];
        const z = center[2] + a * right[2] + b * up[2] + c * front[2];
        const q = M.channel(x);
        assert(Math.hypot(y - q[1], z - q[2]) < M.lumen - 0.11);
      }
    }
  }
  // Tracking selects a real disc using its unwrapped coordinate. Crossing
  // half a cycle changes the instance index but not the selected path.
  let prior = null;
  for (let i = 0; i <= 200; i++) {
    const phase = i / 200;
    const marked = M.instances(vessel, phase, true, true).filter((x) => x.pose.marked);
    assert.equal(marked.length, 1);
    assert.equal(marked[0].mesh, vessel.cell);
    const point = marked[0].pose.center;
    const expected = M.channel(M.marker(phase));
    assert(Math.hypot(...point.map((v, k) => v - expected[k])) < 1e-8);
    if (prior) assert(Math.hypot(...point.map((v, k) => v - prior[k])) < 0.15);
    prior = point;
  }
  assert(!M.instances(vessel, 0.42).some((x) => x.pose.marked));
  const data = (t) => M.instances(vessel, t).map((p) => [p.mesh.values[0], ...p.pose.center, p.pose.scale]);
  const start = data(0).flat(),
    stop = data(1).flat();
  assert.equal(start.length, stop.length);
  start.forEach((a, i) => near(a, stop[i], 1e-10));
  const a = data(0.1),
    b = data(0.101);
  for (const [kind, sign] of [
    [material.oxygen, -1],
    [material.carbon, 1],
  ]) {
    const y = (values) => values.filter((q) => q[0] === kind).map((q) => q[2]);
    const v = y(a),
      w = y(b);
    assert(v.length > 4 && w.length === v.length && v.every((q, i) => sign * (w[i] - q) > 0));
  }
}
console.log(
  'Shared rims',
  count,
  'cell volume',
  vol.toFixed(3),
  'and surface area',
  area.toFixed(3),
  'in micrometre units.',
);
