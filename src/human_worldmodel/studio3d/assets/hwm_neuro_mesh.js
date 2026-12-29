/* Surface nets on the 1 mm reference. Each active cell contributes the
 * centroid of its linearly interpolated edge crossings. No tissue labels
 * are inferred from a threshold. RAS+ millimetres everywhere. */
(function install(S) {
  'use strict';
  const M = S.NeuroMRI,
    {
      size: [X, Y, Z],
      origin: [ox, oy, oz],
    } = M;
  const row = X,
    slab = X * Y;
  const edgeTable = Array.from({ length: 256 }, (_, state) => {
    const found = [];
    for (let axis = 0; axis < 3; axis++)
      for (let k = 0; k < 8; k++) {
        const mask = 1 << axis;
        if (!(k & mask) && ((state >> k) ^ (state >> (k | mask))) & 1) found.push(k, axis);
      }
    return Int8Array.from(found);
  });
  function sample(a, x, y, z) {
    if (x < 0 || y < 0 || z < 0 || x >= X - 1 || y >= Y - 1 || z >= Z - 1) return 0;
    const u = x | 0,
      v = y | 0,
      w = z | 0,
      j = u + row * v + slab * w;
    x -= u;
    y -= v;
    z -= w;
    const k = j + slab;
    return (
      (1 - z) *
        ((1 - y) * ((1 - x) * a[j] + x * a[j + 1]) + y * ((1 - x) * a[j + row] + x * a[j + row + 1])) +
      z * ((1 - y) * ((1 - x) * a[k] + x * a[k + 1]) + y * ((1 - x) * a[k + row] + x * a[k + row + 1]))
    );
  }
  function make(source, level, step = 1) {
    if (source.length !== X * Y * Z || !(level > 0 && level < 255) || ![1, 2, 3].includes(step))
      throw Error('Invalid MRI level');
    const w = Math.ceil((X - 1) / step) + 1,
      h0 = Math.ceil((Y - 1) / step) + 1,
      nz = Math.ceil((Z - 1) / step) + 1;
    const row = w,
      slab = w * h0;
    const dx = Int32Array.of(1, row, slab);
    const off = Int32Array.of(0, 1, row, row + 1, slab, slab + 1, slab + row, slab + row + 1);
    let a = source;
    if (step > 1) {
      a = new Uint8Array(slab * nz);
      for (let z = 1; z < nz - 1; z++)
        for (let y = 1; y < h0 - 1; y++) {
          let j = (z * Y + y) * step * X;
          for (let i = 1; i < w - 1; i++) a[z * slab + y * row + i] = source[j + i * step];
        }
    }
    const capacity = step === 1 ? 192000 : 64000;
    let vertices = new Float32Array(capacity * 8),
      triangles = new Uint32Array(capacity * 6);
    const rings = new Int32Array(2 * slab);
    let count = 0,
      used = 0;
    function quad(h, i, j, k, flip) {
      if (used + 6 > triangles.length) {
        const t = new Uint32Array(triangles.length * 2);
        t.set(triangles);
        triangles = t;
      }
      const a = rings[h],
        b = rings[flip ? k : i],
        c = rings[j],
        d = rings[flip ? i : k];
      triangles[used++] = a;
      triangles[used++] = b;
      triangles[used++] = c;
      triangles[used++] = a;
      triangles[used++] = c;
      triangles[used++] = d;
    }
    function vertex(u, v, w) {
      const h = 0.86;
      let x = sample(source, u - h, v, w) - sample(source, u + h, v, w);
      let y = sample(source, u, v - h, w) - sample(source, u, v + h, w);
      let z = sample(source, u, v, w - h) - sample(source, u, v, w + h);
      const g = Math.sqrt(x * x + y * y + z * z);
      const unit = 1 / (g || 1);
      x *= unit;
      y *= unit;
      z *= unit;
      // Probe nearby material in the outward hemisphere. The occlusion
      // and colour are illustrative, computed once in object coordinates.
      let shadow = 0;
      for (let i = 0; i < 2; i++) {
        const step = i ? 7 : 3,
          lead = step * 0.58;
        const p = u + x * lead,
          q = v + y * lead,
          r = w + z * lead;
        let cover = 0;
        for (let j = 0; j < 6; j++) {
          const s = j & 1 ? step : -step;
          const b = j < 2 ? s : 0,
            c = j >= 2 && j < 4 ? s : 0,
            d = j >= 4 ? s : 0;
          const weight = 0.58 + (x * b + y * c + z * d) / step;
          if (weight <= 0) continue;
          const t = sample(source, p + b, q + c, r + d);
          cover += weight * Math.max(0, Math.min(1, (t - level + 24) / 45));
        }
        shadow += cover * (i ? 0.132 : 0.174);
      }
      if (count * 8 === vertices.length) {
        const t = new Float32Array(vertices.length * 2);
        t.set(vertices);
        vertices = t;
      }
      const k = count * 8;
      vertices[k] = u + ox;
      vertices[k + 1] = v + oy;
      vertices[k + 2] = w + oz;
      vertices[k + 3] = x;
      vertices[k + 4] = y;
      vertices[k + 5] = z;
      vertices[k + 6] = Math.min(1, shadow);
      vertices[k + 7] = Math.min(1, g / 112);
    }
    for (let z = 0; z < nz - 1; z++) {
      const ring = (z & 1) * slab,
        other = ring ? -slab : slab;
      for (let y = 0; y < h0 - 1; y++) {
        let i = z * slab + y * row,
          h = ring + y * row;
        for (let x = 0; x < row - 1; x++, i++, h++) {
          const mask =
            (a[i] >= level ? 1 : 0) |
            (a[i + 1] >= level ? 2 : 0) |
            (a[i + row] >= level ? 4 : 0) |
            (a[i + row + 1] >= level ? 8 : 0) |
            (a[i + slab] >= level ? 16 : 0) |
            (a[i + slab + 1] >= level ? 32 : 0) |
            (a[i + slab + row] >= level ? 64 : 0) |
            (a[i + slab + row + 1] >= level ? 128 : 0);
          if (!mask || mask === 255) continue;
          const edges = edgeTable[mask];
          let u = 0,
            v = 0,
            w = 0;
          for (let j = 0; j < edges.length; j += 2) {
            const k = edges[j],
              axis = edges[j + 1],
              lo = i + off[k];
            const t = (level - a[lo]) / (a[lo + dx[axis]] - a[lo]);
            u += axis === 0 ? t : k & 1;
            v += axis === 1 ? t : (k >> 1) & 1;
            w += axis === 2 ? t : k >> 2;
          }
          const scale = 2 / edges.length;
          rings[h] = count;
          vertex((x + scale * u) * step, (y + scale * v) * step, (z + scale * w) * step);
          const flip = !(mask & 1);
          if ((mask ^ (mask >> 1)) & 1) quad(h, h - row, h - row + other, h + other, flip);
          if ((mask ^ (mask >> 2)) & 1) quad(h, h + other, h + other - 1, h - 1, flip);
          if ((mask ^ (mask >> 4)) & 1) quad(h, h - 1, h - 1 - row, h - row, flip);
          count++;
        }
      }
    }
    return {
      vertices: vertices.slice(0, count * 8),
      indices: triangles.slice(0, used),
      count,
      triangles: used / 3,
      level,
      step,
    };
  }
  S.NeuroMesh = Object.freeze({ make, sample, install });
})(globalThis.HWMStudio);
