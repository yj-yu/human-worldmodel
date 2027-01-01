/* A camera in an illustrative stream of red cells. Reuse the studio's
 * physical Evans–Fung mesh in µm. Per-pixel normals and depth work on
 * devices without WebGL. No assay controls count, motion or morphology. */
(function (S) {
  'use strict';
  const { min, max, sqrt, sin, cos, round, PI, ceil, floor } = Math;
  function face(mesh, size) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d'),
      pixels = ctx.createImageData(size, size);
    const depth = new Float32Array(size * size),
      v = new Float32Array(mesh.positions.length * 2);
    const scale = size / (2.16 * S.GasMesh.disc.radius);
    const { indices: I, normals: N, positions: P } = mesh;
    function render(angle, axis, tilt = 0) {
      const ax = cos(axis),
        ay = sin(axis),
        c = cos(angle),
        s = sin(angle),
        u = cos(tilt),
        w = sin(tilt);
      const X = ax * c,
        Y = -ay,
        Z = ax * s;
      const D = ay * c * u + w * s,
        E = ax * u,
        F = ay * s * u - w * c;
      const U = ay * c * w - u * s,
        V = ax * w,
        W = ay * s * w + u * c;
      depth.fill(-100);
      pixels.data.fill(0);
      for (let i = 0, j = 0; i < P.length; i += 3, j += 6) {
        const x = P[i],
          y = P[i + 1],
          z = P[i + 2],
          dx = N[i],
          dy = N[i + 1],
          dz = N[i + 2];
        v[j] = size * 0.5 + scale * (x * X + y * Y + z * Z);
        v[j + 1] = size * 0.5 - scale * (x * D + y * E + z * F);
        v[j + 2] = x * U + y * V + z * W;
        v[j + 3] = dx * X + dy * Y + dz * Z;
        v[j + 4] = dx * D + dy * E + dz * F;
        v[j + 5] = dx * U + dy * V + dz * W;
      }
      const rgba = pixels.data;
      for (let i = 0; i < I.length; i += 3) {
        const a = I[i] * 6,
          b = I[i + 1] * 6,
          d = I[i + 2] * 6;
        const xa = v[a],
          ya = v[a + 1],
          xb = v[b],
          yb = v[b + 1],
          xc = v[d],
          yc = v[d + 1];
        const bc = yb - yc,
          cb = xc - xb,
          ca = yc - ya,
          ac = xa - xc;
        const det = bc * ac + cb * (ya - yc);
        if (Math.abs(det) < 0.00001) continue;
        const x0 = max(0, floor(min(xa, xb, xc))),
          x1 = min(size - 1, ceil(max(xa, xb, xc)));
        const y0 = max(0, floor(min(ya, yb, yc))),
          y1 = min(size - 1, ceil(max(ya, yb, yc)));
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const p = (bc * (x + 0.5 - xc) + cb * (y + 0.5 - yc)) / det;
            if (p < 0 || p > 1) continue;
            const q = (ca * (x + 0.5 - xc) + ac * (y + 0.5 - yc)) / det,
              r = 1 - p - q;
            if (q < 0 || r < 0) continue;
            const k = y * size + x;
            const z = p * v[a + 2] + q * v[b + 2] + r * v[d + 2];
            if (z <= depth[k]) continue;
            depth[k] = z;
            let nx = p * v[a + 3] + q * v[b + 3] + r * v[d + 3],
              ny = p * v[a + 4] + q * v[b + 4] + r * v[d + 4],
              nz = p * v[a + 5] + q * v[b + 5] + r * v[d + 5];
            const factor = (nz < 0 ? -1 : 1) / sqrt(nx * nx + ny * ny + nz * nz + 0.000001);
            nx *= factor;
            ny *= factor;
            nz *= factor;
            const key = max(0, 0.36 + 0.64 * (-0.5 * nx + 0.63 * ny + 0.59 * nz));
            const rim = (1 - nz) ** 2;
            const glint = max(0, -0.3 * nx + 0.47 * ny + 0.83 * nz) ** 31;
            const fill = max(0, 0.72 * nx + 0.59 * ny + 0.35 * nz) ** 11;
            // Inverse camera rotation gives depth in the cell's own
            // frame. Occlude the dimple while keeping the rim translucent.
            const localZ =
              (Z * (x + 0.5 - size * 0.5)) / scale - (F * (y + 0.5 - size * 0.5)) / scale + W * z;
            const radial =
              (((x + 0.5 - size * 0.5) ** 2 + (y + 0.5 - size * 0.5) ** 2) / scale ** 2 +
                z * z -
                localZ * localZ) /
              S.GasMesh.disc.radius ** 2;
            const relief = 1 - max(0, 1 - radial * 1.95) ** 2;
            const shade = (0.73 + 0.27 * min(1, max(0, z * 0.3 + 0.5))) * (0.63 + 0.37 * relief);
            const bounce = max(0, 0.84 * nx - 0.46 * ny + 0.29 * nz) ** 6;
            const flare = 45 * max(0, -0.51 * nx + 0.38 * ny + 0.77 * nz) ** 65;
            const silk = 0.03 * sin((x * 1.19 + y * 0.73) * 0.62) * sin((y * 0.83 - x) * 0.93);
            const j = k * 4;
            rgba[j] =
              (99 + 163 * key + 71 * rim + 80 * glint + 81 * fill + 72 * bounce + flare + 195 * silk) * shade;
            rgba[j + 1] =
              (3 + 40 * key * key + 68 * rim + 95 * glint + 50 * fill + 16 * bounce + flare + 90 * silk) *
              shade;
            rgba[j + 2] =
              (21 + 27 * key * key + 51 * rim + 84 * glint + 55 * fill + 23 * bounce + flare + 70 * silk) *
              shade;
            rgba[j + 3] = 255;
          }
      }
      ctx.putImageData(pixels, 0, 0);
      return canvas;
    }
    return render;
  }

  function create(canvas) {
    let shape,
      detail,
      phase = 0,
      yaw = 0,
      active = false,
      large = false,
      frame = 0,
      prev = 0;
    const ctx = canvas.getContext('2d');
    // x, y, equivalent diameter relative to field, inclination, roll,
    // lane speed. Distant layers drift more slowly and are out of focus.
    const field = [
      [0.16, 0.25, 0.36, 0.93, -0.7, 0.042],
      [0.54, 0.12, 0.34, -0.35, 1.32, 0.037],
      [0.94, 0.76, 0.39, 1.07, -0.42, 0.04],
      [0.11, 0.83, 0.32, 0.97, 0.26, 0.05],
      [0.37, 0.78, 0.41, -0.63, 0.24, 0.047],
      [0.82, 0.3, 0.4, 1.28, -0.5, 0.045],
      [0.32, 0.16, 0.38, 0.56, -0.35, 0.07],
      [0.98, 0.49, 0.51, -1.21, -0.92, 0.074],
      [0.66, 0.87, 0.45, 1.38, 0.68, 0.07],
      [0.048, 0.54, 0.48, 0.87, 0.88, 0.08],
      [0.49, 0.47, 0.67, 1.07, -1.02, 0.09],
      [0.87, 0.05, 0.43, 1.39, -0.25, 0.085],
    ];
    function draw() {
      if (!active || canvas.clientWidth < 1 || canvas.clientHeight < 1) return;
      const ratio = min(2, max(1.25, window.devicePixelRatio || 1));
      const w = round(canvas.clientWidth * ratio),
        h = round(canvas.clientHeight * ratio),
        d = min(w, h);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      shape ??= face(S.GasMesh.erythrocyte(true), 124);
      const medium = large
        ? (detail ??= face(S.GasMesh.erythrocyte(false), round(min(680, max(220, 1.05 * d)))))
        : shape;
      const base = ctx.createRadialGradient(
        0.69 * w,
        0.28 * h,
        0.005 * d,
        0.63 * w,
        0.49 * h,
        0.69 * w + 0.4 * h,
      );
      base.addColorStop(0, '#962942');
      base.addColorStop(0.3, '#59132c');
      base.addColorStop(0.67, '#260d20');
      base.addColorStop(1, '#090d19');
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      const time = phase + 0.018 * sin(phase * 4);
      function dust(j, front) {
        ctx.fillStyle = front ? 'rgba(255,211,151,.29)' : 'rgba(250,150,117,.15)';
        for (let n = 0; n < j; n++) {
          const seed = n * (front ? 1907.959 : 1789.391);
          const radius = (0.3 + 0.7 * cos(n * 0.92) ** 4) * (front ? 0.006 : 0.011) * d;
          ctx.beginPath();
          ctx.arc(
            ((0.5 + 0.5 * sin(seed + 14) + time * (0.015 + 0.015 * (n % 3))) % 1) * w,
            (0.5 + 0.5 * sin(seed * 0.47 + 21) + 0.01 * sin(time + n)) * h,
            radius,
            0,
            2 * PI,
          );
          ctx.fill();
        }
      }
      for (const [i, item] of field.entries()) {
        if (!large && i < 4) continue;
        const [x, y, diam, a, b, speed] = item;
        const span = large ? 1.56 : 1.26;
        const px = (((x + (span - 1) / 2 + time * speed) % span) - (span - 1) / 2) * w;
        const py = (y + 0.035 * sin(time * 0.8 + i) - 0.05 * (px / w - 0.5)) * h;
        const size = d * diam * (large ? 1 : 1.9);
        if (i === 4) dust(60, false);
        if (px + size / 2 < 0 || px - size / 2 > w) continue;
        const view = i < 9 ? shape : medium;
        const img = view(
          a + 0.45 * sin(0.52 * time + i) + yaw,
          b + 0.07 * time + 0.22 * sin(i + time * 0.4),
          0.13 * sin(i + 0.36 * time),
        );
        ctx.save();
        ctx.globalAlpha = i < 6 ? 0.35 : i < 9 ? 0.76 : 1;
        if (large && i < 9) ctx.filter = 'blur(' + max(1, (i < 6 ? 0.014 : 0.004) * d) + 'px)';
        if (i >= 9) {
          ctx.shadowColor = '#2a0017';
          ctx.shadowBlur = size * 0.09;
          ctx.shadowOffsetY = size * 0.08;
        }
        ctx.drawImage(img, px - size / 2, py - size / 2, size, size);
        ctx.restore();
      }
      dust(large ? 114 : 50, true);
      const shade = ctx.createLinearGradient(0, 0, 0, h);
      shade.addColorStop(0, '#080d206b');
      shade.addColorStop(0.2, '#21062300');
      shade.addColorStop(0.76, '#18081a00');
      shade.addColorStop(1, '#08142695');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, w, h);
    }
    function tick(t) {
      if (!active || !large || document.hidden) {
        frame = 0;
        return;
      }
      if (!prev || t - prev >= 48) {
        if (prev) phase += min(0.1, (t - prev) / 1000);
        draw();
        prev = t;
      }
      frame = requestAnimationFrame(tick);
    }
    function stop() {
      cancelAnimationFrame(frame);
      frame = prev = 0;
    }
    const observer = new ResizeObserver(() => {
      detail = null;
      draw();
    });
    observer.observe(canvas);
    return {
      render(visible, expanded) {
        if (visible === active && expanded === large) return;
        active = visible;
        large = expanded;
        if (!active || !large) stop();
        if (!active) {
          detail = shape = null;
          return;
        }
        draw();
      },
      play(yes) {
        stop();
        if (yes && active && large) frame = requestAnimationFrame(tick);
      },
      turn(dx) {
        if (active) {
          yaw += dx;
          draw();
        }
      },
      dispose() {
        active = false;
        stop();
        observer.disconnect();
        shape = detail = null;
      },
    };
  }
  S.TrialRecordBlood = Object.freeze({ create });
})(globalThis.HWMStudio);
