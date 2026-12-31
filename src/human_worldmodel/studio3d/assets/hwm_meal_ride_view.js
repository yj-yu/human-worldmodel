/* User-entered text is placed in form values only. Model labels and
 * study values are generated locally, including in an offline export. */
(function (S) {
  'use strict';
  const M = S.MealRideModel,
    V = S.WorldView,
    D = S.Dynamics,
    F = S.MealRideData;
  const icon = V.icon;
  const pairs = (items) => Object.entries(items);
  const btn = (k, title, html = title, props = '') =>
    `<button type="button" id="mr-${k}" title="${title}" aria-label="${title}" ${props}>${html}</button>`;
  const select = (k, title, words = {}) =>
    `<select id="mr-${k}" aria-label="${title}">${pairs(words)
      .map(([v, n]) => `<option value="${v}">${n}</option>`)
      .join('')}</select>`;
  const table = (
    head,
    rows,
  ) => `<table><thead><tr>${head.map((x) => `<th scope="col">${x}</th>`).join('')}</tr></thead>
<tbody>${rows.map(([title, ...cells]) => `<tr><th scope="row">${title}</th>${cells.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const wordMap = (keys, f) => Object.fromEntries(keys.map((k) => [k, f(k)]));
  const example = (t) =>
    t(
      '초코파이 두 개 먹고 30분 뒤 실내 자전거 120W 75rpm 20분, 10분 뒤 소변',
      'Eat two choco pies, 30 minutes later cycle at 120 W 75 rpm for 20 minutes, 10 minutes later urinate',
    );
  function labels(t) {
    return {
      layers: {
        pair: t('비교', 'A / B'),
        body: t('전신', 'Body'),
        digest: t('소화관', 'Gut'),
        tract: t('비뇨계', 'Urine'),
        leg: t('다리', 'Thigh'),
        fiber: t('근섬유', 'Fibre'),
        unit: t('근절', 'Sarcomere'),
        glut: 'GLUT4',
      },
      skin: {
        state: t('투시', 'Cutaway'),
        surface: t('체표', 'Surface'),
        muscle: t('근육', 'Muscle'),
        skeleton: t('골격', 'Skeleton'),
        circulation: t('혈관', 'Vessels'),
        chest: t('흉곽', 'Chest'),
      },
      tabs: {
        plan: t('운동 설계', 'Schedule'),
        effect: t('몸속 변화', 'Inside B − A'),
        study: t('실측 비교', 'Trial data'),
      },
      parts: {
        appearance: t('장 흡수 후 유입', 'Meal appearance'),
        baseline: t('기준치로 회복', 'Return to baseline'),
        insulinAction: t('인슐린 작용', 'Insulin action'),
        exercise: t('운동 부하', 'Exercise load'),
        walking: t('걷기 추가 항', 'Extra walking term'),
        excess: t('초과 손실', 'Excess loss'),
        buffer: t('낮은 값 보정', 'Low-value guard'),
        stress: t('스트레스', 'Stress'),
      },
      studies: {
        immediate: t('프랑크푸르트 · 즉시', 'Frankfurt · immediate'),
        delayed: t('프랑크푸르트 · 20분 후', 'Frankfurt · after 20 min'),
        breaks: t('프랑크푸르트 · 3회 분할', 'Frankfurt · three bouts'),
        early: t('더니든 · 15분 후', 'Dunedin · after 15 min'),
        late: t('더니든 · 45분 후', 'Dunedin · after 45 min'),
      },
      models: {
        sensor: t('센서로 학습', 'Sensor fit'),
        filtered_capillary: t('손끝혈 + 10분 필터', 'Fingerstick + 10 min filter'),
        filtered_studio: t('전신 + 10분 필터', 'Body + 10 min filter'),
        zero: t('차이 0 가정', 'Zero effect'),
        capillary: t('손끝혈로 학습', 'Fingerstick fit'),
      },
    };
  }
  function stage(t, c) {
    const tools = [
      ['in', t('확대', 'Zoom in'), 'add'],
      ['out', t('축소', 'Zoom out'), 'remove'],
      ['home', t('시점 초기화', 'Reset view'), 'reset'],
      ['labels', t('표시선과 축척', 'Labels and scale'), 'pin'],
    ];
    const fields = [t('운동 제외', 'Without bouts'), t('운동 포함', 'With bouts')];
    return `<section class="mr-stage"><p id="mr-stage-lock" hidden></p>
   <div class="mr-layers" role="group" aria-label="${t('인체 레이어', 'Body layers')}">${pairs(c.layers)
     .map(([k, n], i) =>
       btn(
         'mode-' + k,
         n,
         icon(['pair', 'human', 'stomach', 'void', 'biceps', 'vessels', 'lens', 'cube'][i], 17) + n,
         `data-mode="${k}" aria-pressed="${i === 0}"`,
       ),
     )
     .join('')}</div>
   <div class="mr-tools">
     <div id="mr-lens">${select('skin', t('전신 레이어', 'Anatomy'), c.skin)}</div>
     <div class="mr-row">${tools.map(([k, n, i]) => btn(k, n, icon(i, 15), k === 'labels' ? 'aria-pressed="true"' : '')).join('')}</div>
   </div>
   <div id="mr-surface" tabindex="0" role="group" aria-label="${t('3D 인체. 드래그하거나 화살표 키로 돌리세요.', '3D body. Drag or use arrow keys to orbit.')}">
     <svg id="mr-floor0" aria-hidden="true"></svg><svg id="mr-floor1" aria-hidden="true"></svg>
     <div id="mr-body"></div><div id="mr-micro" hidden></div><svg id="mr-guides" aria-hidden="true"></svg>
     ${fields.map((text, i) => `<div class="mr-read" id="mr-read${i}" aria-label="${text}"><em>${i ? 'B' : 'A'}</em><span></span><b></b><small></small></div>`).join('')}
     ${[0, 1].map((i) => `<button type="button" class="mr-pin" id="mr-pin${i}" hidden><span></span><b></b></button>`).join('')}
     <span id="mr-scale" hidden></span>
     <div id="mr-caption" hidden></div>
   </div>
   <div class="mr-detail" id="mr-detail" hidden>
    <div id="mr-controls-unit" class="mr-row" hidden>
     <label>${t('무릎', 'Knee')} ${select('posture', t('안정 시 무릎 굽힘', 'Resting knee angle'), { 0: '50°', 1: '110°' })}</label>
     <label>${t('가는 필라멘트', 'Thin filament')} ${select('length', t('가는 필라멘트 길이', 'Thin filament length'), { 0: '1.19 µm', 1: '1.28 µm', 2: '1.37 µm' })}</label>
    </div>
    <div id="mr-controls-glut" class="mr-row" hidden>
     ${select('structure', t('GLUT4 실험 구조', 'GLUT4 structure'), { 0: '7WSM · ' + t('나노디스크', 'Nanodisc'), 1: '7WSN · ' + t('미셀', 'Micelle') })}
     <label><input type="checkbox" id="mr-lipids" checked>${t('막 도식', 'Membrane guide')}</label>
    </div>
    <p id="mr-note"></p>
   </div>
   <div class="mr-watch">
     <div class="mr-between"><div id="mr-clock"></div><span id="mr-activity"></span><span id="mr-work"></span></div>
     <div class="mr-player">
      ${btn('play', t('재생', 'Play'), icon('play', 18))}
      ${btn('prev', t('1분 전', 'Back a minute'), icon('back', 17))}
      <div class="mr-timeline"><div aria-hidden="true" id="mr-strip"></div><input type="range" id="mr-time" min="0" max="7200" step="1" aria-label="${t('식사 후 지난 시간 (초)', 'Seconds after finishing the meal')}"></div>
      ${btn('next', t('1분 후', 'Forward a minute'), icon('forward', 17))}
      ${select('speed', t('재생 속도', 'Playback speed'), { 1: '1×', 10: '10×', 60: '60×', 300: '300×' })}
     </div>
     <div class="mr-jumps">${btn('start', t('식사 끝', 'End of meal'))}${btn('active', t('운동 중', 'Mid-bout'))}${btn('stop', t('운동 끝', 'Bout end'))}${btn('end', t('2시간 후', '+2 hours'))}</div>
   </div>
 </section>`;
  }
  function chart(l) {
    const { t } = l;
    const legend = [t('운동 제외', 'Without bouts'), t('운동 포함', 'With bouts'), t('차이', 'Difference')];
    return `<section class="mr-summary">
   <div class="mr-between"><div class="mr-row">${select('metric', t('지표', 'Metric'), wordMap(M.keys, l.name))}<span id="mr-unit"></span></div><span id="mr-stamp"></span></div>
   <div class="mr-values">${legend.map((v, i) => `<div><span><em>${['A', 'B', 'B−A'][i]}</em> ${v}</span><b id="mr-val${i}">—</b></div>`).join('')}</div>
   <div id="mr-chart" role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="120" aria-valuenow="0" aria-label="${t('식사를 마친 뒤 지난 시간 (분)', 'Minutes after meal completion')}"></div>
   <div class="mr-between mr-legend"><span>${t('식사 끝부터 경과한 분', 'Minutes from meal end')}</span><span><i></i>${t('운동 구간', 'Exercise')}</span></div>
   <div id="mr-visits" class="mr-row" hidden></div>
   <div id="mr-sample" hidden></div>
  </section>`;
  }
  function editor(l) {
    const { t } = l;
    const number = (k, n) =>
      `<div class="mr-field" id="mr-field-${k}"><label for="mr-${k}">${n}</label><input type="range" id="mr-${k}-s" aria-label="${n}"><input id="mr-${k}" type="number" inputmode="decimal" autocomplete="off" step="any"></div>`;
    return `<section id="mr-plan" class="mr-section">
   <div class="mr-between"><h3>${t('하루를 문장으로', 'Describe a day')}</h3><div class="mr-row">
     ${btn('day', t('현재 타임라인 불러오기', 'Load current timeline'), t('내 하루', 'My day'))}
     ${btn('example', t('예시 다시 불러오기', 'Reload example'), t('예시', 'Example'))}</div></div>
   <div class="mr-prompt"><textarea id="mr-prompt" aria-label="${t('식사와 활동', 'Meal and activities')}" spellcheck="false" rows="2" maxlength="480" placeholder="${example(t)}"></textarea>
    ${btn('parse', t('문장에서 하루 만들기', 'Parse this day'), icon('send', 16) + t('계산', 'Run'), 'class="mr-primary"')}</div>
   <div id="mr-meal-row" class="mr-row" hidden><label for="mr-meal">${t('비교할 식사', 'Choose meal')}</label>${select('meal', t('식사', 'Meal'))}</div>
   <div id="mr-design" hidden><div class="mr-meal"><b id="mr-food"></b><span id="mr-common"></span><span id="mr-risk"></span></div>
   ${S.MealRideCommon.markup(t, number)}
   <div class="mr-between"><h3>${t('B에만 넣을 운동', 'B only')}</h3><div class="mr-row">
     ${select('bout', t('구간 선택', 'Select bout'))}
     ${btn('add', t('구간 추가', 'Add bout'), icon('add', 15))}
     ${btn('delete', t('구간 삭제', 'Remove bout'), icon('remove', 15))}</div></div>
   <div class="mr-grid">
    <div class="mr-between">${select('kind', t('운동 종류', 'Exercise type'), wordMap(M.kinds, l.eventName))}
     <span id="mr-schedule"></span></div>
    ${number('offset', t('시작 (분 후)', 'Start (+min)'))}
    ${number('duration', t('길이 (분)', 'Duration (min)'))}
    ${number('amount', t('출력 (W)', 'Power (W)'))}
    ${number('rpm', t('회전 (rpm)', 'Cadence (rpm)'))}
    ${number('grade', t('경사 (%)', 'Grade (%)'))}
    <p id="mr-assumptions"></p>
   </div>
   <p id="mr-config-error" hidden></p>
   <div class="mr-examples"><span>${t('15분 자전거 예시', '15 min on bike')}</span>
     ${btn('immediate', t('즉시', 'Now'))}${btn('delayed', t('20분 후', '+20 min'))}${btn('breaks', t('3회 분할', '3 × 5 min'))}</div>
   ${V.btn('sensor-trend', t('운동 조건 B를 15분 센서 기록으로 살펴보기','Explore B on the 15-minute sensor grid'), icon('glucose',15)+t('B · 다음 센서값','B · Next sensor reading')+icon('more',13),'mr-primary','id="mr-trend" disabled')}
   ${V.btn('exercise-step', t('운동 조건 B의 자전거 구간에서 다음 2분 예측','Forecast two minutes from B’s cycling history'), icon('pulse',15)+t('B · 운동 반응','B · Exercise response')+icon('more',13),'','id="mr-response" disabled')}
   <details class="mr-apply-box"><summary>${t('이 비교를 내 하루에 적용', 'Use comparison in my day')}</summary>
   <p>${t('현재 일정을 이 화면의 두 조건으로 바꿉니다. 전신 계산만 옮겨집니다. 실행 취소로 돌아갈 수 있습니다.', 'Replace the current timeline with this A/B comparison. Only the body simulation carries over. You can undo it.')}</p>
   ${V.btn('meal-ride-apply', t('타임라인 바꾸기', 'Replace timeline'), icon('fork', 15) + t('타임라인 바꾸기', 'Replace timeline'), 'mr-primary', 'id="mr-apply" disabled')}
   </details></div>
 </section>`;
  }
  function effect(t, c) {
    return `<section id="mr-effect" class="mr-section" hidden>
  <div class="mr-between"><h3>${t('혈당 차이의 구성', 'What changed blood glucose?')}</h3><strong id="mr-total"></strong></div>
  <p>${t('식사 끝부터 선택 시각까지 전신 모형의 각 항이 만든 누적 차이입니다. 단위는 mg/dL입니다. 항끼리 영향을 주므로 따로 측정한 효과로 해석할 수 없습니다.', 'Each term accumulates from meal completion to the cursor in mg/dL. The terms interact in the model. Their individual contributions have not been measured.')}</p>
  <div class="mr-parts">${pairs(c.parts)
    .map(
      ([k, n]) => `<div><span>${n}</span><div><i id="mr-bar-${k}"></i></div><b id="mr-term-${k}"></b></div>`,
    )
    .join('')}</div>
  <h3>${t('한 끼의 소화 과정', 'Fate of this meal')}</h3>
  <div id="mr-mass"></div>
  <p>${t('선택한 식사에서 소화 가능한 탄수화물만 g 단위로 계산했습니다. 혈당 농도와 단위가 다릅니다.', 'Only digestible carbohydrate from the selected meal, in grams. Blood glucose uses a concentration scale.')}</p>
  <div class="mr-fit"><h3>${t('더블린에서 학습한 차이', 'Differences fitted in Dublin')}</h3>
  <p id="mr-scope"></p><div id="mr-learned"></div>
  <p>${t('12명의 평균 곡선에서 손끝혈과 연속혈당센서 신호를 따로 학습했습니다. 이 추정은 모의 혈당·요당에 넣지 않습니다.', 'Fitted separately to fingerstick and sensor curves averaged over 12 people. These estimates stay separate from blood and urine simulation.')}</p></div>
 </section>`;
  }
  function study(t, c) {
    return `<section id="mr-study" class="mr-section" hidden>
  <div class="mr-between"><h3>${t('원 연구의 조건', 'Published trials')}</h3>${select('study-name', t('연구 일정', 'Study schedule'), c.studies)}</div>
  <p>${t('원 논문의 집단 평균으로 계산한 자전거 운동과 좌식 대조군의 차이입니다. 위 그래프를 편집해도 아래 실험은 그대로입니다.', 'Cycling minus sitting from published group means. These trials stay fixed when you edit the simulation above.')}</p>
  <p id="mr-protocol"></p>
  <div class="mr-between"><h3>${t('차이', 'Effect')} · mg/dL</h3>${select('method', t('비교할 모형', 'Compare models'))}</div>
  <div id="mr-trial"></div>
  <h3>${t('평균 절대 오차', 'Mean absolute error')} · mg/dL</h3>
  <div id="mr-errors"></div>
  <p id="mr-finding"></p>
  <div class="mr-row">${btn('weights', t('학습 계수 내려받기', 'Download coefficients'), icon('data', 15) + t('학습 계수 JSON', 'Model JSON'))}</div>
 </section>`;
  }
  function markup(l) {
    const { t } = l,
      c = labels(t);
    return `<div id="mr-shell">
  ${stage(t, c)}
  <div class="mr-side">
   ${chart(l)}
   <div class="mr-tabs" role="group" aria-label="${t('비교 메뉴', 'Comparison panels')}">${pairs(c.tabs)
     .map(([k, n], i) =>
       btn(
         'tab-' + k,
         n,
         icon(['sliders', 'chart', 'data'][i], 15) + n,
         `data-tab="${k}" aria-pressed="${!i}"`,
       ),
     )
     .join('')}</div>
   <div id="mr-error" role="alert" hidden></div>
   ${editor(l)}${effect(t, c)}${study(t, c)}
   <div class="mr-footer">
    <div class="mr-between">${btn('csv', t('전신 비교 저장', 'Save body comparison'), icon('data', 15) + t('분 단위 CSV', 'Minute CSV'))}${V.research(t, 'meal-ride')}</div>
    <p>${t('가상 인체를 이용한 연구 모형입니다. 개인의 혈당·요당을 예측하거나 운동을 처방하는 데 쓸 수 없습니다.', 'Research simulation of a virtual body. It cannot predict personal blood or urine glucose or prescribe exercise.')}</p>
   </div>
  </div>
 </div>`;
  }
  const signed = (x, d = 2) => V.difference('glucose', x, d);
  function comparison(c, t, k, method) {
    const cgm = Object.hasOwn(F.trials.sensor.schedules, k);
    const data = F.trials[cgm ? 'sensor' : 'capillary'],
      trial = data.schedules[k];
    const rows = trial.blocks || trial.minutes;
    const estimate = trial.methods[method];
    const predictions = rows.map((m, i) => [
      cgm ? m - 30 + '–' + m : m,
      signed(trial.observed[i]),
      signed(estimate.prediction[i]),
      signed(estimate.errors[i]),
    ]);
    if (cgm)
      predictions.push([
        t('별도 2시간', '2 h total'),
        signed(trial.two_hour_printed),
        signed(estimate.two_hour_estimate),
        signed(estimate.two_hour_error),
      ]);
    const mae = Object.keys(data.summary).map((v) => [
      c.models[v],
      trial.methods[v].mae.toFixed(2),
      data.summary[v].mae.toFixed(2),
    ]);
    return {
      clock: cgm
        ? t(
            '20명 · 센서 · 식사 종료 기준. 30분 구간 평균과 별도 보고된 2시간 평균을 비교합니다.',
            '20 people, sensor. Half-hour means from meal completion plus the separately reported two-hour mean.',
          )
        : (k === 'early' ? 38 : 40) +
          t(
            '명 · 손끝혈 · 첫 입 기준. 40 rpm, 무부하 10분 운동을 시작한 뒤의 채혈만 비교합니다.',
            ' people, fingerstick. Minutes from first bite. Only draws after starting 10 min at 40 rpm without external resistance.',
          ),
      trial: table(
        [t('분', 'Min'), t('실측', 'Observed'), t('모형', 'Model'), t('오차', 'Error')],
        predictions,
      ),
      errors: table([t('모형', 'Model'), t('이 일정', 'This arm'), t('일정 평균', 'Arm mean')], mae),
      note: cgm
        ? t(
            '세 일정 모두 센서 직접 학습보다 손끝혈 모형에 10분 필터를 쓴 쪽이 오차가 작았습니다. 즉시 운동 첫 30분의 큰 감소를 둘 다 놓쳤습니다.',
            'The filtered fingerstick fit had lower error than the sensor fit on each schedule. Both missed much of the initial decline with immediate cycling.',
          )
        : t(
            '두 일정에 같은 가중치를 주면 손끝혈 모형의 오차가 작습니다. 15분군은 논문 수치의 반올림이나 식전 차이 보정에 따라 순위가 바뀔 수 있습니다.',
            'Equal weight per group favours the fingerstick fit. Rounding or baseline adjustment can reverse the ranking for the 15-minute group.',
          ),
    };
  }
  S.MealRideView = Object.freeze({ markup, example, labels, table, signed, comparison });
})(globalThis.HWMStudio);
