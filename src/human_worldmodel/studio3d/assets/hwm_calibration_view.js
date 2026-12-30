/* Offline Studio controls for the personal sensor comparison. */
(function (S) {
  'use strict';
  const { icon } = S.WorldView;
  const chart = S.CalibrationChart;
  const btn = (id, text, symbol, cls = '') =>
    `<button type="button" id="ca-${id}" class="${cls}">${symbol ? icon(symbol, 15) : ''}${text}</button>`;
  const minute = (t) => t('분', ' min');
  function upload(t) {
    return `<section id="ca-upload" class="ca-settings" hidden>
   <div class="ca-file-head"><h3>${t('기기 안에서만 읽는 CSV', 'Local CSV import')}</h3>${btn('cancel', t('닫기', 'Close'), 'close')}</div>
   <p>${t('5분마다 구간이 끝난 시각, 도착 시각, 센서 포도당(mg/dL), 맥박(bpm)을 적습니다. 마지막 시각을 0으로 두고 이전 시각은 음수 분으로 씁니다.', 'Use bin end, arrival, glucose (mg/dL) and pulse (bpm) every five minutes. Enter earlier times as negative minutes relative to the file end at zero.')}</p>
   <p>${t('빈칸은 누락으로 처리합니다. 2시간 이상, 최대 31일과 512 KiB까지 읽습니다. 이름과 날짜는 빼세요. 파일을 서버로 보내거나 저장하지 않으며, 창을 닫으면 기록이 지워집니다.', 'Leave gaps blank. Supply 2 hours to 31 days, up to 512 KiB. Omit names and dates. Readings stay in this tab, are never uploaded or saved and clear on close.')}</p>
   <div class="ca-file-actions"><label>${t('0분의 기기 시각', 'Device time at 0')}<input id="ca-now" autocomplete="off" required type="time" step="60"></label>
    ${btn('template', t('양식 받기', 'Template'), 'cloud')}
    ${btn('pick', t('CSV 선택', 'Choose CSV'), 'folder', 'ca-primary')}
    <input id="ca-file" type="file" accept=".csv,text/csv" hidden>
   </div>
   <p id="ca-file-error" class="ca-alert" role="alert" hidden></p>
 </section>`;
  }
  function test(t) {
    const numeric = (k, label, unit, value, max, step = 1) =>
      `<label>${label} <span><input id="ca-${k}" type="number" required min="0" max="${max}" step="${step}" value="${value}" autocomplete="off">${unit}</span></label>`;
    return `<section id="ca-trial" class="ca-settings" hidden>
   <div class="ca-file-head"><h3>${t('앞으로 두 시간', 'Next two hours')}</h3>
   ${btn('cancel-trial', t('취소', 'Cancel'), 'close')}</div>
   <div class="ca-sentence"><input id="ca-query" type="text" autocomplete="off" spellcheck="false" maxlength="480" aria-label="${t('이후 계획', 'Future plan')}" placeholder="${t('초코파이 2개 먹고 30분 뒤 20분 걷기', '45 g carbs, 30 min later walk for 20 min')}">
    ${btn('parse', t('문장 적용', 'Use text'), 'send', 'ca-primary')}</div>
   <div id="ca-numbers">
     ${numeric('carb', t('탄수화물', 'Carbs'), 'g', 45, 150)}
     ${numeric('fat', t('지방', 'Fat'), 'g', 10, 60)}
     ${numeric('protein', t('단백질', 'Protein'), 'g', 15, 75)}
     ${numeric('start', t('걷기 시작', 'Walk after'), minute(t), 30, 115, 5)}
     ${numeric('duration', t('걷는 시간', 'Walk for'), minute(t), 20, 120, 5)}
   </div>
   <div class="ca-trial-notes"><p>${t('숫자로 적용하면 바로 먹고 지정한 분 뒤에 걷습니다. 두 예측 모두 과거 일정은 가립니다. 차이는 가정에 따른 예측이며 인과 효과는 알 수 없습니다.', 'Numbers place food at issue time, then a walk after the delay. Both branches hide past logs. Differences are conditional predictions and cannot establish causality.')}</p>
    ${btn('apply', t('수치 적용', 'Use numbers'), 'sliders', 'ca-primary')}</div>
   <p id="ca-action-error" class="ca-alert" role="alert" hidden></p>
 </section>`;
  }
  function clockPanel(t) {
    return `<section id="ca-rewind" hidden>
   <div><span id="ca-back-label"></span><input type="range" id="ca-origin" min="0" step="1" aria-label="${t('예측 출발 시점', 'Forecast origin')}">
    <div class="ca-rewind-steps">${[-120, -60, 0].map((m) => `<button type="button" data-ca-origin="${m}">${m ? m + minute(t) : t('최신', 'Latest')}</button>`).join('')}</div>
   </div>
   <p>${t('도착한 기록만 사용합니다. 가능하면 대조를 위해 2시간 전부터 시작합니다. 마지막 기록 이후를 보려면 최신을 누르세요.', 'Only delivered readings enter the forecast. We hold out two hours for comparison when possible. Choose Latest for the last eligible origin.')}</p>
 </section>`;
  }
  function history(t) {
    return `<section class="ca-reference">
   <div class="ca-ref-head"><h3 id="ca-header">${t('개인 기준값', 'Personal reference')}</h3><span id="ca-length"></span></div>
   <div class="ca-ref-values">${chart
     .names(t)
     .map(
       (name, k) => `<div class="ca-signal${k}">
      <svg id="ca-strip${k}" aria-hidden="true" viewBox="0 0 120 26" preserveAspectRatio="none"></svg>
      <span>${name} <b id="ca-center${k}"></b></span>
      <small id="ca-count${k}"></small>
    </div>`,
     )
     .join('')}</div>
   <label class="ca-short"><input type="checkbox" id="ca-short">${t('최근 2시간만 사용', 'Use only the last 2 hours')}</label>
 </section>`;
  }
  function tools(t) {
    return `<div class="ca-detail">
   <details id="ca-method">
   <summary>${icon('info', 15)}${t('모델과 정확도', 'Model and accuracy')}${icon('down', 14)}</summary>
   <div class="ca-method-text">
    <p>${t('두 모델 모두 브르노 56명의 기록으로 학습한 GRU 두 개의 예측을 5분마다 평균합니다. 하루 GRU는 최근 2시간의 변화와 최대 하루의 개인 평균·변동성을 반영합니다. 기록이 적을수록 공통 기준에 가깝게 추정합니다.', 'Both models average two GRUs trained on 56 people in Brno at five-minute steps. The day model uses two hours of recent changes and up to a day of personal level and variation. Sparse estimates pull toward a common reference.')}</p>
    <p>${t('실제 센서와 전신 모의값은 다릅니다. 범위는 시점별로 90%를 목표로 브르노에서 맞췄습니다. 개인이나 다른 기기에서 이 비율을 보장할 수 없습니다.', 'Simulated values differ from real sensors. Each time point targets 90% coverage calibrated in Brno. Coverage can change for an individual or another device.')}</p>
    <p>${t('기존 GRU는 두 시간, 실험 모델은 최대 하루의 이력을 사용합니다. 오차 학습은 과거 예측과 그 뒤 도착한 측정값을 짝지어 남은 오차와 범위를 다시 추정합니다. 보정하면 오차가 커질 수도 있습니다.', 'The original GRU uses two hours. The experimental model uses up to one day. Local training pairs earlier forecasts with delivered readings to learn residual errors and ranges. This can also increase error.')}</p>
    <div id="ca-validation"></div>
    ${S.WorldView.research(t, 'calibration')}
    <p>${t('모델 파일은 브르노 데이터에서 학습한 공통 가중치와 범위 계수만 담습니다. 내 기록은 포함하지 않습니다.', 'The model file contains shared weights and range factors trained in Brno. It excludes local readings.')}</p>
    ${btn('weights', t('하루 GRU 받기 · JSON', 'Day GRU JSON'), 'cloud')}
   </div></details>
   <details id="ca-audit" hidden><summary>${icon('chart', 15)}${t('지난 하루의 예측 오차', 'Check the last day')}${icon('down', 14)}</summary>
   <div class="ca-method-text"><p>${t('일정을 숨기고 파일 끝에서 30분씩 거슬러 올라가 최대 48번 예측합니다. 나중에 두 값이 모두 있으면 오차에 포함합니다. 서로 겹치는 예측으로 개인의 정확도를 보장할 수 없습니다.', 'Replay up to 48 issues at half-hour steps back from the file end with logs hidden. Only complete later pairs count. These overlapping forecasts cannot guarantee individual accuracy.')}</p>
   ${btn('evaluate', t('오차 계산', 'Evaluate'), 'chart')}<output id="ca-progress" aria-live="polite"></output>
   <div id="ca-scores"></div></div></details>
   ${btn('csv', t('예측 CSV', 'Forecast CSV'), 'cloud')}
 </div>`;
  }
  function markup(l) {
    const { t } = l;
    return `<div id="ca-shell">
   <div class="ca-toolbar">
      <div role="group" aria-label="${t('기록 선택', 'History source')}" class="ca-sources">
       ${['sim', 'practice', 'file']
         .map(
           (id, i) => `<button type="button" data-ca-src="${id}" aria-pressed="${i === 0}">
        ${icon(['human', 'clock', 'import'][i], 16)}${[t('현재 전신', 'Current body'), t('모의 하루', 'Simulated day'), t('내 CSV', 'My CSV')][i]}</button>`,
         )
         .join('')}
      </div>
      <div class="ca-source-copy"><span id="ca-source"></span><span id="ca-note"></span>
      ${btn('clear', t('기록 지우기', 'Clear file'), 'close')}</div>
   </div>
   ${upload(t)}
   <div class="ca-main">
     <div class="ca-spatial">${S.CalibrationBody.markup(t)}${history(t)}</div>
     <div class="ca-board">
       ${clockPanel(t)}
       <div class="ca-arm-bar">
         <div role="group" aria-label="${t('예측 모델', 'Prediction model')}" class="ca-networks">
          <button type="button" data-ca-arm="gru" aria-pressed="true">${t('기존 GRU', 'Original GRU')}</button>
          <button type="button" data-ca-arm="personal" aria-pressed="false">${t('하루 GRU · 실험', 'Day GRU · trial')}</button>
         </div>
         <button type="button" id="ca-train" aria-pressed="false" hidden>${icon('ai', 15)}${t('오차 학습', 'Learn errors')}</button>
         <span id="ca-use-day">${t('개인 오차 학습은 모의 하루 또는 내 CSV에서 가능합니다.', 'Learn local errors with a simulated day or a CSV.')}</span>
       </div>
       <div id="ca-learn-note" role="status" hidden></div>
       <div class="ca-plan-bar"><label for="ca-policy">${icon('sliders', 16)}${t('입력', 'Inputs')}</label>
         <select id="ca-policy">
           <option value="blind">${t('센서 이력만', 'Sensors only')}</option>
           <option value="past">${t('과거 일정 포함', 'Include past logs')}</option>
           <option value="plan">${t('과거와 미래 일정 포함', 'Include past and plan')}</option>
           <option value="future">${t('미래 일정 포함', 'Include plan only')}</option>
           <option value="edit" disabled>${t('편집한 미래 일정', 'Edited future')}</option>
         </select>
         ${btn('experiment', t('일정 실험', 'Edit plan'), 'fork')}
       </div>
       ${test(t)}
       <div id="ca-error" class="ca-alert" role="alert" hidden></div>
       <div id="ca-forecast">
         <p id="ca-conditions" role="status" hidden></p>
         <div class="ca-time">
           <div><span id="ca-instant"></span>${icon('right', 18)}<strong id="ca-stamp"></strong><output id="ca-lead" for="ca-offset"></output></div>
           <div class="ca-jump">${[30, 60, 120].map((m) => `<button type="button" data-ca-step="${m}" aria-pressed="${m === 60}">+${m}</button>`).join('')}</div>
         </div>
         <input id="ca-offset" type="range" min="5" max="120" value="60" step="5" aria-label="${t('예측 시간, 분', 'Forecast horizon in minutes')}">
         ${chart.markup(t)}
         <div class="ca-feedback">
           <button type="button" id="ca-reveal" aria-pressed="false"></button>
           <span id="ca-report" role="status"></span>
         </div>
       </div>
       ${tools(t)}
       <p class="ca-advice">${t('연구용 예측입니다. 혈액이나 소변의 당을 측정하지 않으며 진단이나 약물 조절에 쓸 수 없습니다.', 'Research forecast only. It cannot measure blood or urine glucose or guide diagnosis or dosing.')}</p>
     </div>
   </div>
 </div>`;
  }
  function reference(root, context, out, l) {
    const q = (id) => root.querySelector('#ca-' + id);
    const { t } = l;
    const n = out.history.length;
    q('length').textContent = ((n * 5) / 60).toFixed(n % 12 ? 1 : 0) + t('시간', ' h');
    q('short').disabled = context.history.length <= 24 || out.arm === 'gru' || out.local === true;
    q('header').textContent =
      out.arm === 'personal' ? t('개인 기준값', 'Personal reference') : t('입력 평균', 'Input mean');
    q('short').parentElement.hidden = out.arm === 'gru';
    for (const k of [0, 1]) {
      const values = out.history.map((row) => row[k]);
      const ref = out.reference;
      const valid = values.filter((v) => v !== null);
      const mid = ref.center[k],
        a = Math.min(mid, ...valid),
        b = Math.max(mid, ...valid);
      const y = (v) => 2 + ((b - v) * 22) / Math.max(b - a, 0.25);
      const d = values
        .map((v, i) =>
          v === null
            ? ''
            : (!i || values[i - 1] === null ? 'M' : 'L') +
              ((i * 120) / (n - 1)).toFixed(1) +
              ' ' +
              y(v).toFixed(1),
        )
        .join('');
      q('strip' + k).innerHTML = '<path d="M0 ' + y(mid) + 'h120"/><path d="' + d + '"/>';
      q('center' + k).textContent = mid.toFixed(1) + (k ? ' bpm' : ' mg/dL');
      const adjusted = Math.ceil(context.held / 5);
      q('count' + k).textContent =
        ref.count[k] + '/' + n + t('개', ' bins') + (adjusted ? t(' · 초기값 포함', ' · includes fill') : '');
    }
  }
  function scores(rows, l, arm, local) {
    const { t } = l;
    return rows
      .map(
        (row) =>
          `<h4>+${row.minutes}${minute(t)} · ${row.pairs} / ${row.issues} ${t('관측 쌍', 'observed pairs')}</h4>` +
          (row.pairs === 0
            ? ''
            : `<table><thead><tr><th>MAE</th><th>${local ? t('학습 후', 'After') : arm === 'gru' ? t('기존', 'Original') : t('하루', 'Day')}</th><th>${local ? t('학습 전', 'Before') : arm === 'gru' ? t('하루', 'Day') : t('기존', 'Original')}</th><th>${t('직전', 'Last')}</th><th>${t('포함률', 'In range')}</th></tr></thead><tbody>${row.channels.map((v, k) => `<tr><th scope="row">${k ? 'bpm' : 'mg/dL'}</th><td>${chart.fmt(v.mae)}</td><td>${chart.fmt(v.baseline)}</td><td>${chart.fmt(v.last)}</td><td>${Math.round(v.coverage * 100)}%</td></tr>`).join('')}</tbody></table>`),
      )
      .join('');
  }
  function evidence(t, arm, local) {
    const key = arm + '_' + (local ? 'adapt' : 'frozen');
    const name = arm === 'gru' ? t('기존 GRU', 'Original GRU') : t('하루 GRU', 'Day GRU');
    const groups = [
      ['brno', 'Brno'],
      ['duke', 'Duke'],
      ['glucdict', 'Glucdict'],
    ];
    return `<h4>${name} · ${local ? t('오차 학습 후', 'After feedback') : t('오차 학습 전', 'Before feedback')}</h4>
    <p>${t('일정 없이 첫날 이후 60분 예측을 대조했습니다. 오차는 사람별 평균 절대오차를 다시 평균한 값입니다. 괄호 안은 90% 범위에 들어온 비율입니다.', 'One-hour forecasts after day one, logs hidden. Errors average the mean absolute error per person. Parentheses give coverage of the 90% range.')}</p>
    <table><thead><tr><th>${t('자료', 'Data')}</th><th>CGM · mg/dL</th><th>${t('맥박', 'Pulse')} · bpm</th></tr></thead><tbody>${groups
      .map(([site, title]) => {
        const cell = S.CalibrationEvidence.sixty[site],
          a = cell.arms[key];
        return `<tr><th scope="row">${title} · ${cell.units}</th>${[a.cgm, a.pulse].map((v) => `<td>${v.mae.toFixed(2)} (${(v.coverage * 100).toFixed(1)}%)</td>`).join('')}</tr>`;
      })
      .join('')}</tbody></table>
    <p>${t('하루 모델의 종합 오차는 브르노에서 줄고 듀크와 Glucdict에서 늘었습니다. 하루 모델에 오차 학습을 더하니 반대 경향이 나타났습니다. Glucdict는 참가자 12명으로 보고됐으나 연결 정보가 없어 기록 13개를 따로 집계했습니다.', 'The day model reduced joint error in Brno and increased it in Duke and Glucdict. Adding feedback to this model reversed the pattern. Glucdict reports 12 participants. We aggregate 13 recording folders because the mapping is unknown.')}</p>`;
  }
  S.CalibrationView = Object.freeze({ markup, reference, scores, evidence });
})(globalThis.HWMStudio);
