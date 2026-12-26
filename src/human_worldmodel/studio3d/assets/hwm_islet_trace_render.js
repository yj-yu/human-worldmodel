/* A transverse section and a curved reformat at the same physical cursor.
 * Every pixel is resampled from the source grid, never from a 3D projection.
 * The strip has equal µm scales along arc distance and transverse offset. */
(function (S) {
  'use strict';
  const T = S.IsletTrace,
    R = S.IsletSectionsRender;
  const aqua = '#80fff0',
    gold = '#ffce87',
    lilac = '#d1c4ff';
  function layout(size, width, length) {
    const gap = Math.max(4, size * 0.012),
      side = ((size - gap) / 4) * 3 + gap / 2;
    const small = (side - 2 * gap) / 3;
    const cross = { x: 0, y: 0, w: side, h: side };
    const bands = [0, 1, 2].map((i) => ({ x: size - small, y: i * (small + gap), w: small, h: small }));
    const extent = Math.min(width, Math.max(9, length * 0.305));
    const scale = Math.min(size / length, (size * 0.305) / extent);
    const h = extent * scale,
      w = length * scale;
    const strip = { x: (size - w) * 0.5, y: side + gap + (size * 0.305 - h) * 0.5, w, h };
    const hit = (p, x, y) => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h;
    function which(x, y) {
      if (hit(cross, x, y)) return 'cross';
      if (hit(strip, x, y)) return 'strip';
      return bands.findIndex((b) => hit(b, x, y));
    }
    const clamp = (x) => Math.min(1, Math.max(0, x));
    function pick(name, x, y) {
      if (name === 'cross') return { x: width * (clamp(x / side) - 0.5), y: width * (clamp(y / side) - 0.5) };
      if (name === 'strip')
        return { d: length * clamp((x - strip.x) / w), x: extent * (clamp((y - strip.y) / h) - 0.5), y: 0 };
      return null;
    }
    return {
      cross,
      bands,
      strip,
      which,
      pick,
      width,
      length,
      extent,
      scale,
      size,
      height: side + gap + size * 0.305,
      gap,
    };
  }

  // Cache the resampled field independently of the palette, guides and
  // pointer position. Moving along the curve only changes the cross section.
  function field(w, h) {
    const data = new Float32Array(w * h * 4);
    function row(i, f, u, v, reader) {
      const p = f.center,
        a = f.u,
        b = f.v;
      if (
        !reader.sample(
          p[0] + a[0] * u + b[0] * v,
          p[1] + a[1] * u + b[1] * v,
          p[2] + a[2] * u + b[2] * v,
          out,
        )
      ) {
        data[i] = -1;
        return;
      }
      for (let j = 0; j < 4; j++) data[i + j] = out[j];
    }
    const out = [];
    function transverse(frame, width, reader) {
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++)
          row(4 * (y * w + x), frame, width * ((x + 0.5) / w - 0.5), width * ((y + 0.5) / h - 0.5), reader);
    }
    function longitudinal(line, angle, extent, reader, continuous = false) {
      for (let x = 0; x < w; x++) {
        const frame = T.frame(line, (line.length * (x + 0.5)) / w, angle, continuous);
        for (let y = 0; y < h; y++) row(4 * (y * w + x), frame, extent * ((y + 0.5) / h - 0.5), 0, reader);
      }
    }
    return { w, h, transverse, longitudinal, data };
  }
  function layer(cols, rows) {
    const buf = document.createElement('canvas');
    buf.width = cols;
    buf.height = rows;
    const ctx = buf.getContext('2d', { alpha: false });
    const image = ctx.createImageData(cols, rows);
    function tint(grid, lut) {
      const x = image.data;
      const [a, b, c, d] = lut;
      for (let i = 0; i < grid.data.length; i += 4) {
        if (grid.data[i] < 0) {
          // Diagonal hatching marks the unmeasured area outside the field.
          const h = (((i / 4) % cols) + Math.floor(i / 4 / cols)) % 12 < 3 ? 18 : 0;
          x[i] = 12 + h;
          x[i + 1] = 25 + h;
          x[i + 2] = 39 + h;
          x[i + 3] = 255;
          continue;
        }
        const r = 3 * Math.round(grid.data[i]),
          g = 3 * Math.round(grid.data[i + 1]),
          b0 = 3 * Math.round(grid.data[i + 2]),
          z = 3 * grid.data[i + 3];
        const red = a[r] + b[g] + c[b0] + d[z],
          green = a[r + 1] + b[g + 1] + c[b0 + 1] + d[z + 1],
          blue = a[r + 2] + b[g + 2] + c[b0 + 2] + d[z + 2];
        const scale = 1 / Math.sqrt(1 + (Math.max(red, green, blue) / 240) ** 2);
        x[i] = 3 + red * scale;
        x[i + 1] = 9 + green * scale;
        x[i + 2] = 15 + blue * scale;
        x[i + 3] = 255;
      }
      ctx.putImageData(image, 0, 0);
    }
    return { buf, tint };
  }
  function penAt(canvas, w, h) {
    const scale = Math.min(globalThis.devicePixelRatio || 1, 2);
    const x = Math.round(scale * w),
      y = Math.round(scale * h);
    if (canvas.width !== x || canvas.height !== y) {
      canvas.width = x;
      canvas.height = y;
    }
    const c = canvas.getContext('2d');
    c.setTransform(x / w, 0, 0, y / h, 0, 0);
    c.clearRect(0, 0, w, h);
    return c;
  }
  function stroke(c, pts, color, width = 1, dash = []) {
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.lineWidth = width;
    c.strokeStyle = color;
    c.setLineDash(dash);
    c.stroke();
    c.setLineDash([]);
  }
  function ring(c, x, y, r, color, width = 1) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  function badge(c, label, x, y, color = '#ecf7ff', right = false) {
    const size = c.measureText(label).width;
    if (right) x -= size + 10;
    c.fillStyle = '#06111dea';
    c.fillRect(x, y, size + 10, 18);
    c.fillStyle = color;
    c.fillText(label, x + 5, y + 13);
  }
  function renderer(canvas, t) {
    let images, raw, crossKey, stripKey, tone, strip, top, base;
    function draw(g, data, channels, gain, show) {
      const { f, line, x, y, reader } = data,
        { size, width, cross: p, bands, extent, strip: b, scale } = g;
      const c = penAt(canvas, g.size, g.height);
      c.fillStyle = '#071520';
      c.fillRect(0, 0, g.size, g.height);
      c.font = (size < 370 ? '600 10px ' : '600 12px ') + 'system-ui,sans-serif';
      const n = Math.ceil(Math.min(321, Math.max(96, width * 3.8)));
      const m = Math.ceil(Math.min(641, Math.max(80, line.length * 3.8)));
      const h = Math.ceil(Math.max(40, extent * 3.8));
      if (!images || n !== raw.w || reader !== base) {
        raw = field(n, n);
        images = Array.from({ length: 4 }, () => layer(n, n));
        base = reader;
        crossKey = stripKey = null;
      }
      const color = channels.join('') + '/' + gain;
      const key = [line.path, f.angle, width, f.continuous].join('/');
      const sample = key + '/' + f.d;
      if (crossKey !== sample) raw.transverse(f, width, reader);
      if (crossKey !== sample || color !== tone) {
        images[0].tint(raw, R.colorTable(channels, gain));
        images.slice(1).forEach((a, i) =>
          a.tint(
            raw,
            R.colorTable(
              channels.map((_, j) => i === j),
              gain,
            ),
          ),
        );
      }
      if (stripKey !== key) {
        if (!strip || strip.w !== m || strip.h !== h) {
          strip = field(m, h);
          top = layer(m, h);
        }
        strip.longitudinal(line, f.angle, extent, reader, f.continuous);
      }
      if (stripKey !== key || color !== tone) top.tint(strip, R.colorTable(channels, gain));
      stripKey = key;
      crossKey = sample;
      tone = color;
      const pane = (box, layer) => {
        const { x, y, w, h } = box;
        c.drawImage(layer.buf, x, y, w, h);
        c.strokeStyle = '#48627695';
        c.lineWidth = 1;
        c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      };
      const cursor = (cx, cy, r) => {
        ring(c, cx, cy, r, '#071420df', 3);
        ring(c, cx, cy, r, '#fff', 1.1);
      };
      pane(p, images[0]);
      const mid = p.w * 0.5,
        unit = p.w / width;
      const a = mid + x * unit,
        d = mid + y * unit;
      if (show) {
        c.setLineDash([4, 4]);
        ring(c, mid, mid, f.diameter * 0.5 * unit, lilac, 1.2);
        c.setLineDash([]);
        stroke(
          c,
          [
            [0, mid],
            [p.w, mid],
          ],
          '#c6fff78a',
          1,
        );
        stroke(
          c,
          [
            [mid, 0],
            [mid, p.w],
          ],
          '#ffdb9390',
          1,
          [2, 5],
        );
        badge(c, '+U', p.w - 3, mid - 20, aqua, true);
        badge(c, '+V', mid + 3, p.h - 21, gold);
      }
      cursor(a, d, size < 370 ? 4 : 6);
      badge(
        c,
        (f.continuous ? t('연속 회전', 'Continuous') : t('구간 직각', 'Per segment')) + ' · ' + f.angle + '°',
        5,
        5,
      );
      const ruler = width >= 80 ? 20 : width >= 36 ? 10 : 5;
      c.fillStyle = '#05131fdf';
      c.fillRect(6, p.w - 33, ruler * unit + 16, 28);
      const ry = p.w - 11;
      stroke(
        c,
        [
          [14, ry - 4],
          [14, ry],
          [14 + unit * ruler, ry],
          [14 + unit * ruler, ry - 4],
        ],
        '#defff8',
        1.15,
      );
      c.fillStyle = '#e4f7ff';
      c.fillText(ruler + ' µm', 14, ry - 7);
      const names = [t('콜라겐 IV', 'COL IV'), t('글루카곤', 'GCG'), t('액틴', 'Actin')];
      bands.forEach((q, i) => {
        pane(q, images[i + 1]);
        cursor(q.x + q.w * (0.5 + x / width), q.y + q.h * (0.5 + y / width), 3);
        badge(c, names[i], q.x + 2, q.y + 2, R.colors[i]);
        if (channels[i])
          stroke(
            c,
            [
              [q.x + 0.5, q.y + q.h - 1],
              [q.x + q.w - 0.5, q.y + q.h - 1],
            ],
            R.colors[i],
            1.5,
          );
      });
      pane(b, top);
      const ax = b.x + f.d * scale,
        cy = b.y + b.h * 0.5;
      if (show) {
        // Mark corners where the next cross section changes substantially.
        for (const part of line.parts)
          if (part.angle > 60) {
            const px = b.x + part.start * scale;
            stroke(
              c,
              [
                [px - 2, b.y + 1],
                [px, b.y + 4],
                [px + 2, b.y + 1],
              ],
              gold,
              1.4,
            );
          }
        stroke(
          c,
          [
            [b.x, cy],
            [b.x + b.w, cy],
          ],
          '#b2edea95',
          1,
          [5, 4],
        );
      }
      stroke(
        c,
        [
          [ax, b.y],
          [ax, b.y + b.h],
        ],
        '#061726b3',
        3,
      );
      stroke(
        c,
        [
          [ax, b.y],
          [ax, b.y + b.h],
        ],
        aqua,
        1.15,
      );
      if (Math.abs(x) <= extent * 0.5 && Math.abs(y) < 1e-8) cursor(ax, cy + x * scale, 4.5);
      const py = p.h + g.gap;
      badge(c, t('경로를 따라', 'Along trace') + ' · ' + f.d.toFixed(1) + ' µm', 4, py + 4, aqua);
      badge(c, line.length.toFixed(1) + ' µm', size - 4, g.height - 22, '#dae8f3', true);
      if (b.w > size * 0.56) {
        const step = [1, 2, 5, 10, 20, 50].find((v) => v * scale >= size * 0.125) ?? 50;
        for (let j = 0; j < line.length; j += step) {
          const u = b.x + j * scale;
          stroke(
            c,
            [
              [u, b.y + b.h - 5],
              [u, b.y + b.h],
            ],
            '#d6e6f4',
            1,
          );
        }
        badge(c, step + ' µm / ' + t('눈금', 'tick'), 4, g.height - 22);
      }
    }
    return { draw };
  }
  // This overlay is a projected guide. The trace order is not a motion
  // or flow animation. Keep all geometry out of the signal texture.
  function outline(canvas, view, data) {
    const c = penAt(canvas, view.width, view.height);
    const { f, line, width, site } = data;
    const size = width / 2;
    const project = (p) => view.point(p).slice(0, 2);
    const local = (a, b) => project(T.point(f, a, b));
    const edge = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
      [-1, -1],
    ].map(([a, b]) => local(a * size, b * size));
    c.beginPath();
    edge.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.fillStyle = '#54ecda28';
    c.fill();
    stroke(c, edge, aqua, 1);
    const trace = line.points.map((p) => project(p.slice(0, 3)));
    c.lineJoin = 'round';
    stroke(c, trace, '#051a25c9', 4.4);
    stroke(c, trace, lilac, 1.8);
    const origin = local(0, 0);
    stroke(c, [origin, local(size, 0)], aqua, 1.6);
    stroke(c, [origin, local(0, size)], gold, 1.6);
    const pos = project(site);
    ring(c, ...pos, 4, '#091520', 3);
    ring(c, ...pos, 4, '#faffff', 1.2);
  }
  function camera(line) {
    const min = [Infinity, Infinity, Infinity],
      max = min.map((x) => -x);
    for (const p of line.points)
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(p[k], min[k]);
        max[k] = Math.max(p[k], max[k]);
      }
    const focus = min.map((x, i) => (x + max[i]) / 2);
    const diameter = Math.hypot(...min.map((x, i) => x - max[i]));
    return { focus, zoom: Math.min(4, 214 / (diameter + 35)) };
  }
  S.IsletTraceRender = Object.freeze({ layout, field, renderer, outline, camera });
})(globalThis.HWMStudio);
