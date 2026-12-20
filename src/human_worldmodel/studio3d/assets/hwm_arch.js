/* CMR study and arch geometry. Never fit a viewer's circulation to the
 * illustrated subject. The reference path is in model space, in mm here.
 */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    B = S.Body;
  const { millimetres, groups, example } = S.ArchData;
  const clip = (x, l, h) => Math.min(h, Math.max(l, x));
  const distance = (a, b) => Math.hypot(...a.map((v, j) => v - b[j]));
  const mix = (a, b, t) => a.map((v, i) => v + t * (b[i] - v));
  const add = (a, b) => a.map((v, i) => v + b[i]);
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const keys = ['FJ3413', 'FJ3411', 'FJ3427'];
  const level = 1346,
    join = 1360,
    span = join - level;
  const basis = [-18 / Math.hypot(18, 63), 0, 63 / Math.hypot(18, 63)];
  const origin = [15, join, 3];
  const radial = (x) => dot(basis, x) - dot(basis, origin);
  const order = (i, p) =>
    i === 0
      ? p[1] - level
      : i === 2
        ? span + 90 + join - p[1]
        : span + (90 * Math.atan2(Math.max(0, p[1] - join), radial(p))) / Math.PI;

  // Intersect a closed segment with a plane and accumulate its area
  // centroid from signed triangles. The arch needs the forward half-plane
  // only, since its opposite wall belongs to the other end of the bend.
  function centroid(surface, o, n, half) {
    const { positions, indices } = surface;
    const local = positions.map((v) => v.map((a, i) => a - o[i]));
    const d = local.map((p) => dot(n, p) || 1e-9);
    let area2 = 0,
      sum = [0, 0, 0];
    const point = (a, b) => mix(local[a], local[b], d[a] / (d[a] - d[b]));
    for (let k = 0; k < indices.length; k += 3) {
      const a = indices[k],
        b = indices[k + 1],
        c = indices[k + 2];
      if (d[a] > 0 === d[b] > 0 && d[b] > 0 === d[c] > 0) continue;
      const edge = (u, v) => d[u] > 0 !== d[v] > 0;
      const p = edge(a, b) ? point(a, b) : point(b, c);
      const q = edge(c, a) ? point(c, a) : point(b, c);
      if (half && dot(half, add(p, q)) < 0) continue;
      const sign = (edge(a, b) ? d[a] : d[b]) > 0 ? 1 : -1;
      const w = dot(cross(p, q), n) * sign;
      area2 += w;
      for (let i = 0; i < 3; i++) sum[i] += w * (p[i] + q[i]);
    }
    if (Math.abs(area2) < 1) throw Error('Incomplete aortic section');
    return {
      point: add(
        o,
        sum.map((x) => x / (3 * area2)),
      ),
      radius: Math.sqrt(Math.abs(area2) / (2 * Math.PI)),
    };
  }
  function component(body, key) {
    const p = body.ranges.get(key),
      layer = body.layers[p.layer];
    const offset = p.layerVertex;
    const vertices = layer.vertices.slice(offset * 12, (offset + p.n) * 12);
    const indices = layer.indices.slice(p.layerStart, p.layerStart + 3 * p.m).map((id) => id - offset);
    const positions = Array.from({ length: p.n }, (_, i) => [0, 1, 2].map((j) => 1000 * vertices[12 * i + j]));
    return { indices, positions };
  }
  // Piecewise-linear map, on nonuniform knots. Endpoint slopes extend
  // beyond both acquisition sites for consistent color on the continuations.
  function interpolate(xs, ys, x) {
    let a = 0,
      b = xs.length - 1;
    while (b > a + 1) {
      const m = (a + b) >> 1;
      if (xs[m] <= x) a = m;
      else b = m;
    }
    const t = (x - xs[a]) / (xs[b] - xs[a]);
    return typeof ys[a] === 'number' ? ys[a] + t * (ys[b] - ys[a]) : mix(ys[a], ys[b], t);
  }
  function shell(body, u, s, length) {
    const { positions, normals, uvs, indices } = S.AtlasRenderer.decodeArch();
    const mesh = [];
    const mapped = new Uint32Array(indices.length);
    let head = 0;
    S.ArchMesh.ranges.forEach(([key, faces], i) => {
      const part = body.ranges.get(key);
      const local = new Map();
      const end = head + 3 * faces;
      for (; head < end; head++) {
        const j = indices[head];
        if (!local.has(j)) {
          const p = Array.from(positions.subarray(j * 3, j * 3 + 3));
          const position = p.map((x) => x * 1000);
          const axis = position[1] >= join ? 1 : i === 2 || position[2] < 0 ? 2 : 0;
          const arc = order(axis, position);
          const code = i < 3 ? clip(32 + (191 * interpolate(u, s, arc)) / length, 1, 254) / 255 : 0;
          local.set(j, mesh.length / 12);
          // Preserve smooth normals across adjacent face ranges.
          const fade = i < 3 ? 0 : clip((position[1] - 1391) / 13, 0, 1);
          const color =
            65536 * Math.round(205 - 89 * fade) + 256 * Math.round(55 + 6 * fade) + Math.round(48 + 26 * fade);
          mesh.push(
            ...p,
            ...normals.subarray(j * 3, j * 3 + 3),
            code,
            0,
            0,
            color,
            part.id + 8 * 4096,
            uvs[j * 2 + 1],
          );
        }
        mapped[head] = local.get(j);
      }
    });
    return { vertices: new Float32Array(mesh), indices: mapped, count: mesh.length / 12, triangles: head / 3 };
  }
  let saved;
  function geometry() {
    if (saved) return saved;
    const body = B.anatomy();
    const items = keys.map((k) => component(body, k));
    const u = [],
      s = [],
      points = [],
      radii = [];
    function cut(at, i, o, n, side) {
      const { point, radius } = centroid(items[i], o, n, side);
      const k = s.length;
      u.push(at);
      s.push(k ? s[k - 1] + distance(points[k - 1], point) : 0);
      points.push(point);
      radii.push(radius);
    }
    for (let h = level; h < join; h++) cut(h - level, 0, [0, h, 0], [0, 1, 0]);
    for (let a = 2; a <= 178; a += 2) {
      const rad = (a * Math.PI) / 180,
        co = Math.cos(rad),
        si = Math.sin(rad);
      cut(span + a / 2, 1, origin, [-basis[0] * si, co, -basis[2] * si], [basis[0] * co, si, basis[2] * co]);
    }
    for (let h = join - 1; h >= level; h--) cut(span + 90 + join - h, 2, [0, h, 0], [0, 1, 0]);
    const length = s[s.length - 1];
    const route = (progress) => interpolate(s, points, progress * length).map((x) => x / 1000);
    // Blood uses the otherwise unused fibre coordinate. Reserve code 0
    // for branch context. 32 and 223 mark both acquisition planes.
    const blood = shell(body, u, s, length);
    const empty = { vertices: new Float32Array(0), indices: new Uint32Array(0), count: 0, triangles: 0 };
    const layers = body.layers.map((l, i) => (i === 7 ? blood : i === 5 || i === 6 ? l : empty));
    saved = { blood, length, route, radii, s, points, layers };
    return saved;
  }
  const transit = (mm, velocity) => mm / velocity;
  function atFlow(array, ms) {
    const x = clip(ms / 20 - 1, 0, array.length - 1);
    const i = Math.floor(x);
    return array[i] + (x - i) * (array[Math.min(i + 1, array.length - 1)] - array[i]);
  }
  function volume(array) {
    return array.slice(1).reduce((total, value, i) => total + (value + array[i]) * 0.01, 0);
  }
  function camera(yaw, pitch, w, h, relative = 1) {
    const v = { ...B.initialView(), yaw, pitch };
    const f = B.frame(v, w, h);
    const [x, y] = f.project([0.014, 1.357, 0.003]);
    return {
      ...v,
      x: (w / 2 - x) / f.scale,
      y: (y - h / 2) / f.scale,
      zoom: (Math.min(w / 0.132, h / 0.132) * relative) / f.scale,
    };
  }
  S.Arch = Object.freeze({ camera, millimetres, groups, example, atFlow, volume, transit, geometry });
})(globalThis);
