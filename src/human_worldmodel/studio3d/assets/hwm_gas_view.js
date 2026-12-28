/* A single breath sampled inside one minute of the whole-body timeline.
 * The four scales share one phase and one gas ledger. Local sensitivity
 * controls never rewrite the user's day, prompts or reference person. */
(function (S) {
  'use strict';
  const { icon, btn } = S.WorldView;
  const G = S.Gas,
    R = S.GasRender,
    M = S.GasMesh;
  const { clamp } = S.Math;
  const names = {
    chest: ['가슴', 'Chest'],
    sac: ['폐포', 'Alveoli'],
    vessel: ['모세혈관', 'Capillary'],
    cell: ['적혈구', 'Red cell'],
  };
  const modes = Object.keys(names);
  const routes = ['#world/gas', ...modes.map((k) => '#world/gas/' + k)];
  const link = (st) => (st.gasMode === 'vessel' ? routes[0] : routes[modes.indexOf(st.gasMode) + 1]);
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
     <div id="wga-legend">
       <span class="wga-o">${t('O₂ → 혈액', 'O₂ → blood')}</span>
       <span class="wga-c">${t('CO₂ → 폐포', 'CO₂ → alveolus')}</span>
     </div>
     <div id="wga-tip"></div>
     <div id="wga-micro">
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
        <path d="M0 56H600M246 0V60" fill="none" stroke="#608296" stroke-dasharray="4 4"/>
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
      <span id="wga-volume"><small>${t('폐 팽창 ', 'Expansion ')}</small><span id="wga-ml"></span></span>
      ${tool('cycle', t('호흡 중 기체 이동량 CSV', 'Breath exchange CSV'), 'chart')}
    </div>
   </div>
  </section>`;
  }
  function boardMarkup(t) {
    const evidence = S.GasData.transfer.mae;
    const q = (key, ko, en) => `<div class="wga-row"><span>${t(ko, en)}</span><b id="wga-${key}"></b></div>`;
    return `<header class="wga-row"><strong>${t('한 번 숨쉴 때', 'Per breath')}</strong>
    <time id="wga-at"></time>${button('csv', t('분 단위 기체 흐름 CSV', 'Minute gas exchange CSV'), 'CSV')}</header>
   <article>
    <div class="wga-summary">
     <div class="wga-o"><span>${t('산소 흡수', 'O₂ uptake')}</span><div><b id="wga-uptake"></b> mL</div><small id="wga-uo"></small></div>
     <div class="wga-c"><span>${t('CO₂ 배출', 'CO₂ output')}</span><div><b id="wga-output"></b> mL</div><small id="wga-uc"></small></div>
    </div>
    <div class="wga-row"><span id="wga-cycleTime"></span><span id="wga-rer"></span></div>
   </article>
   <p id="wga-warn" role="status" hidden></p>
   <div class="wga-group">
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
    ${['ratio', 'uptake', 'ventilation', 'frequency']
      .map(
        (k) => `<div class="wga-control">
      <label for="wga-set-${k}">${t(...controls[k])}<b id="wga-value-${k}"></b></label>
      <input type="range" id="wga-set-${k}" min="${G.limits[k][0]}" max="${G.limits[k][1]}" step="${k === 'ratio' ? 0.01 : 1}">
     </div>`,
      )
      .join('')}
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
      markers = prior?.markers ?? true,
      original = prior?.original ?? false;
    if (active(st)) for (const mode of modes) pressed(keys[mode], mode === st.gasMode);
    let head = 0,
      foot = 0,
      frameCount = 0,
      lastPlay,
      lastScene = '';
    const preview = () => Object.keys(G.defaults).some((k) => settings[k] !== G.defaults[k]);
    function describe() {
      const q = row,
        g = q.flow;
      put(ui.at, at(run.start, q.t));
      put(ui.uptake, fmt(g?.uptake, 2));
      put(ui.output, fmt(g?.output, 2));
      put(ui.uo, fmt(q.u) + ' mL/min');
      put(ui.uc, fmt(q.c) + ' mL/min');
      put(ui.feO, g ? fmt(g.feO2, 2) + '%' : '—');
      put(ui.feC, g ? fmt(g.feCO2, 2) + '%' : '—');
      put(ui.cycleTime, fmt(q.breath.seconds, 2) + t('초 / 회', ' s / breath'));
      put(ui.rer, t('호흡교환율 ', 'RER ') + fmt(q.exchange, 3));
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
      keys.balance.disabled = keys.cycle.disabled = !g;
      keys.dots.disabled = !g;
      const d = Array.from(
        { length: 101 },
        (_, i) => `${i ? 'L' : 'M'}${i * 6} ${fmt(55 - 50 * G.at(q, i / 100).fraction, 2)}`,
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
      const phase = d.rising ? t('들숨', 'Inhale') : t('날숨', 'Exhale');
      const time = fmt(d.seconds, 2) + ' / ' + fmt(row.breath.seconds, 2) + t('초', ' s');
      put(ui.stage, phase);
      put(ui.time, time);
      put(ui.o, fmt(b?.uptake, 2));
      put(ui.c, fmt(b?.output, 2));
      put(ui.ml, fmt(d.volume, 0) + ' mL');
      ui.cursor.setAttribute('transform', 'translate(' + d.phase * 600 + ' 0)');
      ui.seek.value = Math.round(d.phase * 1000);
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
      put(keys.speed, speed + '×');
      if (lastPlay !== st.motion) {
        lastPlay = st.motion;
        keys.play.innerHTML = icon(st.motion ? 'pause' : 'play', 15);
        keys.play.title = st.motion ? t('호흡 정지', 'Pause breath') : t('호흡 재생', 'Play breath');
        keys.play.setAttribute('aria-label', keys.play.title);
      }
    }
    function fit() {
      const mode = st.gasMode;
      st.view = { ...S.Body.initialView(), ...(mode === 'chest' ? { yaw: -0.12 } : R.initial(mode)) };
      if (profile && mode === 'cell')
        Object.assign(st.view, { pitch: 1.27, yaw: 0, zoom: 1.11, profile: true });
      st.pan = false;
      st.focus = -1;
      st.part = null;
      lastScene = '';
    }
    function go(mode) {
      profile = false;
      st.gasMode = mode;
      fit();
      for (const key of modes) pressed(keys[key], key === mode);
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
      const mode = st.gasMode;
      keys.profile.hidden = mode !== 'cell';
      keys.dots.hidden = mode !== 'vessel';
      ui.legend.hidden = mode !== 'vessel' || !markers || !row.flow || !st.labels;
      ui.lines.toggleAttribute('hidden', !profile || !st.labels);
      ui.tip.hidden = !st.labels || !row.flow || mode === 'vessel';
      ui.bar.hidden = !micro();
      const tip =
        mode === 'cell'
          ? profile
            ? t('중앙 0.81 · 최대 2.52 µm', 'Center 0.81 · Peak 2.52 µm')
            : t('지름 7.82 µm', 'Diameter 7.82 µm')
          : mode === 'sac'
            ? t('폐포관 안쪽 · 17개 폐포', 'Duct interior · 17 alveoli')
            : t('폐 5개 엽 · 횡격막', 'Five lobes · diaphragm');
      put(ui.tip, tip);
      put(
        ui.bottom.firstElementChild,
        !row.flow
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
      st.gasPlayback = { settings, profile, speed, markers, original };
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
        mode === 'cell' ? 0 : mode === 'sac' ? state.fraction : state.phase,
        markers,
        !!row.flow,
      ].join('/');
      if (signature !== lastScene) {
        view = film.draw(
          st.view,
          { phase: state.phase, inflation: state.fraction, valid: markers && !!row.flow },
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
      }
    }
    function seek(phase) {
      actions.play(false);
      st.motion = false;
      const delta = phase - st.breath;
      st.beat = (st.beat + (delta * row.pulse) / row.rr) % 1;
      if (st.beat < 0) st.beat += 1;
      st.breath = phase;
    }
    function advance(dt) {
      if (!row) return false;
      const elapsed = dt * speed;
      st.breath = (st.breath + elapsed / row.breath.seconds) % 1;
      st.beat = (st.beat + (elapsed * row.pulse) / 60) % 1;
      return false;
    }
    function save(cycle) {
      const data = G.csv(run, st.minute, settings, cycle);
      const a = document.createElement('a');
      a.download = (cycle ? 'gas-breath-' : 'gas-minutes-') + st.minute + '.csv';
      a.href = URL.createObjectURL(new Blob([data], { type: 'text/csv;charset=utf-8' }));
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }
    function slider(el) {
      if (!active(st)) return false;
      if (el === ui.seek) seek(el.valueAsNumber / 1000);
      else if (el === ui.method || el.id.startsWith('wga-set-')) {
        seek(st.breath);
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
      if (modes.includes(k)) go(k);
      else if (k === 'home') fit();
      else if (k === 'profile' && st.gasMode === 'cell') {
        profile = !profile;
        fit();
      } else if (k === 'dots') markers = !markers;
      else if (k === 'play') {
        actions.play(false);
        if (st.breath === 1) seek(0);
        st.motion = !st.motion;
      } else if (k === 'start') seek(0);
      else if (k === 'peak') seek(row.breath.inspiratory);
      else if (k === 'end') seek(1);
      else if (k === 'speed') speed = speed === 1 ? 0.25 : speed * 2;
      else if (k === 'restore') {
        settings = { ...G.defaults };
        row = null;
      } else if (k === 'csv' || k === 'balance' || k === 'cycle') save(k !== 'csv');
      else if (k === 'close') actions.command('preset-state');
      else if (k === 'back') {
        if (profile || st.view.zoom !== 1) go(st.gasMode);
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
        speed,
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
