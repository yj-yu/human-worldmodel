/* Meal visibility and timing share the wrist history and the same dial.
 * The glucose timing rule never mixes unrelated physiological quantities. */
(function (S) {
  'use strict';
  const V = S.WristView,
    C = S.MealClock;
  const bLabels = (t) => [
    t('학습한 고정 비율', 'Learned constant'),
    t('예측 시작부터', 'Time since forecast'),
    t('식사 차이 전부 반영', 'Full response'),
    t('예정된 식사 없음', 'Known empty plan'),
    t('앞으로의 일지 가림', 'Unknown future log'),
    t('직접 설정한 비율', 'Custom constant'),
  ];
  const futureLabels = (t) => [
    t('앞으로의 일지 가림', 'Unknown future log'),
    t('시작만 공개', 'Starts only'),
    t('예정된 식사 없음', 'Known empty plan'),
    t('첫 15분만 공개', 'First 15 min only'),
  ];
  const label = (s, t) =>
    s.mode === 'clock'
      ? bLabels(t)[C.comparators.indexOf(s.against)]
      : futureLabels(t)[C.reports.indexOf(s.report)];
  const pct = (x) => (100 * x).toFixed(1) + '%';
  function summary(t) {
    return `<div id="wfc-readout" hidden>
    <div><small>${t('식사 후', 'After start')}</small><b id="wfc-age"></b></div>
    <div><small>${t('A 반영률', 'A weight')}</small><b id="wfc-gain"></b></div>
    <div><small>${t('식사 없음', 'No meal')}</small><b id="wfc-empty"></b></div>
    <div><small>${t('식사 포함', 'Full plan')}</small><b id="wfc-full"></b></div>
   </div>`;
  }
  function fields(t) {
    return `<label id="wfc-against-wrap" hidden>${t('B 기준', 'B forecast')}${V.pack('against', C.comparators, bLabels(t))}</label>
   <label id="wfc-report-wrap" hidden>${t('B의 미래 기록', 'B future log')}${V.pack('report', C.reports, futureLabels(t))}</label>
   <div id="wfc-first-wrap" hidden>
     <label for="wfc-first">${t('첫 식사 구간', 'First meal bin')}<output for="wfc-first" id="wfc-begins"></output></label>
     <input type="range" min="0" max="11" step="1" id="wfc-first">
   </div>
   <div id="wfc-later" hidden>${V.when('meals', t('식사 편집', 'Edit meals'))}${V.when('audit', t('실측 비교', 'Study results'))}</div>`;
  }
  function controls(t) {
    return `<div id="wfc-clock" hidden>
       <div class="wfc-clock-caption"><b>${t('A · 첫 식사부터 학습한 비율', 'A · Weight by time from first meal')}</b>
       <span>${t('식사 유무에 따른 두 혈당 예측의 차이를 반영하는 비율입니다.', 'Fraction of the forecast difference with versus without meals.')}</span></div>
       <div id="wfc-bars">${V.rows(
         12,
         (i) => `<button type="button" data-wfc="go${5 * i + 5}" id="wfc-column${i}">
        <i></i><small>+${5 * i + 5}</small>
       </button>`,
       )}</div>
       <div id="wfc-manual" hidden><label for="wfc-custom">${t('B 반영률', 'B weight')}</label>
        <input type="range" id="wfc-custom" min="0" max="100" step="1">
        <output for="wfc-custom" id="wfc-adjusted"></output></div>
   </div>`;
  }
  function sync($, s, t) {
    const clock = s.mode === 'clock',
      future = s.mode === 'future',
      active = clock || future;
    $('root').dataset.policy = s.mode;
    $('signals').hidden = clock;
    for (const key of ['clock', 'against-wrap', 'readout']) $(key).hidden = !clock;
    $('report-wrap').hidden = !future;
    for (const key of ['skin', 'gap']) $(key).closest('label').hidden = active;
    $('glucose').closest('.wfc-flags').hidden = active;
    $('first-wrap').hidden = $('later').hidden = !active;
    if (!active) return;
    $('against').value = s.against;
    $('report').value = s.report;
    const meals = s.log.meals.filter((e) => e.minute >= 0);
    const start = meals[0]?.minute;
    const end = meals.at(-1)?.minute;
    $('first').disabled = !meals.length;
    $('first').max = String(meals.length ? 11 - (end - start) / 5 : 11);
    $('first').value = String(meals.length ? start / 5 : 0);
    $('begins').textContent = meals.length ? V.minute(start, t) : t('식사 없음', 'No meal');
    $('first').setAttribute('aria-valuetext', $('begins').textContent);
    if (!clock) return;
    $('manual').hidden = s.against !== 'custom';
    $('custom').value = String(s.custom);
    $('adjusted').textContent = s.custom + '%';
    for (const [i, row] of s.clock.rows.entries()) {
      const el = $('column' + i);
      el.style.setProperty('--gain', 100 * row.gain + '%');
      const title = V.minute(row.end, t) + ' · ' + (row.since ? pct(row.gain) : t('식사 전', 'Before meal'));
      el.title = title;
      el.setAttribute('aria-label', title);
    }
  }
  function render($, s, tick, t) {
    const cur = s.clock.rows[tick];
    const put = (key, v) => {
      $(key).textContent = v;
    };
    put('age', cur.since ? cur.since + t('분', ' min') : s.clock.first < 0 ? '—' : t('식사 전', 'Before'));
    put('gain', cur.since ? pct(cur.gain) : '—');
    put('empty', cur.empty.toFixed(1));
    put('full', cur.full.toFixed(1));
    for (let i = 0; i < 12; i++) $('column' + i).setAttribute('aria-pressed', String(i === tick));
  }
  function description(s, t, plan) {
    const meals = s.log.meals.filter((e) => e.minute >= 0);
    const focus = s.mode === 'clock';
    const start = focus ? t('A · 경과 시간', 'A · Elapsed time') : t('A · 식사 일지 전체', 'A · Full log');
    const other = 'B · ' + label(s, t);
    const note = focus && s.against === 'shared' ? ' ' + pct(S.MealClockData.coefficient.shared[0]) : '';
    const origin = meals.length
      ? plan.replace(/^(계획 A |Plan A )/u, '')
      : t(
          '한 시간 안에 먹을 음식을 입력하거나 식사 편집을 누르세요.',
          'Enter food for the next hour or use Edit meals.',
        );
    return start + ' / ' + other + note + '   ·   ' + origin;
  }
  function limits(s, t) {
    const meals = s.log.meals.filter((e) => e.minute >= 0);
    if (s.mode === 'clock') {
      const notes = [
        t(
          '과거 혈당과 맥박, 식사 기록만 사용합니다. 비율은 음식 흡수량을 뜻하지 않습니다.',
          'Uses prior glucose, pulse and food logs. Weights do not measure absorption.',
        ),
      ];
      if (meals.length && meals[0].minute >= 30)
        notes.push(
          t(
            '첫 30분 내에 식사한 경우로만 평가했습니다.',
            'Only meal starts in the first 30 minutes were evaluated.',
          ),
        );
      if (s.against === 'custom')
        notes.push(t('직접 설정한 비율은 실측으로 평가하지 않았습니다.', 'The manual weight has no study score.'));
      if (meals.length > 1)
        notes.push(
          t(
            '첫 식사 구간에서 한 번만 시간을 잽니다. 다음 식사가 시계를 초기화하지 않습니다.',
            'Time is counted from the first meal bin. Later meals do not restart it.',
          ),
        );
      return notes;
    }
    if (s.mode !== 'future') return [];
    const notes = [
      t(
        'A와 B 모두 이전 식사와 센서 이력을 사용합니다. 앞으로 먹을 내용만 다르게 공개합니다.',
        'Both receive the same meal and sensor history. Only future diary information differs.',
      ),
    ];
    if (s.report === 'first15')
      notes.push(
        t('B는 첫 15분 이후에 식사가 없다고 가정합니다.', 'B assumes no meals after the first 15 minutes.'),
      );
    if (!meals.length || meals[0].minute >= 15)
      notes.push(
        t('첫 15분 내에 식사한 경우로만 평가했습니다.', 'Only starts within the first 15 minutes were evaluated.'),
      );
    if (s.a.count.some((n) => n < 12))
      notes.push(
        t(
          '평가에 쓴 과거 네 신호에는 결측이 없었습니다.',
          'The evaluation required all four histories to be complete.',
        ),
      );
    return notes;
  }
  S.MealClockView = Object.freeze({
    summary,
    fields,
    controls,
    sync,
    render,
    description,
    limits,
    bLabels,
    futureLabels,
  });
})(globalThis.HWMStudio);
