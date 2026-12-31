/* One local control surface for the load experiment, late observations,
 * held-out group replays and the paired participant-level scores. */
(function (S) {
  'use strict';
  const D = S.ExerciseStepData,
    M = S.ExerciseStepModel,
    R = S.ExerciseStepRun,
    P = S.ExerciseStepPlot;
  const { icon } = S.WorldView;
  const btn = (id, name, html = name, attr = '') =>
    `<button id="ys-${id}" type="button" aria-label="${name}" title="${name}" ${attr}>${html}</button>`;
  const item = (k, name) => `<option value="${k}">${name}</option>`;
  const menu = (id, name, rows) =>
    `<select id="ys-${id}" aria-label="${name}" title="${name}">${Object.entries(rows)
      .map(([k, v]) => item(k, v))
      .join('')}</select>`;
  const choice = (k, words) =>
    Object.entries(words)
      .map(([key, label]) => `<button type="button" data-ys-${k}="${key}">${label}</button>`)
      .join('');
  const number = (id, label, lo, hi, step = 'any') =>
    `<input id="ys-${id}" type="number" inputmode="decimal" autocomplete="off" min="${lo}" max="${hi}" step="${step}" aria-label="${label}" required>`;
  const range = (id, label, lo, hi, step = 1) =>
    `<input id="ys-${id}" type="range" min="${lo}" max="${hi}" step="${step}" aria-label="${label}">`;
  const title = (n, s) => `<h3><small>${n}</small> ${s}</h3>`;
  const scale = (x, j) => x * (j < 2 ? 1000 : 1);
  const error = (v, j) => (Number.isFinite(v) ? scale(v, j).toFixed(j < 2 ? 1 : 2) : '—');
  const gap = (v, j) =>
    !Number.isFinite(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + error(Math.abs(v), j);
  function words(t) {
    return {
      layers: {
        body: t('전신', 'Rider'),
        mask: t('마스크', 'Mask'),
        meter: t('유량계', 'Meter'),
        chest: t('흉곽', 'Chest'),
        sac: t('폐포', 'Air sacs'),
        leg: t('다리', 'Legs'),
      },
      layerInfo: {
        body: t('마스크와 폐를 눌러 내부를 봅니다.', 'Select the mask or lungs to look closer.'),
        mask: t('화살표는 공기의 방향을 나타냅니다.', 'Arrows show the direction of airflow.'),
        meter: t('날개 회전은 흐름을 보여 주는 모식도입니다.', 'Rotor speed is illustrative.'),
        chest: t('1회 호흡량으로 폐의 부피 변화를 그립니다.', 'Tidal volume drives lung expansion.'),
        sac: t('모식도에서 혈구 이동은 박동과 동기화됩니다.', 'Illustrative cell movement follows the beat.'),
        leg: t(
          '관절각은 기준 자세에서, 토크는 출력과 회전수에서 구합니다.',
          'Angles use a reference rider. Torque uses power and cadence.',
        ),
      },
      skins: {
        state: t('투시', 'Layers'),
        muscle: t('근육', 'Muscle'),
        skeleton: t('골격', 'Bone'),
        circulation: t('순환', 'Circulation'),
      },
      tabs: {
        plan: t('부하 실험', 'Power'),
        input: t('기록 보정', 'Readings'),
        replay: t('실측 재생', 'Replay'),
        score: t('예측 오차', 'Errors'),
      },
      models: {
        action: t('선형 · 부하 포함', 'Linear + power'),
        neural: t('신경망 · 부하 포함', 'Neural + power'),
        blind: t('선형 · 부하 숨김', 'No power input'),
        mean: t('직전 2분 평균', 'Two-minute mean'),
        hold: t('마지막 값 유지', 'Last reading'),
      },
      short: [
        t('산소', 'O₂'),
        t('이산화탄소', 'CO₂'),
        t('환기량', 'Air'),
        t('호흡수', 'Breaths'),
        t('심박수', 'Pulse'),
      ],
      name: [
        t('산소 섭취량', 'Oxygen uptake'),
        t('이산화탄소 배출량', 'CO₂ output'),
        t('분당 환기량', 'Minute ventilation'),
        t('호흡수', 'Breathing rate'),
        t('심박수', 'Heart rate'),
      ],
      tag: ['VO₂', 'VCO₂', 'VE', 'BF', 'HR'],
      unit: ['L/min', 'L/min', 'L/min', t('회/분', '/min'), 'bpm'],
      scoreUnit: ['mL/min', 'mL/min', 'L/min', t('회/분', '/min'), 'bpm'],
      channels: {
        oxygen: 'O₂',
        carbon: 'CO₂',
        ventilation: t('환기', 'Air'),
        breaths: t('호흡', 'Breaths'),
        pulse: t('심박', 'Pulse'),
      },
      studies: {
        minute: t('부하 증가 · 첫 1분', 'Rise · first min'),
        long: t('부하 증가 · 2분', 'Rise · both min'),
        second: t('측정 반영 · 둘째 1분', 'Update · second min'),
        steady: t('75 W 유지 · 2분', 'Hold 75 W · 2 min'),
        all: t('전체 · 다음 30초', 'All · next 30 s'),
        outside: t('걷기와 춤 · 30초', 'Walk or dance · 30 s'),
      },
      modelRows: {
        action: t('공동 선형', 'Joint linear'),
        neural: t('신경망 2개', 'Two neural nets'),
        stage: t('단계별 평균 변화', 'Mean stage change'),
        single: t('한 신호와 부하', 'One signal + power'),
        mechanical: t('역학 기반', 'Mechanical'),
        previous: t('다음 부하 숨김', 'Next watts hidden'),
        blind: t('모든 부하 숨김', 'All watts hidden'),
        hold: t('마지막 값 유지', 'Last reading'),
        mean: t('직전 2분 평균', 'Two-minute mean'),
        updated: t('실측 반영', 'After update'),
        updated_stage: t('단계 평균도 갱신', 'Updated stage mean'),
        initial: t('처음 예측', 'Initial forecast'),
      },
      sites: {
        lateral: t('옆걸음', 'Lateral walk'),
        walk: t('걷기와 탱고', 'Walk & tango'),
        treadmill: t('트레드밀', 'Treadmill'),
      },
      s: t('초', ' s'),
      trial: t('실측 집단 평균', 'Measured group means'),
      user: t('직접 입력', 'Manual input'),
    };
  }
  function scene(t, c) {
    const glyph = (key, name, path, attrs) => btn(key, name, icon(path, 17), attrs);
    return `<section class="ys-view" aria-label="${t('3D 운동과 호흡', '3D breathing rider')}">
     <div class="ys-views" role="group" aria-label="${t('관찰 위치', 'Viewpoint')}">${choice('layer', c.layers)}</div>
     <div id="ys-stage" tabindex="0" role="group" aria-label="${t('드래그나 방향키로 회전, +와 −로 확대 축소, 0으로 복원', 'Drag or use arrows to orbit, + and − to zoom, 0 to reset')}">
       <svg id="ys-floor" aria-hidden="true"></svg>
       <div id="ys-mesh" aria-hidden="true"></div><div id="ys-sac" aria-hidden="true" hidden></div>
       <svg id="ys-guide" aria-hidden="true" fill="none"></svg>
       <div id="ys-read"><span id="ys-badge"></span><strong id="ys-watt"></strong></div>
       <div id="ys-tools">${menu('skin', t('전신 레이어', 'Rider layer'), c.skins)}${glyph('labels', t('이름과 수치', 'Labels and values'), 'pin', 'aria-pressed="true"')}${glyph('out', t('축소', 'Zoom out'), 'remove')}${glyph('in', t('확대', 'Zoom in'), 'add')}${glyph('reset', t('시점 복원', 'Reset view'), 'reset')}</div>
       ${[1, 2].map((i) => `<button type="button" id="ys-pin${i}" class="ys-pin" hidden><span></span><b></b></button>`).join('')}
       <span id="ys-scale" hidden></span>
       <label id="ys-separate" hidden>${t('부품 간격', 'Spacing')}${range('gap', t('유량계 부품 간격', 'Flow meter spacing'), 0, 100, 1)}<output id="ys-gap-val" for="ys-gap"></output></label>
       <p id="ys-stop" hidden>${t('입력 범위나 기체 수지가 맞지 않아 이 구간은 재생할 수 없습니다.', 'The rates or gas balance are outside the display range for this interval.')}</p>
     </div>
     <div class="ys-bottom">
       <div class="ys-between ys-caption"><span id="ys-hint"></span><span id="ys-effort"></span></div>
       <div id="ys-live">
         <div class="ys-pressure"><div class="ys-between"><b id="ys-direction"></b><strong id="ys-flow"></strong></div><div class="ys-lumen"><i id="ys-air"></i></div></div>
         <div><span>${t('1회 호흡량', 'Tidal volume')}</span><b id="ys-depth"></b></div>
         <div><span>${t('호기 O₂', 'Expired O₂')}</span><b id="ys-fo"></b></div>
         <div><span>${t('호기 CO₂', 'Expired CO₂')}</span><b id="ys-fc"></b></div>
       </div>
       <div class="ys-player">
         ${glyph('play', t('재생', 'Play'), 'play', 'aria-pressed="false"')}
         <div class="ys-clock">${range('time', t('운동 경과 시간, 초', 'Elapsed cycling time, seconds'), 0, 120, 0.1)}<span><i>0</i><i>30</i><i>60</i><i>90</i><i>120${c.s}</i></span></div>
         <output for="ys-time" id="ys-seconds"></output>
         ${menu('speed', t('재생 속도', 'Speed'), { 0.25: '¼×', 0.5: '½×', 1: '1×', 2: '2×', 5: '5×' })}
       </div>
       <p class="ys-small">${t('동작은 30초 평균을 이어 그린 예시입니다. 호기 비율은 건조 기체 기준입니다.', 'Motion interpolates 30 s means. Exhaled fractions use dry gas.')}</p>
     </div>
   </section>`;
  }

  function compare(t, c) {
    return `<section id="ys-output">
    <div class="ys-between">
     <div class="ys-pair">${btn('a', 'A', 'A', 'aria-pressed="false"')}${btn('b', 'B', 'B', 'aria-pressed="true"')}</div>
     <b id="ys-window"></b>
    </div>
    <div class="ys-signalgrid" role="group" aria-label="${t('표시할 신호', 'Choose a signal')}">
      ${c.short
        .map(
          (
            name,
            j,
          ) => `<button type="button" style="--tone:${P.wave[j]}" data-ys-signal="${j}" title="${c.name[j]}"><span>${name}</span>
       <strong id="ys-value${j}"></strong><small>${c.unit[j]}</small><em id="ys-diff${j}"></em></button>`,
        )
        .join('')}
    </div>
    <div class="ys-between ys-note"><span id="ys-source"></span><span id="ys-vs"></span></div>
    <div class="ys-chart">
      <div class="ys-between"><h3 id="ys-ylabel"></h3><b id="ys-compare"></b></div>
      <svg viewBox="0 0 550 166" id="ys-plot" preserveAspectRatio="none" role="img"></svg>
      <div class="ys-key"><span id="ys-past"></span><span id="ys-old"></span><span id="ys-future"></span><span id="ys-seen"></span></div>
    </div>
    <div id="ys-measures" hidden></div>
    <details id="ys-table"><summary>${t('구간별 수치와 오차', 'Bin values and errors')}</summary><div id="ys-data"></div></details>
   </section>`;
  }
  function plan(t, c) {
    return `<section id="ys-plan" class="ys-section">
    <div class="ys-between ys-planhead">
      <div><span class="ys-kicker">${t('같은 사람 · 다른 부하', 'Same rider · two loads')}</span><h3 id="ys-heading"></h3></div>
      ${menu('model', t('30초 예측 모델', 'Half-minute forecast'), c.models)}
    </div>
    <div class="ys-knobs">
      <label>${t('앞선 2분', 'Before')}<span>${number('from', t('앞선 2분 출력 W', 'Previous power in W'), 75, 190, 1)} W</span></label>
      <label>${t('다음 2분', 'After')}<span>${number('to', t('다음 2분 출력 W', 'Planned power in W'), 75, 190, 1)} W</span></label>
      <label>${t('회전수', 'Cadence')}<span>${number('rpm', t('분당 회전수', 'Crank rpm'), 50, 110, 1)} rpm</span></label>
    </div>
    <div class="ys-between ys-work">${btn('hold', t('유지', 'Hold'))}${range('power', t('다음 2분 출력 W', 'Next two minutes in watts'), 75, 190)}
      ${btn('rise', t('부하 올리기', 'Increase load'), '+30 W')}</div>
    <p id="ys-warning" class="ys-note"></p>
   </section>`;
  }
  function form(t, c) {
    const input = (key, j, label) =>
      number(key + j, label + ' · ' + c.name[j] + ' ' + c.unit[j], ...R.limits[j]);
    const cells = (key, label) => c.tag.map((_, j) => `<td>${input(key, j, label)}</td>`).join('');
    const head = `<thead><tr><th>${t('끝', 'End')}</th>${c.tag.map((tag, i) => `<th scope="col" title="${c.name[i]}">${tag}</th>`).join('')}</tr></thead>`;
    return `<section id="ys-input" class="ys-section" hidden>
     <div class="ys-between">${title('01', t('직전 2분의 평균값', 'The preceding two minutes'))}
       <div class="ys-row">${btn('reload', t('입력 되돌리기', 'Undo edits'))}</div>
     </div>
     <p>${t('끝 시각이 30초 간격인 네 줄을 사용합니다. 기체와 환기량은 L/분, 호흡과 심박은 회/분입니다.', 'Supply four consecutive 30 s means. Use L/min for both gases and ventilation, rates per minute for breaths and pulse.')}</p>
     <table class="ys-fields">${head}<tbody>${[-90, -60, -30, 0].map((s, i) => `<tr><th scope="row">${s}</th>${cells('past' + i + '-', s + c.s)}</tr>`).join('')}</tbody></table>
     <div class="ys-row ys-save">
       <span id="ys-input-power"></span>
       ${btn('manual', t('네 구간 적용', 'Use four rows'))}
     </div>
     <div class="ys-between">${title('02', t('새 관측으로 갱신', 'Update with a reading'))}${btn('undo', t('한 구간 취소', 'Undo last'))}</div>
     <p id="ys-update-hint"></p>
     <table class="ys-fields" id="ys-entry">${head}<tbody><tr><th id="ys-when" scope="row"></th>${cells('new-', t('새 30초 평균', 'New 30 s mean'))}</tr></tbody></table>
     <div class="ys-between">${btn('sample', t('직전 값 복사', 'Copy last row'))}${btn('append', t('30초 반영', 'Admit 30 s'), icon('add', 15) + t('30초 반영', 'Admit 30 s'))}</div>
     <p class="ys-small">${t('직접 입력한 값은 이 창 안에서만 사용합니다. 닫으면 지워지며, CSV로 내보낼 때는 포함됩니다.', 'Typed values stay here until close. CSV exports include them.')}</p>
   </section>`;
  }
  function replay(t, c) {
    return `<section id="ys-replay" class="ys-section" hidden>
    <div class="ys-between"><div>
     <span class="ys-kicker">BRNO · BUT CGM</span>
     <h3 id="ys-group"></h3>
    </div>${menu('stage-model', t('비교할 예측법', 'Group predictor'), { action: t('공동 선형', 'Joint linear'), stage: t('단계별 평균', 'Stage mean') })}</div>
    <div class="ys-starts">${choice('load', Object.fromEntries([75, 100, 130, 160, 190].map((w) => [w, w === 75 ? '75 W' : D.context.stages[w].from + '→' + w])))}</div>
    <div class="ys-observe">${choice('reveal', { 0: t('처음 예측', 'Initial'), 2: t('60초 실측 반영', 'Update at 60 s'), 4: t('120초 결과', 'Reveal 120 s') })}</div>
    <p id="ys-trialhelp"></p>
   </section>`;
  }

  function evidence(t, c) {
    return `<section id="ys-score" class="ys-section" hidden>
    <div class="ys-between">${menu('study', t('비교 구간', 'Evaluation endpoint'), c.studies)}${menu('outcome', t('비교할 신호', 'Outcome'), c.channels)}</div>
    <div id="ys-report"></div>
    <details><summary>${t('학습과 검증 방법', 'How the study works')}</summary>
     <p>${t('브르노 BUT CGM의 초기 검사 54건에서 33,840행을 점검했습니다. 분석 가능한 46명의 앞선 2분과 부하 계획으로 30초씩 다음 값을 계산합니다. 보류한 사람의 기록 전체를 학습에서 뺀 5분할 비교입니다.', 'We checked 33,840 rows from 54 initial BUT CGM tests. We predicted 30 s at a time from the previous two minutes and a load plan. Each of 46 eligible riders was held out entirely in five-fold evaluation.')}</p>
     <p>${t('개인별 절대오차를 먼저 평균한 뒤 사람마다 같은 가중치를 줬습니다. 95% 구간은 예측을 고정하고 사람을 10,000번 재표집해 구했습니다. 재학습에 따른 불확실성은 빠져 있습니다.', 'Each person has one vote after averaging absolute errors within person. The 95% intervals resample people 10,000 times with predictions fixed. They omit refitting uncertainty.')}</p>
     <p>${t('부하 계획을 포함한 신경망 두 개는 25→24→12→5 구조로 학습했습니다. 첫 1분 산소 오차가 선형보다 커서 비교용으로 둡니다. 선형과 단계별 평균의 차이 및 60초 갱신은 후속 탐색 분석입니다.', 'Two 25→24→12→5 networks had larger first-minute oxygen errors than the linear update. They remain available to compare. Tests of stage averages and 60 s updates are exploratory follow-ups.')}</p>
     <p>${t('기계적 산소 반응은 1 W당 10.8 mL/분과 45초 시정수를 쓰고 직전 2분의 평균 차이만큼 조정합니다. 단계 평균은 훈련 참가자의 같은 단계 변화량을 각자 앞선 2분의 평균에 더합니다.', 'The mechanical oxygen model uses 10.8 mL/min per W and a 45 s time constant, offset by the mean error over the preceding two minutes. The stage model adds the training group’s mean change at the same stage to the rider’s own baseline.')}</p>
     <p>${t('다른 자전거 검사와 일상에서의 효과, 부하를 달리했을 때 한 개인의 실제 차이는 확인하지 못했습니다.', 'Effects in a new cycling test, in daily life and for the same individual at another load remain unknown.')}</p>
    </details>
    <p class="ys-small">Šaclová et al. · BUT CGM 1.0.0 · PhysioNet · 10.13026/hv8f-3w60<br>Biancardi et al. · Torres et al. · REDATA · Mendeley Data · CC BY 4.0 · ${t('집계 및 재분석', 'Aggregated and reanalysed')}</p>
   </section>`;
  }

  function markup({ t }) {
    const c = words(t);
    return `<div id="ys-shell">
     ${scene(t, c)}
     <section class="ys-side">
       <nav class="ys-nav" aria-label="${t('부하 실험 도구', 'Exercise tools')}">${choice('tab', c.tabs)}</nav>
       <div class="ys-board">
        <p id="ys-alert" role="alert" hidden></p>
        ${plan(t, c)}${form(t, c)}${replay(t, c)}${evidence(t, c)}
        ${compare(t, c)}
        <section class="ys-section" id="ys-origin">
         <div class="ys-between"><h3>${t('어디서 시작할까요?', 'Starting state')}</h3>
           <div class="ys-row">${btn('profile', t('현재 프로필', 'My profile'))}${btn('day', t('일정에서', 'From day'))}${btn('enter', t('직접 입력', 'Manual'))}</div>
         </div>
         <p id="ys-history"></p>
         <label id="ys-ratio-box">${t('초기 CO₂/O₂ 가정', 'Starting CO₂/O₂ ratio')}${range('ratio', t('이산화탄소 배출량과 산소 섭취량 비율', 'Initial respiratory exchange ratio'), 0.6, 1.4, 0.01)}<output id="ys-ratio-val" for="ys-ratio"></output></label>
         <div class="ys-sentence"><input type="text" autocomplete="off" spellcheck="false" id="ys-command" maxlength="160" aria-label="${t('부하 변화 문장', 'Power instruction')}" placeholder="${t('운동 반응 100W에서 130W로 75rpm', 'Exercise step 100W to 130W at 75rpm')}">${btn('submit', t('적용', 'Run'), icon('right', 17))}</div>
        </section>
        <div class="ys-foot">
         <div class="ys-between">
           ${btn('model-file', t('공유 모델 받기', 'Get model'), icon('cloud', 15) + t('모델 JSON', 'Model JSON'))}
           ${btn('csv', t('수치 저장', 'Export values'), icon('data', 14) + ' CSV')}
           ${S.WorldView.btn('cycle-breath', t('단계별 호흡 보정', 'Stage breathing study'), t('단계별 호흡', 'Stage breathing') + icon('more', 14))}
           ${S.WorldView.research(t, 'exercise-step')}
         </div>
         <p>${t('연구용 시뮬레이션입니다. 진단이나 운동 처방에 쓰지 마세요. 이 창에서 바꾼 값은 하루 일정에 저장되지 않습니다.', 'Research simulation only. Do not use for diagnosis or exercise prescriptions. These controls leave your schedule unchanged.')}</p>
        </div>
       </div>
     </section>
   </div>`;
  }
  function table(head, rows) {
    return `<table class="ys-table"><thead><tr>${head.map((x) => `<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${rows.map(([name, ...fields]) => `<tr><th scope="row">${name}</th>${fields.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  function records(t, c, result, mode, j) {
    const { a, b, left, trial, observed, revised } = P.plan(result, mode);
    const old = revised ? t('처음', 'Initial') : trial ? t('예측', 'Forecast') : 'A';
    const present = revised ? t('갱신', 'Update') : trial ? '—' : 'B';
    const first = left.map((r, i) => [String((i - 3) * 30), '—', '—', P.fmt(r[j], j), '—']);
    const after = b.map((r, i) => [
      String((i + 1) * 30),
      P.fmt(a[i][j], j),
      trial && !revised ? '—' : P.fmt(r[j], j),
      P.fmt(observed[i]?.[j], j),
      P.sign(r[j] - observed[i]?.[j], j),
    ]);
    return (
      table(
        [
          t('끝(초)', 'End (s)'),
          old,
          present,
          trial ? t('실측', 'Measured') : t('입력', 'Input'),
          t('오차', 'Error'),
        ],
        [...first, ...after],
      ) +
      `<p class="ys-small">${c.name[j]} · ${c.unit[j]} · ${t('오차는 관측값을 받기 전의 예측에서 관측값을 뺀 값입니다.', 'Error is the forecast issued before the observation minus its value.')}</p>`
    );
  }

  function report(t, c, k, j) {
    const ch = M.channels[j],
      unit = c.scoreUnit[j],
      name = c.name[j];
    const fmt = (x) => error(x, j);
    if (k === 'outside') {
      const rows = Object.entries(D.outside).map(([key, r]) => [
        c.sites[key],
        String(r.n),
        String(r.count),
        fmt(r.signals[ch].hold.mae),
        fmt(r.signals[ch].joint.mae),
      ]);
      return `<h3>${name} · ${unit}</h3>
       <p>${t('부하와 심박을 모른 채 다음 30초를 예측했습니다.', 'The models predict the next 30 s without power or pulse.')}</p>
       ${table([t('자료', 'Study'), t('코드', 'Codes'), t('구간', 'Bins'), t('유지', 'Hold'), t('공동 선형', 'Joint')], rows)}
       <p class="ys-callout">${t('세 자료 모두 산소 오차는 마지막 측정값을 유지할 때 더 작았습니다. 이 자전거 모델을 보행에 자동 적용하지 않습니다.', 'Holding the last reading gave a smaller oxygen error in all three releases. The cycling update stays off during walking.')}</p>
       <p>${t('숫자는 개인 코드별 평균절대오차의 평균입니다. 자료마다 같은 사람이 중복될 수 있습니다.', 'Values are mean absolute errors averaged by participant code. People may overlap between releases.')}</p>`;
    }
    const second = k === 'second',
      r = second ? D.context.second : D.cycling[k],
      minute = k === 'minute';
    const extra = minute ? D.context.first.signals[ch] : {};
    const rows = { ...extra, ...r.signals[ch] };
    const order = second
      ? ['action', 'updated', 'updated_stage']
      : ['action', 'stage', 'single', 'neural', 'previous', 'blind', 'mechanical', 'hold', 'mean'];
    const one = order.filter((x) => rows[x]);
    const limit = Math.max(...one.map((x) => rows[x].mae)) || 1;
    const main = second ? 'updated' : 'action';
    const metrics = table(
      [t('예측법', 'Method'), t('절대오차', 'MAE'), t('편향', 'Bias')],
      one.map((x) => [
        `<div class="ys-method"><span>${c.modelRows[second && x === 'action' ? 'initial' : x]}</span><i style="--fill:${(rows[x].mae / limit) * 100}%;--stroke:${main === x ? '#63e3d1' : '#ffb980'}"></i></div>`,
        fmt(rows[x].mae),
        gap(rows[x].bias, j),
      ]),
    );
    const interpret = second
      ? t(
          '첫 1분만 관측한 뒤 다음 1분을 다시 예측했습니다. 산소 오차는 처음 예측보다 작았고, 단계 평균을 함께 갱신하면 두 방법의 우열은 불확실합니다.',
          'We admitted the first minute and reissued the second. Oxygen error fell relative to the original forecast. The difference from updating the stage mean is uncertain.',
        )
      : k === 'steady'
        ? t(
            '75 W로 유지한 3~5분에는 직전 2분 평균이 공동 선형 모델보다 산소 오차가 작았습니다.',
            'In minutes 3–5 at 75 W, averaging the previous two minutes gave lower oxygen error than joint regression.',
          )
        : minute
          ? t(
              '산소는 역학 기반 모델보다 정확했지만 같은 단계의 평균 변화와 비교하면 개선이 뚜렷하지 않았습니다.',
              'Oxygen error was lower than with the mechanical model. An advantage over the mean change at the same stage was unclear.',
            )
          : t(
              '한 가지 자전거 검사에서 사람을 나눠 평가했습니다.',
              'Riders were held out within a single cycling protocol.',
            );
    const pairs = second
      ? [
          ['updated-action', c.modelRows.initial],
          ['updated-updated_stage', c.modelRows.updated_stage],
        ]
      : minute
        ? [
            ['action-mechanical', c.modelRows.mechanical],
            ['action-stage', c.modelRows.stage],
            ['action-single', c.modelRows.single],
          ]
        : [['action-mechanical', c.modelRows.mechanical]];
    const differences =
      j === 0
        ? pairs
            .map(([key, other]) => {
              const pair = { ...(minute ? D.context.first.pairs : {}), ...r.pairs }[key];
              return `<p>${c.modelRows[main]} − ${other}<br><b>${gap(pair.delta, j)} [${pair.interval.map((v) => gap(v, j)).join(', ')}]</b> · ${pair.lower}/${r.n} ${t('개선', 'improved')}</p>`;
            })
            .join('')
        : '';
    return `<div class="ys-between"><h3>${name} · ${unit}</h3><span>${r.n}${t('명', ' riders')} · ${r.count}${t('회', ' starts')}</span></div>
    ${metrics}<p>${t('개인별 평균절대오차와 편향입니다. 작은 절대오차가 더 정확합니다.', 'Mean absolute error and signed bias, averaged by person. Smaller MAE is better.')}</p>
    <p class="ys-callout">${interpret}</p>
    ${differences ? `<div class="ys-interval">${differences}<small>${t('오차 차이 [95% 구간] · 음수이면 왼쪽 방법이 더 정확합니다.', 'Error difference [95% interval]. Negative favours the first method.')}</small></div>` : ''}`;
  }
  S.ExerciseStepView = Object.freeze({ markup, words, records, report, table, error });
})(globalThis.HWMStudio);
