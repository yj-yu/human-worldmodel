/* The whole body, magnifier, cut planes and organ comparisons use the
 * same reference surfaces. Only the urinary tract is replaced. Other
 * atlas consumers keep their original buffers, ranges and IDs. */
(function (S) {
  'use strict';
  const B = S.Body,
    U = S.Urinary,
    P = S.PathwayMesh;
  const bladder = 'FJ3149';
  const contains = (p) => p?.group === 'urinary' || p?.group === 'kidney';
  const metres = (x) => x * 0.001;
  let source;
  function build() {
    if (source) return source;
    const data = B.anatomy(),
      shell = U.reference();
    const rows = new Map([...U.anatomy(), shell].map((r) => [r.part.key, r]));
    const parts = data.parts.filter(contains);
    const tissue = P.surface(parts, rows);
    const members = new Set(),
      ranges = new Map();
    let layerVertex = 0,
      layerStart = 0;
    for (const part of parts) {
      const row = rows.get(part.key),
        n = row.xyz.length / 3,
        m = row.faces.length / 3;
      ranges.set(part.key, { ...part, n, m, layerVertex, layerStart });
      layerVertex += n;
      layerStart += m * 3;
      members.add(part.id);
    }
    // Two snapshots cover both sides of the comparison without retaining a
    // separate vertex array for every minute of an all-day trajectory.
    let first, second;
    function at(volume) {
      const shown = Math.min(U.high, Math.max(U.low, volume));
      if (first?.shown === shown) return first;
      if (second?.shown === shown) return second;
      const state = U.shape(shell, volume);
      const moved = P.rig.deform(tissue, state);
      second = first;
      return (first = { shown, layer: moved });
    }
    return (source = { at, tissue, ranges, members });
  }
  function shape(volume) {
    return U.shape(U.reference(), volume);
  }
  function center(part, volume, pose, rig) {
    if (part.key === bladder) {
      const target = shape(volume).center.map(metres);
      return pose ? rig.point(pose.bones.subarray(0, 8), target) : target;
    }
    return pose && part.key ? rig.anchor(part, pose) : part.bounds.center;
  }
  // Mirror the visible range in the CPU renderer, drawing the urinary
  // prefix alone when the user isolates this system. The immutable pelvis
  // geometry between the first and last minute remains shared.
  const bank = new WeakMap();
  function attach(layer) {
    if (bank.has(layer)) return bank.get(layer);
    const { members, tissue, at } = build();
    const { vertices: v, indices: f } = layer;
    const keep = [];
    for (let i = 0; i < f.length; i += 3) {
      if (!members.has(v[12 * f[i] + 10] & 4095)) keep.push(f[i], f[i + 1], f[i + 2]);
    }
    const vertices = new Float32Array(v.length + tissue.vertices.length);
    vertices.set(v);
    vertices.set(tissue.vertices, v.length);
    const limit = tissue.indices.length;
    const indices = new Uint32Array(limit + keep.length);
    for (let i = 0; i < limit; i++) indices[i] = layer.count + tissue.indices[i];
    indices.set(keep, limit);
    const all = { count: vertices.length / 12, triangles: indices.length / 3, vertices, indices };
    let posed, system;
    let latest;
    const tract = {
      section,
      offset: v.byteLength,
      limit,
      vertices: (volume) => at(volume).layer.vertices,
      project(volume, only) {
        if (!posed) {
          posed = { ...all, bindSource: all, vertices: vertices.slice() };
          system = { ...posed, indices: indices.subarray(0, limit), triangles: limit / 3 };
        }
        const next = at(volume);
        if (latest !== next) {
          posed.vertices.set(next.layer.vertices, v.length);
          latest = next;
        }
        return only ? system : posed;
      },
    };
    const bound = { ...all, tract, gut: layer.gut };
    bank.set(layer, bound);
    return bound;
  }
  function layers(original) {
    const rows = original.slice();
    rows[4] = attach(rows[4]);
    return rows;
  }
  // Section offsets in the body originate at the feet. The registered
  // section integrator measures along the same axes from hip height.
  function frame(axis, d, reverse = false) {
    const raw = (d - (axis === 1 ? S.HomeSection.anchor : 0)) * 1000;
    const offset = Math.abs(raw - Math.round(raw)) < 1e-9 ? Math.round(raw) : raw;
    return { ...S.HomeSlice.axes(axis), axis, tilt: 0, offset, reverse };
  }
  function split(volume, mass, { axis, at, flip }) {
    if (!S.HomeLumen.inRange(volume)) return null;
    const q = S.HomeLumen.measure(volume, mass, frame(axis, at * 0.001, !!flip));
    if (!q) return null;
    const { wall, fluid, left, removed, leftMass, removedMass } = q;
    return { wall, fluid, left, removed, leftMass, removedMass };
  }
  const cuts = [];
  function section(volume, plane) {
    if (!(plane[0] || plane[1] || plane[2]) || !S.HomeLumen.inRange(volume)) return null;
    const axis = plane[0] ? 0 : plane[1] ? 1 : 2;
    if (plane.slice(0, 3).some((x, j) => j !== axis && x !== 0)) return null;
    const d = -plane[3] / plane[axis];
    const old = cuts.find((e) => e.volume === volume && e.axis === axis && e.d === d);
    if (old) return old.layer;
    const item = { volume, axis, d, layer: null };
    cuts.unshift(item);
    if (cuts.length > 2) cuts.pop();
    const R = S.HomeSlice,
      f = frame(axis, d);
    const parts = new Map(),
      id = S.HomeLumen.id();
    R.cross(build().at(volume).layer, 6, 4, f, parts, id);
    const part = parts.get(id);
    if (!part || !R.fill(part).area) return null;
    // Tessellate the actual annulus, so that the wall and the liquid
    // occupy disjoint regions at exactly the same depth. No Z bias.
    const inner = S.HomeLumen.cut(part, f, volume);
    const wall = inner ? R.fill({ ...part, lines: part.lines.concat(inner.lines) }) : part;
    if (!wall.area || Math.abs(wall.area + (inner?.area ?? 0) - part.area) > 0.002) return null;
    wall.kind = 16;
    wall.color = 0xea9477;
    if (inner) inner.kind = 17;
    const { cap } = R.vertices({ frame: f, shapes: inner ? [wall, inner] : [wall] });
    for (let j = 0; j < cap.length; j += 12) {
      // Keep the distances to each contour (mm) for the lumen edge.
      cap[j + 6] = cap[j + 3];
      cap[j + 7] = cap[j + 4];
      cap.set(f.n, j + 3);
      cap[j + 11] = 1;
    }
    const count = cap.length / 12;
    const indices = Uint32Array.from({ length: count }, (_, i) => i);
    return (item.layer = {
      vertices: cap,
      indices,
      count,
      triangles: count / 3,
      wall: wall.area,
      fluid: inner?.area ?? 0,
    });
  }
  function cross(contours, p, axis, d, volume, chest) {
    const data = build(),
      part = data.ranges.get(p.key);
    const source = data.at(volume).layer;
    let moved;
    if (chest && p.key !== bladder && p.key !== 'FJ3148') {
      const rest = data.tissue.vertices,
        now = source.vertices;
      const delta = new Float32Array(6);
      moved = new Float32Array(source.count * 3);
      for (let i = part.layerVertex; i < part.layerVertex + part.n; i++) {
        const j = 12 * i;
        S.Thorax.field(p, rest[j], rest[j + 1], rest[j + 2], delta);
        for (let k = 0; k < 3; k++) moved[3 * i + k] = now[j + k] + delta[k] + chest.t * delta[k + 3];
      }
    }
    const shape = contours(source, part, axis, d, moved);
    // Preserve identity for callers that bind the cross-section picker to
    // the original atlas rows.
    if (!shape) return null;
    let fluid;
    if (p.key === bladder && S.HomeLumen?.inRange(volume)) {
      const layer = S.HomeLumen.shell(volume).layer;
      const contour = contours(layer, { ...p, layerStart: 0, m: layer.indices.length / 3 }, axis, d);
      if (contour?.curves.every((c) => c.closed)) fluid = contour;
    }
    return { ...shape, part: p, fluid };
  }
  S.BodyTract = Object.freeze({ bladder, contains, shape, center, layers, cross, build, section, split });
})(globalThis.HWMStudio);
