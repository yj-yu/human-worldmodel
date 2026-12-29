/* Native movement maps. The context surface is the intersection of all
 * available masks. A separate maximum projection preserves voxel IDs. */
(function (S) {
  'use strict';
  const M = S.MotorMaps,
    C = S.NeuroCast,
    { g, clamp, index, mm, ijk } = M,
    TAU = Math.PI * 2;
  const rgb = M.colors.map((s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)));
  const plane = g.shape[0] * g.shape[1];
  function heat(list, z) {
    const u = clamp((z - 100) / 540, 0, 1);
    return list.map((c) => Math.round(c * (0.62 + 0.49 * Math.sqrt(u)) + (255 - c) * u * u * 0.7));
  }
  const palette = rgb.map((c) => Array.from({ length: 801 }, (_, i) => heat(c, i)));
  function axes(ctx, f) {
    const r = 23,
      ox = 44,
      oy = f.height - 43;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 11px system-ui';
    const triad = ['R', 'A', 'S'],
      inverse = ['L', 'P', 'I'],
      placed = [],
      cols = ['#ff9da8', '#6deac8', '#9bbfff'];
    // Draw the longest projected axes first. Reverse a shorter arrow and
    // its label together when two positive directions would coincide.
    for (const i of [0, 1, 2].sort(
      (a, b) => Math.hypot(f.right[b], f.up[b]) - Math.hypot(f.right[a], f.up[a]),
    )) {
      const l = Math.hypot(f.right[i], f.up[i]);
      if (l < 0.31) continue;
      const scale = (0.48 + 0.52 * l) / l;
      let dx = f.right[i] * scale,
        dy = -f.up[i] * scale;
      const close = () => placed.some(([x, y]) => Math.hypot(x - dx, y - dy) * (r + 10) < 16);
      const flip = close();
      if (flip) {
        dx = -dx;
        dy = -dy;
      }
      if (close()) continue;
      placed.push([dx, dy]);
      ctx.strokeStyle = ctx.fillStyle = cols[i];
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox + dx * r, oy + dy * r);
      ctx.stroke();
      ctx.fillText(flip ? inverse[i] : triad[i], ox + dx * (r + 10), oy + dy * (r + 10));
    }
    ctx.restore();
  }
  function marker(ctx, x, y, color, r, selected) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.shadowColor = '#020718';
    ctx.shadowBlur = 4;
    if (selected) {
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(0, r + 2);
        ctx.lineTo(0, r + 8);
        ctx.stroke();
        ctx.rotate(TAU / 4);
      }
    }
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
  function label(ctx, x, y, text, align = 'center', fill = '#bed9e3') {
    ctx.font = '600 11px system-ui';
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = fill;
    ctx.shadowColor = '#031321';
    ctx.shadowBlur = 3;
    ctx.fillText(text, x, y);
    ctx.shadowBlur = 0;
  }
  // Each sample contributes a 1.5 mm cell footprint. The highest median
  // intersecting a pixel owns it. Resolve ties by distance to the cell
  // centre. This deterministic rule is also used by the pick buffer.
  function project(data, f, s, pixels, ids, peaks, distances) {
    const { width: w, height: h, scale, right: R, up: U, center: O } = f;
    const radius = Math.max(0.92, 0.95 * scale),
      r2 = radius * radius;
    ids.fill(-1);
    peaks.fill(0);
    const active = M.active(s);
    for (const task of active) {
      const q = data.tasks[task],
        xyz = q.xyz;
      for (let i = 0, k = 0; i < q.ids.length; i++, k += 3) {
        const id = q.ids[i],
          z = q.value[id];
        if (z < s.threshold) continue;
        const a = xyz[k] - O[0],
          b = xyz[k + 1] - O[1],
          c = xyz[k + 2] - O[2];
        const cx = f.x + scale * (a * R[0] + b * R[1] + c * R[2]) - 0.5;
        const cy = f.y - scale * (a * U[0] + b * U[1] + c * U[2]) - 0.5;
        const L = Math.max(0, Math.ceil(cx - radius)),
          T = Math.max(0, Math.ceil(cy - radius)),
          E = Math.min(w - 1, cx + radius),
          B = Math.min(h - 1, cy + radius);
        const tone = palette[task][Math.min(800, z)];
        for (let y = T; y <= B; y++) {
          const dy = y - cy;
          for (let x = L, n = y * w + L; x <= E; x++, n++) {
            const dx = x - cx,
              d = dx * dx + dy * dy;
            if (d > r2 || peaks[n] > z || (peaks[n] === z && distances[n] <= d)) continue;
            peaks[n] = z;
            ids[n] = id;
            distances[n] = d;
            const light = 1.055 - (0.32 * d) / r2;
            pixels[n * 4] = tone[0] * light;
            pixels[n * 4 + 1] = tone[1] * light;
            pixels[n * 4 + 2] = tone[2] * light;
            pixels[n * 4 + 3] = Math.min(255, 110 + 370 * (1 - d / r2));
          }
        }
      }
    }
  }
  function tint(dst, depth, w, h, reference) {
    // Ice-blue light separates the coverage hull from movement colours.
    for (let y = 0, n = 0; y < h; y++)
      for (let x = 0; x < w; x++, n++) {
        if (!dst[n * 4 + 3]) continue;
        const z = depth[n];
        const diff = Math.max(
          x ? Math.abs(depth[n - 1] - z) : 0,
          y ? Math.abs(depth[n - w] - z) : 0,
          x + 1 < w ? Math.abs(depth[n + 1] - z) : 0,
          y + 1 < h ? Math.abs(depth[n + w] - z) : 0,
        );
        const edge = Math.min(1, diff * 0.16);
        const L = dst[n * 4 + 1] * 0.55 + dst[n * 4 + 2] * 0.36 + dst[n * 4] * 0.09;
        if (reference) {
          // Quiet neutral blue-grey so the warm and green projections remain distinct.
          const k = Math.max(0, L - 36);
          dst[n * 4] = 14 + k * 0.79 + edge * 6;
          dst[n * 4 + 1] = 25 + k * 0.91 + edge * 11;
          dst[n * 4 + 2] = 40 + k + edge * 17;
          dst[n * 4 + 3] = 239;
          continue;
        }
        dst[n * 4] = 12 + L * 0.37 + edge * 57;
        dst[n * 4 + 1] = 43 + L * 0.59 + edge * 74;
        dst[n * 4 + 2] = 68 + L * 0.68 + edge * 62;
        dst[n * 4 + 3] = 130 + L * 0.31 + edge * 51;
      }
  }
  function canvas() {
    const c = document.createElement('canvas');
    return c.getContext('2d');
  }
  function resize(ctx, w, h) {
    if (ctx.canvas.width !== w) ctx.canvas.width = w;
    if (ctx.canvas.height !== h) ctx.canvas.height = h;
  }
  function dims(ctx, fast = false, maximum = 1520000, print) {
    const e = ctx.canvas,
      r = print || e.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) return null;
    const k = print
      ? print.ratio
      : Math.min(
          fast ? 0.84 : Math.max(1.55, Math.min(2.5, devicePixelRatio || 1)),
          Math.sqrt((fast ? 250000 : maximum) / (r.width * r.height)),
        );
    const w = Math.max(1, Math.round(r.width * k)),
      h = Math.max(1, Math.round(r.height * k));
    resize(ctx, w, h);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return [w, h];
  }
  const setup = (w, h, s) =>
    C.frame(w, h, {
      yaw: s.yaw,
      pitch: s.pitch,
      axis: 2,
      point: mm(s.point),
      zoom: s.zoom,
      center: [0, -16, 6],
      panX: s.panX,
      panY: s.panY,
    });
  function scene(points = project) {
    const hull = canvas(),
      light = canvas(),
      raster = C.raster();
    let geometry = '',
      levels = '',
      depth,
      f,
      ids,
      peaks,
      distances,
      image;
    function paint(ctx, data, s, shape, fast, print) {
      const dims3 = dims(ctx, fast, 1520000, print);
      if (!dims3) return;
      const [w, h] = dims3;
      f = setup(w, h, s);
      const key = [w, h, s.yaw, s.pitch, s.panX, s.panY, s.zoom, s.background, shape?.step || 0].join('/');
      if (geometry !== key) {
        geometry = key;
        resize(hull, w, h);
        if (!ids || ids.length !== w * h || image.width !== w) {
          ids = new Int32Array(w * h);
          peaks = new Uint16Array(w * h);
          distances = new Float32Array(w * h);
          image = hull.createImageData(w, h);
        }
        depth = null;
        hull.clearRect(0, 0, w, h);
        if (shape) {
          depth = raster.draw(null, shape, f, image.data);
          tint(image.data, depth, w, h, s.background === 'reference');
          hull.putImageData(image, 0, 0);
        }
      }
      const values = [key, s.task, s.pair, s.threshold, s.fieldKey].join('/');
      if (values !== levels) {
        levels = values;
        resize(light, w, h);
        image.data.fill(0);
        points(data, f, s, image.data, ids, peaks, distances);
        light.putImageData(image, 0, 0);
      }
      if (s.background !== 'off') ctx.drawImage(hull.canvas, 0, 0);
      if (!fast && 'filter' in ctx) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.filter = 'blur(' + Math.min(18, 4 * f.scale) + 'px)';
        ctx.globalAlpha = 0.68;
        ctx.drawImage(light.canvas, 0, 0);
        ctx.restore();
      }
      ctx.drawImage(light.canvas, 0, 0);
      const k = print?.ratio || w / ctx.canvas.clientWidth;
      ctx.save();
      ctx.scale(k, k);
      if (w / k > 210 && h / k > 190) axes(ctx, { ...f, height: h / k });
      const [x, y] = f.project(mm(s.point));
      if (s.highlight !== false) marker(ctx, x / k, y / k, '#eafcff', 8, true);
      ctx.restore();
    }
    function pick(u, v, s) {
      if (!f || u < 0 || u >= 1 || v < 0 || v >= 1) return null;
      const x = Math.floor(u * f.width),
        y = Math.floor(v * f.height),
        n = y * f.width + x;
      if (ids[n] !== -1) return ijk(ids[n]);
      if (s.background === 'off' || !depth || !Number.isFinite(depth[n])) return null;
      const p = f.at(x + 0.5, y + 0.5, depth[n]);
      return M.snap(p.map((a, i) => (a - g.origin[i]) / g.spacing));
    }
    return { paint, pick };
  }
  const domains = [
    [1, 2, 'A', 'P', 'S', 'I'],
    [0, 2, 'L', 'R', 'S', 'I'],
    [0, 1, 'L', 'R', 'A', 'P'],
  ];
  // The T1 template is only a locator in the same millimetre axes. Sample
  // its own 1 mm lattice at the exact plane, interpolating *only* T1 between
  // planes. Nearest-neighbour statistics and their eligibility never depend
  // on this reference or its mask, even beyond the border of the template.
  function locator(ctx, data, i, mmPlane, x, y, unit) {
    const T = S.NeuroMRI,
      [across, up] = domains[i];
    if (!data || mmPlane < T.origin[i] || mmPlane > T.last[i]) return;
    const lo = T.sections(data, i, Math.floor(mmPlane)),
      other = mmPlane % 1 ? T.sections(data, i, Math.ceil(mmPlane)) : lo;
    const a = canvas();
    resize(a, lo.width, lo.height);
    const image = a.createImageData(lo.width, lo.height);
    for (let k = 0, n = 0; k < lo.data.length; k++, n += 4) {
      const t = (lo.data[k] + other.data[k]) / 2;
      if (!t) continue;
      const l = Math.max(0, t - 63) * 1.15;
      image.data[n] = 20 + 0.82 * l;
      image.data[n + 1] = 34 + 0.94 * l;
      image.data[n + 2] = 45 + l;
      image.data[n + 3] = 246;
    }
    a.putImageData(image, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const left = i === 0 ? T.last[across] + 0.5 : T.origin[across] - 0.5;
    ctx.drawImage(a.canvas, x(left), y(T.last[up] + 0.5), lo.width * unit, lo.height * unit);
  }
  // Union of the two physical fields of view, measured to cell edges.
  // All modes use the same layout, including when no T1 is displayed.
  const lower = g.origin.map((o, i) => Math.min(o - g.spacing / 2, S.NeuroMRI.origin[i] - 0.5));
  const upper = g.origin.map((o, i) =>
    Math.max(o + (g.shape[i] - 0.5) * g.spacing, S.NeuroMRI.last[i] + 0.5),
  );
  function layout(i, w, h) {
    const [across, up] = domains[i];
    const unit = Math.max(
      0.04,
      Math.min((w - 21) / (upper[across] - lower[across]), (h - 27) / (upper[up] - lower[up])),
    );
    const x = (a) => w / 2 + (i === 0 ? -unit : unit) * (a - (upper[across] + lower[across]) / 2);
    const y = (a) => h / 2 - unit * (a - (upper[up] + lower[up]) / 2);
    const delta = unit * g.spacing;
    const x0 = x(g.origin[across] + (i === 0 ? g.shape[across] - 0.5 : -0.5) * g.spacing);
    const y0 = y(g.origin[up] + (g.shape[up] - 0.5) * g.spacing);
    return { unit, x, y, x0, y0, delta };
  }
  function section(ctx, data, s, i, print) {
    const resolution = dims(ctx, false, 800000, print);
    if (!resolution) return null;
    const [W, H] = resolution,
      ratio = print?.ratio || W / ctx.canvas.clientWidth;
    const w = W / ratio,
      h = H / ratio;
    const [ax, bx, L, R, T, B] = domains[i],
      nx = g.shape[ax],
      ny = g.shape[bx];
    const { delta, x0, y0, unit, x: axisX, y: axisY } = layout(i, w, h);
    const a = canvas();
    resize(a, nx, ny);
    const image = a.createImageData(nx, ny);
    const stride = [1, g.shape[0], plane],
      dy = stride[bx],
      dx = i === 0 ? -stride[ax] : stride[ax];
    const tasks = M.active(s);
    let offset = s.point[i] * stride[i] + dy * (ny - 1) + (i === 0 ? -dx * (nx - 1) : 0);
    for (let j = 0, n = 0; j < ny; j++, offset -= dy) {
      for (let x = 0, id = offset; x < nx; x++, id += dx, n += 4) {
        const support = data.coverage[id];
        if (!support) continue;
        let z = 0,
          owner = -1;
        for (const t of tasks) {
          const q = data.tasks[t].value[id];
          if (q > z) {
            z = q;
            owner = t;
          }
        }
        if (z >= s.threshold) {
          const rgb = palette[owner][Math.min(z, 800)];
          image.data.set(rgb, n);
          image.data[n + 3] = 255;
        } else if (s.background === 'shell') {
          const rim = support === 12 ? 1 : (0.47 * support) / 12;
          image.data[n] = 64 * rim;
          image.data[n + 1] = 106 * rim;
          image.data[n + 2] = 137 * rim;
          image.data[n + 3] = Math.min(230, 120 + support * 10);
        }
      }
    }
    a.putImageData(image, 0, 0);
    ctx.save();
    ctx.scale(ratio, ratio);
    if (s.background === 'reference') locator(ctx, data.t1, i, mm(s.point)[i], axisX, axisY, unit);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(a.canvas, x0, y0, nx * delta, ny * delta);
    const x = x0 + (i === 0 ? nx - s.point[ax] - 0.5 : s.point[ax] + 0.5) * delta;
    const y = y0 + (ny - s.point[bx] - 0.5) * delta;
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x, y - 4);
    ctx.moveTo(x, y + 4);
    ctx.lineTo(x, y0 + ny * delta);
    ctx.moveTo(x0, y);
    ctx.lineTo(x - 4, y);
    ctx.moveTo(x + 4, y);
    ctx.lineTo(x0 + nx * delta, y);
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = '#c8f6ffe0';
    ctx.stroke();
    if (delta >= 3) marker(ctx, x, y, '#fcffff', Math.max(4, delta * 0.8), false);
    label(ctx, 8, h / 2, L, 'left');
    label(ctx, w - 8, h / 2, R, 'right');
    label(ctx, w / 2, 11, T);
    label(ctx, w / 2, h - 9, B);
    ctx.restore();
    return (u, v) => {
      const a = Math.floor((u * w - x0) / delta),
        b = Math.floor((v * h - y0) / delta);
      if (a < 0 || b < 0 || a >= nx || b >= ny) return null;
      const p = s.point.slice();
      p[ax] = i === 0 ? nx - 1 - a : a;
      p[bx] = ny - 1 - b;
      return p;
    };
  }
  S.MotorRender = Object.freeze({ scene, section, domains, project, setup, layout });
})(globalThis.HWMStudio);
