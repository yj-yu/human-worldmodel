/* Orthographic atom and bond rasterizer. An analytic depth buffer lets each
 * map segment, atom label and pointer hit use the same visible surface. */
(function (S) {
  'use strict';
  const G = S.Glucan;
  const { min, max, sqrt, hypot, floor, ceil, abs } = Math;
  const palette = [
    [151, 188, 212], // carbon
    [238, 70, 55], // oxygen
    [254, 187, 89], // selected carbon
    [255, 85, 49], // bridging oxygen
    [106, 142, 172], // ordinary bond
    [206, 95, 88],
    [255, 179, 65],
    [67, 211, 186],
    [222, 236, 251], // hydrogen
    [56, 163, 185], // free glucose carbon
    [255, 99, 64], // free glucose oxygen
    [237, 190, 111], // C1 hydroxyl hydrogen
  ];
  // Camera-space area lights. Evaluate the smooth response once per normal,
  // with separate front and side half-vectors for the porcelain highlights.
  let lookup;
  function materials() {
    if (lookup) return lookup;
    const normals = 256,
      stride = normals * normals;
    const table = new Uint32Array(stride * palette.length);
    for (let i = 0; i < stride; i++) {
      let x = ((i % 256) - 127.5) / 127.5,
        y = ((i >> 8) - 127.5) / 127.5;
      const z = sqrt(max(0, 1 - x * x - y * y));
      const l = max(0, -0.43 * x - 0.61 * y + 0.665 * z),
        b = max(0, 0.75 * x - 0.32 * y - 0.44 * z);
      const diffuse = 0.36 + 0.715 * l + 0.25 * b + 0.115 * z;
      const edge = (1 - z) ** 3;
      const spec =
        max(0, -0.25 * x - 0.325 * y + 0.911 * z) ** 40 * 126 +
        max(0, 0.441 * x - 0.58 * y + 0.685 * z) ** 62 * 75;
      const rim = max(0, 0.78 * x - 0.46 * y + 0.28 * z) ** 3 * 88 + edge * 37;
      const r = spec + 0.75 * rim,
        g = spec + 0.9 * rim,
        blue = spec + rim + (1 - l) * 17;
      for (let j = 0; j < palette.length; j++) {
        const rgb = palette[j],
          k = j * stride + i;
        table[k] =
          0xff000000 |
          (min(255, diffuse * rgb[0] + r) | 0) |
          (min(255, diffuse * rgb[1] + g) << 8) |
          (min(255, diffuse * rgb[2] + blue) << 16);
      }
    }
    lookup = table;
    return table;
  }
  function raster(canvas) {
    const ctx = canvas.getContext('2d');
    let depth, hit, pixels, color, w, h, ratio, material;
    function size(width, height, dpr) {
      w = max(1, Math.round(width * dpr));
      h = max(1, Math.round(height * dpr));
      ratio = dpr;
      if (depth?.length !== w * h || canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        depth = new Float32Array(w * h);
        hit = new Uint16Array(w * h);
        pixels = ctx.createImageData(w, h);
        color = new Uint32Array(pixels.data.buffer);
      }
      depth.fill(-1e10);
      color.fill(0);
      hit.fill(0);
      material = materials();
    }
    function sphere(p, r, kind, id) {
      const [x, y, z] = p,
        rr = r * r,
        inv = 127.5 / r,
        offset = kind << 16;
      const lo = max(0, ceil(y - r)),
        hi = min(h - 1, floor(y + r));
      for (let j = lo; j <= hi; j++) {
        const dy = j - y,
          limit = rr - dy * dy,
          span = sqrt(max(0, limit)),
          y0 = ((dy * inv + 128) | 0) << 8;
        const left = max(0, ceil(x - span)),
          right = min(w - 1, floor(x + span));
        for (let i = left, k = j * w + left; i <= right; i++, k++) {
          const dx = i - x,
            zz = z + sqrt(max(0, limit - dx * dx));
          if (zz <= depth[k]) continue;
          depth[k] = zz;
          color[k] = material[offset + y0 + ((dx * inv + 128) | 0)];
          hit[k] = id + 1;
        }
      }
    }
    // Ray / finite cylinder in its projected tangent frame. Both ends lie
    // inside the spheres, so no synthetic caps obscure the C–O junction.
    function stick(a, b, r, one, two, i0, i1) {
      const x = a[0],
        y = a[1],
        z = a[2],
        u = b[0] - x,
        v = b[1] - y,
        d = b[2] - z;
      const xy = hypot(u, v);
      if (xy < 0.01) return;
      const len = hypot(xy, d),
        s = u / xy,
        t = v / xy,
        rr = r * r,
        inv = 127.5 / r;
      const left = max(0, ceil(min(x, b[0]) - r)),
        right = min(w - 1, floor(max(x, b[0]) + r));
      const top = max(0, ceil(min(y, b[1]) - r)),
        bottom = min(h - 1, floor(max(y, b[1]) + r));
      for (let j = top; j <= bottom; j++) {
        const dy = j - y;
        for (let i = left, k = j * w + left; i <= right; i++, k++) {
          const dx = i - x,
            off = -dx * t + dy * s;
          if (abs(off) > r) continue;
          const along = dx * s + dy * t,
            dz = (along * d + len * sqrt(max(0, rr - off * off))) / xy;
          const zz = z + dz;
          if (zz <= depth[k]) continue;
          const l = (along * xy + d * dz) / (len * len);
          if (l < 0 || l > 1) continue;
          const mx = ((dx - u * l) * inv + 128) | 0,
            my = ((dy - v * l) * inv + 128) | 0;
          color[k] = material[((l < 0.5 ? one : two) << 16) + (my << 8) + mx];
          depth[k] = zz;
          hit[k] = (l < 0.5 ? i0 : i1) + 1;
        }
      }
    }
    function ambient(scale, low) {
      // Near occluders shade the surface at two physical ranges. The depth
      // comparison falls off outside the structure so distant rings stay apart.
      const offsets = [];
      for (const d of low ? [0.28] : [0.21, 0.54]) {
        const radius = max(1, scale * d);
        for (let j = 0; j < 8; j++) {
          const q = (j * Math.PI) / 4 + d * 3;
          offsets.push([Math.round(radius * Math.cos(q)) + Math.round(radius * Math.sin(q)) * w, 1 / radius]);
        }
      }
      const pad = ceil(scale * 0.55),
        n = offsets.length;
      for (let k = 0; k < h * w; k++) {
        if (!hit[k] || k % w < pad || k % w >= w - pad) continue;
        let occ = 0;
        const z = depth[k];
        for (let j = 0; j < n; j++) {
          const off = offsets[j],
            s = (depth[k + off[0]] - z) * off[1];
          if (s > 0.38 && s < 6) occ += min(1, s - 0.38) * (1 - s / 6);
        }
        const f = max(0.52, 1 - (occ * 1.18) / n),
          v = color[k];
        color[k] =
          0xff000000 |
          (((v & 255) * f) | 0) |
          ((((v >> 8) & 255) * f) << 8) |
          ((((v >> 16) & 255) * f) << 16);
      }
    }
    function density(cam, state, low) {
      const curve = G.contours(state.sigma, state.pair ? G.links[state.link] : null);
      const {
        scale,
        axes: [right, up, front],
        center,
        dx,
        dy,
      } = cam;
      const ranges = Array.from({ length: 5 }, () => new Path2D());
      const f = scale * ratio;
      const radius = state.pair ? 6 : 10;
      for (const row of curve) {
        let x = row[0] - center[0],
          y = row[1] - center[1],
          z = row[2] - center[2];
        const ax = dx * ratio + (x * right[0] + y * right[1] + z * right[2]) * f,
          ay = dy * ratio - (x * up[0] + y * up[1] + z * up[2]) * f,
          az = (x * front[0] + y * front[1] + z * front[2]) * f;
        x = row[3] - center[0];
        y = row[4] - center[1];
        z = row[5] - center[2];
        const bx = dx * ratio + (x * right[0] + y * right[1] + z * right[2]) * f,
          by = dy * ratio - (x * up[0] + y * up[1] + z * up[2]) * f,
          bz = (x * front[0] + y * front[1] + z * front[2]) * f;
        if (max(ax, bx) < 0 || max(ay, by) < 0 || min(ax, bx) >= w || min(ay, by) >= h) continue;
        const n = low ? 1 : min(14, ceil(hypot(bx - ax, by - ay) / (5 * ratio)));
        const path = ranges[min(4, max(0, floor(2.5 + (1.9 * (az + bz) * 0.5) / f / radius)))];
        let pen = false;
        for (let j = 0; j < n; j++) {
          const u = (j + 0.5) / n,
            ix = floor(ax + (bx - ax) * u),
            iy = floor(ay + (by - ay) * u);
          if (ix >= 0 && ix < w && iy >= 0 && iy < h && az + (bz - az) * u < depth[ix + iy * w]) {
            pen = false;
            continue;
          }
          if (!pen) path.moveTo(ax + ((bx - ax) * j) / n, ay + ((by - ay) * j) / n);
          path.lineTo(ax + ((bx - ax) * (j + 1)) / n, ay + ((by - ay) * (j + 1)) / n);
          pen = true;
        }
      }
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = max(0.6, min(1.16, scale * 0.016)) * ratio;
      for (let i = 0; i < ranges.length; i++) {
        ctx.strokeStyle = 'rgba(94,224,245,' + (0.155 + i * 0.09) + ')';
        ctx.stroke(ranges[i]);
      }
      ctx.restore();
      return curve.length;
    }
    function render(cam, state, dpr, low = false) {
      size(cam.w, cam.h, dpr);
      const link = G.links[state.link];
      const points = cam.points.map((p) => p && p.map((v) => v * ratio));
      const scale = cam.scale * ratio;
      const solid = state.style === 'solid',
        mesh = state.style === 'map';
      const radius = solid ? 1 : mesh ? 0.337 : 0.445;
      const highlight = new Set(link.ids);
      const active = state.picks;
      if (!solid)
        for (const [i, j] of G.data.bonds) {
          if (!points[i] || !points[j]) continue;
          const selected = highlight.has(i) && highlight.has(j);
          const u = selected ? 6 : G.atoms[i].oxygen ? 5 : 4;
          const v = selected ? 6 : G.atoms[j].oxygen ? 5 : 4;
          stick(points[i], points[j], scale * (selected ? 0.205 : mesh ? 0.11 : 0.159), u, v, i, j);
        }
      for (const atom of cam.subset) {
        const id = atom.id;
        let r = solid ? (atom.oxygen ? 1.12 : 1.26) : radius * (atom.oxygen ? 0.935 : 1);
        if (!solid && highlight.has(id)) r *= 1.08;
        const tone = active.includes(id) ? 7 : (atom.oxygen ? 1 : 0) + (highlight.has(id) ? 2 : 0);
        sphere(points[id], r * scale, tone, id);
      }
      ambient(scale, low);
      ctx.putImageData(pixels, 0, 0);
      const segments = mesh ? density(cam, state, low) : 0;
      return { segments, ratio, atoms: cam.subset.length, pixels: w * h };
    }
    function pick(x, y, limit = 8) {
      const px = Math.round(x * ratio),
        py = Math.round(y * ratio),
        d = ceil(ratio * limit);
      let id = null,
        best = (d + 0.5) ** 2;
      for (let v = max(0, py - d); v <= min(py + d, h - 1); v++) {
        for (let u = max(0, px - d); u <= min(px + d, w - 1); u++) {
          const value = hit[v * w + u],
            s = (u - px) ** 2 + (v - py) ** 2;
          if (value && s < best) {
            best = s;
            id = value - 1;
          }
        }
      }
      return id;
    }
    // Projected coordinates and primitive radii are in backing pixels. The
    // dilute field uses one hit identifier per molecule, up to 12,000.
    function shapes(width, height, dpr, paint) {
      size(width, height, dpr);
      const { shade, coarse, span } = paint(sphere, stick, ratio);
      if (shade > 0) ambient(shade, coarse);
      if (span > 0) {
        for (let i = 0; i < color.length; i++) {
          if (!hit[i]) continue;
          const f = min(1, max(0.19, 0.74 + (0.73 * depth[i]) / span));
          color[i] = (color[i] & 0xffffff) | ((255 * f) << 24);
        }
      }
      ctx.putImageData(pixels, 0, 0);
    }
    return { render, pick, shapes };
  }
  S.GlucanRender = Object.freeze({ raster });
})(globalThis.HWMStudio);
