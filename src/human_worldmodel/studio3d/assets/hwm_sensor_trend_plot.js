/* Draw only past observations and issued point forecasts. Labels are
 * supplied separately, after reveal. The vertical scale has the same
 * rule before and after reveal and never scans a hidden series. */
(function (S) {
  'use strict';
  const colors = { observed: '#8bb9db', adaptive: '#63edcd', neural: '#ffc87c', actual: '#e4b4ff' };
  const n = (x) => Number(x.toFixed(2));
  const dot = (x, y, r, c, fill = c) =>
    `<circle cx="${n(x)}" cy="${n(y)}" r="${r}" fill="${fill}" stroke="${c}" stroke-width="2"/>`;
  const line = (x, y, a, b, stroke, width = 1, dash = '') =>
    `<path d="M${n(x)} ${n(y)}L${n(a)} ${n(b)}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-dasharray="${dash}"/>`;
  const label = (x, y, text, align = 'middle', c = '#aec2d4') =>
    `<text x="${n(x)}" y="${n(y)}" fill="${c}" text-anchor="${align}">${text}</text>`;
  function bounds(values) {
    const a = Math.min(...values) - 2,
      b = Math.max(...values) + 2;
    const step =
      [5, 10, 15, 20, 25, 40, 50, 75, 100, 150, 200, 300, 500].find((s) => (b - a) / s <= 3.9) ?? 1000;
    const first = Math.floor(a / step) * step;
    const top = Math.max(first + 3 * step, Math.ceil(b / step) * step);
    return { first, top, step };
  }
  function recent(svg, t, past, issue, range, check) {
    const obs = past.slice(-6),
      v = issue.values,
      next = v.neural.center,
      base = v.adaptive.center;
    const band = range === 'none' ? null : v[range];
    const extent = [...obs, next, base];
    if (band) extent.push(band.lo, band.hi);
    if (check) extent.push(check.target);
    const { first, top, step } = bounds(extent);
    const w = Math.max(236, svg.clientWidth),
      h = w < 400 ? 173 : 196;
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    // The two forecasts, the interval and the later observation all refer
    // to the very same instant. Keep equal spacing even on small screens.
    const start = 37,
      end = w - 10,
      point = w - 23,
      x = (j) => start + ((point - start) * j) / 6,
      right = x(5),
      y = (a) => 12 + ((top - a) * (h - 46)) / (top - first);
    let ink = `<rect x="${n(right)}" width="${n(end - right)}" y="4" height="${h - 31}" rx="5" fill="#203044"/>`;
    for (let tick = first; tick <= top; tick += step) {
      ink += line(start, y(tick), end, y(tick), '#354459');
      ink += label(start - 7, y(tick) + 4, tick, 'end');
    }
    ink += line(right, 6, right, h - 30, '#75b5c9', 1, '3 4');
    const last = y(obs[5]);
    if (band) {
      const a = y(band.hi),
        b = y(band.lo);
      ink += `<rect x="${n(point - 8)}" y="${n(a)}" width="16" height="${n(b - a)}" fill="#ffbd6540" rx="3"/>`;
      for (const h of [a, b]) ink += line(point - 6, h, point + 6, h, colors.neural, 1.5);
    }
    ink += line(right, last, point, y(base), colors.adaptive, 1.9, '4 3');
    ink += line(right, last, point, y(next), colors.neural, 1.9, '3 4');
    if (check) {
      ink += line(right, last, point, y(check.target), colors.actual, 1.75);
      ink += dot(point, y(check.target), 9.3, colors.actual, 'none');
    }
    // Concentric marks remain distinguishable even when values tie.
    const d = y(next);
    ink += `<path d="M${n(point)} ${n(d - 6.7)}l6.7 6.7 -6.7 6.7 -6.7 -6.7Z" stroke="${colors.neural}" stroke-width="2" fill="none"/>`;
    ink += dot(point, y(base), 2.4, colors.adaptive);
    for (let j = 0; j < 6; j++) {
      if (j) ink += line(x(j - 1), y(obs[j - 1]), x(j), y(obs[j]), colors.observed, 2.2);
      if (j === 0 || j === 5 || w > 355 || (j % 2 === 0 && j < 4))
        ink += label(
          x(j),
          h - 9,
          j === 5 ? t('현재', 'Now') : '−' + (5 - j) * 15,
          'middle',
          j === 5 ? '#f5fcff' : undefined,
        );
    }
    obs.forEach((a, j) => {
      ink += dot(x(j), y(a), j === 5 ? 4.6 : 3.1, j === 5 ? '#ffffff' : colors.observed, '#0b1d2c');
    });
    ink += label(point, h - 9, '+15', 'middle', '#f0d2a4');
    svg.innerHTML = ink;
  }
  function history(svg, t, past) {
    const w = Math.max(200, svg.clientWidth),
      h = 172;
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    const { first, top, step } = bounds(past.filter(Number.isFinite));
    const x = (i) => 33 + ((w - 51) * i) / 100,
      y = (a) => 9 + ((top - a) * (h - 46)) / (top - first);
    let ink = '';
    for (let tick = first; tick <= top; tick += step) {
      ink += line(x(0), y(tick), x(100), y(tick), '#334b60') + label(x(0) - 5, y(tick) + 4, tick, 'end');
    }
    for (const j of [0, 32, 64, 100])
      ink += label(x(j), h - 10, j === 100 ? t('현재', 'Now') : '−' + (100 - j) / 4 + ' h');
    past.forEach((level, j) => {
      if (level === null) return;
      const color = j >= 95 ? colors.adaptive : colors.observed;
      if (Number.isFinite(past[j - 1])) ink += line(x(j - 1), y(past[j - 1]), x(j), y(level), color, 1.75);
      else ink += dot(x(j), y(level), 1.3, color);
    });
    svg.innerHTML = ink;
  }
  S.SensorTrendPlot = Object.freeze({ recent, history });
})(globalThis.HWMStudio);
