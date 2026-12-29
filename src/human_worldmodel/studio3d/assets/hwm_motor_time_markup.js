(function (S) {
  'use strict';
  const T = S.MotorTime,
    P = S.MotorTimeRender.palette;
  const btn = (k, text, title = '', attrs = '') =>
    `<button type="button" data-mtx="${k}" ${title ? 'aria-label="' + title + '" title="' + title + '"' : ''} ${attrs}>${text}</button>`;
  const choices = (values, labels) =>
    values.map((v, i) => `<option value="${v}">${labels[i]}</option>`).join('');
  const names = (t) => t(['휴식', '손가락', '발', '입술'], ['Rest', 'Fingers', 'Foot', 'Lips']);
  const modelNames = (t) =>
    t(['현재 동작', '표준 HRF', '학습 필터'], ['Current cue', 'Fixed HRF', 'Learned filter']);
  const label = (text, badge) =>
    `<div class="mtx-item"><small>${text}</small><strong id="mtx-${badge}">—</strong></div>`;
  const dot = (i, text) => `<span class="mtx-dot" style="--ink:${P[i]}">${text}</span>`;
  function validation(t) {
    const summary = T.g;
    const methods = ['zero', ...T.methods],
      labels = [t('항상 0', 'Zero'), ...modelNames(t)];
    function table(block) {
      const first = block[0],
        second = block[1];
      return `<table><caption>${t('개인별 RMSE 중앙값 · %p', 'Median individual RMSE · pp')}</caption>
 <thead><tr><th>${t('방법', 'Model')}</th><th>${t('1차', 'Visit 1')}</th><th>${t('2차', 'Visit 2')}</th></tr></thead>
 <tbody>${methods.map((k, i) => `<tr><td>${labels[i]}</td><td>${first.rmse[k][1].toFixed(4)}</td><td>${second.rmse[k][1].toFixed(4)}</td></tr>`).join('')}</tbody></table>`;
    }
    const base = summary.adjusted[1].paired;
    return `<article id="mtx-validation" hidden>
 <h3>${t('다른 사람의 다음 방문', 'Another person’s second visit')}</h3>
 <p>${t('9명의 첫 방문만 학습하고 남은 한 사람의 두 방문에서 손과 발의 신호 차이를 예측했습니다. 열 명 모두 한 번씩 제외했습니다.', 'Fit on nine first visits. Predict the hand minus foot signal for both visits of the tenth person. Repeat for every held-out person.')}</p>
 ${table(summary.adjusted)}
 <div class="mtx-dual">${['current', 'fixed'].map((k, j) => `<div class="mtx-item"><small>${labels[j + 1]} ${t('대비 개선', 'beaten')}</small><strong>${base[k].improved} / 10</strong></div>`).join('')}</div>
 <p>${t('두 번째 방문에서 학습 필터의 오차가 더 작은 사람 수입니다. 표준 혈류 반응과 우열을 가리기 어렵습니다. 숫자가 작을수록 오차가 작습니다.', 'Counts show how often the learned filter reduced error on visit two. This sample does not establish an advantage over a fixed haemodynamic response.')}</p>
 <p>${t('모두 같은 지시 순서를 따랐습니다. 순서를 바꾼 실험과 개인의 일상 동작에서 성능을 알 수 없습니다. 이 표는 λ = 10으로 고정했습니다.', 'Everyone followed the same sequence. Performance on edited cues and everyday movement is unknown. These results always use λ = 10.')}</p>
 <details><summary>${t('머리 움직임 보정의 영향', 'Motion sensitivity')}</summary>
 ${table(summary.withoutMotionRegressors)}
 <p>${t('움직임 변수 6개를 회귀식에서 뺐습니다. 초기 불안정 시점과 머리 변위가 0.5 mm를 넘는 시점은 두 분석 모두에서 제외했습니다.', 'This check omits the six motion regressors. Both analyses exclude non-steady frames and displacements over 0.5 mm.')}</p></details>
 ${btn('audit', t('집단 검증 결과 저장', 'Save validation results'))}
 ${S.WorldView.research(t, 'motor')}
 </article>`;
  }
  function markup({ t }) {
    const tasks = names(t),
      models = modelNames(t);
    const icon = (k) => S.WorldView.icon(k, 14);
    const bodyLabel = t('다음 지시로 이동', 'Go to next cue');
    return `<section id="w-motor-time" data-ready="false">
 <div class="mtx-top">
 ${btn('atlas', icon('left') + ' ' + t('지도', 'Map'), t('움직임 지도 열기', 'Open movement maps'))}
 <div class="mtx-seg">${btn('view', t('실험 재생', 'Replay'))}${btn('edit', t('동작 편집', 'Edit'))}${btn('study', t('검증', 'Test'))}</div>
 <div class="mtx-seg">${btn('csv', icon('down') + ' CSV', t('시계열 저장', 'Save time series'))}${btn('weights', t('모델', 'Model'), t('훈련 행렬과 계수 JSON 저장', 'Save training matrices and weights as JSON'))}</div>
 </div>
 <div class="mtx-scope">
  <div class="mtx-body">
    <small>${t('동작 지시', 'Cue')}</small>
    <div id="mtx-person">
     ${[1, 1, 2, 2, 3].map((n, i) => btn('site' + i, '<i></i>', bodyLabel + ' · ' + tasks[n], 'class="mtx-pin" hidden style="--ink:' + P[n] + '"')).join('')}
    </div>
    <small>${t('위치 예시', 'Position guide')}</small>
  </div>
  <div class="mtx-volume">
   <canvas id="mtx-brain" tabindex="0" aria-label="${t('뇌를 끌거나 방향키로 회전하고 색점을 눌러 수치 확인', 'Drag or use arrows to orbit the brain. Pick a coloured site to inspect.')}" ></canvas>
   <div class="mtx-type"><b id="mtx-kind"></b><small>${t('표준 MRI · 위치 참고', 'T1 · orientation only')}</small></div>
   <div id="mtx-cue"><i></i><span></span></div>
   <div class="mtx-zoom">${btn('plus', '+', t('확대', 'Zoom in'))}${btn('minus', '−', t('축소', 'Zoom out'))}${btn('home', icon('focus'), t('시점 초기화', 'Reset camera'))}</div>
   <output id="mtx-busy">${t('신호와 표면 준비 중', 'Opening data and surface')}</output>
   <div class="mtx-scale"><small>−1%</small><i></i><small>+1%</small></div>
  </div>
 </div>
 <div class="mtx-trace">
  <div class="mtx-plot-key">
   <b>${t('손 − 발 · %p', 'Hand − foot · pp')}</b>
   <span id="mtx-key">${t('관측 중앙값 · 중간 50%', 'Median · middle 50%')}</span>
   <span id="mtx-forecast">${t('예측', 'Model')}</span>
   <div class="mtx-dots">${tasks
     .slice(1)
     .map((n, i) => dot(i + 1, n))
     .join('')}</div>
  </div>
  <canvas id="mtx-plot" aria-label="${t('동작 지시와 신호 차이의 시간 경과', 'Movement cues and signal difference over time')}"></canvas>
  <div class="mtx-controls">${btn('prev', '−', t('2.5초 전', 'Back 2.5 s'))}${btn('play', icon('play'), t('재생', 'Play'))}${btn('next', '+', t('2.5초 후', 'Forward 2.5 s'))}
   <output for="mtx-time" id="mtx-clock"></output>
   <input type="range" id="mtx-time" min="0" max="183" step="1" aria-label="${t('실험 경과 시간', 'Elapsed scan time')}">
   <select aria-label="${t('재생 배속', 'Playback speed')}" id="mtx-rate">${choices([1, 2, 5, 10, 20], ['1×', '2×', '5×', '10×', '20×'])}</select>
  </div>
  <div class="mtx-dots">${tasks
    .slice(1)
    .map((n, i) => dot(i + 1, n))
    .join('')}</div>
 </div>

 <aside class="mtx-side">
 <article id="mtx-settings">
 <div id="mtx-visits" class="mtx-seg">${btn('v0', t('첫 방문', 'First visit'))}${btn('v1', t('두 번째 방문', 'Second visit'))}</div>
 <div id="mtx-source" class="mtx-seg">${btn('recorded', t('관측 지도', 'Observed map'))}${btn('predicted', t('예측 지도', 'Model map'))}</div>
 <div class="mtx-dual" id="mtx-stats">${label(t('관측 · 손 − 발', 'Observed · hand − foot'), 'actual')}${label(t('예측 · 손 − 발', 'Model · hand − foot'), 'expected')}</div>
 <small id="mtx-n"></small>
 ${S.MotorHistory.markup(t)}
 <div id="mtx-edit" hidden>
   <h3>${t('동작 순서 만들기', 'Build a sequence')}</h3>
   <textarea id="mtx-prompt" rows="2" maxlength="700" spellcheck="false" placeholder="${t('손가락 15초, 휴식 10초, 발 15초, 입술 5초', 'Fingers 15s, rest 10s, foot 15s, lips 5s')}" aria-label="${t('동작과 초 단위 시간', 'Cues and durations in seconds')}"></textarea>
   <div class="mtx-seg">${btn('example', t('예시', 'Example'))}${btn('run', t('문장으로 교체', 'Replace from text'))}</div>
   <label>${t('현재 위치부터 덮어쓰기', 'Write from cursor')}<select id="mtx-length">${choices(
     [1, 2, 3, 4, 6, 8, 12, 24],
     ['2.5', '5', '7.5', '10', '15', '20', '30', '60'].map((n) => n + t('초', ' s')),
   )}</select></label>
   <div class="mtx-seg">${tasks.map((n, i) => btn('write' + i, dot(i, n))).join('')}</div>
   <div class="mtx-seg">${btn('undo', t('되돌리기', 'Undo'))}${btn('blank', t('비우기', 'Clear'))}${btn('copy', t('실험 복사', 'Copy study'))}</div>
   <div class="mtx-seg">${btn('scope', t('자동 확대', 'Auto zoom'))}<small id="mtx-window"></small></div>
   <div id="mtx-status" role="status"></div>
   <p>${t('한 번에 한 동작을 입력하세요. 바꾼 순서는 검증되지 않은 모의 실험입니다. 점선은 모든 지시를 휴식으로 바꾼 모형의 예측값입니다. 아래 슬라이더는 항상 전체 460초를 가리킵니다.', 'Use one cue at a time. New schedules are unvalidated. The dashed line models rest throughout. The slider always spans 460 seconds.')}</p>
 </div>
 <section class="mtx-fit">
   <label>${t('예측 방법', 'Prediction')}<select id="mtx-method">${choices(T.methods, models)}</select></label>
   <div id="mtx-train"><label>${t('규제 강도 λ', 'Penalty λ')}<select id="mtx-alpha">${choices(T.penalties, T.penalties)}</select></label>${btn('fit', t('다시 학습', 'Refit'))}</div>
   <small id="mtx-fitted" role="status"></small>
 </section>
 <section class="mtx-probe">
   <h3>${t('선택한 위치', 'Selected site')}</h3>
   <b id="mtx-value"></b>
   <small id="mtx-location"></small>
   <div class="mtx-sites">${S.MotorMarkup.names(t)
     .slice(0, 4)
     .map((n, i) => btn('region' + i, n))
     .join('')}</div>
 </section>
 <details><summary>${t('신호와 학습 방법', 'Signals and training')}</summary>
 <p>${t('BOLD는 혈액의 산소화에 민감한 MRI 신호입니다. 각 촬영의 평균 대비 변화율에서 천천히 변하는 성분과 머리 움직임의 영향을 보정했습니다. 손과 발은 각각 좌우 평균입니다.', 'BOLD is an MRI signal sensitive to blood oxygenation. Values are changes relative to each run mean after adjustment for slow drift and motion. Hands and feet each average both sides.')}</p>
 <p>${t('관측 지도는 5명 이상 남은 지점의 중앙값입니다. 색은 ±1%에서 가장 진해지며 겹치면 절댓값이 큰 점을 표시합니다. 표시용 값은 0.02% 간격, 한계는 ±2.54%입니다. 예측 지도는 같은 영역을 한 값으로 채웁니다.', 'Observed maps show medians from at least five people. Colour saturates at ±1%. The largest absolute display value wins on overlap. Map codes use 0.02% steps with limits of ±2.54%. Model maps assign one value per region.')}</p>
 <p>${t('첫 방문 10명의 집계 행렬로 이 기기에서 학습합니다. 현재 동작과 직전 9개 시점이 입력입니다. HRF는 고정된 혈류 반응 함수를 씁니다. 첫 방문은 학습에 포함됩니다.', 'Refits use pooled first-visit matrices from all ten people on this device. The filter uses the current cue and nine previous frames. HRF uses a fixed haemodynamic response. First visits are in the training set.')}</p>
 <p>${t('실험자는 정해진 순서로 움직임을 지시했습니다. 지점 선정에는 별도 IBC 연구의 손·발 지도를 썼습니다. 입술 지시는 혀 지도와 다릅니다.', 'Commands followed a fixed order. Hand and foot regions come from the separate IBC study. The lip cue is distinct from the tongue map.')}</p></details>
 </article>
 ${btn('sequence', t('좌우 운동 · 시간표 20개 열기', 'Explore 20 left and right movement schedules'))}
 ${validation(t)}
 <div class="mtx-credit">OpenNeuro ds000114 · 10 × 2 · TR 2.5 s<br>fMRIPrep · IBC 2138 · MNI152 2009c<br>BodyParts3D · DBCLS · CC BY 4.0</div>
 </aside>
 </section>`;
  }
  S.MotorTimeMarkup = Object.freeze({ markup, names, modelNames });
})(globalThis.HWMStudio);
