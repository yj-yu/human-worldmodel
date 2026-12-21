/* External, aggregate-only evaluation. The held trials never enter training.
 * The three branches use original forecasts or measured inputs at minute 60.
 * All errors are calculated within participant before averaging. */
(function (S) {
  'use strict';
  const { num, unit, names, colors } = S.HumetChart;
  const source = S.HumetData.external;
  const tests = ['BE-BR', 'BE-FE', 'FE-BR', 'R-H'],
    rules = ['trajectory', 'hourly', 'restart'];
  const arms = (t) => ({
    BR: t('아침 식사 후 휴식', 'Breakfast + rest'),
    BE: t('아침 식사 후 운동', 'Breakfast + exercise'),
    FE: t('공복 운동', 'Fasted exercise'),
    H: t('수분 제한', 'Lower water intake'),
    R: t('수분 보충', 'Rehydration'),
  });
  const methods = (t) => [
    t('연속 예측 학습', 'Rollout fit'),
    t('한 시간씩 학습', 'Hourly fit'),
    t('모든 시각에서 재시작', 'All measured restarts'),
  ];
  const labels = (t) => [t('실측', 'Observed'), t('최초 예측', 'Original'), t('갱신 경로', 'Updated')];
  const stamp = (t, h) => h * 60 + t('분', ' min');
  function paths({ trial, learner, readMask, target }) {
    const contrast = tests[trial],
      family = trial === 3 ? 'water' : 'exercise';
    const cohort = source[family],
      model = cohort.models[rules[learner]];
    const [b, a] = contrast.split('-'),
      positions = [a, b].map((k) => cohort.arms.indexOf(k));
    const channels = cohort.observed[0][0].length,
      mask = readMask.slice(0, channels).map(Number).join('');
    const base = model.choices['0'.repeat(channels)],
      fresh = model.choices[mask];
    if (!fresh || !base || positions.includes(-1) || target < 0 || target > 2)
      throw new RangeError('Trial summary');
    const select = (values) => {
      const [u, v] = positions.map((i) => values[i]);
      return target ? [u, v][target - 1].slice() : v.map((x, i) => x - u[i]);
    };
    const observed = [0, 1, 2].map((j) => select(cohort.observed.map((c) => c[j])));
    const first = select(model.at_60);
    const issued = [observed[0], first, select(base.values)];
    const updated = [observed[0], first.map((v, i) => (readMask[i] ? observed[1][i] : v)), select(fresh.values)];
    const errors = [base, fresh].map((m) => [m.paired[contrast], ...positions.map((i) => m.mae[i])]);
    const correction = positions.map((i) => fresh.insulin_floor[i]);
    return {
      external: true,
      keys: ['observed', 'issued', 'updated'],
      observed,
      issued,
      updated,
      contrast,
      family,
      mask,
      channels,
      target: ['paired', 'A', 'B'][target],
      study: cohort.n,
      selected: target,
      rule: rules[learner],
      errors,
      correction,
      a,
      b,
      studyFloor: fresh.insulin_floor.reduce((x, y) => x + y, 0),
      studyVisits: cohort.n * cohort.arms.length,
    };
  }
  function markup(t) {
    const list = (arr) => arr.map((z, j) => `<option value="${j}">${z}</option>`).join('');
    const choices = [
      t('식후 운동 − 휴식', 'Exercise − rest after breakfast'),
      t('운동 전 식사 − 공복', 'Fed − fasted before exercise'),
      t('공복 운동 − 식후 휴식', 'Fasted exercise − fed rest'),
      t('수분 보충 − 제한', 'Rehydration − lower water'),
    ];
    return `<section id="ht-external" class="ht-aside" hidden>
 <small class="ht-tiny" id="ht-bath"></small>
 <h3>${t('첫 검사값으로 다시 예측하면', 'Update from a blood draw')}</h3>
 <label>${t('바스대 교차시험 · B − A', 'Bath crossover · B − A')}<select id="ht-trial">${list(choices)}</select></label>
 <div id="ht-arms" class="ht-context"></div>
 <label>${t('HuMet 학습법', 'Fit on HuMet')}<select id="ht-learner">${list(methods(t))}</select></label>
 <div><h4>${t('60분에 받을 검사값', 'Use at 60 min')}</h4>
 <div id="ht-gates" role="group" aria-label="${t('반영할 검사값', 'Measurements to include')}">
 ${names(t)
   .map((v, i) => `<button type="button" id="ht-gate-${i}" data-ht="gate-${i}">${v}</button>`)
   .join('')}</div>
 <small id="ht-sampling"></small></div>
 <div id="ht-external-score"></div>
 <div id="ht-negative" class="ht-warn" role="status"></div>
 <details><summary>${t('검사 시점과 출처', 'Timing and sources')}</summary>
 <p>${t('75 g 포도당 섭취 직전 세운 최초 예측과 60분의 검사값으로 갱신한 예측을 120분에 평가합니다. 그래프는 각 조건의 평균입니다. 오차는 개인별로 먼저 계산됩니다.', 'Compare the first forecast before a 75 g glucose drink with the revision using samples at 60 min. Grade both at 120 min. Curves show means. Errors are calculated within each person.')}</p>
 <p>${t('모델은 음료와 검사값만 받습니다. 실험 조건 자체를 모델에 알려 주지 않았고 이 비교에서 운동이나 물의 효과를 추론할 수 없습니다. 검토용이며 진료에 쓸 수 없습니다.', 'Only the drink and blood results enter the model. Trial assignment was hidden. These forecasts do not estimate effects of exercise or water. No clinical use.')}</p>
 <small>Edinburgh et al. (2019) · BATH-00608<br/>Carroll (2018) · BATH-00547<br/>CC BY 4.0 · ${t('단위 변환과 재분석', 'Unit conversion and reanalysis')}<br/>tools/evidence/HUMET_TRANSFER.md</small></details>
 </section>`;
  }
  const selection = (r) => (r.target === 'paired' ? 'B − A' : r.target);
  function metrics(t, { result: r, h, index }) {
    return r.keys
      .map(
        (k, j) =>
          `<div style="--ink:${colors[k]}"><small>${labels(t)[j]}</small><strong>${j && !h ? '—' : num(r[k][h][index], !r.selected)}</strong></div>`,
      )
      .join('');
  }
  function readings(t, { result: r, h, index }) {
    const cells = (a) => a.map((v) => '<span>' + v + '</span>').join('');
    const text = [
      t('음료 직전 실측값에서 출발합니다.', 'Start from measured values before the drink.'),
      t(
        '갱신 열은 선택한 실측값으로 바꾼 내부 상태입니다. 이 시점은 채점하지 않습니다.',
        'Updated values include the selected measurements. These inputs are not scored at this time.',
      ),
      t(
        '표와 그래프의 평균 차이와 개인별 오차는 다를 수 있습니다.',
        'A difference between the displayed means can differ from the error across people.',
      ),
    ];
    return `<div class="ht-rowline"><b>${stamp(t, h)} · ${selection(r)} · ${t('검사 항목별 평균', 'Mean by assay')}</b></div>
 <div class="ht-row ht-row-head">${cells(['', ...labels(t)])}</div>
 ${names(t)
   .slice(0, r.channels)
   .map(
     (v, i) =>
       `<div class="ht-row" data-selected="${i === index}">${cells([v + ' <small>' + unit(i) + '</small>', ...r.keys.map((k, j) => (j && !h ? '—' : num(r[k][h][i], !r.selected)))])}</div>`,
   )
   .join('')}<p>${text[h]}</p>`;
  }
  function render($, t, { result: r, readMask, index }) {
    const water = r.family === 'water';
    $('bath').textContent =
      t('외부 시험', 'External test') +
      ' · ' +
      r.study +
      t('명', ' people') +
      ' · ' +
      (water ? t('혈청', 'Serum') : t('혈장', 'Plasma'));
    $('arms').innerHTML = `<b>A</b><span>${arms(t)[r.a]}</span><b>B</b><span>${arms(t)[r.b]}</span>`;
    readMask.forEach((on, i) => {
      const b = $('gate-' + i);
      b.hidden = i >= r.channels;
      b.setAttribute('aria-pressed', String(on && i < r.channels));
    });
    $('sampling').textContent = water
      ? t(
          '젖산은 측정하지 않았습니다. 시작 시 학습 집단 평균을 사용합니다.',
          'Lactate is missing. The starting value is the training mean.',
        )
      : t('끄면 그 항목은 최초 예측값을 유지합니다.', 'Switch off to keep the forecast for that assay.');
    const header = [unit(index), ...labels(t).slice(1), t('변화', 'Change')];
    const row = (cols, cls = '') =>
      `<div class="ht-score-row ${cls}">${cols.map((x) => '<span>' + x + '</span>').join('')}</div>`;
    const blocks = ['B − A', 'A', 'B']
      .map((key, j) => {
        const [left, right] = r.errors.map((p) => p[j][index]);
        return row([key, num(left), num(right), num(right - left, true)], r.selected === j ? 'active' : '');
      })
      .join('');
    $('external-score').innerHTML =
      `<h4>${names(t)[index]} · ${t('120분 평균 절대오차', 'MAE at 120 min')}</h4><small>${t('음수 변화는 오차가 줄었음을 뜻합니다.', 'A negative change means less error.')}</small>
 ${row(header, 'head')}${blocks}`;
    const total = r.correction[0] + r.correction[1];
    const note = $('negative');
    note.classList.toggle('ht-range-ok', r.studyFloor === 0);
    const count = 'A ' + r.correction[0] + '/' + r.study + ' · B ' + r.correction[1] + '/' + r.study;
    const detail = r.studyFloor
      ? t(
          '이 값들을 0으로 제한한 뒤 평균과 오차를 구했습니다.',
          'These values were floored at zero before scoring.',
        )
      : t(
          '범위 안에 있어도 정확성이 보장되지는 않습니다.',
          'Nonnegative results alone do not establish accuracy.',
        );
    note.innerHTML = `<b>${t('120분 인슐린 음수 예측', 'Negative insulin at 120 min')} · ${total}/${r.study * 2}</b><br/>${count} · ${t('연구 전체', 'Study')} ${r.studyFloor}/${r.studyVisits}<br/>${detail}`;
  }
  function csv(r) {
    const rows = [
      [
        'study',
        'method',
        'contrast',
        'view',
        'participants',
        'included_channels_GIL',
        'minute',
        'assay',
        'unit',
        'observed_mean',
        'issued_mean',
        'updated_state_or_mean',
        'issued_mae_120',
        'updated_mae_120',
        'negative_insulin_A_120',
        'negative_insulin_B_120',
      ],
    ];
    for (let h = 0; h < 3; h++)
      for (let i = 0; i < r.channels; i++)
        rows.push([
          r.family,
          r.rule,
          r.contrast,
          r.target,
          r.study,
          'mask_' + r.mask,
          h * 60,
          ['glucose', 'insulin', 'lactate'][i],
          i === 1 ? 'uU/mL' : 'mg/dL',
          r.observed[h][i],
          h ? r.issued[h][i] : '',
          h ? r.updated[h][i] : '',
          ...(h === 2 ? [...r.errors.map((e) => e[r.selected][i]), ...r.correction] : ['', '', '', '']),
        ]);
    return (
      rows
        .map((row) => row.map((v) => (typeof v === 'number' && !Number.isInteger(v) ? v.toFixed(8) : v)).join(','))
        .join('\r\n') + '\r\n'
    );
  }
  S.HumetExternal = Object.freeze({ paths, markup, labels, metrics, readings, selection, stamp, render, csv });
})(globalThis.HWMStudio);
