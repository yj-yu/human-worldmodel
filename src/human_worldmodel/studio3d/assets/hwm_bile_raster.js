/* Portable depth rasterizer for the calibrated atlas surfaces. Projected
 * distances are pixels. Depth and positions remain in local millimetres. */
(function (S) {
  'use strict';
  const M = S.BileMesh;
  function basis(yaw, pitch) {
    const s = Math.sin(yaw),
      c = Math.cos(yaw),
      u = Math.sin(pitch),
      v = Math.cos(pitch);
    return [
      [c, 0, -s],
      [s * u, v, c * u],
      [s * v, -u, c * v],
    ];
  }
  function camera(mesh, baseline, view, w, h) {
    const { mode, yaw, pitch, zoom } = view;
    const [X, Y, Z] = basis(yaw, pitch);
    const context = mode === 'organ',
      body = mode === 'body';
    const isWide = w > h * 1.26;
    const tip = M.point(baseline.p, mesh.tip);
    const longitudinal = M.norm(tip);
    const extent = context ? 156 : longitudinal + 21;
    const aim = context ? [6, -24, -3] : M.mix([5, -3, -3], tip, 0.49);
    const scale = Math.min(w / (context ? 193 : extent * 1.07), h / extent) * zoom;
    const cx = body ? w * (isWide ? 0.685 : 0.63) : w * 0.5;
    const ox = cx - scale * M.dot(X, aim) + view.panX * w;
    const oy = h * 0.5 + scale * M.dot(Y, aim) + view.panY * h;
    const project = (q) => [ox + scale * M.dot(X, q), oy - scale * M.dot(Y, q), M.dot(Z, q)];
    return { X, Y, Z, ox, oy, project, w, h, scale };
  }
  // The cut plane follows the viewing direction. At a projected ray the
  // first face behind it points away iff the ray was inside the lumen.
  // Retain the frontmost depth separately for the fluid shading.
  function slab(p, cam, cut) {
    let lo = Infinity,
      hi = -Infinity;
    const n = cam.Z;
    for (let i = 0; i < p.length; i += 3) {
      const d = p[i] * n[0] + p[i + 1] * n[1] + p[i + 2] * n[2];
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    const depth = hi - (hi - lo) * cut;
    return { lo, hi, depth };
  }
  function buffer(w, h) {
    const size = w * h;
    const f = () => new Float32Array(size);
    const z = f(),
      front = f(),
      rear = f(),
      mask = f(),
      nx = f(),
      ny = f(),
      nz = f(),
      light = f();
    // Interpolate the undeformed attachment coordinates once per visible
    // pixel. Surface patterns then stay with the tissue as it contracts.
    const tissue = new Float32Array(size * 3);
    const ids = new Uint8Array(size),
      ghost = new Uint8Array(size);
    let projected = new Float32Array(0);
    function clear() {
      z.fill(-5000);
      front.fill(-5000);
      mask.fill(0);
      ids.fill(0);
      ghost.fill(0);
    }
    function draw(mesh, c, plane = Infinity, overlay = false) {
      const { p, n, ao, id, faces } = mesh,
        { X, Y, Z, ox, oy, scale } = c;
      if (projected.length < p.length * 2) projected = new Float32Array(p.length * 2);
      const v = projected;
      for (let i = 0; i < p.length; i += 3) {
        const x = p[i],
          y = p[i + 1],
          a = p[i + 2],
          j = i * 2;
        v[j] = ox + scale * (X[0] * x + X[2] * a) - 0.5;
        v[j + 1] = oy - scale * (Y[0] * x + Y[1] * y + Y[2] * a) - 0.5;
        v[j + 2] = Z[0] * x + Z[1] * y + Z[2] * a;
        if (overlay) continue;
        const r = n[i],
          s = n[i + 1],
          t = n[i + 2];
        v[j + 3] = X[0] * r + X[2] * t;
        v[j + 4] = Y[0] * r + Y[1] * s + Y[2] * t;
        v[j + 5] = Z[0] * r + Z[1] * s + Z[2] * t;
      }
      const cutting = Number.isFinite(plane);
      // Context is deliberately behind the biliary tree in the exposed layer.
      const rank = id === 9 ? -740 : id >= 6 ? -360 : 0;
      const duct = id >= 2 && id <= 5;
      for (let j = 0; j < faces.length; j += 3) {
        const A = faces[j],
          B = faces[j + 1],
          D = faces[j + 2];
        const a = A * 6,
          b = B * 6,
          d = D * 6;
        const x0 = v[a],
          y0 = v[a + 1],
          x1 = v[b],
          y1 = v[b + 1],
          x2 = v[d],
          y2 = v[d + 1];
        const l = Math.max(0, Math.ceil(Math.min(x0, x1, x2))),
          r = Math.min(w - 1, Math.floor(Math.max(x0, x1, x2)));
        if (l > r) continue;
        const top = Math.max(0, Math.ceil(Math.min(y0, y1, y2))),
          bottom = Math.min(h - 1, Math.floor(Math.max(y0, y1, y2)));
        if (top > bottom) continue;
        const ux = x1 - x0,
          uy = y1 - y0,
          vx = x2 - x0,
          vy = y2 - y0,
          det = ux * vy - uy * vx;
        if (Math.abs(det) < 1e-8 || (!cutting && det > 0 && !duct)) continue;
        const inv = 1 / det,
          px = vy * inv,
          py = -vx * inv,
          qx = -uy * inv,
          qy = ux * inv;
        for (let i = top; i <= bottom; i++) {
          const row = i * w,
            dy = i - y0;
          let m = (l - x0) * px + dy * py,
            k = (l - x0) * qx + dy * qy;
          for (let x = l; x <= r; x++, m += px, k += qx) {
            const e = 1 - m - k;
            if (m < -1e-6 || k < -1e-6 || e < -1e-6) continue;
            const index = row + x;
            if (overlay) {
              ghost[index] = 1;
              continue;
            }
            const depth = e * v[a + 2] + m * v[b + 2] + k * v[d + 2];
            if (cutting) {
              if (depth > front[index]) front[index] = depth;
              if (depth > plane) continue;
            }
            const key = depth + rank;
            if (key <= z[index]) continue;
            z[index] = key;
            ids[index] = cutting && det > 0 ? 10 : id;
            if (id === 1 && det < 0) {
              const r = mesh.rest;
              const i0 = 3 * A,
                i1 = 3 * B,
                i2 = 3 * D,
                offset = 3 * index;
              for (let j = 0; j < 3; j++) tissue[offset + j] = e * r[i0 + j] + m * r[i1 + j] + k * r[i2 + j];
            }
            nx[index] = e * v[a + 3] + m * v[b + 3] + k * v[d + 3];
            ny[index] = e * v[a + 4] + m * v[b + 4] + k * v[d + 4];
            nz[index] = e * v[a + 5] + m * v[b + 5] + k * v[d + 5];
            light[index] = e * ao[A] + m * ao[B] + k * ao[D];
          }
        }
      }
    }
    function cap(plane) {
      if (!Number.isFinite(plane)) return;
      for (let i = 0; i < z.length; i++) {
        if (ids[i] !== 10) continue;
        rear[i] = z[i];
        z[i] = plane;
      }
    }
    // Distance to the actual clipped edge in screen pixels. Save it before
    // adding ducts in front so occlusion never makes a second wall.
    function edge() {
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (ids[i] !== 10) continue;
          // Cropping is not a wall. Ignore offscreen neighbours on
          // both sweeps instead of inserting a rim at the viewport edge.
          mask[i] = Math.min(
            x ? mask[i - 1] + 1 : Infinity,
            y ? mask[i - w] + 1 : Infinity,
            y && x ? mask[i - w - 1] + 1.414214 : Infinity,
            y && x < w - 1 ? mask[i - w + 1] + 1.414214 : Infinity,
          );
        }
      for (let y = h - 1; y >= 0; y--)
        for (let x = w - 1; x >= 0; x--) {
          const i = y * w + x;
          if (ids[i] === 10)
            mask[i] = Math.min(
              mask[i],
              x < w - 1 ? mask[i + 1] + 1 : Infinity,
              y < h - 1 ? mask[i + w] + 1 : Infinity,
              y < h - 1 && x ? mask[i + w - 1] + 1.414214 : Infinity,
              y < h - 1 && x < w - 1 ? mask[i + w + 1] + 1.414214 : Infinity,
            );
        }
    }
    function paint(mesh, c, v, amount, fast) {
      clear();
      const sac = mesh.at(amount),
        rest = mesh.baseline(fast);
      const cut = slab(sac.p, c, v.slice);
      const plane = v.mode === 'cut' ? cut.depth : Infinity;
      if (v.ghost && Math.abs(fast - amount) > 0.01) draw(rest, c, Infinity, true);
      draw(sac, c, plane);
      if (Number.isFinite(plane)) {
        cap(plane);
        edge();
      }
      if (v.duct || v.mode === 'organ') for (const p of mesh.parts.slice(1, 5)) draw(p, c);
      if (v.mode === 'organ') {
        draw(mesh.parts[5], c);
        for (const p of mesh.tissue()) if (v.liver || p.id !== 9) draw(p, c);
      }
      return {
        mesh,
        plane,
        cut,
        sac,
        rest,
        section: Number.isFinite(plane) ? M.section(sac, c.Z, plane) : null,
      };
    }
    return { w, h, paint, ids, z, front, rear, nx, ny, nz, mask, light, ghost, tissue };
  }
  S.BileRaster = Object.freeze({ buffer, basis, camera, slab });
})(globalThis.HWMStudio);
