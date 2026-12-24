'use strict';
// Geometric regressions for the uncoupled hands. Dimensions come from
// the character mesh, there is no clinical range of motion implied.
const assert = require('node:assert/strict');
for (const name of ['home_mesh', 'home_avatar'])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { HomeAvatar: avatar, HomeMesh: M } = globalThis.HWMStudio;
function mesh(k, swing = 0, mode = 'free', coarse = false) {
  const m = M.create(1839, coarse);
  avatar.hand(m, [0, 0, 0], k, mode, swing);
  return m.patches;
}
function mid(p, ring = p.ny) {
  const start = (p.nx + 1) * 6 * ring;
  return [0, 1, 2].map((k) => (p.points[start + k] + p.points[start + 3 * p.nx + k]) / 2);
}
function distance(a, b) {
  return Math.hypot(...M.sub(a, b)) * 1000;
}

// A signed line intersection with the visible skin mesh in mm. Merely
// checking the parameterised surface misses gaps caused by decimation.
function nailDistance(skin, nail, u, v) {
  const k = 6 * (Math.round(nail.ny * v) * (nail.nx + 1) + Math.round(nail.nx * u));
  const a = nail.points;
  const o = a.slice(k, k + 3),
    d = a.slice(k + 3, k + 6);
  let best = 10;
  const xyz = skin.points;
  const { cross, sub } = M;
  function dot(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }
  function triangle(i, j, k) {
    const p = xyz.subarray(i, i + 3);
    const e = sub(xyz.subarray(j, j + 3), p),
      f = sub(xyz.subarray(k, k + 3), p);
    const v = cross(d, f);
    const den = dot(e, v);
    if (Math.abs(den) < 1e-15) return;
    const q = sub(o, p),
      s = dot(q, v) / den;
    if (s < -0.000001 || s > 1.000001) return;
    const w = cross(q, e),
      t = dot(d, w) / den;
    if (t < -0.000001 || t + s > 1.000001) return;
    const h = -dot(f, w) / den;
    if (Math.abs(h) < Math.abs(best)) best = h;
  }
  const step = 6 * (skin.nx + 1);
  for (let i = Math.floor(skin.ny * 0.36); i < skin.ny; i++)
    for (let j = 0; j < skin.nx; j++) {
      const u = i * step + 6 * j;
      triangle(u, u + 6, u + step);
      triangle(u + 6, u + step + 6, u + step);
    }
  return best * 1000;
}

function point(p, u, v) {
  const i = 6 * (v * (p.nx + 1) + u);
  return p.points.subarray(i, i + 3);
}
function check(p, coarse) {
  const palm = p[0];
  assert([20, 23].includes(palm.region));
  assert.equal(p.length, 16);
  if (palm.region === 20) assert(p.reduce((n, q) => n + 2 * q.nx * q.ny, 0) < (coarse ? 4300 : 16500));
  for (const part of p) {
    const a = part.points;
    for (let j = 0; j < a.length; j += 6) {
      assert(Number.isFinite(a[j] + a[j + 1] + a[j + 2]));
      assert(Math.abs(Math.hypot(a[j + 3], a[j + 4], a[j + 5]) - 1) < 1e-5);
    }
  }
  const spans = [];
  for (let i = 1; i < p.length; i += 3) {
    const [pad, nail, rim] = p.slice(i, i + 3);
    assert.equal(pad.region, 21);
    assert.equal(nail.region, 22);
    assert.equal(rim.region, 22);
    for (const [plate, u, v] of [
      [nail, 0, 0.5],
      [nail, 1, 0.5],
      [nail, 0.5, 0],
      [rim, 0, 1],
      [rim, 1, 1],
    ]) {
      const height = nailDistance(pad, plate, u, v);
      assert(height < 0 && height > -1, 'nail fold ' + height);
    }
    for (const plate of [nail, rim]) {
      const height = nailDistance(pad, plate, 0.5, 0.5);
      assert(height > 0.2 && height < 0.8, 'nail plate ' + height);
    }
    for (let u = 0; u <= nail.nx; u++) assert(distance(point(nail, u, nail.ny), point(rim, u, 0)) < 0.0001);
    spans.push(distance(point(nail, 0, 0), point(rim, rim.nx, rim.ny)));
  }
  return spans;
}
for (const coarse of [false, true]) {
  for (const side of [-1, 1]) {
    let last, spans;
    for (const swing of [-1, 0, 1]) {
      const p = mesh(side, swing, 'free', coarse);
      const lengths = check(p, coarse);
      // The four pads curl in towards the thumb. The plates stay rigid.
      const [thumb, ...tips] = p.filter((q) => q.region === 21).map((q) => mid(q));
      const gaps = tips.map((q) => distance(q, thumb));
      if (last) {
        for (const [i, gap] of gaps.entries()) assert(gap < last[i] - 1);
        for (const [i, length] of lengths.entries()) assert(Math.abs(length - spans[i]) < 0.0001);
      }
      last = gaps;
      spans = lengths;
      for (let i = 0; i < tips.length; i++) {
        const reach = distance([0, 0, 0], tips[i]);
        assert(reach > 130 && reach < 172);
        if (i > 0) assert(distance(tips[i - 1], tips[i]) > 17);
      }
    }
    check(mesh(side, 1, 'transfer', coarse), coarse);
  }
  check(mesh(-1, 0, 'wrist', coarse), coarse);
}
