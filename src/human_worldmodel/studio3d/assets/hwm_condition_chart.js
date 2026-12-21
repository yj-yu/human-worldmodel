/* The updated band begins strictly AFTER the most recent reveal. Early
 * points are observations. We do not render smoothed history as predictions. */
(function (S) {
  'use strict';
  const num = (x) => Number(x).toFixed(1);
  const range = (lo, hi) => num(lo) + ' – ' + num(hi);
  const compact = (n) => +n.toFixed(3);
  function summary(r, i, j, t) {
    const label = j ? t('심박', 'Pulse') : t('혈당', 'Glucose');
    const unit = j ? 'bpm' : 'mg/dL';
    const start = r.prior.mean[i][j],
      mid = r.updated.mean[i][j];
    const width = range(r.updated.low[i][j], r.updated.high[i][j]);
    const change = mid - start;
    const delta = (change >= 0.05 ? '+' : '') + num(Math.abs(change) < 0.05 ? 0 : change);
    return { label, unit, mid: num(mid), delta, width, lead: '+' + (i + 1) * 5 + t('분', ' min') };
  }
  function graph(r, last, index, channel, show, t) {
    const { limit, n, updated: u, prior: p, draws } = r;
    const col = (v) => v.slice(0, limit).map((y) => y[channel]);
    const remaining = (v) => col(v).slice(n);
    const obs = r.early.map((v) => v[channel]);
    const before = [last[channel], ...col(p.mean)],
      future = remaining(u.mean);
    const paths = show ? draws.map(remaining) : [];
    const values = [
      ...obs.filter(Number.isFinite),
      ...before,
      ...remaining(u.low),
      ...remaining(u.high),
      ...paths.flat(),
    ];
    const step = Math.ceil(Math.max(20, Math.max(...values) - Math.min(...values)) / 40) * 10;
    const low = Math.floor((Math.min(...values) - step * 0.2) / step) * step;
    const count = Math.ceil((Math.max(...values) + step * 0.2 - low) / step);
    const x = (i) => compact(((i + 1) * 100) / limit),
      y = (v) => compact(100 - (100 * (v - low)) / (step * count));
    const line = (a, offset) => a.map((v, i) => x(i + offset) + ',' + y(v)).join(' ');
    const band = line(remaining(u.high), n) + ' ' + line(remaining(u.low), n).split(' ').reverse().join(' ');
    const path = (type, values, offset = n) => `<polyline class="cd-${type}" points="${line(values, offset)}" />`;
    const marker = (type, i, v) => `<i class="cd-${type}" style="left:${x(i)}%;top:${y(v)}%"></i>`;
    const ticks = Array.from({ length: count + 1 }, (_, k) => low + k * step);
    const min = t('분', ' min');
    const { label, lead, unit, mid, width } = summary(r, index, channel, t);
    const fmt = (s) => (s === 0 ? t('식사', 'Meal') : '+' + s + (s === limit * 5 ? min : ''));
    const stride = limit > 18 ? 6 : 3;
    const times = Array.from({ length: Math.floor(limit / stride) + 1 }, (_, k) => stride * k)
      .filter((v) => v <= limit - stride * 0.7)
      .concat(limit);
    const html = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
  <rect x="0" y="0" height="100" width="${x(n - 1)}" fill="#637e9821"/>
  ${ticks.map((v) => `<path d="M0 ${y(v)}H100" />`).join('')}
  ${times.map((k) => `<path d="M${x(k - 1)} 0V100" />`).join('')}
  <polygon points="${band}" fill="url(#cd-shade)" />
  <defs><linearGradient id="cd-shade" x2="0" y2="1"><stop stop-color="#30cdaf" stop-opacity=".21" /><stop offset=".54" stop-color="#6afad5" stop-opacity=".09" /><stop offset="1" stop-color="#3bc5c4" stop-opacity=".21" /></linearGradient></defs>
  ${path('bound', remaining(u.high))}${path('bound', remaining(u.low))}
  ${paths.map((a) => path('draw', a)).join('')}
  ${path('prior', before, -1)}
  ${path('updated', future)}
  <path class="cd-now" d="M${x(n - 1)} 0V100" />
  <path class="cd-cross" d="M${x(index)} 0V100" />
 </svg>
 ${ticks.map((v) => `<span class="cd-y" style="top:${y(v)}%">${v}</span>`).join('')}
 ${times.map((k) => `<span class="cd-x" style="left:${x(k - 1)}%">${fmt(k * 5)}</span>`).join('')}
 ${obs.map((v, i) => (v === null ? '' : marker('reading', i, v))).join('')}
 ${marker('pick', index, u.mean[index][channel])}`;
    return {
      html,
      description:
        label + ' · ' + lead + ' · ' + mid + ' ' + unit + ' · ' + t('시점별 90% 범위 ', 'Pointwise 90% ') + width,
    };
  }
  function table(r, i, t) {
    return [0, 1]
      .map((j) => {
        const { label, unit, mid, delta, width } = summary(r, i, j, t);
        return `<div class="cd-card">
  <div class="ds-row"><b>${label}</b><span>${unit}</span></div>
  <div class="cd-main"><strong>${mid}</strong><b>${delta}</b></div>
  <div class="ds-row"><span>90%</span><b>${width}</b></div>
  <div class="ds-row"><span>${t('갱신 전', 'Prior')}</span>${num(r.prior.mean[i][j])}</div>
  <div class="ds-row"><span>${t('GRU 처음', 'Initial GRU')}</span>${num(r.first[i][j])}</div>
  <div class="ds-row"><span>${t('GRU 재실행', 'Rerun GRU')}</span>${num(r.rerun[i - r.n][j])}</div>
 </div>`;
      })
      .join('');
  }
  S.ConditionChart = Object.freeze({ num, summary, graph, table });
})(globalThis.HWMStudio);
