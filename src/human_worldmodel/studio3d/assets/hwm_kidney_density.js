/* A translucent isodensity surface of sampled terminal positions. Its
   shape is a rendering aid only and never determines vascular resistance. */
(function (S) {
  'use strict';
  const step = 1.2,
    origin = -10,
    sigma = 3.2,
    level = 1.5;
  const X = 60,
    Y = 72,
    Z = 116,
    plane = X * Y,
    total = plane * Z;
  const unit = (v) => Math.round(v / step);
  function density(d) {
    const f = new Float32Array(total),
      tmp = new Float32Array(total);
    const weight = 8 / step ** 3;
    for (let i = d.paths; i < d.size; i++) {
      const a = (d.xyz[3 * i] * 0.001 - origin) / step,
        b = (d.xyz[3 * i + 1] * 0.001 - origin) / step,
        c = (d.xyz[3 * i + 2] * 0.001 - origin) / step;
      const x = a | 0,
        y = b | 0,
        z = c | 0;
      if (x < 1 || y < 1 || z < 1 || x >= X - 2 || y >= Y - 2 || z >= Z - 2)
        throw new RangeError('density extent');
      for (let j = 0; j < 8; j++) {
        const u = j & 1,
          v = (j >> 1) & 1,
          w = (j >> 2) & 1;
        f[x + u + (y + v) * X + (z + w) * plane] +=
          weight * (u ? a - x : x + 1 - a) * (v ? b - y : y + 1 - b) * (w ? c - z : z + 1 - c);
      }
    }
    const radius = unit(3 * sigma),
      kernel = new Float32Array(2 * radius + 1);
    let sum = 0;
    for (let k = -radius; k <= radius; k++)
      sum += kernel[k + radius] = Math.exp(-0.5 * ((k * step) / sigma) ** 2);
    for (let i = 0; i < kernel.length; i++) kernel[i] /= sum;
    function blur(src, target, stride, n) {
      for (let row = 0; row < total; row += stride * n) {
        for (let i = 0; i < n; i++) {
          const a = row + stride * i,
            lo = Math.max(-radius, -i),
            hi = Math.min(radius, n - i - 1);
          for (let j = a; j < a + stride; j++) {
            let v = 0;
            for (let k = lo; k <= hi; k++) v += kernel[k + radius] * src[j + stride * k];
            target[j] = v;
          }
        }
      }
    }
    blur(f, tmp, 1, X);
    blur(tmp, f, X, Y);
    blur(f, tmp, plane, Z);
    return tmp;
  }
  function build(d) {
    const f = density(d),
      steps = [1, X, plane],
      cells = new Int32Array(total).fill(-1);
    const positions = [],
      normals = [],
      faces = [];
    const corners = [0, 1, X, X + 1, plane, plane + 1, plane + X, plane + X + 1];
    function quad(i, b, c, flip) {
      const a = cells[i],
        x = cells[i - b],
        y = cells[i - b - c],
        z = cells[i - c];
      if (x < 0 || y < 0 || z < 0) throw new Error('open isosurface');
      if (flip) faces.push(a, z, y, a, y, x);
      else faces.push(a, x, y, a, y, z);
    }
    for (let z = 1; z < Z - 2; z++)
      for (let y = 1; y < Y - 2; y++)
        for (let x = 1; x < X - 2; x++) {
          const i = x + y * X + z * plane;
          let bits = 0;
          for (let j = 0; j < 8; j++) if (f[i + corners[j]] >= level) bits |= 1 << j;
          if (!bits || bits === 255) continue;
          let a = 0,
            b = 0,
            c = 0,
            count = 0;
          for (let j = 0; j < 8; j++) {
            const base = i + corners[j];
            for (let axis = 0; axis < 3; axis++) {
              const other = j | (1 << axis);
              if (j === other || ((bits >> j) & 1) === ((bits >> other) & 1)) continue;
              const t = (level - f[base]) / (f[i + corners[other]] - f[base]);
              a += (j & 1) + (axis === 0 ? t : 0);
              b += ((j >> 1) & 1) + (axis === 1 ? t : 0);
              c += ((j >> 2) & 1) + (axis === 2 ? t : 0);
              count++;
            }
          }
          a /= count;
          b /= count;
          c /= count;
          cells[i] = positions.length / 3;
          positions.push((x + a) * step + origin, (y + b) * step + origin, (z + c) * step + origin);
          let nx = 0,
            ny = 0,
            nz = 0;
          for (let j = 0; j < 8; j++) {
            const base = i + corners[j],
              w = (j & 1 ? a : 1 - a) * (j & 2 ? b : 1 - b) * (j & 4 ? c : 1 - c);
            nx += w * (f[base - 1] - f[base + 1]);
            ny += w * (f[base - X] - f[base + X]);
            nz += w * (f[base - plane] - f[base + plane]);
          }
          const gain = 1 / (Math.hypot(nx, ny, nz) || 1);
          normals.push(nx * gain, ny * gain, nz * gain);
          for (let axis = 0; axis < 3; axis++) {
            if ((bits & 1) !== ((bits >> (1 << axis)) & 1))
              quad(i, steps[(axis + 1) % 3], steps[(axis + 2) % 3], (bits & 1) === 0);
          }
        }
    return {
      vertices: new Float32Array(positions),
      normals: new Float32Array(normals),
      indices: new Uint32Array(faces),
      level,
      step,
      sigma,
    };
  }
  S.KidneyDensity = Object.freeze({ build });
})(globalThis.HWMStudio);
