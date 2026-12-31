/* CPU renderer for the reconstructed arterial tree. Orthographic rays hit finite
 * capsules and terminal samples in camera space. A shallow density field evokes
 * the image-informed cortical distribution without inventing a kidney mesh. */
(function (S) {
  'use strict';
  const { clamp } = S.KidneyCamera;
  const empty = -1e7;
  const sat = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);
  function geometry(frame, i, src, dst, r, part, portion) {
    const { w, h, depth, id, nx, ny, points, clip } = frame;
    const a = 3 * src,
      b = 3 * dst;
    const x = points[a],
      y = points[a + 1],
      z = points[a + 2],
      x2 = points[b],
      y2 = points[b + 1],
      z2 = points[b + 2];
    const x0 = Math.max(0, Math.ceil(Math.min(x, x2) - r)),
      x1 = Math.min(w - 1, Math.floor(Math.max(x, x2) + r));
    const y0 = Math.max(0, Math.ceil(Math.min(y, y2) - r)),
      y1 = Math.min(h - 1, Math.floor(Math.max(y, y2) + r));
    if (x1 < x0 || y1 < y0 || Math.min(z, z2) > clip + r) return;
    const dx = x2 - x,
      dy = y2 - y,
      dz = z2 - z;
    const d2 = dx * dx + dy * dy,
      d = Math.sqrt(d2),
      len = Math.sqrt(d2 + dz * dz);
    const cx = d > 1e-5 ? dx / d : 1,
      cy = d > 1e-5 ? dy / d : 0;
    const tilt = len > 1e-5 ? dz / len : 0;
    const rs = r * r,
      inv = 1 / r;
    // Minimize distance to the ray. At grazing angles the closest point
    // to the front intersection is displaced along the projected axis.
    for (let v = y0; v <= y1; v++) {
      const sy = v - y;
      let k = v * w + x0;
      for (let u = x0; u <= x1; u++, k++) {
        const sx = u - x,
          along = cx * sx + cy * sy,
          side = cy * sx - cx * sy;
        const disc = rs - side * side;
        if (disc < 0) continue;
        let t = along + tilt * Math.sqrt(disc);
        t = d > 1e-5 ? sat(t / d) : dz > 0 ? 1 : 0;
        const ax = sx - t * dx,
          ay = sy - t * dy,
          h2 = rs - ax * ax - ay * ay;
        if (h2 < 0) continue;
        const half = Math.sqrt(h2),
          center = z + dz * t;
        let front = center + half;
        if (front < depth[k] && depth[k] !== clip) continue;
        let boundary = clip;
        if (i === 0) {
          const [ox, oy, oz, rx, ry, rz] = frame.inlet;
          const offset = rx * (u - ox) + ry * (v - oy);
          // Cut the arterial inlet perpendicular to its first tangent.
          if (rz < -0.00001) boundary = Math.min(boundary, oz - offset / rz);
          else if (offset + (Math.min(front, clip) - oz) * rz < 0) continue;
        }
        let section = 0;
        if (front > boundary) {
          const q = clamp((sx * dx + sy * dy + (boundary - z) * dz) / (len * len || 1), 0, 1);
          const d2 = (sx - q * dx) ** 2 + (sy - q * dy) ** 2 + (boundary - z - q * dz) ** 2;
          if (d2 > rs || depth[k] > boundary + 0.001) continue;
          t = q;
          front = boundary;
          section = 1 + Math.round(Math.sqrt(d2) * inv * 253);
          if (depth[k] >= front - 0.001 && frame.cap[k] && section >= frame.cap[k]) continue;
          nx[k] = 0;
          ny[k] = 0;
        } else {
          if (front < depth[k]) continue;
          let xx = ax * inv,
            yy = ay * inv;
          if (!frame.quick && depth[k] > empty && !frame.cap[k]) {
            const mix = 0.5 * sat(1 - (front - depth[k]) / (r * 0.36));
            xx += mix * (nx[k] - xx);
            yy += mix * (ny[k] - yy);
          }
          nx[k] = xx;
          ny[k] = yy;
        }
        frame.cap[k] = section;
        if (frame.timed) frame.path[k] = Math.round(255 * (part + t * portion));
        depth[k] = front;
        id[k] = i + 1;
      }
    }
  }

  // Fast separable filter on the sampled endpoint density.
  function smooth(a, b, w, h, r) {
    const inv = 1 / (r + r + 1);
    for (let y = 0; y < h; y++) {
      const i = y * w;
      let s = 0;
      for (let x = 0; x < r; x++) s += a[i + x];
      for (let x = 0; x < w; x++) {
        if (x + r < w) s += a[i + x + r];
        if (x > r) s -= a[i + x - r - 1];
        b[i + x] = s * inv;
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = 0; y < r; y++) s += b[x + y * w];
      for (let y = 0; y < h; y++) {
        if (y + r < h) s += b[x + (y + r) * w];
        if (y > r) s -= b[x + (y - r - 1) * w];
        a[x + y * w] = s * inv;
      }
    }
  }
  function scatter(frame, t, ui) {
    const { points, colors, clip, w, h, density, halo, cloud, front, unit, quick, z0 } = frame;
    const { paths, size } = t.display;
    const stride = quick ? 3 : 1;
    const detail = ui.mode === 'supply' || ui.layer === 'ends';
    const r = clamp(unit * (detail ? 0.185 : 0.126), 0.74, 7);
    const inv = 1 / (r * r),
      factor = (stride * (unit * unit)) / 38;
    for (let i = paths; i < size; i += stride) {
      const k = i * 3;
      const x = points[k],
        y = points[k + 1],
        z = points[k + 2];
      if (z > clip || colors[k] < 0 || x < 0 || x >= w || y < 0 || y >= h) continue;
      const j = (y | 0) * w + (x | 0);
      density[j] += factor * sat(0.71 + (z - z0) / unit / 60);
      const lo = Math.max(0, Math.ceil(x - r)),
        hi = Math.min(w - 1, Math.floor(x + r));
      const top = Math.max(0, Math.ceil(y - r)),
        bottom = Math.min(h - 1, Math.floor(y + r));
      for (let v = top; v <= bottom; v++) {
        const sq = (v - y) ** 2;
        for (let u = lo; u <= hi; u++) {
          const d2 = ((u - x) ** 2 + sq) * inv;
          const a = w * v + u;
          if (d2 <= 1 && z > front[a]) {
            front[a] = z;
            cloud[a] = i;
          }
        }
      }
    }
    if (quick) return;
    const span = clamp(Math.round(0.95 * unit), 1, Math.min(w, h, 36));
    smooth(density, halo, w, h, span);
    smooth(density, halo, w, h, span);
  }
  function coat(frame, surface, cam) {
    const { vertices, normals, indices } = surface;
    const { w, h, skin, halo, norm } = frame;
    const R = cam.rotation;
    const point = surface.p || (surface.p = new Float32Array(vertices.length));
    const dirs = surface.d || (surface.d = new Float32Array(vertices.length));
    cam.all(vertices, point);
    for (let i = 0; i < normals.length; i += 3) {
      for (let j = 0; j < 3; j++)
        dirs[i + j] = R[3 * j] * normals[i] + R[3 * j + 1] * normals[i + 1] + R[3 * j + 2] * normals[i + 2];
    }
    halo.fill(-empty);
    for (let p = 0; p < indices.length; p += 3) {
      const a = indices[p] * 3,
        b = indices[p + 1] * 3,
        c = indices[p + 2] * 3;
      const ax = point[a],
        ay = point[a + 1],
        bx = point[b],
        by = point[b + 1],
        cx = point[c],
        cy = point[c + 1];
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
        x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx)));
      const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))),
        y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy)));
      if (x0 > x1 || y0 > y1) continue;
      const ux = bx - ax,
        uy = by - ay,
        vx = cx - ax,
        vy = cy - ay,
        area = ux * vy - uy * vx;
      if (Math.abs(area) < 0.0001) continue;
      const inv = 1 / area;
      for (let y = y0; y <= y1; y++) {
        let j = y * w + x0;
        for (let x = x0; x <= x1; x++, j++) {
          const sx = x - ax,
            sy = y - ay;
          const u = (sx * vy - sy * vx) * inv,
            v = (sy * ux - sx * uy) * inv,
            m = 1 - u - v;
          if (Math.min(m, u, v) < -0.00001) continue;
          const z = m * point[a + 2] + u * point[b + 2] + v * point[c + 2];
          if (z < halo[j]) halo[j] = z;
          if (z <= skin[j]) continue;
          skin[j] = z;
          const nx = m * dirs[a] + u * dirs[b] + v * dirs[c];
          const ny = m * dirs[a + 1] + u * dirs[b + 1] + v * dirs[c + 1];
          const nz = m * dirs[a + 2] + u * dirs[b + 2] + v * dirs[c + 2];
          norm[j] = ((127 + nx * 126) << 16) | ((127 + ny * 126) << 8) | ((127 + nz * 126) | 0);
        }
      }
    }
  }
  // Keep dragging responsive on a CPU. The exact depth test, cuts and
  // segment IDs are shared with the finished view. Omit the skin and ambient pass.
  function draft(frame, t, ui, clock, instant) {
    const { w, h, id, depth, nx, ny, cap, cloud, front, colors, unit, z0, path, buffer } = frame;
    const data = buffer.data,
      hi = 1 / (unit * 114);
    const dots = ui.layer === 'ends' || ui.mode === 'supply';
    for (let k = 0, j = 0; k < w * h; k++, j += 4) {
      let i = id[k] - 1;
      const dot = cloud[k],
        terminal = dot >= 0 && (i < 0 || (dots && front[k] > depth[k]));
      if (terminal) i = dot;
      data[j + 3] = 255;
      if (i < 0) {
        data[j] = 7;
        data[j + 1] = 18;
        data[j + 2] = 28;
        continue;
      }
      const c = i * 3;
      const intensity = terminal
        ? dots
          ? 0.84
          : 0.5
        : cap[k]
          ? cap[k] < 199
            ? 0.26
            : 1.05
          : sat(0.84 - nx[k] * 0.31 - ny[k] * 0.37);
      const a = intensity * sat(0.87 + ((terminal ? front[k] : depth[k]) - z0) * hi);
      let r = colors[c],
        g = colors[c + 1],
        b = colors[c + 2];
      if (clock && instant >= 0) {
        const p = terminal ? i : t.display.parent[i];
        const start = p < 0 ? 0 : clock.arrival[p];
        const dt = instant - (start + (clock.arrival[i] - start) * (terminal ? 1 : path[k] / 255));
        if (Math.abs(dt) < 0.012) {
          r = 255;
          g = 222;
          b = 120;
        } else if (dt >= 0) {
          r = 34;
          g = 211;
          b = 189;
        } else {
          r = 0.2 * r + 28;
          g = 0.2 * g + 57;
          b = 0.2 * b + 79;
        }
      }
      data[j] = r * a + 4;
      data[j + 1] = g * a + 14;
      data[j + 2] = b * a + 22;
    }
  }
  // Lighting is affine in the source RGB at each pixel. Cache the tint
  // and highlights, then animate without another geometry pass.
  function pigment(mark, k, when, id, colors, red, green, blue, r, g, b) {
    const j = mark.count++;
    mark.pixel[j] = k;
    mark.at[j] = Math.min(1e7, when);
    const x = j * 3,
      y = id * 3;
    mark.reflect[x] = r;
    mark.reflect[x + 1] = g;
    mark.reflect[x + 2] = b;
    mark.bias[x] = red - r * colors[y];
    mark.bias[x + 1] = green - g * colors[y + 1];
    mark.bias[x + 2] = blue - b * colors[y + 2];
    mark.source[j] = y;
  }
  function movie(frame, ctx, instant) {
    const { mark, colors, buffer } = frame;
    if (!mark) return;
    const { reflect, bias, at, pixel, source, count } = mark;
    const data = buffer.data;
    for (let j = 0; j < count; j++) {
      const k = pixel[j] * 4,
        p = j * 3,
        c = source[j];
      const age = instant - at[j];
      let r, g, b;
      if (age < 0) {
        r = 28.56 + colors[c] * 0.2;
        g = 57.12 + colors[c + 1] * 0.2;
        b = 79.56 + colors[c + 2] * 0.2;
      } else {
        const a = sat(age * 1.2);
        r = 30.6 + 10.2 * a;
        g = 211.65 - 71.4 * a;
        b = 188.7 - 28.05 * a;
      }
      if (Math.abs(age) < 0.022) {
        const z = Math.abs(age) / 0.022,
          v = 1 - z * z * (3 - 2 * z);
        r += v * (255 - r);
        g += v * (221.85 - g);
        b += v * (124.95 - b);
      }
      data[k] = bias[p] + reflect[p] * r;
      data[k + 1] = bias[p + 1] + reflect[p + 1] * g;
      data[k + 2] = bias[p + 2] + reflect[p + 2] * b;
    }
    ctx.putImageData(frame.buffer, 0, 0);
  }
  function eventBuffer(frame, clock) {
    if (!clock) {
      frame.mark = null;
      return;
    }
    const n = frame.w * frame.h;
    if (!frame.mark || frame.mark.pixel.length !== n) {
      frame.mark = {
        pixel: new Uint32Array(n),
        source: new Uint32Array(n),
        at: new Float32Array(n),
        reflect: new Float32Array(n * 3),
        bias: new Float32Array(n * 3),
      };
    }
    frame.mark.count = 0;
    frame.mark.times = clock.arrival;
  }
  function light(frame, t, ui) {
    const {
      skin,
      halo,
      norm,
      w,
      h,
      id,
      depth,
      nx,
      ny,
      cloud,
      front,
      colors,
      points,
      density,
      unit,
      z0,
      clip,
      buffer,
      quick,
    } = frame;
    const data = buffer.data,
      { paths, r: radius } = t.display;
    const { mark } = frame;
    const dots = ui.mode === 'supply' || ui.layer === 'ends';
    const arterial = ui.mode === 'artery',
      s = 1 / unit;
    const highDepth = 1 / (90 * unit);
    const offsets = [];
    if (!quick)
      for (let j = 0; j < 13; j++) {
        const d = unit * (j < 5 ? 0.6 : j < 9 ? 1.8 : 4.2);
        offsets.push(Math.round(Math.cos(j * 2.4) * d) + w * Math.round(Math.sin(j * 2.4) * d));
      }
    for (let k = 0, j = 0; k < w * h; k++, j += 4) {
      const x = k % w,
        y = (k / w) | 0;
      const a = x / w - 0.49,
        b = y / h - 0.44,
        ambient = 1 / (1 + 6 * a * a + 4 * b * b);
      const v = density[k],
        rho = v / (0.28 + v);
      let red = 4 + 7 * ambient + 8 * rho,
        green = 10 + 16 * ambient + 39 * rho,
        blue = 18 + 19 * ambient + 45 * rho;
      const i = id[k] - 1;
      let src = i,
        r = 0,
        g = 0,
        bias = 0;
      if (i >= 0) {
        const px = nx[k],
          py = ny[k],
          pz = Math.sqrt(Math.max(0, 1 - px * px - py * py));
        const z = depth[k];
        const diff = px * -0.54 + py * -0.64 + pz * 0.548;
        const lit = sat(0.45 + 0.56 * diff);
        const width = radius[i],
          thick = sat(width / 540);
        let blocked = 0;
        if (!quick && thick > 0.14)
          for (let m = 0; m < offsets.length; m++) {
            const zz = depth[k + offsets[m]];
            if (zz > z + 1 && zz - z < unit * 18) blocked += 1 - ((zz - z) * s) / 20;
          }
        const rim = (1 - pz) ** 2,
          sheen = sat(px * -0.23 + py * -0.362 + pz * 0.904);
        const spec = (sheen ** 48 * 0.45 + sheen ** 7 * 0.23) * (thick * 0.67 + 0.33);
        const fill = sat(px * 0.72 - py * 0.27 - pz * 0.17);
        const haze = sat(0.68 + (z - z0) * highDepth);
        const shade =
          (0.39 + lit * 0.78 - 0.07 * thick + 0.11 * rim) * (1 - 0.046 * blocked) * (0.52 + 0.55 * haze);
        const tissue = arterial ? 0.08 + 0.19 * thick : 0.02;
        const idx = i * 3;
        red = colors[idx] * shade * (1 + tissue * (1 - lit)) + spec * 215 + fill * 16;
        blue = colors[idx + 2] * shade * (1 - 0.5 * tissue) + spec * 146 + fill * 58 + rim * 14;
        green = colors[idx + 1] * shade * (1 - 0.49 * tissue) + spec * 182 + fill * 48 + rim * 6;
        const fog = (1 - haze) * 0.42;
        red += fog * (9 - red);
        green += fog * (36 - green);
        blue += fog * (54 - blue);
        if (mark) {
          const l = shade * (1 - fog);
          r = l * (1 + tissue * (1 - lit));
          g = l * (1 - 0.49 * tissue);
          bias = l * (1 - 0.5 * tissue);
        }
        if (frame.cap[k]) {
          const fraction = (frame.cap[k] - 1) / 253;
          const edge = sat((fraction - 0.765) * 24),
            bone = sat((0.99 - fraction) * 9);
          const cavity = 0.16 + 0.32 * fraction * fraction;
          const wall = 0.71 + 0.28 * bone;
          r = g = bias = cavity + (wall - cavity) * edge;
          red = colors[idx] * (cavity + (wall - cavity) * edge) + edge * 54;
          green = colors[idx + 1] * (cavity + (wall - cavity) * edge) + edge * 43;
          blue = colors[idx + 2] * (cavity + (wall - cavity) * edge) + edge * 34;
        }
      }
      const q = cloud[k];
      if (q >= paths) {
        const idx = q * 3,
          z = front[k],
          zv = (z - z0) * s;
        const a = sat(0.6 + zv / 60);
        const cover = i < 0 ? 1 : z > depth[k] ? (dots ? 0.91 : 0.32) : 0;
        const strength = (dots ? 0.9 : 0.62) * (0.34 + 0.66 * a) * cover;
        if (strength > 0) {
          const glint = sat(0.65 + (points[idx] - x + points[idx + 1] - y) / Math.max(1, unit * 0.24));
          const intensity = (dots ? 0.75 : 0.47) + 0.35 * glint;
          if (mark) {
            if (i < 0 || (dots && strength > 0.5)) {
              src = q;
              r = g = bias = strength * intensity;
            } else {
              r *= 1 - strength;
              g *= 1 - strength;
              bias *= 1 - strength;
            }
          }
          red += strength * (colors[idx] * intensity - red);
          green += strength * (colors[idx + 1] * intensity - green);
          blue += strength * (colors[idx + 2] * intensity - blue);
        }
      }
      if (skin[k] > empty && depth[k] < skin[k] && halo[k] <= clip) {
        const code = norm[k],
          ax = ((code >> 16) - 127) / 126,
          ay = (((code >> 8) & 255) - 127) / 126,
          az = ((code & 255) - 127) / 126;
        const rim = 1 - Math.abs(az),
          edge = rim ** 3;
        const A = sat(0.3 - 0.37 * ax - 0.52 * ay + 0.22 * az),
          B = sat(0.79 * ax - 0.22 * ay - 0.15 * az);
        const shine = sat(-ax * 0.32 - ay * 0.45 + az * 0.833) ** 21;
        const face = skin[k] <= clip;
        const delta = Math.abs((skin[k] - clip) * s);
        const slice = sat(1 - delta / 0.55);
        const v = face ? 0.052 + 0.164 * A + 0.18 * B + 0.53 * edge + 0.08 * shine : 0.035;
        const lightness = (v + slice * 0.57) * (ui.shell ?? 1) * (i >= 0 ? 0.48 : 1);
        const pink = ui.mode === 'pressure' ? 0.36 : 1;
        if (mark) {
          r *= 1 - lightness * 0.63;
          g *= 1 - lightness * 0.64;
          bias *= 1 - lightness * 0.56;
        }
        red += lightness * (45 + 112 * edge + 66 * shine - red * 0.63);
        green += lightness * (71 + 102 * pink + 35 * edge + 13 * shine - green * 0.64);
        blue += lightness * (203 + 34 * edge + 25 * shine - blue * 0.56);
      }
      const grain = quick
        ? 0
        : ((Math.imul(x + 13, 1975651) ^ Math.imul(y - 1, 3287231) ^ Math.imul(x, y)) & 255) / 255 - 0.5;
      if (mark && src >= 0) {
        const p = src < paths ? t.display.parent[src] : src;
        const a = p < 0 ? 0 : mark.times[p],
          z = src < paths ? frame.path[k] / 255 : 1;
        const time = a + (mark.times[src] - a) * z;
        pigment(mark, k, time, src, colors, red, green, blue, r, g, bias);
      }
      data[j] = red + grain * 3;
      data[j + 1] = green + grain * 3;
      data[j + 2] = blue + grain * 3;
      data[j + 3] = 255;
    }
  }
  function create(canvas, t, spine, surface = S.KidneyDensity.build(t.display)) {
    const ctx = canvas.getContext('2d', { alpha: false });
    const d = t.display;
    const points = new Float32Array(spine.xyz.length),
      colors = new Float32Array(d.size * 3);
    const fast = { points, colors },
      fine = { points, colors };
    let frame = fine,
      appearance,
      previous;
    let lastClock = null;
    function draw(cam, ui, f, flags, quick, clock = null, instant = -1) {
      frame = quick ? fast : fine;
      const { w, h, unit, z0 } = cam;
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      if (w !== frame.w || h !== frame.h) {
        frame.w = w;
        frame.h = h;
        for (const key of ['depth', 'nx', 'ny', 'density', 'halo', 'front'])
          frame[key] = new Float32Array(w * h);
        frame.id = new Uint16Array(w * h);
        frame.cap = new Uint8Array(w * h);
        frame.skin = new Float32Array(w * h);
        frame.norm = new Uint32Array(w * h);
        frame.cloud = new Int32Array(w * h);
        frame.path = new Uint8Array(w * h);
        frame.buffer = ctx.createImageData(w, h);
      }
      frame.timed = Boolean(clock && instant >= 0);
      lastClock = frame.timed ? clock : null;
      eventBuffer(frame, quick ? null : lastClock);
      frame.unit = unit;
      frame.z0 = z0;
      frame.quick = quick;
      frame.clip = ui.cut ? z0 + (50 - ui.cut) * 1.04 * unit : 1e7;
      frame.depth.fill(empty);
      frame.id.fill(0);
      frame.density.fill(0);
      frame.front.fill(empty);
      frame.cloud.fill(-1);
      cam.all(spine.xyz, frame.points);
      const tint = [ui.mode, ui.layer, ui.isolate, ui.dim, ui.plasma, f.selected].join(',');
      if (previous !== f || tint !== appearance) {
        S.KidneyColor.color(t, f, ui, flags, frame.colors);
        appearance = tint;
        previous = f;
      }
      const { chains, offsets } = spine;
      const p = chains[0] * 3,
        v = chains[1] * 3,
        a = frame.points;
      frame.inlet = [a[p], a[p + 1], a[p + 2], a[v] - a[p], a[v + 1] - a[p + 1], a[v + 2] - a[p + 2]];
      for (let i = 0; i < d.paths; i++) {
        if (frame.colors[3 * i] < 0) continue;
        if (quick && i >= t.n && d.r[i] * unit < 420) continue;
        const r = d.r[i] * 0.001 * unit * (f.selected === i ? f.scale : 1);
        const size = Math.sqrt(r * r * 1.1 + (0.24 + 0.078 * Math.min(9, unit)) ** 2);
        const first = offsets[i],
          last = offsets[i + 1] - 1,
          count = last - first;
        const step = quick
          ? Math.max(1, Math.floor(count / Math.max(1, Math.sqrt(spine.length[i] * unit * 0.46))))
          : 1;
        for (let j = first; j < last; j += step) {
          const end = Math.min(last, j + step);
          geometry(frame, i, chains[j], chains[end], size, (j - first) / count, (end - j) / count);
        }
      }
      if (ui.layer !== 'arteries') scatter(frame, t, ui);
      if (quick) {
        frame.ui = ui;
        draft(frame, t, ui, clock, instant);
        ctx.putImageData(frame.buffer, 0, 0);
        return;
      }
      frame.skin.fill(empty);
      if (!quick && !ui.isolate && ui.layer === 'all' && ui.shell !== 0) coat(frame, surface, cam);
      light(frame, t, ui);
      if (frame.mark) movie(frame, ctx, instant);
      else ctx.putImageData(frame.buffer, 0, 0);
    }
    function hits(x, y, r, visit) {
      const { w, h, id, cloud } = frame;
      for (let v = Math.max(0, y - r); v <= Math.min(y + r, h - 1); v++) {
        for (let u = Math.max(0, x - r); u <= Math.min(x + r, w - 1); u++) {
          const k = v * w + u;
          if (id[k]) visit(id[k] - 1, u, v);
          if (cloud[k] >= 0) visit(cloud[k], u, v);
        }
      }
    }
    return {
      draw,
      hits,
      play(instant) {
        if (frame.quick && lastClock) {
          draft(frame, t, frame.ui, lastClock, instant);
          ctx.putImageData(frame.buffer, 0, 0);
        } else movie(frame, ctx, instant);
      },
      dispose() {
        canvas.width = canvas.height = 1;
      },
    };
  }
  S.KidneyRaster = Object.freeze({ create });
})(globalThis.HWMStudio);
