/* Perspective software path shared by the viewer and offline render checks.
 * Rebase millimetres around the chest. Clip in 3-D before division, interpolate
 * all attributes with reciprocal depth and resolve light only on the near wall. */
(function (S) {
  'use strict';
  const T = S.AirwayTravel,
    M = S.AirwayShell;
  const near = 0.08;
  function raster(surface) {
    const groups = M.batches(surface);
    const { v, count } = surface;
    const points = new Float32Array(12 * (count + 2));
    const touched = new Uint32Array(count);
    let epoch = 0,
      width,
      height,
      focal,
      g,
      depth,
      patch;
    function prepare(w, h, f) {
      if (width !== w || height !== h) {
        width = w;
        height = h;
        depth = new Float32Array(w * h);
        g = new Float32Array(5 * w * h);
      } else depth.fill(0);
      focal = f;
      epoch++;
      if (epoch > 0xfffffffe) {
        touched.fill(0);
        epoch = 1;
      }
    }
    const p = points;
    function project(t) {
      const inv = 1 / p[t + 2];
      p[t + 3] = 0.5 * (width - 1) + focal * p[t] * inv;
      p[t + 4] = 0.5 * (height - 1) - focal * p[t + 1] * inv;
      p[t + 5] = inv;
    }
    function triangle(a, b, c) {
      const x = p[a + 3],
        x1 = p[b + 3],
        x2 = p[c + 3];
      const l = Math.max(0, Math.ceil(Math.min(x, x1, x2))),
        r = Math.min(width - 1, Math.floor(Math.max(x, x1, x2)));
      if (r < l) return;
      const y = p[a + 4],
        y1 = p[b + 4],
        y2 = p[c + 4];
      const top = Math.max(0, Math.ceil(Math.min(y, y1, y2))),
        bottom = Math.min(height - 1, Math.floor(Math.max(y, y1, y2)));
      if (bottom < top) return;
      const dx = x1 - x,
        dy = y1 - y,
        sx = x2 - x,
        sy = y2 - y;
      const det = dx * sy - sx * dy;
      if (det < 0.00000001) return;
      const dv = sy / det,
        dw = -dy / det;
      const da = p[a + 5],
        db = p[b + 5],
        dc = p[c + 5];
      for (let row = top; row <= bottom; row++) {
        let f = (l - x) * dv - ((row - y) * sx) / det,
          g1 = (l - x) * dw + ((row - y) * dx) / det;
        for (let i = l, t = width * row + l; i <= r; i++, t++, f += dv, g1 += dw) {
          const e = 1 - f - g1;
          if (e < 0 || f < 0 || g1 < 0) {
            if ((e < 0 && dv + dw >= 0) || (f < 0 && dv <= 0) || (g1 < 0 && dw <= 0)) break;
            continue;
          }
          const z = e * da + f * db + g1 * dc;
          if (z <= depth[t]) continue;
          depth[t] = z;
          const u = (e * da) / z,
            vv = (f * db) / z,
            w = 1 - u - vv;
          const q = t * 5;
          g[q] = u * p[a + 6] + vv * p[b + 6] + w * p[c + 6];
          g[q + 1] = u * p[a + 7] + vv * p[b + 7] + w * p[c + 7];
          g[q + 2] = u * p[a + 8] + vv * p[b + 8] + w * p[c + 8];
          g[q + 3] = u * p[a + 9] + vv * p[b + 9] + w * p[c + 9];
          g[q + 4] = patch ? 2 : u * p[a + 10] + vv * p[b + 10] + w * p[c + 10];
        }
      }
    }
    const clipped = new Uint32Array(4);
    function trim(a, b, c) {
      const mask = (p[a + 2] >= near ? 1 : 0) | (p[b + 2] >= near ? 2 : 0) | (p[c + 2] >= near ? 4 : 0);
      if (!mask) return;
      if (mask === 7) return triangle(a, b, c);
      let n = 0,
        t = count * 12;
      for (let j = 0; j < 3; j++) {
        const x = j === 0 ? a : j === 1 ? b : c,
          y = j === 0 ? b : j === 1 ? c : a;
        const xIn = p[x + 2] >= near,
          yIn = p[y + 2] >= near;
        if (xIn) clipped[n++] = x;
        if (xIn === yIn) continue;
        const ratio = (near - p[x + 2]) / (p[y + 2] - p[x + 2]);
        p[t + 2] = near;
        for (let k = 0; k < 2; k++) p[t + k] = p[x + k] + ratio * (p[y + k] - p[x + k]);
        for (let k = 6; k < 11; k++) p[t + k] = p[x + k] + ratio * (p[y + k] - p[x + k]);
        project(t);
        clipped[n++] = t;
        t += 12;
      }
      triangle(clipped[0], clipped[1], clipped[2]);
      if (n === 4) triangle(clipped[0], clipped[2], clipped[3]);
    }
    function draw(cam, w, h, f) {
      prepare(w, h, f);
      const { transform: tr, eye, right, up, front } = cam;
      const { scale: r, vertical: s } = tr;
      const horizontal = (w * 0.5) / f,
        vertical = (h * 0.5) / f;
      const bx = Math.sqrt(1 + horizontal ** 2),
        by = Math.sqrt(1 + vertical ** 2);
      function vertex(i) {
        const j = i * 12,
          k = i * 8;
        if (touched[i] === epoch) return j;
        touched[i] = epoch;
        const under = v[k + 1] < 155;
        const x = v[k] * r - eye[0],
          y = (under ? 155 + (v[k + 1] - 155) * s : v[k + 1]) - eye[1],
          z = (v[k + 2] + 39) * r - 39 - eye[2];
        p[j] = x * right[0] + y * right[1] + z * right[2];
        p[j + 1] = x * up[0] + y * up[1] + z * up[2];
        p[j + 2] = x * front[0] + y * front[1] + z * front[2];
        if (p[j + 2] >= near) project(j);
        const a = v[k + 4] / r,
          b = v[k + 5] / (under ? s : 1),
          c = v[k + 6] / r;
        p[j + 6] = a * right[0] + b * right[1] + c * right[2];
        p[j + 7] = a * up[0] + b * up[1] + c * up[2];
        p[j + 8] = a * front[0] + b * front[1] + c * front[2];
        p[j + 9] = v[k + 3];
        p[j + 10] = v[k + 7];
        return j;
      }
      let total = 0;
      for (const part of groups) {
        const c = T.deform(part.center, tr),
          r = part.radius * Math.max(tr.scale, tr.vertical, 1);
        const x = c[0] - eye[0],
          y = c[1] - eye[1],
          z = c[2] - eye[2];
        const depth = x * front[0] + y * front[1] + z * front[2];
        if (depth + r < near) continue;
        if (Math.abs(x * right[0] + y * right[1] + z * right[2]) > depth * horizontal + r * bx) continue;
        if (Math.abs(x * up[0] + y * up[1] + z * up[2]) > depth * vertical + r * by) continue;
        const ix = part.indices;
        total += ix.length / 3;
        for (let j = 0; j < ix.length; j += 3) {
          patch = j >= part.join;
          trim(vertex(ix[j]), vertex(ix[j + 1]), vertex(ix[j + 2]));
        }
      }
      return { width, height, focal, g, depth, cam, total };
    }
    return { draw };
  }
  S.AirwayRaster = Object.freeze({ raster, near });
})(globalThis.HWMStudio);
