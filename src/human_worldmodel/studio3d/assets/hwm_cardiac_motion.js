/* The native heart, chamber casts and valves share a single material
 * grid. No volume, time or patient record is fitted in the browser.
 * See tools/atlas/build_cardiac.py and docs/77-beating-heart.md. */
(function (S) {
  'use strict';
  const step = 9,
    side = 18,
    total = side ** 3;
  const keys = ['FJ2422', 'FJ2423', 'FJ2425', 'FJ2424'];
  // Unpack once on demand. Interleave the three vector fields so that
  // one stencil evaluates all nine coefficients for a material point.
  function decode() {
    const { field, scales } = S.CardiacData,
      src = atob(field);
    if (src.length !== 2 * total * 9) throw Error('Cardiac displacement size');
    const data = new Float64Array(total * 9);
    let i = 0;
    for (const scale of scales) {
      const start = (i / (6 * total)) * 3;
      for (let k = 0; k < total; k++)
        for (let j = 0; j < 3; j++) {
          const v = src.charCodeAt(i++) | (src.charCodeAt(i++) << 8);
          data[k * 9 + start + j] = (v > 32767 ? v - 65536 : v) / (1000 * scale);
        }
    }
    return data;
  }
  function weights(w, k, q) {
    const center = Math.floor(q + 0.5),
      d = q - center;
    if (center < 1 || center >= side - 1) throw RangeError('Heart outside grid');
    w[k] = 0.5 * (0.5 - d) ** 2;
    w[k + 1] = 0.75 - d * d;
    w[k + 2] = 0.5 * (0.5 + d) ** 2;
    return center - 1;
  }
  function sample(data, x, y, z, w, out) {
    const a = weights(w, 0, (1000 * x + 54) / step),
      b = weights(w, 3, (1000 * y - 1233) / step),
      c = weights(w, 6, (1000 * z + 36) / step);
    out.fill(0);
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        const f = w[i] * w[3 + j];
        let offset = 9 * ((side * (a + i) + b + j) * side + c);
        for (let l = 0; l < 3; l++) {
          const p = f * w[l + 6];
          for (let k = 0; k < 9; k++) out[k] += p * data[offset++];
        }
      }
  }
  function coefficients(data, v) {
    const w = new Float64Array(9),
      sum = new Float64Array(9);
    const start = new Float32Array(v.length),
      bend = new Float32Array(v.length),
      twist = new Float32Array(v.length);
    for (let i = 0; i < v.length; i += 3) {
      sample(data, v[i], v[i + 1], v[i + 2], w, sum);
      for (let k = 0; k < 3; k++) {
        start[i + k] = sum[k];
        bend[i + k] = sum[k + 3];
        twist[i + k] = sum[k + 6];
      }
    }
    return [start, bend, twist];
  }
  function move(rest, fields, t, output) {
    if (!Number.isFinite(t) || t < 0 || t > 1) throw RangeError('Cardiac contraction');
    const [u, v, w] = fields,
      k = 4 * t * (1 - t),
      l = k * (2 * t - 1);
    for (let i = 0; i < rest.length; i++) output[i] = rest[i] + u[i] * t + v[i] * k + w[i] * l;
    return output;
  }
  // Oriented tetrahedra, in mL, using a nearby origin to keep the sum
  // stable. Chamber records are the atlas casts, including overlap with
  // independently delineated papillary muscles and valve tissue.
  function volume(p, faces) {
    const x = p[0],
      y = p[1],
      z = p[2];
    let v = 0;
    for (let i = 0; i < faces.length; i += 3) {
      const a = 3 * faces[i],
        b = 3 * faces[i + 1],
        c = 3 * faces[i + 2];
      const bx = p[b] - x,
        by = p[b + 1] - y,
        bz = p[b + 2] - z,
        cx = p[c] - x,
        cy = p[c + 1] - y,
        cz = p[c + 2] - z;
      v +=
        (p[a] - x) * (by * cz - bz * cy) +
        (p[a + 1] - y) * (bz * cx - bx * cz) +
        (p[a + 2] - z) * (bx * cy - by * cx);
    }
    return v * (1e6 / 6);
  }
  let cache;
  function model() {
    if (cache) return cache;
    const grid = decode();
    const parts = S.CardiacData.parts();
    if (parts.length !== 84) throw Error('Incomplete heart atlas');
    const byId = new Map(),
      byKey = new Map();
    for (const part of parts) {
      const v = part.geometry.positions;
      part.layer = 6;
      part.fields = coefficients(grid, v);
      part.points = new Float32Array(v.length);
      part.pump = -1;
      byId.set(part.id, part);
      byKey.set(part.key, part);
    }
    function pose(part, pump) {
      if (part.pump !== pump) {
        move(part.geometry.positions, part.fields, pump, part.points);
        part.pump = pump;
      }
      return part.points;
    }
    function point(v, pump) {
      const position = new Float64Array(3);
      return move(v, coefficients(grid, v), pump, position);
    }
    function measure(key, pump) {
      const p = byKey.get(key);
      return volume(pose(p, pump), p.geometry.indices);
    }
    const diastole = keys.map((key) => measure(key, 0));
    function read(pump) {
      const ml = keys.map((key) => measure(key, pump));
      return {
        pump,
        ml,
        diastole: diastole.slice(),
        leftFraction: ml[0] / diastole[0],
        ejected: diastole[0] - ml[0],
        rightEjected: diastole[1] - ml[1],
      };
    }
    cache = { parts, byId, byKey, pose, point, measure, read };
    return cache;
  }
  S.CardiacMotion = Object.freeze({ keys: Object.freeze(keys), model, volume });
})(globalThis.HWMStudio);
