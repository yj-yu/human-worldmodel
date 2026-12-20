/* Causal prefix and future readout. No target determines the axis until
 * the user explicitly reveals later readings. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    A = S.MealSensor,
    B = S.SensorRecords;
  const colors = { fixed_update: '#72ebd2', timing: '#afacf9', action: '#ffbb79' };
  const name = (k, t) =>
    k === 'fixed_update'
      ? t('생리식 + 최근값', 'Model + latest')
      : k === 'timing'
        ? t('시각과 센서', 'Timing + sensor')
        : t('성분까지', 'With nutrients');
  const sign = (n, d = 1) => (n > 0 && Number(n.toFixed(d)) > 0 ? '+' : '') + n.toFixed(d).replace('-', '−');
  const round = (n) => Number(n.toFixed(1));
  const num = (n) => String(Number(n.toFixed(2)));
  const minute = (t, n) => t('식후 ' + num(n) + '분', '+' + num(n) + ' min');
  const axis = (t, n) => t(n + '분', n + ' min');
  function graph(t, { projection: p, record, method, revealed }, width, height) {
    const sm = width < 450;
    const { baseline, cutoff } = p;
    const seen = [
      { minute: 0, y: 0 },
      ...record.points
        .filter((r) => r.minute <= cutoff)
        .map((r) => ({ minute: r.minute, y: r.glucose - baseline })),
    ];
    const data = [p.at(cutoff)];
    for (let i = Math.floor(cutoff) + 1; i <= 120; i++) data.push(p.at(i));
    const targets = p.targets();
    const truth = revealed ? A.times.map((v) => B.later(record, v)) : [];
    const ys = [0, ...seen.map((r) => r.y), ...data.flatMap((v) => A.methods.map((k) => v[k]))];
    for (const r of targets)
      if (r.band[method]) {
        ys.push(r[method] - r.band[method], r[method] + r.band[method]);
      }
    for (const r of truth) if (r) ys.push(r.glucose - baseline);
    const bottom = Math.min(...ys),
      top = Math.max(...ys);
    const step =
      [5, 10, 15, 20, 25, 40, 50, 75, 100, 150, 200, 300, 500].find(
        (x) => x * (height < 184 ? 3 : 4) >= top - bottom,
      ) || 500;
    const lo = Math.floor(bottom / step) * step;
    const hi = Math.max(Math.ceil(top / step) * step, lo + 2 * step);
    const l = sm ? 34 : 42,
      w = width - l - (sm ? 15 : 26),
      h = height - 43;
    const x = (m) => round(l + (w * m) / 120);
    const y = (v) => round(13 + (h * (hi - v)) / (hi - lo));
    const line = (x1, y1, x2, y2, c = '#314555', d = '') =>
      `<path d="M${x1} ${y1}L${x2} ${y2}" fill="none" stroke="${c}" ${d}/>`;
    const dot = (a, b, r, c, border = '#0c1b2b') =>
      `<circle cx="${a}" cy="${b}" r="${r}" fill="${c}" stroke="${border}" stroke-width="1.45"/>`;
    const text = (a, b, s, anchor = 'middle', c = '#a8bfd2') =>
      `<text x="${a}" y="${b}" fill="${c}" text-anchor="${anchor}">${s}</text>`;
    const path = (points, color, weight, attrs = '') =>
      `<path d="M${points.map(([a, b]) => a + ' ' + b).join('L')}" fill="none" stroke="${color}" stroke-width="${weight}" stroke-linejoin="round" stroke-linecap="round" ${attrs}/>`;
    const c = colors[method];
    const caption =
      seen.length -
      1 +
      t('개 관측 · ', ' readings · ') +
      name(method, t) +
      ' · ' +
      targets.map((r) => minute(t, r.minute) + ' ' + sign(r[method])).join(' / ') +
      ' mg/dL';
    let svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${caption}" font-size="${sm ? 10 : 12}">
      <rect x="${l}" y="6" width="${x(cutoff) - l}" height="${h + 14}" fill="#316979" opacity=".23" rx="4"/>`;
    for (let i = lo; i <= hi; i += step) {
      svg +=
        line(l, y(i), x(120), y(i), i === 0 ? '#5a7283' : '#243b4c') + text(l - 7, y(i) + 4, sign(i, 0), 'end');
    }
    for (const v of [0, 30, 60, 90, 120]) {
      if (v === 60 || v === 120) svg += line(x(v), 7, x(v), h + 19, '#4b6478', 'stroke-dasharray="2 4"');
      svg += text(
        x(v) + (v === 120 ? 10 : 0),
        height - 6,
        v === 0 ? t('식전', 'Base') : axis(t, v),
        v === 120 ? 'end' : 'middle',
        v === 60 || v === 120 ? '#dcebf6' : '#97afc0',
      );
    }
    if (cutoff > 0) svg += line(x(cutoff), 6, x(cutoff), h + 19, '#84c5d9', 'stroke-dasharray="4 4"');
    for (const r of targets) {
      const b = r.band[method];
      if (!b) continue;
      const a = x(r.minute),
        high = y(r[method] + b),
        low = y(r[method] - b);
      svg +=
        line(a, high, a, low, c, 'stroke-width="8" opacity=".18"') +
        line(a, high, a, low, c, 'opacity=".86"') +
        line(a - 5, high, a + 5, high, c) +
        line(a - 5, low, a + 5, low, c);
    }
    for (const key of [...A.methods.filter((k) => k !== method), method]) {
      const chosen = key === method;
      svg += path(
        data.map((r) => [x(r.minute), y(r[key])]),
        colors[key],
        chosen ? 2.6 : 1.65,
        chosen ? '' : 'stroke-dasharray="4 5" opacity=".85"',
      );
      for (const r of targets) svg += dot(x(r.minute), y(r[key]), chosen ? 4.5 : 3, colors[key]);
    }
    if (seen.length > 1)
      svg += path(
        seen.map((r) => [x(r.minute), y(r.y)]),
        '#f4fbff',
        1.7,
      );
    for (const r of seen) svg += dot(x(r.minute), y(r.y), sm ? 2.85 : 3.6, '#effaff');
    for (const [i, r] of truth.entries()) {
      if (!r) continue;
      const a = x(A.times[i]),
        b = y(r.glucose - baseline);
      svg +=
        line(a, b, a, y(targets[i][method]), '#eef7ff', 'stroke-dasharray="3 3"') +
        dot(a, b, 6, '#112637', '#f2f9ff') +
        dot(a, b, 2.2, '#ffffff');
    }
    return svg + '</svg>';
  }
  function table(t, { projection, record, method, revealed }) {
    const estimates = projection.targets();
    const actuals = A.times.map((v) => (revealed ? B.later(record, v) : null));
    const columns = estimates.map(
      (v, i) =>
        `<span>${minute(t, v.minute)}${actuals[i] ? '<small>' + (actuals[i].minute === v.minute ? t('관측 ', 'Value ') : axis(t, num(actuals[i].minute)) + ' · ') + sign(actuals[i].glucose - record.baseline) + '</small>' : ''}</span>`,
    );
    return (
      `<div class="os-tr os-th"><span>${t('예측 방법', 'Predictor')}</span>${columns.join('')}</div>` +
      A.methods
        .map(
          (
            k,
          ) => `<button type="button" data-sense="method-${k}" style="--os-tint:${colors[k]}" aria-pressed="${method === k}" class="os-tr">
       <span><i></i>${name(k, t)}</span>${estimates
         .map((v, i) => {
           const a = actuals[i];
           return `<span>${sign(v[k])}${a ? '<small>' + t('오차 ', 'Error ') + Math.abs(v[k] - a.glucose + record.baseline).toFixed(1) + '</small>' : ''}</span>`;
         })
         .join('')}</button>`,
        )
        .join('')
    );
  }
  function interval(t, { projection, method }) {
    const estimates = projection.targets();
    if (!estimates[0].band[method]) return '';
    const spans = estimates.map(
      (r) => sign(r[method] - r.band[method]) + ' ~ ' + sign(r[method] + r.band[method]),
    );
    return `<div class="os-tr os-interval"><span>${t('90% 구간', '90% band')}</span><span>${spans[0]}</span><span>${spans[1]}</span></div>`;
  }
  S.SensorChart = Object.freeze({ graph, table, interval, colors, name, minute, num, sign });
})(globalThis);
