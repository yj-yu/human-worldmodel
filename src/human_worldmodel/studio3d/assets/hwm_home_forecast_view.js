/* Compare one prediction with a full replay of the same candidate.
 * These controls inspect already evaluated choices and never rerank them. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    F = S.HomeForecastData,
    V = S.HomeLivingView;
  function editor(plan, { t }) {
    const choices = [
      ['full', '전부 계산', 'Full search'],
      ['compare', '학습 모델과 비교', 'Compare model'],
    ];
    if (F?.screen) choices.push(['shortlist', '후보 3개 먼저', 'Shortlist three']);
    return `<label>${t('행동 예측', 'Search')}<select id="hm-goal-search">${choices.map(([k, ko, en]) => `<option value="${k}" ${k === plan.search ? 'selected' : ''}>${t(ko, en)}</option>`).join('')}</select></label>`;
  }
  function messages(t) {
    return {
      particles: t(
        '이 목표에는 매분의 호흡량이 필요합니다.',
        'This target requires the full minute-by-minute breathing curve.',
      ),
      profile: t('가상 인물의 설정이 학습 범위를 벗어납니다.', 'This profile is outside the model range.'),
      model: t('이 예측 모델을 사용할 수 없습니다.', 'The predictor is unavailable.'),
      horizon: t('30분 뒤까지 계산할 시간이 부족합니다.', 'There are fewer than 30 minutes left in the day.'),
      history: t(
        '이전 행동이나 방 설정이 학습 조건과 다릅니다.',
        'The room or past activity is outside the modeled conditions.',
      ),
      diary: t(
        '생활 리듬을 반영할 때는 모든 선택지를 비교합니다.',
        'Time use preferences require all alternatives.',
      ),
      small: t('후보가 네 개 이하입니다.', 'Four or fewer options remain.'),
    };
  }
  function readings(row, t) {
    const { actual, output, rank, keep } = row.model;
    const items = [
      [5, '혈당', 'Glucose', 'mg/dL'],
      [6, '심박수', 'Pulse', 'bpm'],
      [1, '수분 순변화', 'Net fluid', 'mL'],
      [2, '방광', 'Bladder', 'mL'],
      [0, '활동 에너지', 'Energy', 'kcal'],
      [3, '실내 CO₂', 'CO₂', 'ppm'],
      [4, '수면 압력', 'Sleep pressure', '%'],
    ];
    function fixed(x) {
      return (x === 0 ? 0 : x / 10).toFixed(1);
    }
    return `<div class="hm-trial-tag"><span>${row.job.id === 'wait' ? t('제자리 휴식 기준', 'Shared rest reference') : t('모델 순위', 'Model rank') + ' ' + rank}</span>
      <span>${keep ? t('빠른 탐색에 포함', 'In short list') : t('빠른 탐색에서 제외', 'Outside short list')}</span></div>
      <table aria-label="${t('30분 뒤 모의 수치', 'Simulated readings at 30 minutes')}">
       <thead><tr><th>${t('30분 뒤', 'In 30 min')}</th><th>${t('학습', 'Model')}</th><th>${t('전신', 'Full')}</th><th>${t('차이', 'Diff.')}</th></tr></thead>
       <tbody>${items
         .map(([i, ko, en, unit]) => {
           const a = Math.round(10 * output[i]),
             b = Math.round(10 * actual[i]),
             diff = a - b;
           return `<tr data-key="${S.HomeForecast.keys[i]}"><th scope="row">${t(ko, en)} <small>${unit}</small></th><td>${fixed(a)}</td><td>${fixed(b)}</td><td data-zero="${!diff}">${diff > 0 ? '+' : ''}${fixed(diff)}</td></tr>`;
         })
         .join('')}</tbody></table>`;
  }
  function testReport({ t }) {
    const results = F.trials;
    return `<details class="hm-trial-note"><summary>${t('어떻게 학습했나요?', 'How was it trained?')}</summary>
      <p>${t('가상 출발점 4,096개로 학습한 순환신경망입니다. 최근 40분과 제자리에서 쉴 때의 전신 계산 한 번을 사용합니다.', 'A recurrent model trained on 4,096 synthetic starts uses up to 40 minutes of history and one full in-place rest forecast.')}</p>
      <p>${t('후보 세 개와 휴식을 다시 계산해 전체 탐색과 같은 행동을 고른 횟수', 'Same choice as full search after rechecking three candidates and rest')}</p>
      ${[
        ['ordinary', '일반', 'Ordinary'],
        ['challenge', '고온과 새 식품', 'Hot room and new foods'],
        ['public', '기본 인물 · 전체 메뉴', 'Demo profile · full menu'],
        ['varied', '다양한 인물 · 전체 메뉴', 'Varied profiles · full menu'],
      ]
        .map(
          ([k, ko, en]) =>
            `<div><span>${t(ko, en)}</span><b>${results[k].same} / ${results[k].total}</b></div>`,
        )
        .join('')}
      <p>${t('차이는 표시된 학습값에서 전신 계산값을 뺀 값입니다. 수면 압력 차이는 %p입니다. 두 열 모두 모의 값이며 실제 사람에게서 검증한 수치가 아닙니다.', 'Difference is model minus full at displayed precision, in percentage points for sleep pressure. Both columns are simulated. No human validation is implied.')}</p>
      </details>`;
  }
  function card(choice, day, l) {
    const { t } = l,
      { search, rows, best } = choice;
    if (!search) return '';
    if (search.reason)
      return `<p class="hm-screen-message" data-reason="${search.reason}">${messages(t)[search.reason]} ${t('모든 후보를 계산했습니다.', 'Used full search.')}</p>`;
    const first = rows.find((r) => r.model.rank === 1);
    const filtered = rows.find((r) => r.model.keep);
    const quick = search.mode === 'shortlist';
    const label = quick ? t('빠른 탐색', 'Short list') : t('학습 모델과 비교', 'Model comparison');
    const same = first === best;
    return `<section class="hm-trial" data-search="${search.mode}" data-same="${same}">
      <header><strong>${label}</strong><span>${l.at(day.start, choice.horizon)}</span></header>
      <div class="hm-trial-strip" aria-hidden="true">${Array.from({ length: search.total }, (_, i) => `<i class="${i < search.checked ? 'on' : ''}"></i>`).join('')}</div>
      <p>${t('전신 계산', 'Full checks')} <b>${search.checked} / ${search.total}</b> · ${quick ? t('후보 3개와 휴식', 'Top three + rest') : t('모든 후보', 'All options')}</p>
      <p class="hm-trial-first">${same ? t('학습 1위와 최종 선택이 같습니다.', 'The model and final choice agree.') : t('학습 1위', 'Model pick') + ' · ' + V.name(first.job, l)}</p>
      ${!quick && filtered !== best ? `<p>${t('빠른 탐색으로 고른다면', 'If shortlisted')} · ${V.name(filtered.job, l)}</p>` : ''}
      <select class="hm-trial-choice" aria-label="${t('예측을 비교할 행동', 'Action to compare')}">${rows.map((r, i) => `<option value="${i}">${i === 0 ? t('선택', 'Pick') + ' · ' : ''}${V.name(r.job, l)}</option>`).join('')}</select>
      <div class="hm-trial-data" aria-live="polite">${readings(best, t)}</div>
      ${testReport(l)}
    </section>`;
  }
  function change(select, current, latest, { t }) {
    const item = select.closest('.hm-decision');
    const decision = item ? latest?.steps[Number(item.dataset.step)] : current;
    const row = decision?.rows[Number(select.value)];
    if (row?.model) select.closest('.hm-trial').querySelector('.hm-trial-data').innerHTML = readings(row, t);
  }
  const units = [
    'active_kcal',
    'net_water_ml',
    'bladder_ml',
    'room_co2_ppm',
    'sleep_pressure_pct',
    'glucose_mg_dl',
    'pulse_bpm',
  ];
  const fields = [
    'requested_search',
    'search_fallback',
    'available_options',
    'full_checks',
    'model_rank',
    'model_shortlist',
    'model_score',
    ...units.map((k) => 'model_' + k),
    'full_glucose_mg_dl',
    'full_pulse_bpm',
  ];
  function cells({ mode, reason, total, checked }, model) {
    return [
      mode,
      reason ?? '',
      total,
      checked,
      ...(model
        ? [
            model.rank,
            Number(model.keep),
            model.score.toFixed(6),
            ...model.output.map((x) => x.toFixed(6)),
            ...model.actual.slice(5).map((x) => x.toFixed(6)),
          ]
        : Array(fields.length - 4).fill('')),
    ];
  }
  S.HomeForecastView = Object.freeze({ editor, card, change, fields, cells });
})(globalThis);
