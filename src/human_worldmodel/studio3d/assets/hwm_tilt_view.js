(function (S) {
  'use strict';
  const G = S.TiltGraph,
    D = S.TiltData,
    M = S.TiltModel;
  const button = (id, label, extra = '') => `<button type="button" id="tt-${id}" ${extra}>${label}</button>`;
  const group = (kind, names) =>
    Object.entries(names)
      .map(([k, v]) => `<button type="button" data-tt-${kind}="${k}">${v}</button>`)
      .join('');
  const field = (key, name, [a, b], unit, hint = '') =>
    `<label><span>${name}</span><span class="tt-field"><input type="number" step="any" min="${a}" max="${b}" id="tt-${key}" placeholder="${hint}" inputmode="decimal" autocomplete="off"><small>${unit}</small></span></label>`;
  const cast = (x) => x.toFixed(2);
  function setup(t) {
    const n = G.names(t);
    return `<section id="tt-input">
   <div class="tt-row"><h3>${t('시작 상태', 'Starting state')}</h3>${button('default', t('연구 평균', 'Cohort means'))}</div>
   <p id="tt-context"></p>
   <div class="tt-3">${M.limits.map((range, i) => field('base-' + i, n[i], range, G.units[i])).join('')}</div>
   <div class="tt-row tt-gap">${button('world', t('현재 몸의 맥박·박출량', 'Use pulse & stroke from day'))}<small id="tt-current"></small></div>
   <div class="tt-line"></div>
   <div class="tt-row"><h3>${t('정지 후 20~30초', '20–30 s after motion')}</h3>${button('example', t('예시 채우기', 'Example'))}</div>
   <div class="tt-2">${[0, 1].map((j) => field('read-' + j, n[j], M.limits[j], G.units[j], t('선택', 'Optional'))).join('')}</div>
   <p>${t('측정 구간의 중앙값을 입력하세요. 30초가 지나면 입력한 항목에만 집단 평균의 이후 변화를 더합니다. 맥박만 넣어도 분당 박출량은 다시 계산됩니다.', 'Enter medians from this window. After 30 s each supplied channel follows the group’s subsequent mean change. Pulse alone also changes cardiac output.')}</p>
   <div class="tt-2">${field('qb', t('누운 상태의 Q–B', 'Supine Q–B'), [60, 230], 'ms')}<small>${t('두 방향 모두 누워서 측정한 간격을 기준으로 씁니다.', 'Both directions use a supine timing reference.')}</small></div>
   <div class="tt-row">${button('cancel', t('취소', 'Cancel'))}${button('apply', t('이 값으로 계산', 'Recalculate'), 'class="tt-main"')}</div>
   <p id="tt-error" role="alert" hidden></p>
   <small>${t('입력값은 이 창에서만 사용됩니다. 오늘의 몸과 일정은 유지됩니다.', 'These inputs stay in this dialog. Your day and its events stay intact.')}</small>
  </section>`;
  }
  function stage(t) {
    return `<section id="tt-hero" class="tt-panel">
    <div class="tt-row"><div><strong id="tt-angle"></strong> <span id="tt-position"></span></div>
      <div class="tt-flex">${button('pins', t('높이 차', 'Height'), 'aria-pressed="true"')}${button('front', t('정면', 'Front'))}${button('home', S.WorldView.icon('undo', 15), `aria-label="${t('시점 초기화', 'Reset camera')}"`)}</div>
    </div>
    <div id="tt-stage" role="img" aria-label="${t('드래그나 방향키로 회전. Home 키로 초기화.', 'Drag or use arrows to rotate. Home resets the camera.')} " tabindex="0">
     <canvas id="tt-rig" aria-hidden="true"></canvas>
     <div id="tt-body"></div><div id="tt-lv" hidden></div><canvas id="tt-support" aria-hidden="true"></canvas>
     <canvas id="tt-marks" aria-hidden="true"></canvas>
    </div>
    <button type="button" id="tt-mini" aria-label="${t('심박수와 1회 박출량, 분당 박출량 그래프 보기', 'Jump to heart rate, stroke and output')}"></button>
    <div id="tt-tlayers" class="tt-group">${group('layer', { circulation: t('순환', 'Vessels'), organs: t('장기', 'Organs'), muscle: t('근육', 'Muscle'), skeleton: t('골격', 'Skeleton') })}</div>
    <div id="tt-hlayers" class="tt-group" hidden>${group('layer', { four: t('네 방', '4 chambers'), short: t('단축', 'Short axis'), surface: t('표면', 'Surface'), wall: t('좌심실', 'LV wall') })}</div>
    <label id="tt-depth-wrap" class="tt-flex" hidden>${t('단면 깊이', 'Cut depth')}<input id="tt-depth" type="range" min="-24" max="24" step="1" value="0"></label>
    <small id="tt-stage-caption"></small>
    <div id="tt-clock" hidden>
      <div class="tt-row"><span id="tt-beat-name"></span><b id="tt-ml"></b></div>
      <div class="tt-flex">${button('beat-play', t('박동 재생', 'Play beat'))}
      <input type="range" min="0" max="1000" step="1" value="300" aria-label="${t('박동 진행률', 'Phase of beat')}" id="tt-beat">
      <select id="tt-beat-rate" aria-label="${t('박동 재생 속도', 'Beat playback speed')}"><option value=".25">¼×</option><option value="1">1×</option></select></div>
      <div class="tt-group">${group('edge', { q: 'Q', start: t('박출 시작', 'B onset'), end: t('박출 끝', 'End ejection') })}</div>
    </div>
    <div class="tt-line"></div>
    <div class="tt-row">
      <div class="tt-flex">${button('play', t('경사 재생', 'Play tilt'), 'class="tt-main"')}
      <select id="tt-speed" aria-label="${t('시간 배속', 'Timeline speed')}"><option>1×</option><option>4×</option><option selected>12×</option></select></div>
      <strong id="tt-at"></strong>
    </div>
    <input id="tt-time" type="range" min="0" max="10000" step="1" aria-label="${t('경사 실험 시간', 'Tilt time')}">
    <div class="tt-group" id="tt-jumps">${group('at', { base: t('시작', 'Start'), stop: t('정지점', '0 s'), obs: '+25 s', one: '+60 s', last: '+175 s' })}</div>
  </section>`;
  }
  function signals(t) {
    const names = G.names(t),
      abbr = G.brief(t);
    const card = (i) =>
      `<button type="button" data-tt-signal="${i}" title="${names[i]}" style="--tt-channel:${G.colours[i]}"><span>${abbr[i]}</span><b id="tt-v-${i}"></b><small>${G.units[i]}</small><em id="tt-d-${i}"></em></button>`;
    return `<section class="tt-panel" id="tt-local">
    <div class="tt-row"><div><h3 id="tt-title"></h3><small id="tt-sample"></small></div>
     ${button('settings', t('수치 보정', 'Calibrate'))}
    </div>
    <p id="tt-caution" hidden></p>
    <div id="tt-signals">
     <div id="tt-main-signals">${card(0)}<i>×</i>${card(1)}<i>=</i>${card(6)}</div>
     <div id="tt-pressure">${[2, 3, 4, 5].map(card).join('')}</div>
     <small id="tt-compare"></small>
     <div class="tt-line"></div>
     <div class="tt-row"><h3 id="tt-signal"></h3><b id="tt-value"></b></div>
     <div class="tt-row tt-legend">
       <span id="tt-curve">${t('계산', 'Model')}</span>
       <span id="tt-prior" hidden>${t('보정 전', 'Before update')}</span>
       <span class="tt-dot">${t('관측 평균', 'Observed mean')}</span>
       <span class="tt-band">${t('중간 50%', 'Middle 50%')}</span>
     </div>
     <div id="tt-graph" role="slider" aria-valuemax="180" tabindex="0"></div>
     <div class="tt-row tt-sub"><span id="tt-study-read"></span><span id="tt-uncertainty"></span></div>
     <div id="tt-delay" hidden>
       <div class="tt-row"><b id="tt-pre"></b><b id="tt-lvet"></b><b id="tt-interval"></b></div>
       <div class="tt-track"><i></i><i></i><i></i></div>
       <p>${t('Q는 심실 전기 활성의 시작, B는 흉부 임피던스에서 찾은 박출 시작의 대리 지표입니다. 자세 사이의 시점은 따로 관측한 구간 요약을 보간했습니다.', 'Q marks ventricular electrical activation. B is an impedance marker for the start of ejection. Timing between postures is illustrated from separate phase summaries.')}</p>
     </div>
     <p id="tt-explain"></p>
     <div class="tt-row">${button('detail', t('한 박동 보기', 'Inspect one beat'))}${button('csv', t('수치 CSV', 'Export CSV'))}</div>
    </div>
    <div id="tt-editor" hidden>${setup(t)}</div>
  </section>`;
  }
  function interview(t) {
    return `<div id="tt-interview" hidden>
   <section class="tt-panel">
    <div class="tt-row"><h3>${t('서서 말할 때와 계산할 때', 'Speaking and calculating while standing')}</h3><span>EmpkinS · 15</span></div>
    <p>${t('준비를 마친 뒤 10초간 쉰 구간과 과제 중 30초간의 맥박으로 박출 시작 시점을 복원합니다. 과제 중 측정도 필요합니다.', 'Reconstruct the delay before ejection from a 10 s pause after preparation and 30 s of a task. This reconstruction requires a measurement during the task.')}</p>
    <div class="tt-group">${group('clock', { qb: 'Q → B', rb: t('추정 R → B', 'Estimated R → B') })}</div>
    <div class="tt-group">${group('task', { interview: t('면접', 'Interview'), math: t('암산', 'Arithmetic') })}</div>
    <div class="tt-group">${group('condition', { friendly: t('우호적 조건', 'Friendly'), stress: t('스트레스 조건', 'Stress') })}</div>
    <div class="tt-3">${field('early', t('휴식 간격', 'Pause delay'), [50, 220], 'ms')}${field('resting', t('휴식 맥박', 'Pause pulse'), [35, 180], 'bpm')}${field('during', t('과제 맥박', 'Task pulse'), [35, 180], 'bpm')}</div>
    <p id="tt-talk-error" role="alert" hidden></p>
    <p>${t('B는 임피던스로 추정한 박출 시작입니다. R의 시각은 심전도 분할 경계에서 역산한 값이므로 Q 기준과 바꿔 쓸 수 없습니다.', 'B is an impedance marker. R was inferred from ECG segment boundaries. Use the same timing origin for input and output.')}</p>
    <small>Richer et al. · ${D.sources[2]}</small>
   </section>
   <section class="tt-panel">
    <h3>${t('과제 중 예상 간격', 'Estimated interval during the task')}</h3>
    <div id="tt-talk-chart"></div>
    <h3>${t('다른 사람에게 적용하면', 'Held-out error')}</h3>
    <p id="tt-talk-mae"></p><p id="tt-talk-limit"></p>
    <div class="tt-line"></div>
    <h3>${t('면접에서 배운 맥박 규칙을 기립에 쓰면', 'Taking a pulse rule from interviews to tilt')}</h3>
    <p id="tt-transfer"></p>
    ${button('to-heart', t('기립용 모델에서 한 박동 보기', 'Inspect a beat with the tilt model'))}
   </section></div>`;
  }
  function study(t, dir) {
    const data = D[dir],
      u = dir === 'up',
      clock = D.clocks.qb[dir];
    const p = data.pulseEffect[1];
    const rules = {
      constant: t('시작값 유지', 'Start unchanged'),
      prior: t('시작값 회귀', 'Initial regression'),
      pulse: t('맥박 추가 회귀', 'Add early pulse'),
      joint: t('둘 다 추가 회귀', 'Joint regression'),
      carry: t('측정 유지', 'Keep readings'),
      direct: t('측정 + 평균 변화', 'Reading + mean change'),
    };
    const ids = [0, 1, 6];
    return `<section class="tt-panel">
     <div class="tt-row"><h3>${t('움직임이 멈춘 뒤 30~180초', '30–180 s after motion')}</h3><strong>n = ${data.n}</strong></div>
     <p>${t('한 사람의 모든 기록을 빼고 학습한 뒤, 그 사람의 15개 구간에서 절대 오차를 구했습니다. 아래는 사람별 오차의 평균으로 작을수록 좋습니다.', 'Train without one person, then average absolute errors over their 15 windows. The table averages across held-out people. Lower is better.')}</p>
     <table><thead><tr><th>${t('방법', 'Method')}</th>${ids.map((j) => `<th>${G.brief(t)[j]}<br><small>${G.units[j]}</small></th>`).join('')}</tr></thead>
      <tbody>${Object.entries(rules)
        .map(
          ([k, v]) =>
            `<tr class="${k === 'direct' || k === 'prior' ? 'tt-accent' : ''}"><th scope="row">${v}</th>${ids.map((j) => `<td>${cast(data.late[k][j])}</td>`).join('')}</tr>`,
        )
        .join('')}</tbody>
     </table>
     <p>${t('맥박만 추가한 회귀에서 1회 박출량 오차 변화', 'Change in stroke error when adding pulse alone')} <b>${G.signed(p.difference, 2)} mL</b> · 95% [${p.interval.map(cast).join(', ')}] · ${p.improved}/${data.n} ${t('개선', 'improved')}.</p>
     <p>${t('95% 구간은 사람별 오차를 다시 추출해 계산했습니다. 입력이 달라서 모든 방법을 같은 조건으로 비교할 수는 없습니다. 마지막 행은 결과를 본 뒤 추가했습니다.', 'Intervals resample fixed errors by person. Methods have different information available. The last row was added after seeing results.')}</p>
     ${button('fit-file', t('집계와 계수 JSON', 'Aggregate data & weights'))}
   </section>
   <section class="tt-panel">
    <h3>${t('어느 기록을 사용했나', 'Which records are included?')}</h3>
    <p>${t('수동 70° 경사 검사에서 위로는 17명, 복귀는 21명의 완전한 기록을 썼습니다. 한 사람이 두 방향 모두에 들어갈 수 있습니다. 압력과 박출량은 장비 추정치입니다.', 'Complete records from passive 70° tilt were available for 17 people going up and 21 returning. Participants overlap. Pressure and stroke volume are monitor estimates.')}</p>
    <p>${t('기준점은 별도 기록의 마지막 2분입니다. 올릴 때는 앞선 휴식, 내릴 때는 장시간 경사 상태입니다. 두 그래프를 연속된 한 실험으로 연결할 수 없습니다.', 'The reference covers the last two minutes of a separate recording, rest for ascent and prolonged tilt for return. The two timelines cannot be joined end to end.')}</p>
    <p>${t('이동 구간은 3등분했습니다. 이후에는 10초마다 한 사람의 중앙값을 구했습니다. 선은 구간 중심을 연결합니다. 관측 심박출량은 박동별 곱을 먼저 계산해 평균의 곱과 다릅니다.', 'Motion has three bins, followed by 10 s windows. Lines connect summaries of within-person medians. Observed output uses beatwise products and differs from a product of group means.')}</p>
    <div class="tt-line"></div>
    <h3>${t('박출 시작 전 간격의 오차', 'Error in the delay before ejection')}</h3>
    <p>Q–B · n = ${clock.n} · ${t('누운 값 유지', 'Carry supine')} ${cast(clock.mae.rest)} ms · ${t('면접 기울기', 'Interview slope')} ${cast(clock.mae.frozen)} ms · ${t('자세별 회귀', 'Posture fit')} ${cast(clock.mae.time)} ms</p>
    <p>${t('자세별 회귀는 구간 단위의 추가 분석입니다. 각 박동에서 판막이 열린 시각을 검증하지 않았습니다. 측정값과 예시는 진단에 쓸 수 없습니다.', 'The posture fit is exploratory and based on phase summaries. Actual beat-level valve opening was not validated. This simulation cannot diagnose conditions.')}</p>
    <small>Schellenberger et al. · ${D.sources[0]} · CC BY 4.0<br>Richer et al. · ${D.sources[1]} · ${D.sources[2]}</small>
   </section>`;
  }
  function markup({ t }) {
    return `<div id="tt-shell">
   <nav class="tt-row">
    <div class="tt-group">${group('view', { table: t('전신 경사', 'Body tilt'), heart: t('한 박동', 'One beat'), interview: t('면접·암산', 'Interview'), study: t('검증', 'Evidence') })}</div>
    <div class="tt-group" id="tt-direction">${group('dir', { up: t('0 → 70° 기립', '0 → 70° tilt'), down: t('70 → 0° 복귀', '70 → 0° return') })}</div>
   </nav>
   <div id="tt-work">${stage(t)}${signals(t)}</div>
   ${interview(t)}<div id="tt-study" hidden></div>
   <small class="tt-note">${t('연구용 모의 실험입니다. 개인의 몸 상태를 진단하거나 실제 기립 검사를 안내하지 않습니다.', 'Research simulation. Unsuitable for diagnosis or guiding a physical tilt test.')}</small>
  </div>`;
  }
  S.TiltView = Object.freeze({ markup, study });
})(globalThis.HWMStudio);
