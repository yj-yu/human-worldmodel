/* Compare two training objectives on fixed, held-person results. Local
 * refits have their own panel and never change the comparison numbers. */
(function (S) {
  'use strict';
  const { num, unit, names, colors } = S.HumetChart;
  const study = S.HumetData.trajectory;
  const scopes = ['paired', 'A', 'B'];
  const keys = ['observed', 'hourly', 'trajectory'];
  const labels = (t) => [t('실측', 'Observed'), t('한 시간씩', 'Hourly'), t('연속 예측', 'Rollout')];
  const group = (name) => (name === 'paired' ? 'B − A' : name);
  function paths(report, which) {
    const target = scopes[which];
    const actual = report[target === 'paired' ? 'gap' : target];
    const predictions = study.validation[target].predicted;
    return {
      target,
      keys,
      observed: actual,
      hourly: [actual[0], ...predictions.hourly],
      trajectory: [actual[0], ...predictions.trajectory],
    };
  }
  function metrics(t, { result: r, h, index: i }) {
    return keys
      .map(
        (k, j) =>
          `<div style="--ink:${colors[k]}"><small>${labels(t)[j]}</small><strong>${!h && j ? '—' : num(r[k][h][i], r.target === 'paired')}</strong></div>`,
      )
      .join('');
  }
  function readings(t, { result: r, h, index: i }) {
    const { target } = r;
    const mean = t('평균', 'Means');
    const asText = (k, j) => (k !== 'observed' && !h ? '—' : num(r[k][h][j], target === 'paired'));
    const row = (cells) => cells.map((u) => ' <span>' + u + '</span>').join('');
    const errors = study.validation[target].hourly_mae;
    const summary = !h
      ? t('정오의 실측값에서 예측을 시작합니다.', 'The forecasts start at the measured noon values.')
      : t('개인별 평균 절대오차', 'Individual MAE') +
        ' · ' +
        labels(t)[1] +
        ' ' +
        num(errors.hourly[h - 1][i]) +
        ' / ' +
        labels(t)[2] +
        ' ' +
        num(errors.trajectory[h - 1][i]) +
        ' ' +
        unit(i);
    return `<div class="ht-rowline"><b>${12 + h}:00 · ${group(target)} · ${mean}</b><small>${t('혈장', 'Plasma')}</small></div>
  <div class="ht-row ht-row-head">${row(['', ...labels(t)])}</div>
  ${names(t)
    .map(
      (v, j) =>
        `<div class="ht-row" data-selected="${i === j}">${row([v + ' <small>' + unit(j) + '</small>', ...keys.map((k) => asText(k, j))])}</div>`,
    )
    .join('')}
  <p>${summary}</p>`;
  }
  function scores(t, { index: i, result: r }) {
    const { validation: v, accounting, primary, initial, revised } = study;
    const [, a, b] = labels(t);
    const row = (label, x, y, selected = false) => {
      const delta = y - x;
      return `<div class="ht-score-row ${selected ? 'active' : ''}"><span>${label}</span><span>${num(x)}</span><span>${num(y)}</span><span>${num(delta, true)}</span></div>`;
    };
    const lower = t('작을수록 정확합니다.', 'Lower is more accurate.');
    const rows = scopes
      .map((name) => row(group(name), v[name].mae.hourly[i], v[name].mae.trajectory[i], name === r.target))
      .join('');
    const change = primary.difference,
      [lo, hi] = primary.fixed_interval;
    const note =
      i === 0
        ? t(
            `15명 중 ${primary.wins}명에서 차이 예측이 개선됐습니다. 평균 오차 변화는 ${num(change, true)} mg/dL, 사람 단위 재표집 95% 구간은 ${num(lo, true)} ~ ${num(hi, true)}였습니다.`,
            `The difference forecast improved for ${primary.wins} of 15. Mean error changed by ${num(change, true)} mg/dL. The 95% participant resampling interval was ${num(lo, true)} to ${num(hi, true)}.`,
          )
        : t(
            '보조 지표입니다. 혈당 재표집 결과를 적용하지 않습니다.',
            'Secondary outcome. The glucose interval does not apply.',
          );
    const header = `<div class="ht-score-row head"><span>${unit(i)}</span><span>${a}</span><span>${b}</span><span>${t('변화', 'Change')}</span></div>`;
    const detail = (key, desc) => row(desc, accounting.hourly[key][i], accounting.trajectory[key][i]);
    return `<h4>${names(t)[i]} · ${t('평균 절대오차', 'Mean absolute error')}</h4>
 <small>${t('1~4시간 평균', 'Mean over 1–4 h')} · ${lower}</small>
 ${header}${rows}<p>${note}</p>
 <h4>${t('오차가 얼마나 상쇄됐나', 'How much error cancels?')}</h4>
 <small>${t('같은 방향으로 틀리면 뺄 때 일부가 사라집니다.', 'Errors in the same direction partly cancel in subtraction.')}</small>
 ${header}${detail('sum', t('A와 B 합', 'A + B'))}${detail('removed', t('상쇄', 'Removed'))}${detail('gap', t('남은 양', 'Remaining'))}
 <h4>${t('13시 실측값으로 예측을 갱신하면', 'After updating at 13:00')}</h4>
 <small>${t('두 점심의 차이 · 14~16시 평균 절대오차', 'B − A · Mean absolute error for 14:00–16:00')}</small>
 <div class="ht-replacement"><div class="ht-score-row head"><span>${unit(i)}</span><span>${t('갱신 전', 'Before')}</span><span>${t('갱신 후', 'After')}</span><span>${t('변화', 'Change')}</span></div>
 ${row(a, initial.hourly[i], revised.hourly[i])}${row(b, initial.trajectory[i], revised.trajectory[i])}</div>`;
  }
  function diagnostic(t, model) {
    if (!model.training)
      return t('학습 중 매 시각 직전 실측값을 사용했습니다.', 'Training used the measured state at every step.');
    const { iterations, losses } = model.training,
      high = losses[0],
      low = losses.at(-1);
    const path = losses
      .map((v, i) =>
        [
          ((i * 146) / iterations + 2).toFixed(2),
          (33 - (30 * (v - low)) / Math.max(1e-9, high - low)).toFixed(2),
        ].join(','),
      )
      .join(' ');
    return `<div class="ht-training-loss"><div><small>${t('학습 손실', 'Training loss')} · ${iterations} ${t('회', 'steps')}</small><b>${num(high)} → ${num(low)}</b></div>
 <svg viewBox="0 0 150 36" aria-hidden="true"><polyline points="${path}" fill="none" stroke="#64e5c4" stroke-width="2" stroke-linejoin="round"/></svg></div>
 <small>${t('시작값 이후에는 예측을 입력했습니다. 손실은 규제를 포함한 표준화 제곱오차 합입니다.', 'Predictions supplied each next state. Loss includes squared standardized errors and a penalty.')}</small>`;
  }
  function csv(r) {
    const rows = [
      [
        'scope',
        'target',
        'hour_after_noon',
        'measure',
        'unit',
        'observed_mean',
        'hourly_mean',
        'trajectory_mean',
        'hourly_mae',
        'trajectory_mae',
      ],
    ];
    const sizes = study.validation[r.target].hourly_mae;
    for (let h = 0; h <= 4; h++)
      for (let i = 0; i < 3; i++) {
        const v = (a, n = h) => a[n][i].toFixed(8);
        rows.push([
          'held_person',
          r.target === 'paired' ? 'B_minus_A' : r.target,
          h,
          S.HumetData.columns[i],
          i === 1 ? 'uU/mL' : 'mg/dL',
          v(r.observed),
          ...(h
            ? [v(r.hourly), v(r.trajectory), v(sizes.hourly, h - 1), v(sizes.trajectory, h - 1)]
            : ['', '', '', '']),
        ]);
      }
    return rows.map((r) => r.join(',')).join('\r\n') + '\r\n';
  }
  S.HumetMethods = Object.freeze({ paths, metrics, readings, scores, diagnostic, group, labels, csv });
})(globalThis.HWMStudio);
