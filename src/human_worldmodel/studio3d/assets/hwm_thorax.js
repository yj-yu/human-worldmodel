/* Whole-body breathing in reference-mesh metres. The volume constraint
 * applies to the five closed lobes as a group, before skeletal animation.
 * The surrounding tissue displacements are kinematics, not pressure,
 * compliance or measurements of a particular person's chest wall. */
(function (S) {
  'use strict';
  const B = S.Body;
  const smooth = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const diaphragm = 'FJ3131';
  const apex = 1.455;
  const lobe = (p) => p.group.startsWith('lung-');
  const airway = (p) => p.group === 'bronchi' || p.group === 'airway';

  // Integrate the original body triangles once. The optional pulmonary
  // study and its more detailed mesh are never fetched by the body page.
  let calibration;
  function reference() {
    if (calibration) return calibration;
    const m = B.anatomy(),
      { vertices: v, indices: f } = m.layers[5];
    const lobes = m.parts.filter(lobe).map((p) => {
      let volume = 0;
      for (let i = p.layerStart; i < p.layerStart + 3 * p.m; i += 3) {
        const a = f[i] * 12,
          b = f[i + 1] * 12,
          c = f[i + 2] * 12;
        volume +=
          (v[a + 1] - apex) * (v[b + 2] * v[c] - v[b] * v[c + 2]) +
          (v[b + 1] - apex) * (v[c + 2] * v[a] - v[c] * v[a + 2]) +
          (v[c + 1] - apex) * (v[a + 2] * v[b] - v[a] * v[b + 2]);
      }
      return { key: p.key, base: (volume * 1e6) / 6 };
    });
    if (lobes.length !== 5 || lobes.some((l) => !(l.base > 0)))
      throw Error('Expected five oriented lung surfaces');
    const base = lobes.reduce((n, l) => n + l.base, 0);
    return (calibration = { base, lobes });
  }
  // Positive diagonal scales keep the two lungs on their own side
  // at every intermediate point. Each lobe sees the same determinant.
  // Limits are the display envelope of this atlas, not clinical cutoffs.
  const LIMIT = 2500;
  const start = [0.916, 0.819, 0.916],
    end = [1.26, 1.21, 1.31];
  const scale = (t, i) => start[i] + t * (end[i] - start[i]);
  const det = (t) => scale(t, 0) * scale(t, 1) * scale(t, 2);
  function expansion(volume) {
    if (!Number.isFinite(volume) || volume < 0) throw RangeError('Inhaled volume');
    const raw = reference().base,
      shown = Math.min(LIMIT, volume);
    const target = det(0) + shown / raw;
    if (target > det(1)) throw RangeError('Lung reference too small');
    let lo = 0,
      hi = 1;
    // The strictly increasing product is an enclosed-volume constraint,
    // independent of the viewing angle, heart phase and mesh resolution.
    for (let j = 0; j < 32 && shown > 0; j++) {
      const m = 0.5 * (lo + hi);
      if (det(m) < target) lo = m;
      else hi = m;
    }
    const t = shown === 0 ? 0 : (lo + hi) * 0.5;
    return { volume, shown, t, x: scale(t, 0), y: scale(t, 1), z: scale(t, 2) };
  }
  function frame(phase, depth) {
    return expansion(S.Lung.sample(S.Lung.breath(1, depth), phase).volume);
  }
  // The two triplets are offsets from the original reference surface
  // at end expiration, and the excursion to the upper fitting pose.
  // All lengths here are metres. See docs/74-chest.md for assumptions.
  function field(p, x, y, z, out, i = 0) {
    out[i] = out[i + 1] = out[i + 2] = out[i + 3] = out[i + 4] = out[i + 5] = 0;
    if (!p || p.key === 'FJ3149' || p.key === 'FJ3148' || y < 0.94 || y > 1.53 || Math.abs(x) > 0.222) return;
    let ax = 0,
      ay = 0,
      az = 0,
      dx = 0,
      dy = 0,
      dz = 0;
    if (lobe(p) || airway(p)) {
      const a = lobe(p) ? 1 : 1 - smooth(1.403, 1.474, y);
      const sign = Math.sign(x) * smooth(0, 0.01, Math.abs(x));
      ax = (1 - start[0]) * (sign * 0.065 - x) * a;
      ay = (1 - start[1]) * (1.388 - y) * a;
      az = (start[2] - 1) * z * a;
      dx = ((end[0] - 1) * x + sign * 0.004) * a - ax;
      dy = (end[1] - 1) * (y - 1.405) * a - ay;
      dz = (end[2] - 1) * (z + 0.062) * a - az;
    } else if (p.layer === 6) {
      ay = 0.005;
      dy = -0.041;
      dz = 0.011;
    } else if (p.key === diaphragm || p.layer === 4) {
      let support = smooth(0.96, 1.195, y) * (1 - smooth(1.271, 1.35, y));
      if (p.key === diaphragm) {
        // The crura attach close to the lumbar spine.
        support *=
          1 -
          0.92 *
            (1 - smooth(0.02, 0.064, Math.abs(x))) *
            (1 - smooth(0.026, 0.05, z)) *
            (1 - smooth(1.17, 1.245, y));
      } else if (p.group === 'liver') {
        ax = -0.035 * (x + 0.008);
        ay = -0.005;
        az = -0.051 * (z - 0.03);
        az +=
          0.006 *
          (1 - smooth(0.005, 0.065, z + az)) *
          (1 - smooth(0.04, 0.083, Math.abs(x + ax))) *
          smooth(1.11, 1.19, y + ay);
      } else if (p.group === 'kidney' || p.group === 'urinary') {
        // Blend down the ureters. No effect on the bladder neck or urethra.
        ay = -0.011 * smooth(0.965, 1.043, y);
      }
      dy = -0.075 * support;
      dx = x * 0.038 * support;
      dz = (z + 0.048) * 0.112 * support;
    } else if (p.layer === 7 || p.layer === 3) {
      const u =
        smooth(0.97, 1.204, y) * (1 - smooth(1.34, 1.454, y)) * (1 - smooth(0.127, 0.171, Math.abs(x)));
      dx = x * u * 0.084;
      dz = (z + 0.047) * u * 0.13;
      dy = -Math.min(0.075, (1.465 - y) * 0.25) * u;
    } else if (p.layer <= 2) {
      const height = smooth(0.951, 1.124, y) * (1 - smooth(1.39, 1.515, y));
      const trunk = height * (1 - smooth(0.15, 0.219, Math.abs(x))) * (p.group === 'spine' ? 0.08 : 1);
      const hinge = smooth(-0.091, 0.014, z + Math.abs(x) * 0.41);
      dx = x * 0.35 * trunk;
      dz = (z + 0.038) * 0.38 * trunk;
      dy = 0.01634 * trunk * hinge;
      if (p.layer === 0) {
        az =
          0.0054 *
          smooth(0.052, 0.082, z) *
          smooth(1.176, 1.224, y) *
          (1 - smooth(1.377, 1.442, y)) *
          (1 - smooth(0.023, 0.076, Math.abs(x)));
        dz += 0.033 * smooth(0.015, 0.112, z + az) * smooth(0.95, 1.121, y) * (1 - smooth(1.126, 1.22, y));
      }
    }
    out[i] = ax;
    out[i + 1] = ay;
    out[i + 2] = az;
    out[i + 3] = dx;
    out[i + 4] = dy;
    out[i + 5] = dz;
  }
  function center(p, c) {
    const [x, y, z] = p.bounds.center,
      d = [];
    field(p, x, y, z, d);
    return [x + d[0] + c.t * d[3], y + d[1] + c.t * d[4], z + d[2] + c.t * d[5]];
  }
  const bound = new WeakMap();
  // Shared by the main renderer and the local playback workers.
  function deform(src, vertices, offsets, index, c) {
    vertices.set(src);
    for (let i = 0, j = 0; i < src.length; i += 12, j += 6) {
      vertices[i] += offsets[j] + offsets[j + 3] * c.t;
      vertices[i + 1] += offsets[j + 1] + offsets[j + 4] * c.t;
      vertices[i + 2] += offsets[j + 2] + offsets[j + 5] * c.t;
      if (index === 5 && src[i + 10] >> 12 === 6) {
        const x = src[i + 3] / c.x,
          y = src[i + 4] / c.y,
          z = src[i + 5] / c.z;
        const r = 1 / Math.max(1e-9, Math.sqrt(x * x + y * y + z * z));
        vertices[i + 3] = x * r;
        vertices[i + 4] = y * r;
        vertices[i + 5] = z * r;
      }
    }
  }
  function attach(layer, index) {
    if (bound.has(layer)) return bound.get(layer);
    const { byId } = B.anatomy(),
      { vertices: v, indices: f } = layer;
    const offsets = new Float32Array(6 * layer.count);
    for (let i = 0, j = 0; i < v.length; i += 12, j += 6) {
      // A fresh buffer already contains zeros outside the chest envelope.
      const y = v[i + 1];
      if (y >= 0.94 && y <= 1.53 && Math.abs(v[i]) <= 0.222)
        field(byId[v[i + 10] & 4095], v[i], y, v[i + 2], offsets, j);
    }
    // Stable draw prefixes preserve both the source atlas and its part IDs.
    let limit = f.length,
      indices = f;
    if (index === 1 || index === 5) {
      const first = index === 1 ? (p) => p.key === diaphragm : airway;
      const group = new Int8Array(4096).fill(1);
      for (const p of byId) if (p && first(p)) group[p.id] = 0;
      const selected = B.groupFaces(layer, group, 2);
      indices = selected.indices;
      limit = selected.limits[1];
    }
    const full = { ...layer, indices },
      part = { ...full, indices: indices.subarray(0, limit), triangles: limit / 3 };
    let vertices;
    const cache = new WeakMap();
    function project(source, c, only) {
      const row = source === result ? (only ? part : full) : source;
      if (!c) return row;
      let view = cache.get(row);
      if (!view) {
        vertices ??= new Float32Array(v.length);
        view = { ...row, bindSource: row.bindSource || layer, vertices };
        cache.set(row, view);
      }
      deform(row.vertices, vertices, offsets, index, c);
      return view;
    }
    const result = { ...full, vent: { offsets, project, limit } };
    bound.set(layer, result);
    return result;
  }
  function layers(rows) {
    return rows.map(attach);
  }
  const only = (s, i) => (i === 1 && s.diaphragmOnly) || (i === 5 && s.airwayOnly);
  const visible = (p, s) =>
    (p.layer !== 1 || !s.diaphragmOnly || p.key === diaphragm) &&
    (p.layer !== 5 || !s.airwayOnly || airway(p));
  S.Thorax = Object.freeze({
    reference,
    frame,
    expansion,
    field,
    center,
    layers,
    deform,
    softTissue: (layer) => attach(layer, 4),
    only,
    visible,
    diaphragm,
    LIMIT,
  });
})(globalThis.HWMStudio);
