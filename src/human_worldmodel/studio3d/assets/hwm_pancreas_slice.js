/* Sagittal sections in the same millimetre frame as the shaded organ.
 * Intersect original faces. The visual smoothing and lighting play no role. */
(function (S) {
  'use strict';
  function hit(v, a, b, x) {
    // Use the same order on both incident triangles, even at a vertex.
    const i = Math.min(a, b) * 8,
      j = Math.max(a, b) * 8;
    const k = (x - v[i]) / (v[j] - v[i]);
    return [x, v[i + 1] + (v[j + 1] - v[i + 1]) * k, v[i + 2] + (v[j + 2] - v[i + 2]) * k];
  }
  function cut(part, x) {
    const { v, faces: f, n } = part;
    const paths = new Map();
    let cross = 0,
      closed = true;
    // Assign points on the plane to one side. There are either 0 or 2
    // crossings. Orient segments by the original face winding so internal
    // boundaries subtract their signed area from the outer loop.
    for (let i = 0; i < f.length; i += 3) {
      const a = f[i],
        b = f[i + 1],
        c = f[i + 2];
      const u = v[8 * a] < x,
        w = v[8 * b] < x,
        s = v[8 * c] < x;
      if (u === w && s === w) continue;
      // Edges going from below to above and from above to below.
      const j = u && !w ? a : w && !s ? b : c,
        k = u && !w ? b : w && !s ? c : a;
      const l = !u && w ? a : !w && s ? b : c,
        m = !u && w ? b : !w && s ? c : a;
      const p = hit(v, j, k, x),
        q = hit(v, l, m, x);
      const from = Math.min(j, k) * n + Math.max(j, k),
        to = Math.min(l, m) * n + Math.max(l, m);
      // Seven edges in the overview duct meet four faces. Store every
      // outgoing segment, including those with coincident endpoints.
      paths.set(from, { p, q, to, more: paths.get(from) });
      cross += p[1] * q[2] - q[1] * p[2];
    }
    const loops = [];
    for (const start of paths.keys())
      while (paths.has(start)) {
        const points = [];
        let key = start;
        while (paths.has(key)) {
          const { p, q, to, more } = paths.get(key);
          if (more) paths.set(key, more);
          else paths.delete(key);
          points.push(p);
          key = to;
          if (key === start) {
            points.push(q);
            break;
          }
          if (!paths.has(key)) {
            points.push(q);
            closed = false;
          }
        }
        loops.push(points);
      }
    return { part, loops, area: closed ? Math.abs(cross) * 0.5 : null };
  }
  const cache = new WeakMap();
  function bounds(part) {
    if (cache.has(part)) return cache.get(part);
    const lo = [Infinity, Infinity, Infinity],
      hi = lo.map((v) => -v);
    for (let j = 0; j < part.v.length; j += 8)
      for (let i = 0; i < 3; i++) {
        const value = part.v[j + i];
        if (value < lo[i]) lo[i] = value;
        if (value > hi[i]) hi[i] = value;
      }
    const result = { lo, hi, mid: lo.map((value, i) => (value + hi[i]) / 2) };
    cache.set(part, result);
    return result;
  }
  function span(data) {
    const boxes = data.parts.map(bounds);
    return [
      Math.floor(Math.min(...boxes.map((b) => b.lo[0]))),
      Math.ceil(Math.max(...boxes.map((b) => b.hi[0]))),
    ];
  }
  function section(data, x) {
    const result = [];
    for (const part of data.parts) {
      const box = bounds(part);
      if (x >= box.lo[0] && x <= box.hi[0]) result.push(cut(part, x));
    }
    return {
      x,
      result,
      area(key) {
        const plane = result.find((v) => v.part.key === key);
        return plane ? plane.area : 0;
      },
    };
  }
  // Fit the gland and duct where present. A remote probe or an empty
  // region still needs a useful frame (e.g. the tip of the spleen).
  function planeFrame(cut, width, height, anchor = null, zoom = 1, all = false, anterior = 1) {
    const core = cut.result.filter((r) => r.part.layer < 2 && r.loops.length);
    const rows = all || !core.length ? cut.result : core;
    let y0 = Infinity,
      y1 = -Infinity,
      z0 = Infinity,
      z1 = -Infinity;
    function include(p) {
      y0 = Math.min(y0, p[1]);
      y1 = Math.max(y1, p[1]);
      z0 = Math.min(z0, p[2]);
      z1 = Math.max(z1, p[2]);
    }
    for (const row of rows) for (const loop of row.loops) for (const p of loop) include(p);
    if (anchor) include(anchor);
    if (!Number.isFinite(y0)) include([cut.x, 0, 0]);
    const scale =
      Math.min((height - 21) / Math.max(28, y1 - y0 + 6), (width - 31) / Math.max(34, z1 - z0 + 8)) * zoom;
    const cy = anchor && zoom > 1 ? anchor[1] : (y0 + y1) / 2;
    const cz = anchor && zoom > 1 ? anchor[2] : (z0 + z1) / 2;
    return {
      scale,
      project: (p) => [width / 2 + (p[2] - cz) * scale * anterior, height / 2 - (p[1] - cy) * scale],
      point: (u, v) => [cut.x, cy - (v - height / 2) / scale, cz + (anterior * (u - width / 2)) / scale],
    };
  }
  // A cut segment lies on a real triangle. Snap to the closest point
  // along the entire edge, not to a sampled vertex or an invented voxel.
  function probe(cut, point, limit) {
    let best = limit * limit,
      hit = null;
    for (const { part, loops } of cut.result)
      for (const loop of loops)
        for (let j = 1; j < loop.length; j++) {
          const a = loop[j - 1],
            b = loop[j],
            dy = b[1] - a[1],
            dz = b[2] - a[2];
          const len = dy * dy + dz * dz;
          if (!len) continue;
          const t = Math.min(1, Math.max(0, (dy * (point[1] - a[1]) + dz * (point[2] - a[2])) / len));
          const y = a[1] + t * dy,
            z = a[2] + t * dz;
          const d = (y - point[1]) ** 2 + (z - point[2]) ** 2;
          if (d < best) {
            best = d;
            hit = { part, point: [cut.x, y, z] };
          }
        }
    return hit;
  }
  S.PancreasSlice = Object.freeze({ bounds, span, cut, section, planeFrame, probe });
})(globalThis.HWMStudio);
