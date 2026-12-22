/* History dots are observed or simulated bin medians. Forecasts only
 * start at +5. Never connect across a missing observation. */
(function (S) {
  'use strict';
  const teal = '#72f3cc',
    orange = '#ffb779',
    gray = '#bbcee0',
    blue = '#8fc9ff';
  const round = (x) => Number(x.toFixed(2));
  const sign = (n) => (n > 0 ? '+' + n : String(n).replace('-', '−'));
  function point(v, f, offset) {
    if (!f) return null;
    const end = v.clock + offset;
    return f.points[(end - f.at) / 5 - 1] ?? null;
  }
  function history(v, offset, key) {
    return v.stream?.readings(v.clock + offset)?.[key === 'glucose' ? 0 : 1] ?? null;
  }
  function plot(host, v, key, band, lang) {
    const { t } = lang;
    if (!v?.a) {
      host.replaceChildren();
      return null;
    }
    const span = v.span || 120;
    const w = Math.max(232, Math.floor(host.clientWidth)),
      sm = w < 448;
    const h = sm ? 184 : 202,
      L = sm ? 28 : 37,
      R = w - 16,
      T = 25,
      B = h - 43;
    const pre = Array.from({ length: span / 5 + 1 }, (_, i) => ({
      time: i * 5 - span,
      value: history(v, i * 5 - span, key),
    }));
    const past = pre.filter((p) => p.value != null);
    const series = (f) =>
      Array.from({ length: span / 5 }, (_, i) => {
        const time = (i + 1) * 5,
          r = point(v, f, time);
        return r ? { time, value: r[key], radius: r[key + '_radius'] } : null;
      }).filter(Boolean);
    const a = series(v.a),
      b = series(v.b);
    const values = past.concat(a, b).map((p) => p.value);
    if (band) for (const p of a) values.push(p.value - p.radius, p.value + p.radius);
    const target = (Math.max(...values) - Math.min(...values)) / 3;
    const step =
      [1, 2, 4, 5, 10, 15, 20, 25, 30, 40, 50, 75, 100, 125, 150, 200, 250, 500].find((v) => v >= target) ?? 1000;
    const lo = Math.floor(Math.min(...values) / step - 0.05) * step,
      hi = Math.max(lo + step * 2, Math.ceil(Math.max(...values) / step + 0.05) * step);
    const x = (u) => round(L + ((u + span) * (R - L)) / (2 * span)),
      y = (g) => round(B - ((g - lo) * (B - T)) / (hi - lo));
    const line = (a, b, c, d, color, attr = '') =>
      `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}" stroke="${color}" ${attr}/>`;
    const label = (a, b, s, anchor = 'middle', color = gray) =>
      `<text x="${a}" y="${b}" text-anchor="${anchor}" fill="${color}" font-size="${sm ? 10 : 11}">${s}</text>`;
    const dot = (a, b, c, r = 2) => `<circle cx="${x(a)}" cy="${y(b)}" fill="${c}" r="${r}"/>`;
    const trace = (rows, c, attrs = '') => {
      if (!rows.length) return '';
      if (rows.length === 1) return dot(rows[0].time, rows[0].value, c, 3);
      return `<polyline points="${rows.map((p) => x(p.time) + ',' + y(p.value)).join(' ')}" stroke="${c}" fill="none" stroke-linejoin="round" stroke-linecap="round" ${attrs}/>`;
    };
    const grid = [];
    for (let g = lo; g <= hi; g += step)
      grid.push(line(L, y(g), R, y(g), '#264255'), label(L - 7, y(g) + 3, sign(g).replace('+', ''), 'end'));
    for (const d of [-span, -span / 2, 0, span / 2, span]) {
      grid.push(
        line(x(d), T, x(d), B, d === 0 ? '#82abc3' : '#213b4d', d === 0 ? 'stroke-dasharray="3 3"' : ''),
        label(
          x(d),
          h - 6,
          d === 0 ? t('지금', 'Now') : sign(d),
          d === span ? 'end' : d === -span ? 'start' : 'middle',
          d === 0 ? '#d3eeff' : gray,
        ),
      );
    }
    const curve = pre
      .map((p, i) =>
        p.value == null
          ? ''
          : (pre[i - 1]?.value == null
              ? ''
              : line(x(pre[i - 1].time), y(pre[i - 1].value), x(p.time), y(p.value), blue, 'stroke-width="1.3"')) +
            dot(p.time, p.value, blue, sm ? 1.5 : 2),
      )
      .join('');
    const fill = a
      .map((p) => x(p.time) + ',' + y(p.value + p.radius))
      .concat([...a].reverse().map((p) => x(p.time) + ',' + y(p.value - p.radius)))
      .join(' ');
    const lanes = [],
      focus = v.selected?.action;
    for (const e of v.stream.actions.values()) {
      const i = e.start - v.clock,
        j = i + e.duration;
      if (i >= span || j <= -span) continue;
      if (v.pair && e.kind && i >= 0) continue;
      const x1 = x(Math.max(-span, i)),
        x2 = x(Math.min(v.pair && e.kind ? 0 : span, j));
      lanes.push(
        `<rect x="${x1}" y="${B + (e.kind ? 14 : 5)}" width="${Math.max(2, x2 - x1)}" height="6" rx="2" fill="${e.kind ? blue : orange}" opacity="${focus && !e.kind === !focus.kind && focus.start === e.start ? 1 : 0.73}"/>`,
      );
    }
    if (v.pair) {
      for (const [k, path] of v.bins.entries()) {
        for (const [j, row] of path.entries()) {
          if (!row || !row.some(Boolean)) continue;
          lanes.push(
            `<rect x="${x(j * 5)}" y="${B + 13 + k * 5}" width="${Math.max(0.7, x(j * 5 + 5) - x(j * 5) - 0.7)}" height="4" rx="1" fill="${k ? orange : teal}" opacity="${0.3 + 0.7 * Math.max(...row)}"/>`,
          );
        }
      }
    }
    const zone = `<rect x="${L}" y="${T}" width="${x(0) - L}" height="${B - T}" fill="#91bbff" opacity=".045"/>`;
    const caption =
      label(L, 13, t('이력', 'History'), 'start', blue) +
      label(
        R,
        13,
        span === 60 ? t('다음 한 시간', 'Next hour') : t('다음 두 시간', 'Next two hours'),
        'end',
        teal,
      );
    const legend = label(
      x(0),
      13,
      v.source === 'scene'
        ? lang.at((v.stream.start + v.base) % 1440, v.clock - v.base)
        : lang.at(v.stream.start, v.clock),
      'middle',
      '#e6f3fc',
    );
    host.innerHTML = `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" aria-hidden="true">
      ${zone}${grid.join('')}${caption}${legend}
      ${band ? `<polygon points="${fill}" fill="${teal}" opacity=".15"/>` : ''}
      ${curve}${trace(a, teal, 'stroke-width="2.6"')}${trace(b, orange, 'stroke-width="2.1" stroke-dasharray="4 4"')}
      ${lanes.join('')}<g class="tl-cursor"></g></svg>`;
    const targetNode = host.querySelector('.tl-cursor');
    let current = -999;
    function move(offset) {
      if (offset === current) return;
      current = offset;
      const pick = (p, c) =>
        p == null
          ? ''
          : `<circle cx="${x(offset)}" cy="${y(p)}" r="4.2" stroke="${c}" stroke-width="2.2" fill="#081620"/>`;
      targetNode.innerHTML =
        line(x(offset), T - 4, x(offset), B + 22, '#f5faff', 'stroke-opacity=".8"') +
        (offset <= 0
          ? pick(history(v, offset, key), blue)
          : pick(point(v, v.b, offset)?.[key], orange) + pick(point(v, v.a, offset)?.[key], teal));
    }
    return {
      move,
      at(clientX) {
        const rect = host.getBoundingClientRect();
        return (
          Math.round((((((clientX - rect.left) * w) / rect.width - L) / (R - L)) * (2 * span) - span) / 5) * 5
        );
      },
    };
  }
  S.TimelinePlot = Object.freeze({ point, history, plot, sign });
})(globalThis.HWMStudio);
