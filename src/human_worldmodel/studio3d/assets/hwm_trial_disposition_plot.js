/* Inspect an oral exposure or a published study at the actual sample
 * times. The movable layer is independent of the curve geometry. */
(function (S) {
  'use strict';
  const { min, max, round, ceil, log10, floor } = Math;
  const { num } = S.TrialCharts;
  const ink = Object.freeze({
    plasma: '#6eedcf',
    metabolite: '#ffc087',
    reference: '#c2abff',
    dots: '#f6fbff',
    secondary: '#80b7ff',
  });
  const coord = (x) => num(x, 2);
  const label = (x, y, s, attr = '') => `<text x="${coord(x)}" y="${coord(y)}" ${attr}>${s}</text>`;
  const dot = (x, y, r, fill, stroke = '#091b2b') =>
    `<circle cx="${coord(x)}" cy="${coord(y)}" r="${r}" stroke="${stroke}" stroke-width="1.8" fill="${fill}"/>`;
  function nice(peak) {
    const scale = 10 ** floor(log10(peak));
    return [1, 1.2, 1.5, 2, 2.4, 3, 4, 5, 6, 8, 9, 10].find((u) => u * scale >= peak) * scale || ceil(peak);
  }
  function chart(node, { id, lines, start = 0, end, ticks, title, limit }) {
    const w = max(226, round(node.clientWidth)),
      compact = w < 402;
    const lo = compact ? 38 : 43,
      hi = w - (compact ? 10 : 17),
      bottom = compact ? 162 : 183,
      top = 25;
    const height = bottom + 27;
    const ceiling = nice(max(1, limit ?? 0, ...lines.map((a) => max(...a.points.map((r) => r[1])))));
    const x = (t) => lo + ((hi - lo) * (t - start)) / (end - start),
      y = (c) => bottom - ((bottom - top) * c) / ceiling;
    const bands = [0, 1, 2, 3, 4].map((i) => (ceiling * i) / 4);
    const drawn = lines
      .map(({ color, points, dashed, dots, fill, ribbon }, j) => {
        const p = points.map(([a, b]) => [x(a), y(b)]);
        if (dots) return p.map(([u, v]) => dot(u, v, compact ? 3.3 : 4, color)).join('');
        const d = 'M' + p.map(([u, v]) => coord(u) + ',' + coord(v)).join(' L');
        if (ribbon)
          return `<path d="${d}Z" fill="${color}" fill-opacity=".16" stroke="${color}" stroke-opacity=".38"/>`;
        const name = `rv-pk-${id}-${j}`;
        return (
          (fill
            ? `<defs><linearGradient id="${name}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${color}" stop-opacity=".24"/><stop offset="98%" stop-color="${color}" stop-opacity=".018"/></linearGradient></defs>
       <path d="${d} L${coord(p.at(-1)[0])},${bottom} L${coord(p[0][0])},${bottom} Z" fill="url(#${name})"/>`
            : '') +
          `<path d="${d}" fill="none" stroke="${color}" stroke-width="${dashed ? 2 : 2.5}" stroke-linecap="round" stroke-linejoin="round" ${dashed ? 'stroke-dasharray="4 5"' : ''}/>`
        );
      })
      .join('');
    node.innerHTML = `<svg viewBox="0 0 ${w} ${height}" role="img" aria-label="${title}">
     <g font-size="${compact ? 10 : 11.5}" fill="#a0c0d6">
     ${bands.map((v) => `<path d="M${lo} ${coord(y(v))}H${hi}" stroke="#244354"/>` + label(lo - 6, y(v) + 4, Number(v.toFixed(2)), 'text-anchor="end"')).join('')}
     ${ticks.map((v, i) => label(x(v), bottom + 19, Number(v.toFixed(2)) + 'h', 'text-anchor="' + (i === 0 ? 'start' : v === end ? 'end' : 'middle') + '"')).join('')}
     ${label(2, 14, 'ng/mL')}
     </g>
     <defs><clipPath id="rv-pk-window-${id}"><rect x="${lo - 4}" y="${top - 5}" width="${hi - lo + 8}" height="${bottom - top + 10}"/></clipPath></defs>
     <g clip-path="url(#rv-pk-window-${id})">${drawn}</g>
     <g class="pk-needle"></g>
    </svg>`;
    const marker = node.querySelector('.pk-needle');
    return {
      time(client) {
        const r = node.getBoundingClientRect();
        return min(
          end,
          max(start, start + ((((client - r.left) * w) / r.width - lo) / (hi - lo)) * (end - start)),
        );
      },
      update(t, tag, values) {
        const left = x(t),
          px = min(hi - 24, max(lo + 24, left));
        marker.innerHTML = `<path d="M${coord(left)} 21V${bottom + 2}" stroke="#ddf6ff" stroke-dasharray="2 4"/>
      <rect x="${coord(px - 24)}" y="1" width="48" height="18" rx="6" fill="#d4eafb"/>
      ${label(px, 14, tag, 'text-anchor="middle" font-weight="700" font-size="11" fill="#0a1f31"')}
      ${values.map(([v, color]) => dot(left, y(v), 5, color)).join('')}`;
      },
    };
  }
  S.TrialDispositionPlot = Object.freeze({ chart, ink });
})(globalThis.HWMStudio);
