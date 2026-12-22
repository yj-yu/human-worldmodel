/* Compare predictions for a fixed end time. Never draw an unreleased
 * measurement or use it to select the axis limits. */
(function (S) {
  'use strict';
  const f = (v) => Number(v.toFixed(2));
  const label = (x, y, text, fill = '#b4c9da', align = 'middle') =>
    `<text x="${f(x)}" y="${f(y)}" text-anchor="${align}" fill="${fill}">${text}</text>`;
  const path = (points, css) => `<path d="${points}" ${css}/>`;
  const dot = (x, y, r, c, border = '#102033') =>
    `<circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="${c}" stroke="${border}" stroke-width="1.5"/>`;
  function dimensions(node, end) {
    const w = Math.max(246, node.clientWidth),
      small = w < 480;
    const recent = small ? 3 : 6,
      left = small ? 34 : 42,
      right = w - 24,
      dx = (right - left) / (end + recent);
    return { w, small, recent, left, right, dx, x: (i) => left + dx * (i + recent) };
  }
  function stepAt(node, clientX, end) {
    const { left, dx, recent, w } = dimensions(node, end);
    const rect = node.getBoundingClientRect();
    return Math.round((((clientX - rect.left) * w) / rect.width - left) / dx - recent);
  }
  function tracks(pieces, d, diary, end, y, origin, t, clock) {
    const { left, right, x, dx, recent } = d;
    const food = t('식사', 'Food'),
      motion = t('활동', 'Move');
    const strip = (i, dy, content, color, what) => {
      pieces.push(
        `<rect x="${f(x(i) + 0.5)}" y="${dy}" rx="2.2" width="${f(dx - 1)}" height="9" fill="${color}" opacity="${what === 'unknown' ? 0.18 : 0.92}" data-entry="${what}"><title>${content}</title></rect>`,
      );
    };
    [food, motion].forEach((name, k) => {
      const top = y + 14 * k;
      pieces.push(label(left - 5, top + 8, name, '#aeccdf', 'end'));
      pieces.push(path('M' + left + ' ' + (top + 4.5) + 'H' + right, 'stroke="#354b5b" stroke-dasharray="2 3"'));
      for (let i = -recent; i < end; i++) {
        const a = diary[i + 24];
        const data = k ? a?.slice(3) : a?.slice(0, 3);
        if (data?.every((v) => v === 0)) continue;
        const entry = data?.[0] != null;
        const detail =
          clock(origin + i * 5) + ' – ' + clock(origin + (i + 1) * 5) + '  ' + S.FeedbackView.activity(a, t);
        strip(
          i,
          top,
          detail,
          entry ? (k ? '#9cbbff' : '#f9c784') : '#94aec2',
          entry ? (k ? 'motion' : 'meal') : 'unknown',
        );
      }
    });
  }
  function draw(
    node,
    { t, series, history, arrived, mask, key, end, answer, origin, showBand, clock, diary, policy },
  ) {
    const channel = key === 'glucose' ? 0 : 1;
    const d = dimensions(node, end),
      { w, small, left, right, x, recent } = d;
    const show = policy !== 'blind';
    const h = (small ? 218 : 251) + (show ? 36 : 0);
    const top = 26,
      bottom = h - 29 - (show ? 36 : 0);
    if (show) node.dataset.tracks = 'diary';
    else delete node.dataset.tracks;
    const n = arrived.length;
    const issued = series.none.slice(0, end),
      active = series[mask].slice(0, end);
    const releases = [...history.slice(-recent - 1), ...arrived].map((pair) => pair[channel]);
    const values = [
      ...releases.filter(Number.isFinite),
      ...issued.map((r) => r[key]),
      ...active.map((r) => r[key]),
    ];
    if (answer !== null) values.push(answer);
    const low = active.map((p) => p[key] - p[key + '_radius']),
      high = active.map((p) => p[key] + p[key + '_radius']);
    if (showBand) values.push(...low, ...high);
    const min = Math.min(...values),
      max = Math.max(...values);
    const step =
      [2, 5, 10, 20, 40, 50, 100, 200, 500, 1000].find((k) => k * 4 >= max - min) || Math.ceil((max - min) / 4);
    const lo = Math.floor(min / step) * step,
      hi = Math.max(lo + step * 3, Math.ceil(max / step) * step);
    const y = (v) => bottom - ((bottom - top) * (v - lo)) / (hi - lo);
    const pt = (i, v) => f(x(i)) + ' ' + f(y(v));
    const line = (rows, colour, extra = '') =>
      path(
        'M' + rows.map((v, j) => pt(j + 1, v[key])).join('L'),
        `stroke="${colour}" stroke-width="2.25" stroke-linejoin="round" fill="none" ${extra}`,
      );
    const pieces = [];
    pieces.push(
      `<rect x="${left}" y="${top}" width="${f(x(n) - left)}" height="${bottom - top}" fill="#91b1ce" opacity=".065"/>`,
    );
    for (let v = lo; v <= hi; v += step) {
      pieces.push(label(left - 7, y(v) + 4, v, '#9fbace', 'end'));
      pieces.push(path('M' + pt(-recent, v) + 'H' + right, 'fill="none" stroke="#25394a"'));
    }
    const ticks = small ? [0, end / 2, end] : [0, end / 4, end / 2, (end * 3) / 4, end];
    for (const i of ticks) pieces.push(label(x(i), h - 7, i === 0 ? clock(origin) : '+' + i * 5));
    if (show) tracks(pieces, d, diary, end, bottom + 14, origin, t, clock);
    const mark = (i, c) =>
      path('M' + x(i) + ' ' + (h - 29) + 'V' + top, `fill="none" stroke="${c}" stroke-dasharray="3 4"`);
    pieces.push(mark(0, '#8aa7bd'));
    pieces.push(mark(n, '#82edcf'));
    pieces.push(label(Math.max(52, Math.min(w - 56, x(n))), 14, clock(origin + 5 * n), '#90f0cf'));
    if (showBand) {
      const band = [...low.map((v, i) => pt(i + 1, v)), ...high.map((v, i) => pt(i + 1, v)).reverse()];
      pieces.push(path('M' + band.join('L') + 'Z', 'fill="#63e8c2" opacity=".115"'));
    }
    pieces.push(line(issued, '#ffb478', 'stroke-dasharray="6 4"'));
    pieces.push(line(active, '#74f3cb'));
    pieces.push(dot(right, y(issued.at(-1)[key]), 4.8, '#ffb478'));
    pieces.push(dot(right, y(active.at(-1)[key]), 4.3, '#74f3cb'));
    for (const [i, v] of releases.entries())
      if (v !== null) {
        const p = x(i - recent);
        if (i && releases[i - 1] !== null)
          pieces.push(
            path(
              'M' + pt(i - recent - 1, releases[i - 1]) + 'L' + pt(i - recent, v),
              'stroke="#e5eef8" opacity=".65" fill="none"',
            ),
          );
        pieces.push(dot(p, y(v), i === releases.length - 1 ? 4.1 : 3.1, '#ecf4ff'));
      }
    if (answer !== null) pieces.push(dot(right, y(answer), 5, '#f8fbff', '#5c768e'));
    const name = t(
      '최초 예측, 도착한 관측과 갱신한 예측',
      'Original forecast, released readings and updated forecast',
    );
    node.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${name}" style="font-size:${small ? 10 : 11}px">${pieces.join('')}</svg>`;
  }
  function csv({ series, arrived, history, end, source, origin, clock, model, policy, answerPair }) {
    const columns = [
      'data_source',
      'model_sha256',
      'diary',
      'issue_clock',
      'updates_through_min',
      'forecast_clock',
      'lead_min',
      'mode',
      'prior_glucose_mg_dl',
      'prior_pulse_bpm',
      'nominal90_glucose_radius',
      'nominal90_pulse_radius',
      'released_glucose_mg_dl',
      'released_pulse_bpm',
      'absolute_error_glucose',
      'absolute_error_pulse',
    ];
    const text = [columns.join(',')];
    for (let i = 0; i < end; i++) {
      const visible = arrived[i] || (i + 1 === end ? answerPair : null);
      const lead = 5 * (i + 1);
      for (const mask of [...S.Feedback.masks, 'hold']) {
        let pred = series[mask]?.[i];
        if (mask === 'hold') {
          const previous = arrived.slice(0, i);
          const last = (j) => previous.findLast((a) => a[j] !== null)?.[j] ?? history.at(-1)[j];
          pred = { glucose: last(0), pulse: last(1) };
        }
        const error = (v, j) => (visible?.[j] == null ? '' : Math.abs(v - visible[j]));
        text.push(
          [
            source,
            model,
            policy,
            clock(origin),
            arrived.length * 5,
            clock(origin + lead),
            lead,
            mask,
            pred.glucose,
            pred.pulse,
            pred.glucose_radius,
            pred.pulse_radius,
            visible?.[0],
            visible?.[1],
            error(pred.glucose, 0),
            error(pred.pulse, 1),
          ].join(','),
        );
      }
    }
    return text.join('\r\n') + '\r\n';
  }
  S.FeedbackPlot = Object.freeze({ draw, csv, stepAt });
})(globalThis.HWMStudio);
