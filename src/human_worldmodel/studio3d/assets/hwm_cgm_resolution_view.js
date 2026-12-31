/* Native inputs, two linked sensor views and a matched evidence panel. */
(function (S) {
  'use strict';
  const A = S.CgmResolutionData,
    F = A.model,
    { icon } = S.WorldView;
  const button = (k, label, symbol = '', cls = '') =>
    `<button type="button" id="h5-${k}" class="${cls}">${symbol ? icon(symbol, 14) : ''}${label}</button>`;
  const fmt = (x) => (Number.isFinite(x) ? x.toFixed(1) : '—');
  const signed = (x, n = 1) => (x < 0 ? '−' : x > 0 ? '+' : '') + Math.abs(x).toFixed(n);
  function labels(t) {
    return {
      local: t('5분 보정', '5-min fit'),
      previous: t('기존 15분 보정', '15-min fit'),
      aligned: t('같은 구간 · 계수 3개', 'Matched 3-term fit'),
      hold: t('직전 값 유지', 'Hold latest'),
      trend: t('최근 추세', 'Half trend'),
      shared: t('공통 모델', 'Shared fit'),
      sim: t('모의 센서', 'Simulated CGM'),
      edited: t('모의값 조정', 'Edited example'),
      file: t('내 CSV', 'My CSV'),
      example: t('예시 CSV', 'Sample CSV'),
      brno: t('브르노', 'Brno'),
      stanford: t('스탠퍼드', 'Stanford'),
      duke: t('듀크', 'Duke'),
    };
  }
  function strip(t, key) {
    const more = key === 'micro';
    return `<section id="h5-${key}" class="h5-strip" hidden>
   <div><button type="button" data-h5-detail="${more ? 'capillary' : 'tip'}">
    <span class="h5-curr"><small>CGM</small><b>—</b></span>
    <svg viewBox="0 0 148 38" aria-hidden="true"></svg>
    <span class="h5-ahead"><small>+15</small><b>—</b></span>
    <span class="h5-site"><span><small>mg/dL</small>${more ? t('모세혈관', 'Capillary') : t('센서 끝', 'Sensor tip')}</span>${icon('more', 12)}</span>
   </button>
   <button type="button" data-h5-play="${key}" aria-label="${t('5분씩 재생', 'Play in five-minute steps')}" aria-pressed="false">${icon('play', 15)}</button></div>
   ${more ? `<label><b id="h5-elapsed"></b><input type="range" id="h5-fine" aria-label="${t('단면의 식후 시간', 'Minutes after meal in section')}" min="0" max="120" step="1"><span>mg/dL</span></label>` : ''}
  </section>`;
  }
  function markup(t) {
    const name = labels(t);
    const min = t('분', ' min');
    return `<section id="h5-panel" hidden>
  <div class="h5-heading">
    <div><b>${t('15분 뒤 센서 예측', 'CGM in 15 minutes')}</b><small id="h5-origin"></small></div>
    ${button('play', t('시간 재생', 'Replay'), 'play', 'tg-primary')}
  </div>
  <div class="h5-sources tg-tabs" role="group" aria-label="${t('센서값 출처', 'Source of readings')}">
    <button type="button" data-h5-source="sim" aria-pressed="true">${name.sim}</button>
    <button type="button" data-h5-source="file" aria-pressed="false">${t('기기 기록 CSV', 'Use a CGM file')}</button>
  </div>
  <section id="h5-load" hidden>
   <div class="h5-picker">
    <input id="h5-file" type="file" accept=".csv,text/csv" aria-label="${t('상대 시각 CSV', 'Relative-time CSV')}" hidden>
    ${button('browse', t('CSV 열기', 'Open CSV'), 'cloud', 'tg-primary')}${button('demo', t('예시 재생', 'Try sample'))}${button('erase', t('지우기', 'Clear'))}
   </div>
   <div id="h5-state" role="status"></div><div id="h5-error" role="alert" hidden></div>
   <details id="h5-format"><summary>${t('CSV 형식과 최소 기록', 'CSV format and minimum history')}${icon('down', 13)}</summary>
    <p><code>minute,glucose</code> · ${t('식사 시작을 0분으로 둡니다. −1440~+120분과 mg/dL(20~600) 두 열만 넣으세요. 이름과 날짜는 제외합니다.', 'Use two numeric columns with meal onset at zero. Minutes −1440 to +120 and mg/dL from 20 to 600. Omit names and dates.')}</p>
    <p>${t('−1440분부터 −15분 직전까지 5분 단위로 228칸 이상, 연속 10칸이 96구간 이상 필요합니다. +30~+60분은 5분마다 모두 넣고 그 뒤는 선택입니다.', 'Before the final 15 minutes, include at least 228 earlier bins and 96 runs of ten. Include every five minutes from +30 to +60. Later values are optional.')}</p>
    <p>${t('기존 방식과 비교하려면 이전 15분 칸 76개 이상과 연속 4칸 32구간 이상도 필요합니다. 최근 5분간의 마지막 값을 쓰고 빈칸은 유지합니다. 창이나 식사를 바꾸면 기록을 지웁니다.', 'For the earlier fit we also need 76 quarter-hour bins and 32 runs of four. We take the latest reading in each recent five-minute bin and leave gaps empty. Switching meals or leaving clears the file.')}</p>
    ${button('template', t('예시 CSV 받기', 'Download sample CSV'), 'cloud')}
   </details>
  </section>
  <section id="h5-card">
    <div class="h5-data">
      <div class="h5-curr"><span id="h5-now-title">CGM</span><b id="h5-now">—</b></div>
      <div class="h5-ahead"><span id="h5-new-title">${name.local}</span><b id="h5-new">—</b></div>
      <div class="h5-other"><span id="h5-old-title">${name.previous}</span><b id="h5-old">—</b></div>
    </div>
    <div class="h5-tools">
     <label>${t('비교', 'Compare')}<select id="h5-compare">${['previous', 'hold', 'trend', 'shared', 'aligned'].map((k) => `<option value="${k}">${name[k]}</option>`).join('')}</select></label>
     <label><input type="checkbox" id="h5-band">${t('90% 구간', '90% band')}</label>
    </div>
    <div class="h5-graph"><svg id="h5-plot" viewBox="0 0 450 183" aria-hidden="true"></svg></div>
    <div class="h5-range"><b id="h5-age"></b><input type="range" id="h5-time" min="0" max="120" step="1" aria-label="${t('식후 경과 시간', 'Minutes after meal onset')}"><small>mg/dL</small></div>
    <p id="h5-note"></p>
    <div class="h5-controls">
     ${button('back', t('이전', 'Back'), 'back')}
     ${button('step', '+5' + min, 'play')}
     ${button('check', t('결과 보기', 'See outcome'), 'more', 'tg-primary')}
     ${button('view', t('감지부', 'Tip'), 'glucose')}
    </div>
    <div id="h5-score" aria-live="polite"></div>
    <div id="h5-error-row"></div>
    <details id="h5-table"><summary>${t('시점별 예측과 오차', 'Forecasts and errors by time')}${icon('down', 14)}</summary>
      <div id="h5-rows"></div>
      <p>${t('시각을 누르면 예측을 낸 시점으로 돌아갑니다. 결과는 해당 시각에 도달해야 보입니다.', 'Tap a time to revisit a forecast. Each outcome appears when its time arrives.')}</p>
    </details>
  </section>
  <details id="h5-training"><summary><span id="h5-count"></span>${icon('down', 14)}</summary>
    <div id="h5-simulation">
      <label class="h5-range">${t('이전 하루 변동 폭', 'Prior day variation')}<input type="range" min="0" max="200" step="5" id="h5-variation" value="100"><b id="h5-percent"></b></label>
      <p>${t('이전 하루와 센서값은 모의값입니다. 센서값을 바꾸면 해당 시점부터 예측을 다시 계산합니다. 계산에는 그 시점까지의 7개 값이 들어갑니다.', 'The prior day and CGM readings are simulated. Edits update forecasts from that time on. Each forecast uses the last seven readings.')}</p>
      <div id="h5-fields">${Array.from({ length: 7 }, (_, i) => `<label><span></span><input id="h5-n${i}" autocomplete="off" inputmode="decimal" type="number" min="20" max="600" step="any" disabled></label>`).join('')}</div>
      <div class="h5-picker">${button('restore', t('초기화', 'Reset'), 'reset')}${button('apply', t('모의값 적용', 'Apply edits'), 'check', 'tg-primary')}</div>
      <p id="h5-alert" role="alert" hidden></p>
    </div>
    <p id="h5-fit-note"></p>
    <div id="h5-terms"></div>
    <p>${t('공통 계수는 브르노 58명으로 학습했습니다. 이전 하루의 연속된 10칸마다 앞 7칸으로 10번째 값을 맞추며 다시 학습합니다. 변화량은 계수별 기여를 합한 뒤 ±60 mg/dL로 제한합니다.', 'The shared fit used 58 people in Brno. For each gap-free sequence of ten earlier bins, the local fit predicts the tenth from the first seven. It limits the summed change to ±60 mg/dL.')}</p>
  </details>
  <section id="h5-evidence">
    <div class="h5-heading"><b>${t('공개 기록의 오차', 'Error on public data')}</b>${S.WorldView.research(t, 'resolution')}</div>
    <div class="tg-tabs" role="group" aria-label="${t('검증 집단', 'Evaluation sample')}">
     ${['stanford', 'duke', 'brno'].map((k) => `<button type="button" data-h5-site="${k}" aria-pressed="false">${name[k]}</button>`).join('')}
    </div>
    <p id="h5-size"></p><div id="h5-bars"></div>
    <p id="h5-result"></p><p id="h5-limit"></p>
  </section>
  <p id="h5-private" hidden>${t('예측 CSV의 직전 값 유지 항목에는 입력한 센서값이 포함됩니다. 공통 모델에는 개인 기록과 보정한 계수가 들어가지 않습니다.', 'The forecast CSV includes readings in the rows marked hold. The shared model excludes your readings and local coefficients.')}</p>
  <div class="h5-export">${button('csv', t('예측 CSV', 'Forecast CSV'), 'cloud')}${button('weights', t('공통 모델 JSON', 'Shared model JSON'), 'cloud')}</div>
  <p>${t('전신과 조직은 모의 상태입니다. 센서값 예측은 혈액·소변 농도나 장기 기능을 측정하지 않으며 진단·치료에 사용할 수 없습니다.', 'Body and tissue are simulated. A CGM forecast cannot measure blood, urine or organ function. Unsuitable for diagnosis or treatment.')}</p>
 </section>`;
  }
  S.CgmResolutionView = Object.freeze({ strip, markup, labels, fmt, signed });
})(globalThis.HWMStudio);
