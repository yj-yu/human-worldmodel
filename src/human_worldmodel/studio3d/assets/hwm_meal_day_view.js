/* Controls for an optional day of premeal CGM. Only numeric bin summaries
 * go to the plot. Empty bins remain gaps. */
(function (S) {
  'use strict';
  const { icon } = S.WorldView;
  const D = S.MealDayModel;
  const name = (t, k) =>
    ({
      residual_60: t('기존 60분', 'Original 60 min'),
      decay_60: t('감쇠 보정', 'Decay'),
      matched: t('동일 표본', 'Same sample'),
      fixed: t('100 기준', 'Fixed at 100'),
      history: t('하루 반영', 'With history'),
      scaled: t('하루 + 변동 폭', 'History + IQR'),
    })[k];
  const button = (key, title, symbol) =>
    `<button type="button" id="md-${key}">${symbol ? icon(symbol, 14) : ''}${title}</button>`;
  const field = (
    t,
    k,
    label,
  ) => `<label><span>${label}</span><input id="md-${k}" type="number" autocomplete="off" inputmode="decimal"
   min="${k === 'median' ? 20 : 0}" max="${k === 'median' ? 600 : 580}" step="any" required></label>`;
  function inputs(t) {
    return `<section id="md-input" class="mu-entry" hidden>
     <div class="mu-row"><b>${t('직전 하루 · mg/dL', 'Previous day · mg/dL')}</b><span id="md-source"></span></div>
     <div id="md-graph" hidden></div>
     <div class="md-pair" id="md-summary">
        ${field(t, 'median', t('중앙값', 'Median'))}
        ${field(t, 'iqr', t('사분위 범위', 'Interquartile range'))}
     </div>
     <div class="md-slider">
       <span id="md-left"></span>
       <input id="md-level" type="range" min="20" max="600" step="1" aria-label="${t('직전 하루 중앙값 조정, mg/dL', 'Adjust prior median in mg/dL')}">
       <span id="md-right"></span>
     </div>
     <p id="md-influence"></p>
     <div class="mu-row md-files">
       <input id="md-file" type="file" accept=".csv,text/csv" hidden>
       ${button('import', t('CSV 열기', 'Open CSV'), 'import')}
       ${button('demo', t('예시 불러오기', 'Try example'))}
       ${button('template', t('양식 받기', 'Template'), 'cloud')}
     </div>
     <p id="md-warning" hidden role="alert"></p>
     <p id="md-fileinfo"></p>
     <details id="md-format"><summary>${t('CSV 형식과 시간 기준', 'CSV format and timing')}${icon('down', 14)}</summary>
      <p>${t('첫 줄은 minute,glucose입니다. 식사 시작이 0분이며 −1440분부터 +60분까지의 상대 시각과 센서값(mg/dL)만 적습니다. 이름, 날짜, +120분 값은 넣지 마세요.', 'Start with minute,glucose. Use only minutes relative to the start of the meal (−1440 to +60) and sensor values in mg/dL. Omit names, dates and the 120-min result.')}</p>
      <p>${t('직전 하루를 식전 15분까지 95구간으로 나눕니다. 최소 76구간을 채우고, 식전 15분에는 서로 다른 시각이 두 개 이상 필요합니다. 식후 10분 초과~15분, 25분 초과~30분, 55분 초과~60분의 마지막 값을 읽습니다.', 'We need at least 76 of 95 quarter hours before the last 15 min, then two distinct times in the final 15 min before eating. We take the last reading in each of (10, 15], (25, 30] and (55, 60] min.')}</p>
      <p>${t('CSV를 읽으면 센서 입력 네 개가 바뀝니다. 현재 식사와 전신은 유지됩니다. 이 창을 닫거나 관측 탭 또는 식사를 바꾸면 기록을 지웁니다.', 'Opening a CSV replaces the four readings and keeps the meal and body. Closing this panel or changing the meal or observation tab clears the readings.')}</p>
     </details>
     </section>`;
  }
  function options(t) {
    return `<div id="md-options" hidden>
       <div class="md-pair">
         <label><span>${t('비교할 60분 모형', '60-min comparator')}</span><select id="md-control">${D.comparisons.map((k) => `<option value="${k}">${name(t, k)}</option>`).join('')}</select></label>
         <label><span>${t('하루 모형의 구간 폭', 'History band width')}</span><select id="md-band">
         <option value="constant">${t('고정', 'Constant')}</option>
         <option value="scaled">${t('변동 폭 반영', 'By prior IQR')}</option>
         </select></label>
       </div>
       <p id="md-hint"></p>
    </div>`;
  }
  function explain(t) {
    return `<details id="md-explain" hidden>
    <summary>${icon('info', 15)}${t('이전 기록이 예측을 바꾸는 원리', 'How history changes the forecast')}${icon('down', 14)}</summary>
    <p>${t('브르노 58명 597끼에서 학습한 모형입니다. 하루 중앙값에서 식전 센서값을 빼고 ±60 mg/dL 안으로 제한했습니다. 이 차이가 10 mg/dL 커지면 다른 입력이 같을 때 예측 변화량이 약 3.89 mg/dL 커집니다. 한계에 닿으면 더 커지지 않습니다.', 'We fitted 597 meals from 58 people in Brno. We subtract the starting reading from the prior median and clip to ±60 mg/dL. Each additional 10 mg/dL in this difference adds about 3.89 mg/dL to the predicted change, holding other inputs fixed, until clipping.')}</p>
    <p>${t('직전 하루 기록을 15분씩 나누고 각 구간의 중앙값을 구했습니다. 그 중앙값들의 75백분위수와 25백분위수 차이가 사분위 범위입니다. 변동 폭을 반영하면 예측 구간만 달라집니다. 듀크에서는 어떤 설정도 목표 포함률 90%에 도달하지 못했습니다.', 'We summarize each prior 15-min bin by its median. The interquartile range (IQR) is the 75th minus the 25th percentile across these medians. It can adjust the band only. Neither band reached 90% coverage in Duke.')}</p>
    <p>${t('두 예측은 모두 60분까지의 기록으로 120분째 변화를 계산합니다. 실제 기록의 오차는 같은 식사를 짝지어 비교했고 사람마다 같은 가중치를 주었습니다. 브르노에서 한 사람의 모든 기록을 제외하고 예측과 구간을 검증했습니다. 듀크에는 고정된 계수를 적용했습니다.', 'Both forecasts use readings through 60 min for change at 120 min. Study results pair the same meals and weight people equally. Brno held each participant out of both fitting and calibration. Duke used the locked Brno coefficients.')}</p>
    <p>${t('연구용입니다. 건강 상태 판단, 식단이나 투약 결정에 사용하지 마세요. 예측 CSV에는 입력값이 반영된 계산 결과가 담깁니다.', 'For research only. Do not use this to assess health or make diet or medication decisions. The forecast CSV contains results derived from the inputs.')}</p>
    ${button('weights', t('하루 보정 계수 받기', 'Download history model'), 'cloud')}
   </details>`;
  }
  function chart(t, record) {
    const bins = record.timeline,
      mid = record.median;
    const valid = bins.filter(Number.isFinite);
    const lo = Math.floor((Math.min(...valid) - 6) / 5) * 5,
      hi = Math.ceil((Math.max(...valid) + 6) / 5) * 5;
    const x = (i) => 40 + (344 * (i + 0.5)) / bins.length;
    const y = (n) => 11 + ((hi - n) * 72) / (hi - lo);
    let d = '',
      points = '',
      prev = false;
    bins.forEach((v, i) => {
      if (v === null) {
        prev = false;
        return;
      }
      d += (prev ? 'L' : 'M') + x(i) + ',' + y(v);
      points += `<circle cx="${x(i)}" cy="${y(v)}" r="1.45"/>`;
      prev = true;
    });
    const axis = [t('−24시간', '−24 h'), t('−12시간', '−12 h'), t('−15분', '−15 min')];
    const label = t(
      '직전 하루 15분 구간 중앙값. 빈 구간은 선으로 연결하지 않습니다.',
      'Prior 15-min medians. Gaps have no connecting line.',
    );
    return `<svg viewBox="0 0 390 111" role="img" aria-label="${label}">
     <path d="M40 11H384 M40 83H384" stroke="#2c485c"/>
     <path d="M40 ${y(mid)}H384" stroke="#fbd88d" stroke-dasharray="3 3"/>
     <path d="${d}" fill="none" stroke="#75d9e9" stroke-width="1.9"/>
     <g fill="#75d9e9">${points}</g>
     <g fill="#bed0e1" font-size="12"><text x="34" y="16" text-anchor="end">${hi}</text><text x="34" y="86" text-anchor="end">${lo}</text>
        <text x="40" y="104">${axis[0]}</text><text x="214" y="104" text-anchor="middle">${axis[1]}</text>
        <text x="384" y="104" text-anchor="end">${axis[2]}</text>
     </g></svg>`;
  }
  S.MealDayView = Object.freeze({ inputs, options, explain, chart, name });
})(globalThis.HWMStudio);
