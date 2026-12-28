/* A single breath sampled inside one minute of the whole-body timeline.
 * The four scales share one phase and one gas ledger. Local sensitivity
 * controls never rewrite the user's day, prompts or reference person. */
(function (S) {
  'use strict';
  const { icon, btn } = S.WorldView;
  const G = S.Gas,
    R = S.GasRender,
    M = S.GasMesh,
    T = S.GasTransit;
  const { clamp } = S.Math;
  const names = {
    chest: ['가슴', 'Chest'],
    sac: ['폐포', 'Alveoli'],
    vessel: ['모세혈관', 'Capillary'],
    cell: ['적혈구', 'Red cell'],
  };
  const modes = Object.keys(names);
  const routes = ['#world/gas', ...modes.map((k) => '#world/gas/' + k), '#world/gas/transit'];
  const link = (st) => (st.gasMode === 'vessel' ? routes[0] : '#world/gas/' + st.gasMode);
  const active = (st) => st.studyMode === 'gas';
  const methods = {
    fixed: ['기본 비율 0.85', 'Fixed ratio 0.85'],
    ratio: ['학습한 비율', 'Fitted ratio'],
    lag: ['현재와 직전 산소량', 'Current + prior O₂'],
    manual: ['비율 직접 설정', 'Manual ratio'],
  };
  const controls = {
    ventilation: ['분당 환기량', 'Minute ventilation'],
    frequency: ['분당 호흡수', 'Breathing rate'],
    uptake: ['산소 섭취량', 'Oxygen uptake'],
    ratio: ['호흡교환율', 'Exchange ratio'],
    perfusion: ['심박출량', 'Cardiac output'],
    pool: ['폐 모세혈관 혈액량', 'Capillary blood volume'],
  };
  const button = (k, title, html = '', cls = '') => btn('ga-' + k, title, html, cls);
  const tool = (k, title, key) => button(k, title, icon(key, 15), 'wga-tool');
  const fmt = (v, n = 1) => (Number.isFinite(v) ? (Math.abs(v) < 0.5 * 10 ** -n ? 0 : v).toFixed(n) : '—');
  function put(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }
  function pressed(node, x) {
    const value = String(x);
    if (node.getAttribute('aria-pressed') !== value) node.setAttribute('aria-pressed', value);
  }
  function markup(t) {
    return `<section id="w-gas" hidden aria-label="${t('폐와 적혈구', 'Lungs and red cells')}">
   <div id="wga-top">
    <strong>${icon('lungs', 19)}${t('기체 교환', 'Gas exchange')}</strong>
    <div role="group" aria-label="${t('관찰 위치', 'Anatomical scale')}">${modes.map((k) => button(k, t(...names[k]))).join('')}</div>
    ${tool('home', t('시점 초기화', 'Reset view'), 'focus')}${tool('close', t('전신으로', 'Whole body'), 'close')}
   </div>
   <div id="wga-field">
     <div id="wga-scene"></div>
     <svg id="wga-lines" width="100%" height="100%" aria-hidden="true"><path/><path/><path/></svg>
     <svg id="wga-ring" width="100%" height="100%" aria-hidden="true" hidden><circle pathLength="100" stroke-dasharray="11 14" stroke-dashoffset="-7"/></svg>
     <div id="wga-legend">
       <span class="wga-o">${t('O₂ → 혈액', 'O₂ → blood')}</span>
       <span class="wga-c">${t('CO₂ → 폐포', 'CO₂ → alveolus')}</span>
     </div>
     <div id="wga-tip"></div>
     <div id="wga-micro">
       ${button('track', t('한 번의 평균 통과 시간 동안 추적', 'Track one mean transit'), icon('pulse', 14) + '<span></span>')}
       ${button('profile', t('두께 측정 위치', 'Thickness landmarks'), icon('rotate', 14) + '<span></span>')}
       ${button('dots', t('교환 방향 입자', 'Direction markers'), icon('show', 14) + t('입자', 'Markers'))}
     </div>
     <div id="wga-bottom"><small></small><span id="wga-bar"></span></div>
   </div>
   <div id="wga-dock">
    <div class="wga-row">
      <b id="wga-stage"></b><time id="wga-time"></time>
      <span id="wga-unit">${t('누적', 'So far')}</span>
      <b class="wga-o">O₂ <span id="wga-o"></span></b>
      <b class="wga-c">CO₂ <span id="wga-c"></span></b><span>mL</span>
    </div>
    <div id="wga-chart">
      <svg viewBox="0 0 600 60" preserveAspectRatio="none" width="100%" height="100%" aria-hidden="true">
        <defs><linearGradient id="wga-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#74efd5" stop-opacity=".38"/><stop offset="100%" stop-color="#74efd5" stop-opacity=".025"/></linearGradient></defs>
        <path id="wga-area" fill="url(#wga-fill)"/><path id="wga-curve" fill="none" stroke="#82f1d8" stroke-width="1.6"/>
        <path id="wga-mid" d="M0 56H600M246 0V60" fill="none" stroke="#608296" stroke-dasharray="4 4"/>
        <path id="wga-cursor" d="M0 0V60" stroke="#f0fffa" stroke-width="1.3"/>
      </svg>
      <input type="range" min="0" max="1000" step="1" id="wga-seek" aria-label="${t('한 호흡 안의 시간', 'Time within one breath')}">
    </div>
    <div id="wga-controls">
      ${tool('start', t('들숨 시작', 'Start of breath'), 'back')}
      ${tool('play', t('호흡 재생', 'Play breath'), 'play')}
      ${tool('end', t('날숨 끝', 'End expiration'), 'forward')}
      ${button('speed', t('호흡 재생 속도', 'Breath playback speed'), '1×')}
      ${button('peak', t('들숨 끝', 'End inhalation'))}
      <span id="wga-volume"><small id="wga-subtitle">${t('폐 팽창 ', 'Expansion ')}</small><span id="wga-ml"></span></span>
      ${tool('cycle', t('호흡 중 기체 이동량 CSV', 'Breath exchange CSV'), 'chart')}
    </div>
   </div>
  </section>`;
  }
  function boardMarkup(t) {
    const evidence = S.GasData.transfer.mae;
    const q = (key, ko, en) => `<div class="wga-row"><span>${t(ko, en)}</span><b id="wga-${key}"></b></div>`;
    const sliders = (list) =>
      list
        .map(
          (k) => `<div class="wga-control">
      <label for="wga-set-${k}">${t(...controls[k])}<b id="wga-value-${k}"></b></label>
      <input type="range" id="wga-set-${k}" min="${G.limits[k][0]}" max="${G.limits[k][1]}" step="${k === 'ratio' ? 0.01 : 1}">
     </div>`,
        )
        .join('');
    return `<header class="wga-row"><strong id="wga-title">${t('한 번 숨쉴 때', 'Per breath')}</strong>
    <time id="wga-at"></time>${button('csv', t('분 단위 기체 흐름 CSV', 'Minute gas exchange CSV'), 'CSV')}</header>
   <article>
    <div class="wga-summary">
     <div class="wga-o"><span>${t('산소 흡수', 'O₂ uptake')}</span><div><b id="wga-uptake"></b> mL</div><small id="wga-uo"></small></div>
     <div class="wga-c"><span>${t('CO₂ 배출', 'CO₂ output')}</span><div><b id="wga-output"></b> mL</div><small id="wga-uc"></small></div>
    </div>
    <div class="wga-row"><span id="wga-cycleTime"></span><span id="wga-rer"></span></div>
   </article>
   <p id="wga-warn" role="status" hidden></p>
   <div id="wga-passage" class="wga-group">
    <div class="wga-row"><strong>${t('폐 모세혈관 통과', 'Pulmonary transit')}</strong>
      ${button('pass', t('호흡과 혈류 전환', 'Switch between breath and blood flow'), '<span></span>' + icon('forward', 12))}
    </div>
    <div class="wga-row" id="wga-transitBrief"><b id="wga-tau"></b><span id="wga-q"></span></div>
    <section id="wga-blood">
      ${sliders(['perfusion', 'pool'])}
      <div id="wga-relation">
       <svg viewBox="0 0 286 96" width="100%" role="img" aria-label="${t('심박출량에 따른 평균 통과 시간과 현재 값', 'Mean transit time versus cardiac output with current value')}">
        <path d="M28 8V72H282" class="axis" fill="none"/>
        <path id="wga-observed" stroke-width="2.4" fill="none"/>
        <g id="wga-refs"></g>
        <path id="wga-fit" stroke-dasharray="4 3" stroke-width="1.65" fill="none"/>
        <path id="wga-point" stroke-dasharray="2 3" stroke="#8db6cd" fill="none"/>
        <circle id="wga-here" r="4.3" stroke="#102838" stroke-width="1.5"/>
        <text x="24" y="13" text-anchor="end" id="wga-fast"></text>
        <text x="24" y="72" text-anchor="end">0 s</text>
        <text x="28" y="88">0</text><text x="154" y="88" text-anchor="middle">L/min</text>
        <text x="280" y="88" text-anchor="end" id="wga-flowMax"></text>
       </svg>
       <div class="wga-row"><span>${t('기준 5점', '5 anchors')}</span><span>${t('현재 모형', 'Preview')}</span></div>
      </div>
      <p id="wga-edge" hidden></p>
      <div class="wga-row"><strong>${t('필요한 혈중 함량 차이', 'Required blood gas differences')}</strong><span>mL/dL</span></div>
      ${q('avo', 'O₂ · 동맥 − 혼합정맥', 'O₂ · arterial − mixed venous')}
      ${q('vac', 'CO₂ · 혼합정맥 − 동맥', 'CO₂ · mixed venous − arterial')}
      <p>${t('기체 저장량이 일정할 때 필요한 차이입니다. 혈중 농도나 포화도를 예측하지 않습니다.', 'Steady differences required to carry the chosen fluxes. No blood concentrations or saturation are predicted.')}</p>
      <details><summary>${t('시간과 모형의 범위', 'Time and scope')}</summary>
        <p>${t('폐 모세혈관 전체 혈액량을 초당 혈류량으로 나눈 평균 시간입니다. 자전거 운동을 한 성인 32명의 단계별 평균으로 혈액량을 근사했습니다.', 'Time equals the entire pulmonary capillary blood volume divided by flow per second. Volume is interpolated from stage means for 32 adults cycling.')}</p>
        <p>${t('총량은 폐 전체에서 이동하는 양입니다. 표시한 적혈구의 이동 거리는 시간을 보여 주기 위한 예시입니다. 경로별 속도나 세포의 산소량은 알 수 없습니다.', 'Totals cover the lung as a whole. The marked cell illustrates elapsed time. Its distance cannot tell us a local velocity or a cell’s oxygen content.')}</p>
        <p>${t('유량과 혈액량은 이 화면과 CSV에서만 바뀝니다. 큰 변화는 몸에서 불가능한 결과를 낼 수 있습니다.', 'Flow and volume edits affect this preview and CSV only. Extreme changes can be physiologically impossible.')}</p>
      </details>
      <div class="wga-row">${button('undo', t('혈류 설정만 복원', 'Reset blood flow only'), icon('undo', 13) + t('혈류 복원', 'Reset flow'))}
        ${button('transitCSV', t('통과 중 이동량 CSV', 'Transit amounts CSV'), t('혈류 CSV', 'Transit CSV'))}</div>
    </section>
   </div>
   <div id="wga-dry" class="wga-group">
     <div class="wga-row"><strong>${t('기체 구성', 'Dry gas fractions')}</strong><span>${t('입에서 · 건조', 'At the mouth')}</span></div>
     <div class="wga-table"><span></span><b class="wga-o">O₂</b><b class="wga-c">CO₂</b>
       <span>${t('들숨', 'Inspired')}</span><span>20.93%</span><span>0.04%</span>
       <span>${t('날숨 평균', 'Mixed expired')}</span><b id="wga-feO"></b><b id="wga-feC"></b>
     </div>
     <p>${t('혈중 산소포화도와는 다른 값입니다.', 'These fractions do not measure blood oxygen saturation.')}</p>
   </div>
   <div class="wga-group">
    <div class="wga-row"><strong>${t('이 화면에서 조절', 'Local preview')}</strong>${button('restore', t('기본 조건 복원', 'Restore defaults'), icon('undo', 13) + t('복원', 'Reset'))}</div>
    <select id="wga-method" aria-label="${t('이산화탄소 계산법', 'Carbon dioxide method')}">${G.methods.map((k) => `<option value="${k}">${t(...methods[k])}</option>`).join('')}</select>
    ${sliders(['ratio', 'uptake', 'ventilation', 'frequency'])}
     <p id="wga-context"></p>
   </div>
   <div class="wga-group">
    <div class="wga-row"><strong>${t('이번 호흡의 누적량', 'This breath so far')}</strong>${button('balance', t('호흡 시간별 기체량 CSV', 'Within-breath CSV'), 'CSV')}</div>
    <div class="wga-table">
     <span>mL · STPD</span><b class="wga-o">O₂</b><b class="wga-c">CO₂</b>
     ${[
       ['in', '입으로 들어옴', 'In at mouth'],
       ['out', '입으로 나감', 'Out at mouth'],
       ['wall', '혈액으로 순이동', 'Net to blood'],
       ['delta', '폐의 저장량 변화', 'Storage change'],
     ]
       .map(
         ([key, ko, en]) =>
           `<span>${t(ko, en)}</span><span id="wga-${key}O"></span><span id="wga-${key}C"></span>`,
       )
       .join('')}
    </div>
    <p>${t('음수는 혈액에서 폐 쪽으로 이동한 양 또는 저장량 감소입니다. 한 주기가 끝나면 저장량은 출발점으로 돌아옵니다.', 'Negative values indicate movement out of blood or a fall in storage. Net storage change is zero over one cycle.')}</p>
   </div>
   <div class="wga-group">
    <strong>${t('다음 분의 CO₂ 예측', 'Next-minute CO₂ forecast')}</strong>
    ${q('carry', '현재 값 유지', 'Carry current')}
    ${q('forecast', '학습식', 'Fitted model')}
    <p>${t('다음 분의 값을 읽지 않고 현재 모의값에서 추정합니다.', 'Estimated from current simulation inputs, without reading the next minute.')}</p>
   </div>
   <details><summary>${t('공개 자료와 모의 범위', 'Open data and limits')}</summary>
     <p>${t('측면 걷기 자료의 참가자 코드 24개에서 학습하고, 다른 보행·탱고 기록 17개에 그대로 적용했습니다. 현재 CO₂ 추정의 평균 절대 오차는 고정 0.85, 학습 비율, 직전 값 포함 순으로', 'Fitted on 24 lateral-walking codes and transferred to 17 walking and tango recordings. Current CO₂ mean absolute errors for fixed 0.85, fitted ratio and lag were')} ${[evidence.fixed, evidence.ratio, evidence.lag].map((x) => fmt(x, 2)).join(' · ')} mL/min.</p>
     <p>${t('다음 분의 CO₂를 예측할 때는 현재 값 유지와 학습식의 평균 절대 오차가 각각', 'Next-minute CO₂ mean absolute errors for carry and fit were')} ${fmt(evidence.carry, 2)} · ${fmt(evidence.forecast, 2)} mL/min. ${t('이 수치는 관측 기록을 입력한 결과입니다. 가상 성인의 오차는 알 수 없습니다.', 'These errors use recorded inputs. Accuracy for the virtual adult is unknown.')}</p>
     <p>${t('기체량은 건조 표준상태, 환기량과 일회 호기량은 체온 포화상태입니다. 해수면 기압을 가정합니다. 폐의 다섯 엽과 미세 구조는 같은 호흡 시계를 씁니다.', 'Gas amounts use dry standard conditions. Ventilation and tidal volume use body temperature and saturated conditions at sea level. The five lobes and micro views share a breath clock.')}</p>
     <p>${t('벽에서의 교환 속도는 한 호흡 동안 일정합니다. 폐포와 모세혈관은 문헌을 참고해 만든 예시입니다. 색, 입자 수, 적혈구 속도는 측정값이 아닙니다. 임상용으로 사용할 수 없습니다.', 'Constant exchange rate over a breath. Alveoli and vessels are constructed examples. Color, particle counts and red cell motion are illustrative. Not for clinical use.')}</p>
     <p>${t('경고는 측면 걷기 자료에서 각 항목의 가중 1~99백분위를 벗어났다는 뜻입니다. 정상 여부나 여러 값의 조합을 평가할 수 없습니다.', 'Flags refer to weighted percentiles 1–99 of each measured field in the lateral-walking data. These are not clinical intervals or joint criteria.')}</p>
     <p>${[
       ['u', 'V̇O₂', 'mL/min'],
       ['c', 'V̇CO₂', 'mL/min'],
       ['ve', 'V̇E', 'L/min'],
       ['o2', 'FeO₂', '%'],
       ['co2', 'FeCO₂', '%'],
     ]
       .map(
         ([key, label, units]) =>
           label + ' ' + S.GasData.bands[key].map((n) => fmt(n, 2)).join('–') + ' ' + units,
       )
       .join('<br>')}</p>
     <p>Biancardi et al. · Torres et al. · REDATA 2025 · CC BY 4.0</p>
   </details>
   ${S.WorldView.research(t,'gas')}
   <div class="wga-row wga-nav">${btn('preset-chest', t('심폐로 이동', 'Open chest'), icon('lungs', 14) + t('심폐', 'Chest'))}${btn('rx-open', t('몸의 반응 보기', 'Explore body response'), icon('pulse', 14) + t('몸의 반응', 'Body response'))}</div>`;
  }
  function create(host, st, actions, redraw) {
    const { t, at } = st.l;
    const root = host.querySelector('#w-gas'),
      board = host.querySelector('#w-gasBoard');
    board.innerHTML = boardMarkup(t);
    const collect = (sel) => [...root.querySelectorAll(sel), ...board.querySelectorAll(sel)];
    const ui = Object.fromEntries(collect('[id]').map((node) => [node.id.slice(4), node]));
    const keys = Object.fromEntries(
      collect('[data-w^="ga-"]').map((node) => [node.dataset.w.slice(3), node]),
    );
    const film = R.create(ui.scene, () => {
      lastScene = '';
      redraw();
    });
    const micro = () => active(st) && st.gasMode !== 'chest';
    let run, row, state, view;
    // Language changes rebuild the DOM. Retain the local preview across
    // that remount without adding assumptions to saved days or the URL.
    const prior = st.gasPlayback;
    let settings = { ...G.defaults, ...prior?.settings },
      profile = prior?.profile ?? false,
      speed = prior?.speed ?? 1,
      passage = prior?.passage ?? 0.38,
      transitSpeed = prior?.transitSpeed ?? 0.25,
      markers = prior?.markers ?? true,
      original = prior?.original ?? false;
    const tracking = () => st.gasMode === 'transit';
    const place = () => (tracking() ? 'vessel' : st.gasMode);
    function title(button, text) {
      button.title = text;
      button.setAttribute('aria-label', text);
    }
    function transitChart(bed) {
      const lo = Math.min(3, bed.q);
      const xmax = Math.max(22, Math.ceil(bed.q + 1));
      const ymax =
        Math.ceil(
          2 * Math.max(bed.seconds, (0.06 * T.reference(lo) * Math.max(1, settings.pool / 100)) / lo),
        ) / 2;
      const x = (q) => 28 + (252 * q) / xmax;
      const y = (tau) => 72 - (62 * tau) / ymax;
      const line = (first, last, k) =>
        Array.from({ length: 101 }, (_, i) => {
          const q = first + ((last - first) * i) / 100;
          return `${i ? 'L' : 'M'}${fmt(x(q), 2)} ${fmt(y((0.06 * T.reference(q) * k) / q), 2)}`;
        }).join('');
      const anchors = T.anchors;
      ui.observed.setAttribute('d', line(anchors[0].q, anchors.at(-1).q, 1));
      ui.refs.innerHTML = anchors
        .map((a) => `<circle cx="${x(a.q)}" cy="${y((0.06 * a.vc) / a.q)}" r="2.85"/>`)
        .join('');
      ui.fit.setAttribute('d', line(lo, xmax, settings.pool / 100));
      const px = x(bed.q),
        py = y(bed.seconds);
      ui.point.setAttribute('d', `M28 ${py}H${px}V72`);
      ui.here.setAttribute('cx', px);
      ui.here.setAttribute('cy', py);
      put(ui.fast, fmt(ymax) + ' s');
      put(ui.flowMax, xmax + '');
    }
    function describeBed(q) {
      const tr = tracking(),
        bed = q.bed;
      put(
        ui.title,
        tr ? t('평균 통과 시간 동안', 'During one mean transit') : t('한 번 숨쉴 때', 'Per breath'),
      );
      put(ui.tau, fmt(bed.seconds, 2) + t('초', ' s') + ' · ' + fmt(bed.beats, 2) + t('박', ' beats'));
      put(ui.q, fmt(bed.q, 2) + ' L/min');
      put(ui.avo, fmt(bed.o2, 2));
      put(ui.vac, fmt(bed.co2, 2));
      const custom = settings.perfusion !== 100 || settings.pool !== 100;
      keys.undo.disabled = !custom;
      ui.blood.hidden = !tr;
      ui.dry.hidden = tr;
      ui.passage.dataset.preview = String(custom);
      put(keys.pass.querySelector('span'), tr ? t('호흡 보기', 'Breath') : t('혈류 추적', 'Track flow'));
      put(keys.track.querySelector('span'), tr ? t('호흡', 'Breath') : t('혈류 추적', 'Transit'));
      title(
        keys.track,
        tr ? t('호흡 보기', 'View one breath') : t('평균 통과 시간 동안 추적', 'Track one mean transit'),
      );
      pressed(keys.track, tr);
      ui.edge.hidden = !bed.edge;
      put(
        ui.edge,
        bed.edge
          ? t(
              '심박출량이 연구 평균 범위(7.15~19.90 L/min) 밖이라 기준 혈액량을 ',
              'Outside the study means of 7.15–19.90 L/min. Reference volume held at ',
            ) +
              fmt(bed.base, 2) +
              t(' mL로 고정했습니다.', ' mL.')
          : '',
      );
      if (tr) transitChart(bed);
      put(ui.subtitle, tr ? t('혈액 ', 'Blood ') : t('폐 팽창 ', 'Expansion '));
      put(keys.peak, tr ? t('절반', 'Half') : t('들숨 끝', 'End inhale'));
      title(keys.peak, tr ? t('통과 시간의 절반', 'Half the transit time') : t('들숨 끝', 'End inhalation'));
      title(keys.start, tr ? t('통과 시작', 'Start transit') : t('들숨 시작', 'Start breath'));
      title(keys.end, tr ? t('통과 끝', 'End transit') : t('날숨 끝', 'End expiration'));
      title(
        keys.speed,
        tr ? t('혈류 재생 속도', 'Transit playback speed') : t('호흡 재생 속도', 'Breath playback speed'),
      );
      title(
        keys.cycle,
        tr
          ? t('통과 중 이동량 CSV', 'Transit amounts CSV')
          : t('호흡 중 기체 이동량 CSV', 'Breath exchange CSV'),
      );
      ui.seek.setAttribute(
        'aria-label',
        tr
          ? t('혈류 통과 시간', 'Time within one transit')
          : t('한 호흡 안의 시간', 'Time within one breath'),
      );
      ui.mid.setAttribute('d', tr ? 'M0 56H600M300 0V60' : 'M0 56H600M246 0V60');
    }
    if (active(st)) for (const mode of modes) pressed(keys[mode], mode === place());
    let head = 0,
      foot = 0,
      frameCount = 0,
      lastPlay,
      lastScene = '';
    const preview = () => Object.keys(G.defaults).some((k) => settings[k] !== G.defaults[k]);
    function describe() {
      const q = row,
        g = q.flow;
      const tr = tracking(),
        totals = tr ? T.at(q.bed, 1) : g;
      describeBed(q);
      put(ui.at, at(run.start, q.t));
      put(ui.uptake, fmt(totals?.uptake, 2));
      put(ui.output, fmt(totals?.output, 2));
      put(ui.uo, fmt(q.u) + ' mL/min');
      put(ui.uc, fmt(q.c) + ' mL/min');
      put(ui.feO, g ? fmt(g.feO2, 2) + '%' : '—');
      put(ui.feC, g ? fmt(g.feCO2, 2) + '%' : '—');
      put(
        ui.cycleTime,
        tr
          ? fmt(q.bed.seconds, 2) + t('초 · 폐 전체', ' s · whole lung')
          : fmt(q.breath.seconds, 2) + t('초 / 회', ' s / breath'),
      );
      put(
        ui.rer,
        tr ? t('혈액 ', 'Blood ') + fmt(q.bed.vc) + ' mL' : t('호흡교환율 ', 'RER ') + fmt(q.exchange, 3),
      );
      const warning = !g
        ? t(
            '이 조건에서는 흡기 산소가 부족해 기체 비율을 계산할 수 없습니다. 환기량을 높이거나 산소 섭취량을 낮춰 보세요.',
            'This combination cannot supply the required oxygen. Raise ventilation or lower uptake to see a feasible mixture.',
          )
        : q.extended
          ? t(
              '시각화 범위 밖입니다. 가슴의 팽창 표시는 최대 3,000 mL입니다.',
              'Beyond display range. Chest expansion is capped at 3,000 mL.',
            )
          : q.warm
            ? t(
                '첫 분에는 직전 값에 현재 산소량을 사용합니다.',
                'At minute zero the current O₂ value supplies the lag.',
              )
            : '';
      const tags = {
        u: 'V̇O₂',
        c: 'V̇CO₂',
        ve: 'V̇E',
        o2: 'FeO₂',
        co2: 'FeCO₂',
        u0: t('직전 V̇O₂', 'Prior V̇O₂'),
      };
      const outside =
        g && q.outside.length
          ? t('보행 자료의 1~99백분위 밖', 'Outside walking data p1–99') +
            ' · ' +
            q.outside.map((k) => tags[k]).join(', ')
          : '';
      ui.warn.hidden = !warning && !outside;
      put(ui.warn, [warning, outside].filter(Boolean).join(' '));
      ui.bottom.dataset.outside = String(!!outside || !g);
      put(ui.carry, g ? fmt(q.next.carry) + ' mL/min' : '—');
      put(ui.forecast, g ? fmt(q.next.learned) + ' mL/min' : '—');
      ui.method.value = settings.method;
      const amounts = {
        uptake: fmt(q.u) + ' mL/min',
        frequency: fmt(q.rr) + t(' 회/분', ' /min'),
        ventilation: fmt(q.ve, 2) + ' L/min',
        ratio: fmt(settings.ratio, 2),
        perfusion: fmt(q.bed.q, 2) + ' L/min',
        pool: fmt(q.bed.vc, 1) + ' mL',
      };
      for (const [k, value] of Object.entries(amounts)) {
        const ctrl = ui['set-' + k],
          label = ui['value-' + k];
        ctrl.value = settings[k];
        const tag = k === 'ratio' ? value : value + ' · ' + settings[k] + '%';
        put(label, tag);
        ctrl.setAttribute('aria-valuetext', tag);
        ctrl.parentElement.hidden = k === 'ratio' && settings.method !== 'manual';
      }
      put(
        ui.context,
        preview()
          ? t(
              '이 화면과 CSV에만 적용합니다. 하루 일정과 다른 장기의 값은 그대로입니다.',
              'Preview and CSV only. The schedule and values for other organs are unchanged.',
            )
          : t('100%는 선택한 시각의 전신 모의값입니다.', '100% uses whole-body values at this minute.'),
      );
      keys.restore.disabled = !preview();
      keys.balance.disabled = !g;
      keys.cycle.disabled = !tr && !g;
      keys.dots.disabled = !g;
      const d = Array.from(
        { length: 101 },
        (_, i) => `${i ? 'L' : 'M'}${i * 6} ${fmt(55 - 50 * (tr ? i / 100 : G.at(q, i / 100).fraction), 2)}`,
      ).join('');
      ui.curve.setAttribute('d', d);
      ui.area.setAttribute('d', d + 'L600 56H0Z');
    }
    function update() {
      if (!row || st.result.current !== run || row.t !== st.minute) {
        run = st.result.current;
        row = G.frame(run, st.minute, settings);
        describe();
      }
      state = G.at(row, st.breath);
    }
    function readout() {
      const d = state,
        b = d.balance;
      const tr = tracking(),
        cursor = tr ? T.at(row.bed, passage) : d,
        total = tr ? cursor : b;
      const phase = tr ? t('혈류', 'Flow') : d.rising ? t('들숨', 'Inhale') : t('날숨', 'Exhale');
      const time =
        fmt(cursor.seconds, 2) + ' / ' + fmt(tr ? row.bed.seconds : row.breath.seconds, 2) + t('초', ' s');
      put(ui.stage, phase);
      put(ui.time, time);
      put(ui.o, fmt(total?.uptake, 2));
      put(ui.c, fmt(total?.output, 2));
      put(ui.ml, (tr ? fmt(cursor.blood) : fmt(d.volume, 0)) + ' mL');
      ui.cursor.setAttribute('transform', 'translate(' + cursor.phase * 600 + ' 0)');
      ui.seek.value = Math.round(cursor.phase * 1000);
      ui.seek.setAttribute('aria-valuetext', phase + ' · ' + time);
      for (const [k, val] of Object.entries({
        inO: b?.inO,
        inC: b?.inC,
        outO: b?.outO,
        outC: b?.outC,
        wallO: b?.uptake,
        wallC: b ? -b.output : null,
        deltaO: b?.storedO,
        deltaC: b?.storedC,
      }))
        put(ui[k], fmt(val, 2));
      pressed(keys.dots, markers && !!b);
      pressed(keys.profile, profile);
      put(keys.profile.querySelector('span'), profile ? t('입체', 'Oblique') : t('두께', 'Profile'));
      put(keys.speed, (tr ? transitSpeed : speed) + '×');
      if (lastPlay !== st.motion) {
        lastPlay = st.motion;
        keys.play.innerHTML = icon(st.motion ? 'pause' : 'play', 15);
        keys.play.title = tr
          ? st.motion
            ? t('혈류 정지', 'Pause transit')
            : t('한 번 통과', 'Play one transit')
          : st.motion
            ? t('호흡 정지', 'Pause breath')
            : t('호흡 재생', 'Play breath');
        keys.play.setAttribute('aria-label', keys.play.title);
      }
    }
    function fit() {
      const mode = place();
      st.view = { ...S.Body.initialView(), ...(mode === 'chest' ? { yaw: -0.12 } : R.initial(mode)) };
      if (profile && mode === 'cell')
        Object.assign(st.view, { pitch: 1.27, yaw: 0, zoom: 1.11, profile: true });
      st.pan = false;
      st.focus = -1;
      st.part = null;
      lastScene = '';
    }
    function go(mode) {
      const tr = mode === 'transit';
      if (tr) {
        actions.play(false);
        st.motion = false;
      }
      profile = false;
      st.gasMode = mode;
      lastPlay = undefined;
      fit();
      for (const key of modes) pressed(keys[key], key === place());
      if (row) describe();
      actions.layersChanged();
    }
    const centerY = (h) => (h + head - foot) / 2;
    function camera(w, h) {
      const v = st.view,
        target = [0, 1.28, -0.014];
      const available = Math.max(60, h - head - foot);
      const scale = v.zoom * Math.min((w - 15) / 0.415, available / 0.44);
      const b = S.Body.frame({ ...v, x: 0, y: 0, zoom: 1 }, 0.795, 1.825);
      const [x, y] = b.project(target);
      return {
        ...v,
        x: v.x + 0.795 / 2 - x,
        y: v.y + y - 1.825 / 2 + (foot - head) / (2 * scale),
        zoom: scale / Math.min(w / 0.795, h / 1.825),
      };
    }
    function pan(dx, dy) {
      if (!view) return;
      const v = st.view;
      const extent = view.span * 0.56;
      v.x = clamp(v.x + dx / view.scale, -extent, extent);
      v.y = clamp(v.y - dy / view.scale, -extent, extent);
    }
    function zoom(factor, x, y) {
      if (!view) return;
      const v = st.view,
        k = clamp(v.zoom * factor, 0.58, 3.6) / v.zoom;
      const cx = view.w / 2,
        cy = head + view.h / 2;
      pan(((x ?? cx) - cx) * (1 / k - 1), ((y ?? cy) - cy) * (1 / k - 1));
      v.zoom *= k;
    }
    function landmarks() {
      const paths = ui.lines.children;
      const line = (i, a, b) => {
        const [x, y] = view.project(a),
          [u, v] = view.project(b);
        paths[i].setAttribute('d', `M${x} ${y}L${u} ${v}`);
      };
      const d = M.disc;
      line(0, [0, 0, -d.center / 2], [0, 0, d.center / 2]);
      line(1, [d.peak, 0, -d.thick / 2], [d.peak, 0, d.thick / 2]);
      line(2, [-d.peak, 0, -d.thick / 2], [-d.peak, 0, d.thick / 2]);
    }
    function overlay() {
      const mode = place();
      keys.track.hidden = mode !== 'vessel';
      keys.profile.hidden = mode !== 'cell';
      keys.dots.hidden = mode !== 'vessel';
      ui.legend.hidden = mode !== 'vessel' || tracking() || !markers || !row.flow || !st.labels;
      ui.lines.toggleAttribute('hidden', !profile || !st.labels);
      ui.ring.toggleAttribute('hidden', !tracking() || !st.labels);
      ui.tip.hidden = !st.labels || (!tracking() && (!row.flow || mode === 'vessel'));
      ui.bar.hidden = !micro();
      const tip =
        mode === 'cell'
          ? profile
            ? t('중앙 0.81 · 최대 2.52 µm', 'Center 0.81 · Peak 2.52 µm')
            : t('지름 7.82 µm', 'Diameter 7.82 µm')
          : mode === 'sac'
            ? t('폐포관 안쪽 · 17개 폐포', 'Duct interior · 17 alveoli')
            : t('폐 5개 엽 · 횡격막', 'Five lobes · diaphragm');
      put(ui.tip, tracking() ? t('통과 ', 'Transit ') + Math.round(passage * 100) + '%' : tip);
      put(
        ui.bottom.firstElementChild,
        tracking()
          ? t('추적 표시 · 이동 거리는 예시', 'Tracked cell · Illustrative distance')
          : !row.flow
            ? t('기체량 계산 불가', 'Infeasible mixture')
            : row.outside.length
              ? t('보행 자료 범위 밖 · 모의값', 'Outside walking range · simulation')
              : mode === 'chest'
                ? t('모의 호흡 · 폐를 누르면 폐포로', 'Simulated breath · Tap a lung to see alveoli')
                : mode === 'vessel'
                  ? t('혈관 절개 · 세포 이동은 예시', 'Cutaway · Illustrative transit')
                  : profile
                    ? t('적혈구 절반 단면', 'Half-cell section')
                    : t('문헌 기반 모형', 'Illustrative geometry'),
      );
    }
    function tick(coarse) {
      const visible = active(st);
      root.hidden = board.hidden = !visible;
      if (!visible) return;
      st.gasPlayback = { settings, profile, speed, transitSpeed, passage, markers, original };
      update();
      readout();
      const mode = st.gasMode;
      root.dataset.micro = String(micro());
      root.dataset.mode = mode;
      ui.scene.hidden = !micro();
      overlay();
      head = ui.field.offsetTop;
      foot = root.clientHeight - head - ui.field.clientHeight;
      if (!micro()) return;
      const moving = !!(coarse || st.motion || st.playing);
      const signature = [
        mode,
        ui.scene.clientWidth,
        ui.scene.clientHeight,
        window.devicePixelRatio,
        moving,
        profile,
        st.view.x,
        st.view.y,
        st.view.zoom,
        st.view.pitch,
        st.view.yaw,
        mode === 'cell' ? 0 : mode === 'sac' ? state.fraction : passage,
        markers,
        !!row.flow,
      ].join('/');
      if (signature !== lastScene) {
        view = film.draw(
          st.view,
          {
            phase: state.phase,
            transit: passage,
            track: tracking(),
            inflation: state.fraction,
            valid: markers && !!row.flow,
          },
          moving,
        );
        if (!view) return;
        frameCount++;
        lastScene = signature;
        const max = Math.min(88, view.w * 0.23) / view.scale;
        const base = 10 ** Math.floor(Math.log10(max));
        const unit = base * (max >= base * 5 ? 5 : max >= base * 2 ? 2 : 1);
        put(ui.bar, Number(unit.toPrecision(3)) + ' µm');
        ui.bar.style.width = unit * view.scale + 'px';
        if (profile) landmarks();
        if (tracking()) {
          const node = ui.ring.firstElementChild;
          const [x, y] = view.project(M.channel(M.marker(passage)));
          node.setAttribute('cx', x);
          node.setAttribute('cy', y);
          node.setAttribute('r', Math.max(9, 4.32 * view.scale + 2));
        }
      }
    }
    function move(seconds, phase, track) {
      // A sweep on either clock moves heart, breath and blood by the same
      // elapsed time. The other clocks wrap without resetting the cells.
      const wrap = (x) => x - Math.floor(x);
      st.beat = wrap(st.beat + (seconds * row.pulse) / 60);
      if (track) {
        if (seconds) st.breath = wrap(st.breath + seconds / row.breath.seconds);
        passage = phase;
      } else {
        if (seconds) passage = wrap(passage + seconds / row.bed.seconds);
        st.breath = phase;
      }
    }
    function position() {
      return tracking() ? passage : st.breath;
    }
    function seek(phase) {
      actions.play(false);
      st.motion = false;
      const duration = tracking() ? row.bed.seconds : row.breath.seconds;
      move((phase - position()) * duration, phase, tracking());
    }
    function advance(dt) {
      if (!row) return false;
      if (tracking()) {
        const end = Math.min(1, passage + (dt * transitSpeed) / row.bed.seconds);
        move((end - passage) * row.bed.seconds, end, true);
        if (end === 1) {
          st.motion = false;
          return true; // request a final high resolution frame
        }
      } else {
        const elapsed = dt * speed;
        move(elapsed, (st.breath + elapsed / row.breath.seconds) % 1, false);
      }
      return false;
    }
    function save(cycle, transit) {
      const data = transit ? T.csv(row) : G.csv(run, st.minute, settings, cycle);
      const a = document.createElement('a');
      a.download = (transit ? 'gas-transit-' : cycle ? 'gas-breath-' : 'gas-minutes-') + st.minute + '.csv';
      a.href = URL.createObjectURL(new Blob([data], { type: 'text/csv;charset=utf-8' }));
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }
    function slider(el) {
      if (!active(st)) return false;
      if (el === ui.seek) seek(el.valueAsNumber / 1000);
      else if (el === ui.method || el.id.startsWith('wga-set-')) {
        seek(position());
        if (el === ui.method) settings.method = el.value;
        else settings[el.id.slice(8)] = el.valueAsNumber;
        row = null;
      } else return false;
      return true;
    }
    function command(key) {
      if (!active(st)) return false;
      if (key === 'motion') key = 'ga-play';
      if (key === 'home') key = 'ga-home';
      if (!key.startsWith('ga-')) return false;
      const k = key.slice(3);
      if (modes.includes(k) || k === 'transit') go(k);
      else if (k === 'track' || k === 'pass') go(tracking() ? 'vessel' : 'transit');
      else if (k === 'home') fit();
      else if (k === 'profile' && st.gasMode === 'cell') {
        profile = !profile;
        fit();
      } else if (k === 'dots') markers = !markers;
      else if (k === 'play') {
        actions.play(false);
        if (position() === 1) seek(0);
        st.motion = !st.motion;
      } else if (k === 'start') seek(0);
      else if (k === 'peak') seek(tracking() ? 0.5 : row.breath.inspiratory);
      else if (k === 'end') seek(1);
      else if (k === 'speed') {
        if (tracking()) transitSpeed = transitSpeed === 1 ? 0.25 : transitSpeed * 2;
        else speed = speed === 1 ? 0.25 : speed * 2;
      } else if (k === 'undo') {
        seek(position());
        settings = { ...settings, perfusion: 100, pool: 100 };
        row = null;
      } else if (k === 'restore') {
        settings = { ...G.defaults };
        row = null;
      } else if (['csv', 'balance', 'cycle', 'transitCSV'].includes(k))
        save(k !== 'csv', k === 'transitCSV' || (k === 'cycle' && tracking()));
      else if (k === 'close') actions.command('preset-state');
      else if (k === 'back') {
        if (profile || st.view.zoom !== 1) go(st.gasMode);
        else if (tracking()) go('vessel');
        else if (st.gasMode === 'chest') actions.command('preset-state');
        else go(modes[modes.indexOf(st.gasMode) - 1]);
      } else return false;
      return true;
    }
    function open() {
      actions.play(false);
      original = st.motion;
      st.studyMode = 'gas';
      st.labels = true;
      st.levels = S.Body.presets.chest.slice();
      st.reveal = false;
      st.tall = false;
      settings = { ...G.defaults };
      markers = true;
      speed = 1;
      transitSpeed = 0.25;
      passage = 0.38;
      profile = false;
      run = row = state = view = null;
      go('vessel');
    }
    function close() {
      root.hidden = board.hidden = true;
      st.motion = original;
      st.gasMode = null;
      st.gasPlayback = null;
      lastScene = '';
      run = row = state = view = settings = null;
    }
    function info() {
      if (!active(st) || !row || !state) return null;
      return {
        mode: st.gasMode,
        micro: micro(),
        profile,
        playing: st.motion,
        markers,
        speed: tracking() ? transitSpeed : speed,
        transit: T.at(row.bed, passage),
        minute: row.t,
        settings: { ...settings },
        preview: preview(),
        row: { ...row },
        state: { ...state },
        view: { ...st.view },
        scale: micro() ? view?.scale : null,
        head,
        foot,
        render: film.info(),
      };
    }
    return {
      open,
      close,
      fit,
      camera,
      centerY,
      centerX: (w) => w / 2,
      micro,
      zoom,
      pan,
      tick,
      slider,
      command,
      advance,
      info,
      frames: () => frameCount,
      dual: () => false,
      bodyAt: () => false,
      center: (p) => p?.bounds?.center,
      options: () => ({ diaphragmOnly: true, tidal: row.tidal }),
      annotate: () => {},
      pick: (part) => {
        if (part?.layer === 5) actions.command('ga-sac');
      },
      dispose: () => film.dispose(),
    };
  }
  S.GasView = Object.freeze({ active, link, routes, markup, create });
})(globalThis.HWMStudio);
