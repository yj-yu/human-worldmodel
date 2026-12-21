/* Exploratory checks, subsequent transfer and timing evaluation. Only
 * the input policy can be copied to the current private forecast. */
(function (S) {
  'use strict';
  const V = S.WristView,
    C = S.MealClock,
    W = S.MealClockView,
    D = S.MealClockData;
  const studies = ['original', 'pulse', 'meal', 'clock'];
  const parts = [
    'primary',
    'first15',
    'next15',
    'after30',
    'issue_15',
    'issue_30',
    'issue_60',
    'early_start',
    'late_start',
    'single_known',
  ];
  const times = ['15', '30', '60'];
  const sources = ['physio', 'exam', 'duke'];
  const tests = ['temperature-masked', 'skin-masked', 'eda-masked', 'recent-recent_mask'];
  const fixed = (v, n = 2) => v.toFixed(n);
  const sign = (v, n = 2) => (v > 0 ? '+' : '') + fixed(v, n);
  const limits = (pair, digits) => pair.map((x) => sign(x, digits)).join(' ~ ');
  function mark(t) {
    const options = [
      t('맥박과 혈당 · 첫 연구', 'Pulse and glucose · First test'),
      t('손목 온도 · 외부 재검증', 'Wrist temperature · Replication'),
      t('앞으로의 식사 기록', 'Future food entries'),
      t('식사 시계 · 브르노 검증', 'Meal clock · Brno transfer'),
    ];
    const phases = [
      t('식사 시작부터 전체', 'All post-start steps'),
      t('식사 뒤 첫 15분', 'First 15 min after start'),
      t('식사 뒤 15~30분', '15–30 min after start'),
      t('식사 뒤 30분 초과', 'More than 30 min after start'),
      t('예측 시작에서 +15분', '+15 min from forecast'),
      t('예측 시작에서 +30분', '+30 min from forecast'),
      t('예측 시작에서 +60분', '+60 min from forecast'),
      t('첫 15분에 식사 시작', 'Start in first 15 min'),
      t('그다음 15분에 시작', 'Start in second 15 min'),
      t('한 끼 · 양이 기록된 경우', 'One start with known doses'),
    ];
    const horizons = times.map((h) => V.minute(+h, t));
    const window = t('예측 시점', 'Horizon');
    return `<div class="wfc-pick">
    <label>${t('실측 자료와 비교', 'Evaluation')}${V.pack('study-picker', studies, options)}</label>
    <label data-set="clock">${t('기록과 시점', 'Target group')}${V.pack('part', parts, phases)}</label>
    <label data-set="clock">${t('B 기준', 'Compare with B')}${V.pack('clock-alt', C.comparators.slice(0, 5), W.bLabels(t).slice(0, 5))}</label>
    <label data-set="pulse">${t('측정 환경', 'Setting')}${V.pack('data-source', sources, [t('PhysioCGM · 일상', 'PhysioCGM · Daily life'), t('학생 · 시험 기록', 'Exam recordings'), t('Duke · 개발 연구', 'Duke · Development')])}</label>
    <label data-set="pulse">${t('시점 및 온도', 'Horizon and temperature')}${V.pack('pc-time', [...times, 'temperature', 'other_temperature'], [...horizons, t('+15분 · 온도 범위 내', '+15 min within bounds'), t('+15분 · 범위 이탈', '+15 min outside bounds')])}</label>
    <label data-set="pulse">${t('A의 피부 신호', 'Skin inputs in A')}${V.pack('pc-signals', tests, [t('온도만', 'Temperature only'), t('온도와 전도도', 'Both skin signals'), t('전도도만', 'Conductance only'), t('둘 다 · 맥박 공백 없음', 'Both with recent pulse')])}</label>
    <label data-set="meal">${window}${V.pack('meal-time', times, horizons)}</label>
    <label data-set="meal">${t('B의 미래 기록', 'B future log')}${V.pack('meal-alt', C.reports, W.futureLabels(t))}</label>
    <div id="wfc-test-actions">${V.when('preset', t('연구 기본 조건', 'Study defaults'))}</div>
   </div>
   <section id="wfc-additional"></section>`;
  }
  const keys = [
    'study-picker',
    'part',
    'clock-alt',
    'data-source',
    'pc-time',
    'pc-signals',
    'meal-time',
    'meal-alt',
  ];
  function preset($, key) {
    for (const id of keys) $(id).selectedIndex = 0;
    if (!studies.includes(key)) key = 'original';
    $('study-picker').value = key;
    if (key === 'meal') $('meal-time').value = '60';
  }
  function record($, t) {
    const test = $('study-picker').value;
    const main = t('사전에 정한 비교', 'Planned comparison');
    const extra = t('추가 분석', 'Exploratory');
    if (test === 'clock') {
      const k = $('part').value;
      const g = D.scores[k];
      const b = $('clock-alt').value;
      const title = t('식사 정보를 언제 반영할까', 'When should meal information enter?');
      const refit = D.refit95[b];
      const labels = {
        elapsed: t('식사 시작부터', 'Since meal start'),
        shared: t('학습한 고정 비율', 'Learned constant'),
        issue: t('예측 시작부터', 'Since issue'),
        full: t('전부 반영', 'Full response'),
        empty: t('식사 없음', 'No meal'),
        unknown: t('미래 일지 가림', 'Hidden future'),
        last: t('직전 혈당 유지', 'Hold last'),
      };
      const notes = [
        t(
          'Duke 14명의 916개 시점에서 비율을 학습했습니다. 센서 예측 모델과 비율을 고정한 뒤 브르노에서 평가했습니다. 브르노 자료는 별도의 선행 연구에서도 사용했습니다.',
          'Calibrated at 916 origins from 14 people at Duke. The frozen system was evaluated in Brno, a cohort also used in other analyses.',
        ),
        t(
          '과거 1시간의 혈당, 맥박과 식사 기록을 공개했습니다. 30분 내 첫 식사 구간을 기준으로 이후 예측을 비교합니다. 나중에 먹은 내용도 적힌 시각에 알았다고 가정합니다.',
          'Uses past glucose, pulse and food for one hour. The first logged start falls within 30 min. Later entries are assumed known at the time logged.',
        ),
        t(
          '첫 식사 전에는 식사 유무에 따른 차이가 없습니다. 비율은 두 예측을 섞는 가중치입니다. 실제 흡수 속도를 측정하지 않습니다.',
          'A known empty plan and the full plan agree until the first start. The learned weight combines two forecasts. It does not measure uptake.',
        ),
      ];
      if (g.pre_start)
        notes.push(
          t('식사 시작 전 예측 ', 'Forecasts before the meal · ') +
            g.pre_start.toLocaleString('en-US') +
            t('개 포함', ' included'),
        );
      const m = k.startsWith('issue_') ? Number(k.split('_')[1]) : null;
      const shift = { first15: 2, next15: 5, after30: 8 }[k];
      return {
        title,
        tag: k === 'primary' && b === 'shared' ? main : extra,
        labels,
        g,
        a: 'elapsed',
        b,
        c: g.elapsed_minus[b],
        notes,
        refit: k === 'primary' ? refit : null,
        extra: g.steps.toLocaleString('en-US') + t('개 구간', ' steps'),
        digits: 3,
        sources: [0, 1],
        replay: { mode: 'clock', against: b },
        tick: m ? m / 5 - 1 : null,
        shift,
      };
    }
    if (test === 'meal') {
      const h = $('meal-time').value,
        g = D.meals[h],
        b = $('meal-alt').value;
      const labels = {
        full: t('일지 전체', 'Full log'),
        last: t('직전 값 유지', 'Hold last'),
        absent: t('모든 일지 가림', 'No log'),
      };
      C.reports.forEach((r, i) => {
        labels[r] = W.futureLabels(t)[i];
      });
      const notes = [
        t(
          '동일한 449개 시점에서 과거 식사와 네 센서 이력은 유지하고 미래 일지 입력만 바꿉니다. 실제 식사를 변경한 실험은 아닙니다.',
          'The same 449 origins keep identical earlier meals and four-channel histories. Only the information on future meals changes. Food intake was not experimentally changed.',
        ),
        t(
          '첫 15분에 식사한 경우입니다. 첫 15분만 공개하면 이후에는 식사가 없다고 가정합니다. 수량 가리기와 일지 일부만 공개하기는 학습 때 드물거나 없던 조건입니다.',
          'A meal starts in the first 15 min. Showing only those 15 min assumes an empty plan thereafter. Hiding amounts or disclosing partial logs can be outside training support.',
        ),
        t(
          '사람별로 학습에서 제외한 뒤 평가했습니다. 일지 전체와 과거만 공개한 경우의 오차 차이는 15분에 +0.69, 60분에 −3.81 mg/dL입니다.',
          'People were held out of training. Showing the full log versus the past alone changed error by +0.69 at 15 min and −3.81 mg/dL at 60 min.',
        ),
      ];
      return {
        g,
        labels,
        a: 'full',
        b,
        c: g.contrasts['full-' + b],
        notes,
        sources: [0],
        title: t('미래의 식사 정보 · Duke', 'Future meal information · Duke'),
        tag: t('결과 확인 뒤 추가한 분석', 'Post hoc'),
        replay: { mode: 'future', report: b },
        tick: +h / 5 - 1,
      };
    }
    const key = $('data-source').value,
      period = $('pc-time').value,
      contrast = $('pc-signals').value;
    const [a, b] = contrast.split('-');
    const g = D.pulses[key][period];
    const study = $('data-source').selectedOptions[0].textContent;
    const labels = {
      temperature: t('온도만', 'Temperature only'),
      skin: t('온도와 전도도', 'Both signals'),
      eda: t('전도도만', 'Conductance only'),
      masked: t('둘 다 가림', 'Masked'),
      last: t('공백 전 맥박 유지', 'Hold pre-gap pulse'),
      refit: t('피부 없이 재학습', 'Refit without skin'),
      recent: t('공백 없이 모두', 'All, no gap'),
      recent_mask: t('공백 없이 맥박만', 'Pulse only, no gap'),
      last_recent: t('직전 맥박 유지', 'Hold last pulse'),
    };
    const recent = a === 'recent';
    const notes = [
      t(
        'Duke에서 학습한 모델을 고정해 시험 기록과 제1형 당뇨병 참가자의 PhysioCGM에 적용했습니다. 두 외부 연구에서 음식 정보와 혈당은 쓰지 않았습니다.',
        'Models fit at Duke were frozen before testing exam recordings and PhysioCGM in people with type 1 diabetes. Neither food nor glucose is supplied in these transfers.',
      ),
      t(
        '온도 범위 내는 최근 30분의 5분 중앙값 6개가 모두 30~40 °C인 경우입니다. 이탈은 하나 이상이 벗어난 경우입니다. 착용 상태를 확인하는 기준으로 검증된 값은 아닙니다.',
        'Within bounds means all six temperature medians in the latest half hour were 30–40 °C. The complementary group has at least one outside. This cannot establish wear or contact.',
      ),
      t(
        '맥박 공백은 인위적으로 만들었습니다. 목표는 손목 기기의 맥박 출력입니다. 피부 온도, 접촉, 환경, 움직임, 신호 처리 효과를 분리할 수 없습니다.',
        'The pulse gap is artificial. The target is wrist-device output. Contact, motion, environment and sensor processing can confound the result.',
      ),
    ];
    return {
      title: study,
      tag:
        key === 'physio' && period === '15' && a === 'temperature'
          ? t('사전에 정한 재검증', 'Planned replication')
          : extra,
      labels,
      g,
      a,
      b,
      c: g.contrasts[contrast],
      notes,
      sources: key === 'duke' ? [0] : [0, key === 'exam' ? 3 : 2],
      extra: g.recordings + t('회 기록', ' sessions'),
      replay: {
        mode: 'skin',
        policy: {
          skin: a === 'temperature' ? 'temp' : a === 'eda' ? 'eda' : 'both',
          gap: recent ? 0 : 6,
          glucose: false,
          diary: false,
        },
      },
      tick: (times.includes(period) ? +period : 15) / 5 - 1,
    };
  }
  function fill($, t) {
    const name = $('study-picker').value;
    const orig = name === 'original';
    $('original').hidden = !orig;
    $('additional').hidden = orig;
    $('test-actions').hidden = orig;
    for (const field of $('results').querySelectorAll('[data-set]')) field.hidden = name !== field.dataset.set;
    if (orig) return null;
    const r = record($, t),
      { g, a, b, c, labels } = r;
    const unit = name === 'pulse' ? 'bpm' : 'mg/dL';
    const n = r.digits || 2;
    const rows = [a, b, ...Object.keys(labels).filter((k) => k !== a && k !== b)];
    const max = Math.max(...rows.map((k) => g.mae[k]));
    const range = c.fixed95 || c.fixed_95;
    const direction = range[1] < 0 ? 'down' : range[0] > 0 ? 'up' : 'unknown';
    const verdict =
      direction === 'unknown'
        ? t('구간에 0이 포함됩니다.', 'The interval includes zero.')
        : direction === 'down'
          ? t('A의 오차가 작았습니다.', 'A had a smaller error.')
          : t('A의 오차가 컸습니다.', 'A had a larger error.');
    const more = r.refit
      ? `<p>${t('가중치 재학습을 포함한 구간', 'Interval refitting weights')}<br><b>${limits(r.refit, n)} ${unit}</b></p>`
      : '';
    const play = t('내 이력에서 A와 B 비교', 'Try A and B on my history');
    $('additional').innerHTML = `<div class="wfc-test-head"><span>${r.tag}</span><strong>${r.title}</strong>
      <small>${g.people}${t('명 · ', ' people · ')}${g.origins.toLocaleString('en-US')}${t('개 시점', ' forecasts')}${r.extra ? ' · ' + r.extra : ''}</small></div>
     <div class="wfc-test-grid">
      <div class="wfc-estimate">
        <small>B · ${labels[b]} → A · ${labels[a]}</small>
        <div><b>${fixed(g.mae[b], n)}</b> → <b>${fixed(g.mae[a], n)}</b> ${unit}</div>
        <strong data-direction="${direction}">${sign(c.difference, n)} ${unit}</strong>
        <p>95% · ${limits(range, n)} ${unit}</p>
        <p>${verdict} ${t('오차 감소', 'Improved')} ${c.lower ?? c.better} / ${g.people}</p>
        ${more}
        <p>${t('예측값 차이 절댓값 평균', 'Mean absolute forecast gap')} <b>${fixed(c.displacement ?? c.forecast_displacement, n)} ${unit}</b></p>
        ${V.when('reuse', play)}
        <small>${t('내 입력에 비교 방법만 적용합니다. 연구 기록이나 시험 조건은 복사하지 않습니다.', 'Copies the comparison settings only. Your history and planned meals are unchanged.')}</small>
      </div>
      <section>
       <h3>${t('평균 절대 오차', 'Mean absolute error')} · ${unit}</h3>
       <table><thead><tr><th>${t('입력 또는 방식', 'Inputs or method')}</th><th>${t('오차', 'Error')}</th></tr></thead>
        <tbody>${rows
          .map(
            (k, i) => `<tr><th scope="row">${i === 0 ? 'A · ' : i === 1 ? 'B · ' : ''}${labels[k]}</th>
        <td><i style="width:${(100 * g.mae[k]) / max}%"></i>${fixed(g.mae[k], n)}</td></tr>`,
          )
          .join('')}</tbody></table>
       <p>${t('음수는 A의 오차가 더 작다는 뜻입니다. 95% 구간은 모델을 고정하고 사람을 10,000번 복원 추출했습니다. 개인별 예측 범위는 아닙니다.', 'Negative favors A. The 95% interval resamples participants 10,000 times with models fixed. It cannot bound an individual forecast.')}</p>
       ${r.refit ? `<p>${t('추가 구간은 두 연구의 사람을 다시 뽑아 비율만 2,000번 학습했습니다. 신경망은 고정했습니다.', 'A second interval resamples participants in both studies 2,000 times and refits only the weights, keeping the GRU fixed.')}</p>` : ''}
      </section>
     </div>
     <div class="wfc-how">${r.notes.map((v) => `<p>${v}</p>`).join('')}</div>
     <div class="wfc-cite">${r.sources.map((i) => D.sources[i]).join('<br>')}</div>`;
    return r;
  }
  S.MealClockStudy = Object.freeze({ mark, preset, fill, keys });
})(globalThis.HWMStudio);
