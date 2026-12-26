/* Software rendering shares the atlas triangles, camera, depth priority,
 * illumination angle and inspection window with the WebGL path. */
(function (S) {
  'use strict';
  const P = S.Pancreas;
  const pigment = [
    [245, 153, 68],
    [96, 255, 235],
    [242, 62, 48],
    [60, 125, 232],
    [195, 101, 70],
    [155, 53, 68],
  ];
  function project(part, c, t) {
    const { right: r, up: u, eye: e } = c;
    const v = part.v;
    for (let j = 0; j < v.length; j += 8) {
      const x = v[j],
        y = v[j + 1],
        z = v[j + 2],
        a = v[j + 3],
        b = v[j + 4],
        d = v[j + 5];
      t[j] = c.h + c.scale * (x * r[0] + y * r[1] + z * r[2]);
      t[j + 1] = c.k - c.scale * (x * u[0] + y * u[1] + z * u[2]);
      t[j + 2] = x * e[0] + y * e[1] + z * e[2];
      t[j + 3] = a * r[0] + b * r[1] + d * r[2];
      t[j + 4] = a * u[0] + b * u[1] + d * u[2];
      t[j + 5] = a * e[0] + b * e[1] + d * e[2];
      t[j + 6] = v[j + 6];
    }
  }
  function surface(part, c, view, t, output, depth, fast, selected) {
    const { width: w, height: h } = c;
    const { layer, faces: f, v } = part;
    const [R, G, B] = pigment[layer];
    const angle = 2.26 - view.light,
      lx = 0.814 * Math.cos(angle),
      ly = 0.814 * Math.sin(angle);
    const glass = layer === 0 && !view.solo && (view.mode === 1 || view.mode === 2);
    const all = view.mode === 2,
      r2 = c.radius * c.radius;
    const [cx, cy] = c.lens;
    const highlight = selected === part.key;
    for (let i = 0; i < f.length; i += 3) {
      const a = f[i] * 8,
        b = f[i + 1] * 8,
        d = f[i + 2] * 8;
      const cap = v[a + 7] > 7;
      const priority = cap ? P.rank[layer] * 0.001 : 0;
      const ax = t[a] - 0.5,
        ay = t[a + 1] - 0.5,
        bx = t[b] - 0.5,
        by = t[b + 1] - 0.5,
        dx = t[d] - 0.5,
        dy = t[d + 1] - 0.5;
      const left = Math.max(0, Math.ceil(Math.min(ax, bx, dx))),
        right = Math.min(w - 1, Math.floor(Math.max(ax, bx, dx)));
      if (left > right) continue;
      const top = Math.max(0, Math.ceil(Math.min(ay, by, dy))),
        bottom = Math.min(h - 1, Math.floor(Math.max(ay, by, dy)));
      if (top > bottom) continue;
      const ux = bx - ax,
        uy = by - ay,
        vx = dx - ax,
        vy = dy - ay;
      const determinant = ux * vy - uy * vx;
      if (Math.abs(determinant) < 1e-8) continue;
      const inv = 1 / determinant;
      for (let y = top; y <= bottom; y++)
        for (let x = left; x <= right; x++) {
          const p = ((x - ax) * vy - (y - ay) * vx) * inv,
            q = (ux * (y - ay) - uy * (x - ax)) * inv,
            k = 1 - p - q;
          if (p < 0 || q < 0 || k < 0) continue;
          const z = k * t[a + 2] + p * t[b + 2] + q * t[d + 2] + priority,
            index = w * y + x;
          if (z <= depth[index]) continue;
          const dim = glass && (all || (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 < r2);
          // Other structures win through the window. Negative depth bias on
          // the translucent shell preserves front/back ordering within it.
          const key = z - (dim ? 512 : 0);
          if (key <= depth[index]) continue;
          depth[index] = key;
          let nx = k * t[a + 3] + p * t[b + 3] + q * t[d + 3],
            ny = k * t[a + 4] + p * t[b + 4] + q * t[d + 4],
            nz = k * t[a + 5] + p * t[b + 5] + q * t[d + 5];
          const n = (nz < 0 ? -1 : 1) / Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-12);
          nx *= n;
          ny *= n;
          nz *= n;
          const light = nx * lx + ny * ly + nz * 0.581;
          const ao = k * t[a + 6] + p * t[b + 6] + q * t[d + 6];
          let diffuse =
            (layer === 1 ? 0.8 + 0.2 * ao : 0.48 + 0.52 * ao) *
            (0.33 +
              0.82 * Math.max(0, (light + 0.24) / 1.24) +
              0.2 * Math.max(0, 0.74 * nx - 0.42 * ny + 0.28 * nz));
          if (!fast && (layer === 0 || layer >= 4)) {
            const xx = k * v[a] + p * v[b] + q * v[d],
              yy = k * v[a + 1] + p * v[b + 1] + q * v[d + 1],
              zz = k * v[a + 2] + p * v[b + 2] + q * v[d + 2];
            diffuse *=
              1 +
              (layer === 0 ? 0.095 : 0.036) *
                (Math.sin(0.94 * xx + Math.cos(yy * 1.9)) * Math.cos(yy + zz * 1.6) +
                  0.4 * Math.cos(xx * 4.71 + zz) * Math.sin(yy * 3.74 + zz * 5.34));
          }
          const glow = Math.min(1, Math.max(0, (light + nz) * 0.5625));
          const h2 = glow * glow,
            h4 = h2 * h2,
            h8 = h4 * h4,
            h16 = h8 * h8,
            h32 = h16 * h16;
          const rim = (1 - nz) ** 2;
          const shine = cap ? 6 : (h32 * h32 * 77 + h16 * 24) * (0.6 + 0.4 * ao) + 16 * rim;
          if (cap) diffuse = diffuse * 0.62 + 0.42;
          const focus = highlight ? 0.12 + 0.52 * rim : 0;
          const j = 4 * index;
          output[j] = dim
            ? 30 + 18 * diffuse
            : (1 - focus) * (R * diffuse + shine + (layer === 1 ? 19 : 0)) + focus * 255;
          output[j + 1] = dim
            ? 50 + 37 * diffuse
            : (1 - focus) * (G * diffuse + shine + rim * 8 + (layer === 1 ? 48 : 0)) + focus * 223;
          output[j + 2] = dim
            ? 65 + 50 * diffuse
            : (1 - focus) * (B * diffuse + shine + rim * 21 + (layer === 1 ? 45 : 0)) + focus * 148;
          if (cap && layer === 0) {
            output[j + 1] += 29;
            output[j + 2] += 41;
          }
          output[j + 3] = 255;
        }
    }
  }

  function renderer() {
    let image, depth, projected;
    function render(ctx, data, view, c, fast, selected) {
      const { width: w, height: h } = c;
      if (!image || image.width !== w || image.height !== h) {
        image = ctx.createImageData(w, h);
        depth = new Float32Array(w * h);
      }
      const colors = image.data;
      depth.fill(-1024);
      colors.fill(0);
      function draw(p) {
        if (!P.visible(view, p)) return;
        if (!projected || projected.length < p.v.length) projected = new Float32Array(p.v.length);
        project(p, c, projected);
        surface(p, c, view, projected, colors, depth, fast, selected);
      }
      for (const p of data.parts) if (p.layer !== 0) draw(p);
      const gland = data.byKey.get('FJ2629');
      if (gland) draw(gland);
      const radius = Math.max(2, Math.round(c.scale * 1.2));
      const offsets = [radius, -radius, radius * w, -radius * w, 1 + w, -1 + w, 1 - w, -1 - w];
      for (let y = 0, i = 0; y < h; y++)
        for (let x = 0; x < w; x++, i++) {
          if (depth[i] === -1024) {
            const g = 1 / (1 + ((x - c.h) / (c.scale * 92)) ** 2 + ((y - c.k) / (c.scale * 72)) ** 2);
            colors[i * 4] = 4 + 14 * g;
            colors[i * 4 + 1] = 10 + 27 * g;
            colors[i * 4 + 2] = 18 + 31 * g;
            colors[i * 4 + 3] = 255;
          } else if (!fast && x >= radius && x < w - radius) {
            let m = 1;
            for (let k = 0; k < 8; k++) {
              const dz = depth[i + offsets[k]] - depth[i];
              if (dz > 1.4 && dz < 17) m -= 0.055;
            }
            colors[i * 4] *= m;
            colors[i * 4 + 1] *= m;
            colors[i * 4 + 2] *= m;
          }
        }
      ctx.putImageData(image, 0, 0);
    }
    return {
      render,
      dispose() {
        image = depth = projected = null;
      },
    };
  }
  S.PancreasCPU = Object.freeze({ renderer });
})(globalThis.HWMStudio);
