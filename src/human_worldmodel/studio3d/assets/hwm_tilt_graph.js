/* The horizontal axis has an explicit reference marker, then real seconds
 * relative to motion end. Interpolation is only for scrubbing the display. */
(function (S) {
  'use strict';
  const digits = [1, 1, 0, 0, 0, 0, 2];
  const colours = ['#ffab92', '#8dbbff', '#f5cb84', '#efadbc', '#c1c1ff', '#89e2fa', '#67e2cc'];
  const units = ['bpm', 'mL', 'ms', 'mmHg', 'mmHg', 'mmHg', 'L/min'];
  const fmt = (n, j) => n.toFixed(digits[j]);
  const signed = (n, d = 1) => (Number(n.toFixed(d)) > 0 ? '+' : '') + Number(n.toFixed(d)).toFixed(d);
  const names = (t) => [
    t('심박수', 'Heart rate'),
    t('1회 박출량', 'Stroke volume'),
    t('좌심실 박출 시간', 'Ejection time'),
    t('수축기압', 'Systolic'),
    t('평균 동맥압', 'Mean pressure'),
    t('이완기압', 'Diastolic'),
    t('심박출량', 'Cardiac output'),
  ];
  const brief = (t) => [
    t('심박수', 'Heart rate'),
    t('1회 박출량', 'Stroke vol.'),
    t('박출 시간', 'Ejection'),
    t('수축기', 'Systolic'),
    t('평균압', 'Mean BP'),
    t('이완기', 'Diastolic'),
    t('분당 박출량', 'Output'),
  ];
  function graph(host, t, f, j) {
    const w = Math.max(207, host.clientWidth),
      h = 176,
      a = 36,
      b = w - 13,
      top = 16,
      bottom = h - 23;
    const pts = f.times
      .concat([30, 0, 180, ...Array.from({ length: 91 }, (_, k) => 2 * k)])
      .sort((a, b) => a - b)
      .map(f.at);
    const domain = pts.flatMap((r) => [r.current[j], r.reference[j], r.lo[j], r.hi[j], r.avg[j]]);
    const min = Math.min(...domain),
      max = Math.max(...domain);
    const span = Math.max(max - min, j === 6 ? 0.4 : 4);
    const lo = min - 0.1 * span,
      hi = max + 0.1 * span;
    const x = (s) => a + ((b - a) * (s + f.duration)) / (180 + f.duration);
    const y = (v) => top + ((bottom - top) * (hi - v)) / (hi - lo);
    const mark = (row, key) => x(row.s).toFixed(2) + ',' + y(row[key][j]).toFixed(2);
    const trace = (key) => pts.map((r) => mark(r, key)).join(' ');
    const tran = colours[j],
      compact = w < 349;
    const tick = (q, label) =>
      `<path d="M${x(q)} ${top}V${bottom}" stroke="#426070" stroke-dasharray="2 4"/><text x="${x(q)}" y="${h - 6}" text-anchor="middle">${label}</text>`;
    host.innerHTML = `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true" style="display:block;width:100%;height:auto">
    <rect x="${a}" y="${top}" width="${x(0) - a}" height="${bottom - top}" fill="#f9c78716"/>
    ${f.measured ? `<rect x="${x(20)}" y="${top}" width="${x(30) - x(20)}" height="${bottom - top}" fill="#e8ae6e35"/>` : ''}
    ${[0, 1, 2, 3]
      .map((k) => {
        const v = lo + ((hi - lo) * k) / 3;
        return `<path d="M${a} ${y(v)}H${b}" stroke="#93b6ce24"/><text x="${a - 6}" y="${y(v) + 4}" text-anchor="end">${v.toFixed(j === 6 ? 2 : 0)}</text>`;
      })
      .join('')}
    ${[0, 60, 120, 180].map((q) => tick(q, q + (q === 180 ? 's' : ''))).join('')}
    ${f.measured ? `<path d="M${x(30)} ${top}V${bottom}" stroke="#f6be76" stroke-dasharray="3 2"/><text x="${x(30)}" y="11" text-anchor="middle" style="fill:#f4c184">+30 s</text>` : ''}
    <polygon points="${trace('lo')} ${pts
      .slice()
      .reverse()
      .map((r) => mark(r, 'hi'))
      .join(' ')}" fill="#7dadd62c"/>
    <polyline points="${trace('avg')}" fill="none" stroke="#b7d5eb" stroke-width="1.25" stroke-dasharray="4 3"/>
    ${f.measured && (j === 6 || f.update[j] != null) ? `<polyline points="${trace('reference')}" fill="none" stroke="#f3bf80" stroke-width="1.4" stroke-dasharray="5 3"/>` : ''}
    <polyline points="${trace('current')}" stroke="${tran}" stroke-width="2.35" stroke-linejoin="round" fill="none"/>
    ${f.times.map((s, k) => `<circle cx="${x(s)}" cy="${y(f.data.avg[k][j])}" r="${k === 0 ? 2.8 : compact ? 1.3 : 1.75}" fill="#ebf3fb" stroke="#344b60" stroke-width=".65"/>`).join('')}
    <line id="tt-needle" y1="${top}" y2="${bottom}" stroke="${tran}" opacity=".82"/>
    <circle id="tt-dot" r="4.6" fill="${tran}" stroke="#061522" stroke-width="1.8"/>
   </svg>`;
    const needle = host.querySelector('#tt-needle'),
      dot = host.querySelector('#tt-dot');
    return {
      time(clientX) {
        const r = host.getBoundingClientRect();
        return ((((clientX - r.left) * w) / r.width - a) * (180 + f.duration)) / (b - a) - f.duration;
      },
      place(v) {
        const position = x(v.s);
        needle.setAttribute('x1', position);
        needle.setAttribute('x2', position);
        dot.setAttribute('cx', position);
        dot.setAttribute('cy', y(v.current[j]));
        host.setAttribute('aria-valuenow', String(Number(v.s.toFixed(2))));
        host.setAttribute('aria-valuetext', v.s.toFixed(1) + ' s · ' + fmt(v.current[j], j) + ' ' + units[j]);
      },
    };
  }
  S.TiltGraph = Object.freeze({ digits, colours, units, fmt, signed, names, brief, graph });
})(globalThis.HWMStudio);
