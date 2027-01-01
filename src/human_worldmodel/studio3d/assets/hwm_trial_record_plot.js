/* Small SVG charts. Recorded visits are discrete. Only drug curves
 * evaluate a continuous clock. All chart values also appear as text. */
(function (S) {
  'use strict';
  const { min, max, round, floor, ceil } = Math;
  const { num, signed } = S.TrialCharts;
  const mint = '#68ebcf',
    blue = '#88bcff',
    peach = '#ffc586',
    lilac = '#bea6ff',
    muted = '#9fbeca';
  const f = (v) => +v.toFixed(2);
  const d = (p) => p.map(([x, y], i) => (i ? 'L' : 'M') + f(x) + ' ' + f(y)).join('');
  const stroke = (pts, color, width = 1, attr = '') =>
    `<path d="${d(pts)}" fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round" stroke-width="${width}" ${attr}/>`;
  const label = (x, y, text, color = muted, anchor = 'middle', size = 12, extra = '') =>
    `<text fill="${color}" text-anchor="${anchor}" x="${f(x)}" y="${f(y)}" font-size="${size}" ${extra}>${text}</text>`;
  const dot = (x, y, color, r = 4) =>
    `<circle cx="${f(x)}" cy="${f(y)}" fill="${color}" stroke="#0a1b2b" stroke-width="2" r="${r}" />`;
  const wrap = (w, h, body) => `<svg viewBox="0 0 ${w} ${h}" width="100%" aria-hidden="true">${body}</svg>`;
  const dash = 'stroke-dasharray="4 5"';
  function grid(x0, x1, y, lo, hi, places) {
    let g = '';
    for (let j = 0; j <= 3; j++) {
      const v = lo + ((hi - lo) * j) / 3;
      g +=
        stroke(
          [
            [x0, y(v)],
            [x1, y(v)],
          ],
          '#274455',
        ) + label(x0 - 7, y(v) + 4, num(v, places), muted, 'end', 11);
    }
    return g;
  }
  function timeline(t, width, h, at) {
    const w = max(281, round(width)),
      H = w < 380 ? 174 : 185;
    const x0 = 38,
      x1 = w - 17,
      x = (i) => x0 + 15 + ((x1 - x0 - 48) * i) / 2;
    const points = [h.start, h.mid, h.current],
      lo0 = min(h.start, h.entry, h.current, h.mid ?? Infinity),
      hi0 = max(h.start, h.entry, h.current, h.mid ?? 0);
    const gap = max(0.3, ceil(((hi0 - lo0) / 2.3) * 10) / 10);
    const lo = +(floor((lo0 + hi0 - 3 * gap) * 5) / 10).toFixed(2),
      hi = lo + 3 * gap;
    const y = (v) => H - 35 - ((H - 70) * (v - lo)) / (hi - lo);
    const shift = (h.year - 1) * 12;
    let g = grid(x0, x1, y, lo, hi, 1);
    const time = points[1] === null ? 0 : 1;
    g += `<rect x="${x(time)}" y="18" width="${x(2) - x(time) + 12}" height="${H - 44}" fill="${mint}" opacity=".026" rx="7"/>`;
    if (h.mid !== null) {
      g +=
        stroke(
          [
            [x(0), y(h.start)],
            [x(2), y(h.entry)],
          ],
          lilac,
          1.7,
          dash,
        ) + dot(x(2), y(h.entry), lilac, 4.2);
      g +=
        stroke(
          [
            [x(0), y(h.start)],
            [x(1), y(h.mid)],
          ],
          blue,
          2.5,
        ) +
        stroke(
          [
            [x(1), y(h.mid)],
            [x(2), y(h.current)],
          ],
          mint,
          2.7,
          dash,
        );
    } else
      g += stroke(
        [
          [x(0), y(h.start)],
          [x(2), y(h.current)],
        ],
        mint,
        2.5,
        dash,
      );
    for (let i = 0; i < 3; i++) {
      const v = points[i],
        cx = x(i),
        color = i === 2 ? mint : blue;
      const txt = t(shift + 6 * i + '개월', 'M' + (shift + 6 * i));
      if (i === at)
        g += stroke(
          [
            [cx, 18],
            [cx, H - 26],
          ],
          color,
          1,
          'opacity=".55" stroke-dasharray="2 3"',
        );
      g += label(cx, H - 9, txt, i === at ? '#ecffff' : muted);
      if (v === null) {
        g += label(cx, H / 2, t('미입력', 'Missing'));
        continue;
      }
      if (i === at) g += `<circle cx="${cx}" cy="${y(v)}" r="11" fill="${color}" opacity=".2"/>`;
      const pos = i === 2 && h.entry > v && h.entry - v < gap * 0.8 ? y(v) + 22 : y(v) - 14;
      g +=
        dot(cx, y(v), color, 6) +
        label(
          cx,
          pos,
          num(v, 2),
          color,
          'middle',
          14,
          'font-weight="700" stroke="#0b2030" stroke-width="5" paint-order="stroke"',
        );
    }
    return wrap(w, H, g);
  }
  function trace(t, width, pts, total, at, mark, id) {
    const h = 168,
      w = max(276, round(width)),
      x0 = 46,
      x1 = w - 10;
    const x = (u) => x0 + ((x1 - x0) * u) / total;
    const pk = id === 'pk',
      color = pk ? peach : mint;
    let lo = pk ? 0 : floor((min(...pts.map((p) => p[1])) - 0.055) * 10) / 10;
    let hi = pk
      ? ceil(max(...pts.map((p) => p[1])) / 30) * 30
      : ceil((max(...pts.map((p) => p[1])) + 0.055) * 10) / 10;
    const y = (v) => h - 27 - ((h - 49) * (v - lo)) / (hi - lo);
    const xy = pts.map(([i, p]) => [x(i), y(p)]);
    const gradient = 'vp-rv-grad-' + id;
    let g = `<defs><linearGradient id="${gradient}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".23"/><stop offset="1" stop-color="${color}" stop-opacity=".015"/></linearGradient></defs>`;
    g += grid(x0, x1, y, lo, hi, pk ? 0 : 2);
    g += `<path d="${d(xy)}L${f(x1)} ${h - 27}H${x0}Z" fill="url(#${gradient})"/>`;
    g += stroke(xy, color, 2.6);
    for (const m of [0, 1, 2, 3, 4]) {
      const u = (m * total) / 4;
      const txt = pk ? u + 'h' : t(u / 7 + '주', u / 7 + 'w');
      g += label(x(u), h - 7, txt, muted, m === 4 ? 'end' : 'middle', 11.5);
    }
    g +=
      stroke(
        [
          [x(at), 14],
          [x(at), h - 26],
        ],
        color,
        1.4,
        dash,
      ) + dot(x(at), y(mark), color, 5.8);
    return wrap(w, h, g);
  }
  function interval(t, width, rows) {
    const w = max(253, round(width)),
      h = rows.length * 53 + 36;
    const range = max(
      0.25,
      ceil(max(...rows.flatMap((v) => (v.row ? [Math.abs(v.row.low), Math.abs(v.row.high)] : []))) * 10) / 10,
    );
    const x = (v) => w / 2 + ((w - 52) * v) / (2 * range);
    let g = stroke(
      [
        [x(0), 7],
        [x(0), h - 24],
      ],
      muted,
      1,
      dash,
    );
    for (let i = 0; i < rows.length; i++) {
      const { row, title } = rows[i],
        y = i * 53 + 34;
      const c = !row ? muted : row.diff <= 0 ? mint : peach;
      g += label(7, y - 15, title, '#d9ecf3', 'start', 12, 'font-weight="620"');
      g += label(w - 6, y - 15, row ? signed(row.diff, 3) : t('자료 부족', 'Small cell'), c, 'end', 12.5);
      if (!row) continue;
      g += stroke(
        [
          [x(row.low), y],
          [x(row.high), y],
        ],
        c,
        3,
      );
      for (const v of [row.low, row.high])
        g += stroke(
          [
            [x(v), y - 4],
            [x(v), y + 4],
          ],
          c,
          1.5,
        );
      g += dot(x(row.diff), y, c, 6.3);
    }
    for (const z of [-range, 0, range]) g += label(x(z), h - 8, signed(z, 1), muted, 'middle', 11);
    return wrap(w, h, g);
  }
  function pilot(t, width, p) {
    const w = max(272, round(width)),
      h = 177,
      x0 = 50,
      x1 = w - 15;
    const x = (m) => x0 + ((x1 - x0) * (m - 1)) / (p.n - 2);
    const loss = (m) => Math.sqrt(p.variance * (1 + 1 / m));
    const lo = min(loss(p.n - 1), p.rmse) * 0.93,
      hi = max(loss(1), p.rmse) * 1.065;
    const y = (v) => h - 30 - ((h - 46) * (v - lo)) / (hi - lo);
    let g = grid(x0, x1, y, lo, hi, p.rmse > 10 ? 1 : 2);
    g += stroke(
      [
        [x0, y(p.rmse)],
        [x1, y(p.rmse)],
      ],
      lilac,
      2.1,
      dash,
    );
    g += stroke(
      Array.from({ length: p.n - 1 }, (_, i) => [x(i + 1), y(loss(i + 1))]),
      mint,
      2.7,
    );
    g +=
      stroke(
        [
          [x(p.m), y(p.expected)],
          [x(p.m), h - 29],
        ],
        muted,
        1,
        dash,
      ) + dot(x(p.m), y(p.expected), mint, 5.8);
    for (const m of [1, 8, 16, 24, 32, p.n - 1]) g += label(x(m), h - 9, String(m), muted);
    return wrap(w, h, g);
  }
  S.TrialRecordPlot = Object.freeze({ timeline, trace, interval, pilot });
})(globalThis.HWMStudio);
