/* Bilingual controls. The external results always retain their original
 * participants and loads, separate from the editable illustration. */
(function (S) {
  'use strict';
  const M = S.CycleBreathModel,
    F = S.CycleBreathData,
    V = S.WorldView;
  const { icon } = V;
  function labels(t) {
    return {
      sites: {
        bag: t('녹스빌 · 가스백 + K5', 'Knoxville · bag + K5'),
        toronto: t('토론토 · 직립', 'Toronto · upright'),
        brno: t('브르노 · 개발군', 'Brno · development'),
        breath: t('녹스빌 · K5 호흡별', 'Knoxville · K5 breaths'),
        mixing: t('녹스빌 · K5 혼합실', 'Knoxville · K5 chamber'),
      },
      metrics: {
        frequency: t('호흡수', 'Breaths'),
        ventilation: t('분당 환기량', 'Ventilation'),
        oxygen: t('산소 섭취량', 'O₂ uptake'),
        tidal: t('일회 호흡량', 'Tidal volume'),
      },
      unit: { frequency: t('회/분', '/min'), ventilation: 'L/min', oxygen: 'L/min', tidal: 'L' },
      names: {
        personal: t('학습 모델 + 기록', 'Learned + reading'),
        anchored_world: t('전신 모델 + 기록', 'World + reading'),
        shared: t('학습 모델', 'Learned'),
        world: t('전신 모델', 'World'),
        full: t('학습 모델 + 차이 전부', 'Learned + full offset'),
        hold: t('이전 기록 유지', 'Last reading'),
      },
      layers: {
        body: t('전신', 'Rider'),
        chest: t('흉곽', 'Chest'),
        sac: t('폐포', 'Air sacs'),
        vessel: t('모세혈관', 'Capillary'),
        leg: t('다리', 'Legs'),
      },
      skin: {
        state: t('투시', 'Layers'),
        muscle: t('근육', 'Muscle'),
        skeleton: t('골격', 'Bone'),
        circulation: t('혈관', 'Vessels'),
        surface: t('피부', 'Skin'),
      },
      tabs: {
        ride: t('시뮬레이션', 'Ride'),
        record: t('기록 보정', 'Calibrate'),
        test: t('실측 비교', 'Evidence'),
      },
    };
  }
  const order = ['frequency', 'ventilation', 'oxygen', 'tidal'];
  const fixed = (k, v) =>
    Number.isFinite(v) ? v.toFixed(['ventilation', 'frequency'].includes(k) ? 1 : 2) : '—';
  const options = (words, keys = Object.keys(words)) =>
    keys.map((k) => `<option value="${k}">${words[k]}</option>`).join('');
  const selector = (key, name, words, keys) =>
    `<select id="cb-${key}" aria-label="${name}">${options(words, keys)}</select>`;
  const button = (key, name, text = name, attr = '') =>
    `<button type="button" id="cb-${key}" title="${name}" aria-label="${name}" ${attr}>${text}</button>`;
  const number = (key, name, min, max, step = 'any') =>
    `<input type="number" id="cb-${key}" autocomplete="off" aria-label="${name}" min="${min}" max="${max}" inputmode="decimal" step="${step}" required>`;
  function stage(t, C) {
    const controls = [
      ['in', t('확대', 'Zoom in'), 'add'],
      ['out', t('축소', 'Zoom out'), 'remove'],
      ['home', t('시점 복원', 'Reset view'), 'reset'],
      ['labels', t('표시선', 'Labels'), 'pin'],
    ];
    return `<section class="cb-stage">
     <div class="cb-views" role="group" aria-label="${t('인체 레이어', 'Body layers')}">${S.CycleBreathScene.modes.map((k, i) => button('mode-' + k, C.layers[k], icon(['human', 'lungs', 'lens', 'vessels', 'biceps'][i], 16) + C.layers[k], `data-layer="${k}" aria-pressed="${i === 0}"`)).join('')}</div>
     <div id="cb-surface" tabindex="0" role="group" aria-label="${t('3D 보기. 드래그하거나 화살표 키로 돌리세요.', '3D view. Drag or use arrow keys to rotate.')}">
       <svg id="cb-floor" aria-hidden="true"></svg>
       <div id="cb-body"></div><div id="cb-micro" hidden></div>
       <svg id="cb-guides" aria-hidden="true"></svg>
       <div class="cb-camera">${controls.map(([k, n, i]) => button(k, n, icon(i, 15), k === 'labels' ? 'aria-pressed="true"' : '')).join('')}</div>
       <div id="cb-stamp"><b id="cb-load"></b><span id="cb-source"></span></div>
       ${[0, 1].map((i) => `<button type="button" id="cb-pin${i}" class="cb-pin" hidden><span></span><b></b></button>`).join('')}
       <span id="cb-scale" hidden></span>
       <div id="cb-skin-box">${selector('skin', t('전신 레이어', 'Rider layer'), C.skin)}</div>
       <div id="cb-note" hidden></div>
     </div>
     <div class="cb-watch">
       <div class="cb-monitor"><span id="cb-motion"></span><b id="cb-vol"></b><span id="cb-flow"></span><span class="cb-heart">${icon('pulse', 16)}<b id="cb-heart"></b> bpm</span></div>
       <div class="cb-player">
        ${button('play', t('재생', 'Play'), icon('play', 17))}
        <input type="range" id="cb-time" min="0" max="30" step=".001" aria-label="${t('재생 시각 (초)', 'Playback time in seconds')}">
        <span id="cb-sec"></span>
        ${selector('speed', t('재생 속도', 'Playback speed'), { 0.1: '0.1×', 0.25: '¼×', 0.5: '½×', 1: '1×' }, ['0.1', '0.25', '0.5', '1'])}
       </div>
       <div class="cb-stage-end"><div class="cb-toggle">${button('low', t('이전 단계 보기', 'Show earlier stage'), '', 'aria-pressed="false"')}${button('high', t('다음 단계 보기', 'Show higher stage'), '', 'aria-pressed="true"')}</div><span id="cb-hint"></span></div>
     </div>
   </section>`;
  }
  function setup(t, C) {
    return `<header class="cb-controls">
     <div class="cb-control-row">
       ${selector('site', t('연구 예시', 'Example study'), C.sites, M.sites)}
       ${selector('arm', t('호흡 계산법', 'Breathing estimator'), C.names, M.arms)}
     </div>
     <div class="cb-readings">${order.map((k) => `<div data-out="${k}"><span>${C.metrics[k]}</span><div><b id="cb-val-${k}">—</b> <small>${C.unit[k]}</small></div></div>`).join('')}</div>
     <div class="cb-pre"><span id="cb-example"></span> <span id="cb-risk"></span></div>
     <div id="cb-invalid" class="cb-caution" role="alert" hidden></div>
    </header>
    <nav class="cb-tabs" aria-label="${t('운동 호흡 실험', 'Cycle breathing lab')}">${Object.entries(C.tabs)
      .map(([k, name]) =>
        button(
          'tab-' + k,
          name,
          name,
          `data-pane="${k}" aria-pressed="${k === 'ride'}" aria-controls="cb-pane-${k}"`,
        ),
      )
      .join('')}</nav>`;
  }
  function ride(t, C) {
    const knob = (k, name, unit) => {
      const [min, max] = M.limits[k];
      return `<div class="cb-knob"><label for="cb-${k}">${name}</label><input id="cb-${k}-s" type="range" aria-label="${name} (${unit})" min="${min}" max="${max}" step="1">
       ${number(k, name, min, max, 1)}<small>${unit}</small></div>`;
    };
    return `<section class="cb-box" id="cb-pane-ride">
     <div class="cb-knobs">
       ${knob('watts', t('출력', 'Power'), 'W')}
       ${knob('rpm', t('회전수', 'Cadence'), 'rpm')}
       <div class="cb-powers" id="cb-powers"></div>
       <p id="cb-domain"></p>
     </div>
     <div class="cb-chart">
       <div class="cb-row"><h3>${t('한 호흡의 변화', 'One breath')}</h3>
         <div class="cb-phases">${button('peak', t('들숨 끝에서 멈춤', 'Pause at peak inspiration'), t('들숨 끝', 'Full in'))}${button('empty', t('날숨 끝에서 멈춤', 'Pause at end expiration'), t('날숨 끝', 'Full out'))}</div>
       </div>
       <div id="cb-plot"></div>
       <div id="cb-lines"></div>
       <p id="cb-cycle"></p>
     </div>
     <details id="cb-methods">
       <summary>${t('같은 조건에서 계산법 6가지 비교', 'Six estimates for the same input')}</summary>
       <div class="cb-table" id="cb-compare"></div>
       <p>${t('V̇E는 분당 환기량, V̇O₂는 산소 섭취량입니다. 단위는 L/min입니다. 마지막 열은 두 예측값 중 환기량을 호흡수로 나눈 값입니다.', 'V̇E is ventilation and V̇O₂ is oxygen uptake, both in L/min. The final column is ventilation divided by breathing rate.')}</p>
       <p>${t('학습 모델은 44명의 자료로 만든 회귀식입니다. 전신 모델은 일정 출력으로 따로 계산합니다. 두 모델은 같은 낮은 출력의 기록을 서로 다르게 반영합니다.', 'The learned fit uses regressions from 44 people. The world simulates steady power separately. Each uses the same earlier reading with its own adjustment.')}</p>
       <p id="cb-world-info"></p>
     </details>
     <details id="cb-timeline">
      <summary>${t('현재 일정에서 자전거 운동 비교', 'Try cycling on the current timeline')}</summary>
      <div class="cb-row"><label for="cb-duration">${t('운동 시간 (분)', 'Duration (min)')}</label>${number('duration', t('운동 시간 (분)', 'Duration (min)'), 1, 120, 1)}</div>
      <p id="cb-where"></p>
      <p>${t('출력·회전수·시간만 전신 일정에 반영합니다. 여기서 입력한 신체 정보와 호흡 기록은 옮기지 않습니다.', 'Only power, cadence and duration change the world schedule. Profile and reading edits stay in this panel.')}</p>
      <div class="cb-links">${V.btn('cycle-breath-apply', t('전신에서 비교', 'Compare bodies'), icon('fork', 15) + t('전신에서 비교', 'Compare bodies'), 'cb-primary', 'id="cb-apply" disabled')}</div>
     </details>
     <p>${t('회전수는 여기서 페달 속도와 토크만 바꿉니다. 호흡 곡선과 심박, 관절 움직임은 모의값입니다.', 'In this view cadence changes pedal speed and torque only. The breath curve, pulse and joint motion are simulated.')}</p>
    </section>`;
  }
  function record(t, C) {
    const input = (k, name, unit) =>
      `<label><span>${name} <small>${unit}</small></span>${number(k, name, ...M.limits[k])}</label>`;
    return `<section class="cb-box" id="cb-pane-record" hidden>
    <div class="cb-row"><h3 id="cb-anchor"></h3>${button('clear', t('예시 값 복원', 'Restore example'), icon('undo', 14) + t('초기화', 'Reset'))}</div>
    <p>${t('기존 기록이 있는 항목만 바꿔 보세요. 다른 칸은 연구 집단의 평균으로 남습니다. 별도 운동은 필요 없습니다.', 'Replace only the fields you already have. Other fields keep their group means. No new exercise is needed.')}</p>
    <div class="cb-fields">
      ${input('age', t('나이', 'Age'), t('세', 'yr'))}${input('mass', t('체중', 'Mass'), 'kg')}
      ${['frequency', 'ventilation', 'oxygen'].map((k) => input(k, C.metrics[k], C.unit[k])).join('')}
    </div>
    <div class="cb-links">${button('profile', t('현재 전신의 나이·체중 사용', 'Use world age and mass'))}
     ${button('previous', t('저장된 50 W 호흡수 사용', 'Use existing 50 W rate'), '', 'hidden')}</div>
    <div id="cb-update"></div>
    <details id="cb-check">
     <summary>${t('별도 기록으로 예측 확인', 'Check against a separate reading')}</summary>
     <p id="cb-target"></p>
     <div class="cb-row">
       ${selector('measure', t('측정 항목', 'Measurement'), C.metrics, order)}
       <input id="cb-observed" type="number" inputmode="decimal" min="0" step="any" autocomplete="off" aria-label="${t('이후 단계의 실측값', 'Observed higher stage')}" placeholder="—">
       <span id="cb-unit"></span></div>
     <div id="cb-check-table" class="cb-table"></div>
     <p>${t('이 숫자는 오차를 확인하는 데만 씁니다. 앞선 입력을 바꾸면 지워집니다.', 'This number only scores the forecasts. Changing a model input clears it.')}</p>
    </details>
    <p>${t('수정한 기록은 이 창을 닫으면 지워집니다. 계수를 내려받을 때도 입력값은 포함되지 않습니다.', 'Edited readings stay here until the panel closes. The model download omits all inputs.')}</p>
   </section>`;
  }
  function test(t, C) {
    return `<section class="cb-box" id="cb-pane-test" hidden>
    <div class="cb-row">
     <h3 id="cb-count"></h3>${selector('metric', t('연구 지표', 'Study endpoint'), C.metrics, order)}
    </div>
    <p>${t('참여자별 예측을 모은 고정 결과입니다. 예시 입력과 개인 기록은 여기에 반영되지 않습니다.', 'These are fixed estimates across study participants. Editing the example leaves them unchanged.')}</p>
    <div id="cb-benchmark"></div>
    <details id="cb-protocol"><summary>${t('대상과 결측, 해석 범위', 'Protocol and limits')}</summary>
      <p>${t('브르노 44명으로 학습하고 한 명씩 제외해 평가했습니다. 원자료로 자전거와 트레드밀을 구별할 수 없습니다. 녹스빌은 15명 중 13명, 토론토는 20명을 평가했습니다. 녹스빌의 세 측정법은 같은 사람을 봅니다.', 'Training and leave-one-out evaluation used 44 people in Brno. The files do not identify bike vs treadmill. Transfer used 13 of 15 riders in Knoxville and 20 in Toronto. All three Knoxville panels share riders.')}</p>
      <p>${t('주 평가지표인 분당 환기량은 두 외부 연구에서 학습 보정의 이점이 확실하지 않았습니다. 기록을 반영한 전신 모델의 오차가 더 작았습니다. 호흡수는 이차 지표입니다.', 'The primary ventilation result was inconclusive at both external sites. The adjusted world had smaller errors than the adjusted fit. Breath frequency was secondary.')}</p>
      <p>${t('1회 호흡량 예측은 환기량을 호흡수로 나눈 값입니다. 실측은 기기에서 보고한 값입니다. 연구마다 평균 시점과 장비가 다릅니다.', 'Predicted tidal volume is ventilation divided by rate. The recorded volume comes from the instrument. Timing and instruments differ across studies.')}</p>
    </details>
   </section>`;
  }
  function markup({ t }) {
    const C = labels(t);
    return `<div id="cb-shell">
     ${stage(t, C)}
     <div class="cb-side">
       ${setup(t, C)}${ride(t, C)}${record(t, C)}${test(t, C)}
       <div class="cb-footer"><div class="cb-links">${button('model', t('공유 모델 받기', 'Get shared model'), icon('data', 15) + t('학습 계수 JSON', 'Model JSON'))}${V.btn('exercise-step', t('2분 운동 반응 열기', 'Open the 2 min power experiment'), icon('pulse',15) + t('운동 반응','Power response'))}${V.research(t, 'cycle-breath')}</div>
        <p>${t('연구용 모의실험입니다. 개인의 운동 강도나 건강 상태를 판단할 수 없습니다.', 'Research simulation. It cannot assess health or recommend an exercise intensity.')}</p>
       </div>
     </div>
   </div>`;
  }
  function table(head, rows) {
    const header = head.map((k) => `<th scope="col">${k}</th>`).join('');
    return `<table><thead><tr>${header}</tr></thead><tbody>${rows.map(([title, ...xs]) => `<tr><th scope="row">${title}</th>${xs.map((v) => `<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  function benchmark(t, C, site, key, arm) {
    const d = F.sites[site],
      { people, stages, metrics } = d.all,
      group = metrics[key];
    const signed = (v) => S.CycleBreathPlot.signed(v, 3);
    const ref = arm === 'personal' ? 'shared' : arm;
    const comparison = group[ref];
    const largest = Math.max(...M.arms.map((k) => group[k].mae));
    const match = site === 'brno' ? t('개발', 'Development') : t('외부', 'External');
    const lab =
      site === 'bag'
        ? t(
            '녹스빌에서는 더글러스백으로 잰 환기량·산소 섭취량과 K5로 잰 호흡수·일회 호흡량을 사용했습니다.',
            'Knoxville uses bag ventilation and uptake, K5 rate and tidal volume.',
          )
        : '';
    const count = t(
      `${match} · ${people}명 · ${stages}단계`,
      `${match} · ${people} people · ${stages} stages`,
    );
    const body = `<div class="cb-row"><h4>${t('평균 절대오차', 'Mean absolute error')} · ${C.unit[key]}</h4><span>${t('작을수록 정확', 'Lower is better')}</span></div>
   <div class="cb-errors">${M.arms.map((k) => `<div data-ref="${k}" data-picked="${k === arm}"><span>${C.names[k]}</span><div><i style="width:${(100 * group[k].mae) / largest}%"></i></div><b>${group[k].mae.toFixed(3)}</b></div>`).join('')}</div>
   <div class="cb-delta"><b>${C.names.personal} − ${C.names[ref]}</b>
    <span>${signed(comparison.delta)} ${C.unit[key]} · ${t('95% 구간', '95% CI')} [${comparison.interval.map(signed).join(', ')}]</span>
    <span>${t(`${people}명 중 ${comparison.improved}명에서 학습 보정의 오차가 작았습니다.`, `The adjusted fit had smaller errors for ${comparison.improved} of ${people} people.`)}</span>
   </div>
   <h4>${t('출력별 평균', 'Group means by workload')} · ${C.unit[key]}</h4>
   <div class="cb-table">${table(
     ['W', 'n', t('실측', 'Observed'), C.names[arm], t('오차¹', 'MAE')],
     Object.entries(d.loads).map(([w, rows]) => {
       const r = rows.metrics[key];
       return [w, rows.people, r.measured.toFixed(2), r[arm].mean.toFixed(2), r[arm].mae.toFixed(2)];
     }),
   )}</div>
   <p>${t('¹ 각 사람에서 구한 절대오차의 평균입니다. 구간은 참여자 단위로 1만 번 다시 추출한 두 방법의 오차 차이입니다.', 'MAE averages absolute errors within people. Intervals use 10,000 participant resamples of paired error differences.')} ${lab}</p>`;
    return { count, body };
  }
  S.CycleBreathView = Object.freeze({ markup, benchmark, labels, fixed, order, table });
})(globalThis.HWMStudio);
