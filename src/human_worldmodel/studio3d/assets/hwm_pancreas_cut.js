/* Cut the actual indexed surfaces. End faces come only from a closed
 * section of the same triangles. No anatomical path is inferred here. */
(function (S) {
  'use strict';
  const C = S.PancreasSlice;
  // Sweep from inferior to superior. Split at every endpoint, then emit
  // trapezoids between alternating crossings. This also handles several
  // disjoint loops and holes without bridging separate branches.
  function strips(row, add) {
    if (!row.area) return;
    const edges = [],
      levels = new Set();
    for (const loop of row.loops)
      for (let i = 1; i < loop.length; i++) {
        let a = loop[i - 1],
          b = loop[i];
        if (a[1] === b[1]) continue;
        if (a[1] > b[1]) [a, b] = [b, a];
        levels.add(a[1]);
        levels.add(b[1]);
        edges.push({ a, b, slope: (b[2] - a[2]) / (b[1] - a[1]) });
      }
    edges.sort((p, q) => p.a[1] - q.a[1]);
    const rows = Array.from(levels).sort((a, b) => a - b);
    const z = ({ a, b, slope }, y) => (y === b[1] ? b[2] : a[2] + slope * (y - a[1]));
    let k = 0,
      active = [];
    for (let i = 1; i < rows.length; i++) {
      const y0 = rows[i - 1],
        y1 = rows[i],
        mid = (y0 + y1) / 2;
      active = active.filter((e) => e.b[1] > y0);
      while (k < edges.length && edges[k].a[1] <= y0) active.push(edges[k++]);
      active.sort((p, q) => z(p, mid) - z(q, mid));
      for (let j = 1; j < active.length; j += 2) {
        const left = active[j - 1],
          right = active[j];
        add(y0, y1, z(left, y0), z(left, y1), z(right, y1), z(right, y0));
      }
    }
  }
  // face = +1 exposes the surface pointing towards the patient's left.
  // Both halves use exactly the same vertex ownership as PancreasSlice.
  function split(part, x, face, row) {
    const { lo, hi } = C.bounds(part);
    if (hi[0] < x) return face > 0 ? part : null;
    if (lo[0] >= x) return face < 0 ? part : null;
    const { faces: f, v, n, layer } = part;
    const out = [],
      added = [],
      cache = new Map();
    function edge(a, b) {
      const i = Math.min(a, b),
        j = Math.max(a, b);
      const key = i * n + j;
      if (cache.has(key)) return cache.get(key);
      const ia = i * 8,
        ib = j * 8;
      const t = (x - v[ia]) / (v[ib] - v[ia]);
      if (t === 0) return i;
      if (t === 1) return j;
      const id = n + added.length / 8;
      added.push(x);
      for (let k = 1; k < 8; k++) added.push(v[ia + k] + t * (v[ib + k] - v[ia + k]));
      cache.set(key, id);
      return id;
    }
    const inside = (index) => v[index * 8] < x === face > 0;
    function triangle(a, b, c) {
      if (a !== b && a !== c && b !== c) out.push(a, b, c);
    }
    function one(a, b, c) {
      triangle(a, edge(a, b), edge(c, a));
    }
    function two(a, b, c) {
      // a is outside, b and c remain.
      const ab = edge(a, b),
        ca = edge(c, a);
      triangle(ab, b, c);
      triangle(ab, c, ca);
    }
    for (let j = 0; j < f.length; j += 3) {
      const a = f[j],
        b = f[j + 1],
        c = f[j + 2];
      switch ((inside(a) ? 1 : 0) | (inside(b) ? 2 : 0) | (inside(c) ? 4 : 0)) {
        case 7:
          out.push(a, b, c);
          break;
        case 1:
          one(a, b, c);
          break;
        case 2:
          one(b, c, a);
          break;
        case 4:
          one(c, a, b);
          break;
        case 6:
          two(a, b, c);
          break;
        case 5:
          two(b, c, a);
          break;
        case 3:
          two(c, a, b);
          break;
      }
    }
    const capStart = out.length / 3;
    if (row)
      strips(row, (y0, y1, a, b, c, d) => {
        if (Math.fround(y1) === Math.fround(y0)) return;
        const base = n + added.length / 8;
        const vertex = (y, z) => added.push(x, y, z, face, 0, 0, 1, layer + 8);
        vertex(y0, a);
        vertex(y1, b);
        vertex(y1, c);
        vertex(y0, d);
        if (Math.fround(c) > Math.fround(b))
          out.push(base, base + (face > 0 ? 1 : 2), base + (face > 0 ? 2 : 1));
        if (Math.fround(d) > Math.fround(a))
          out.push(base, base + (face > 0 ? 2 : 3), base + (face > 0 ? 3 : 2));
      });
    if (!out.length) return null;
    const vertices = new Float32Array(v.length + added.length);
    vertices.set(v);
    vertices.set(added, v.length);
    return {
      ...part,
      origin: part,
      v: vertices,
      n: vertices.length / 8,
      faces: new Uint32Array(out),
      m: out.length / 3,
      capStart,
    };
  }
  function clip(data, section, face) {
    const rows = new Map(section.result.map((r) => [r.part, r]));
    const parts = data.parts.map((p) => split(p, section.x, face, rows.get(p))).filter(Boolean);
    return { parts, byKey: new Map(parts.map((p) => [p.key, p])) };
  }
  // Volume by signed tetrahedra. Keep this calculation separate from
  // the profile's sampled area curve and all rendering decisions.
  const volumes = new WeakMap();
  function volume(part) {
    if (!part) return 0;
    if (volumes.has(part)) return volumes.get(part);
    let total = 0;
    const { v, faces: f } = part;
    for (let i = 0; i < f.length; i += 3) {
      const a = f[i] * 8,
        b = f[i + 1] * 8,
        c = f[i + 2] * 8;
      total +=
        v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) +
        v[a + 1] * (v[b + 2] * v[c] - v[b] * v[c + 2]) +
        v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c]);
    }
    const result = Math.abs(total) / 6;
    volumes.set(part, result);
    return result;
  }
  // The outward YZ projected areas of a closed surface sum to zero.
  // On the half X < x, the cut area therefore cancels the sum from the
  // retained triangles. Add each projected fraction only where it changes.
  function profile(part, start, end, count = 257) {
    const step = (end - start) / (count - 1);
    const { v, faces: f } = part;
    const area = new Float64Array(count),
      tail = new Float64Array(count + 1);
    const after = (x) => Math.max(0, Math.min(count, Math.floor((x - start) / step) + 1));
    for (let i = 0; i < f.length; i += 3) {
      const u = f[i] * 8,
        w = f[i + 1] * 8,
        k = f[i + 2] * 8;
      const yz =
        ((v[w + 2] - v[u + 2]) * (v[k + 1] - v[u + 1]) - (v[w + 1] - v[u + 1]) * (v[k + 2] - v[u + 2])) * 0.5;
      let a = v[u],
        b = v[w],
        c = v[k];
      if (a > b) [a, b] = [b, a];
      if (b > c) [b, c] = [c, b];
      if (a > b) [a, b] = [b, a];
      const last = after(c);
      tail[last] += yz;
      for (let j = after(a); j < last; j++) {
        const x = start + step * j;
        if (x <= a) continue;
        const fraction =
          x >= c ? 1 : x <= b ? (x - a) ** 2 / ((c - a) * (b - a)) : 1 - (c - x) ** 2 / ((c - a) * (c - b));
        area[j] += yz * fraction;
      }
    }
    let full = 0;
    for (let j = 0; j < count; j++) {
      full += tail[j];
      area[j] = Math.max(0, area[j] + full);
    }
    return { start, end, step, area, peak: Math.max(...area) };
  }
  S.PancreasCut = Object.freeze({ clip, split, strips, volume, profile });
})(globalThis.HWMStudio);
