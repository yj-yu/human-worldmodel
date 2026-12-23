/* BodyParts3D 4.0. The postprandial MRI studies provide group-level scalar
 * constraints, not image data. The shape and periodic wave are illustrative.
 * Coordinates in mm. x follows the anatomical left-right axis. Rotate the
 * other two axes by 45° for the longitudinal section through the antrum.
 */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const keys = ['FJ2564', 'FJ2563', 'FJ2573', 'FJ3499', 'FJ3594'];
  const tau = 2 * Math.PI;
  function smooth(a, b, x) {
    const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return u * u * (3 - 2 * u);
  }
  function volume(p, f) {
    let sum = 0;
    for (let i = 0; i < f.length; i += 3) {
      const a = f[i] * 3,
        b = f[i + 1] * 3,
        c = f[i + 2] * 3;
      sum +=
        p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) +
        p[b] * (p[c + 1] * p[a + 2] - p[c + 2] * p[a + 1]) +
        p[c] * (p[a + 1] * p[b + 2] - p[a + 2] * p[b + 1]);
    }
    return sum / 6000;
  }
  // Loop subdivision on closed, two-manifold surfaces. New smooth samples
  // are for rendering, with unchanged connectivity across the edge seams.
  function subdivide(p, f) {
    const n = p.length / 3,
      edges = new Map(),
      links = Array.from({ length: n }, () => []);
    const points = new Float64Array((n + f.length / 2) * 3);
    const faces = new Uint32Array(f.length * 4);
    function edge(a, b, opposite) {
      const key = Math.min(a, b) * n + Math.max(a, b);
      let index = edges.get(key);
      if (index === undefined) {
        index = n + edges.size;
        edges.set(key, index);
        links[a].push(b);
        links[b].push(a);
        for (let j = 0; j < 3; j++) points[3 * index + j] = (3 / 8) * (p[3 * a + j] + p[3 * b + j]);
      }
      for (let j = 0; j < 3; j++) points[3 * index + j] += p[3 * opposite + j] / 8;
      return index;
    }
    for (let i = 0; i < f.length; i += 3) {
      const a = f[i],
        b = f[i + 1],
        c = f[i + 2],
        ab = edge(a, b, c),
        bc = edge(b, c, a),
        ca = edge(c, a, b);
      faces.set([a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca], 4 * i);
    }
    if (edges.size * 2 !== f.length) throw new Error('Open gastric surface');
    for (let i = 0; i < n; i++) {
      const k = links[i].length,
        total = 5 / 8 - (3 / 8 + Math.cos(tau / k) / 4) ** 2;
      for (let j = 0; j < 3; j++) {
        let v = 0;
        for (const q of links[i]) v += p[q * 3 + j];
        points[i * 3 + j] = (1 - total) * p[i * 3 + j] + (total * v) / k;
      }
    }
    return [points, faces];
  }
  function extract(data, id, level) {
    const part = data.ranges.get(keys[id]),
      layer = data.layers[part.layer];
    let p = new Float64Array(part.n * 3),
      f = new Uint32Array(part.m * 3);
    for (let i = 0; i < part.n; i++) {
      const k = (i + part.layerVertex) * 12;
      const x = 1000 * layer.vertices[k],
        y = 1000 * layer.vertices[k + 1] - 1175,
        z = 1000 * layer.vertices[k + 2] - 50;
      p[3 * i] = x;
      p[3 * i + 1] = (y - z) * Math.SQRT1_2;
      p[3 * i + 2] = (y + z) * Math.SQRT1_2;
    }
    for (let i = 0; i < f.length; i++) f[i] = layer.indices[part.layerStart + i] - part.layerVertex;
    const raw = volume(p, f);
    for (let i = 0; i < level; i++) [p, f] = subdivide(p, f);
    const weights = new Float64Array(p.length / 3);
    for (let i = 0; i < weights.length; i++) weights[i] = smooth(55, 85, p[3 * i]);
    return { id, key: part.key, raw, rest: p, faces: f, weights };
  }
  function scale(mesh, src, dest, k, q) {
    for (let i = 0; i < src.length; i += 3) {
      const radius = k * (1 + q * mesh.weights[i / 3]);
      dest[i] = src[i];
      dest[i + 1] = src[i + 1] * radius;
      dest[i + 2] = src[i + 2] * radius;
    }
  }
  const cache = [];
  function geometry(detail = 2) {
    if (detail !== 1 && detail !== 2) throw new RangeError('gastric detail');
    if (!cache[detail]) {
      const body = S.Body.anatomy();
      const meshes = keys.map((_, i) => extract(body, i, i === 0 ? detail : i > 2 ? 0 : Math.min(detail, 1)));
      const stomach = meshes[0],
        { rest, faces } = stomach;
      const base = volume(rest, faces);
      // With x fixed, volume is quadratic in the transverse dilation q.
      // The compensating fundus and the contracting antrum must not share
      // any triangle, so the two coefficients are constant over time.
      for (let i = 0; i < faces.length; i += 3) {
        const a = rest[3 * faces[i]],
          b = rest[3 * faces[i + 1]],
          c = rest[3 * faces[i + 2]];
        if (Math.min(a, b, c) < 34 && Math.max(a, b, c) > 55) throw new Error('Gastric support overlap');
      }
      const scaled = (q) => {
        const p = new Float64Array(rest.length);
        scale(stomach, rest, p, 1, q);
        return volume(p, faces);
      };
      const hi = scaled(1),
        lo = scaled(-1);
      cache[detail] = { meshes, base, linear: (hi - lo) * 0.5, square: (hi + lo) * 0.5 - base };
    }
    return cache[detail];
  }
  function create(detail = 2) {
    const geo = geometry(detail);
    return {
      geo,
      meshes: geo.meshes.map((m) => ({ ...m, positions: new Float64Array(m.rest.length) })),
      contracted: new Float64Array(geo.meshes[0].rest.length),
    };
  }
  // A periodic radial wave. The reference for slice-1 occlusion was the
  // median of the largest 10% of areas. Fit a peak depth to a *mean* of
  // clipped fractional reductions measured relative to that reference.
  function shape(cos) {
    const u = 0.5 + 0.5 * cos;
    return u / (0.25 + 0.75 * u);
  }
  const amplitudes = new Map();
  function amplitude(mean) {
    if (amplitudes.has(mean)) return amplitudes.get(mean);
    if (!(mean >= 0 && mean <= 0.6)) throw new RangeError('occlusion');
    const min = shape(-Math.cos(Math.PI * 0.05));
    let positiveMean = 0;
    for (let i = 0; i < 1024; i++)
      positiveMean += Math.max(0, shape(Math.cos(((i + 0.5) * tau) / 1024)) - min) / 1024;
    const peak = mean / (positiveMean + mean * min);
    amplitudes.set(mean, peak);
    return peak;
  }
  // Optional paired section coordinates and peak depths, ordered from
  // pylorus to proximal antrum. Only the wall between sites is inferred.
  function depthAt(x, depth, sites) {
    if (!sites) return depth;
    const i = x < sites[1].x ? 0 : 1;
    const a = sites[i],
      b = sites[i + 1];
    return a.depth + (b.depth - a.depth) * smooth(a.x, b.x, x);
  }
  function wave(phase, study, x) {
    const { speed, cpm, occlusion } = study;
    return (
      depthAt(x, amplitude(occlusion[0] / 100), study.sites) *
      shape(Math.cos(tau * (phase + (x * cpm[0]) / (60 * speed[0]))))
    );
  }
  function bend(p, dest, phase, motion) {
    const omega = (tau * motion.cpm[0]) / (60 * motion.speed[0]),
      depth = amplitude(motion.occlusion[0] / 100);
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i],
        y = p[i + 1],
        z = p[i + 2];
      const mask = smooth(-19, -7, x) * smooth(34, 16, x) * smooth(7, -22, y);
      if (mask === 0) continue;
      const strength = depthAt(x, depth, motion.sites) * shape(Math.cos(tau * phase + x * omega));
      const r = 1 - mask * (1 - Math.sqrt(1 - strength));
      const cy = -46 + 14 * smooth(0, -23, x) + 11 * smooth(11, 34, x);
      const cz = -14 * smooth(-1, -18, x);
      dest[i + 1] = cy + r * (y - cy);
      dest[i + 2] = cz + r * (z - cz);
    }
  }
  function update(state, ml, phase, motion) {
    const { geo, meshes, contracted } = state;
    if (!(ml >= 25 && ml <= 1200 && Number.isFinite(phase))) throw new RangeError('MRI volume or phase');
    const first = meshes[0];
    contracted.set(first.rest);
    if (motion) bend(first.rest, contracted, phase, motion);
    const gap = geo.base - volume(contracted, first.faces);
    const q = (2 * gap) / (geo.linear + Math.sqrt(geo.linear ** 2 + 4 * geo.square * gap));
    const k = Math.sqrt(ml / geo.base);
    for (const m of meshes) scale(m, m.id === 0 ? contracted : m.rest, m.positions, k, q);
    state.k = k;
    state.q = q;
    state.ml = ml;
    return state;
  }
  function measured(arm, t) {
    if (!(t >= 0 && t <= 360)) throw new RangeError('MRI time');
    const m = arm.means,
      i = Math.min(2, Math.floor(t / 120)),
      r = t / 120 - i;
    return m[i] * (1 - r) + m[i + 1] * r;
  }
  // Intersect a real sagittal plane with the deformed triangles. Use
  // directed segments to integrate signed area without assuming a circle.
  function slice(mesh, x = 0.2, distal = false) {
    const { positions: p, faces: f } = mesh;
    const lines = [];
    let sum = 0;
    for (let i = 0; i < f.length; i += 3) {
      const a = 3 * f[i],
        b = 3 * f[i + 1],
        c = 3 * f[i + 2];
      if (p[a] < x === p[b] < x && p[b] < x === p[c] < x) continue;
      if (distal && p[a + 1] > 0) continue;
      let ay, az, by, bz;
      for (let j = 0; j < 3; j++) {
        const u = f[i + j] * 3,
          v = f[i + ((j + 1) % 3)] * 3;
        if (p[u] < x === p[v] < x) continue;
        const k = (x - p[u]) / (p[v] - p[u]);
        const y = p[u + 1] + k * (p[v + 1] - p[u + 1]),
          z = p[u + 2] + k * (p[v + 2] - p[u + 2]);
        if (p[u] < x) {
          ay = y;
          az = z;
        } else {
          by = y;
          bz = z;
        }
      }
      sum += ay * bz - by * az;
      lines.push([ay, az, by, bz]);
    }
    return { lines, cm2: Math.abs(sum) / 200 };
  }
  // Preview sagittal sections of the undilated distal chamber. With the
  // atlas volume fixed, bend leaves x unchanged, and the compensating
  // dilation has disjoint support. Only triangles crossing the cut at
  // rest can ever contribute, including both of their deformed edges.
  function antralSection(mesh, x) {
    if (mesh.id !== 0 || !(x >= -14 && x <= 18)) throw new RangeError('antral section');
    const { rest, faces } = mesh;
    const indices = [],
      vertices = [],
      order = new Map();
    for (let j = 0; j < faces.length; j += 3) {
      const a = rest[3 * faces[j]] < x,
        b = rest[3 * faces[j + 1]] < x,
        c = rest[3 * faces[j + 2]] < x;
      if (a === b && b === c) continue;
      // The same plane can intersect the superior fundus in a
      // separate loop. Only the negative-y antral lumen is measured.
      if (rest[3 * faces[j] + 1] > 0) continue;
      for (let k = j; k < j + 3; k++) {
        const i = faces[k];
        if (!order.has(i)) {
          if (mesh.weights[i] !== 0) throw new Error('Fundal support intersects section');
          order.set(i, order.size);
          vertices.push(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]);
        }
        indices.push(order.get(i));
      }
    }
    const source = Float64Array.from(vertices);
    const local = { positions: source.slice(), faces: Uint32Array.from(indices) };
    return (phase, motion) => {
      local.positions.set(source);
      if (motion) bend(source, local.positions, phase, motion);
      return slice(local, x);
    };
  }
  S.Gastric = Object.freeze({ create, update, volume, measured, wave, amplitude, slice, antralSection });
})(globalThis);
