/* In-place digestion and splanchnic anatomy. BodyParts3D 4.0, DBCLS.
 * Atlas IDs survive every material, section and movement. Grams in the
 * simulation never set stomach volume or distension. The wave is a
 * separately labelled fixed-volume MRI reference (see docs/75-digestion.md). */
(function (S) {
  'use strict';
  const B = S.Body;
  const stomach = 'FJ2564',
    duct = 'FJ2630',
    pancreas = 'FJ2629';
  const upper = new Set([stomach, 'FJ2563', 'FJ2573']);
  const small = (p) => p.group === 'digestive' && /ileum|jejunum/i.test(p.name);
  const incoming = new Set(['FJ3443', 'FJ3545', 'FJ3641', 'FJ3646', 'FJ3647', 'FJ3655']);
  const gastrics = new Set(['FJ3499', 'FJ3594']);
  const portal = (p) => (p.group === 'portal' && p.key !== 'FJ3082') || incoming.has(p.key);
  function bin(p) {
    if (p.layer === 7) return portal(p) ? 0 : gastrics.has(p.key) ? 1 : 2;
    if (upper.has(p.key)) return 0;
    if (small(p)) return 1;
    if (p.key === pancreas) return 2;
    if (p.key === duct) return 3;
    if (p.group === 'liver') return 4;
    return 5;
  }
  // Half-open windows of sorted triangles, not ranges of part IDs.
  const gates = {
    route: [
      [0, 4],
      [0, 2],
    ],
    wall: [
      [0, 1],
      [1, 2],
    ],
    portal: [
      [2, 5],
      [0, 1],
    ],
    pancreas: [
      [2, 4],
      [0, 1],
    ],
    duct: [
      [3, 4],
      [0, 1],
    ],
    shell: [
      [2, 3],
      [0, 1],
    ],
  };
  const visible = (p, mode) => {
    if (mode === 'duct' && p.layer === 3) return false;
    if (mode === 'duct' && p.key === pancreas) return true;
    if (!mode || !(p.layer === 4 || p.layer === 7)) return true;
    const [a, b] = gates[mode][+(p.layer === 7)],
      k = bin(p);
    return k >= a && k < b;
  };
  function unroll(v, xyz) {
    for (let i = 0; i < v.length; i += 3) {
      xyz[i] = v[i];
      xyz[i + 1] = 1175 + (v[i + 1] + v[i + 2]) * Math.SQRT1_2;
      xyz[i + 2] = 50 + (v[i + 2] - v[i + 1]) * Math.SQRT1_2;
    }
    return xyz;
  }
  let records;
  function build() {
    if (records) return records;
    const parts = B.anatomy().ranges;
    const state = S.Gastric.create(2);
    const rows = new Map();
    function register(key, xyz, faces, light) {
      const part = parts.get(key);
      const layer = S.PathwayMesh.surface([part], new Map([[key, { xyz, faces, light }]]));
      // The all-organ views retain their natural organ palette. Only
      // the dedicated portal windows reveal vessels hidden behind liver.
      if (key === duct || key === pancreas || portal(part)) {
        const rgb = key === duct ? 0xffecaa : key === pancreas ? 0xebaa66 : 0x31acac;
        for (let j = 9; j < layer.vertices.length; j += 12) {
          layer.vertices[j] = rgb;
          if (key === duct) layer.vertices[j + 2] = 0.94 + 0.06 * layer.vertices[j + 2];
        }
      }
      const n = layer.count,
        m = layer.triangles;
      rows.set(key, { layer, part: { ...part, n, m, layerStart: 0, layerVertex: 0 } });
    }
    for (const { key, geometry: g, n, id } of S.DigestiveData.parts()) {
      if (parts.get(key)?.id !== id) throw Error('Digestive atlas mismatch');
      register(
        key,
        Float64Array.from(g.positions, (x) => 1000 * x),
        g.indices,
        Float32Array.from({ length: n }, (_, i) => g.uvs[2 * i + 1]),
      );
    }
    for (const { key, rest, faces } of state.meshes.slice(0, 3)) {
      register(key, unroll(rest, new Float64Array(rest.length)), faces);
    }
    const original = rows.get(stomach).layer,
      rest = original.vertices;
    for (let j = 8; j < rest.length; j += 12) rest[j] = 1;
    const wall = { ...original, vertices: rest.slice() };
    const xyz = new Float64Array(3 * wall.count);
    let index, angle;
    function surface(signal) {
      if (!signal) return original;
      if (index === signal.index && angle === signal.angle) return wall;
      index = signal.index;
      angle = signal.angle;
      S.Gastric.update(state, state.geo.base, angle, signal.motion);
      unroll(state.meshes[0].positions, xyz);
      const normals = S.Math.computeSmoothNormals(xyz, wall.indices);
      const v = wall.vertices;
      for (let i = 0, j = 0; i < xyz.length; i += 3, j += 12) {
        for (let a = 0; a < 3; a++) {
          v[j + a] = xyz[i + a] * 0.001;
          v[j + a + 3] = normals[i + a];
        }
      }
      return wall;
    }
    return (records = { rows, surface, volume: state.geo.base });
  }

  const cache = new WeakMap();
  function attach(layer, id) {
    if (cache.has(layer)) return cache.get(layer);
    const { byId } = B.anatomy();
    const { rows, surface } = build();
    const { vertices: v, indices: f } = layer;
    const lists = Array.from({ length: id === 4 ? 6 : 3 }, () => []);
    const parts = Array.from(rows.values()).filter((r) => r.part.layer === id);
    const count = parts.reduce((s, r) => s + r.part.n, layer.count);
    const vertices = new Float32Array(12 * count);
    vertices.set(v);
    // Keep stable base vertex ranges, also on the reduced pose renderer.
    // The discarded faces of a replaced part are never referenced.
    for (let i = 0; i < f.length; i += 3) {
      const p = byId[v[12 * f[i] + 10] & 4095];
      if (rows.has(p.key)) continue;
      lists[bin(p)].push(f[i], f[i + 1], f[i + 2]);
    }
    let off = layer.count,
      wallStart;
    for (const r of parts) {
      if (r.part.key === stomach) wallStart = 12 * off;
      vertices.set(r.layer.vertices, 12 * off);
      const list = lists[bin(r.part)];
      for (const i of r.layer.indices) list.push(off + i);
      off += r.part.n;
    }
    // Material codes are kept separate from atlas IDs and the oxygen
    // flags on the vascular layer. They also drive per-organ change maps.
    if (id === 4)
      for (let j = 0; j < vertices.length; j += 12) {
        const part = byId[vertices[j + 10] & 4095];
        if (!part) continue;
        vertices[j + 8] =
          part.key === stomach
            ? 1
            : part.key === 'FJ2573' || small(part)
              ? 2
              : part.key === pancreas
                ? 3
                : part.key === duct
                  ? 4
                  : 0;
      }
    const limits = [0];
    for (const list of lists) limits.push(limits.at(-1) + list.length);
    const indices = new Uint32Array(limits.at(-1));
    lists.forEach((v, i) => indices.set(v, limits[i]));
    function range(mode, prefix) {
      const [a, b] = gates[mode][+(id === 7)];
      return [prefix + limits[a], limits[b] - limits[a]];
    }
    // Draw each subrange with the same fixed index & binding buffers.
    // Only the stomach vertices need to change as the wave travels.
    const variants = new WeakMap();
    function project(source, mode, signal, prefix) {
      if (!mode) return source;
      let modes = variants.get(source);
      if (!modes) {
        modes = new Map();
        variants.set(source, modes);
      }
      let row = modes.get(mode);
      if (!row) {
        const [a, n] = range(mode, prefix);
        const animated = id === 4 && mode === 'wall';
        row = {
          ...source,
          indices: source.indices.subarray(a, a + n),
          triangles: n / 3,
          bindSource: source.bindSource || source,
          vertices: animated ? source.vertices.slice() : source.vertices,
        };
        modes.set(mode, row);
      }
      if (id === 4 && mode === 'wall') row.vertices.set(surface(signal).vertices, wallStart);
      return row;
    }
    const gut = { range, project, wallStart, surface };
    const added = { vertices, indices, count, triangles: indices.length / 3, gut };
    cache.set(layer, added);
    return added;
  }
  function layers(original) {
    const rows = original.slice();
    for (const i of [4, 7]) rows[i] = attach(rows[i], i);
    return rows;
  }
  function cross(contours, p, axis, d, signal, c) {
    const data = build(),
      record = data.rows.get(p.key);
    if (!record) return;
    const { part, layer } = record;
    const src = p.key === stomach ? data.surface(signal) : layer;
    const points = new Float32Array(3 * src.count),
      shift = new Float32Array(6);
    if (c) {
      const v = layer.vertices;
      for (let j = 0, i = 0; j < v.length; j += 12, i += 3) {
        S.Thorax.field(p, v[j], v[j + 1], v[j + 2], shift);
        for (let k = 0; k < 3; k++) points[i + k] = src.vertices[j + k] + shift[k] + c.t * shift[k + 3];
      }
    }
    const shape = contours(src, part, axis, d, c ? points : null);
    return shape ? { ...shape, part: p } : null;
  }
  S.BodyDigestive = Object.freeze({ stomach, pancreas, duct, small, portal, build, layers, visible, cross });
})(globalThis.HWMStudio);
