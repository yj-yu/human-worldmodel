/* The body simulation and the paired-device study have separate inputs,
 * clocks and questions. Both remain visible as distinct tabs. */
(function (S) {
  'use strict';
  const { icon } = S.WorldView;
  const btn = (id, title, symbol = '', cls = '') =>
    `<button type="button" id="tg-${id}" class="${cls}">${symbol ? icon(symbol, 15) : ''}${title}</button>`;
  const group = (key, options) =>
    `<div class="tg-tabs">${options.map(([value, name], i) => `<button type="button" data-tg-${key}="${value}" aria-pressed="${!i}">${name}</button>`).join('')}</div>`;
  function agreement(t) {
    const sources = group('site', [
      ['transfer', t('1형 · 그룹 검증', 'Type 1 · Test')],
      ['development', t('2형 · 내부', 'Type 2')],
      ['bath', t('바스 · 외부', 'Bath · External')],
    ]);
    const opts = [
      ['all', t('전체', 'All checks')],
      ['first', t('이전값 없음', 'No earlier check')],
      ['later', t('이전값 있음', 'Prior checks')],
      ['rising', t('상승 중', 'Rising')],
      ['stable', t('완만한 변화', 'Slow change')],
      ['falling', t('하강 중', 'Falling')],
    ];
    return `<section class="tg-content" id="tg-compare" hidden>
      <h3>${t('두 기기의 차이는 얼마나 예측할 수 있을까?', 'Can we predict the gap between two devices?')}</h3>
      <p>${t('손끝 혈당계와 연속혈당계가 함께 기록된 시점을 비교했습니다. 오차는 두 값의 차이를 예측할 때 빗나간 평균 크기입니다. 낮을수록 좋습니다.', 'Paired readings compare a capillary meter with a glucose monitor. Bars show mean absolute error when predicting the meter minus monitor difference. Lower is better.')}</p>
      <div class="tg-options">${sources}<select id="tg-group" aria-label="${t('측정 조건', 'Measurement context')}">${opts.map(([value, name]) => `<option value="${value}">${name}</option>`).join('')}</select></div>
      <div class="tg-box" id="tg-evidence" aria-live="polite"></div>
      <p id="tg-interpret"></p>
      <p id="tg-cohort"></p>
      <div class="tg-publications">${S.WorldView.research(t, 'sensorGap')}${S.WorldView.research(t, 'fruit')}</div>
      <details id="tg-local"><summary>${icon('import', 16)}${t('내 기록으로 오차 비교', 'Check a local file')}${icon('down', 14)}</summary>
      <div class="tg-import">
        <p>${t('15분 간격의 연속혈당계와 간헐적 손끝 혈당계 기록을 사용합니다. 마지막 시각은 0, 앞선 시각은 음수 분으로 입력하세요. 측정하지 않은 값은 비워 둡니다.', 'Use 15-minute sensor readings and intermittent capillary checks. Minutes run up to zero at file end. Leave missing cells blank.')}</p>
        <code>end_min,cgm_mg_dl,meter_mg_dl</code>
        <p>${t('한 사람의 연속 기록만 사용하세요. 직전 15분 센서값이 있는 측정 쌍 5개 이상, 각 값 20–600 mg/dL, 최대 31일과 512 KiB입니다. 이름과 날짜는 제외하세요.', 'One continuous recording. At least 5 paired checks with a preceding sensor value 15 minutes earlier. Inputs 20–600 mg/dL, up to 31 days and 512 KiB. Omit names and dates.')}</p>
        <div class="tg-options">${btn('template', t('양식 받기', 'Template'), 'cloud')}${btn('pick', t('파일 선택', 'Choose file'), 'folder', 'tg-primary')}<input type="file" id="tg-file" hidden accept=".csv,text/csv"></div>
        <p>${t('기기에서만 계산하고 요약 오차만 표시합니다. 이후 보정에는 30분 전에 기록된 측정 쌍까지 사용합니다.', 'Calculations stay on this device. Only aggregate errors are shown. Updates use meter checks at least 30 minutes old.')}</p>
        <div id="tg-message" role="alert" hidden></div>
        <div id="tg-mine" class="tg-box" hidden></div>
        <button type="button" id="tg-clear" hidden>${t('결과 지우기', 'Clear results')}</button>
      </div></details>
      <p class="tg-limit">${t('특정인에게 보정이 유리하다는 보장은 없습니다. 혈당 판정이나 투약에 사용할 수 없습니다.', 'Personal benefit is uncertain. Do not use these results to assess blood glucose or adjust medication.')}</p>
   </section>`;
  }
  function replay(t) {
    const modes = [
      [7.1, '7.1'],
      [9.7, '9.7'],
      [20.5, '20.5'],
    ];
    const number = (k, label) =>
      `<div class="tg-result tg-${k}"><span>${label}</span><div><output id="tg-${k}" for="tg-time tg-tau">—</output><small>mg/dL</small></div></div>`;
    return `<section class="tg-content" id="tg-run">
      <div class="tg-input">
      <label for="tg-query">${icon('fork', 15)}${t('이 화면에서만 일정 실험', 'Try a different schedule here')}</label>
      <div class="tg-options"><input type="text" id="tg-query" maxlength="480" autocomplete="off" placeholder="${t('초코파이 2개 먹고 30분 뒤 20분 걷기', 'Eat 75 g of carbs then walk 20 min')}">${btn('apply', t('계산', 'Run'), 'play', 'tg-primary')}</div>
      <div class="tg-options"><span id="tg-events"></span><button type="button" id="tg-revert" hidden>${t('전신으로 복원', 'Reset to body')}</button></div>
      <div role="alert" id="tg-error" hidden></div>
      </div>
      <div class="tg-kpis">
       ${number('blood', t('혈중 모의값', 'Simulated blood'))}
       ${number('fluid', t('조직액 모의값', 'Tissue fluid'))}
       ${number('gap', t('혈액 − 조직액', 'Blood − fluid'))}
      </div>
      <div class="tg-chart">
        <div class="tg-log"><b id="tg-timecode"></b><span id="tg-age"></span>
         <label><input id="tg-shift" type="checkbox">${t('시간만 이동', 'Shift only')}</label>
         <button id="tg-window" type="button" aria-pressed="false">${t('3시간', '3 h')}</button>
        </div>
        <svg id="tg-graph" aria-hidden="true"></svg>
        <div class="tg-scrub"><button id="tg-play" type="button" aria-pressed="false"></button>
          <input type="range" id="tg-time" min="0" step="1" aria-label="${t('전신 시각', 'Body time')}"><span id="tg-end"></span>
        </div>
        <div class="tg-key"><span>${t('식사', 'Meal')}</span><span>${t('활동', 'Activity')}</span><span id="tg-rate"></span></div>
        <p id="tg-shift-value" hidden></p>
      </div>
      <div class="tg-jump">
        ${btn('gain', t('혈액이 높을 때', 'Blood ahead'))}${btn('loss', t('조직액이 높을 때', 'Fluid ahead'))}${btn('peak', t('조직액 최고점', 'Fluid peak'))}
      </div>
      <div class="tg-param">
        <div><label for="tg-tau">${t('평형 시간', 'Equilibration time')} τ</label><output for="tg-tau" id="tg-minutes"></output>
        <div class="tg-presets">${modes.map(([value, name]) => `<button type="button" data-tg-tau="${value}">${name}</button>`).join('')}</div></div>
        <input type="range" id="tg-tau" min="7.1" max="20.5" step=".1" value="9.7">
        <p id="tg-peak-note"></p>
      </div>
      <div class="tg-send">${btn('forecast', t('이 시점에서 AI 예측', 'Forecast from here'), 'ai', 'tg-primary')}${btn('csv', t('모의 CSV', 'Simulated CSV'), 'cloud')}</div>
      <p id="tg-input-note"></p>
      <details id="tg-method"><summary>${icon('info', 15)}${t('왜 일정하게 늦지 않을까?', 'Why does the lag change?')}${icon('down', 14)}</summary>
        <p>${t('혈액과 조직액의 농도 차이를 평형 시간으로 나누면 모의 조직액 농도의 분당 변화율이 됩니다. 혈중 농도가 일정해지면 그 차이는 평형 시간 한 번에 약 63% 줄어듭니다.', 'The fluid rate of change equals the blood–fluid difference divided by the time constant. For constant blood glucose, the difference shrinks by about 63% in one time constant.')}</p>
        <p>${t('시작할 때 두 농도는 같습니다. 평형 시간 7.1, 9.7, 20.5분은 추적자 연구에서 보고한 범위 양끝과 중앙값입니다. 시간만 이동한 점선은 이 시간만큼 앞선 혈중 농도를 보여 줍니다.', 'The two concentrations start equal. The three reference times are extremes and a median from a tracer study. The dashed line is the earlier blood reading shifted by that time.')}</p>
        <p>${t('기기 필터나 측정 오차는 넣지 않았습니다. 이 시뮬레이션과 실측 자료의 기기 차이 분석은 서로 다른 질문입니다.', 'Device filtering and measurement error are omitted. The paired device study addresses a separate question.')}</p>
        ${S.WorldView.research(t, 'sensorGap')}
      </details>
      <p class="tg-limit">${t('교육·연구용 모의값입니다. 혈당이나 실제 기기의 표시값을 판단할 수 없습니다.', 'Research simulation only. This cannot determine a blood test or an actual device reading.')}</p>
    </section>`;
  }
  function markup(t) {
    return `<div id="tg-shell">
     ${S.TissueScene.markup(t)}
     ${S.MealUpdateBody.markup(t)}
     <div class="tg-board">
       <div class="tg-toolbar">
         ${group('panel', [
           ['run', t('전신 모의', 'Simulation')],
           ['fruit', t('식후 실험', 'Meals')],
           ['update', t('식후 보정', 'Update')],
           ['compare', t('기기 검증', 'Devices')],
         ])}
         ${btn('back', t('AI 보정', 'AI calibration'), 'back')}
       </div>
       ${replay(t)}${S.FruitView.markup(t)}${S.MealUpdateView.markup(t)}${agreement(t)}
     </div>
   </div>`;
  }
  function bars(t, mae, caption) {
    const scale = Math.max(1, ...S.TissueGap.methods.map((k) => mae[k]));
    const labels = [
      t('보정 없음', 'No adjustment'),
      t('이전 차이만', 'Past differences'),
      t('고정 모델', 'Fixed model'),
      t('모델 + 개인 보정', 'Model + feedback'),
    ];
    return `<div class="tg-box-top"><b>${caption}</b><span>MAE · mg/dL</span></div>${S.TissueGap.methods.map((key, i) => `<div class="tg-row"><span>${labels[i]}</span><i><b style="width:${(100 * mae[key]) / scale}%"></b></i><strong>${mae[key].toFixed(2)}</strong></div>`).join('')}`;
  }
  function measurements(site) {
    return site === 'bath' ? S.FruitData.devices : S.SensorGapData[site];
  }
  function evidence(t, site, group) {
    const r = measurements(site)[group],
      v = r.contrast;
    const caption = r.people + t('명 · ', ' people · ') + r.pairs.toLocaleString('en-US') + t('쌍', ' pairs');
    const change = v.delta.toFixed(2),
      interval = v.interval.map((x) => x.toFixed(2)).join(', ');
    const lead =
      group === 'all'
        ? t('전체 비교', 'All checks')
        : group === 'first' || group === 'later'
          ? t('이전 측정은 30분 이상 지난 값입니다.', 'An earlier check must be at least 30 minutes old.')
          : t(
              '15분 변화율이 분당 ±1 mg/dL 이상이면 상승·하강으로 분류합니다.',
              'Rising and falling use rate thresholds of +1 and −1 mg/dL/min over 15 minutes.',
            );
    return (
      bars(t, r.mae, caption) +
      `<p>${lead}</p><div class="tg-study-stat">${t('고정 모델 대비 ', 'Change from fixed ')}<b>${change}</b> mg/dL · 95% [${interval}]</div>
    <p>${v.improved} / ${r.people}${t('명에서 고정 모델보다 오차가 줄었습니다.', ' people had lower error than the fixed model.')}</p>`
    );
  }
  S.TissueView = Object.freeze({ markup, bars, evidence, measurements });
})(globalThis.HWMStudio);
