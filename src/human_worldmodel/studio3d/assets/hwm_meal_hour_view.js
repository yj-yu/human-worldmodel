/* Presentation for two predictions issued at different times. */
(function (S) {
  'use strict';
  const { icon } = S.WorldView;
  const H = S.MealHourModel;
  function name(t, k) {
    if (k === 'brno') return t('브르노', 'Brno');
    return S.MealUpdateView.label(t, k);
  }
  const field = (k, required = true) =>
    `<input type="number" id="mh-${k}" min="20" max="600" step="any" inputmode="decimal" autocomplete="off" ${required ? 'required' : ''}>`;
  const button = (key, label, symbol = '', style = '') =>
    `<button type="button" id="mh-${key}" class="${style}">${symbol ? icon(symbol, 14) : ''}${label}</button>`;
  const group = (key, title, pairs) =>
    `<div class="tg-tabs mh-${key}" role="group" aria-label="${title}">${pairs.map(([code, text]) => `<button type="button" data-mh-${key}="${code}" aria-pressed="false">${text}</button>`).join('')}</div>`;
  function markup(t) {
    const minutes = t('분', ' min');
    const methods = H.methods.map((k) => [k, name(t, k)]);
    const sites = ['brno', 'duke', 'hall', 'bath'].map((k) => [k, name(t, k)]);
    return `<section id="mh-shell" hidden>
    <div class="mu-entry">
      <div class="mu-row"><b>${t('센서 기록', 'CGM inputs')} · mg/dL</b>
       ${group('source', t('관측 출처', 'Input source'), [
         ['sim', t('모의', 'Simulated')],
         ['local', t('직접 입력', 'Enter values')],
       ])}
      </div>
      <div id="mh-fields">${H.clock.map((time, i) => `<label for="mh-input${i}"><span>${time ? '+' + time + minutes : t('식전', 'Start')}</span>${field('input' + i)}</label>`).join('')}</div>
      <div id="mh-local" hidden><span>${t('이 창에서만 사용', 'Only in this panel')}</span>
      ${button('clear', t('지우기', 'Clear'))}${button('apply', t('적용', 'Apply'), 'check', 'tg-primary')}</div>
      <div id="mh-error" role="alert" hidden></div>
      <div class="mu-row mh-seek">
        <span id="mh-at"></span>
        ${group(
          'jump',
          t('식후 시점으로 이동', 'Jump to minute'),
          [30, 60, 120].map((v) => [v, v + minutes]),
        )}
      </div>
      <div class="ms-open"><p id="mh-note"></p>
        ${button('probe',t('센서와 3D 대조','Compare in 3D'),'show','tg-primary')}
      </div>
    </div>
    ${S.MealDayView.inputs(t)}
    ${S.MealPathView.markup(t)}
    <div id="mh-endpoint">
    <div class="mu-card">
      <div class="mu-row"><b>${t('식후 120분 예측', 'Forecast for 120 min')}</b><div data-mh-only>${group('method', t('예측 방법', 'Forecast method'), methods)}</div></div>
      ${S.MealDayView.options(t)}
      <div class="mu-row mh-key">
        <span>${t('식전 대비 변화 · mg/dL', 'Change from start · mg/dL')}</span>
        <span>${t('막대는 추정 90% 구간', 'Nominal 90% bands')}</span>
      </div>
      <div id="mh-forecasts" aria-live="polite">
       ${[30, 60]
         .map(
           (c) => `<div id="mh-row${c}" class="mh-issue">
        <div><span id="mh-label${c}">${t(c + '분까지', 'Through ' + c + ' min')}</span><output id="mh-est${c}">—</output></div>
        <div class="mh-band">
          <span id="mh-range${c}"></span>
          <div class="mh-line" aria-hidden="true"><i></i><b></b><em></em></div>
        </div>
       </div>`,
         )
         .join('')}
      </div>
      <p id="mh-shift"></p>
      <details id="mh-components" hidden>
        <summary>${t('예측값을 나눠 보기', 'How the forecast adds up')}${icon('down', 14)}</summary>
        <table>
         <thead><tr><th scope="col">mg/dL</th><th id="mh-col30" scope="col">30${minutes}</th><th id="mh-col60" scope="col">60${minutes}</th></tr></thead>
         <tbody>${[
           ['body', t('전신 모의', 'Body forecast')],
           ['remaining', t('남아 있는 센서 오차', 'Decayed error')],
           ['adjustment', t('학습한 보정량', 'Learned adjustment')],
         ]
           .map(
             ([key, text]) =>
               `<tr><th scope="row">${text}</th><td id="mh-${key}30"></td><td id="mh-${key}60"></td></tr>`,
           )
           .join('')}</tbody>
        </table>
        <p data-md-only hidden>${t('직전 하루의 영향은 학습한 보정량에 포함됩니다. 두 모형은 계수도 다릅니다.', 'The history term is included in the learned adjustment. The fitted coefficients also differ.')}</p>
        <p data-mh-only>${t('세 값을 더하면 위의 예측값이 됩니다. 모의와 센서의 차이는 시간이 갈수록 줄어든다고 가정합니다. 두 예측은 관측 시점과 학습한 계수가 모두 다릅니다.', 'The three terms sum to each estimate before rounding. The last gap between observation and simulation decays over time. Observation times and fitted coefficients both change between forecasts.')}</p>
      </details>
      <div id="mh-verify">
        <label><input type="checkbox" id="mh-reveal"><span id="mh-action"></span></label>
        <label for="mh-outcome" id="mh-extra" hidden>+120${minutes}${field('outcome', false)}mg/dL</label>
        <p id="mh-reality" hidden></p>
      </div>
    </div>
    <div id="mh-study">
     <div class="mu-row"><b>${t('실제 기록의 평균 절대오차', 'Mean absolute error in studies')}</b>${group('site', t('검증 자료', 'Evaluation data'), sites)}</div>
     <div id="mh-metrics"></div>
     <p id="mh-verdict"></p>
    </div>
    <div class="mu-row mu-export"><span data-mh-only>${S.WorldView.research(t, 'mealHour')}</span><span data-md-only hidden>${S.WorldView.research(t, 'mealDay')}</span>${button('csv', t('예측 CSV', 'Forecast CSV'), 'cloud')}</div>
    ${S.MealDayView.explain(t)}
    <details id="mh-explain" data-mh-only>
      <summary>${icon('info', 15)}${t('다시 예측하는 방법과 한계', 'Methods and limits')}${icon('down', 14)}</summary>
      <p>${t('먼저 식전과 15분, 30분 연속혈당계 기록으로 식후 120분의 변화를 예측합니다. 60분 값이 도착하면 두 번째 모형으로 같은 시점의 변화를 다시 계산합니다. 첫 번째 예측은 그대로 남습니다. 120분 기록은 비교할 때만 사용합니다.', 'The earlier estimate uses CGM at the start and at 15 and 30 minutes to predict change by 120 minutes. The second uses the extra 60-minute reading for the same target. The first estimate is preserved. A 120-minute reading is used only to check the results.')}</p>
      <p>${t('감쇠 보정은 조직액 모의와 마지막 관측의 오차를 45분의 시간 상수로 줄입니다. 전신 + 학습은 감쇠 보정에 남은 오차를 학습합니다. 센서만 학습은 전신 모의 없이 같은 방법을 씁니다. 모의 센서는 평형 시간 20.5분, 기본 조직액은 9.7분입니다.', 'Decay reduces the last error of the tissue simulation with a 45-minute time constant. Body + fit learns remaining errors. Sensor fit runs the same calculation with the body term set to zero. The synthetic sensor and reference fluid have time constants of 20.5 and 9.7 minutes.')}</p>
      <p>${t('브르노 58명, 642끼를 이용해 학습했습니다. 내부 검증에서 대상자의 모든 식사를 제외하고 구간 폭도 나머지 사람만으로 구했습니다. 다른 연구에는 계수와 구간 폭을 고정해 적용했습니다. 각 사람에게 같은 가중치를 주어 평균 절대오차와 구간 포함률을 구했습니다.', 'We trained on 642 Brno meals from 58 people. Internal evaluation held each person out of both estimation and interval calibration. Other studies used fixed weights and widths. We gave each person equal weight in mean absolute error and coverage.')}</p>
      <p>${t('입력은 이 창에만 남습니다. 예측 파일에는 원본 측정값이 없지만 입력이 결과에 반영됩니다. 검증 대상은 센서의 변화량입니다. 개별 장기 상태를 확인하거나 진단, 투약 또는 식단을 정하는 데 사용하지 마세요.', 'Inputs stay in this panel. Exports reflect the entered values but omit raw readings. We evaluated CGM changes only. Do not use these forecasts to infer organ states or guide diagnosis, medication or diet.')}</p>
      ${button('weights', t('모델 계수 받기', 'Download coefficients'), 'cloud')}
    </details>
    </div>
    </section>`;
  }
  S.MealHourView = Object.freeze({ markup, name });
})(globalThis.HWMStudio);
