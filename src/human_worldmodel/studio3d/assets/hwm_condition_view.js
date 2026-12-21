/* A second lens on the selected meal. Values shown here are synthetic.
 * The right-side results are participant-weighted held-person estimates. */
(function (S) {
  'use strict';
  const button = (key, label, body = label) =>
    `<button type="button" data-cd="${key}" aria-label="${label}" title="${label}">${body}</button>`;
  const options = (rows) => rows.map(([v, label]) => `<option value="${v}">${label}</option>`).join('');
  const pair = (key, x, y) => `<div class="pp-pills">${button(key + '-0', x)}${button(key + '-1', y)}</div>`;
  function stage(t) {
    const target = t('예측 시점', 'Forecast time');
    return `<div id="cd-stage" hidden>
 <div class="ds-row cd-head">
 ${pair('metric', t('혈당', 'Glucose'), t('심박', 'Pulse'))}
 <select id="cd-plan" aria-label="${t('미리 알려 줄 일정', 'Diary visible at first forecast')}">${options([
   ['index', t('선택한 식사만', 'Current meal only')],
   ['recorded', t('이후 일정도 알림', 'Full advance plan')],
 ])}</select>
 <span id="cd-unit"></span>
 </div>
 <div id="cd-observe">
 <div class="ds-row">
  <label for="cd-arrive">${t('관측', 'Reveal')} <b id="cd-time"></b></label>
  <input type="range" id="cd-arrive" min="0" max="6" value="6" step="1">
  <select id="cd-mask" aria-label="${t('관측할 센서', 'Readings to reveal')}">${options([
    ['both', t('혈당과 심박', 'Both sensors')],
    ['glucose', t('혈당만', 'Glucose only')],
    ['pulse', t('심박만', 'Pulse only')],
    ['last', t('마지막 한 쌍', 'Latest pair')],
    ['extra_pulse', t('30분 + 45분 심박', '30 min + pulse at 45')],
    ['extra_pair', t('30분 + 45분 둘 다', '30 min + both at 45')],
  ])}</select>
 </div>
 <div class="ds-row"><span id="cd-used"></span>${button('edit', t('모의 관측값 편집', 'Edit observations'))}</div>
 <p id="cd-later" hidden></p>
 <div id="cd-editor" hidden>
 <div id="cd-cells">${[0, 1]
   .map(
     (j) =>
       `<span>${j ? 'bpm' : 'mg/dL'}</span>` +
       Array.from({ length: 6 }, (_, i) => {
         const label = '+' + 5 * (i + 1) + t('분', ' min') + ' ' + (j ? t('심박', 'Pulse') : t('혈당', 'Glucose'));
         return `<label>${j === 0 ? '+' + 5 * (i + 1) : ''}<input data-cd-i="${2 * i + j}" aria-label="${label}" type="number" step="any" min="1" max="1000" inputmode="decimal" autocomplete="off"></label>`;
       }).join(''),
   )
   .join('')}</div>
 <div class="ds-row"><small>${t('빈칸은 관측 생략 · 양이나 식사를 바꾸면 초기화', 'Clear a cell to hide it. Changing meal or amount resets edits.')}</small>${button('reset', t('복원', 'Reset'))}</div>
 <span id="cd-issue" hidden role="status"></span>
 </div></div>
 <div class="ds-graph" id="cd-graph">
  <div class="cd-key"><span>${t('관측값', 'Observed')}</span><span>${t('갱신 전', 'Prior')}</span><span>${t('갱신 후', 'Updated')}</span><span>${t('시점별 90%', '90% per point')}</span></div>
  <div id="cd-axis" role="slider" tabindex="0" aria-label="${target}"></div>
  <div class="ds-row cd-footer"><label><input type="checkbox" id="cd-samples" checked>${t('모의 경로 8개', '8 paths')}</label>${button('seed', t('다시 뽑기', 'Resample'), S.WorldView.icon('reset', 14) + t('다시 뽑기', 'Resample'))}<span id="cd-seed"></span></div>
 </div>
 <div class="ds-row cd-lead"><b id="cd-pick"></b><div class="pp-pills">${button('lead-60', '60' + t('분', ' min'))}${button('lead-120', '120' + t('분', ' min'))}</div></div>
 <div id="cd-table"></div>
 <p id="cd-note"></p>
 </div>`;
  }
  function controls(t) {
    return `<div id="cd-results" hidden>
 <div class="cd-panel">
 <div class="ds-row"><h3>${t('실측값은 범위 안에 있었나', 'Observed coverage')}</h3>${pair('site', t('브르노', 'Brno'), t('듀크', 'Duke'))}</div>
 <select id="cd-group" aria-label="${t('평가 대상', 'Evaluation group')}">${options([
   ['all', t('전체 식사', 'All meals')],
   ['activity', t('60분 내 활동 기록 있음', 'Activity logged within 60 min')],
   ['no_activity', t('60분 내 활동 기록 없음', 'No activity logged within 60 min')],
   ['size', t('탄수화물 양이 비슷한 식사', 'Similar carbohydrate amount')],
 ])}</select>
 <small id="cd-count"></small>
 <b id="cd-target"></b>
 <div id="cd-empirical"></div>
 <small id="cd-caption"></small>
 <small id="cd-caution"></small>
 </div>
 ${S.PulseWidthView.render(t)}
 <details id="cd-about"><summary>${t('검증과 계산 방법', 'Method and evaluation')}</summary>
 <p>${t('B의 식사 시점을 기준으로 2시간 이력과 5분 단위의 식사·운동·수면 기록을 읽습니다. 선택한 식사만 알리면 같은 5분에 시작하는 식사를 합쳐서 알리고 이후 기록과 해당 시점부터의 운동·수면은 가립니다. 전체 일정에는 미리 입력한 계획을 씁니다. 물과 배뇨, 기온은 GRU가 직접 받지 않습니다.', 'Uses two hours before meal B and 5-minute meal, exercise and sleep logs. Current meal includes all meals in that bin, hiding activity and sleep from then on and all later events. Full plan uses the schedule in advance. Water, voids and temperature are not direct GRU inputs.')}</p>
 <p>${t('갱신 전은 첫 GRU 경로에 브르노 56명의 평균 오차를 더한 값입니다. 이후에는 새로 관측한 값에 따라 5분 간격의 오차 48개를 함께 갱신합니다. 같은 칸을 관측하면 수치를 바꿔도 범위의 폭은 같습니다. GRU 재실행은 관측 종료 시점의 이력을 다시 읽습니다.', 'Prior adds the mean error learned from 56 people in Brno to the first GRU. New readings condition 48 jointly modeled errors. Editing a reading shifts the center without changing width if availability stays fixed. The GRU rerun reads the latest two hours at the cutoff.')}</p>
 <p>${t('각 범위는 한 시점의 한 센서에 해당합니다. 네 값은 60분과 120분의 두 센서를 뜻합니다. 음영은 모델 분포의 가운데 90%입니다. 선 8개는 같은 분포에서 뽑은 예시로, 모든 선이 음영 안에 머물지는 않습니다.', 'Shading covers the middle 90% of the model distribution at one time for one sensor. All four refers to both sensors at 60 and 120 minutes. The eight sample paths can cross the band.')}</p>
 <p>${t('오차는 사람별 평균 절대오차를 다시 평균했습니다. 브르노는 학습과 오차 추정에 쓰지 않은 사람을 평가했고 듀크에서는 추가 학습 없이 평가했습니다. 활동 분류에는 관측 종료 뒤의 기록도 포함되며 평가에만 씁니다. 듀크는 활동·수면 기록이 없습니다.', 'Errors average within-person absolute errors equally across held-out people. Brno test participants supplied neither GRU nor error fits. Duke used no local training and had no activity or sleep diary. Activity subgroups use later records for evaluation only.')}</p>
 <p>${t('파일·개인 보정은 쓰지 않습니다. 이 창에서 편집한 관측은 전신 계산과 배뇨에 전해지지 않습니다. CSV에는 관측 시각 이후 모의 예측을 저장합니다.', 'No file or personal calibration. Edits here leave the body and urine unchanged. CSV contains simulated forecasts after the cutoff.')}</p>
 <p>${S.DoseData.credit.join(' ')}</p><p><code>tools/evidence/CONDITION.md</code></p>
 </details>
 </div>`;
  }
  S.ConditionView = Object.freeze({ stage, controls });
})(globalThis.HWMStudio);
