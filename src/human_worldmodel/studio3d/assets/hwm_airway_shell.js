/* A read-only derivative for the interior camera. Source vertices remain in
 * their own buffers. The connector replaces only listed triangles in this view. */
(function (S) {
  'use strict';
  const J = S.AirwayJoint;
  const read = (s, type) => {
    const q = atob(s),
      v = new DataView(Uint8Array.from(q, (c) => c.charCodeAt(0)).buffer);
    if (q.length % 4) throw Error('Airway patch size');
    const floats = type === Float32Array;
    const data = new type(q.length / 4);
    for (let i = 0; i < data.length; i++)
      data[i] = floats ? v.getFloat32(i * 4, true) : v.getUint32(i * 4, true);
    return data;
  };
  function surface(model) {
    const [trachea, bronchus] = model.meshes.slice(5, 7).map((a) => a.batch.geometry);
    const n = (trachea.positions.length + bronchus.positions.length) / 3;
    const patch = n === J.base.vertices ? J.base : J.batch;
    if (patch.vertices !== n || patch.triangles * 3 !== trachea.indices.length + bronchus.indices.length)
      throw Error('Unexpected airway geometry');
    const removed = read(patch.drop, Uint32Array),
      add = read(patch.add, Uint32Array);
    const joint = read(patch.xyz, Float32Array);
    const count = n + joint.length / 3;
    const v = new Float32Array(count * 8);
    const faces = new Uint32Array(3 * (patch.triangles - removed.length) + add.length);
    let k = 0,
      u = 0,
      at = 0,
      cursor = 0;
    for (const mesh of [trachea, bronchus]) {
      const { positions: p, indices: f } = mesh;
      for (let j = 0; j < f.length; j += 3, k++) {
        if (k === removed[cursor]) {
          cursor++;
          continue;
        }
        faces[at++] = f[j] + u;
        faces[at++] = f[j + 1] + u;
        faces[at++] = f[j + 2] + u;
      }
      for (let j = 0; j < p.length; j += 3, u++) {
        v[8 * u] = p[j] * 1000;
        v[8 * u + 1] = p[j + 1] * 1000 - J.y;
        v[8 * u + 2] = p[j + 2] * 1000;
        v[8 * u + 3] = mesh === trachea ? 1 : 0;
      }
    }
    if (cursor !== removed.length || at + add.length !== faces.length || u !== n)
      throw Error('Invalid airway seam');
    faces.set(add, at);
    for (let j = 0; j < joint.length; j += 3, u++) {
      v[8 * u] = joint[j];
      v[8 * u + 1] = joint[j + 1];
      v[8 * u + 2] = joint[j + 2];
      v[8 * u + 3] = 0.5;
    }
    // Area-weighted outward normals, with smoothing confined to the lighting.
    // Other views and the geometry used for depth retain their exact positions.
    const visit = (a, b, c) => {
      const x = v[b] - v[a],
        y = v[b + 1] - v[a + 1],
        z = v[b + 2] - v[a + 2];
      const p = v[c] - v[a],
        q = v[c + 1] - v[a + 1],
        r = v[c + 2] - v[a + 2];
      const dx = y * r - z * q,
        dy = z * p - x * r,
        dz = x * q - y * p;
      for (let j = 0; j < 3; j++) {
        const i = (j === 0 ? a : j === 1 ? b : c) + 4;
        v[i] += dx;
        v[i + 1] += dy;
        v[i + 2] += dz;
      }
    };
    for (let i = 0; i < faces.length; i += 3) visit(8 * faces[i], 8 * faces[i + 1], 8 * faces[i + 2]);
    const sum = new Float32Array(count * 4);
    function normalize() {
      for (let i = 0; i < v.length; i += 8) {
        const a = v[i + 4],
          b = v[i + 5],
          c = v[i + 6];
        const n = 1 / Math.sqrt(a * a + b * b + c * c + 1e-26);
        v[i + 4] = a * n;
        v[i + 5] = b * n;
        v[i + 6] = c * n;
      }
    }
    normalize();
    const smooth = (to, a, b) => {
      const i = to >> 1;
      sum[i] += v[a + 4] + v[b + 4];
      sum[i + 1] += v[a + 5] + v[b + 5];
      sum[i + 2] += v[a + 6] + v[b + 6];
      sum[i + 3] += 2;
    };
    for (let pass = 0; pass < 9; pass++) {
      sum.fill(0);
      for (let i = 0; i < faces.length; i += 3) {
        const a = faces[i] * 8,
          b = faces[i + 1] * 8,
          c = faces[i + 2] * 8;
        smooth(a, b, c);
        smooth(b, c, a);
        smooth(c, a, b);
      }
      for (let i = 0, k = 0; i < v.length; i += 8, k += 4) {
        const n = 1 / Math.max(1, sum[k + 3]);
        const mid = v[i + 1];
        const region = Math.max(0, 1 - Math.max(0, Math.abs(mid - 80) - 4) / 6);
        const t = pass < 2 ? 0.38 + 0.54 * region : region * 0.82;
        for (let d = 0; d < 3; d++) v[i + 4 + d] += t * (n * sum[k + d] - v[i + 4 + d]);
      }
      normalize();
    }
    // Fade a marker across the inserted band. Original vertices touched by
    // a replacement triangle share it, even if no new corner was needed.
    for (let i = at; i < faces.length; i++) v[faces[i] * 8 + 7] = 1;
    return { v, faces, count, original: n, full: patch === J.batch, join: at };
  }
  // Spatial batches for the CPU camera. Use a conservative sphere, so even a
  // face crossing the near plane with no visible corner is retained.
  const grouped = new WeakMap();
  function batches(surface) {
    if (grouped.has(surface)) return grouped.get(surface);
    const { v, faces, join } = surface;
    const groups = new Map();
    const bucket = (x) => Math.floor(x / 10 + 32);
    for (let i = 0; i < faces.length; i += 3) {
      const k = faces[i] * 8;
      const code = (bucket(v[k]) << 14) | (bucket(v[k + 1]) << 7) | bucket(v[k + 2]);
      if (!groups.has(code)) groups.set(code, []);
      const a = groups.get(code);
      if (i >= join && a.joinAt == null) a.joinAt = a.length;
      a.push(faces[i], faces[i + 1], faces[i + 2]);
    }
    const result = [...groups.values()].map((group) => {
      let x = Infinity,
        y = Infinity,
        z = Infinity,
        a = -Infinity,
        b = -Infinity,
        c = -Infinity;
      for (const k of group) {
        const i = k * 8;
        x = Math.min(x, v[i]);
        y = Math.min(y, v[i + 1]);
        z = Math.min(z, v[i + 2]);
        a = Math.max(a, v[i]);
        b = Math.max(b, v[i + 1]);
        c = Math.max(c, v[i + 2]);
      }
      return {
        center: [(x + a) / 2, (y + b) / 2, (z + c) / 2],
        radius: 0.5 * Math.hypot(a - x, b - y, c - z),
        join: group.joinAt ?? group.length,
        indices: new Uint32Array(group),
      };
    });
    grouped.set(surface, result);
    return result;
  }
  S.AirwayShell = Object.freeze({ surface, batches });
})(globalThis.HWMStudio);
