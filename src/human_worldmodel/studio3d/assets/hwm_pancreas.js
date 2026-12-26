/* BodyParts3D v4.0 © DBCLS, CC BY 4.0. Keep original part IDs and
 * triangular surfaces. Local coordinates are millimetres relative to a
 * point in the atlas. No registration to the separate islet specimen. */
(function (S) {
  'use strict';
  // The Pages builder reads this same part list. Slashes separate the six layers.
  const pancreaticIds =
    '2629/2630/3401 3409 3419 3420 3430 3432 3433 3444 3446 3544 3546 3557 3640 3644/3545 3641 3646 3647 3655 1853/2573/2561';
  const groups = pancreaticIds.split('/').map((v) => v.split(' ').map((k) => 'FJ' + k));
  const keys = groups.flat();
  const center = [12, 1121, 31];
  const axes = [0, 1, 2];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const add = (p, d, k) => axes.map((i) => p[i] + k * d[i]);
  const sub = (a, b) => axes.map((i) => a[i] - b[i]);
  const at = (part, index) => axes.map((i) => part.v[8 * index + i]);
  const clip = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  function make(ref, detail) {
    const data = detail ? null : S.Body.anatomy();
    const parts = ref.map((p) => {
      const layer = groups.findIndex((row) => row.includes(p.key));
      const { n, m, name, ko, id, key } = p;
      const v = new Float32Array(8 * n);
      let faces;
      if (detail) {
        const { positions, normals, indices, uvs } = p.geometry;
        faces = indices;
        for (let i = 0; i < n; i++) {
          for (const j of axes) {
            v[i * 8 + j] = positions[3 * i + j] * 1000 - center[j];
            v[i * 8 + j + 3] = normals[3 * i + j];
          }
          v[8 * i + 6] = uvs[2 * i + 1];
          v[8 * i + 7] = layer;
        }
      } else {
        const { vertices, indices } = data.layers[p.layer];
        faces = indices.slice(p.layerStart, p.layerStart + 3 * m);
        for (let i = 0; i < faces.length; i++) faces[i] -= p.layerVertex;
        for (let i = 0; i < n; i++) {
          const b = 12 * (p.layerVertex + i);
          for (const j of axes) {
            v[i * 8 + j] = vertices[b + j] * 1000 - center[j];
            v[i * 8 + j + 3] = vertices[b + j + 3];
          }
          v[8 * i + 6] = vertices[b + 11];
          v[8 * i + 7] = layer;
        }
      }
      return { n, m, id, key, name, ko, v, faces, layer };
    });
    const byKey = new Map(parts.map((p) => [p.key, p]));
    if (!keys.every((k) => byKey.has(k))) throw Error('Incomplete pancreas layers');
    return { parts, byKey, detail, triangles: parts.reduce((n, p) => n + p.m, 0) };
  }
  let coarse, fine, pending;
  function overview() {
    if (!coarse)
      coarse = make(
        keys.map((k) => S.Body.anatomy().ranges.get(k)),
        false,
      );
    return coarse;
  }
  async function native() {
    if (fine) return fine;
    if (pending) return pending;
    pending = (async () => {
      const data = S.AtlasData.REF_DATA;
      const packed = typeof data === 'string' || data.complete ? null : await S.loadPancreas();
      const full = make(S.AtlasRenderer.studySurfaces(keys, packed), true);
      fine = full;
      return full;
    })();
    try {
      return await pending;
    } finally {
      pending = null;
    }
  }
  function initial() {
    return {
      yaw: 0.2,
      pitch: 0.13,
      zoom: 1,
      pan: [0, 0],
      focus: [-3, 6, 9],
      radius: 36,
      mode: 1,
      face: 1,
      layers: groups.map(() => true),
      solo: null,
      light: 0,
    };
  }
  function frame(view, width, height) {
    const c = Math.cos(view.yaw),
      s = Math.sin(view.yaw),
      u = Math.cos(view.pitch),
      v = Math.sin(view.pitch);
    const right = [c, 0, -s],
      up = [-s * v, u, -c * v],
      eye = [s * u, v, c * u];
    const scale = Math.min(width / 202, height / 146) * view.zoom;
    const h = width / 2 + view.pan[0] * scale,
      k = height / 2 + view.pan[1] * scale;
    const project = (p) => [h + scale * dot(right, p), k - scale * dot(up, p), dot(eye, p)];
    const lens = project(view.focus);
    const radius = view.radius * scale;
    const through = (x, y) =>
      view.mode === 2 || (view.mode === 1 && Math.hypot(x - lens[0], y - lens[1]) < radius);
    return { width, height, scale, h, k, right, up, eye, project, lens, radius, through };
  }
  function visible(view, part) {
    return view.solo ? view.solo === part.key : view.layers[part.layer];
  }
  function step(camera, p, dx, dy) {
    return axes.map((i) => p[i] + (dx * camera.right[i] - dy * camera.up[i]) / camera.scale);
  }
  function zoom(view, w, h, x, y, factor) {
    const c = frame(view, w, h);
    const z = clip(view.zoom * factor, 0.65, 5);
    const k = (view.zoom / z - 1) / c.scale;
    view.pan = [clip(view.pan[0] + (x - c.h) * k, -108, 108), clip(view.pan[1] + (y - c.k) * k, -120, 120)];
    view.zoom = z;
  }

  // Orthogonal projection on a triangle, or on one of its three edges.
  // Atlas vessels can have very thin faces, including collapsed triangles.
  function closest(p, a, b, c) {
    const u = sub(b, a),
      v = sub(c, a),
      w = sub(p, a);
    const uu = dot(u, u),
      uv = dot(u, v),
      vv = dot(v, v),
      wu = dot(w, u),
      wv = dot(w, v);
    const d = uu * vv - uv * uv;
    if (d > 1e-14 * uu * vv) {
      const s = (wu * vv - wv * uv) / d,
        t = (wv * uu - wu * uv) / d;
      if (s >= 0 && t >= 0 && s + t <= 1) return add(add(a, u, s), v, t);
    }
    let best = Infinity,
      result = a;
    for (const [start, end] of [
      [a, b],
      [a, c],
      [b, c],
    ]) {
      const dir = sub(end, start),
        dd = dot(dir, dir);
      const q = dd ? add(start, dir, clip(dot(sub(p, start), dir) / dd, 0, 1)) : start;
      const delta = sub(p, q),
        distance = dot(delta, delta);
      if (distance < best) {
        best = distance;
        result = q;
      }
    }
    return result;
  }
  function nearest(part, point) {
    let best = Infinity,
      other = null,
      triangle = -1;
    const f = part.faces;
    for (let i = 0; i < f.length; i += 3) {
      const q = closest(point, at(part, f[i]), at(part, f[i + 1]), at(part, f[i + 2]));
      const delta = sub(q, point),
        d = dot(delta, delta);
      if (d < best) {
        best = d;
        other = q;
        triangle = i / 3;
      }
    }
    return { other, triangle, distance: Math.sqrt(best) };
  }
  // Match the orthographic drawing pass. Projected depth resolves overlaps.
  // In a viewing window the duct and neighbouring structures take priority.
  // Coplanar cut faces can overlap. Resolve them in the same order as
  // the section map while retaining the exact point for measurement.
  const rank = [3, 6, 5, 4, 2, 1];
  function pick(data, view, camera, x, y) {
    const through = !view.solo && camera.through(x, y);
    const rx = (x - camera.h) / camera.scale,
      ry = (camera.k - y) / camera.scale;
    let top = null,
      gland = null;
    for (const part of data.parts) {
      if (!visible(view, part)) continue;
      const { faces: f, v, n } = part;
      const mask = through && part.layer === 0;
      let hit = mask ? gland : top;
      const t = new Float64Array(n * 3);
      for (let j = 0; j < n; j++) {
        const a = v[j * 8],
          b = v[j * 8 + 1],
          c = v[j * 8 + 2];
        const { right: r, up: u, eye: e } = camera;
        t[j * 3] = r[0] * a + r[1] * b + r[2] * c - rx;
        t[j * 3 + 1] = u[0] * a + u[1] * b + u[2] * c - ry;
        t[j * 3 + 2] = e[0] * a + e[1] * b + e[2] * c;
      }
      for (let i = 0; i < f.length; i += 3) {
        const a = f[i] * 3,
          b = f[i + 1] * 3,
          c = f[i + 2] * 3;
        if ((t[a] > 0 && t[b] > 0 && t[c] > 0) || (t[a] < 0 && t[b] < 0 && t[c] < 0)) continue;
        const ux = t[b] - t[a],
          uy = t[b + 1] - t[a + 1],
          vx = t[c] - t[a],
          vy = t[c + 1] - t[a + 1];
        const det = ux * vy - uy * vx;
        if (Math.abs(det) < 1e-12) continue;
        const r = (vx * t[a + 1] - vy * t[a]) / det,
          s = (uy * t[a] - ux * t[a + 1]) / det;
        if (r < 0 || s < 0 || r + s > 1) continue;
        const depth = t[a + 2] * (1 - r - s) + t[b + 2] * r + t[c + 2] * s;
        const cap = i / 3 >= part.capStart;
        const order = cap ? rank[part.layer] : 0;
        if (!hit || depth + order * 0.001 > hit.depth + hit.order * 0.001) {
          const point = axes.map((j) => camera.right[j] * rx + camera.up[j] * ry + camera.eye[j] * depth);
          hit = { part: part.origin || part, point, face: i / 3, depth, cap, order };
        }
      }
      if (mask) gland = hit;
      else top = hit;
    }
    return top || gland;
  }
  S.Pancreas = Object.freeze({
    keys,
    groups,
    rank,
    center,
    at,
    clip,
    overview,
    native,
    initial,
    frame,
    step,
    visible,
    zoom,
    closest,
    nearest,
    pick,
  });
})(globalThis.HWMStudio);
