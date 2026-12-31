/* Separate controls for a synthetic meal, the observation cutoff and the
 * prediction target. User-entered sensor values stay in the open panel. */
(function (S) {
  'use strict';
  const { icon } = S.WorldView;
  const button = (key, label, symbol = '', cls = '') =>
    `<button type="button" id="mu-${key}" class="${cls}">${symbol ? icon(symbol, 14) : ''}${label}</button>`;
  const buttons = (key, title, items) =>
    `<div class="tg-tabs mu-${key}" role="group" aria-label="${title}">${items.map(([k, v]) => `<button type="button" data-mu-${key}="${k}" aria-pressed="false">${v}</button>`).join('')}</div>`;
  function label(t, key) {
    return (
      {
        world: t('현재 일정', 'Current schedule'),
        custom: t('조절한 스무디', 'Custom smoothie'),
        sentence: t('문장으로 만든 일정', 'From your prompt'),
        decay: t('감쇠 보정', 'Decay'),
        residual: t('전신 + 학습', 'Body + fit'),
        signals: t('센서만 학습', 'Sensor fit'),
        bath: t('바스', 'Bath'),
        hall: t('스탠퍼드', 'Stanford'),
        duke: t('듀크', 'Duke'),
      }[key] || S.FruitView.name(t, key)
    );
  }
  function markup(t) {
    const name = (k) => label(t, k);
    const minutes = t('분', ' min');
    return `<section id="mu-shell" hidden>
       <div class="mu-head">
         ${buttons('study', t('관측과 예측', 'Observation study'), [
           ['first', t('30분 예측', 'First 30 min')],
           ['hour', t('1시간 재예측', '1-hour update')],
           ['day', t('하루 보정', 'Prior day')],
           ['path', t('경로 예측', 'Trajectory')],
           ['pair', t('혈액 비교', 'Blood & CGM')],
           ['five', t('5분 보정', '5-min fit')],
         ])}
         <span id="mu-status" role="status">${t('연구용', 'Research')}</span>
       </div>
       ${S.MealNextView.modes(t)}
       <div class="mu-selections">
          <select id="mu-menu" aria-label="${t('모의 식사', 'Simulated meal')}"></select>
          <select id="mu-meal" aria-label="${t('식사 시작', 'Meal start')}" hidden></select>
          <span id="mu-dose"></span>
       </div>
       <div class="mu-request">
         <div class="tg-options">
         <input type="text" id="mu-query" autocomplete="off" maxlength="440" aria-label="${t('모의 일정 입력', 'Simulated schedule')}" placeholder="${t('초코파이 두 개 먹고 30분 뒤 20분 걷기', 'Eat 50 g carbs and walk 20 min after 30 min')}">
         ${button('run', t('일정 적용', 'Simulate'), 'play')}</div>
         <p id="mu-message" role="alert" hidden></p>
         <div id="mu-agenda" aria-label="${t('식후 두 시간의 일정', 'Schedule in the next two hours')}" role="group" hidden></div>
       </div>
       <div id="mu-first">
       <div class="mu-entry">
         <div class="mu-row"><b>${t('센서 기록', 'CGM inputs')}</b>
         ${buttons('source', t('관측 출처', 'Input source'), [
           ['sim', t('모의', 'Simulated')],
           ['local', t('직접 입력', 'Enter values')],
         ])}</div>
         <div id="mu-fields">${[0, 15, 30]
           .map(
             (
               minute,
               i,
             ) => `<label for="mu-input${i}"><span>${i ? '+' + minute + minutes : t('식전', 'Start')}</span>
           <input type="number" id="mu-input${i}" min="20" max="600" step="any" inputmode="decimal" required autocomplete="off" readonly></label>`,
           )
           .join('')}<span>mg/dL</span></div>
         <div id="mu-local" hidden><span>${t('열린 창에서만 사용', 'Only in this panel')}</span>
             ${button('clear', t('지우기', 'Clear'))}${button('apply', t('적용', 'Apply'), 'check', 'tg-primary')}
         </div>
         <div id="mu-error" role="alert" hidden></div>
         <div class="mu-row mu-clock">
            <span>${t('여기까지 반영', 'Use data through')}</span>
            ${buttons(
              'cut',
              t('관측 마감', 'Last observation'),
              [0, 15, 30].map((i) => [i, i === 0 ? t('식전', 'Start') : i + minutes]),
            )}
         </div>
         <p id="mu-note"></p>
       </div>
       <div class="mu-card">
         <div class="mu-row">
           ${buttons(
             'method',
             t('센서 예측 방법', 'CGM forecast'),
             S.MealUpdateModel.methods.map((k) => [k, name(k)]),
           )}
           <label id="mu-band-label" hidden><input type="checkbox" id="mu-band">90% ${t('구간', 'band')}</label>
         </div>
         <div class="mu-numbers" aria-live="polite">
           <div><b id="mu-point"></b><output id="mu-estimate"></output></div>
           <div><b>${t('조직액 모형', 'Fluid model')}</b><output id="mu-ideal"></output></div>
           <div><b id="mu-timecode"></b><span>${t('식전 대비', 'From start')} · mg/dL</span></div>
         </div>
         <svg id="mu-plot" aria-hidden="true"></svg>
         <div class="mu-scrub">
           <button type="button" id="mu-play" aria-pressed="false"></button>
           <input type="range" id="mu-time" min="0" step="1" max="120" value="60" aria-label="${t('식후 경과 시간', 'Time since meal onset')}">
           <span>120${minutes}</span>
         </div>
         <div class="mu-row mu-key">
            <span>${t('반영한 센서값', 'Used readings')}</span>
            <label id="mu-reveal-label"><input type="checkbox" id="mu-reveal">${t('이후 모의값 공개', 'Show later simulation')}</label>
         </div>
         <p id="mu-interval"></p>
         <p id="mu-reality" hidden></p>
       </div>
       <div id="mu-test">
         <div class="mu-row">
           <b>${t('실제 기록의 오차', 'Error on real records')}</b>
           ${buttons(
             'site',
             t('검증 자료', 'Evaluation data'),
             ['bath', 'hall', 'duke'].map((k) => [k, name(k)]),
           )}
         </div>
         <div id="mu-mae"></div>
         <p id="mu-verdict"></p>
       </div>
       <div class="mu-row mu-export">${S.WorldView.research(t, 'mealUpdate')}${button('csv', t('예측 CSV', 'Forecast CSV'), 'cloud')}</div>
       <details id="mu-explain">
         <summary>${icon('info', 15)}${t('모의값, 예측과 검증 범위', 'Simulation, forecasting and evidence')}${icon('down', 14)}</summary>
         <p>${t('전신 모형은 가용 탄수화물의 섭취, 위와 소장에 남은 양, 흡수량을 계산합니다. 전신 표시는 선택한 시점의 심박수, 호흡과 운동 상태를 반영합니다. 모형 속 포도당과 센서 예측은 서로 독립적으로 볼 수 있습니다.', 'The body computes available carbohydrate consumed, in the stomach and small intestine, and absorbed. Its movement uses simulated heart rate, breathing and activity at the chosen time. Sensor forecasts stay separate from these body states.')}</p>
         <p>${t('조직액 모형은 평형 시간 9.7분을 사용합니다. 예시 센서값은 같은 전신 모형에서 20.5분을 적용한 별도 모의입니다. 이후 모의값은 예측에 쓰지 않습니다. 직접 입력은 그 창 안에서만 처리합니다. 관측값과 일정을 바꾸면 해당 예측을 다시 계산합니다.', 'The reference fluid model uses a 9.7-minute equilibration time. The example sensor uses 20.5 minutes with the same body. Later simulated values stay out of the prediction. Entered readings are local to this panel. Changes to the data or plan start a new calculation.')}</p>
         <p>${t('감쇠 보정은 마지막 오차를 45분의 시간 상수로 줄여 반영합니다. 전신 + 학습은 기본 조직액 모의의 오차를, 센서만 학습은 측정 변화량을 예측합니다. 두 모형은 바스의 105회 방문으로 학습했습니다. 전신 모형에는 식사와 활동 일정이 들어갑니다. 스무디의 당류 비율은 이 모형의 입력에 포함되지 않습니다.', 'Decay applies the latest error with a 45-minute time constant. Body + fit predicts errors of the reference fluid model. Sensor fit predicts changes without the body. Both learned from 105 Bath visits. The simulation takes planned food and activity. The smoothie sugar ratio is absent from this model.')}</p>
         <p>${t('검증 점수는 60분과 120분의 평균 절대오차입니다. 바스에서는 해당 사람과 조건을 학습에서 제외했습니다. 스탠퍼드와 듀크에는 계수를 고정해 적용했습니다. 오차와 90% 구간의 적중률은 집단별 기록에서 계산했습니다. 개인의 진단, 투약이나 식단 결정에 사용할 수 없습니다.', 'Scores are mean absolute errors at minutes 60 and 120. Bath withheld the person and condition from training. Stanford and Duke used frozen weights. Errors and 90% interval coverage describe groups. Do not use these results for diagnosis, medication or diet decisions.')}</p>
         ${button('weights', t('모델 계수 받기', 'Download model coefficients'), 'cloud')}
       </details>
       </div>
       ${S.MealHourView.markup(t)}
       ${S.MealPairView.markup(t)}
       ${S.CgmResolutionView.markup(t)}
       <p id="mu-scope"></p>
    </section>`;
  }
  S.MealUpdateView = Object.freeze({ markup, label });
})(globalThis.HWMStudio);
