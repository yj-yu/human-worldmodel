/* The shared clock is minute-based. Only the twelve five-minute sensor
 * endpoints carry probability mass. Connecting segments are guides. */
(function (S) {
  'use strict';
  const pct = (p) => (100 * p).toFixed(1) + '%';
  const f = (x) => Number(x.toFixed(1));
  const clockColor = '#9bb9cf',
    aqua = '#7ff4ce',
    amber = '#ffbf81',
    white = '#f6fbff';
  function chart(host, { t }, forecast, index, stats, alternative, meals) {
    const w = Math.max(252, Math.floor(host.clientWidth)),
      mobile = w < 480,
      h = mobile ? 188 : 214;
    const left = 35,
      right = w - 15,
      top = 14,
      base = h - 42;
    const a = forecast.path(index),
      b = alternative?.forecast.path(index);
    const hit = a.findIndex((v, i) => i > 0 && v >= stats.target),
      known = forecast.observed.length;
    const missing = (i) => i > 0 && i <= known && forecast.observed[i - 1] === S.Passage.gap;
    const given = (i) => i <= known && !missing(i);
    const gaps = forecast.observed.flatMap((v, i) => (v === S.Passage.gap ? [i + 1] : []));
    const purple = '#d4b1ff';
    const samples = Array.from({ length: 32 }, (_, i) => forecast.path((129 * i + 53) % S.Passage.count));
    const all = [
      ...a,
      ...(b || []),
      ...samples.flat(),
      ...forecast.mu,
      stats.target,
      ...gaps.flatMap((i) => [forecast.mu[i] - forecast.sd[i], forecast.mu[i] + forecast.sd[i]]),
    ];
    const low = Math.min(...all),
      high = Math.max(...all),
      step =
        [5, 10, 15, 20, 25, 40, 50, 75, 100, 150, 200, 300, 500, 1000].find((k) => (high - low) / k <= 5) ??
        10 ** Math.ceil(Math.log10((high - low) / 5));
    const lo = Math.floor((low - 0.12 * step) / step) * step,
      hi = Math.ceil((high + 0.12 * step) / step) * step;
    const x = (i) => left + ((right - left) * i) / 12,
      y = (q) => top + ((base - top) * (hi - q)) / (hi - lo);
    const line = (x1, y1, x2, y2, c, dash = '') =>
      `<path d="M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}" fill="none" stroke="${c}" stroke-dasharray="${dash}"/>`;
    const text = (x1, y1, v, align = 'middle', color = clockColor) =>
      `<text x="${f(x1)}" y="${f(y1)}" fill="${color}" font-size="11" text-anchor="${align}">${v}</text>`;
    const series = (v, c, width, alpha = 1, dash = '') =>
      `<path d="M${v.map((p, j) => f(x(j)) + ' ' + f(y(p))).join('L')}" stroke="${c}" stroke-width="${width}" stroke-opacity="${alpha}" fill="none" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="${dash}"/>`;
    let content = `<rect x="${left}" y="${top - 3}" width="${right - left}" height="${base - top + 3}" rx="3" fill="#0d1e2c"/>`;
    if (known)
      content += `<rect x="${left}" y="${top - 3}" width="${x(known) - left}" height="${base - top + 3}" fill="#f2fbff" opacity=".055"/>`;
    const goal = y(stats.target);
    content += `<rect x="${left}" y="${top - 3}" width="${right - left}" height="${goal - top + 3}" fill="#ffb975" opacity=".05"/>`;
    for (let tick = 0; tick <= 9; tick++) {
      const k = lo + tick * step;
      if (k > hi) break;
      const label = Math.abs(k) >= 10000 ? k / 1000 + 'k' : k;
      content += line(left, y(k), right, y(k), '#1d3546') + text(left - 7, y(k) + 4, label, 'end');
    }
    for (let k = 0; k <= 12; k += mobile ? 3 : 2) {
      content += line(x(k), top, x(k), base, '#21394c', '1 4') + text(x(k), h - 8, k ? '+' + 5 * k : '0');
    }
    for (const v of samples) content += series(v, '#7baed4', 1.05, 0.23);
    content += line(left, goal, right, goal, amber, '5 4');
    // Avoid painting the generated values as new observations.
    content += series(forecast.mu, '#bfdaef', 1.4, 0.86, '3 4');
    content += series(a, aqua, 2.2);
    for (let j = 1; j <= known; j++)
      if (given(j) && given(j - 1)) {
        content += `<path d="M${f(x(j - 1))} ${f(y(a[j - 1]))}L${f(x(j))} ${f(y(a[j]))}" fill="none" stroke="${white}" stroke-width="2.5"/>`;
      }
    if (b) content += series(b, amber, 2.3, 1, '7 3');
    for (let j = 0; j <= 12; j++) {
      if (missing(j)) {
        const cx = f(x(j)),
          cy = f(y(a[j])),
          top = y(forecast.mu[j] + forecast.sd[j]),
          bottom = y(forecast.mu[j] - forecast.sd[j]);
        content += `<g data-missing="${j * 5}">${line(cx, top, cx, bottom, purple)}${line(cx - 4, top, cx + 4, top, purple)}${line(cx - 4, bottom, cx + 4, bottom, purple)}
        <path d="M${cx} ${cy - 5}l5 5-5 5-5-5Z" stroke="${purple}" stroke-width="1.8" fill="#0d1e2c"/></g>`;
      } else
        content += `<circle cx="${f(x(j))}" cy="${f(y(a[j]))}" r="${given(j) ? 3 : 1.9}" fill="${given(j) ? white : aqua}"/>`;
    }
    for (const r of meals)
      if (r.at < 60) {
        content += `<rect x="${x(r.at / 5)}" y="${base + 7}" width="${Math.max(1, x(Math.min(60, r.at + r.minutes) / 5) - x(r.at / 5))}" height="4" rx="2" fill="${aqua}" opacity=".66"/>`;
      }
    if (hit >= 0) {
      const cx = f(x(hit)),
        cy = f(y(a[hit]));
      content += `<circle cx="${cx}" cy="${cy}" r="10" fill="${amber}" fill-opacity=".18"/><circle cx="${cx}" cy="${cy}" r="${missing(hit) ? 8 : 4.6}" stroke="${missing(hit) ? amber : '#102030'}" stroke-width="1.6" fill="${missing(hit) ? 'none' : amber}"/>`;
    }
    const label =
      t('가정한 센서 경로와 첫 도달 · 기준 ', 'Simulated paths and first visit · Level ') +
      f(stats.target) +
      ' mg/dL · ' +
      (hit > 0 ? '+' + hit * 5 + t('분', ' min') : t('미도달', 'Not reached')) +
      (gaps.length ? t(' · 누락된 분 ', ' · Missing minutes ') + gaps.map((j) => 5 * j).join(', ') : '');
    host.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}">${content}<path data-hair stroke="#eef6ff" stroke-opacity=".9" stroke-width="1" d="M0 ${top - 2}V${base + 15}"/></svg>`;
    const hair = host.querySelector('[data-hair]');
    return {
      hit: hit < 0 ? null : hit * 5,
      a,
      b,
      move: (t) => hair.setAttribute('transform', 'translate(' + x(t / 5) + ',0)'),
      minute: (event) => {
        const rect = host.getBoundingClientRect();
        return (
          Math.round(
            12 *
              Math.max(0, Math.min(1, (((event.clientX - rect.left) * w) / rect.width - left) / (right - left))),
          ) * 5
        );
      },
    };
  }
  function bars(t, v) {
    const highest = Math.max(0.04, v.none, ...v.first);
    return [...v.first, v.none]
      .map((p, i) => {
        const label = i < 12 ? '+' + (i + 1) * 5 + t('분', ' min') : t('미도달', 'No visit');
        const detail = label + ' · ' + pct(p) + (i < 12 ? t(' · 누적 ', ' · By then ') + pct(v.by[i]) : '');
        const scale = Math.max(p ? 2 : 0, (p * 100) / highest);
        return `<button type="button" data-bin="${i}" title="${detail}" aria-label="${detail}"><span><i style="height:${scale}%"></i></span><small>${i < 12 ? (i + 1) * 5 : t('없음', 'None')}</small></button>`;
      })
      .join('');
  }
  S.PassagePlot = Object.freeze({ chart, bars, pct });
})(globalThis.HWMStudio);
