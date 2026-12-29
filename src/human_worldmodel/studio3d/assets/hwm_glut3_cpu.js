/* Software depth buffer for offline viewers and devices without WebGL 2.
 * Indexed triangles carry normals. Atom hits and aperture clipping use the
 * same projected depth as the fragment shader. All depths in device pixels. */
(function (S) {
  'use strict';
  const { min, max, round, floor, ceil, sqrt, abs } = Math;
  const K = S.Glut3Mesh.K;
  let lookup;
  function materials() {
    if (lookup) return lookup;
    const colors = S.Glut3Mesh.colors;
    const a = new Uint32Array(colors.length * 16384);
    for (let j = 0; j < 16384; j++) {
      const x = ((j & 127) - 63.5) / 63.5,
        y = ((j >> 7) - 63.5) / 63.5,
        z = sqrt(max(0, 1 - x * x - y * y));
      const l = max(0, -0.5 * x + 0.58 * y + 0.644 * z),
        s = max(0, 0.63 * x + 0.53 * y - 0.4 * z);
      const diffuse = 0.34 + 0.65 * l + 0.19 * z + 0.36 * s;
      const spec =
        92 * max(0, -0.279 * x + 0.315 * y + 0.907 * z) ** 38 +
        77 * max(0, 0.54 * x + 0.74 * y + 0.4 * z) ** 22;
      const edge = 21 * (1 - z) ** 2 + 72 * max(0, 0.8 * x + 0.49 * y + 0.24 * z) ** 3;
      for (let i = 0; i < colors.length; i++) {
        const c = colors[i];
        const red = diffuse * c[0] + spec + edge * 0.53;
        const green = diffuse * c[1] + spec + edge * 0.82 + 1;
        const blue = diffuse * c[2] + spec + edge + 12;
        a[(i << 14) + j] = 0xff000000 | min(255, red) | (min(255, green) << 8) | (min(255, blue) << 16);
      }
    }
    lookup = a;
    return a;
  }
  function renderer(canvas) {
    const ctx = canvas.getContext('2d', { alpha: false });
    const lut = materials();
    let w,
      h,
      rgba,
      image,
      depth,
      hit,
      mat,
      proj = new Float32Array(0);
    let scale, tx, ty, tz, rr, maxId, low, high;
    function clear(c) {
      if (w !== c.w || h !== c.h) {
        w = canvas.width = c.w;
        h = canvas.height = c.h;
        image = ctx.createImageData(w, h);
        rgba = new Uint32Array(image.data.buffer);
        depth = new Float32Array(w * h);
        hit = new Uint16Array(w * h);
      }
      depth.fill(-1e8);
      hit.fill(0);
      scale = c.scale;
      [tx, ty, tz] = c.clip;
      rr = c.radius;
      maxId = c.maxId;
      [low, high] = c.keep;
    }
    function hidden(x, y, z, id) {
      if (!rr || id > maxId || (id >= low && id <= high) || z <= tz + scale * 1.7 || mat === K.match)
        return false;
      const u = x - tx,
        v = y - ty,
        r = rr + (z - tz) * 0.14;
      return u * u + v * v < r * r;
    }
    function triangles(mesh, c) {
      const vs = mesh.vertices,
        idx = mesh.indices,
        off = c.aim,
        r = c.r,
        u = c.u,
        f = c.f;
      if (proj.length < vs.length) proj = new Float32Array(vs.length);
      const p = proj;
      for (let k = 0; k < vs.length; k += 8)
        for (let j = 0; j < 6; j += 3) {
          const h0 = k + j;
          const x = vs[h0] - (j ? 0 : off[0]),
            y = vs[h0 + 1] - (j ? 0 : off[1]),
            z = vs[h0 + 2] - (j ? 0 : off[2]);
          const lx = x * r[0] + y * r[1] + z * r[2],
            ly = x * u[0] + y * u[1] + z * u[2],
            lz = x * f[0] + y * f[1] + z * f[2];
          p[h0] = j ? lx : w * 0.5 + scale * lx;
          p[h0 + 1] = j ? ly : h * 0.5 - scale * ly;
          p[h0 + 2] = j ? lz : scale * lz;
        }
      for (let k = 0; k < idx.length; k += 3) {
        const a = idx[k] * 8,
          b = idx[k + 1] * 8,
          d = idx[k + 2] * 8;
        const ax = p[a],
          ay = p[a + 1],
          bx = p[b],
          by = p[b + 1],
          cx = p[d],
          cy = p[d + 1];
        const l = max(0, ceil(min(ax, bx, cx))),
          rt = min(w - 1, floor(max(ax, bx, cx)));
        if (l > rt) continue;
        const t = max(0, ceil(min(ay, by, cy))),
          bt = min(h - 1, floor(max(ay, by, cy)));
        if (t > bt) continue;
        const x1 = bx - ax,
          x2 = cx - ax,
          y1 = by - ay,
          y2 = cy - ay,
          det = x1 * y2 - x2 * y1;
        if (abs(det) < 1e-5) continue;
        const inv = 1 / det,
          db = y2 * inv,
          dd = -y1 * inv;
        mat = vs[a + 6];
        const id = vs[a + 7];
        for (let y = t; y <= bt; y++) {
          let ib = ((l - ax) * y2 - (y - ay) * x2) * inv;
          let ic = ((y - ay) * x1 - (l - ax) * y1) * inv;
          for (let x = l, i = y * w + l; x <= rt; x++, i++, ib += db, ic += dd) {
            if (ib < -1e-6 || ic < -1e-6 || ib + ic > 1.000001) continue;
            const ia = 1 - ib - ic;
            const z = ia * p[a + 2] + ib * p[b + 2] + ic * p[d + 2];
            if (z <= depth[i] || hidden(x, y, z, id)) continue;
            const dx = ia * p[a + 3] + ib * p[b + 3] + ic * p[d + 3];
            const dy = ia * p[a + 4] + ib * p[b + 4] + ic * p[d + 4];
            const dz = ia * p[a + 5] + ib * p[b + 5] + ic * p[d + 5];
            const q = (dz < 0 ? -63.5 : 63.5) / sqrt(dx * dx + dy * dy + dz * dz + 0.00001);
            rgba[i] = lut[(mat << 14) + (floor(dy * q + 64) << 7) + floor(dx * q + 64)];
            depth[i] = z;
            hit[i] = id;
          }
        }
      }
    }
    function spheres(mesh, c) {
      const s = mesh.spheres;
      for (let k = 0; k < s.length; k += 6) {
        const cp = c.project(s.subarray(k, k + 3));
        const px = cp[0],
          py = cp[1],
          pz = cp[2],
          r = scale * s[k + 3],
          id = s[k + 5];
        const x0 = max(0, ceil(px - r)),
          x1 = min(w - 1, floor(px + r));
        if (x1 < x0) continue;
        const y0 = max(0, ceil(py - r)),
          y1 = min(h - 1, floor(py + r)),
          q = 63.5 / r;
        mat = s[k + 4];
        for (let y = y0; y <= y1; y++) {
          const d = r * r - (y - py) * (y - py);
          const a = (mat << 14) + (floor((py - y) * q + 64) << 7);
          for (let x = x0, i = y * w + x0; x <= x1; x++, i++) {
            const p = x - px,
              m = d - p * p;
            if (m < 0) continue;
            const z = pz + sqrt(m);
            if (z <= depth[i] || hidden(x, y, z, id)) continue;
            rgba[i] = lut[a + floor(p * q + 64)];
            depth[i] = z;
            hit[i] = id;
          }
        }
      }
    }
    function post(c, fast) {
      const far = 1 / (scale * c.span),
        offsets = [],
        dmax = 1 / (scale * 3.4);
      for (let j = 0; j < (fast ? 6 : 18); j++) {
        const angle = j * 2.399963,
          rad = 1 + min(20, scale * 1.2) * ((j + 0.45) / (fast ? 6 : 18)) ** 1.3;
        const x = round(rad * Math.cos(angle)),
          y = round(rad * Math.sin(angle));
        offsets.push(y * w + x, rad * 0.21);
      }
      const edge = max(w, h),
        a = fast ? 0.102 : 0.038;
      for (let y = 0, i = 0; y < h; y++) {
        const sy = (y - h * 0.39) / edge;
        for (let x = 0; x < w; x++, i++) {
          const z = depth[i],
            sx = (x - w * 0.46) / edge;
          const glow = 1 / (1 + 8 * (sx * sx + sy * sy));
          if (z < -1e7) {
            rgba[i] = 0xff000000 | (3 + 14 * glow) | ((13 + 38 * glow) << 8) | ((25 + 42 * glow) << 16);
            continue;
          }
          let occlusion = 0;
          if (x >= 21 && x < w - 21)
            for (let j = 0; j < offsets.length; j += 2) {
              const delta = depth[i + offsets[j]] - z;
              if (delta > offsets[j + 1]) occlusion += 1 / (1 + delta * dmax);
            }
          const v = rgba[i],
            fog = min(0.69, max(0, 0.1 - z * far * 0.49));
          const k = (1 - 0.91 * fog) * max(0.51, 1 - occlusion * a);
          rgba[i] =
            0xff000000 |
            min(255, (v & 255) * k + fog * 7) |
            (min(255, ((v >> 8) & 255) * k + fog * 28) << 8) |
            (min(255, ((v >> 16) & 255) * k + fog * 51) << 16);
        }
      }
    }
    function wires(mesh, c) {
      const v = mesh.wires;
      if (!v.length) return;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.lineWidth = min(2.3, max(0.9, c.scale * 0.024));
      ctx.strokeStyle = 'rgba(102,213,255,.76)';
      ctx.beginPath();
      for (let k = 0; k < v.length; k += 8) {
        const a = c.project(v.subarray(k, k + 3)),
          b = c.project(v.subarray(k + 4, k + 7));
        const x = round((a[0] + b[0]) * 0.5),
          y = round((a[1] + b[1]) * 0.5);
        if (x < 0 || x >= w || y < 0 || y >= h || depth[y * w + x] > (a[2] + b[2]) * 0.5) continue;
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
      }
      ctx.stroke();
    }
    function draw(c, m, fast = false) {
      clear(c);
      triangles(m, c);
      spheres(m, c);
      post(c, fast);
      ctx.putImageData(image, 0, 0);
      wires(m, c);
    }
    function pick(x, y) {
      return x >= 0 && x < w && y >= 0 && y < h ? hit[floor(y) * w + floor(x)] : 0;
    }
    return { draw, pick, dispose: () => {}, gpu: false };
  }
  S.Glut3Cpu = Object.freeze({ renderer });
})(globalThis.HWMStudio);
