/* Ray queries use the rendered triangles, including deformation at each
 * vertex. A pinned point keeps its barycentric motion through a breath, even
 * when the triangle spans the anchor plane. All units here are template mm. */
(function (S) {
  'use strict';
  const T = S.AirwayTravel;
  const slope = (y) => Math.min(0, y - 155);
  const unit = (v) => {
    const d = Math.hypot(...v);
    return v.map((x) => x / d);
  };
  function ray({ right, up, front }, a = 0, b = 0) {
    return unit(front.map((x, i) => x + a * right[i] + b * up[i]));
  }
  function world({ point, stretch }, tr) {
    const p = T.deform(point, tr);
    p[1] = point[1] + (tr.vertical - 1) * stretch;
    return p;
  }
  function project(cam, mark) {
    const p = world(mark, cam.transform).map((x, i) => x - cam.eye[i]);
    const dot = (v) => p[0] * v[0] + p[1] * v[1] + p[2] * v[2];
    const z = dot(cam.front);
    return { z, x: dot(cam.right) / z, y: -dot(cam.up) / z, d: Math.hypot(...p) };
  }
  function span(p, q, tr) {
    const a = world(p, tr),
      b = world(q, tr);
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  }
  function examiner(surface) {
    const groups = S.AirwayShell.batches(surface),
      v = surface.v;
    // Axial stretch is piecewise linear. Undo the transverse scale on the
    // ray and handle vertical displacement exactly for candidate triangles.
    function hit({ eye, transform: tr }, dir, max = Infinity) {
      let d = max,
        mark = null;
      const [ax, ay, az] = dir,
        { scale: r, vertical: s } = tr;
      const e = s - 1;
      const x = eye[0] / r,
        y = eye[1],
        z = (eye[2] + 39) / r - 39;
      const dx = ax / r,
        dy = ay,
        dz = az / r;
      const inflate = Math.max(1, s, r);
      for (const { center: c, radius, indices: f, join } of groups) {
        const u = c[0] * r - eye[0],
          w = (c[2] + 39) * r - 39 - eye[2],
          h = c[1] + e * slope(c[1]) - eye[1];
        const bound = radius * inflate;
        const along = u * ax + w * az + h * ay;
        if (along + bound < 0 || along - bound > d || u * u + w * w + h * h - along * along > bound * bound)
          continue;
        for (let j = 0; j < f.length; j += 3) {
          const a = 8 * f[j],
            b = 8 * f[j + 1],
            k = 8 * f[j + 2];
          const y0 = v[a + 1] + slope(v[a + 1]) * e;
          const bx = v[b] - v[a],
            by = v[b + 1] + slope(v[b + 1]) * e - y0,
            bz = v[b + 2] - v[a + 2];
          const cx = v[k] - v[a],
            cy = v[k + 1] + slope(v[k + 1]) * e - y0,
            cz = v[k + 2] - v[a + 2];
          const px = dy * cz - dz * cy,
            py = dz * cx - dx * cz,
            pz = dx * cy - dy * cx;
          const det = bx * px + by * py + bz * pz;
          if (det >= -1e-12) continue;
          const tx = x - v[a],
            ty = y - y0,
            tz = z - v[a + 2];
          const m = (tx * px + ty * py + tz * pz) / det;
          if (m < 0 || m > 1) continue;
          const qx = ty * bz - tz * by,
            qy = tz * bx - tx * bz,
            qz = tx * by - ty * bx;
          const n = (dx * qx + dy * qy + dz * qz) / det;
          if (n < 0 || m + n > 1) continue;
          const pos = (cx * qx + cy * qy + cz * qz) / det;
          if (!(pos > 0 && pos < d)) continue;
          const l = 1 - n - m;
          const value = (i) => v[a + i] * l + v[b + i] * m + v[k + i] * n;
          d = pos;
          mark = {
            point: [value(0), value(1), value(2)],
            stretch: slope(v[a + 1]) * l + slope(v[b + 1]) * m + slope(v[k + 1]) * n,
            patch: j >= join,
            trachea: value(3) > 0.5,
            range: d,
            full: surface.full,
          };
        }
      }
      return mark;
    }
    function visible(cam, p, tolerance = 0.05) {
      if (p.z <= 0) return false;
      const d = p.d ?? p.z * Math.hypot(1, p.x, p.y);
      return !hit(cam, ray(cam, p.x, -p.y), d - tolerance);
    }
    return { hit, visible };
  }
  S.AirwayProbe = Object.freeze({ ray, world, project, span, examiner });
})(globalThis.HWMStudio);
