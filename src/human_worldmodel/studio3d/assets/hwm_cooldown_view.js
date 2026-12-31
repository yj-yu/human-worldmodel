/* Static instrument panel. Local numerical inputs are never interpolated
 * into markup. All values derived from a prompt are validated first. */
(function (S) {
  'use strict';
  const M = S.CooldownModel,
    A = S.CooldownData,
    P = S.CooldownPlot;
  const { icon } = S.WorldView,
    { show, signed, percent } = P;
  const btn = (id, name, html = name, attr = '') =>
    `<button type="button" id="ys-${id}" aria-label="${name}" title="${name}" ${attr}>${html}</button>`;
  const glyph = (id, name, path, attr) => btn(id, name, icon(path, 17), attr);
  function menu(id, name, labels) {
    return `<select id="ys-${id}" aria-label="${name}" title="${name}">${Object.entries(labels)
      .map(([k, v]) => `<option value="${k}">${v}</option>`)
      .join('')}</select>`;
  }
  function choices(group, labels) {
    return Object.entries(labels)
      .map(([k, label]) => `<button type="button" data-cd-${group}="${k}">${label}</button>`)
      .join('');
  }
  function range(id, name, min, max, step = 1) {
    return `<input id="ys-${id}" type="range" aria-label="${name}" min="${min}" max="${max}" step="${step}">`;
  }
  function words(t) {
    return {
      tabs: {
        setup: t('보행 설정', 'Walk'),
        input: t('관측 보정', 'Update'),
        replay: t('실측 재생', 'Replay'),
        score: t('검증 결과', 'Evidence'),
      },
      layer: {
        body: t('전신', 'Body'),
        cuff: t('커프', 'Cuff'),
        section: t('단면', 'Slice'),
        pads: t('전극', 'Pads'),
        chest: t('흉곽', 'Chest'),
        stride: t('발걸음', 'Step'),
      },
      skin: {
        kit: t('검사복', 'Test kit'),
        state: t('투시', 'Layers'),
        muscle: t('근육', 'Muscle'),
        circulation: t('순환', 'Circulation'),
        skeleton: t('골격', 'Skeleton'),
      },
      models: {
        update: t('회귀 · 맥박', 'Ridge · pulse'),
        netUpdate: t('AI · 신경망 평균', 'AI · ensemble'),
        context: t('회귀 · 단계 이력', 'Ridge · stage history'),
      },
      band: {
        fixed: t('고정 폭', 'Fixed width'),
        group: t('첫 변화별', 'By first change'),
        scaled: t('국소 오차 비례', 'Scaled to error'),
      },
      joint: {
        marginal: t('각 90%', '90% each'),
        bonferroni: t('각 95%', '95% each'),
        constant: t('공동 · 고정 척도', 'Paired · fixed'),
        scaled: t('공동 · 가변 척도', 'Paired · scaled'),
      },
      side: { '-1': t('오른팔', 'Right arm'), 1: t('왼팔', 'Left arm') },
      fields: {
        R: t('앉은 맥박', 'Seated pulse'),
        E: t('운동 말기 맥박', 'Late exercise pulse'),
        P: t('말기 수축기압', 'Late systolic'),
        F: t('50초 맥박', 'Pulse at 50 s'),
        Q: t('50초 수축기압', 'Systolic at 50 s'),
        Y: t('110초 맥박', 'Pulse at 110 s'),
        Z: t('110초 수축기압', 'Systolic at 110 s'),
        CVDWHR: t('준비 맥박', 'Warm-up pulse'),
        CVDS1HR: t('1단계 맥박', 'Stage 1 pulse'),
        RIDAGEYR: t('나이', 'Age'),
        CVDVOMAX: t('검사 전 체력', 'Pretest fitness'),
      },
      focus: {
        all: t('전체 단면', 'All'),
        artery: t('위팔동맥', 'Artery'),
        vein: t('위팔정맥', 'Vein'),
        bone: t('위팔뼈', 'Humerus'),
        biceps: t('위팔두갈래근 긴갈래', 'Biceps · long head'),
      },
      path: {
        body: t('기본 몸', 'Simulator'),
        before: t('첫 예측', 'Initial'),
        after: t('50초 보정', 'Updated'),
      },
      stage: [
        t('준비', 'Warm-up'),
        t('경사 1단계', 'Grade 1'),
        t('경사 2단계', 'Grade 2'),
        t('평지 회복', 'Recovery'),
      ],
      signals: { hr: t('맥박', 'Pulse'), sbp: t('수축기 혈압', 'Systolic pressure') },
      unit: { hr: 'bpm', sbp: 'mmHg' },
      phases: { 0: t('말기', 'End'), 50: '+50 s', 110: '+110 s' },
      facts: {
        body: t('커프와 심장을 눌러 안쪽을 살펴보세요.', 'Select the cuff or heart to look inside.'),
        cuff: t('부풀음은 측정 시점 표시용입니다.', 'Inflation marks the timing of a reading.'),
        section: t('혈관 외곽과 둘레는 아틀라스 기준입니다.', 'Outlines and circumference use the atlas.'),
        pads: t(
          '가슴과 복부의 전극이 호흡을 따라 움직입니다.',
          'Four contacts follow the chest and abdomen.',
        ),
        chest: t(
          '혈류는 유지하고 맥박에 따라 박출량을 계산합니다.',
          'Stroke volume uses simulated flow divided by pulse.',
        ),
        stride: t('벨트와 밑창은 같은 경사면에서 움직입니다.', 'Belt and soles share an incline.'),
      },
      study: {
        hr: t('맥박 오차', 'Pulse error'),
        sbp: t('수축기압 오차', 'Pressure error'),
        ranges: t('예측 범위', 'Pulse ranges'),
        joint: t('두 신호 함께', 'Both signals'),
        group: t('조건별 오차', 'Subgroups'),
      },
    };
  }
  function field(t, c, k) {
    const unit = ['P', 'Q', 'Z'].includes(k)
      ? 'mmHg'
      : k === 'RIDAGEYR'
        ? t('세', 'yr')
        : k === 'CVDVOMAX'
          ? 'mL/kg/min'
          : 'bpm';
    const [a, b] = M.limits[k];
    return `<label><span>${c.fields[k]}</span><span><input type="number" inputmode="decimal" autocomplete="off" id="ys-val-${k}" min="${a}" max="${b}" step="any" placeholder="—" aria-label="${c.fields[k]} (${unit})" data-cd-reading="${k}"><small>${unit}</small></span></label>`;
  }
  function fields(t, c, keys) {
    return `<div class="cd-fields">${keys.map((k) => field(t, c, k)).join('')}</div>`;
  }
  function scene(t, c) {
    return `<section class="ys-view">
  <nav class="ys-views" aria-label="${t('공간 탐색', 'Explore the body')}">${choices('layer', c.layer)}</nav>
  <div id="ys-stage" tabindex="0" role="group" aria-label="${t('드래그 또는 방향키로 회전, +와 −로 확대와 축소, 0으로 복원', 'Drag or press arrows to orbit, plus or minus to zoom, zero to reset')}">
    <svg id="ys-floor" aria-hidden="true"></svg>
    <div id="ys-mesh" aria-hidden="true"></div><div id="ys-sac" aria-hidden="true" hidden></div>
    <svg id="ys-guide" aria-hidden="true" fill="none"></svg>
    <div id="ys-read"><span id="ys-badge"></span><strong id="ys-bpm"></strong></div>
    <div id="ys-tools">${menu('skin', t('전신 레이어', 'Body layer'), c.skin)}${menu('side', t('측정 팔', 'Cuff side'), c.side)}
      ${glyph('labels', t('구조 표시', 'Show labels'), 'pin', 'aria-pressed="true"')}${glyph('out', t('축소', 'Zoom out'), 'remove')}${glyph('in', t('확대', 'Zoom in'), 'add')}${glyph('reset', t('시점 복원', 'Reset view'), 'reset')}</div>
    ${[1, 2].map((i) => `<button type="button" id="ys-pin${i}" class="ys-pin" hidden><span></span><b></b></button>`).join('')}
    <span id="ys-scale" hidden></span>
    <div class="cd-cuff" id="ys-cuff" hidden><i></i><span></span></div>
  </div>
  <div class="ys-bottom">
   <div id="ys-slice" hidden>
     <div class="ys-between">${menu('focus', t('해부 구조물', 'Structure'), c.focus)}<span id="ys-area"></span></div>
     <div class="cd-sliders">
       <label>${t('높이', 'Level')}${range('height', t('팔꿈치 위 높이, mm', 'Millimetres above elbow'), 44, 84, 10)}<output id="ys-level" for="ys-height"></output></label>
       <label>${t('분리', 'Separate')}${range('gap', t('레이어 분리', 'Separate layers'), 0, 100)}<output id="ys-gap-val" for="ys-gap"></output></label>
     </div>
     <p class="ys-small">${t('팔꿈치 기준 · 색과 질감은 모식도입니다. 실제 혈관 내경이나 커프 압력은 추정하지 않습니다.', 'Measured above the elbow. Textures are illustrative. No lumen or cuff pressure estimate.')}</p>
   </div>
   <div class="ys-between ys-caption"><span id="ys-hint"></span><span id="ys-effort"></span></div>
   <div id="ys-live">
     <div><div class="ys-between"><span>${t('박동 간격', 'Beat timing')}</span><b>5 s</b></div><svg id="ys-beats" viewBox="0 0 190 18" preserveAspectRatio="none" aria-hidden="true"></svg></div>
     <div><span id="ys-pressure-name"></span><b id="ys-pressure"></b></div>
     <div><span>${t('1회 박출량', 'Per beat')}</span><b id="ys-stroke"></b></div>
     <div><span>${t('호흡수', 'Breathing')}</span><b id="ys-air"></b></div>
   </div>
   <div class="ys-player">
     ${glyph('play', t('재생', 'Play'), 'play', 'aria-pressed="false"')}
     <div class="ys-clock">${range('time', t('회복 시작 기준 초', 'Seconds relative to recovery'), 0, 110, 0.1)}<span id="ys-ticks"></span></div>
     <output id="ys-seconds" for="ys-time"></output>
     ${menu('speed', t('재생 속도', 'Playback speed'), { '.25': '¼×', '.5': '½×', 1: '1×', 2: '2×', 5: '5×', 10: '10×' })}
   </div>
   <div class="ys-between cd-jump">
    <div>${choices('span', { recovery: t('회복', 'Recovery'), full: t('검사 전체', 'Full test') })}</div>
    <div>${choices('time', c.phases)}</div>
   </div>
  </div>
 </section>`;
  }
  function options(t, ids) {
    return Object.fromEntries(ids.map((id) => [id, t('검사', 'Test') + ' ' + id]));
  }
  function source(t, c) {
    const example = t(
      '회복 보행 AI 맥박 68 151 132 혈압 162 158',
      'Cooldown AI pulse 68 151 132 SBP 162 158',
    );
    return `<section id="ys-setup" class="ys-section">
   <div class="ys-between"><div><span class="ys-kicker" id="ys-source"></span>
     <h3 id="ys-heading">${t('속도를 낮춘 뒤 110초', '110 s after slowing down')}</h3></div>
     ${menu(
       'protocol',
       t('걷기 검사', 'Walking test'),
       options(
         t,
         A.protocols.map((v, i) => i + 1),
       ),
     )}</div>
   <div id="ys-protocol-row" class="cd-work"></div>
   <div class="ys-row cd-actions">
     ${btn('profile', t('현재 몸에서', 'Use profile'))}
     ${btn('day', t('내 하루', 'From day'))}
     ${btn('example', t('관측 예시', 'Try readings'))}
   </div>
   <div class="ys-sentence"><input type="text" maxlength="520" id="ys-command" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="${t('회복 보행 문장', 'Cooldown prompt')}" placeholder="${example}">${glyph('submit', t('계산', 'Compute'), 'right')}</div>
   <p class="ys-small">${t('맥박은 앉았을 때, 운동 말기, +50초 순서입니다. 혈압은 말기와 +50초 수축기압만 씁니다.', 'Enter seated, late exercise and +50 s pulse, then late and +50 s systolic pressure.')}</p>
  </section>
  <section id="ys-input" class="ys-section" hidden>
    <div class="ys-between"><h3>${t('관측값으로 다시 계산', 'Update with readings')}</h3>
     <div class="ys-row">${btn('demo', t('예시 채우기', 'Example'))}${btn('restore', t('되돌리기', 'Revert'))}</div>
    </div>
    <fieldset class="cd-set"><legend>${t('첫 예측에 쓸 값', 'First forecast')}</legend>
     ${fields(t, c, ['R', 'E', 'P'])}
     <details id="ys-more"><summary>${t('이력 모델용 값', 'Inputs for the history model')}</summary>
      ${fields(t, c, ['CVDWHR', 'CVDS1HR', 'RIDAGEYR', 'CVDVOMAX'])}
      <p class="ys-small">${t('기본값은 몸 프로필과 모의 검사에서 가져옵니다. 이력 모델의 +110초 보정에만 추가로 쓰입니다.', 'Defaults use the profile and simulation. Extra inputs enter only the +110 s history update.')}</p>
     </details>
    </fieldset>
    <fieldset class="cd-set"><legend>+50 s · ${t('보정용, 선택', 'Optional update')}</legend>
     ${fields(t, c, ['F', 'Q'])}
    </fieldset>
    <div class="ys-row cd-actions">${btn('first', t('처음 값만', 'Initial only'))}${btn('revise', t('50초 보정 적용', 'Use +50 s readings'), undefined, 'class="cd-primary"')}</div>
    <p class="ys-small">${t('수축기압은 선택 사항입니다. 말기 값이 있어야 혈압을 예측할 수 있습니다. 수치를 바꿔도 운동량과 호흡은 유지됩니다.', 'Systolic pressure is optional. Enter a late value for a pressure forecast. Workload and breathing stay fixed.')}</p>
  </section>
  <section id="ys-replay" class="ys-section" hidden>
    <div class="ys-between"><div><span class="ys-kicker">NHANES · 2003–04</span><h3 id="ys-group"></h3></div>${menu('group-id', t('공개 검사 집단', 'Published group'), options(t, Object.keys(A.groups)))}</div>
    <div id="ys-group-row" class="cd-work"></div>
    <div class="ys-row cd-actions">${choices('open', { 0: t('첫 예측', 'Initial'), 1: t('50초 열기', 'Show +50 s'), 2: t('110초 열기', 'Show +110 s') })}</div>
    <p class="ys-small">${t('계획된 부하와 기록이 맞는 818명을 6개 집단으로 묶었습니다. 각 사람의 예측을 먼저 구하고 평균했습니다. 3D 동작과 중간 곡선은 모식도입니다.', 'Six groups cover 818 matching tests. We averaged forecasts after predicting each person. Motion and connecting curves are illustrative.')}</p>
  </section>`;
  }
  function output(t, c) {
    return `<section id="ys-output">
    <div class="ys-between"><h3 id="ys-target">${t('110초 예측', 'At +110 s')}</h3>${menu('model', t('맥박 보정 방식', 'Pulse model'), c.models)}</div>
    <div class="cd-results">${['hr', 'sbp']
      .map(
        (k) => `<button data-cd-signal="${k}" type="button">
      <span>${c.signals[k]} <em>${c.unit[k]}</em></span><strong id="ys-value-${k}"></strong><small id="ys-span-${k}"></small></button>`,
      )
      .join('')}</div>
    <p class="ys-small" id="ys-seed"></p>
    <details id="ys-support" hidden></details>
    <div class="ys-chart">
      <div class="ys-between"><div class="ys-key cd-legend" id="ys-key"></div><span id="ys-current"></span></div>
      <svg id="ys-plot" viewBox="0 0 540 182" role="img" aria-label="${t('회복 곡선. 아래 시간 막대로 이동할 수도 있습니다.', 'Recovery curves. Use the time slider to seek.')}"></svg>
      <div class="cd-trace">${choices('path', c.path)}</div>
      <p id="ys-path-info" class="ys-small"></p>
    </div>
    <div id="ys-points"></div>
    <p id="ys-risk" class="ys-callout" hidden></p>
    <div id="ys-bands">
     <div class="ys-between"><label id="ys-single">${t('맥박 범위', 'Pulse range')} ${menu('band', t('맥박 범위 계산법', 'Pulse range rule'), c.band)}</label><span id="ys-method"></span><span id="ys-cover"></span></div>
     <p id="ys-conditional" class="ys-small"></p>
     <details id="ys-both" hidden><summary>${t('맥박과 혈압을 함께 맞힐 범위', 'Joint pulse and pressure range')}</summary>
       <div class="ys-between"><label>${t('규칙', 'Rule')} ${menu('joint', t('동시 범위 규칙', 'Joint rule'), c.joint)}</label>${btn('marginal', t('기본값으로', 'Default'))}</div>
       <p id="ys-pair-none" hidden>${t('공동 범위를 보려면 위에서 고정 폭을 선택하거나 규칙을 바꾸세요.', 'To see both ranges, return to fixed width or choose a joint rule.')}</p><div id="ys-rectangle"></div>
     </details>
    </div>
    <p id="ys-model-note" class="ys-small"></p>
   </section>`;
  }
  function markup({ t }) {
    const c = words(t);
    return `<div id="ys-shell" class="cd-lab">${scene(t, c)}
  <section class="ys-side">
   <nav class="ys-nav" aria-label="${t('회복 설정과 검증', 'Controls and results')}">${choices('tab', c.tabs)}</nav>
   <div class="ys-board">
    <p id="ys-dirty" role="status" hidden></p><p id="ys-alert" role="alert" hidden></p>
    ${source(t, c)}
    <section id="ys-score" class="ys-section" hidden>
     <div class="ys-between"><h3>NHANES · 2003–04</h3>${menu('study', t('검증 항목', 'Evidence'), c.study)}</div>
     <div id="ys-report"></div>
    </section>
    ${output(t, c)}
    <section id="ys-check" class="ys-section" hidden>
      <h3>+110 s · ${t('결과 대조', 'Check outcome')}</h3>
      ${fields(t, c, ['Y', 'Z'])}
      <div class="ys-between">${btn('reveal', t('예측과 대조', 'Compare'))}${btn('hide', t('결과 지우기', 'Clear outcomes'))}</div>
      <p>${t('결과는 오차 계산에만 씁니다. 이전 예측이나 3D 움직임에 영향을 주지 않습니다.', 'Outcomes are for scoring only. They leave forecasts and motion unchanged.')}</p>
    </section>
    <section class="ys-section" id="ys-run">
      <div class="ys-between"><h3>${t('계속 걷기와 멈추기', 'Walk on or stop')}</h3>
        ${btn('apply', t('하루에서 비교', 'Compare in day'), icon('fork', 15) + t('하루에서 비교', 'Compare in day'), 'data-w="cooldown-apply"')}
      </div>
      <p class="ys-small">${t('하루 일정을 10분 검사로 교체합니다. 두 갈래는 마지막 2분만 다릅니다. 부하만 옮기며 되돌릴 수 있습니다.', 'Replace the day with a ten-minute test. Only the final two minutes differ. Transfers workload only. Undo restores the day.')}</p>
    </section>
    <div class="ys-foot">
      <div class="ys-row">${btn('get', t('모델 저장', 'Save model'), icon('cloud', 15) + t('모델 JSON', 'Model JSON'))}${btn('csv', t('관측과 예측 저장', 'Export readings and forecasts'), icon('data', 14) + ' CSV')}${S.WorldView.research(t, 'cooldown')}</div>
      <p>${t('연구 시뮬레이션입니다. 진단이나 운동 처방에 쓰지 마세요. 이 창에서 입력한 수치는 닫으면 지워집니다. CSV에는 50초와 110초 입력값이 포함됩니다.', 'For research, not diagnosis or exercise prescriptions. Panel readings clear on close. CSV includes entered +50 s and +110 s values.')}</p>
    </div>
   </div>
  </section>
 </div>`;
  }
  function table(headers, rows) {
    return `<table class="ys-table cd-table"><thead><tr>${headers.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(([name, ...cells]) => `<tr><th scope="row">${name}</th>${cells.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  function band(v) {
    return v ? v.map((x) => show(x)).join(' – ') : '—';
  }
  function stages(t, c, ctx) {
    return ctx.protocol.speeds
      .map(
        (speed, i) => `<button type="button" data-cd-window="${i}"><span>${c.stage[i]}</span>
  <b>${show(speed, 2)} <small>km/h</small></b><span>${[2, 3, 3, 2][i]}${t('분', ' min')} · ${ctx.protocol.grades[i]}%</span></button>`,
      )
      .join('');
  }
  function records(t, c, state, bands, k) {
    const pulse = k === 'hr',
      row = state.row,
      first = state.early[k],
      a = state.before[k],
      b = state.after?.[k];
    if (!first)
      return `<p>${t('말기 혈압을 입력해야 혈압 예측이 나옵니다.', 'A late cuff value is needed for this forecast.')}</p>`;
    const read = row[pulse ? 'F' : 'Q'],
      observed = state.answer?.[pulse ? 'Y' : 'Z'];
    const group = !!state.group;
    const top = [c.unit[k], '+50 s', '+110 s'];
    const rows = [];
    const add = (label, u, v, d = 1) => rows.push([label, show(u, d), show(v, d)]);
    add(t('첫 예측', 'Initial'), first.value, a.value);
    if (b && b !== a) add(t('갱신', 'Updated'), null, b.value);
    if (b || state.answer) add(group ? t('실측 평균', 'Group mean') : t('입력', 'Entered'), read, observed);
    if (group) {
      if (read != null || observed != null)
        add(t('첫 MAE', 'Initial MAE'), read != null ? first.mae : null, observed != null ? a.mae : null, 2);
      if (b && observed != null) add(t('갱신 MAE', 'Updated MAE'), null, b.mae, 2);
    } else {
      if (read != null || observed != null)
        rows.push([t('첫 오차', 'Initial error'), signed(first.value - read), signed(a.value - observed)]);
      if (b && b !== a && observed != null)
        rows.push([t('갱신 오차', 'Updated error'), '—', signed(b.value - observed)]);
      rows.push([t('첫 범위', 'Initial range'), band(bands.early[k]), band(bands.before[k])]);
      if (b && b !== a) rows.push([t('갱신 범위', 'New range'), '—', band(bands.after[k])]);
    }
    const title = group
      ? t('집단 평균과 개인별 오차', 'Means and individual errors')
      : t('시점별 예측과 관측값', 'Estimates and readings');
    const caption = group
      ? t(
          'MAE는 각 사람의 절대오차를 평균한 값입니다. 집단 평균의 차이로 계산하지 않습니다.',
          'MAE averages absolute errors over individuals. The two group means can be much closer.',
        )
      : t(
          '오차는 예측에서 입력을 뺀 값입니다. 세로선은 해당 시점의 예측 범위입니다.',
          'Signed error is forecast minus entered value. Vertical bars show the ranges at +110 s.',
        );
    const changed = observed != null && b && b !== a;
    let note = '';
    if (changed) {
      const improvement = group ? a.mae - b.mae : Math.abs(a.value - observed) - Math.abs(b.value - observed);
      const term = group ? t('개인별 평균절대오차', 'Individual MAE') : t('절대오차', 'Absolute error');
      note = `<strong class="cd-error" data-loss="${improvement < 0}">${term} ${signed(-improvement, 2)} ${c.unit[k]}</strong>`;
    }
    return `<div class="ys-between"><h3>${title}</h3>${note}</div>${table(top, rows)}<p class="ys-small">${caption}</p>`;
  }
  function coverage(t, state, bands, method, signal, joint) {
    if (!bands) return {};
    const p = state.after?.[signal] ?? state.before[signal];
    if (!p) return {};
    const hr = signal === 'hr';
    const pair = joint ?? (method === 'fixed' ? 'marginal' : null);
    const act = M.modes.includes(p.key);
    if (bands.joint && pair && pair !== 'marginal') {
      return {
        covered: percent(bands.joint.coverage),
        text: t(
          '두 신호가 모두 범위 안에 든 비율입니다.',
          'Fraction with both outcomes inside their ranges.',
        ),
      };
    }
    const score = act ? A.scores.ranges[p.key][method] : A.scores[hr ? 'pulse' : 'cuff'][p.key];
    const covered = percent(score.coverage);
    let text = t('검증 포함률', 'Test coverage') + ' ' + score.covered + '/' + score.n;
    if (act) {
      const group = M.stratum(state.row),
        sub = score.groups[group];
      const name =
        group === 'rise'
          ? t('첫 맥박 상승', 'Initial rise')
          : group === 'small'
            ? t('0–14 bpm 감소', 'Drop below 15 bpm')
            : t('15 bpm 이상 감소', 'Drop of 15+ bpm');
      text += ' · ' + name + ' ' + sub.covered + '/' + sub.n + ' (' + percent(sub.coverage) + ')';
    }
    return { covered, text };
  }
  function jointResult(t, state, bands) {
    const score = bands.joint,
      a = state.answer;
    if (!score) return '';
    let obs = t(
      '결과 두 개를 입력하면 주황색 점으로 표시합니다.',
      'Enter both outcomes to plot an amber marker.',
    );
    if (a?.Y != null && a?.Z != null) {
      const hit = (v, [lo, hi]) => v >= lo && v <= hi;
      const p = hit(a.Y, bands.after.hr),
        s = hit(a.Z, bands.after.sbp);
      obs =
        p && s
          ? t('두 결과 모두 범위 안에 있습니다.', 'Both outcomes are inside.')
          : p
            ? t('혈압이 범위를 벗어납니다.', 'Pressure falls outside.')
            : s
              ? t('맥박이 범위를 벗어납니다.', 'Pulse falls outside.')
              : t('둘 다 범위를 벗어납니다.', 'Both outcomes are outside.');
    }
    return `<div class="cd-joint">${P.rectangle(t, state, bands)}<div><span class="ys-kicker">${t('함께 포함', 'Both covered')}</span><b>${score.covered} / ${score.n}</b><strong>${percent(score.coverage)}</strong>
   <p>${t('평균 면적', 'Mean area')} ${show(score.area, 0)} bpm × mmHg</p></div></div><p>${t('중심은 갱신된 예측이며 가로가 맥박, 세로가 수축기압입니다.', 'The center is the updated forecast. Pulse runs horizontally, pressure vertically.')} ${obs}</p>`;
  }

  function comparison(t, c, state, k) {
    if (state.group) return null;
    const p = state.after?.[k] ?? state.before[k];
    if (!p) return null;
    const d = M.support(p.key, state.row);
    const test = A.scores.support[p.key];
    const rare = t('드문 조합', 'Unusual combination');
    const other = t('나머지 조합', 'Other combinations');
    const label = d.unusual ? rare : t('학습 거리 기준 이내', 'Within training cutoff');
    const now = d.unusual ? test.tail : test.usual;
    const info = (name, z) => [name, z.n, show(z.mae, 2), percent(z.coverage)];
    const intro = t(
      '학습 표본 중심에서 얼마나 떨어진 입력인지 봅니다. 값 사이의 상관관계를 고려한 거리의 제곱이 학습 표본의 95백분위보다 크면 드문 조합으로 표시합니다.',
      'Distance from the training center accounts for correlations between inputs. We flag squared distances above the 95th percentile in training.',
    );
    const note = t(
      '고정 폭 범위를 쓴 2003–04년 결과입니다. 같은 자료의 오차를 본 뒤 정한 탐색 기준입니다. 개인의 정확도나 건강 위험을 판정할 수 없습니다.',
      'Uses fixed ranges in 2003–04. This exploratory rule followed a review of errors on these data. It cannot assess individual accuracy or health risk.',
    );
    const stat = now.n >= 20 ? ' · MAE ' + show(now.mae, 2) + ' ' + c.unit[k] : '';
    const html = `<summary>${c.signals[k]} · ${label}${stat}</summary>
 <p>${intro}</p><div class="cd-distance"><div><span style="width:${Math.min(100, (50 * d.distance) / d.cut).toFixed(2)}%"></span></div>
 <span>${t('현재 거리²', 'Current d²')} ${show(d.distance, 2)}</span><span>${t('기준', 'Cutoff')} ${show(d.cut, 2)}</span></div>
 ${table([c.unit[k], 'n', 'MAE', t('포함률', 'Coverage')], [info(rare, test.tail), info(other, test.usual)])}
 <p>${note}</p>`;
    return { html, unusual: d.unusual };
  }
  function report(t, c, k, model) {
    const all = A.scores;
    const explain = t(
      '자료를 이미 살펴본 뒤 진행한 시기별 비교입니다. 검사 참여 조건을 충족한 18–49세입니다.',
      'Temporal comparison on previously examined data from eligible adults aged 18–49.',
    );
    const intro = `<p>${explain} ${t('1999–2000년 학습, 2001–02년 범위 보정, 2003–04년 평가.', 'Trained in 1999–2000, ranges calibrated in 2001–02 and evaluated in 2003–04.')}</p>`;
    const coverage = t('포함률', 'Coverage');
    if (k === 'joint') {
      const rows = Object.entries(c.joint).map(([id, label]) => {
        const s = all.joint[id];
        return [label, s.covered, percent(s.coverage), show(s.area, 0)];
      });
      return (
        intro +
        `<h3>${t('맥박과 수축기압이 모두 범위 안에 든 사람', 'People with both outcomes in range')} · 1,120</h3>` +
        table([t('범위', 'Method'), t('명', 'n'), coverage, t('면적', 'Area')], rows) +
        `<p class="ys-callout">${t('각각 90%를 목표로 잡으면 두 값이 모두 들어온 비율은 80.1%였습니다. 각각 95%로 넓히면 102명을 더 포함했지만 평균 면적이 53% 늘었습니다.', 'Two nominal 90% ranges covered both signals 80.1% of the time. Two 95% ranges included 102 more people at the cost of a 53% larger mean area.')}</p><p>${t('세 번의 맥박으로 맥박을, 맥박과 혈압으로 수축기압을 갱신했습니다. 면적은 두 범위 폭의 곱입니다. 네 방법 모두 90%에 미치지 못했습니다.', 'Three-pulse ridge with both signals for pressure. Area multiplies the spans in bpm and mmHg. No rule reached 90% joint coverage.')}</p>`
      );
    }
    if (k === 'ranges') {
      const rows = Object.entries(c.band).map(([id, label]) => {
        const s = all.ranges[model][id];
        return [label, show(s.score, 2), show(s.width), percent(s.coverage), s.groups.rise.covered + '/25'];
      });
      return (
        intro +
        `<h3>${c.models[model]} · 1,177</h3>` +
        table([t('규칙', 'Rule'), t('점수', 'Score'), t('폭', 'Span'), coverage, t('상승', 'Rise')], rows) +
        `<p>${t('점수는 범위 폭에 범위를 벗어난 거리의 20배를 더한 값입니다. 작을수록 좋습니다. 상승은 +50초 맥박이 운동 말기보다 높은 25명입니다.', 'Score is width plus 20 times the distance outside in bpm. Lower is better. Rise covers the 25 with pulse higher at +50 s than late in exercise.')}</p>
      <p class="ys-callout">${t('맥박 세 번을 쓴 회귀에서 가변 폭의 평균 점수는 0.84 bpm 낮았지만 포함된 사람 수도 6명 줄었습니다. 이 분석은 같은 평가 자료의 오차를 본 뒤 계획했습니다.', 'With three-pulse ridge, scaled width lowered mean score by 0.84 bpm but included six fewer people. This analysis was planned after seeing errors on this evaluation set.')}</p>`
      );
    }
    if (k === 'group') {
      const names = {
        rising: t('첫 변화 ↑', 'Initial rise'),
        dropSmall: t('0–14 감소', 'Drop 0–14'),
        dropLarge: t('15 이상 감소', 'Drop ≥15'),
        endLow: t('말기 <140', 'End <140'),
        endMid: t('말기 140–159', 'End 140–159'),
        endHigh: t('말기 ≥160', 'End ≥160'),
        age18to34: t('18–34세', '18–34 yr'),
        age35to49: t('35–49세', '35–49 yr'),
        female: t('여성', 'Female'),
        male: t('남성', 'Male'),
      };
      return (
        intro +
        `<h3>${t('세 맥박 회귀 · 고정 폭', 'Three-pulse ridge · fixed width')}</h3>` +
        table(
          [t('구분', 'Group'), 'n', 'MAE', coverage],
          Object.entries(names).map(([key, name]) => {
            const s = all.groups[key];
            return [name, s.n, show(s.mae, 2), percent(s.coverage)];
          }),
        ) +
        `<p class="ys-callout">${t('처음에 맥박이 오른 25명 중 10명은 범위를 벗어났습니다. 표본이 작아 추정이 불안정합니다.', '10 of 25 people with an initial pulse rise were outside. The small sample adds uncertainty.')}</p><p>${t('첫 변화는 운동 말기와 +50초의 차이입니다. 구분 기준끼리 중복되므로 인원 수를 합산하지 않습니다.', 'First change compares late exercise with +50 s. Categories overlap across classifications.')}</p>`
      );
    }
    const pulse = k === 'hr';
    const title = pulse
      ? t('맥박 · 1,177명', 'Pulse · 1,177 people')
      : t('수축기압 · 1,120명', 'Systolic · 1,120 people');
    const metrics = pulse ? all.pulse : all.cuff;
    const legend = pulse
      ? {
          body: t('몸 시뮬레이션', 'Body model'),
          warm: t('준비 맥박 반영', 'Warm-up adjusted'),
          decay: t('지수 감소', 'Exponential'),
          initial: t('첫 회귀', 'First ridge'),
          netInitial: t('첫 AI', 'First neural'),
          offsetF: t('50초 맥박 − 18', '50 s pulse − 18'),
          update: t('맥박 3회', 'Three pulses'),
          netUpdate: t('맥박 3회 · AI', '3 pulses · AI'),
          context: t('단계 이력 포함', 'Stage history'),
        }
      : {
          holdP: t('말기값 유지', 'Hold end'),
          pressureInitial: t('말기 혈압', 'End pressure'),
          holdQ: t('50초 값 유지', 'Hold 50 s'),
          pressurePulse: t('말기 혈압과 맥박', 'End BP + pulse'),
          pressureUpdate: t('혈압 2회', 'Two cuff values'),
          pressureBoth: t('혈압과 맥박', 'BP and pulse'),
        };
    const rows = Object.entries(legend).map(([id, label]) => {
      const r = metrics[id];
      return [label, show(r.mae, 2), signed(r.bias, 2), show(r.p90, 1)];
    });
    const pairs = pulse
      ? {
          'update-initial': t('50초 보정 − 처음', 'Updated − initial'),
          'netUpdate-update': t('맥박 3회 · AI − 회귀', 'Three pulses · AI − ridge'),
          'context-update': t('이력 회귀 − 맥박 3회', 'History − three pulses'),
        }
      : {
          'pressureUpdate-pressureInitial': t('혈압 2회 − 말기만', 'Two pressures − end only'),
          'pressureBoth-pressureUpdate': t('맥박 포함 − 혈압 2회', 'Adding pulse − two pressures'),
        };
    const summary = pulse
      ? t(
          '50초 맥박을 반영하면 754명에서 오차가 줄었고 423명에서는 커졌습니다. 이력 모델에는 추가 기록이 필요합니다.',
          'Adding +50 s pulse reduced error for 754 people and increased it for 423. The history model needs extra inputs.',
        )
      : t(
          '맥박이 수축기압 예측에 도움이 됐습니다. 반대로 혈압을 추가한 맥박 예측의 차이는 −0.003 bpm으로 작았습니다.',
          'Pulse helped predict systolic pressure. Adding cuff readings to the pulse forecast changed MAE by only −0.003 bpm.',
        );
    return (
      intro +
      `<h3>${title} · +110 s</h3>` +
      table([c.unit[k], 'MAE', t('편향', 'Bias'), 'P90'], rows) +
      `<p>${t('MAE는 평균절대오차, 편향은 예측에서 관측을 뺀 값의 평균, P90은 절대오차의 90백분위입니다. 모델마다 쓴 기록이 다릅니다.', 'MAE averages absolute errors. Bias averages forecast minus observation. P90 is the 90th percentile of absolute error. Inputs differ across rows.')}</p>
 <p class="ys-callout">${summary}</p>
 <div class="ys-interval">${Object.entries(pairs)
   .map(([id, label]) => {
     const s = all.pairs[id];
     return `<p>${label}<br><b>${signed(s.difference, 2)} [${s.interval.map((x) => signed(x, 2)).join(', ')}] ${c.unit[k]}</b> · ${s.win} ${t('명 개선', 'improved')}</p>`;
   })
   .join(
     '',
   )}<small>${t('MAE 차이와 사람 단위 쌍 재표본 95% 구간. 음수이면 앞 방법의 오차가 작습니다.', 'MAE difference and paired 95% bootstrap interval. Negative favors the first method.')}</small></div>`
    );
  }
  S.CooldownView = Object.freeze({
    words,
    markup,
    stages,
    band,
    records,
    comparison,
    coverage,
    jointResult,
    report,
  });
})(globalThis.HWMStudio);
