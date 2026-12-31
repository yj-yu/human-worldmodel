/* Bilingual joint mechanics workbench. All controls live in this dialog. */
(function (S) {
  'use strict';
  const { icon } = S.WorldView;
  const button = (id, name, content = name, more = '') =>
    `<button type="button" id="ys-${id}" title="${name}" aria-label="${name}" ${more}>${content}</button>`;
  const tool = (id, name, key, active) =>
    button(id, name, icon(key, 16), active == null ? '' : `aria-pressed="${active}"`);
  const bar = (key, names) =>
    Object.entries(names)
      .map(([k, v]) => `<button type="button" data-jp-${key}="${k}">${v}</button>`)
      .join('');
  const select = (id, label, opts) =>
    `<select id="ys-${id}" aria-label="${label}" title="${label}">${Object.entries(opts)
      .map(([k, v]) => `<option value="${k}">${v}</option>`)
      .join('')}</select>`;
  const range = (id, label, min, max, step) =>
    `<input type="range" id="ys-${id}" aria-label="${label}" min="${min}" max="${max}" step="${step}">`;
  function words(t) {
    return {
      joints: [t('고관절', 'Hip'), t('무릎', 'Knee'), t('발목', 'Ankle')],
      layers: {
        kit: t('운동복', 'Sport'),
        split: t('근육과 뼈', 'Split'),
        muscle: t('근육', 'Muscles'),
        skeleton: t('뼈', 'Bones'),
        circulation: t('혈관', 'Vessels'),
        chest: t('심폐', 'Cardiopulmonary'),
        state: t('전신 해부', 'Anatomy'),
      },
      modes: { body: t('전신', 'Body'), legs: t('하체', 'Legs'), joint: t('관절 확대', 'Joint') },
      tabs: {
        power: t('파워', 'Power'),
        work: t('일', 'Work'),
        file: t('평지 보정', 'Calibrate'),
        test: t('검증', 'Validation'),
      },
      method: {
        group: t('보정 전', 'Group'),
        full: t('전체 차이 적용', 'Full difference'),
        learned: t('학습한 비율', 'Learned'),
      },
      studies: {
        local: t('경사로 · 현지 평균 사용', 'Ramp · local reference'),
        direct: t('경사로 · 현지 경사 기록 없이', 'Ramp · no local ramp records'),
        treadmill: t('트레드밀 · 사람과 경사 제외', 'Treadmill · person and grade held out'),
      },
      gain: t('생성', 'Generation'),
      loss: t('흡수', 'Absorption'),
      net: t('순일', 'Net'),
      speed: t('속도', 'Speed'),
      degree: t('경사', 'Slope'),
      level: t('평지', 'Level'),
      down: t('내리막', 'Downhill'),
      up: t('오르막', 'Uphill'),
      chart: t(
        '그래프에서 보행 시점 선택. 좌우 방향키로 이동',
        'Select a phase on the plot or use left and right arrows',
      ),
      help: t(
        '드래그나 방향키로 회전, 휠 또는 + − 키로 확대·축소, 0으로 복원',
        'Drag or use arrows to orbit, wheel or + − to zoom, 0 to reset',
      ),
    };
  }
  function stage(t, c) {
    return `<section class="ys-view">
     <nav class="ys-views" aria-label="${t('카메라와 해부 레이어', 'Camera and anatomy layer')}">${bar('view', c.modes)}${select('layer', t('신체 레이어', 'Body layer'), c.layers)}</nav>
     <div id="ys-stage" tabindex="0" role="group" aria-label="${c.help}">
       <svg id="ys-floor" aria-hidden="true"></svg>
       <div id="ys-mesh" aria-hidden="true"></div>
       <span id="ys-split-line" hidden></span>
       <svg id="ys-guide" aria-hidden="true" fill="none"></svg>
       <div id="ys-read"><span id="ys-badge"></span><strong id="ys-headline"></strong></div>
       <div id="ys-tools">${tool('labels', t('관절 표시', 'Joint markers'), 'pin', true)}${tool('trail', t('관절 궤적', 'Joint path'), 'chart', true)}${tool('out', t('축소', 'Zoom out'), 'remove')}${tool('in', t('확대', 'Zoom in'), 'add')}${tool('reset', t('시점 복원', 'Reset camera'), 'reset')}</div>
       ${[1, 2, 3].map((i) => `<button type="button" class="ys-pin" id="ys-pin${i}" hidden><span></span><b></b></button>`).join('')}
       <div class="jp-caption"><span id="ys-support"></span><span id="ys-rate"></span></div>
     </div>
     <div class="ys-bottom">
       <label id="ys-divider" hidden>${t('근육', 'Muscles')}${range('split', t('해부 경계', 'Layer divider'), 0, 100, 1)}${t('뼈', 'Bones')}</label>
       <div class="jp-pairs">${c.joints.map((name, j) => `<button type="button" data-jp-joint="${j}"><small>${name}</small><strong></strong><span><i></i></span></button>`).join('')}</div>
       <div class="ys-player">
         ${tool('play', t('재생', 'Play'), 'play')}
         <div class="jp-timeline">${range('time', t('오른발 보행 주기, %', 'Right stride phase, %'), 0, 100, 0.1)}
          <span><i>0</i><i>25</i><i>50</i><i>75</i><i>100%</i></span></div>
         <output id="ys-seconds" for="ys-time"></output>
         ${select('pace', t('재생 배속', 'Playback speed'), { slow: '0.1×', quarter: '0.25×', half: '0.5×', full: '1×' })}
       </div>
       <div class="ys-between ys-small jp-under"><span>${t('오른쪽 다리 한 주기', 'One right stride')}</span><span id="ys-stride"></span></div>
     </div>
   </section>`;
  }
  function tune(t, c) {
    const slider = (k, label, a, b, step) =>
      `<label><span>${label}</span>${range(k, label, a, b, step)}<output for="ys-${k}" id="ys-${k}-value"></output></label>`;
    return `<section class="jp-tune" id="ys-tune">
      <div class="ys-between"><strong id="ys-cohort"></strong>
       <div class="jp-units">${bar('scale', { norm: 'W/kg', absolute: 'W' })}</div>
      </div>
      <div id="ys-presets" class="jp-presets">
       ${[-10, 0, 10].map((d, i) => `<button type="button" data-jp-slope="${d}"><svg aria-hidden="true" width="19" height="16" viewBox="0 0 20 16" fill="none"><path d="M1 ${8 + d * 0.5} L19 ${8 - d * 0.5}V14H1Z" fill="currentColor" opacity=".2"/><path d="M1 ${8 + d * 0.5} L19 ${8 - d * 0.5}" stroke="currentColor" stroke-width="1.8"/></svg>${[c.down, c.level, c.up][i]}</button>`).join('')}
      </div>
      <div class="jp-slider" id="ys-walk-inputs">
        ${slider('slope', c.degree, -10, 10, 0.1)}
        ${slider('speed', c.speed, 0.8, 1.2, 0.01)}
      </div>
      <div class="jp-slider" id="ys-mass-row" hidden>${slider('mass', t('가정 체중', 'Mass'), 25, 250, 0.5)}</div>
      <div id="ys-apply" class="jp-apply" hidden>
       <div class="jp-tabs">${bar('method', c.method)}</div>
       <div class="ys-between"><span id="ys-coeff"></span>
       ${button('return', t('평균 보행으로', 'Back to population'))}</div>
      </div>
    </section>`;
  }
  function chart(id, label) {
    return `<div id="ys-${id}" class="jp-plot" tabindex="0" role="slider" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"></div>`;
  }
  function power(t, c) {
    return `<section id="ys-power" class="jp-section">
      <div class="jp-title">
       <div><span id="ys-kind"></span><h3 id="ys-current"></h3></div>
       <div><span id="ys-relative"></span><b id="ys-diff"></b></div>
      </div>
      <div class="jp-toolrow">
       <div class="jp-tabs">${bar('curve', { power: t('파워', 'Power'), angle: t('관절각', 'Angle'), moment: t('모멘트', 'Moment') })}</div>
       ${button('band', t('개인차', 'Spread'), t('개인차', 'Spread'), 'aria-pressed="true"')}
       ${button('observed', t('실측 평균 겹치기', 'Show lab mean'), t('실측 평균', 'Lab mean'), 'hidden aria-pressed="false"')}
       <span id="ys-units"></span>
      </div>
      <div class="jp-frame"><div class="jp-legend" id="ys-legend"></div>${chart('chart', c.chart)}</div>
      <div class="jp-peaks">${[t('최대 생성', 'Peak generation'), t('최대 흡수', 'Peak absorption')].map((v, i) => `<button type="button" data-jp-peak="${i}"><span>${v}<small></small></span><strong></strong></button>`).join('')}</div>
      <p id="ys-meaning"></p><p class="ys-small" id="ys-observed-mean" hidden></p>
    </section>`;
  }
  function work(t, c) {
    return `<section id="ys-work" class="jp-section" hidden>
      <div class="ys-between"><h3>${t('한 주기 동안 한 일', 'Work per stride')}</h3><span id="ys-work-units"></span></div>
      <div class="jp-bars">
       <div><span></span><span>${c.loss}</span><span>${c.gain}</span><span>${c.net}</span></div>
       ${c.joints.map((v, j) => `<button type="button" data-jp-work="${j}"><b>${v}</b><span><i></i><em></em></span><span><i></i><em></em></span><strong></strong></button>`).join('')}
      </div>
      <div class="ys-between"><span id="ys-cumulative"></span><strong id="ys-balance"></strong></div>
      <div class="jp-frame"><div class="jp-legend" id="ys-work-key"></div>${chart('work-plot', c.chart)}</div>
      <p id="ys-work-time"></p>
      <p>${t('생성과 흡수는 각각 양수로 적습니다. 두 값의 차이가 순일입니다. 관절의 기계적 일은 하루 소비 열량에 더하지 않습니다.', 'Generation and absorption are positive magnitudes. Their difference gives net work. Joint work stays separate from metabolic energy.')}</p>
    </section>`;
  }
  function file(t) {
    return `<section class="jp-section" id="ys-file" hidden>
      <div class="jp-sample">
       <h3>${t('평지 기록으로 경사로 예측', 'Predict a ramp from level walking')}</h3>
       <p>${t('다른 연구의 19명이 평지를 걸은 평균 기록으로 시작합니다. 경사로에서 측정한 평균은 나중에 겹쳐 볼 수 있습니다.', 'Try the mean level trial from 19 people in the second lab. You can overlay their measured ramp mean afterwards.')}</p>
       <div class="jp-tabs">${button('example', t('19명 평균으로 예측', 'Try 19-person mean'))}${button('example-save', t('예시 CSV', 'Example CSV'))}</div>
      </div>
      <div class="ys-between"><h3>${t('내 평지 기록', 'My level trial')}</h3>
       ${button('erase', t('기록 지우기', 'Clear trial'), t('기록 지우기', 'Clear trial'), 'disabled')}
      </div>
      <p id="ys-record"></p>
      <label class="ys-between">${t('측정 조건', 'Measurement')}${select('protocol', t('평지 측정 조건', 'Level trial condition'), { 'belt-1': t('트레드밀', 'Treadmill') + ' · 1.0 m/s', 'belt-0.8': t('트레드밀', 'Treadmill') + ' · 0.8 m/s', 'belt-1.2': t('트레드밀', 'Treadmill') + ' · 1.2 m/s', ramp: t('실내 평지 · 보통 걸음', 'Overground · normal') })}</label>
      <div class="jp-tabs">${button('choose', t('CSV 불러오기', 'Load CSV'))}${button('template', t('빈 양식 받기', 'Blank template'))}</div>
      <input id="ys-upload" type="file" accept=".csv,text/csv" hidden>
      <p id="ys-failure" role="alert" hidden></p>
      <p id="ys-require"></p>
      <code>phase_pct,hip_w_kg,knee_w_kg,ankle_w_kg</code>
      <p>${t('신상 정보가 없는 한쪽 다리의 평지 한 주기, 체중당 관절 파워가 필요합니다. 가속도와 휴대폰 걸음 수로는 이 보정을 할 수 없습니다.', 'Use a de-identified single-leg stride with signed joint power per kilogram. Accelerometer data and phone step counts cannot provide this calibration.')}</p>
      <p class="ys-small">${t('파일은 이 창에서만 읽습니다. 닫으면 지워집니다. 모델 다운로드에는 공개 평균과 계수만 들어갑니다.', 'A file stays in this dialog and clears on close. The model download contains public summaries and coefficients only.')}</p>
      <div class="jp-tabs">${button('model', t('모델 JSON', 'Model JSON'))}${button('result', t('현재 파워 CSV', 'Power CSV'))}</div>
    </section>`;
  }
  function study(t, c) {
    return `<section class="jp-section" id="ys-test" hidden>
     <h3>${t('새 사람에게도 맞을까?', 'How well did it transfer?')}</h3>
     ${select('study', t('검증 조건', 'Validation design'), c.studies)}
     <div class="jp-compare"><div><span>${t('보정 전', 'Group')}</span><b id="ys-before"></b></div><div><span>${t('학습 보정', 'Learned')}</span><b id="ys-after"></b></div><div><span>${t('개선 인원', 'Improved')}</span><b id="ys-count"></b></div></div>
     <p id="ys-delta"></p><p id="ys-design"></p>
     <details class="jp-details"><summary>${t('단순 보정과 최대값 오차', 'Full transfer and peak errors')}</summary><p id="ys-further"></p></details>
     <div class="ys-between">
      <strong>${t('시점별 평균 절대오차', 'Phase MAE')} · W/kg</strong>
      <div class="jp-tabs" id="ys-test-filters">
       ${select('test-speed', c.speed, { s0: '0.8 m/s', s1: '1.0 m/s', s2: '1.2 m/s' })}
       ${select('test-angle', c.degree, { down: c.down, up: c.up })}
       ${select('test-joint', t('관절', 'Joint'), c.joints)}
      </div>
     </div>
     <div class="jp-frame"><div class="jp-legend" id="ys-test-key"></div>${chart('test-plot', t('오차 곡선에서 시점 선택', 'Select a phase on the error graph'))}</div>
     <p id="ys-test-status"></p>
     <p class="ys-small">${t('시점만 3D와 함께 이동합니다. 그래프의 경사와 속도는 검증 조건에서 고릅니다. 이 자료만으로 개인의 부상 위험을 추정할 수 없습니다.', 'Only phase is synchronized with the body. The graph uses the study settings. These data cannot estimate personal injury risk.')}</p>
   </section>`;
  }
  function markup({ t }) {
    const c = words(t);
    return `<div id="ys-shell" class="jp-lab">${stage(t, c)}
     <section class="ys-side">
      <nav class="ys-nav" aria-label="${t('관절 파워 분석', 'Joint power analysis')}">${bar('tab', c.tabs)}</nav>
      <div class="ys-board">
       ${tune(t, c)}${power(t, c)}${work(t, c)}${file(t)}${study(t, c)}
       <div role="note" class="ys-foot jp-foot">
        <p>${t('다리 움직임은 10명의 보행 자료를 전신에 맞춘 예시입니다. 상체와 호흡은 시각화용입니다.', 'Leg motion adapts ten people’s gait data to the body. Trunk, arms and breathing are illustrative.')}</p>
        <p>Reznick et al. 2021 · Baetens et al. 2026 · CC0</p>${S.WorldView.research(t, 'jointPower')}
       </div>
      </div>
     </section>
   </div>`;
  }
  S.JointPowerView = Object.freeze({ words, markup });
})(globalThis.HWMStudio);
