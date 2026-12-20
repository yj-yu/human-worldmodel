/* Draw an equivalent volume inside one reference chamber. A planar
 * interface is a geometric gauge. MRI volume means do not identify the
 * location, shape, viscosity, mixing or posture response of an actual meal. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    s = Math.SQRT1_2;
  const capacity = 900;
  // Anatomical anterior (supine) or cranial (upright). In each case
  // (x, transverse, height) is right-handed in the rotated stomach basis.
  function prepare(mesh, upright) {
    const { positions: p, faces: f } = mesh;
    const y = upright ? s : -s,
      z = s;
    const n = p.length / 3;
    const out = (mesh.fillBuffers ??= {
      height: new Float64Array(n),
      coeff: new Float64Array((4 * f.length) / 3),
    });
    const { height: h, coeff: v } = out;
    let min = Infinity,
      max = -Infinity;
    for (let i = 0; i < n; i++) {
      const d = (h[i] = p[i * 3 + 1] * y + p[i * 3 + 2] * z);
      min = Math.min(d, min);
      max = Math.max(d, max);
    }
    for (let i = 0, k = 0; i < f.length; i += 3, k += 4) {
      const a = f[i] * 3,
        b = f[i + 1] * 3,
        c = f[i + 2] * 3;
      const e = p[b] - p[a],
        g = p[c] - p[a];
      const u = z * (p[b + 1] - p[a + 1]) - y * (p[b + 2] - p[a + 2]);
      const w = z * (p[c + 1] - p[a + 1]) - y * (p[c + 2] - p[a + 2]);
      // Signed projected area in mm², with the inward normal positive.
      v[k] = (u * g - e * w) * 0.5;
      let l = h[f[i]],
        m = h[f[i + 1]],
        r = h[f[i + 2]];
      if (l > m) {
        const t = l;
        l = m;
        m = t;
      }
      if (r < m) {
        const t = r;
        r = m;
        m = t;
      }
      if (l > m) {
        const t = l;
        l = m;
        m = t;
      }
      v[k + 1] = l;
      v[k + 2] = m;
      v[k + 3] = r;
    }
    return { min, max, y, z, h, v };
  }
  // Integrate max(0, level-height) over each oriented projected triangle.
  // Only the smaller triangular corner is needed for a partial face.
  // The same fractions give the derivative, in mm².
  function integral(v, level) {
    let volume = 0,
      area = 0;
    for (let i = 0; i < v.length; i += 4) {
      const a = v[i + 1];
      if (level <= a) continue;
      const b = v[i + 2],
        c = v[i + 3],
        w = v[i];
      if (level >= c) {
        area += w;
        volume += w * (level - (a + b + c) / 3);
      } else if (level <= b) {
        const d = level - a,
          k = (w * d * d) / ((c - a) * (b - a));
        area += k;
        volume += (k * d) / 3;
      } else {
        const d = c - level,
          k = (w * d * d) / ((c - a) * (c - b));
        area += w - k;
        volume += w * (level - (a + b + c) / 3) + (k * d) / 3;
      }
    }
    return { ml: volume / 1000, area };
  }
  function solve(mesh, target, upright = false) {
    if (!(target > 0 && target < capacity)) throw new RangeError('gastric fill');
    const o = prepare(mesh, upright);
    let lo = o.min,
      hi = o.max,
      level = (lo + hi) / 2;
    if (mesh.lastPlane?.upright === upright && Math.abs(target - mesh.lastPlane.target) < 110)
      level = Math.min(hi, Math.max(lo, mesh.lastPlane.level));
    for (let n = 0; n < 48; n++) {
      const { ml, area } = integral(o.v, level);
      if (Math.abs(ml - target) < 1e-7) {
        mesh.lastPlane = { upright, target, level };
        return { ...o, level, ml, area, upright };
      }
      if (ml > target) hi = level;
      else lo = level;
      const next = level - (1000 * (ml - target)) / area;
      level = area > 1e-6 && next > lo && next < hi ? next : (lo + hi) / 2;
    }
    throw new Error('Equivalent volume not bracketed');
  }
  // Keep the portion of the triangle mesh below the solved level. Cut
  // shared edges exactly once and close the top in x strips. The even-odd
  // rule permits multiple disconnected pools and concave boundaries.
  function contents(mesh, plane) {
    const { positions: p, faces: f, rest: r, normals: no } = mesh;
    const { level, h, y, z } = plane;
    const n = p.length / 3;
    const store = (mesh.contents ??= {
      vertices: new Float32Array((n * 2 + 4096) * 12),
      indices: new Uint32Array(f.length * 2 + 16384),
      map: new Int32Array(n),
    });
    const ids = store.map;
    ids.fill(-1);
    const vertices = store.vertices,
      indices = store.indices;
    const edges = new Map(),
      ends = [],
      spans = [];
    let count = 0,
      used = 0;
    function add(a, b = a, t = 0) {
      const i = count++,
        k = i * 12;
      a *= 3;
      b *= 3;
      for (let j = 0; j < 3; j++) {
        vertices[k + j] = (1 - t) * p[a + j] + t * p[b + j];
        vertices[k + j + 3] = no ? (1 - t) * no[a + j] + t * no[b + j] : 0;
        vertices[k + j + 6] = (1 - t) * r[a + j] + t * r[b + j];
      }
      vertices[k + 9] = 6;
      vertices[k + 10] = 1;
      vertices[k + 11] = 0;
      return i;
    }
    const existing = (i) => (ids[i] < 0 ? (ids[i] = add(i)) : ids[i]);
    function cut(a, b) {
      const key = n * Math.min(a, b) + Math.max(a, b);
      if (edges.has(key)) return edges.get(key);
      const i = add(a, b, (level - h[a]) / (h[b] - h[a]));
      edges.set(key, i);
      ends.push(vertices[i * 12]);
      return i;
    }
    function tri(a, b, c) {
      indices[used++] = a;
      indices[used++] = b;
      indices[used++] = c;
    }
    const flat = (i) => z * vertices[i * 12 + 1] - y * vertices[i * 12 + 2];
    for (let i = 0; i < f.length; i += 3) {
      const a = f[i],
        b = f[i + 1],
        c = f[i + 2];
      const below = Number(h[a] < level) + Number(h[b] < level) + Number(h[c] < level);
      if (below === 0) continue;
      if (below === 3) {
        tri(existing(a), existing(b), existing(c));
        continue;
      }
      const polygon = [],
        boundary = [];
      for (let j = 0; j < 3; j++) {
        const u = f[i + j],
          v = f[i + ((j + 1) % 3)];
        if (h[u] < level) polygon.push(existing(u));
        if (h[u] < level !== h[v] < level) {
          const index = cut(u, v);
          polygon.push(index);
          boundary.push(index);
        }
      }
      for (let j = 2; j < polygon.length; j++) tri(polygon[0], polygon[j - 1], polygon[j]);
      let [l, r] = boundary;
      if (vertices[l * 12] > vertices[r * 12]) [l, r] = [r, l];
      const x = vertices[l * 12],
        to = vertices[r * 12];
      if (x === to) continue;
      spans.push({ x, to, base: flat(l), slope: (flat(r) - flat(l)) / (to - x) });
    }
    // The cap gets separate vertices so it keeps a sharp edge.
    const value = (s, x) => s.base + (x - s.x) * s.slope;
    function cap(s, x) {
      const t = value(s, x),
        i = count++,
        k = i * 12;
      vertices[k] = x;
      vertices[k + 1] = y * level + z * t;
      vertices[k + 2] = z * level - y * t;
      vertices[k + 3] = 0;
      vertices[k + 4] = y;
      vertices[k + 5] = z;
      for (let j = 0; j < 3; j++) vertices[k + 6 + j] = vertices[k + j];
      vertices[k + 9] = 8;
      vertices[k + 10] = 1;
      vertices[k + 11] = 0;
      return i;
    }
    ends.sort((a, b) => a - b);
    const active = [];
    for (let i = 1; i < ends.length; i++) {
      const a = ends[i - 1],
        b = ends[i];
      if (a === b) continue;
      const m = (a + b) / 2;
      active.length = 0;
      for (const s of spans) if (s.x < m && s.to > m) active.push(s);
      active.sort((u, v) => value(u, m) - value(v, m));
      if (active.length % 2) throw new Error('Unpaired surface crossing');
      for (let j = 0; j < active.length; j += 2) {
        const l = active[j],
          r = active[j + 1];
        const p = cap(l, a),
          q = cap(l, b),
          u = cap(r, a),
          v = cap(r, b);
        tri(p, q, v);
        tri(p, v, u);
      }
    }
    if (used > indices.length || 12 * count > vertices.length) throw new Error('Fill buffer overflow');
    return { vertices: vertices.subarray(0, 12 * count), indices: indices.subarray(0, used) };
  }
  S.GastricFill = Object.freeze({ capacity, solve, integral, contents });
})(globalThis);
