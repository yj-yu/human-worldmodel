// The solved volume controls the drawing. Cutting the drawing is a
// read-only operation. No part of the renal ledger is updated here.
(function (S) {
  'use strict';
  const U = S.Urinary;
  const id = () => S.Body.anatomy().ranges.get('FJ3149').id;
  const inRange = (v) => Number.isFinite(v) && v >= U.low && v <= U.high;
  // Oriented triangle section integrals. Between consecutive vertices the
  // contribution of a face to shoelace area is a quadratic in plane depth.
  // Antidifferentiate it on each interval. Avoid voxel counts or 1 mm bins
  // for volume; sample the continuous result at integer slider positions.
  function profile(xyz, faces, f, origin = S.HomeSection.anchor * 1000) {
    const points = xyz.length / 3;
    const u = f.u,
      n = f.n;
    const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const x = new Float64Array(points),
      y = new Float64Array(points),
      h = new Float64Array(points);
    let lo = Infinity,
      hi = -Infinity;
    for (let i = 0; i < points; i++) {
      const a = xyz[3 * i],
        b = xyz[3 * i + 1] - origin,
        c = xyz[3 * i + 2];
      x[i] = u[0] * a + u[1] * b + u[2] * c;
      y[i] = v[0] * a + v[1] * b + v[2] * c;
      h[i] = n[0] * a + n[1] * b + n[2] * c;
      lo = Math.min(lo, h[i]);
      hi = Math.max(hi, h[i]);
    }
    const first = Math.floor(lo),
      last = Math.ceil(hi),
      count = last - first + 1;
    const areas = new Float64Array(count),
      below = new Float64Array(count),
      steps = new Float64Array(count);
    function segment(a, b, C, B) {
      const upward = a < b;
      const start = upward ? a : b,
        end = upward ? b : a;
      const width = end - start;
      if (width === 0) return;
      const full = width * (C / 2 + B / 3);
      const stop = Math.ceil(end) - first;
      steps[stop] += full;
      for (let i = Math.ceil(start) - first; i < stop; i++) {
        const t = (first + i - a) / (b - a);
        areas[i] += t * (C + t * B);
        const part = width * t * t * (C / 2 + (t * B) / 3);
        below[i] += upward ? part : full - part;
      }
    }
    for (let i = 0; i < faces.length; i += 3) {
      let a = faces[i],
        b = faces[i + 1],
        c = faces[i + 2],
        w = 0.5,
        tmp;
      if (h[a] > h[b]) {
        tmp = b;
        b = a;
        a = tmp;
        w = -w;
      }
      if (h[b] > h[c]) {
        tmp = c;
        c = b;
        b = tmp;
        w = -w;
      }
      if (h[a] > h[b]) {
        tmp = b;
        b = a;
        a = tmp;
        w = -w;
      }
      if (h[c] === h[a]) continue;
      // m is the intersection of the longest height span with the
      // plane through the middle vertex b. Work in a right-handed basis.
      const t = (h[b] - h[a]) / (h[c] - h[a]);
      const mx = x[a] + (x[c] - x[a]) * t,
        my = y[a] + (y[c] - y[a]) * t;
      const dx = x[b] - mx,
        dy = y[b] - my;
      const mid = w * (mx * dy - my * dx);
      const left = w * (x[a] * dy - y[a] * dx),
        right = w * (x[c] * dy - y[c] * dx);
      segment(h[a], h[b], left, mid - left);
      segment(h[c], h[b], right, mid - right);
    }
    let sum = 0;
    for (let i = 0; i < count; i++) {
      sum += steps[i];
      below[i] = (below[i] + sum) * 0.001;
    }
    return { first, last, areas, below, total: sum * 0.001, lo, hi };
  }
  function point(curve, z) {
    if (!Number.isInteger(z)) throw new RangeError('Expected an integer plane offset');
    if (z < curve.first) return { area: 0, below: 0 };
    if (z > curve.last) return { area: 0, below: curve.total };
    const i = z - curve.first;
    return { area: Math.max(0, curve.areas[i]), below: Math.min(curve.total, Math.max(0, curve.below[i])) };
  }
  // Inner and outer shells use the same registered, connected surface.
  // Their common scale factor is chosen so the fluid-only volume is the
  // ledger volume. Do not extrapolate across the display limits.
  let lastShell, lastProfile;
  function shell(volume) {
    if (lastShell?.volume === volume) return lastShell;
    const row = U.reference(),
      pose = U.shape(row, volume),
      { faces } = row;
    const outer = U.shell(row, pose),
      fluid = U.shell(row, pose, true);
    const vertices = new Float64Array(4 * fluid.length);
    const key = id();
    for (let i = 0; i < fluid.length; i += 3) {
      const j = i * 4;
      vertices[j] = fluid[i] * 0.001;
      vertices[j + 1] = fluid[i + 1] * 0.001;
      vertices[j + 2] = fluid[i + 2] * 0.001;
      vertices[j + 9] = 0x60d9d3;
      vertices[j + 10] = key;
    }
    return (lastShell = {
      volume,
      outer,
      fluid,
      faces,
      layer: { count: fluid.length / 3, vertices, indices: faces },
    });
  }
  function curves(volume, f) {
    if (!inRange(volume)) return null;
    const key = [volume, ...f.n].join('/');
    if (lastProfile?.key === key) return lastProfile;
    const { outer, fluid, faces } = shell(volume);
    return (lastProfile = { key, outer: profile(outer, faces, f), fluid: profile(fluid, faces, f) });
  }
  function cut(outer, frame, volume) {
    if (!outer?.area || !inRange(volume)) return null;
    const R = S.HomeSlice,
      parts = new Map();
    R.cross(shell(volume).layer, 6, 4, frame, parts);
    const inner = parts.get(outer.id);
    if (!inner) return null;
    R.fill(inner);
    if (inner.area === null || inner.area > outer.area) return null;
    inner.fluid = true;
    return inner;
  }
  function measure(volume, mass, f) {
    if (!inRange(volume) || !Number.isInteger(f.offset)) return null;
    const q = curves(volume, f),
      inner = point(q.fluid, f.offset),
      wall = point(q.outer, f.offset);
    const below = inner.below;
    const top = Math.max(0, q.fluid.total - below);
    const left = f.reverse ? top : below,
      removed = f.reverse ? below : top;
    const usable = Number.isFinite(mass) && mass >= 0;
    const estimate = (ml) => (usable ? (mass * ml) / volume : null);
    return {
      profile: q,
      volume,
      fluid: inner.area,
      wall: Math.max(0, wall.area - inner.area),
      left,
      removed,
      mass: usable ? mass : null,
      concentration: usable ? (100 * mass) / volume : null,
      leftMass: estimate(left),
      removedMass: estimate(removed),
    };
  }
  S.HomeLumen = Object.freeze({ id, profile, point, curves, cut, measure, inRange, shell });
})(globalThis.HWMStudio);
