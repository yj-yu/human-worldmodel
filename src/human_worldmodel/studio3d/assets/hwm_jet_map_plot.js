/* Reusable vector chart. A cell sums retained mg, while the cursor
 * always refers to one actual entry minute and one labelled pulse.
 * Axis labels are clocks. Use the same scale on both time axes. */
(function (S) {
  'use strict';
  const ink = '#e8f5ff',
    dim = '#a4bdcd',
    sea = '#76f1da',
    gold = '#ffcf87',
    violet = '#bea6ff';
  const color = [
    [15, 37, 55],
    [20, 60, 82],
    [25, 116, 138],
    [55, 183, 176],
    [157, 216, 157],
    [249, 179, 87],
    [255, 244, 197],
  ];
  const paint = (v) => {
    const a = (color.length - 1) * Math.sqrt(Math.min(1, v)),
      j = Math.min(Math.floor(a), color.length - 2);
    return 'rgb(' + color[j].map((n, i) => Math.round(n + (color[j + 1][i] - n) * (a - j))).join(',') + ')';
  };
  function label(c, text, x, y, hue = dim, align = 'left', size = 12, weight = 550, limit = 1000) {
    c.fillStyle = hue;
    c.font = weight + ' ' + size + 'px system-ui,sans-serif';
    c.textAlign = align;
    c.fillText(text, x, y, limit);
  }
  function line(c, x1, y1, x2, y2, hue, width = 1) {
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.strokeStyle = hue;
    c.lineWidth = width;
    c.stroke();
  }
  function mark(c, x, y, hue, r = 4) {
    c.beginPath();
    c.arc(x, y, r + 3, 0, Math.PI * 2);
    c.fillStyle = '#041019c7';
    c.fill();
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.strokeStyle = hue;
    c.lineWidth = 2;
    c.stroke();
  }
  function base(c, w, h, { book: b, changed, draft, gate, clock, t, frame }) {
    const { c: model, grid: g } = b;
    const tight = h < 208,
      narrow = w < 350;
    const size = tight || narrow ? 10.6 : 12,
      x0 = narrow ? 41 : 49,
      end = w - (narrow ? 16 : 23),
      wide = end - x0;
    const samples = g.count,
      top = tight ? 14 : 25,
      bottom = h - (tight ? 17 : 24);
    const peaks = top + Math.min(101, Math.round(h * (tight ? 0.17 : 0.19))),
      y0 = peaks + (tight ? 5 : 12),
      high = bottom - y0;
    const width = wide / samples,
      height = high / samples;
    const x = (i) => x0 + i * width,
      y = (j) => bottom - j * height;
    const xy = { x0, y0, peaks, end, bottom, width, height };
    const grad = c.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#0d2433');
    grad.addColorStop(1, '#081823');
    c.fillStyle = grad;
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#081823';
    c.fillRect(x0, y0, wide, high);
    c.fillStyle = '#10293b';
    c.beginPath();
    c.moveTo(x0, bottom);
    c.lineTo(x0, y0);
    c.lineTo(end, y0);
    c.fill();
    const dose = changed && gate && draft.percent > 0;
    // Assumptions and units stay explicit even on a narrow screen.
    const legend = (x, y, hue, name, len) => {
      line(c, x, y, x + 11, y, hue, 2.4);
      label(c, name, x + 16, y, hue, 'left', size, 650, len - 16);
    };
    const col = (w - 18) / (dose ? 3 : 2);
    legend(10, top * 0.47, sea, t('혈중 유입', 'Blood entry'), col - 4);
    legend(col + 10, top * 0.47, gold, t('표본에 남음', 'In target'), col - 4);
    if (dose) legend(2 * col + 10, top * 0.47, violet, t('추가 배뇨', 'Extra void'), col - 4);
    let alt;
    if (dose) {
      alt = new Float64Array(samples);
      for (let i = g.first; i < model.n; i++) alt[g.index(i)] += draft.minutes[i];
    }
    // A partially arriving jet can peak beyond the pin. That padding is
    // outside observation. Never draw it as a final zero of systemic input.
    const span = Math.max(0, (frame.pin.t / 60 - g.first) / g.step);
    const n = Math.min(samples, Math.ceil(span));
    const area = (arr, scale, hue, fill, stroke = 1.7) => {
      if (!(scale > 0)) return;
      c.beginPath();
      c.moveTo(x0, peaks - ((peaks - top) * arr[0]) / scale);
      for (let i = 0; i < n; i++)
        c.lineTo(x((i + Math.min(i + 1, span)) / 2), peaks - ((peaks - top) * arr[i]) / scale);
      c.lineTo(x(span), peaks - ((peaks - top) * arr[n - 1]) / scale);
      c.strokeStyle = hue;
      c.lineWidth = stroke;
      c.stroke();
      if (fill) {
        const shade = c.createLinearGradient(0, top, 0, peaks);
        shade.addColorStop(0, hue + '4d');
        shade.addColorStop(1, hue + '07');
        c.lineTo(x(span), peaks);
        c.lineTo(x0, peaks);
        c.fillStyle = shade;
        c.fill();
      }
    };
    const maxC = Math.max(...g.through);
    line(c, x0, peaks, end, peaks, '#3f627a');
    area(g.blood, Math.max(...g.blood), sea, true);
    area(g.through, maxC, gold, true);
    if (dose) {
      c.setLineDash([4, 2]);
      area(alt, maxC, violet, false, 1.8);
      c.setLineDash([]);
    }
    if (!tight) {
      label(c, t('상대', 'Rel.'), x0 - 7, (top + peaks) * 0.5, dim, 'right', size, 550, x0 - 10);
    }
    // Round adjacent edges to the same *device* pixel. This avoids fine
    // dark seams on fractional CSS pixels at any zoom or output scale.
    const matrix = c.getTransform();
    const rx = (q) => Math.round(matrix.a * q) / matrix.a,
      ry = (q) => Math.round(matrix.d * q) / matrix.d;
    for (let j = 0; j < samples; j++) {
      const yy = ry(y(j + 1));
      for (let i = 0; i <= j; i++) {
        const value = g.w[j * samples + i];
        if (!value) continue;
        const xx = rx(x(i));
        c.fillStyle = paint(value / g.maximum);
        c.fillRect(xx, yy, rx(x(i + 1)) - xx, ry(y(j)) - yy);
      }
      const mass = g.arrivals[j];
      if (mass > 0) {
        c.fillStyle = '#72b9c5';
        c.fillRect(end + 2, yy, ((w - end - 6) * mass) / Math.max(...g.arrivals), ry(y(j)) - yy);
      }
    }
    line(c, x0, bottom, end, y0, '#799fbc59');
    const ticks = (pixels, space) => Math.min(samples, Math.max(1, Math.floor(pixels / space)));
    const nx = ticks(wide, narrow ? 62 : 78),
      ny = ticks(high, tight ? 30 : 45);
    for (let i = 0; i <= nx; i++) {
      const k = Math.round((samples * i) / nx),
        xx = x(k);
      line(c, xx, top, xx, peaks, '#cbe4ff18');
      line(c, xx, y0, xx, bottom, '#b5d5f028');
      label(
        c,
        clock(g.begin(k)),
        xx + (i === nx && narrow ? -4 : 0),
        (bottom + h) * 0.5,
        dim,
        'center',
        size,
      );
    }
    for (let i = 0; i <= ny; i++) {
      const k = Math.round((samples * i) / ny),
        yy = y(k);
      line(c, x0, yy, end, yy, '#d5eeff2a');
      label(c, clock(g.begin(k)), x0 - 5, yy, dim, 'right', size);
    }
    const text = t('유입 →', 'Entry →'),
      dest = t('분출 ↑', 'Jet ↑');
    const gap = tight ? 13 : 18;
    if (!tight) {
      const ax = end - 10,
        yy = bottom - (high > 124 ? 62 : 33);
      label(c, dest, ax, yy, ink, 'right', size, 650, wide * 0.36);
      label(c, text, ax, yy + gap, ink, 'right', size, 650, wide * 0.42);
      if (high > 124) {
        const bar = Math.min(130, wide * 0.4);
        for (let i = 0; i < 48; i++) {
          c.fillStyle = paint(i / 47);
          c.fillRect(ax - bar + (i * bar) / 48, bottom - 33, bar / 48 + 0.5, 5);
        }
        label(c, '0', ax - bar, bottom - 15, dim, 'left', size - 1);
        const v = g.maximum * 1e3;
        label(
          c,
          (v < 0.001 && v > 0 ? v.toExponential(1) : v.toFixed(v > 1 ? 1 : 3)) + ' µg',
          ax,
          bottom - 15,
          ink,
          'right',
          size,
          600,
          bar - 10,
        );
      }
    } else label(c, dest + ' · ' + text, end - 3, bottom - 10, dim, 'right', size, 600, wide * 0.53);
    if (!model.mg) {
      label(
        c,
        t('이 시각에 남은 표식이 없습니다', 'No mark retained at this time'),
        x0 + wide * 0.38,
        y0 + high * 0.34,
        ink,
        'center',
        size,
        570,
        wide * 0.72,
      );
    }
    if (gate && draft.percent > 0) {
      const p = (gate.u / 60 - g.first) / g.step;
      if (p > 0 && p < samples) {
        c.setLineDash([4, 4]);
        line(c, x0, y(p), x(p), y(p), violet, 1.5);
        c.setLineDash([]);
      }
    }
    return xy;
  }
  function cursor(c, { book: b, pick }, { x0, y0, bottom, width, height, peaks, end }) {
    if (!pick) return;
    const { grid: g } = b,
      { x: i, y: j } = pick;
    if (i < 0 || i >= g.count) return;
    const x = x0 + (i + 0.5) * width,
      y = bottom - (j + 0.5) * height;
    // The raw minute may precede the chart when the selected jet carries
    // no glucose from the chosen meal. Empty exposures get no false dot.
    line(c, x, peaks, x, bottom, ink + '85', 1.25);
    if (j >= 0 && j < g.count) {
      line(c, x0, y, end, y, ink + '85', 1.25);
      if (pick.joint > 0) mark(c, x, y, ink, 4.1);
    } else line(c, x, peaks - 5, x, peaks + 1, sea, 3);
  }
  function panel(c, w, h, state) {
    c.save();
    c.textBaseline = 'middle';
    const xy = base(c, w, h, state);
    cursor(c, state, xy);
    c.restore();
    return xy;
  }
  function hit({ book: b }, xy, x, y) {
    const { grid: g, c } = b,
      { x0, y0, bottom, width, height, end } = xy;
    if (x < x0 - 5 || x > end + 6 || y > bottom + 9 || y < 0) return null;
    const i = S.JetDraw.clip(Math.floor((x - x0) / width), 0, g.count - 1);
    if (y >= y0) {
      const j = S.JetDraw.clip(Math.floor((bottom - y) / height), 0, g.count - 1);
      const exact = g.point(i, j);
      if (exact) return exact;
    }
    const a = g.begin(i),
      z = Math.min(c.n, g.begin(i + 1));
    if (a >= z) return null;
    const m = S.JetSources.best(y < y0 ? c.input : c.minutes, a, z);
    return { m: m >= 0 ? m : a, j: -1 };
  }

  // Plot the response for a fraction withdrawn, hiding a missing mean
  // when all of the mark has been removed at the endpoint.
  function response(c, w, h, { gate, base, draft, t, resolution }) {
    c.save();
    c.textBaseline = 'middle';
    c.fillStyle = '#081924';
    c.fillRect(0, 0, w, h);
    const col = violet,
      end = gate.at(100),
      vals = Array.from({ length: 51 }, (_, i) => (i === 50 ? end.delta : mix(i / 50)));
    function mix(f) {
      if (base.delta == null) return null;
      if (end.delta == null) return base.delta;
      const a = (1 - f) * base.marked,
        b = f * end.marked;
      return (a * base.delta + b * end.delta) / (a + b);
    }
    const x0 = 44,
      x1 = w - 18,
      y0 = 12,
      y1 = h - 20;
    const scale = Math.max(0.1, ...vals.map((v) => Math.abs(v ?? 0)));
    const lower = Math.min(0, ...vals.map((v) => v ?? 0)) - 0.09 * scale,
      upper = Math.max(0, ...vals.map((v) => v ?? 0)) + 0.09 * scale;
    const x = (p) => x0 + ((x1 - x0) * p) / 100,
      y = (v) => y1 - ((v - lower) * (y1 - y0)) / (upper - lower);
    if (resolution) {
      c.fillStyle = '#ffae5147';
      for (const [l, r] of resolution.windows) c.fillRect(x(l), y0, x(r) - x(l), y1 - y0);
    }
    line(c, x0, y(0), x1, y(0), '#6f879a');
    for (const p of [0, 50, 100]) {
      line(c, x(p), y1, x(p), y0, '#243d52');
      label(c, p + '%', x(p), h - 9, dim, 'center', 10.8);
    }
    const fmt = (v) => (v == null ? '—' : (v > 0 ? '+' : '') + v.toFixed(1));
    let prev;
    for (let i = 0; i < vals.length; i++) {
      if (vals[i] == null) continue;
      const q = [x(i * 2), y(vals[i])];
      if (prev) line(c, ...prev, ...q, col, 2.2);
      prev = q;
    }
    const a = vals[0],
      b = vals.at(-1);
    if (a != null) label(c, fmt(a), x0 - 5, y(a), ink, 'right', 11.2, 550, x0 - 7);
    if (b != null && a != null && Math.abs(y(b) - y(a)) > 15)
      label(c, fmt(b), x0 - 5, y(b), violet, 'right', 11.2, 550, x0 - 7);
    if (gate.crossing != null) {
      const xx = x(gate.crossing);
      c.setLineDash([2, 3]);
      line(c, xx, y1, xx, y0, gold);
      c.setLineDash([]);
      mark(c, xx, y(0), gold, 2.7);
    }
    if (draft.delta != null) {
      const xx = x(draft.percent),
        yy = y(draft.delta);
      line(c, xx, y1, xx, yy, ink + 'a3');
      mark(c, xx, yy, ink, 3.7);
    } else if (a == null) label(c, t('표식량이 0입니다', 'Zero retained mark'), w / 2, h / 2, dim, 'center');
    c.restore();
  }
  S.JetMapPlot = Object.freeze({ panel, hit, response });
})(globalThis.HWMStudio);
