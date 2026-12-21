/* Every marker corresponds to a named sample time. Straight lines connect
 * draws for readability. Nothing is inferred along the connecting line. */
(function (S) {
  'use strict';
  const P = S.Prior,
    V = S.PriorView;
  const a = '#68ebcf',
    b = '#b5b7ff',
    observed = '#f4f9ff',
    grid = '#294354';
  const p2 = (v) => Number(v.toFixed(2));
  const label = (x, y, txt, anchor = 'middle', color = '#a4bece', size = 11) =>
    `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" text-anchor="${anchor}">${txt}</text>`;
  const line = (x1, y1, x2, y2, color = grid, dash = '') =>
    `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${color}" stroke-width="1" stroke-dasharray="${dash}"/>`;
  const points = (pts) => pts.map((p) => p.join(',')).join(' ');
  const poly = (pts, color, dash = '') =>
    `<polyline points="${points(pts)}" stroke="${color}" fill="none" stroke-linejoin="round" stroke-linecap="round" stroke-width="2.2" stroke-dasharray="${dash}"/>`;
  const ring = (x, y, r, stroke, fill = '#0a1e2e') =>
    `<circle cx="${x}" cy="${y}" r="${r}" stroke="${stroke}" stroke-width="1.55" fill="${fill}"/>`;
  const diamond = (x, y, color, r = 4) =>
    `<path d="M${x - r} ${y}l${r} ${-r} ${r} ${r} ${-r} ${r}Z" fill="#0a1e2e" stroke="${color}" stroke-width="1.8"/>`;
  function bounds(values, j) {
    const min = Math.min(...values),
      max = Math.max(...values);
    const span = Math.max(max - min, j ? 16 : 40);
    const u = 10 ** Math.floor(Math.log10(span / 3));
    const distance = u * ([1, 2, 2.5, 5, 10].find((f) => u * f >= span / 3) || 10);
    let low = Math.floor((min - span * 0.09) / distance) * distance;
    if (min >= 0) low = Math.max(0, low);
    return [low, Math.max(low + 2 * distance, Math.ceil((max + span * 0.09) / distance) * distance), distance];
  }
  function scale(node, domain, x0, x1) {
    const w = node.clientWidth,
      h = node.clientHeight;
    if (!w || !h) return null;
    node.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const [lo, hi, step] = domain;
    const left = w > 419 ? 42 : 34,
      right = w - 17,
      top = 14,
      bottom = h - 26;
    const x = (v) => p2(left + ((v - x0) / (x1 - x0)) * (right - left));
    const y = (v) => p2(bottom - ((v - lo) / (hi - lo)) * (bottom - top));
    let base = '';
    for (let z = lo; z <= hi + step * 0.0001; z += step) {
      const val = Math.abs(z) >= 1e4 ? (z / 1000).toFixed(0) + 'k' : String(p2(z));
      base += line(left, y(z), right, y(z)) + label(left - 7, y(z) + 4, val, 'end');
    }
    return {
      w,
      h,
      x,
      y,
      top,
      bottom,
      left,
      right,
      base,
      value: (py) => lo + ((bottom - py) / (bottom - top)) * (hi - lo),
    };
  }
  function plot(node, issue, j, band, t) {
    const { a: A, b: B, cut } = issue;
    const times = P.oralTimes,
      ext = [...A.path, ...B.path].map((row) => row[j]);
    const active = times.filter((_, k) => k > cut);
    if (band) for (const m of active) ext.push(...A.band[m / 30][j]);
    const axes = scale(node, bounds(ext, j), 0, 120);
    if (!axes) return;
    const { x, y, h, top, bottom, base, right, left } = axes;
    const point = (series, k) => [x(30 * k), y(series.path[k][j])];
    const coords = (v) => times.map((_, k) => point(v, k));
    let html =
      `<rect x="${x(cut * 30)}" y="${top}" width="${right - x(cut * 30)}" height="${bottom - top}" fill="${a}" opacity=".04"/>` +
      base;
    const n = x(30 * cut);
    html += line(n, top, n, bottom, '#8daab7', '3 4');
    html += times.map((v, i) => label(x(v), h - 6, String(v), 'middle', i === cut ? a : undefined)).join('');
    html += line(left, bottom, right, bottom, '#426171');
    if (band) {
      const curve = (d) => active.map((m) => [x(m), y(A.band[m / 30][j][d])]);
      if (active.length > 1)
        html += `<polygon points="${points([...curve(0), ...curve(1).reverse()])}" fill="${a}" opacity=".115"/>`;
      for (const m of active) {
        const [u, v] = A.band[m / 30][j].map(y);
        html +=
          line(x(m), u, x(m), v, '#4fb5ac') +
          line(x(m) - 4, u, x(m) + 4, u, '#4fb5ac') +
          line(x(m) - 4, v, x(m) + 4, v, '#4fb5ac');
      }
    }
    html += poly(coords(B), b, '6 5') + poly(coords(A), a);
    const text = [];
    for (let k = 0; k < 5; k++) {
      const [px, py] = point(A, k),
        [bx, by] = point(B, k),
        seen = issue.oral[k]?.[j] != null;
      const details =
        V.when(t, k) +
        ' · ' +
        (seen ? V.fmt(A.path[k][j]) : 'A ' + V.fmt(A.path[k][j]) + ' / B ' + V.fmt(B.path[k][j]));
      text.push(details);
      html += `<g><title>${details}</title>`;
      if (seen) html += ring(px, py, 4, '#0a1e2e', observed);
      else html += ring(bx, by, 5, b) + diamond(px, py, a);
      html += '</g>';
    }
    node.setAttribute('aria-label', V.names(t)[j] + ' · ' + V.units[j] + ' · ' + text.join(' / '));
    node.innerHTML = html;
  }

  function history(node, iv, j, cursor, lock) {
    const times = P.ivTimes,
      values = iv.map((row) => row[j]);
    const domain = lock || bounds(values, j);
    const g = scale(node, domain, -10, 30);
    if (!g) return null;
    const { x, y, h, base, bottom, top } = g;
    const pts = times.map((v, k) => [x(v), y(values[k])]);
    const ticks = [-10, 0, 10, 20, 30];
    const fill = (a, b, c) =>
      `<rect x="${x(a)}" y="${top}" width="${x(b) - x(a)}" height="${bottom - top}" fill="${c}" opacity=".09"/>`;
    let html = fill(-10, 0, observed) + fill(2, 10, a) + fill(10, 30, b) + base;
    html += ticks.map((v) => line(x(v), top, x(v), bottom, grid, '3 4') + label(x(v), h - 6, String(v))).join('');
    html += poly(pts.slice(0, 3), observed, '4 4') + poly(pts.slice(3), '#75d1ff');
    const [xp, yp] = pts[cursor];
    html += line(xp, top, xp, bottom, '#84c6e2', '3 4') + ring(xp, yp, 8, '#7be3ff', '#49799b66');
    html += pts
      .map(([u, v], k) => ring(u, v, k === cursor ? 4.4 : 3, '#081a28', k === cursor ? observed : '#75d1ff'))
      .join('');
    node.innerHTML = html;
    return { pts, domain, ...g };
  }
  S.PriorChart = Object.freeze({ plot, history });
})(globalThis.HWMStudio);
