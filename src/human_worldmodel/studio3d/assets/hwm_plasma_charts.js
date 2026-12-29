/* All chart abscissas are minutes. Only symbols represent external samples. */
(function (S) {
  'use strict';
  const A = S.Appearance,
    P = S.Plasma;
  const { min, max, abs, round } = Math;
  const lineColor = '#66ead7',
    modelColor = '#ffb572',
    controlColor = '#93aecb';
  const fmt = (v, d = 1) => (v == null ? '—' : (abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d));
  const delta = (v, d = 2) => (v >= 0.5 * 10 ** -d ? '+' : '') + fmt(v, d);
  const limits = (r, d) => '[' + r.limits.map((x) => delta(x, d)).join(', ') + ']';
  const groups = {
    normal: ['물 · 정상 체중', 'Water · normal weight'],
    obesity: ['물 · 비만', 'Water · obesity'],
    low: ['유제품 적게', 'Low dairy'],
    high: ['유제품 많이', 'High dairy'],
    nichol: ['Nichol · 두 집단', 'Nichol · both groups'],
    eelderink: ['Eelderink · 두 방문', 'Eelderink · both visits'],
    overall: ['두 연구 평균', 'Both studies'],
  };
  const models = {
    joint: ['혈당 + 추적자', 'Glucose + tracer'],
    glucose: ['혈당 단독', 'Glucose only'],
    pooled_joint: ['이력 없이 두 지표', 'Pooled · both'],
    pooled_glucose: ['이력 없이 혈당', 'Pooled · glucose'],
    fixed: ['기존 유입식', 'Fixed solver'],
    empirical: ['학습 집단 평균', 'Training mean'],
    flat: ['일정 속도', 'Flat rate'],
    erlang: ['3단계 지연', '3-stage delay'],
  };
  const form = (t, k) => t(...models[k]);
  const group = (t, k) => t(...groups[k]);
  const points = (times) => times.map((_, i) => i);
  const start = 43,
    end = 424,
    bottom = 108,
    top = 10,
    width = 434;
  function pointer(e, g) {
    const svg = g.querySelector('svg');
    const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    return max(0, min(1, (point.x - start) / (end - start)));
  }
  function plot({ duration, lines, ticks, here, uncertainty = [], digits = 1, zero = false, tall = false }) {
    const xs = lines.flatMap((s) => s.y).concat(uncertainty.flatMap((s) => [s[1], s[2]]));
    const lo = zero ? min(0, ...xs) : min(...xs),
      hi = max(...xs);
    const band = max(hi - lo, 10 ** -digits),
      mid = (lo + hi) * 0.5;
    const floor = mid - 0.59 * band,
      span = 1.18 * band;
    const high = top + (tall ? -5 : 0),
      base = bottom + (tall ? 40 : 0);
    const X = (t) => start + ((end - start) * t) / duration,
      Y = (y) => base - ((base - high) * (y - floor)) / span;
    const stroke = (x, y, q, h, c, w = 1, attr = '') =>
      `<path d="M${x} ${y}L${q} ${h}" fill="none" stroke="${c}" stroke-width="${w}" ${attr}/>`;
    const label = (x, y, n, anchor = 'middle') =>
      `<text x="${x}" y="${y}" fill="#a6bdd0" font-size="12" text-anchor="${anchor}">${n}</text>`;
    const dot = (x, y, r, c, border = '#0b1a28') =>
      `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="${border}" stroke-width="1.3"/>`;
    let out = '';
    for (const v of [lo, mid, hi].filter((v, i) => hi !== lo || i === 1)) {
      out += stroke(start, Y(v), end, Y(v), '#254257') + label(start - 7, Y(v) + 4, fmt(v, digits), 'end');
    }
    for (let j = 0; j < ticks.length; j++) {
      const [m, s] = ticks[j];
      out += label(X(m), base + 16, s, j === ticks.length - 1 ? 'end' : j ? 'middle' : 'start');
    }
    if (lo < 0 && hi > 0) out += stroke(start, Y(0), end, Y(0), '#466171');
    for (const p of uncertainty) {
      const x = X(p[0]),
        a = Y(p[1]),
        b = Y(p[2]);
      out += stroke(x, a, x, b, '#8fbdc5', 1.1);
      for (const y of [a, b]) out += stroke(x - 3, y, x + 3, y, '#8fbdc5');
    }
    out += stroke(X(here), high, X(here), base, '#c8def3', 1, 'stroke-dasharray="2 3"');
    for (const { t, y, color = lineColor, dots, fill, dash, bar } of lines) {
      if (bar) {
        for (let i = 0; i < t.length; i++) {
          const x = X(t[i]) + bar * 3.25;
          out += stroke(x, Y(0), x, Y(y[i]), color, 5.6, 'opacity="' + (t[i] === here ? 1 : 0.73) + '"');
        }
        continue;
      }
      const path = y.map((v, i) => fmt(X(t[i]), 2) + ',' + fmt(Y(v), 2)).join(' ');
      if (fill)
        out += `<polygon points="${start},${base} ${path} ${end},${base}" fill="${color}" opacity=".06"/>`;
      if (!dots)
        out += `<polyline points="${path}" fill="none" stroke="${color}" stroke-width="${dash ? 1.45 : 2.2}" stroke-linejoin="round" ${dash ? 'stroke-dasharray="5 4"' : ''}/>`;
      if (dots) out += t.map((m, i) => dot(X(m), Y(y[i]), here === m ? 5.5 : 3.7, color)).join('');
      else if (!dash) {
        const i = t.indexOf(here);
        if (i >= 0) out += dot(X(here), Y(y[i]), 4.5, color);
      }
    }
    return `<svg viewBox="0 0 ${width} ${base + 22}" aria-hidden="true">${out}</svg>`;
  }
  function day(current, base, index, clock, manual = null) {
    const total = current.n,
      seq = points(Array(total + 1).fill(0));
    const lines = [{ t: seq, y: Array.from(current.data.glucose), color: lineColor, fill: true }];
    if (
      base?.data.glucose?.length === seq.length &&
      base.data.glucose.some((v, j) => abs(v - lines[0].y[j]) > 0.005)
    )
      lines.unshift({ t: seq, y: Array.from(base.data.glucose), color: controlColor, dash: true });
    const paired = lines.length === 2;
    if (manual != null) lines.push({ t: [index], y: [manual], color: modelColor, dots: true });
    return {
      graph: plot({
        duration: total,
        here: index,
        ticks: [0, 0.25, 0.5, 0.75, 1].map((v) => [total * v, clock(round(total * v))]),
        lines,
        tall: true,
      }),
      paired,
    };
  }
  function study({ arm, key, index, raw, whiskers }, kind) {
    const r = A.score()[kind][arm],
      fit = r.fits[key],
      rate = kind === 'rate';
    const data = raw ? r.y : rate ? r.obs.map((v) => v * 100) : r.obs;
    const lines = [],
      unit = raw ? r.unit : rate ? '%' : 'Δ mg/dL';
    if (rate) {
      if (!raw) lines.push({ t: r.t, y: fit.q.map((v) => 100 * v), color: modelColor, bar: 1 });
      lines.push({ t: r.t, y: data, color: lineColor, dots: raw, bar: raw ? 0 : -1 });
    } else {
      if (fit)
        lines.push({
          t: points(fit.path),
          y: raw ? fit.path.map((v) => r.y[0] + v / P.example) : fit.path,
          color: modelColor,
        });
      lines.push({ t: r.t, y: data, color: lineColor, dots: true });
    }
    const uncertainty = !whiskers
      ? []
      : r.t.map((minute, i) => [
          minute,
          ...(raw ? [r.lo[i], r.hi[i]] : r.bounds[i].map((v) => (rate ? v * 100 : v))),
        ]);
    const digits = raw && unit === 'µmol/min' ? 0 : raw ? 2 : 1;
    const graph = plot({
      duration: 120,
      lines,
      ticks: [0, 30, 60, 90, 120].map((t) => [t, t]),
      here: r.t[index],
      zero: rate,
      uncertainty,
      digits,
    });
    return {
      graph,
      unit,
      observed: fmt(data[index], digits),
      model: !fit
        ? '—'
        : rate && raw
          ? fmt(fit.values[index], 3) + ' g/min'
          : fmt(lines[0].y[rate ? index : r.t[index]], digits),
    };
  }
  function table(t, scope, selected) {
    const { rate, glucose } = A.score(),
      d = rate[scope],
      m = glucose[scope];
    const digits = [4, 2];
    const scores = (row, i, k) => {
      const v = row.errors[k];
      if (v === undefined) return '<td>—</td>';
      const best = v === min(...Object.values(row.errors));
      const peak = row.peaks ? `<small>${row.peaks[k]}</small>` : '';
      return `<td${best ? ' class="pm-best"' : ''}>${fmt(v, digits[i])}${peak}</td>`;
    };
    const tr = A.keys
      .map(
        (k) =>
          `<tr data-fit="${k}" class="${selected === k ? 'pm-focus' : ''}"><th scope="row"><button type="button" data-pm="pick-${k}">${form(t, k)}</button></th>${scores(d, 0, k)}${scores(m, 1, k)}</tr>`,
      )
      .join('');
    const c = t('오차가 작을수록 좋습니다.', 'Smaller errors are better.');
    const note = d.peaks
      ? t(
          '작은 숫자는 표본 정점 시각(분)입니다. 관측 유입 ',
          'Small numbers give sampled peaks in minutes. Observed rate ',
        ) +
        d.peaks.observed +
        t('분 · 혈당 ', ', glucose ') +
        m.peaks.observed +
        t('분.', ' min.')
      : '';
    return `<p class="pm-sub">${c} ${note} ${t('모형을 누르면 곡선이 열립니다.', 'Select a model to see its curves.')}</p>
     <table aria-label="${t('모형별 오차', 'Model errors')}"><thead><tr><th>${t('모형', 'Model')}</th><th>${t('유입', 'Timing')} D</th><th>MAE <i>mg/dL</i></th></tr></thead><tbody>${tr}</tbody></table>
     <h4>${t('두 지표 학습 − 혈당 단독', 'Joint minus glucose only')}</h4>
     <div class="pm-limit"><span>D</span><strong>${delta(d.delta, 4)}</strong><span>${limits(d, 4)}</span>
     <span>mg/dL</span><strong>${delta(m.delta)}</strong><span>${limits(m, 2)}</span></div>
     <p class="pm-sub">${t('음수는 오차 감소입니다. 대괄호는 그래프를 읽을 때 생길 수 있는 오차를 반영한 범위입니다.', 'Negative values favour joint training. Brackets allow for uncertainty in reading the plots.')}</p>`;
  }
  S.PlasmaCharts = Object.freeze({ day, study, table, group, form, fmt, delta, pointer });
})(globalThis.HWMStudio);
