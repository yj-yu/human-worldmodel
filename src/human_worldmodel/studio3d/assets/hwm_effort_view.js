/* Bilingual controls. Only fixed strings and numeric arrays are used
 * in this markup. Entered observations stay in the open dialog. */
(function (S) {
  'use strict';
  const T = S.EffortTask,
    R = S.EffortRun,
    P = S.EffortPlot,
    D = S.EffortData;
  const { icon } = S.WorldView;
  const btn = (id, title, body = title, attrs = '') =>
    `<button type="button" id="ys-${id}" title="${title}" aria-label="${title}" ${attrs}>${body}</button>`;
  const glyph = (id, title, k, attrs) => btn(id, title, icon(k, 17), attrs);
  const menu = (id, name, items = {}) =>
    `<select id="ys-${id}" aria-label="${name}" title="${name}">${P.options(items)}</select>`;
  const slider = (id, name, min, max, step = 1) =>
    `<input type="range" min="${min}" max="${max}" step="${step}" aria-label="${name}" id="ys-${id}">`;
  const buttons = (group, names) =>
    Object.entries(names)
      .map(([k, name]) => `<button type="button" data-ef-${group}="${k}">${name}</button>`)
      .join('');
  const check = (id, title, attrs = '') =>
    `<label class="ef-check"><input type="checkbox" id="ys-${id}" ${attrs}>${title}</label>`;
  const choose = (keys, source) => Object.fromEntries(keys.map((k) => [k, source[k]]));
  function words(t) {
    const c = P.words(t);
    return {
      ...c,
      tabs: {
        forecast: t('예측', 'Forecast'),
        sensor: t('15초', '15 s'),
        feedback: t('60초', '60 s'),
        clock: t('연속 AI', 'Rolling'),
        edit: t('직접 입력', 'Inputs'),
        study: t('검증', 'Evidence'),
      },
      layers: {
        body: t('전신', 'Body'),
        emg: t('근전도', 'EMG'),
        single: t('한 근육', 'Isolate'),
        sensors: t('센서', 'Sensors'),
        chest: t('심폐', 'Chest'),
        meter: t('유량계', 'Meter'),
        sac: t('폐포', 'Alveolus'),
      },
      skins: {
        kit: t('운동복', 'Kit'),
        surface: t('피부', 'Skin'),
        state: t('내부', 'Inside'),
        muscle: t('근육', 'Muscle'),
        skeleton: t('골격', 'Skeleton'),
        circulation: t('혈관', 'Vessels'),
      },
      metrics: c.names.map((q, i) => q + ' · ' + c.units[i]),
      how: t(
        '회전은 드래그나 방향키, 확대와 축소는 휠이나 더하기와 빼기, 시점 복원은 0입니다.',
        'Drag or use arrow keys to rotate. Scroll or press plus and minus to zoom. Press 0 to reset.',
      ),
      stages: {
        0: t('처음', 'Issue'),
        15: t('근전도', 'EMG'),
        60: t('보정', 'Update'),
        120: t('결과', 'Score'),
      },
    };
  }
  function scene(t, c) {
    const camera = t('시점 복원', 'Reset view');
    return `<section class="ys-view">
 <nav class="ys-views" aria-label="${t('3D 신체 레이어', '3D body layers')}">${buttons('layer', c.layers)}</nav>
 <div id="ys-stage" tabindex="0" role="group" aria-label="${c.how}">
   <svg id="ys-floor" aria-hidden="true"></svg>
   ${['mesh', 'emg-host', 'meter-host', 'sac'].map((k) => `<div class="ef-host" aria-hidden="true" id="ys-${k}" hidden></div>`).join('')}
   <svg id="ys-guide" aria-hidden="true" fill="none"></svg>
   <div id="ys-read"><span id="ys-badge"></span><strong id="ys-headline"></strong></div>
   <div id="ys-tools">${menu('skin', t('전신 레이어', 'Full body layer'), c.skins)}
   ${glyph('labels', t('표지', 'Labels'), 'pin', 'aria-pressed="true"')}
   ${glyph('out', t('축소', 'Zoom out'), 'remove')}${glyph('in', t('확대', 'Zoom in'), 'add')}${glyph('reset', camera, 'reset')}</div>
   ${[1, 2].map((i) => `<button type="button" class="ys-pin" id="ys-pin${i}" hidden><span></span><b></b></button>`).join('')}
   <span id="ys-scale" hidden></span>
   <div id="ys-map" hidden><i></i><span>¼×</span><span>1×</span><span>4×</span></div>
   <p id="ys-stop" role="status" hidden>${t('이 구간의 가스 조합이나 호흡량이 그릴 수 있는 범위를 벗어났습니다. 예측 수치와 입력값을 확인하세요.', 'The gas balance or rates in this bin exceed the animation limits. Check inputs and predictions.')}</p>
 </div>
 <div class="ys-bottom">
   <div class="ys-between ef-layer-options">
    <div class="ys-row" id="ys-leg-opts" hidden>
     ${menu('site', t('표시 근육', 'Muscle'), c.muscles)}
     <label>${t('뼈', 'Bone')} ${slider('bones', t('뼈 불투명도', 'Bone opacity'), 0, 100)}</label>
     <label id="ys-other-box">${t('주변', 'Other')} ${slider('other', t('주변 조직 불투명도', 'Other tissue opacity'), 0, 100)}</label>
    </div>
    ${menu('recorder', t('센서 위치', 'Recorder site'), c.sites)}
    <span id="ys-action"></span>
    <div id="ys-rc-drive" role="group" aria-label="${t('몸에 표시할 값', 'Drive the body with')}" hidden>
      ${btn('rc-estimate', t('예측으로 몸 재생', 'Animate predicted rates'), t('예측', 'Model'))}
      ${btn('rc-measured', t('완료된 관측으로 몸 재생', 'Animate completed measurements'), t('관측', 'Observed'))}
    </div>
    <strong id="ys-method"></strong>
   </div>
   <div id="ys-ef-live">${c.names.map((name, i) => `<button data-ef-metric="${i}" type="button" title="${c.metrics[i]}" aria-label="${c.metrics[i]}"><span>${c.symbols[i]}</span><b id="ys-live-${i}"></b><small>${c.units[i]}</small></button>`).join('')}</div>
   <div class="ys-player">
     ${glyph('play', t('재생', 'Play'), 'play')}
     <div class="ys-clock">${slider('time', t('전환 시점에서 지난 초', 'Seconds from switch'), -120, 120, 0.01)}
       <span id="ys-ticks"><i>−120</i><i>−60</i><i>0</i><i>+60</i><i>+120</i></span>
     </div>
     <output id="ys-seconds" for="ys-time"></output>
     ${menu('speed', t('재생 속도', 'Playback speed'), { '.25': '¼×', '1.0': '1×', '2.0': '2×', '5.0': '5×', '10.0': '10×' })}
   </div>
   <div id="ys-jumps">${Object.entries(c.stages)
     .map(([n, txt]) => `<button data-ef-go="${n}" type="button"><small>${n} s</small>${txt}</button>`)
     .join('')}</div>
   <div id="ys-rc-jumps" hidden></div>
   <p id="ys-how" class="ys-small"></p>
 </div></section>`;
  }
  function matrix(t, c, id, offset, count) {
    const cell = (j, i) =>
      `<input id="ys-${id}-${i}-${j}" aria-label="${c.metrics[j]} · ${(offset + i) * 30}–${(offset + i + 1) * 30} s" type="number" min="${R.bounds[j][0]}" max="${R.bounds[j][1]}" inputmode="decimal" step="any" required autocomplete="off">`;
    return `<div class="ef-grid" id="ys-${id}-grid">
 <span>${t('초', 's')}</span>${c.symbols.map((v, j) => `<span title="${c.metrics[j]}">${v}</span>`).join('')}
 ${Array.from({ length: count }, (_, i) => `<span>${(offset + i) * 30}–${(offset + i + 1) * 30}</span>${c.names.map((_, j) => cell(j, i)).join('')}`).join('')}
 </div>`;
  }
  const units = (t) =>
    t(
      '산소와 이산화탄소는 mL/min, 환기량은 L/min, 호흡수와 심박수는 분당 횟수입니다.',
      'O₂ and CO₂ in mL/min, ventilation in L/min, breaths and beats per minute.',
    );
  function manual(t, c) {
    return `<section class="ys-section" data-ef-page="edit" hidden>
  <h3>${t('새 운동 전환', 'New activity switch')}</h3>
  <p>${t('동일한 운동 과제 안에서 시작과 다음 설정을 바꿀 수 있습니다. 같은 값으로 두면 운동을 계속합니다.', 'Choose the old and next settings for a task. Keep both equal for a sustained effort.')}</p>
  ${menu('task', t('운동 과제', 'Task'), T.names(t))}
  <div class="ef-pair"><label>${t('전환 전', 'Before')}${menu('before', t('전환 전 운동', 'Prior command'))}</label><label>${t('전환 후', 'After')}${menu('after', t('전환 후 운동', 'Next command'))}</label></div>
  <h3>${t('직전 2분의 기록', 'Two minutes of history')}</h3>
  <div class="ys-row">
  ${btn('level', t('조건별 평균', 'Reference'))}${btn('prefill', t('집단 기록', 'Group history'))}${btn('personal', t('내 설정으로 계산', 'Simulate profile'))}${btn('today', t('하루에서 가져오기', 'From day'))}</div>
  <p id="ys-seed" class="ys-small"></p>
  ${matrix(t, c, 'past', -4, 4)}<p class="ys-small">${units(t)}</p>
  <p id="ys-origin" class="ys-small"></p>
  ${btn('issue', t('새 예측 시작', 'Issue new forecast'), icon('play', 15) + t('새 예측 시작', 'Issue new forecast'), 'class="ef-main"')}
  <p class="ys-small">${t('새로 시작하면 이 실험의 이후 관측과 보정은 초기화됩니다. 직접 입력한 수치는 전송하거나 저장하지 않습니다.', 'A new run clears later readings and updates in this lab. Your entries stay in this dialog.')}</p>
 </section>`;
  }
  function sensor(t, c) {
    const sheet = (name, labels) =>
      `<div class="ef-folds" id="ys-${name}-grid">${labels.map((s, j) => `<label>${s}<input type="number" id="ys-${name}-${j}" min="0.125" max="8" step="any" inputmode="decimal" aria-label="${s} ×" autocomplete="off" required></label>`).join('')}</div>`;
    return `<section class="ys-section" data-ef-page="sensor" hidden>
  <div class="ys-between"><h3>${t('첫 15초의 신호', 'First 15 seconds')}</h3>
  ${check('blind', t('다음 명령 숨기기', 'Hide next command'))}</div>
  <p class="ys-small" id="ys-blind-note"></p>
  <div class="ys-between"><span>${t('두 번째 1분 예측', 'Second-minute forecast')}</span>${menu('input', t('15초 보정', '15 s update'), { off: t('보정 안 함', 'No update'), ...choose(R.early, c.rules) })}</div>
  <div id="ys-trace"></div>
  <div class="ef-picks" id="ys-fibres"></div>
  <p class="ys-small">${t('1×는 근전도 신호가 그대로라는 뜻입니다. 집단 재생은 유효한 좌우 신호와 사람별 배율의 기하평균입니다. 근력이나 산소포화도는 알 수 없습니다.', '1× means unchanged EMG. Replays average ratios geometrically over available sides and then people. Force and oxygen saturation cannot be inferred.')}</p>
  <h3>${t('움직임 변화', 'Motion change')}</h3>
  <div class="ef-picks" id="ys-pods"></div>
  <p class="ys-small">${t('세 축에서 평균을 뺀 가속도의 실효값을 비교합니다. 센서 위치는 예시입니다.', 'Relative RMS of three-axis acceleration after subtracting each axis mean. Placements are illustrative.')}</p>
  <div id="ys-add-sensor" class="ef-fields" hidden>
   <div class="ys-between"><h3>${t('관측 비율 입력', 'Enter observed ratios')}</h3>${btn('neutral', t('1×로 채우기', 'Fill with 1×'))}</div>
   <p>${t('직전 60초 대비 첫 15초의 배율을 0.125–8 사이로 입력하세요. 사용하지 않는 신호는 해제하세요.', 'Enter the first 15 s relative to the preceding 60 s, from 0.125× to 8×. Uncheck unused sensors.')}</p>
   <div class="ys-row">${check('use-emg', t('근전도', 'EMG'), 'checked')}${check('use-motion', t('가속도', 'Acceleration'))}</div>
   ${sheet('emg', c.muscles)}${sheet('imu', c.sites)}
   ${btn('sense', t('15초 신호 반영', 'Apply 15 s signals'))}
  </div>
  <p class="ys-small" id="ys-sensor-note"></p>
 </section>`;
  }
  function feedback(t, c) {
    return `<section class="ys-section" data-ef-page="feedback" hidden>
 <h3>${t('첫 1분을 관측한 뒤', 'After the first minute')}</h3>
 <p id="ys-minute-note"></p>
 <div class="ys-between"><span>${t('60–120초 예측', '60–120 s forecast')}</span>${menu('update', t('1분 뒤 보정 방법', 'One-minute update'), { off: t('이전 예측 유지', 'Keep prior'), ...choose(R.minute, c.rules) })}</div>
 <div id="ys-add-minute" class="ef-fields">
  ${check('just-pulse', t('맥박만 입력', 'Enter pulse only'), 'checked')}
  ${matrix(t, c, 'minute', 0, 2)}
  <p class="ys-small">${units(t)}</p>
  ${btn('advance', t('첫 1분 관측값 반영', 'Apply first minute'))}
 </div>
 <div id="ys-add-end" class="ef-fields">
  <h3>${t('두 번째 1분 검증', 'Check the second minute')}</h3>
  <p>${t('나머지 두 구간은 오차를 계산하는 데만 씁니다.', 'These last two bins can only be used for scoring.')}</p>
  ${matrix(t, c, 'end', 2, 2)}
  <p class="ys-small">${units(t)}</p>
  ${btn('finish', t('관측값으로 검증', 'Score against outcomes'))}
 </div>
 <div id="ys-values"></div>
 </section>`;
  }
  function analysis(t, c) {
    const cases = Object.fromEntries(
      R.groups.map((key) => {
        const { before, after } = D.replay[key];
        return [key, T.pair(t, before, after)];
      }),
    );
    return `<section class="ys-section" data-ef-page="forecast sensor feedback clock">
  <div class="ys-between"><h3>${t('운동 전환', 'Activity switch')}</h3>${btn('custom', t('조건 변경', 'Edit settings'), icon('edit', 14) + t('조건 변경', 'Edit settings'))}</div>
  ${menu('case', t('참여자 평균 또는 직접 입력', 'Group replay or local'), { ...cases, local: t('직접 입력한 실험', 'Local experiment') })}
  <p class="ys-small" id="ys-cohort"></p>
 </section>
 <section class="ys-section" data-ef-page="forecast">
  <div class="ys-between"><h3>${t('처음 예측', 'Initial forecast')}</h3>${menu('initial', t('처음 예측 모델', 'Initial model'), choose(R.first, c.rules))}</div>
  <p id="ys-model-info" class="ys-small"></p>
  <div id="ys-alternative" class="ys-between" hidden><span id="ys-selected"></span>${btn('restore', t('처음 예측만 보기', 'Show initial only'))}</div>
 </section>
 ${sensor(t, c)}${feedback(t, c)}
 <section class="ys-section" data-ef-page="forecast sensor feedback">
   <div class="ys-between"><h3>${t('30초 구간 평균', 'Half-minute means')}</h3>${menu('metric', t('비교할 신호', 'Signal'), c.metrics)}</div>
   <div id="ys-chart"></div><div id="ys-detail"></div>
   <p id="ys-clip" class="ef-caution" hidden></p>
   <div id="ys-counter"></div>
 </section>`;
  }
  function evidence(t, c) {
    const trials = {
      zero: t('출발 시점', 'At switch'),
      sensor: t('15초 관측', 'First 15 seconds'),
      blind: t('다음 명령 숨김', 'Hidden command'),
      minute: t('첫 1분 관측', 'First minute'),
    };
    const datasets = {
      switch: t('운동 전환', 'Changed effort'),
      steady: t('운동 유지', 'Unchanged effort'),
      transfer: t('과제 제외', 'Task held out'),
    };
    return `<section class="ys-section" data-ef-page="study" hidden>
 <h3>${t('모델이 보지 못한 사람에게서 잰 오차', 'Errors on held-out people')}</h3>
 <p>${t('10명 중 1명씩 학습에서 빼고 그 사람의 기록으로 평가했습니다. 각 사람의 평균 오차에 같은 가중치를 줬습니다.', 'We trained without one of ten participants at a time and evaluated on that person. Each person contributes equally.')}</p>
 <div class="ef-pair">${menu('trial', t('예측 시점', 'Evaluation'), trials)}${menu('dataset', t('검증 조건', 'Evaluation set'), datasets)}</div>
 ${menu('study-metric', t('오차를 볼 신호', 'Metric for errors'), c.metrics)}
 <p class="ys-small" id="ys-caveat"></p>
 <div id="ys-score"></div>
 <h3>${t('어떤 모델을 쓸까', 'Choosing a model')}</h3>
 <p>${t('운동이 바뀔 때 산소 섭취량은 45초 반응식이 신경망보다 평균적으로 잘 맞았습니다. 같은 운동을 계속할 때는 신경망이 10명 모두에서 이 식보다 오차가 작았습니다.', 'When the activity changed, the 45 s curve had lower average oxygen error than the networks. During continuous exercise the networks beat that curve for all ten participants.')}</p>
 <p>${t('15초 근전도는 다음 명령을 숨겼을 때 도움이 컸습니다. 명령을 알고 있는 실험에서 릿지 회귀에 더한 효과는 불확실합니다.', 'The 15 s EMG signal helped most when the next command was hidden. Its added value over ridge when the command was known remains uncertain.')}</p>
 <p class="ys-small">${t('운동 중인 소수의 성인 한 집단입니다. 다른 집단, 기기 및 장기 변화에는 추가 검증이 필요합니다. 센서와 관절 움직임은 서로 다른 기록에서 얻었습니다.', 'One small adult exercise sample. Other populations, devices and longer horizons need validation. Sensors and joint motion come from different recordings.')}</p>
 <p class="ys-small">Ingraham, Ferris &amp; Remy · CC0 · 10.6084/m9.figshare.7473191.v4<br>BodyParts3D · The Database Center for Life Science · CC BY 4.0</p>
 </section>`;
  }
  function markup(l) {
    const { t } = l,
      c = words(t);
    return `<div id="ys-shell" class="ef-lab">
 ${scene(t, c)}
 <section class="ys-side">
 <nav class="ys-nav" aria-label="${t('예측 단계', 'Forecast stages')}">${buttons('tab', c.tabs)}</nav>
 <div class="ys-board">
 <p id="ys-alert" role="alert" hidden></p>
 ${analysis(t, c)}${S.RollingLab.markup(t, c, { btn, menu, slider, buttons, choose })}${manual(t, c)}${evidence(t, c)}
 <section class="ys-section" id="ys-run" data-ef-page="forecast sensor feedback">
  <div class="ys-between"><h3>${t('하루 모델과 연결', 'Day model')}</h3>${btn('apply', t('하루에서 비교', 'Compare in day'), icon('fork', 15) + t('하루에서 비교', 'Compare in day'), 'data-w="effort-apply"')}</div>
  <p id="ys-run-note" class="ys-small"></p>
 </section>
 <div class="ys-foot"><div class="ys-row">
 ${btn('csv', t('현재 기록 CSV', 'Visible data CSV'))}${btn('model-file', t('기본 모델 JSON', 'Base models JSON'))}${btn('early-file', t('센서 모델 JSON', 'Sensor models JSON'))}
 ${btn('rc-file', t('연속 모델 JSON', 'Rolling models JSON'), undefined, 'hidden')}
 ${S.WorldView.research(t, 'effort')}
 ${S.WorldView.research(t, 'rollingEffort')}
 ${S.WorldView.research(t, 'change')}
 </div><p>${t('연구용입니다. 예측은 개인의 실제 상태와 다를 수 있습니다. CSV에는 현재 시점까지 공개된 기록과 입력값이, JSON에는 학습한 가중치가 들어갑니다.', 'Research use. Your actual response may differ. CSV includes inputs and records available by the current time. JSON contains the fitted weights.')}</p></div>
 </div></section></div>`;
  }
  S.EffortView = Object.freeze({ markup, words });
})(globalThis.HWMStudio);
