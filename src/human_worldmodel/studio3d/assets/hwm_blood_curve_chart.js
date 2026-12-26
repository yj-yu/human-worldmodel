/* Piecewise lines between actual model times. No interpolated values are
 * presented as additional estimates. */
(function (S) {
  'use strict';
  const C = S.BloodCurve;
  const { fmt, minute } = S.BloodCurveView;
  const mint = '#7fead5',
    gold = '#ffbf80',
    pale = '#b2c3ec',
    ink = '#e6f3fc',
    rose = '#ffa7c2';
  const poly = (ps, color, w = 2, pattern = '') =>
    `<polyline points="${ps.join(' ')}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" ${pattern ? 'stroke-dasharray="' + pattern + '"' : ''}/>`;
  const dot = ([x, y], color, r = 3) =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" stroke="#0b1b29" stroke-width="1.5"/>`;
  const line = (x1, y1, x2, y2, color, width = 1) =>
    `<path d="M${x1},${y1} L${x2},${y2}" stroke="${color}" fill="none" stroke-width="${width}"/>`;
  function shape(current, j) {
    const v = current.seen.concat(current.predictions.joint).map((row) => row[j]),
      hi = Math.max(...v),
      lo = Math.min(...v);
    const pts = v.map((x, k) => [k * 11 + 2, hi === lo ? 10 : 17 - (14 * (x - lo)) / (hi - lo)]);
    const n = current.seen.length;
    return poly(pts.slice(0, n), ink, 1.6) + poly(pts.slice(n - 1), mint, 1.8) + dot(pts.at(-1), mint, 2.7);
  }
  function plot(svg, t, { current, earlier }, j, time, method, band, answers) {
    const width = svg.clientWidth,
      height = svg.clientHeight;
    if (width < 120 || height < 84) return;
    const values = (rows) => rows.map((row) => row[j]);
    const obs = values(current.seen);
    const future = values(current.predictions.joint);
    const other = values(current.predictions[method]);
    const last = earlier ? values(earlier.predictions.joint) : [];
    const result = values(answers);
    const n = obs.length - 1,
      active = time / 30;
    const ranges = band ? future.map((_, i) => C.point(current, 'joint', 30 * (n + 1 + i), j).band) : [];
    const all = [...obs, ...future, ...other, ...last, ...result, ...ranges.flat()];
    const a = Math.min(...all),
      b = Math.max(...all);
    const span = Math.max(b - a, 0.15 * b, 0.05);
    const lo = Math.max(0, a - 0.13 * span),
      hi = b + 0.13 * span;
    const left = hi > 1000 ? 56 : hi > 100 ? 36 : 42,
      right = 23;
    const x = (k) => left + ((width - right - left) * k) / 4;
    const y = (v) => 10 + (height - 36) * (1 - (v - lo) / (hi - lo));
    const points = (arr, start = 0) => arr.map((v, i) => [x(i + start), y(v)]);
    const input = points(obs),
      predicted = [input.at(-1), ...points(future, n + 1)],
      probe = points(other, n + 1);
    const text = (px, py, s, color, anchor = 'middle') =>
      `<text x="${px}" y="${py}" text-anchor="${anchor}" fill="${color}" font-size="11.5">${s}</text>`;
    let g = `<rect x="${x(n)}" y="4" height="${height - 25}" width="${width - x(n) - 4}" rx="4" fill="#10323b" fill-opacity=".6"/>`;
    for (let i = 0; i <= 3; i++) {
      const v = lo + ((hi - lo) * i) / 3;
      const label =
        hi >= 1e4 || hi < 0.1 ? v.toExponential(0) : v.toFixed(hi <= 1 || span < 1 ? 2 : span < 20 ? 1 : 0);
      g += line(x(0), y(v), x(4) + 4, y(v), '#2b4354') + text(x(0) - 8, y(v) + 4, label, '#adc0d0', 'end');
    }
    for (let i = 0; i <= 4; i++) {
      const activeInk = i === active ? mint : i > n ? '#96c2c9' : ink;
      g += line(x(i), 6, x(i), height - 22, i === active ? '#4d948d' : i === n ? '#648094' : '#273b49');
      if (i === active)
        g += `<rect x="${x(i) - 21}" y="${height - 19}" width="42" height="18" fill="#174c4d" rx="5"/>`;
      g += text(x(i), height - 6, i === 0 ? t('공복', 'Fast') : minute(t, i * 30), activeInk);
    }
    if (band) {
      ranges.forEach(([low, high], i) => {
        const px = x(n + 1 + i);
        g += line(px, y(low), px, y(high), '#479e97', 5);
        for (const end of [low, high]) g += line(px - 6, y(end), px + 6, y(end), '#75c6b8', 1.8);
      });
    }
    if (earlier) {
      const prev = points(last, n);
      g += poly([input.at(-2), ...prev], pale, 1.6, '2 5');
      for (const [px, py] of prev)
        g += `<circle r="4.2" cx="${px}" cy="${py}" fill="#0f2435" stroke="${pale}" stroke-width="1.6"/>`;
    }
    g += poly([input.at(-1), ...probe], gold, 2, '5 5') + poly(input, ink, 2.4) + poly(predicted, mint, 2.6);
    for (const [px, py] of probe)
      g += `<path d="M${px} ${py - 5}l5 5 -5 5 -5 -5z" fill="${gold}" stroke="#142133"/>`;
    const [cx, cy] = predicted[active - n];
    g += `<circle cx="${cx}" cy="${cy}" r="9" fill="${mint}" fill-opacity=".14" stroke="${mint}" stroke-opacity=".64"/>`;
    for (const p of input) g += dot(p, ink, 4.3);
    for (const p of predicted.slice(1)) g += dot(p, mint, 4.8);
    for (const [px, py] of points(result, n + 1))
      g += `<rect x="${px - 5}" y="${py - 5}" width="10" height="10" rx="1" stroke="${rose}" stroke-width="2.2" fill="#3c2135"/>`;
    for (let i = n + 1; i <= 4; i++) {
      const half = (x(1) - x(0)) / 2;
      g += `<rect data-target="${i * 30}" x="${x(i) - half}" y="0" height="${height}" width="${2 * half}" fill="transparent" style="cursor:pointer"><title>${minute(t, i * 30)} · ${fmt(future[i - n - 1])}</title></rect>`;
    }
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute(
      'aria-label',
      t('관측', 'Input') +
        ' ' +
        obs.map(fmt).join(', ') +
        '. ' +
        t('예측', 'Forecast') +
        ' ' +
        future.map((v, i) => minute(t, (n + 1 + i) * 30) + ' ' + fmt(v)).join(', '),
    );
    svg.innerHTML = g;
  }
  S.BloodCurveChart = Object.freeze({ shape, plot });
})(globalThis.HWMStudio);
