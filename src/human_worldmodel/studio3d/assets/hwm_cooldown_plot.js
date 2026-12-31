/* Protocol times are linear. Segments between the sparse readings are
 * illustrations. Only the target instant receives an interval. */
(function (S) {
  'use strict';
  const R = S.CooldownRun;
  const width = 540,
    x0 = 51,
    plot = 452,
    top = 18,
    base = 147;
  const round = (x) => +x.toFixed(2);
  const show = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '—');
  const signed = (v, d = 1) => {
    if (!Number.isFinite(v)) return '—';
    const n = Number(v.toFixed(d));
    return (n < 0 ? '−' : n > 0 ? '+' : '') + Math.abs(n).toFixed(d);
  };
  const percent = (x) => show(100 * x, 1) + '%';
  const x = (s, start) => round(x0 + (plot * (s - start)) / (R.end - start));
  const pulse = '#8ce5fa',
    amber = '#ffbd82',
    mint = '#69edcf',
    dot = '#f4f7ff';
  function trace(clock, signal, bands, start, narrow = false) {
    const state = clock.state,
      row = state.row;
    const hr = signal === 'hr',
      first = hr ? 'E' : 'P',
      a = hr ? 'F' : 'Q',
      b = hr ? 'Y' : 'Z';
    const before = state.before[signal],
      after = state.after?.[signal];
    const change = after && after !== before;
    const observed = state.answer?.[b];
    const initial = state.early[signal]?.value;
    const final = before?.value;
    const firstBand = bands?.before[signal];
    const nextBand = change ? bands?.after[signal] : null;
    const curve = [];
    for (let s = start; s <= R.end; s += start < 0 ? 5 : 2) curve.push([s, clock.sample(s, 'body')[signal]]);
    const vals = curve
      .map((p) => p[1])
      .concat([row[first], row[a], observed, initial, final, after?.value], firstBand || [], nextBand || [])
      .filter(Number.isFinite);
    const d0 = Math.min(...vals),
      d1 = Math.max(...vals);
    const step = d1 - d0 > 100 ? 25 : d1 - d0 > 51 ? 10 : 5;
    const low = step * Math.floor((d0 - 2.5) / step),
      high = step * Math.ceil((d1 + 2.5) / step);
    const X = (s) => x(s, start),
      Y = (v) => round(base - ((v - low) / (high - low)) * (base - top));
    const paths = [];
    function draw(pts, stroke, width = 2, dash = '') {
      paths.push(
        `<path d="${pts.map(([s, y], i) => (i ? 'L' : 'M') + X(s) + ' ' + Y(y)).join('')}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${dash}"/>`,
      );
    }
    const mark = (s, v, c, visible) => {
      if (!Number.isFinite(v)) return;
      const X1 = X(s),
        Y1 = Y(v);
      const shape = visible
        ? `<path d="M${X1} ${Y1 - 6}l6 6-6 6-6-6Z" stroke="#112336" fill="${c}" stroke-width="1.4"/>`
        : `<circle cx="${X1}" cy="${Y1}" r="4.3" stroke-width="2.3" stroke="${c}" fill="#0a1724"/>`;
      paths.push(shape);
    };
    const font = narrow ? 18 : 13.5;
    const label = (u, v, name, align = 'middle', color = '#a6bdcf') =>
      `<text x="${u}" y="${v}" fill="${color}" text-anchor="${align}" font-size="${font}">${name}</text>`;
    const lanes = 3;
    for (let j = 0; j <= lanes; j++) {
      const v = Math.round(low + ((high - low) * j) / lanes);
      paths.push(
        `<path d="M${x0} ${Y(v)}h${plot}" stroke="#2a4253"/>`,
        label(x0 - 10, Y(v) + font * 0.35, v, 'end'),
      );
    }
    for (const s of start < 0 ? [-480, -360, -180, 0, 110] : [0, 25, 50, 80, 110]) {
      const txt = s < 0 ? s / 60 + 'm' : (s > 0 ? '+' : '') + s + 's';
      const strong = s === 0 || s === 50;
      paths.push(
        `<path d="M${X(s)} ${top}V${base}" stroke="${strong ? '#69849a' : '#1f3546'}" stroke-dasharray="${strong ? '4 3' : '0'}"/>`,
        label(X(s), 172, txt, 'middle', strong ? '#dcecf8' : '#a6bdcf'),
      );
    }
    if (start < 0) paths.push(`<path d="M${X(50)} ${top}V${base}" stroke="#5f8399" stroke-dasharray="3 3"/>`);
    draw(curve, pulse, 2.2, '4 5');
    function band(range, c, dx) {
      if (!range) return;
      const x1 = X(110) + dx,
        y0 = Y(range[1]),
        y1 = Y(range[0]);
      paths.push(
        `<path d="M${x1} ${y0}V${y1}" stroke="${c}" stroke-width="10" opacity=".19"/><path d="M${x1 - 5} ${y0}h10m-5 0V${y1}m-5 0h10" fill="none" stroke="${c}" stroke-width="1.7"/>`,
      );
    }
    if (before) {
      band(firstBand, amber, nextBand ? -7 : 0);
      band(nextBand, mint, 7);
      draw(
        [
          [0, row[first]],
          [50, initial],
          [110, final],
        ],
        amber,
        2.75,
      );
      if (change) {
        if (row[a] != null)
          draw(
            [
              [50, initial],
              [50, row[a]],
            ],
            dot,
            1.9,
            '3 4',
          );
        draw(
          [
            [50, row[a] ?? initial],
            [110, after.value],
          ],
          mint,
          3.3,
        );
        mark(110, after.value, mint, false);
      }
      mark(0, row[first], amber, false);
      mark(50, initial, amber, false);
      mark(110, final, amber, false);
      mark(50, row[a], dot, true);
      mark(110, observed, dot, true);
    }
    paths.push(
      `<g id="cd-tick"><path d="M0 13V149" stroke="#edf9ff" opacity=".62" stroke-width="1.5"/><path fill="#fff" d="M-5 8H5L0 15ZM-5 155H5L0 148Z"/></g>`,
    );
    return paths.join('');
  }
  function cursor(node, s, start) {
    node.querySelector('#cd-tick')?.setAttribute('transform', `translate(${x(s, start)} 0)`);
  }
  function seek(node, pos, start) {
    const rect = node.getBoundingClientRect();
    const u = ((width * (pos - rect.left)) / rect.width - x0) / plot;
    return start + Math.round(Math.max(0, Math.min(1, u)) * (R.end - start) * 10) / 10;
  }
  function beats(node, clock, s, path) {
    const ticks = clock.ticks(s, path);
    const lines = ticks.map((time) => {
      const shift = round((time - s + 5) * 37 + 2),
        fade = round(0.35 + (0.65 * (time - s + 5)) / 5);
      return `<path d="M${shift} 3v12" stroke-width="2.7" opacity="${fade}" stroke-linecap="round"/>`;
    });
    node.innerHTML = `<path d="M0 9h190" opacity=".24"/>` + lines.join('');
  }
  function rectangle(t, state, bands) {
    const center = state.after;
    if (!center || !bands?.joint) return '';
    const A = bands.after;
    const dx = (v) => v - center.hr.value,
      dy = (v) => v - center.sbp.value;
    const radius = [dx(A.hr[1]), dy(A.sbp[1])];
    const point =
      state.answer?.Y != null && state.answer?.Z != null ? [dx(state.answer.Y), dy(state.answer.Z)] : null;
    const scaleX = 116 / Math.max(22, radius[0], Math.abs(point?.[0] ?? 0));
    const scaleY = 63 / Math.max(34, radius[1], Math.abs(point?.[1] ?? 0));
    const marker = point
      ? `<path d="M${round(point[0] * scaleX)} ${round(-point[1] * scaleY) - 5}l5 5-5 5-5-5Z" fill="#ffbf72" stroke="#071c27"/>`
      : '';
    const w = round(radius[0] * scaleX),
      h = round(radius[1] * scaleY);
    const label = t(
      '예측 중심에서 벗어난 정도. 가로는 맥박, 세로는 수축기 혈압.',
      'Difference from forecast. Horizontal pulse, vertical systolic.',
    );
    return `<svg viewBox="0 0 306 177" role="img" aria-label="${label}" class="cd-box">
  <g transform="translate(150 84)">
   <rect x="${-w}" y="${-h}" width="${2 * w}" height="${2 * h}" stroke="#6be3d2" stroke-width="1.6" fill="#246664" fill-opacity=".42"/>
   <path d="M-124 0h248M0 -70v140" stroke="#8ab3c5" stroke-dasharray="3 3"/>
   <g font-size="12" fill="#d7ecfa"><text x="-4" y="-70" text-anchor="end">±${show(radius[1])} mmHg</text>
     <text x="120" y="83" text-anchor="end">±${show(radius[0])} bpm</text></g>
   <circle r="3.4" fill="#72f7d7"/>${marker}
  </g></svg>`;
  }
  S.CooldownPlot = Object.freeze({ trace, x, cursor, seek, beats, rectangle, show, signed, percent });
})(globalThis.HWMStudio);
