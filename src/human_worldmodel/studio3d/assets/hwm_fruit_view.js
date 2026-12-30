/* Measured means, two disjoint tests and an explicitly labelled sandbox. */
(function (S) {
  'use strict';
  const { icon } = S.WorldView,
    F = S.FruitModel;
  function name(t, key) {
    return {
      CONTROL: t('포도당 음료', 'Glucose drink'),
      PRODUCT: t('기본 스무디', 'Standard smoothie'),
      SLOW: t('느린 스무디', 'Slow smoothie'),
      DOSE: t('적은 양', 'Smaller serving'),
      FIBRE: t('이눌린 추가', 'Added inulin'),
      WHOLE: t('통과일', 'Whole fruit'),
      BLEND: t('갈아 마신 과일', 'Blended fruit'),
      edit: t('조절한 스무디', 'Custom smoothie'),
    }[key];
  }
  const formats = (t) => ({
    grams: [t('가용 탄수화물', 'Available carbs'), 'g'],
    fiber: [t('식이섬유', 'Fibre'), 'g'],
    ratio: [t('과당 / 포도당', 'Fructose / glucose'), ''],
    minutes: [t('섭취 시간', 'Duration'), t('분', 'min')],
  });
  const number = (v, precision = 1) => {
    const s = Math.abs(v).toFixed(precision);
    return (Number(s) === 0 ? '' : v < 0 ? '−' : '+') + s;
  };
  const units = (t) => t('분', ' min');
  const button = (key, title, symbol = '', cls = '') =>
    `<button id="fg-${key}" type="button" class="${cls}">${symbol ? icon(symbol, 15) : ''}${title}</button>`;
  const group = (key, label, items) =>
    `<div class="tg-tabs fg-${key}" role="group" aria-label="${label}">${items.map(([value, title]) => `<button type="button" data-fg-${key}="${value}" aria-pressed="false">${title}</button>`).join('')}</div>`;
  function select(t, codes) {
    return codes
      .map(
        (c) =>
          `<option value="${c}">${c
            .split('-')
            .map((k) => name(t, k))
            .join(' − ')}</option>`,
      )
      .join('');
  }
  function inputs(t) {
    const spec = formats(t);
    return Object.entries(F.limits)
      .map(([k, [a, b, step]]) => {
        const [label, u] = spec[k];
        return `<div class="fg-field">
      <label for="fg-n-${k}">${label}<span>${u}</span></label>
      <div><input id="fg-r-${k}" type="range" min="${a}" max="${b}" step="${step}" aria-label="${label}">
        <input type="number" id="fg-n-${k}" inputmode="${step === 1 ? 'numeric' : 'decimal'}" min="${a}" max="${b}" step="${step}" required>
      </div>
   </div>`;
      })
      .join('');
  }
  function markup(t) {
    const plotLabel = t(
      '식후 변화 · 식사 시작으로부터 지난 시간',
      'Post-meal change · Time since the first sip or bite',
    );
    return `<section id="fg-shell" hidden>
 <div class="fg-navigation">
 ${group('section', t('비교 대상', 'Experiment'), [
   ['meals', t('한 끼', 'Meal')],
   ['contrasts', t('두 조건', 'A − B')],
   ['edit', t('직접 조절', 'Edit drink')],
 ])}
 ${group('channel', t('측정 방법', 'Device'), [
   ['capillary', t('손끝 채혈', 'Meter')],
   ['sensor', t('센서', 'CGM')],
 ])}
 </div>
 <div class="fg-title">
 <select id="fg-meals" aria-label="${t('식사 선택', 'Choose food')}">${select(t, F.foods)}</select>
 <select id="fg-contrasts" aria-label="${t('두 조건의 차이', 'Choose paired difference')}">${select(t, F.pairs)}</select>
 <strong id="fg-manual" hidden>${t('스무디 구성', 'Design a smoothie')}</strong>
 <span id="fg-cohort"></span>
 </div>
 <p id="fg-question"></p>
 <div class="fg-edit" id="fg-edit" hidden>
  <div id="fg-fields">${inputs(t)}</div>
  <div class="fg-edit-buttons">${button('reset', t('초기화', 'Reset'), 'reset')}
    ${button('apply', t('수치 적용', 'Apply values'), 'check', 'tg-primary')}</div>
  <div id="fg-invalid" role="alert" hidden></div>
 </div>
 <div class="fg-chart">
   <div class="fg-top"><b id="fg-timecode"></b>
    <span id="fg-variable"></span>
    <label id="fg-band-label"><input type="checkbox" id="fg-band" checked> ${t('95% 구간', '95% band')}</label>
    <label id="fg-fit-label" hidden><input type="checkbox" id="fg-fit"> ${t('학습 보정', 'Learned fit')}</label>
   </div>
   <div class="fg-stats" id="fg-stats" aria-live="polite" aria-atomic="true"></div>
   <svg id="fg-plot" aria-hidden="true"></svg>
   <div class="fg-clock">
    <button type="button" id="fg-play" aria-pressed="false" aria-label="${t('시간 재생', 'Play time')}">${icon('play', 14)}</button>
    <input type="range" min="0" max="120" value="60" step="1" id="fg-time" aria-label="${plotLabel}">
    <span>120${units(t)}</span>
   </div>
   <div id="fg-interval"></div>
 </div>
 <div id="fg-check">
    <div class="fg-check-title">${group('metric', t('요약 방식', 'Summary'), [
      ['error', t('평균 절대오차', 'Mean absolute error')],
      ['average', t('2시간 평균', '2 h mean')],
    ])}<span id="fg-error-title"></span></div>
    <div id="fg-errors"></div>
    <p id="fg-summary"></p>
 </div>
 <div class="fg-view">
  <div id="fg-show" role="group" aria-label="${t('3D에 표시할 모의 조건', 'Simulation for the 3D view')}">
    <span>3D</span><button type="button" data-fg-show="0"></button><button type="button" data-fg-show="1"></button>
  </div>
  ${button('update', t('식후 보정', 'Forecast'), 'glucose')}
  ${button('simulate', t('모의에 넣기', 'Try in body'), 'fork', 'tg-primary')}
 </div>
 <p id="fg-scope"></p>
 <div class="fg-request">
   <div class="tg-options"><input id="fg-query" maxlength="220" type="text" aria-label="${t('식사 실험 문장', 'Meal experiment')}" autocomplete="off"
    placeholder="${t('스무디 탄수화물 40g 식이섬유 6g 20분', 'Smoothie 40 g carbs, 6 g fibre over 20 min')}">
    ${button('read', t('입력', 'Run'), 'play')}</div>
   <p id="fg-message" role="alert" hidden></p>
 </div>
 <div class="fg-more">${S.WorldView.research(t, 'fruit')}${button('csv', t('변화량 CSV', 'Changes CSV'), 'cloud')}</div>
 <details id="fg-details"><summary>${icon('info', 15)}${t('측정값과 예측을 비교하는 법', 'How to read the comparison')}${icon('down', 14)}</summary>
   <p>${t('영국 바스에서 건강한 성인 15명이 일곱 조건을 모두 경험했습니다. 기본 스무디를 마신 시간은 평균 2분, 천천히 마신 시간은 평균 30분입니다. 모형은 식사마다 평균 시간을 사용합니다. 채혈계와 연속혈당계의 각 시작값에서 얼마나 달라졌는지 봅니다. 전신 모형의 혈중값은 채혈계와, 조직액은 연속혈당계와 비교합니다.', 'In Bath, UK, 15 healthy adults completed all seven conditions. The simulator uses mean intake times, including 2 and 30 minutes for the standard and slow smoothie. Each instrument uses its own starting value. We compare simulated blood with capillary readings and tissue fluid with a continuous monitor.')}</p>
   <p>${t('곡선은 측정 시점별 집단 평균입니다. 95% 구간은 15명을 1만 번 재표집한 평균의 범위입니다. 개인의 예측 범위와 다릅니다. 오차는 참가자마다 식후 여섯 시점에서 계산한 뒤 평균했습니다. 2시간 평균은 식전 대비 변화량을 사다리꼴 공식으로 적분해 120분으로 나눈 값입니다. 음수도 그대로 반영합니다.', 'Lines join group means at sampled times. The 95% band describes uncertainty of the observed mean across 10,000 resamples of 15 people. It cannot specify a personal range. We average absolute errors at six post-meal times per person. The two-hour mean integrates changes by trapezoids and divides by 120 min, keeping negative values.')}</p>
   <p>${t('보정은 섭취량, 섭취 시간, 과당과 포도당의 비, 식이섬유를 이용한 회귀입니다. 한 끼 검증은 한 사람과 한 조건 전체를, 두 조건 검증은 한 사람과 두 조건 전체를 학습에서 뺐습니다. 두 조건의 단순 평균 기준은 차이 0입니다.', 'Regression uses dose, duration, fructose to glucose ratio and fibre. Each meal test omitted one person and one condition from fitting. Paired tests omitted the person and both conditions. The mean profile predicts a zero difference.')}</p>
   <p>${t('직접 조절은 일곱 조건 전체로 다시 학습한 모델을 선택할 수 있습니다. 가용 탄수화물 30~50 g, 식이섬유 4~10 g, 과당/포도당 1.2~1.8, 시간 2~30분입니다. 관찰하지 않은 조합도 있으므로 임상 판단이나 식단 처방에 사용할 수 없습니다.', 'Edit drink lets you try an optional model refitted on all seven conditions. Available carbs 30–50 g, fibre 4–10 g, ratio 1.2–1.8 and duration 2–30 min. Many combinations were never tested. Do not use these estimates for clinical or dietary decisions.')}</p>
   ${button('weights', t('실험용 계수 다운로드', 'Download exploratory weights'), 'cloud')}
 </details>
 </section>`;
  }
  S.FruitView = Object.freeze({ name, formats, number, units, markup });
})(globalThis.HWMStudio);
