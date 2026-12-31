/* Four disjoint sensor windows. Connecting segments guide the eye.
 * The shaded whiskers exist only where error widths were fitted. */
(function (S) {
  'use strict';
  const pct = (v) => (v * 100).toFixed(1) + '%';
  const fixed = (v) => v.toFixed(1);
  const signed = (v) => (Number(v.toFixed(1)) > 0 ? '+' : '') + Number(v.toFixed(1)).toFixed(1);
  const times = [0, 30, 60, 90, 120];
  const names = (t) => ({
    ridge: t('식사 시작 예측', 'At meal start'),
    carry: t('식전 맥박 유지', 'Hold baseline'),
    context: t('식전 맥박과 시각', 'Pulse and clock'),
    updated: t('실측 반영 예측', 'Learned correction'),
    neural: t('신경망 5개 평균', 'Five neural nets'),
    half: t('오차의 절반 반영', 'Half correction'),
    last: t('최근 맥박 유지', 'Last reading'),
    average: t('식전과 최근 평균', 'Baseline + last, averaged'),
    direct: t('맥박을 포함해 재학습', 'Direct regression'),
    noFood: t('음식 정보 없이 보정', 'Without food inputs'),
  });
  const order = [
    'updated',
    'neural',
    'ridge',
    'half',
    'last',
    'average',
    'carry',
    'noFood',
    'direct',
    'context',
  ];
  const at = (m, t) => (m === 0 ? t('식전', 'Before') : '+' + m + t('분', ' min'));
  function series(f, key, future) {
    const readings = [f.baseline, ...f.readings];
    return times.map((m, j) => {
      const i = j - f.k - 1;
      const measured = i < 0 ? readings[j] : future?.[j];
      return {
        m,
        i,
        j,
        measured,
        base: f.before[j - 1],
        value: i < 0 ? readings[j] : f.predictions[key][i],
        width: i >= 0 ? f.bands[key]?.[i] : null,
      };
    });
  }
  function graphic(fig, t, v, k, selected) {
    const w = Math.max(230, Math.round(fig.clientWidth)),
      h = w >= 430 ? 183 : 158;
    const first = 29 + (w - 32) / 10,
      step = (w - 32) / 5;
    const data = v
      .flatMap((r) => [r.base, r.measured, r.value + (r.width || 0), r.value - (r.width || 0)])
      .filter(Number.isFinite);
    const span = Math.max(...data) - Math.min(...data);
    const unit = span <= 16 ? 5 : span <= 34 ? 10 : span <= 68 ? 20 : span <= 114 ? 30 : 50;
    let lo = unit * Math.floor((Math.min(...data) - 0.5) / unit),
      hi = unit * Math.ceil((Math.max(...data) + 0.5) / unit);
    while (hi - lo < 3 * unit) {
      hi += unit;
      if (hi - lo < 3 * unit) lo -= unit;
    }
    const x = (j) => first + j * step,
      y = (z) => 10 + ((hi - z) * (h - 26)) / (hi - lo);
    const ticks = Array.from({ length: Math.round((hi - lo) / unit) + 1 }, (_, i) => lo + i * unit);
    const path = (l, c) => `<path d="M${l.map((a) => a.join(' ')).join('L')}" class="hbp-${c}" />`;
    const mid = (x(k) + x(k + 1)) / 2;
    const id = v[selected];
    const title = t(
      '가로축은 식사 시작 후 분, 세로축은 분당 맥박입니다.',
      'Minutes after the meal on the x axis. Beats per minute on the y axis.',
    );
    fig.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${title}">
     <rect x="${mid}" y="0" width="${w - mid}" height="${h - 5}" fill="#123648" opacity=".4" rx="5"/>
     ${ticks.map((a) => `<text x="22" y="${y(a) + 4}" text-anchor="end">${a}</text><path class="hbp-grid" d="M29 ${y(a)}H${w}"/>`).join('')}
     <path class="hbp-now" d="M${mid} 0V${h - 5}"/>
     <path class="hbp-focus" d="M${x(id.j)} 0V${h - 5}"/>
     ${v
       .filter((r) => r.width)
       .map((r) => {
         const top = y(r.value + r.width),
           bottom = y(r.value - r.width),
           dx = x(r.j);
         return `<rect x="${dx - 8}" y="${top}" width="16" height="${bottom - top}" rx="4" class="hbp-band"/><path class="hbp-cap" d="M${dx - 6} ${top}h12M${dx - 6} ${bottom}h12"/>`;
       })
       .join('')}
     ${path(
       v.map((r) => [x(r.j), y(r.j ? r.base : r.value)]),
       'initial',
     )}
     ${path(
       v.slice(k).map((r) => [x(r.j), y(r.value)]),
       'prediction',
     )}
     ${
       k
         ? path(
             v.slice(0, k + 1).map((r) => [x(r.j), y(r.value)]),
             'history',
           )
         : ''
     }
     ${v
       .map(
         (r) => `${r.j ? `<circle class="hbp-old" cx="${x(r.j)}" cy="${y(r.base)}" r="3"/>` : ''}
       ${r.i >= 0 ? `<circle class="hbp-dot" cx="${x(r.j)}" cy="${y(r.value)}" r="${r === id ? 6 : 4.6}"/>` : ''}
       ${Number.isFinite(r.measured) ? `<rect class="hbp-read" x="${x(r.j) - 4}" y="${y(r.measured) - 4}" width="8" height="8" rx="1"/>` : ''}`,
       )
       .join('')}
     </svg>`;
  }
  S.MealHeartGraph = Object.freeze({ names, order, times, signed, at, pct, fixed, series, graphic });
})(globalThis.HWMStudio);
