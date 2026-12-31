/* Forecast timing, two future averages, and held-out diagnostic tables. */
(function (S) {
  'use strict';
  const D = S.RollingData,
    P = S.EffortPlot,
    M = S.RollingEffort;
  const { num, signed } = P;
  const labels = (t) => ({
    history: t('호흡·맥박 이력', 'Breath & pulse history'),
    fusion: t('근전도 + 가속도', 'EMG + motion'),
    network: t('신경망 3개 평균', 'Three networks'),
    emg: t('근전도 추가', 'Add EMG'),
    motion: t('가속도 추가', 'Add motion'),
    last: t('직전 30초', 'Last 30 s'),
    mean: t('직전 2분 평균', 'Prior mean'),
    recorded: t('관측 평균', 'Observed mean'),
    prior: t('최근 관측', 'Last reading'),
    placebo: t('더 이른 센서', 'Earlier sensors'),
  });
  const key = (color, text) => `<span><i style="background:${color}"></i>${text}</span>`;
  const cyan = '#6fe9ce',
    blue = '#8dbcd7',
    orange = '#ffc68f',
    purple = '#ccaaff';
  const symbol = (x) => signed(x, 0);
  const line = (x, y, w, h, ink, thick = 1, more = '') =>
    `<path d="M${x} ${y}L${w} ${h}" stroke="${ink}" stroke-width="${thick}" fill="none" stroke-linecap="round" ${more}/>`;
  const dot = (x, y, color, size = 3) => `<circle cx="${x}" cy="${y}" r="${size}" fill="${color}"/>`;
  const label = (x, y, value, anchor = 'middle', css = '') =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" ${css}>${value}</text>`;
  const startX = 49,
    width = 452;
  const x = (v, at) => startX + ((at - v.start) / (v.end - v.start)) * width;
  function elapsed(v, pixel) {
    return pixel < startX - 1 || pixel > startX + width + 1
      ? null
      : Math.max(
          v.start,
          Math.min(v.end, Math.round(v.start + ((pixel - startX) / width) * (v.end - v.start))),
        );
  }
  function plot(t, c, v, j) {
    const f = v.focus;
    if (!f) return `<p class="ys-small">${t('첫 15초 측정 중', 'Collecting the first 15 s')}</p>`;
    const data = new Map(),
      signal = new Map(),
      range = [];
    const method = v.method,
      probe = v.trial?.paths[v.requested],
      ref = method === 'history' ? 'last' : 'history';
    const coord = (at) => x(v, at);
    // Only completed measurements from the time-filtered view.
    for (const r of v.list) {
      const point = r.issued + 60;
      const series = r.paths[method] ?? r.paths.history;
      data.set(point, series[0][j]);
      r.target.forEach((a, i) => signal.set(point + 30 * i, a[j]));
    }
    const selected = f.paths[method],
      compare = f.paths[ref],
      post = f.issued + 45;
    range.push(
      ...data.values(),
      ...signal.values(),
      ...selected.map((a) => a[j]),
      ...compare.map((a) => a[j]),
    );
    if (probe) range.push(...probe.map((a) => a[j]));
    const a = Math.min(...range),
      b = Math.max(...range);
    const margin = Math.max((b - a) * 0.17, [45, 45, 1, 1, 2][j]),
      lo = Math.max(0, a - margin),
      hi = b + margin;
    const y = (value) => 151 - ((value - lo) / (hi - lo)) * 125;
    let base = '',
      ink = '',
      dots = '';
    for (let i = 0; i < 3; i++) {
      const z = lo + ((hi - lo) * i) / 2;
      base +=
        line(startX, y(z), startX + width, y(z), '#284359', 1, 'stroke-dasharray="2 4"') +
        label(startX - 8, y(z) + 4, num(z, c.digits[j]), 'end');
    }
    const ticks = v.start === -120 ? [-120, -60, 0, 60, 120, 225] : [0, 30, 60, 90, 120];
    for (const at of ticks)
      base += label(
        coord(at),
        180,
        symbol(at) + (at === v.end ? ' s' : ''),
        at === v.end ? 'end' : at === v.start ? 'start' : 'middle',
      );
    const band = (t1, t2, color, opacity) =>
      `<rect x="${coord(t1)}" y="16" width="${coord(t2) - coord(t1)}" height="144" fill="${color}" fill-opacity="${opacity}" rx="3"/>`;
    base += band(post, post + 60, cyan, 0.07) + band(f.issued - 15, f.issued, blue, 0.11);
    base += line(coord(f.issued), 16, coord(f.issued), 159, blue, 1.3, 'stroke-dasharray="3 4"');
    function sweep(list, color) {
      const points = Array.from(list).sort((a, b) => a[0] - b[0]);
      let prev;
      for (const [at, val] of points) {
        if (prev && at - prev[0] <= 15)
          ink += line(coord(prev[0]), y(prev[1]), coord(at), y(val), color, 1.8, 'opacity=".68"');
        dots += dot(coord(at), y(val), color, 2.85);
        prev = [at, val];
      }
    }
    sweep(data, cyan);
    sweep(signal, orange);
    function spans(series, color, n, extras = '') {
      return series
        .map((row, i) => {
          const t0 = post + 30 * i,
            level = y(row[j]);
          return line(coord(t0) + 2.3, level, coord(t0 + 30) - 2.3, level, color, n, extras);
        })
        .join('');
    }
    ink += spans(compare, blue, 2.3, 'stroke-dasharray="4 3"') + spans(selected, cyan, 4);
    if (probe) ink += spans(probe, purple, 3.1);
    ink += spans(f.target, orange, 2.1);
    const headline = t(
      '15초마다 낸 30초 평균 예측과 관측',
      'Forecast and observed 30 s means on a 15 s grid',
    );
    return `<svg id="ys-rc-plot" viewBox="0 0 516 189" role="img" aria-label="${headline} · ${c.names[j]}">
    ${base}${ink}${dots}
    <g id="ys-rc-now" transform="translate(${coord(v.seconds)},0)">
    ${line(0, 12, 0, 161, '#e8f8ff', 1.4, 'opacity=".85"')}
    <path d="M-5 7h10L0 14Z" fill="#e8f8ff"/></g></svg>
    <div class="rc-key">${key(cyan, labels(t)[method])}${key(blue, labels(t)[ref])}${key(orange, t('관측', 'Observed'))}${probe ? key(purple, t('입력 변경', 'Edited')) : ''}</div>`;
  }
  function table(head, rows, cls = '') {
    return `<table class="rc-table ${cls}"><thead><tr>${head.map((s) => `<th scope="col">${s}</th>`).join('')}</tr></thead><tbody>${rows
      .map(
        (row) =>
          `<tr><th scope="row">${row[0]}</th>${row
            .slice(1)
            .map((s) => `<td>${s}</td>`)
            .join('')}</tr>`,
      )
      .join('')}</tbody></table>`;
  }
  const pair = (a, b) => symbol(a) + ' – ' + symbol(b);
  function summary(t, c, v, j) {
    const f = v.focus;
    if (!f) return '';
    const display = (x) => num(x, c.digits[j]),
      k = v.method,
      held = v.source === 'held';
    const baseline = k === 'history' ? 'last' : 'history';
    const data = f.paths[k],
      time = f.issued;
    const rows = data.map((row, i) => {
      const start = time + 45 + 30 * i;
      return [
        pair(start, start + 30),
        display(f.paths[baseline][i][j]),
        display(row[j]),
        display(f.target[i]?.[j]),
        num(f.errors[k][i]?.[j], c.digits[j] + 1),
      ];
    });
    const head = [
      's',
      k === 'history' ? t('직전', 'Last') : t('이력', 'History'),
      t('예측', 'Forecast'),
      t('관측', 'Measured'),
      held ? 'MAE' : t('절대오차', 'Abs. error'),
    ];
    return (
      table(head, rows, 'rc-values') +
      `<p class="ys-small">${t('굵은 선은 선택한 예측입니다. 점은 15초마다 예측한 첫 30초 구간의 중앙에 표시합니다.', 'Thick lines mark the selected forecast. Each mint dot marks the midpoint of a first 30 s forecast.')} ${held ? t('MAE는 사람별 절대오차의 평균입니다.', 'MAE averages absolute errors within people.') : ''}</p>`
    );
  }
  function results(t, c, j, grid) {
    const r = D.scores[grid],
      f = r.forecast,
      order = ['history', 'emg', 'motion', 'fusion', 'network', 'last', 'mean', 'placebo'];
    const k = f.methods.fusion,
      p = k.paired;
    const names = labels(t);
    const digits = j < 2 ? 2 : 3;
    const lo = Math.min(...order.map((k) => f.methods[k].mae[j]));
    const hi = Math.max(...order.map((k) => f.methods[k].mae[j]));
    const rows = order.map((rule) => {
      const x = f.methods[rule],
        value = x.mae[j];
      const color = value === lo ? cyan : rule === 'history' ? blue : rule === 'fusion' ? purple : '#7b9ab0';
      const bar = `<span class="ef-progress"><i style="width:${(100 * value) / hi}%;background:${color}"></i></span>`;
      return [names[rule], bar, num(value, digits), signed(x.bias[j], digits)];
    });
    const groups = {
      recent: t('직전 15초에 전환', 'Last 15 s'),
      later: t('앞으로 전환', 'Change still ahead'),
      history: t('과거에 전환', 'Earlier in history'),
      steady: t('전환 없음', 'Steady throughout'),
    };
    const by = Object.entries(groups).map(([name, label]) => {
      const g = r.state[name],
        x = g.methods;
      return [
        label,
        g.n,
        num(x.history.mae[j], digits),
        num(x.fusion.mae[j], digits),
        `<b class="${x.fusion.paired.delta[j] > 0 ? 'rc-plus' : 'rc-minus'}">${signed(x.fusion.paired.delta[j], digits)}</b>`,
      ];
    });
    return `<h3>${t('사람별 평균 절대오차', 'Mean absolute error by participant')} · ${c.units[j]}</h3>
    <p>${t('한 명의 모든 운동 기록을 학습에서 빼고 예측했습니다. 이를 열 번 반복해 사람별로 같은 가중치를 줬습니다.', 'All activities of one person were held out in each of ten folds. Each person has equal weight.')} ${f.people} ${t('명', 'people')} · ${f.n} ${t('구간', 'windows')}</p>
    ${table([t('예측 방식', 'Forecast'), '', 'MAE', t('편향', 'Bias')], rows, 'ef-results')}
    <div class="rc-result"><strong>${signed(p.delta[j], digits)} ${c.units[j]}</strong> · ${t('두 센서 추가 시 MAE 변화', 'MAE change with both sensors')}
    <p>${t('95% 구간', '95% interval')} [${signed(p.low[j], digits)}, ${signed(p.high[j], digits)}] · ${p.improved[j]}/${f.people} ${t('명에서 개선', 'improved')}</p></div>
    <h3>${t('운동이 바뀐 시점별 오차', 'Errors by timing of activity change')}</h3>
    ${table([t('전환', 'Change'), 'n', t('이력', 'History'), t('센서', 'Sensors'), 'Δ'], by)}
    <p class="ys-small">${t('음수는 오차가 줄었다는 뜻입니다. 전환 시점은 검증할 때만 구분했습니다. 다른 활동으로 바뀔 예정이라는 정보는 모델에 주지 않습니다.', 'Negative differences mean lower error. Timing groups were assigned for scoring. Models have no access to future commands.')}</p>
    <p class="ys-small">${t('주요 비교는 호흡·맥박 이력에 근전도와 가속도를 함께 더했을 때의 산소 섭취량입니다. 7.5초 이동 검사는 같은 기록과 모델을 다시 씁니다.', 'The primary comparison tests both sensors versus history for oxygen uptake. The 7.5 s offset reuses the same recordings and models.')}</p>`;
  }
  function alerts(t, grid, sensor, cut, decision = 'original') {
    const row = D.scores[grid],
      recent = decision !== 'original',
      kind = sensor === 'fusion' ? 'both' : sensor;
    const det = recent ? S.OnsetData.scores[grid][decision + '_' + kind] : row.detectors[sensor],
      ref = row.detectors.reference;
    const x = det.calls.find((r) => r.cut === cut),
      pct = (p) => num(100 * p, 2) + '%';
    const square = (k, v, color) => `<div style="--accent:${color}"><span>${k}</span><b>${v}</b></div>`;
    const groups = det.calibration.map((r) => [
      num(100 * r.lower, 0) + '–' + num(100 * r.upper, 0) + '%',
      r.n,
      r.events,
      pct(r.predicted),
      pct(r.observed),
    ]);
    const events = x.tp + x.fn,
      total = events + x.fp + x.tn;
    const label =
      decision === 'later'
        ? t('15초 더 관측한 뒤의 판정', 'Decisions after 15 extra seconds')
        : t('최근 15초의 운동 전환 감지', 'Activity changes in the last 15 seconds');
    const more = recent
      ? `<div class="rc-result">${t('적중한 전환의 지연 중앙값', 'Median latency for detections')} · ${x.latency.quartiles ? num(x.latency.quartiles[1], 1) + ' s' : '—'}
    <p>${t('평균 정밀도', 'Average precision')} ${num(det.ap, 3)} · ${t('정밀도', 'Precision')} ${x.pooledPrecision == null ? '—' : pct(x.pooledPrecision)}</p></div>
    ${S.OnsetView.comparison(t, grid, kind, cut)}`
      : '';
    return `<div class="ys-between"><h3>${label}</h3><small class="ys-kicker">${events} / ${total}</small></div>
    <div class="rc-counts">
    ${square(t('맞힌 전환', 'Detected changes'), x.tp, cyan)}${square(t('오경보', 'False alerts'), x.fp, orange)}
    ${square(t('놓친 전환', 'Missed changes'), x.fn, orange)}${square(t('전환 없음 적중', 'Correct negatives'), x.tn, blue)}</div>
    <div class="rc-result"><strong>${num(x.fpPerHour, 2)}</strong> ${t('회 · 평가 대상 운동 1시간당 오경보', 'false alerts per eligible hour')}
    <p>${t('놓친 비율', 'Miss rate')} ${pct(x.miss)} · ${t('오경보율', 'False positive rate')} ${pct(x.false)}</p></div>
    <p class="ef-caution">${t('전환을 많이 놓쳐 이 점수로 3D 운동을 자동 변경하지 않습니다. 낮은 점수도 안전을 의미하지 않습니다.', 'Frequent misses make automatic activity changes unreliable. Scores do not establish safety.')}</p>
    ${more}<h3>${t('예상한 빈도와 기록된 빈도', 'Predicted and recorded frequency')}</h3>
    ${table([t('점수', 'Score'), 'n', t('전환', 'Events'), t('예상', 'Predicted'), t('관측', 'Observed')], groups)}
    <p>${t('브라이어 점수', 'Brier score')} ${num(ref.brier, 6)} → ${num(det.brier, 6)}</p>
    <p class="ys-small">${t('브라이어 점수는 확률과 실제 발생 여부의 평균 제곱 차이입니다. 작을수록 좋습니다. 비교 기준은 학습 집단의 전환 빈도입니다.', 'The Brier score is the mean squared difference between predicted probabilities and outcomes. Lower is better. The reference uses event frequency in the training sample.')}</p>
    <p class="ys-small">${t('건수와 시간당 오경보는 합계로, 비율은 사람별로 가중해 계산했습니다. 참여자가 다섯 명 미만인 구간은 이웃 구간과 합쳤습니다.', 'Counts and false alerts per hour are pooled. Rates use participant weighting. Adjacent score bands were combined for small groups.')}</p>`;
  }
  S.RollingPlot = Object.freeze({ labels, plot, elapsed, x, summary, results, alerts, table });
})(globalThis.HWMStudio);
