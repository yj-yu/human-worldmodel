/* The continuous features are defined between training times. Dots mark
 * 5-minute CGM targets, bands mark when material enters each branch.
 * A later reading is a point observation, never a rewritten prefix. */
(function (S) {
  'use strict';
  const M = S.IntakeModel;
  const m = (x) => Number(x.toFixed(2));
  const f = (x) => x.toFixed(1);
  const signed = (x) => (x >= 0.05 ? '+' : '') + (Math.abs(x) < 0.05 ? '0.0' : f(x));
  const mint = '#75f0cc',
    amber = '#ffbf86';
  function compare(v, updates) {
    if (!v.a) return null;
    if (!updates || !v.correction) return { a: v.a, b: v.b, aa: v.local, bb: v.against };
    const { both, first, revision } = v.correction;
    const adjust = (rows, k) => (revision ? rows.map((r, i) => ({ ...r, value: revision[i][k] })) : rows);
    return {
      a: adjust(both, 'revised_logged'),
      b: adjust(first, 'revised_first'),
      aa: v.local.filter((e) => e.at <= v.second),
      bb: M.alternatives(v.local, 'first'),
      u: v.u,
      through: Math.min(120, v.u + 30),
      both,
      first,
      revision,
    };
  }
  function plot(host, { t }, p, reading, width = host.clientWidth) {
    if (!p) {
      host.textContent = '';
      return null;
    }
    const { a, b, aa, bb, u, through, both, first, revision } = p;
    const w = Math.max(234, Math.floor(width)),
      small = w < 450;
    const h = small ? 168 : 193,
      L = 37,
      R = w - 17,
      T = 14,
      B = h - 55;
    const vals = [...a, ...b, ...(revision ? [...both, ...first] : [])].map((r) => r.value);
    if (revision) vals.push(reading);
    const target = (Math.max(...vals) - Math.min(...vals)) / 3;
    const step = [2, 5, 10, 20, 25, 50, 100, 200].find((v) => v >= target) ?? 250;
    const low = Math.floor((Math.min(...vals) - 0.12 * step) / step) * step,
      high = Math.max(low + 2 * step, Math.ceil((Math.max(...vals) + 0.12 * step) / step) * step);
    const x = (t) => m(L + ((R - L) * t) / 120),
      y = (g) => m(B - ((B - T) * (g - low)) / (high - low));
    const line = (x1, y1, x2, y2, color, extra = '') =>
      `<line x1="${x1}" x2="${x2}" y1="${y1}" y2="${y2}" stroke="${color}" ${extra}/>`;
    const txt = (tx, ty, lab, anchor = 'middle', fill = '#a6bfce') =>
      `<text x="${tx}" y="${ty}" fill="${fill}" font-size="11" text-anchor="${anchor}">${lab}</text>`;
    const path = (rows) => rows.map((r) => x(r.t) + ',' + y(r.value)).join(' ');
    const curve = (rows, c, thin = false, dash = false) =>
      `<polyline fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="${c}" stroke-width="${thin ? 1 : 2.3}" points="${path(rows)}" ${thin ? 'opacity=".44"' : dash ? 'stroke-dasharray="5 4"' : ''}/>`;
    // A revision begins at the new reading. Do not draw a rising
    // CGM segment from the old forecast to that observation.
    function displayed(rows, c, dash = false) {
      if (!revision) return curve(rows, c, false, dash);
      return (
        curve(rows.slice(0, u + 1), c, false, dash) +
        curve([{ t: u, value: reading }, ...rows.slice(u + 1)], c, false, dash)
      );
    }
    function bands(entries, c, j) {
      const top = B + 8 + j * 11;
      return (
        txt(L - 8, top + 7, j ? 'B' : 'A', 'end', c) +
        line(L, top + 3, R, top + 3, '#254054') +
        entries
          .map((r) =>
            r.at >= 120
              ? ''
              : `<rect x="${x(r.at)}" y="${top}" width="${Math.max(2, x(Math.min(120, r.at + r.minutes)) - x(r.at))}" height="7" rx="2" fill="${c}" fill-opacity=".73"/>`,
          )
          .join('')
      );
    }
    let grid = '';
    for (let v = low; v <= high; v += step)
      grid += txt(L - 8, y(v) + 4, v, 'end') + line(L, y(v), R, y(v), '#253b4b');
    for (const v of [0, 30, 60, 90, 120]) grid += txt(x(v), h - 7, '+' + v) + line(x(v), T, x(v), B, '#203646');
    const dots = (rows, c) =>
      rows
        .filter((r) => r.t && !(r.t % 5))
        .map((r) => `<circle cx="${x(r.t)}" cy="${y(r.value)}" r="${small ? 1.55 : 2.05}" fill="${c}"/>`)
        .join('');
    const diamond = () =>
      `<path d="M${x(u)} ${y(reading) - 5} l5 5 -5 5 -5 -5Z" fill="#fffbf2" stroke="#081621" />`;
    host.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${t('섭취 시간과 2시간 센서 혈당 모의 예측', 'Intake periods and two-hour CGM forecasts')}">${grid}
  ${u == null ? '' : `<rect x="${x(u)}" width="${x(through) - x(u)}" y="${T}" height="${B - T}" fill="#98d6f2" opacity=".09"/>` + line(x(u), T, x(u), B, '#b9ddf1', 'stroke-dasharray="2 3"')}
  <polygon points="${path(a)} ${path([...b].reverse())}" fill="#8bdeff" opacity=".095"/>
  ${revision ? curve(first, amber, true) + curve(both, mint, true) : ''}
  ${displayed(b, amber, true)}${dots(b, amber)}${displayed(a, mint)}${dots(a, mint)}
  ${bands(aa, mint, 0)}${bands(bb, amber, 1)}
  <g id="ic-probe">${line(0, T, 0, B + 28, '#dbf8ff', 'stroke-opacity=".74"')}<circle r="4.5" stroke-width="2.5" fill="#0b1d2e" stroke="${amber}"/><circle r="4" stroke-width="2.5" fill="#092330" stroke="${mint}"/></g>
  ${revision ? diamond() : ''}</svg>`;
    const probe = host.querySelector('#ic-probe'),
      dotsAt = probe.querySelectorAll('circle');
    return {
      toTime(px) {
        const r = host.getBoundingClientRect();
        return Math.round(120 * Math.max(0, Math.min(1, (((px - r.left) * w) / r.width - L) / (R - L))));
      },
      move(minute) {
        probe.setAttribute('transform', `translate(${x(minute)},0)`);
        dotsAt[0].setAttribute('cy', y(b[minute].value));
        dotsAt[1].setAttribute('cy', y(a[minute].value));
      },
    };
  }
  function peak(p) {
    let k = 0;
    for (let j = 5; j <= 120; j += 5)
      if (Math.abs(p.a[j].value - p.b[j].value) > Math.abs(p.a[k].value - p.b[k].value)) k = j;
    return k;
  }
  function history(values) {
    const valid = values.filter(Number.isFinite),
      low = Math.min(...valid) - 2,
      high = Math.max(...valid) + 2;
    const color = '#68dbbf';
    const bars = values
      .map(
        (y, i) =>
          `<rect x="${i * 10 + 1}" y="${y == null ? 0 : m((28 * (high - y)) / (high - low))}" height="${y == null ? 30 : m(30 - (28 * (high - y)) / (high - low))}" width="8" rx="1.3" fill="${y == null ? '#253950' : color}"/>`,
      )
      .join('');
    return `<svg aria-hidden="true" viewBox="0 0 240 31" preserveAspectRatio="none">${bars}</svg>`;
  }
  S.IntakePlot = Object.freeze({ plot, peak, compare, history, f, signed, m });
})(globalThis.HWMStudio);
