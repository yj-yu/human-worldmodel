/* Volume-constrained bladder surface for the water lab. Geometry follows
 * BodyParts3D, not a subject scan. Dimensions and volumes in mm and mL.
 * Morphometry and clock definitions: tools/evidence/WATER.md. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const wall = 44.6,
    low = 40,
    high = 550;
  const clip = (x, a, b) => Math.max(a, Math.min(b, x));
  const fade = (x) => {
    x = clip(x, 0, 1);
    return x * x * (3 - 2 * x);
  };
  const pivot = [-0.8, 867.84, -8.5];

  function measure(xyz, faces) {
    // Integrate signed tetrahedra with a nearby reference point.
    let vol = 0,
      area = 0;
    const cx = xyz[0],
      cy = xyz[1],
      cz = xyz[2];
    for (let f = 0; f < faces.length; f += 3) {
      const ia = faces[f] * 3,
        ib = faces[f + 1] * 3,
        ic = faces[f + 2] * 3;
      const x = xyz[ia],
        y = xyz[ia + 1],
        z = xyz[ia + 2];
      const a = xyz[ib] - x,
        b = xyz[ib + 1] - y,
        c = xyz[ib + 2] - z;
      const d = xyz[ic] - x,
        e = xyz[ic + 1] - y,
        g = xyz[ic + 2] - z;
      const nx = b * g - c * e,
        ny = c * d - a * g,
        nz = a * e - b * d;
      area += Math.sqrt(nx * nx + ny * ny + nz * nz);
      vol += (x - cx) * nx + (y - cy) * ny + (z - cz) * nz;
    }
    area *= 0.5;
    vol /= 6;
    return { volume: vol / 1000, area, si: Math.cbrt(36 * Math.PI * vol * vol) / area };
  }

  function partRow(part, geo) {
    const xyz = Float64Array.from(
      geo.positions.subarray(part.vertex * 3, (part.vertex + part.n) * 3),
      (x) => x * 1000,
    );
    const light = Float32Array.from({ length: part.n }, (_, i) => geo.uvs[(i + part.vertex) * 2 + 1]);
    const faces = geo.indices.slice(part.start, part.start + 3 * part.m);
    for (let i = 0; i < faces.length; i++) faces[i] -= part.vertex;
    const code = part.key;
    const type =
      code === 'FJ3149'
        ? 4
        : code === 'FJ3148'
          ? 5
          : part.group === 'kidney'
            ? 1
            : part.group === 'urinary'
              ? 2
              : part.group.endsWith('arteries')
                ? 3
                : 0;
    return { part, xyz, light, faces, type };
  }
  let source;
  function anatomy() {
    if (source) return source;
    const d = S.AtlasRenderer.decodeUrinary();
    source = d.parts.map((p) => partRow(p, d.groups.get(p.group).geometry));
    return source;
  }
  // Loop subdivision on the closed bladder. No smoothing across the neck
  // into other organs. Restore the native signed volume before deformation.
  function subdivide(row) {
    const { xyz, light, faces } = row;
    const n = light.length;
    const neighbors = Array.from({ length: n }, () => new Set());
    const pts = Array.from(xyz),
      ao = Array.from(light),
      edges = new Map();
    const out = new Uint32Array(4 * faces.length);
    function edge(a, b, c) {
      const k = Math.min(a, b) * n + Math.max(a, b);
      const prior = edges.get(k);
      if (prior) {
        const i = prior.index;
        for (let j = 0; j < 3; j++) {
          pts[3 * i + j] =
            0.375 * (xyz[3 * a + j] + xyz[3 * b + j]) + 0.125 * (xyz[3 * prior.other + j] + xyz[3 * c + j]);
        }
        edges.delete(k);
        return i;
      }
      neighbors[a].add(b);
      neighbors[b].add(a);
      const index = ao.length;
      edges.set(k, { index, other: c });
      ao.push((light[a] + light[b]) * 0.5);
      pts.push(0, 0, 0);
      return index;
    }
    for (let i = 0; i < faces.length; i += 3) {
      const a = faces[i],
        b = faces[i + 1],
        c = faces[i + 2];
      const p = edge(a, b, c),
        q = edge(b, c, a),
        r = edge(c, a, b);
      out.set([a, p, r, p, b, q, r, q, c, p, q, r], 4 * i);
    }
    if (edges.size) throw Error('Urinary shell has open edges');
    for (let i = 0; i < n; i++) {
      const k = neighbors[i].size;
      const beta = (0.625 - (0.375 + 0.25 * Math.cos((2 * Math.PI) / k)) ** 2) / k;
      for (const j of neighbors[i])
        for (let h = 0; h < 3; h++) pts[3 * i + h] += beta * (xyz[3 * j + h] - xyz[3 * i + h]);
    }
    return { ...row, xyz: Float64Array.from(pts), light: Float32Array.from(ao), faces: out };
  }
  function template(passes = 3) {
    let row = anatomy().find((r) => r.type === 4);
    const original = measure(row.xyz, row.faces);
    for (let pass = 0; pass < passes; pass++) row = subdivide(row);
    const { xyz } = row;
    const factor = Math.cbrt(original.volume / measure(xyz, row.faces).volume);
    const min = [Infinity, Infinity, Infinity],
      max = min.map((x) => -x);
    const positions = xyz.map((x, i) => x * factor + pivot[i % 3] * (1 - factor));
    for (let j = 0; j < positions.length; j++) {
      const i = j % 3;
      min[i] = Math.min(min[i], positions[j]);
      max[i] = Math.max(max[i], positions[j]);
    }
    // Keep the inferior pole at the original bladder neck. Otherwise
    // smoothing raises it above the urethral tip as the dome expands.
    const dy = pivot[1] - min[1];
    for (let i = 1; i < positions.length; i += 3) positions[i] += dy;
    min[1] += dy;
    max[1] += dy;
    const center = min.map((x, i) => 0.5 * (max[i] + x));
    return { ...row, xyz: positions, original, center, min, max };
  }
  let shared;
  const reference = () => (shared ??= template(3));
  // An affine family on the same connected template. Axial stretch is
  // larger at the dome. Exponents sum to 1 so the determinant is exact.
  function shape(row, volume) {
    if (!Number.isFinite(volume) || volume < 0) throw RangeError('urinary volume');
    const shown = clip(volume, low, high);
    const ratio = (shown + wall) / row.original.volume;
    const scale = [ratio ** 0.27, ratio ** 0.46, ratio ** 0.27];
    const inner = Math.cbrt(shown / (shown + wall));
    const center = row.center.map((x, i) => pivot[i] + (x - pivot[i]) * scale[i]);
    const size = row.min.map((x, i) => (row.max[i] - x) * scale[i]);
    return { volume, shown, scale, center, size, inner };
  }
  function shell(row, state, which = false, out = new Float64Array(row.xyz.length)) {
    const { scale, center, inner } = state;
    const factor = which ? inner : 1;
    for (let i = 0; i < out.length; i++) {
      const k = i % 3;
      out[i] = center[k] + (row.xyz[i] - row.center[k]) * scale[k] * factor;
    }
    return out;
  }

  // Map the ureter endpoints with the outer surface. Above the distal
  // segment the displacement tapers to zero before the renal pelvis.
  function distal(x, y, z, s, out) {
    const along = 1 - fade((y - 902) / 125);
    out[0] = x + (x - pivot[0]) * (s.scale[0] - 1) * along;
    out[1] = y + (Math.min(y, 902) - pivot[1]) * (s.scale[1] - 1) * along;
    out[2] = z + (z - pivot[2]) * (s.scale[2] - 1) * along;
    return out;
  }

  // Intersection through the same centre in inner and outer shells.
  // Remain in the native mesh axes, independent of the viewing camera.
  const outlines = new WeakMap();
  function contour(row, axis) {
    if (axis !== 0 && axis !== 2) throw RangeError('slice axis');
    if (!outlines.has(row)) outlines.set(row, new Map());
    const cache = outlines.get(row);
    if (cache.has(axis)) return cache.get(axis);
    const { xyz, faces, center } = row;
    const pairs = [];
    for (let i = 0; i < faces.length; i += 3) {
      const hit = [];
      for (let j = 0; j < 3; j++) {
        const a = 3 * faces[i + j],
          b = 3 * faces[i + ((j + 1) % 3)];
        const x = xyz[a + axis] - center[axis],
          y = xyz[b + axis] - center[axis];
        if (x > 0 === y > 0) continue;
        const s = x / (x - y);
        hit.push(center.map((c, k) => xyz[a + k] - c + s * (xyz[b + k] - xyz[a + k])));
      }
      if (hit.length === 2) pairs.push(hit);
    }
    cache.set(axis, pairs);
    return pairs;
  }

  // A stylised right jet starts on the posterior lumen. The insertion
  // is an illustration, not a segmented orifice. Cast in the unscaled
  // template so that the origin remains on the wall at any volume.
  const jetOrigins = new WeakMap();
  function jetOrigin(row, s) {
    if (!jetOrigins.has(row)) {
      const { faces, xyz, center, min, max } = row;
      const x = center[0] - 0.146 * (max[0] - min[0]);
      const y = center[1] - 0.18 * (max[1] - min[1]);
      let z = Infinity;
      for (let i = 0; i < faces.length; i += 3) {
        const a = 3 * faces[i],
          b = 3 * faces[i + 1],
          c = 3 * faces[i + 2];
        const dx = x - xyz[a],
          dy = y - xyz[a + 1];
        const bx = xyz[b] - xyz[a],
          by = xyz[b + 1] - xyz[a + 1];
        const cx = xyz[c] - xyz[a],
          cy = xyz[c + 1] - xyz[a + 1];
        const det = bx * cy - by * cx;
        if (Math.abs(det) < 1e-10) continue;
        const v = (dx * cy - dy * cx) / det,
          w = (dy * bx - dx * by) / det;
        if (v < 0 || w < 0 || v + w > 1) continue;
        z = Math.min(z, (1 - v - w) * xyz[a + 2] + v * xyz[b + 2] + w * xyz[c + 2]);
      }
      jetOrigins.set(
        row,
        [x, y, z].map((p, i) => p - center[i]),
      );
    }
    return jetOrigins.get(row).map((p, i) => s.center[i] + p * s.scale[i] * s.inner);
  }

  function calipers(row, state) {
    const pairs = contour(row, 0).map((edge) =>
      edge.map((p) => p.map((v, i) => state.center[i] + v * state.scale[i])),
    );
    const toLumen = (p) => p.map((x, i) => state.center[i] + (x - state.center[i]) * state.inner);
    // The longest midsagittal chord of the lumen has both endpoints on
    // the contour. The inner wall is a homothetic copy of the outer wall.
    let longest = -1,
      front,
      rear;
    const vertices = pairs.flat();
    for (let i = 0; i < vertices.length; i++)
      for (let j = 0; j < i; j++) {
        const a = vertices[i],
          b = vertices[j];
        const d = (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
        if (d <= longest) continue;
        longest = d;
        [front, rear] = a[2] > b[2] ? [a, b] : [b, a];
      }
    front = toLumen(front);
    rear = toLumen(rear);
    let out,
      thickness = Infinity;
    for (const [a, b] of pairs) {
      const y = b[1] - a[1],
        z = b[2] - a[2];
      const t = clip(((front[1] - a[1]) * y + (front[2] - a[2]) * z) / (y * y + z * z || 1), 0, 1);
      const p = [a[0], a[1] + t * y, a[2] + t * z];
      const d = Math.hypot(p[1] - front[1], p[2] - front[2]);
      if (d < thickness) {
        out = p;
        thickness = d;
      }
    }
    return { front, rear, out, length: Math.sqrt(longest) * state.inner, thickness };
  }

  // The unlogged background rate is confined to this what-if
  // collection vessel. It never changes the main scenario traces.
  function collected(run, t, emptyAt, rate) {
    if (
      !Number.isInteger(t) ||
      t < 0 ||
      t > run.n ||
      !Number.isInteger(emptyAt) ||
      emptyAt < 0 ||
      emptyAt > t ||
      !Number.isFinite(rate) ||
      rate < 0 ||
      rate > 4
    )
      throw RangeError('collection');
    const d = run.data;
    const extra = d.diuresis[t] - d.diuresis[emptyAt];
    const baseline = (t - emptyAt) * rate;
    const total = extra + baseline;
    return { total, extra, baseline, current: rate + (t ? d.diuresis[t] - d.diuresis[t - 1] : 0) };
  }

  S.Urinary = Object.freeze({
    pivot: Object.freeze(pivot),
    measure,
    anatomy,
    subdivide,
    template,
    reference,
    shape,
    shell,
    distal,
    collected,
    wall,
    low,
    high,
    contour,
    calipers,
    jetOrigin,
  });
})(globalThis);
