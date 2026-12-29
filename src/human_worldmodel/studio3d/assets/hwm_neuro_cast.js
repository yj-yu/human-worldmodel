/* Orthographic MRI inspection. Distances along the camera axis increase
 * towards the eye. The slice and the mesh meet on the same RAS plane. */
(function (S) {
  'use strict';
  const M = S.NeuroMRI,
    Mesh = S.NeuroMesh;
  const { abs, max, min, sin, cos, sqrt } = Math;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // Display swatches and surface tints, independent of simulated glucose.
  const palette = Object.freeze({
    t1: Object.freeze({ tint: [1, 0.96, 0.94], slice: [0, 0, 0] }),
    gm: Object.freeze({ tint: [1, 0.9, 0.93], slice: [248, 143, 134] }),
    wm: Object.freeze({ tint: [1.01, 1.33, 1.31], slice: [255, 213, 140] }),
    csf: Object.freeze({ tint: [0.29, 1.28, 1.63], slice: [56, 207, 251] }),
  });
  function frame(w, h, state) {
    const { pitch, yaw, axis, point } = state;
    const c = cos(yaw),
      s = sin(yaw),
      u = cos(pitch),
      v = sin(pitch);
    const right = [c, s, 0],
      up = [-s * v, c * v, u],
      eye = [s * u, -c * u, v];
    const center = state.center || M.midpoint;
    const radius = (a) => sqrt((a[0] * 77) ** 2 + (a[1] * 96) ** 2 + (a[2] * 82) ** 2);
    const scale = min(w / radius(right), h / radius(up)) * 0.472 * (state.zoom || 1);
    const x = w / 2 + (state.panX || 0) * w,
      y = h / 2 + (state.panY || 0) * h;
    const side = state.side || (eye[axis] < 0 ? -1 : 1);
    const cut = !!state.cut;
    const slice = point[axis],
      layer = state.layer || 't1';
    function project(p) {
      const d = p.map((t, i) => t - center[i]);
      return [x + scale * dot(right, d), y - scale * dot(up, d), dot(eye, d)];
    }
    function at(a, b, d) {
      return center.map((t, i) => t + (right[i] * (a - x) - up[i] * (b - y)) / scale + d * eye[i]);
    }
    return {
      width: w,
      height: h,
      layer,
      right,
      up,
      eye,
      axis,
      slice,
      cut,
      side,
      scale,
      x,
      y,
      center,
      project,
      at,
    };
  }
  // Neutral tissue with warm reflected light and a cool silhouette.
  // All colour and gloss belong to the viewer, not to the T1 acquisition.
  function projectMesh(f, m, out, ghost) {
    const mul = palette[f.layer].tint;
    const { x, y, right: R, up: U, eye: E, center: C, axis, scale, side, slice, cut } = f;
    const v = m.vertices;
    for (let i = 0; i < v.length; i += 8) {
      const a = v[i] - C[0],
        b = v[i + 1] - C[1],
        c = v[i + 2] - C[2];
      out[i] = x + scale * (a * R[0] + b * R[1] + c * R[2]);
      out[i + 1] = y - scale * (a * U[0] + b * U[1] + c * U[2]);
      const depth = a * E[0] + b * E[1] + c * E[2];
      out[i + 2] = depth;
      const nx = v[i + 3],
        ny = v[i + 4],
        nz = v[i + 5];
      const r = nx * R[0] + ny * R[1] + nz * R[2],
        u = nx * U[0] + ny * U[1] + nz * U[2],
        d = max(0, nx * E[0] + ny * E[1] + nz * E[2]);
      const shadow = v[i + 6],
        ao = 1 - shadow * 0.76,
        contrast = v[i + 7];
      const key = max(0, -r * 0.49 + u * 0.69 + d * 0.53);
      const fill = max(0, r * 0.77 + u * 0.43 + d * 0.25);
      const rim = (1 - d) * (1 - d) * (0.42 + 0.58 * max(0, u + r * 0.36));
      const sheen = max(0, -r * 0.268 + u * 0.394 + d * 0.878);
      const p = sheen * sheen,
        p4 = p * p,
        p8 = p4 * p4,
        p16 = p8 * p8;
      const tint = 0.96 + depth * 0.0012;
      const soft = (0.41 + 0.48 * key + 0.13 * d) * tint * ao;
      const spec = (p16 * p16 * 29 + p8 * 9 + rim * 40) * ao;
      if (ghost) {
        out[i + 3] = 56 + rim * 70;
        out[i + 4] = 94 + rim * 94;
        out[i + 5] = 129 + rim * 88;
        out[i + 7] = 28 + rim * 110;
      } else {
        out[i + 3] = (soft * (234 - contrast * 12) + shadow * 18 + fill * 13 * ao) * mul[0] + spec;
        out[i + 4] = (soft * (163 - contrast * 22) + fill * 33 * ao) * mul[1] + spec + rim * 28 * ao;
        out[i + 5] = (soft * (147 - contrast * 12) + fill * 55 * ao) * mul[2] + spec + rim * 63 * ao;
        out[i + 7] = 255;
      }
      out[i + 6] = cut ? (slice - v[i + axis]) * side : 1;
    }
  }
  function surface(m, proj, w, h, z, colors) {
    const q = m.indices,
      b = proj;
    for (let k = 0; k < q.length; k += 3) {
      const a = q[k] * 8,
        f = q[k + 1] * 8,
        g = q[k + 2] * 8;
      const p0 = b[a + 6],
        p1 = b[f + 6],
        p2 = b[g + 6];
      if (p0 < 0 && p1 < 0 && p2 < 0) continue;
      const x = b[a],
        u = b[f],
        r = b[g];
      const x0 = max(0, Math.ceil(min(x, u, r) - 0.5)),
        x1 = min(w - 1, Math.floor(max(x, u, r) - 0.5));
      if (x1 < x0) continue;
      const y = b[a + 1],
        v = b[f + 1],
        s = b[g + 1];
      const y0 = max(0, Math.ceil(min(y, v, s) - 0.5)),
        y1 = min(h - 1, Math.floor(max(y, v, s) - 0.5));
      if (y1 < y0) continue;
      const dx = u - x,
        dy = v - y,
        rx = r - x,
        ry = s - y,
        det = dx * ry - rx * dy;
      if (abs(det) < 1e-7) continue;
      const d = ry / det,
        e = -dy / det;
      const l = b[a + 2],
        t = b[f + 2],
        o = b[g + 2];
      for (let j = y0; j <= y1; j++) {
        let h1 = (x0 + 0.5 - x) * d - ((j + 0.5 - y) * rx) / det,
          h2 = (x0 + 0.5 - x) * e + ((j + 0.5 - y) * dx) / det;
        for (let i = x0, n = j * w + x0; i <= x1; i++, n++, h1 += d, h2 += e) {
          const h0 = 1 - h1 - h2;
          if (h0 < -0.000001 || h1 < -0.000001 || h2 < -0.000001 || p0 * h0 + p1 * h1 + p2 * h2 < 0) continue;
          const depth = h0 * l + h1 * t + h2 * o;
          if (depth <= z[n]) continue;
          z[n] = depth;
          const id = n * 4;
          colors[id] = h0 * b[a + 3] + h1 * b[f + 3] + h2 * b[g + 3];
          colors[id + 1] = h0 * b[a + 4] + h1 * b[f + 4] + h2 * b[g + 4];
          colors[id + 2] = h0 * b[a + 5] + h1 * b[f + 5] + h2 * b[g + 5];
          colors[id + 3] = h0 * b[a + 7] + h1 * b[f + 7] + h2 * b[g + 7];
        }
      }
    }
  }
  function section(a, f, w, h, z, colors, field) {
    const { x, y, axis, eye: E, right: R, up: U, slice, scale, center: C } = f;
    if (!f.cut || abs(E[axis]) < 0.0001) return;
    const start = (slice - C[axis]) / E[axis],
      left = R[axis] / (scale * E[axis]),
      top = U[axis] / (scale * E[axis]);
    const tint = palette[f.layer].slice;
    const b = C.map((v, i) => v - M.origin[i] + E[i] * start);
    const ax = R.map((v, i) => v / scale - E[i] * left),
      ay = U.map((v, i) => -v / scale + E[i] * top);
    for (let j = 0; j < h; j++) {
      const dv = j + 0.5 - y;
      const depth = start + dv * top;
      const p = b[0] + dv * ay[0],
        q = b[1] + dv * ay[1],
        r = b[2] + dv * ay[2];
      for (let i = 0, n = j * w; i < w; i++, n++) {
        const du = i + 0.5 - x;
        const dist = depth - du * left;
        if (dist < z[n]) continue;
        const sx = p + du * ax[0],
          sy = q + du * ax[1],
          sz = r + du * ax[2];
        const value = Mesh.sample(a, sx, sy, sz);
        if (value < 12) continue;
        const id = n * 4,
          L = max(4, min(245, (value - 33) * 1.14));
        const mix = field ? (Mesh.sample(field, sx, sy, sz) * 0.6) / 255 : 0;
        colors[id] = L * 0.935 * (1 - mix) + mix * tint[0];
        colors[id + 1] = (L * 0.98 + 5) * (1 - mix) + mix * tint[1];
        colors[id + 2] = (L * 0.99 + 12) * (1 - mix) + mix * tint[2];
        colors[id + 3] = 255;
        z[n] = dist;
      }
    }
  }
  function raster() {
    let depth = new Float32Array(0),
      proj = new Float32Array(0);
    function draw(a, m, f, rgba, field = null, ghost = null) {
      const n = f.width * f.height;
      if (n > depth.length) depth = new Float32Array(n);
      const needed = max(m.vertices.length, ghost?.vertices.length || 0);
      if (proj.length < needed) proj = new Float32Array(needed);
      depth.fill(-Infinity, 0, n);
      rgba.fill(0);
      if (ghost) {
        projectMesh(f, ghost, proj, true);
        surface(ghost, proj, f.width, f.height, depth, rgba);
        depth.fill(-Infinity, 0, n);
      }
      projectMesh(f, m, proj, false);
      surface(m, proj, f.width, f.height, depth, rgba);
      section(a, f, f.width, f.height, depth, rgba, field);
      return depth;
    }
    function pick(f, x, y) {
      if (x < 0 || y < 0 || x >= f.width || y >= f.height) return null;
      const d = depth[Math.floor(y) * f.width + Math.floor(x)];
      return Number.isFinite(d) ? M.snap(f.at(Math.floor(x) + 0.5, Math.floor(y) + 0.5, d)) : null;
    }
    return { draw, pick };
  }
  S.NeuroCast = Object.freeze({ frame, raster, dot, palette });
})(globalThis.HWMStudio);
