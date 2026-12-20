/* Clock-aligned comparison. Point labels refer to the right edge of a
 * five-minute bin. Gaps stay open. No smooth interpolation or patient bands. */
(function (S) {
  'use strict';
  const V = S.WorldView;
  const A = '#67e6ce',
    B = '#ffb17d',
    G = '#adbed4';
  const px = (v) => Number(v.toFixed(2));
  const signed = (x, t) => (x === 0 ? t('지금', 'Now') : (x > 0 ? '+' : '−') + Math.abs(x));
  const keys = ['glucose', 'hr'];
  const box = (w, h) => ({ x: (m) => px(37 + ((m + 120) / 240) * (w - 57)), top: 12, bottom: h - 26 });
  function plot(l, result, i, minute, w, h) {
    const width = Math.max(258, w),
      height = Math.max(100, h);
    const { x, top, bottom } = box(width, height);
    const hist = result.history.map((pair) => pair[i]);
    const values = (which) => [hist.at(-1), ...result[which].map((pair) => pair[i])];
    const a = values('a'),
      b = values('b'),
      c = result.c ? values('c') : null;
    const all = [...hist, ...a, ...b, ...(c || [])].filter(Number.isFinite);
    const lo = Math.min(...all),
      hi = Math.max(...all);
    const grid = [5, 10, 15, 20, 25, 40, 50, 75, 100, 150, 200, 300].find((g) => g * 3 >= (hi - lo) * 1.08) || 500;
    const min = Math.floor((lo - 0.06 * (hi - lo)) / grid) * grid;
    const max = Math.max(min + 2 * grid, Math.ceil((hi + 0.06 * (hi - lo)) / grid) * grid);
    const y = (v) => px(bottom - ((v - min) / (max - min)) * (bottom - top));
    const tick = height < 138 && max - min > 2 * grid ? grid * 2 : grid;
    const labels = [];
    for (let v = min; v <= max; v += tick) labels.push(v);
    const path = (row, base, ink, style = '', line = 2.3) => {
      const d = row
        .map((v, j) =>
          !Number.isFinite(v)
            ? ''
            : (j > 0 && Number.isFinite(row[j - 1]) ? 'L' : 'M') + x(base + 5 * j) + ' ' + y(v),
        )
        .join('');
      return `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${line}" ${style}/>`;
    };
    const pos = minute / 5;
    const dots = (v, m, color, r = 3.8) =>
      `<circle cx="${x(m)}" cy="${y(v)}" r="${r}" fill="${color}" stroke="#0b1b28" stroke-width="1.8"/>`;
    const point = (a, b) => V.pairedValues(keys[i], a, b, 1);
    const { before, after, delta } = point(a[pos], b[pos]);
    const label = `${l.name(keys[i])}, +${minute} ${l.t('분', 'min')}, A ${before}, B ${after}, B−A ${delta}${c ? ', C ' + c[pos].toFixed(1) : ''} ${V.unit(keys[i])}`;
    const xm = x(minute);
    const ghost =
      result.held > 0
        ? `<rect x="${x(-120)}" y="${top}" width="${x(result.held - 120) - x(-120)}" height="${bottom - top}" fill="#839db6" opacity=".075"/>`
        : '';
    const grad = (result.replay ? 'pr-fill-' : 'pp-fill-') + i;
    return `<svg width="100%" height="100%" role="img" aria-label="${label}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" data-x="${x(0)}" data-end="${x(120)}">
      <defs><linearGradient id="${grad}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="${A}" stop-opacity=".16"/><stop offset="1" stop-color="${A}" stop-opacity=".015"/></linearGradient></defs>
      ${ghost}
      <rect x="${x(0)}" y="${top}" width="${x(120) - x(0)}" height="${bottom - top}" fill="#36e7cb" opacity=".033"/>
      ${labels.map((v) => `<path d="M${x(-120)} ${y(v)}H${x(120)}" stroke="#334859" stroke-dasharray="2 4"/><text x="29" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('')}
      ${[-120, -60, 0, 60, 120]
        .map(
          (
            m,
          ) => `<path d="M${x(m)} ${top}V${bottom}" stroke="${m ? '#203846' : '#7897ad'}" stroke-dasharray="${m ? '1 5' : '3 3'}"/>
        <text x="${x(m)}" y="${height - 6}" text-anchor="middle" fill="${m ? G : '#f0fbff'}">${signed(m, l.t)}</text>`,
        )
        .join('')}
      <path d="M${x(0)} ${bottom}${a.map((v, j) => 'L' + x(j * 5) + ' ' + y(v)).join('')}L${x(120)} ${bottom}Z" fill="url(#${grad})"/>
      <g stroke-linecap="round" stroke-linejoin="round">
        ${path(hist, -115, G, '', 1.7)}
        ${hist.map((v, j) => (Number.isFinite(v) ? dots(v, -115 + j * 5, G, 2.45) : '')).join('')}
        ${path(a, 0, A)}
        ${path(b, 0, B, 'stroke-dasharray="5 5"', 2.4)}
        ${c ? path(c, 0, '#cab5ff', 'stroke-dasharray="1 5"', 2.7) : ''}
        <path d="M${xm} ${top - 4}V${bottom}" stroke="#ecf3ff" opacity=".82"/>
        ${dots(a[0], 0, '#e7f7ff')}
        ${dots(a[pos], minute, A, 5.5)}
        ${dots(b[pos], minute, B, Math.abs(y(b[pos]) - y(a[pos])) > 8 ? 5 : 3.15)}
        ${c ? `<circle cx="${xm}" cy="${y(c[pos])}" r="7.2" fill="none" stroke="#cab5ff" stroke-width="2"/>` : ''}
      </g>
    </svg>`;
  }
  // Draw the two action histories with the exact same x coordinates.
  // Missing channels have a dashed baseline, including an intentionally
  // withheld empty schedule. A meal tick is a timestamp, never a duration.
  function ribbons(l, result, w, minute) {
    w = Math.max(258, w);
    const { x } = box(w, 60);
    const line = (bins, mode, j) => {
      const y = 12 + 24 * j;
      const ink = j ? B : A;
      const entries = [...result.log.past, ...bins]
        .map((bin, k) => {
          const values = S.Rollout.encode(0, bin, k < 24 ? 'F' : mode);
          const at = (k - 24) * 5;
          const active = Math.min(
            1,
            values.slice(6, 11).reduce((s, v) => s + v, 0),
          );
          const width = px(x(at + 5) - x(at));
          const bar = (offset, fill, opacity) =>
            `<rect x="${x(at)}" y="${y + offset}" width="${width}" height="7" fill="${fill}" opacity="${opacity}"/>`;
          const meal = values[2]
            ? `<path d="M${x(at)} ${y - 7}l4 4 -4 4 -4 -4z" fill="#ffcf78" stroke="#081726" stroke-width="1"/>`
            : '';
          return (
            (values[11] ? bar(-4, '#c4aeff', values[11]) : '') +
            (active ? bar(-1, '#81baff', 0.35 + active * 0.65) : '') +
            meal
          );
        })
        .join('');
      return `<text x="23" y="${y + 4}" fill="${ink}" text-anchor="end" font-weight="700">${j ? 'B' : 'A'}</text>
      <path d="M${x(-120)} ${y}H${x(0)}" stroke="#435568"/>
      <path d="M${x(0)} ${y}H${x(120)}" stroke="${ink}" opacity=".52" stroke-dasharray="${mode === 'F' ? 'none' : '3 4'}"/>
      ${entries}`;
    };
    return `<svg width="100%" height="48" viewBox="0 0 ${w} 48" aria-hidden="true" preserveAspectRatio="none" data-x="${x(0)}" data-end="${x(120)}">
      ${line(result.log.future, 'F', 0)}${line(result.right.future, result.policy, 1)}
      <path d="M${x(0)} 0V48" stroke="#98b1c4" stroke-dasharray="3 3"/>
      <path d="M${x(minute)} 0V48" stroke="#e6f7ff" opacity=".65"/></svg>`;
  }
  function readout(l, result, i, minute) {
    const key = keys[i],
      j = minute / 5 - 1;
    const { before, after, delta } = V.pairedValues(key, result.a[j][i], result.b[j][i], 1);
    return `<div class="pp-signal"><b>${V.icon(i ? 'pulse' : 'chart', 16)} ${l.name(key)}</b> <small>${V.unit(key)}</small></div>
      <div class="pp-measures"><span>A <b>${before}</b></span><span>B <b>${after}</b></span><span>B−A <b>${delta}</b></span></div>`;
  }
  S.RolloutChart = Object.freeze({ plot, ribbons, readout });
})(globalThis.HWMStudio);
