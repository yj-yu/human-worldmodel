/* One scheduled minute, two cameras. Study blocks have a distinct clock.
 * Only the daily layer accepts the virtual subject and their activity.
 */
(function (S) {
  'use strict';
  const H = S.RegionalHeat,
    M = S.ThermalMesh,
    B = S.Body;
  const { btn, icon, research } = S.WorldView;
  const active = (st) => st.studyMode === 'thermal';
  const sites = [
    ['머리', 'Head'],
    ['목', 'Neck'],
    ['가슴', 'Chest'],
    ['등', 'Back'],
    ['골반', 'Pelvis'],
    ['왼 위팔', 'L upper arm'],
    ['왼 아래팔', 'L forearm'],
    ['왼손', 'L hand'],
    ['오른 위팔', 'R upper arm'],
    ['오른 아래팔', 'R forearm'],
    ['오른손', 'R hand'],
    ['왼 허벅지', 'L thigh'],
    ['왼 종아리', 'L lower leg'],
    ['왼발', 'L foot'],
    ['오른 허벅지', 'R thigh'],
    ['오른 종아리', 'R lower leg'],
    ['오른발', 'R foot'],
  ];
  const tabs = [
    ['피부·심부', 'Layers'],
    ['혈관', 'Vessels'],
    ['열 교환', 'Flux'],
    ['땀샘', 'Sweat'],
    ['바람', 'Fan'],
    ['실측', 'Data'],
    ['두 환경 비교', 'Compare climates'],
  ];
  const captions = {
    layers: [
      ['피부', 'Skin'],
      ['심부 조직', 'Deep tissue'],
    ],
    vessels: [
      ['동맥혈', 'Arterial'],
      ['정맥혈', 'Venous'],
    ],
    exchange: [
      ['피부 혈류', 'Skin flow'],
      ['열 방출', 'Heat loss'],
    ],
    sweat: [
      ['발한 요구량', 'Sweat drive'],
      ['증발 한도', 'Capacity'],
    ],
    fan: [
      ['일정대로', 'As scheduled'],
      ['풍속 변경', 'Change air'],
    ],
    records: [
      ['실측 변화', 'Observed Δ'],
      ['모델 변화', 'Modeled Δ'],
    ],
  };
  const rooms = [
    ['한랭기 1', 'Cool 1'],
    ['한랭기 2', 'Cool 2'],
    ['온난기 1', 'Warm 1'],
    ['온난기 2', 'Warm 2'],
    ['목 선풍기', 'Neck fan'],
  ];
  const sign = (x, d = 1) => {
    if (!Number.isFinite(x)) return '—';
    const n = Math.abs(x).toFixed(d);
    return (+n === 0 ? '' : x > 0 ? '+' : '−') + n;
  };
  const show = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d).replace('-', '−') : '—');
  const left = '#78ecd9',
    right = '#ffb477';
  function markup(t) {
    const key = (k, ko, en, html, attr) => btn('ht-' + k, t(ko, en), html, '', attr);
    const select = (id, ko, en, options) =>
      `<select id="wht-${id}" title="${t(ko, en)}" aria-label="${t(ko, en)}">${options.map(([v, s]) => `<option value="${v}">${s}</option>`).join('')}</select>`;
    const ab = S.HeatPairView.markup(t);
    const ring = (id, color) =>
      `<g id="wht-${id}" stroke="${color}"><circle r="10" fill="#0b233c35"/><circle r="4.3" fill="${color}" stroke="#142131" stroke-width="1.9"/></g>`;
    const unit = (id) =>
      `<div class="wht-reading" id="wht-${id}"><span></span><strong></strong><small></small></div>`;
    return `<section hidden id="w-thermal" aria-label="${t('17개 부위의 체온과 열 교환', 'Regional temperatures and heat exchange')}">
      <div id="wht-top">
        <strong>${icon('heat', 17)}${t('체온', 'Body heat')}</strong>
        <div id="wht-modes">${H.modes.map((k, i) => key('mode-' + k, ...tabs[i], k === 'compare' ? 'A/B' : '')).join('')}</div>
        <div><span id="wht-basepaper">${research(t, 'thermal')}</span><span id="wht-paper" hidden>${research(t, 'scapula')}</span>${key('wide', '화면 확장', 'Expand view', icon('arrow', 14))}</div>
      </div>
      ${S.PatchStudy.markup(t)}
      <div id="wht-space">
        ${S.SweatView.markup(t)}
        <svg id="wht-guide" aria-hidden="true" width="100%" height="100%">
          <path id="wht-air" stroke="#aadaff" stroke-width="1.5" fill="none" stroke-linecap="round"/>
          <path id="wht-linkA" stroke="${left}" class="wht-lead" fill="none"/>
          <path id="wht-linkB" stroke="${right}" class="wht-lead" fill="none"/>
          ${Array.from({ length: 6 }, (_, j) => `<g id="wht-line${j}" fill="${j < 3 ? left : right}"><path fill="none" stroke="${j < 3 ? left : right}" opacity=".52"/><circle r="2.8" stroke="#0b2236"/></g>`).join('')}
          ${ring('pinA', left)}${ring('pinB', right)}
        </svg>
        <div id="wht-traces" hidden>${Array.from({ length: 6 }, (_, i) => key('ref-' + i, '부위 선택', 'Select region', '<small></small><b></b>')).join('')}</div>
        <div id="wht-cards">
          ${unit('first')}
          <div id="wht-target">
            ${select(
              'site',
              '신체 부위',
              'Body region',
              sites.map((s, i) => [i, t(...s)]),
            )}
            <span id="wht-caption"></span>
          </div>
          ${unit('last')}
        </div>
        <div id="wht-tools">
          ${key('change', '시작 대비 온도 변화', 'Temperature change from start', 'Δ°C')}
          ${key('play', '동작 재생', 'Play movement', icon('play', 14))}
          ${key('rotate', '앞뒤 전환', 'Front or back', icon('rotate', 15))}
          ${key('focus', '선택 부위 확대', 'Zoom to region', icon('focus', 15))}
          ${key('side', '다른 면 보기', 'Other pane', t('반대쪽', 'Swap'))}
        </div>
        <div id="wht-scale"><span></span><i></i><span></span></div>
        <div id="wht-alert" role="status" hidden></div>
      </div>
      <div id="wht-dock">
        <div id="wht-totals">${Array.from({ length: 4 }, (_, i) => `<div id="wht-k${i}"><small></small><b></b></div>`).join('')}</div>
        ${ab.summary}
        <div id="wht-series">
          <svg id="wht-chart" width="100%" height="100%" viewBox="0 0 500 56" aria-hidden="true" preserveAspectRatio="none"></svg>
          <div id="wht-times"><span></span><span></span><span></span></div>
          <input type="range" min="0" step="1" id="wht-seek" aria-label="${t('시간 이동', 'Move in time')}">
        </div>
        <div id="wht-readout">
          <div id="wht-fan" hidden>
            ${select('scope', '바람 적용 부위', 'Fan target', [[-1, t('전신', 'All sites')], ...sites.map((s, i) => [i, t(...s)])])}
            ${select(
              'speed',
              '바람을 쐴 때의 풍속',
              'Air speed during exposure',
              [0.1, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4].map((v) => [v, v.toFixed(1) + ' m/s']),
            )}
            ${key('pulse', '지금부터 5분간 바람 적용 후 이동', 'Apply airflow for the next five minutes and advance', t('지금부터 5분', 'Next 5 min'))}
          </div>
          <div id="wht-study" hidden>
            ${select(
              'room',
              '온도 실험 선택',
              'Experiment',
              H.fixtures.map((k, i) => [k, t(...rooms[i])]),
            )}
            ${select('hypothesis', '풍속과 목 보온 가정', 'Airflow and collar', [
              ['local', t('목 · 덮음', 'Neck · covered')],
              ['collar', t('목 · 노출*', 'Neck · bare*')],
              ['jos', t('전신 바람', 'All sites')],
            ])}
            ${key('prev', '이전 구간', 'Previous interval', '‹')}${key('next', '다음 구간', 'Next interval', '›')}
          </div>
          <span id="wht-note"></span>
          ${key('g-peak', '선택 부위 발한 요구량의 최고점으로 이동', 'Jump to peak demand at selected site', t('최고점', 'Peak'))}
          ${key('g-patch', '패치와 요오드 종이 실험', 'Sweat patch and iodine study', t('패치 실험', 'Patch study'))}
          ${key('climate', '기온·습도·풍속 일정', 'Edit room conditions', icon('heat', 14) + t('환경', 'Room'))}
          ${key('collar', '목 보온 전환', 'Toggle collar')}
          ${key('configure', '열 모델 설정', 'Thermal settings', icon('sliders', 14) + t('설정', 'Edit'))}
        </div>
        ${ab.tools}
        <div id="wht-config" hidden>
          <div>
            <label>${t('의복', 'Clothes')} ${select(
              'clo',
              '기본 단열량',
              'Uniform insulation',
              Array.from({ length: 16 }, (_, i) => [i / 10, (i / 10).toFixed(1) + ' clo']),
            )}</label>
            <label>${t('체지방', 'Fat')} ${select(
              'fat',
              '체지방 구간',
              'Body fat class',
              [10, 15, 20, 25, 30].map((v) => [v, v + '%']),
            )}</label>
            <label>${t('대사식', 'BMR')} ${select('sex', '기초 대사량 식', 'Basal metabolic rate equation', [
              ['male', t('남', 'Male')],
              ['female', t('여', 'Female')],
            ])}</label>
          </div>
          <div id="wht-transfer"></div>
          <small>${t('이 보기의 전체 일정에 적용 · 체액 계산과 분리 · 기온·습도는 환경에서 변경', 'Whole schedule in this view. Fluid balance stays separate. Choose Room to edit the climate.')}</small>
        </div>
        <div id="wht-weather" hidden>
          <div>
            <label>${t('기온', 'Air')}<span><input id="wht-degrees" type="number" min="20" max="42" step=".1" value="30" required> °C</span></label>
            <label>${t('습도', 'RH')}<span><input id="wht-rh" type="number" min="0" max="100" step="1" value="55" required> %</span></label>
            <label>${t('풍속', 'Speed')}<span><input id="wht-velocity" type="number" min=".1" max="4" step=".1" value=".4" required> m/s</span></label>
            <label>${t('시간', 'Time')}<span><input id="wht-duration" type="number" min="1" max="180" step="1" value="20" required> ${t('분', 'min')}</span></label>
            ${key('apply', '이 시각부터 일정에 반영', 'Add to schedule from this time', t('일정에 추가', 'Add to day'))}
          </div>
          <small id="wht-warn"></small>
        </div>
        <div id="wht-hint"></div>
      </div>
    </section>`;
  }

  function create(host, st, actions) {
    const root = host.querySelector('#w-thermal'),
      { t, at } = st.l;
    const ui = Object.fromEntries([...root.querySelectorAll('[id]')].map((el) => [el.id.slice(4), el]));
    const buttons = Object.fromEntries(
      [...root.querySelectorAll('[data-w]')].map((el) => [el.dataset.w.slice(3), el]),
    );
    const title = (el, s) => {
      el.title = s;
      el.setAttribute('aria-label', s);
    };
    const set = (el, s) => {
      if (el.textContent !== s) el.textContent = s;
    };
    const on = (k, v) => buttons[k].setAttribute('aria-pressed', String(v));
    const gland = S.SweatView.create(ui, buttons, t, st);
    const ab = S.HeatPairView.create(ui, buttons, st, actions, host.querySelector('#w-abBoard'));
    const prompt = host.querySelector('#w-prompt');
    const originalHint = prompt.placeholder;
    const example = t(
      '33도에서 습도 40%와 70%를 15분 비교해줘',
      'Compare 40% vs 70% humidity at 33°C for 15 min',
    );
    const comparing = () => mode === 'compare';
    const leftView = () => (comparing() ? st.view : orbit);
    const initial = () => ({ ...B.initialView(), yaw: -0.18, pitch: -0.022 });
    const minutes = t('분', ' min');
    let mode = 'layers',
      site = 2,
      focus = false,
      config = false,
      phase = 12,
      originalMotion = false;
    let added = null,
      weather = false,
      delta = false,
      windowAt = null,
      others = [];
    const appended = () => !!added && added.snapshot === st.history.at(-1) && added.events === st.events;
    let signature = '',
      day = null,
      run = null,
      wind = null,
      probe = null,
      frame = null,
      context = null;
    let posterior = false,
      orbit = initial(),
      pose = null,
      track = null,
      poseKey = '',
      head = 0,
      foot = 0,
      reserved = 0,
      side = 0;
    let trial = 'fan',
      hypothesis = 'local',
      block = 3,
      record = null,
      choices = {},
      fan = {},
      target = 1;
    let lab = false;
    const sweating = () => mode === 'sweat';
    const studies = () => mode === 'records';
    const dual = () => active(st) && !sweating() && !reserved;
    const bodyAt = (x) => dual() && x < root.clientWidth / 2;
    const resetOrbit = () => {
      orbit = initial();
      if (posterior) orbit.yaw += Math.PI;
    };
    const region = () => target;
    const marker = () => M.anchor(site, pose, posterior);
    function fit() {
      st.view = initial();
      if (posterior) st.view.yaw = Math.PI + 0.18;
      resetOrbit();
      if (!focus && !posterior && track?.group.riding) st.view.yaw = -1.11;
      else if (!focus && !posterior && track?.group.running) st.view.yaw = -0.64;
      orbit.yaw = st.view.yaw;
      st.pan = false;
      st.focus = -1;
      st.part = null;
    }
    function open(fromGait) {
      actions.play(false);
      originalMotion = st.motion;
      st.motion = false;
      st.labels = true;
      st.tall = false;
      st.studyMode = 'thermal';
      st.thermalRoute = '';
      mode = 'layers';
      lab = false;
      site = 2;
      focus = config = posterior = weather = delta = false;
      target = 1;
      signature = poseKey = '';
      phase = fromGait ?? 12;
      side = 0;
      trial = 'fan';
      hypothesis = 'local';
      block = 3;
      choices = { clo: 0.6, collar: false, fat: 15, sex: 'male' };
      fan = { at: Math.max(0, st.minute - 5), duration: 5, speed: 3 };
      track = S.WorldStride.sample(st.result.current, st.minute);
      fit();
    }
    function close() {
      gland.clean();
      ab.reset();
      prompt.placeholder = originalHint;
      lab = false;
      st.motion = originalMotion;
      st.thermalRoute = '';
      added = windowAt = day = wind = run = record = frame = context = track = pose = probe = null;
      st.part = null;
    }
    function changeMode(next, request = null) {
      const patch = next === 'patch';
      const previous = mode;
      if (patch) next = 'sweat';
      if (mode === next && lab === patch) {
        if (comparing() && request) actions.setTime(ab.open(request));
        return;
      }
      const resume = (lab || patch) && sweating() && next === 'sweat';
      if (sweating() && mode !== next) gland.clean();
      lab = patch;
      mode = next;
      weather = delta = false;
      windowAt = null;
      actions.play(false);
      st.motion = false;
      config = focus = false;
      side = 0;
      if (comparing()) {
        if (previous !== 'sweat') site = 3;
      } else if (studies()) {
        trial = 'fan';
        block = 3;
        hypothesis = 'local';
        site = 1;
      } else if (sweating()) {
        if (!resume && previous !== 'compare') site = 3;
      } else if (mode === 'fan') {
        site = target < 0 ? 1 : target;
        fan.at = Math.max(0, st.minute - 5);
      }
      posterior = lab || site === 3 || site === 1;
      track = studies() ? null : S.WorldStride.sample(st.result.current, st.minute);
      st.thermalRoute = lab
        ? '/patch'
        : sweating()
          ? '/sweat'
          : mode === 'fan'
            ? '/fan'
            : studies()
              ? '/records'
              : comparing()
                ? '/compare'
                : '';
      fit();
      actions.layersChanged();
      if (comparing()) actions.setTime(ab.open(request));
    }
    function valid(i) {
      return (
        !studies() ||
        (H.channels[i] != null && (trial === 'fan' ? hypothesis !== 'collar' || i === 1 : i !== 1))
      );
    }
    function name(i) {
      if (studies() && i === 5) return t('위팔', 'Upper arm');
      if (studies() && i === 6) return t('아래팔', 'Forearm');
      return t(...sites[i]);
    }
    function choose(i, aim = true) {
      // One arm channel per site. Both rendered arms refer to the same data.
      if (studies() && (i === 8 || i === 9)) i -= 3;
      if (!valid(i)) return;
      site = i;
      if (aim) {
        posterior = i === 3 || i === 1;
        fit();
      }
    }
    function slider(el) {
      if (!active(st)) return false;
      if (lab) return gland.study.slider(el);
      if (comparing() && ab.slider(el)) return true;
      if (el === ui.seek) {
        st.motion = false;
        if (studies()) block = el.valueAsNumber;
        else actions.setTime(el.valueAsNumber);
      } else if (el === ui.site) choose(+el.value);
      else if (el === ui.room || el === ui.hypothesis) {
        trial = ui.room.value;
        hypothesis = trial === 'fan' ? ui.hypothesis.value : 'jos';
        if (el === ui.room) {
          block = trial === 'fan' ? 3 : 6;
          if (trial === 'fan') hypothesis = 'local';
        }
        if (!valid(site) || el === ui.room) choose(trial === 'fan' ? 1 : 2);
      } else if (el === ui.scope) target = Number(el.value);
      else if (el === ui.speed) fan.speed = Number(el.value);
      else if (el === ui.fat || el === ui.clo || el === ui.sex) {
        choices[el.id.slice(4)] = el === ui.sex ? el.value : Number(el.value);
        day = null;
      } else return false;
      return true;
    }
    function apply() {
      const fields = [ui.degrees, ui.rh, ui.velocity, ui.duration];
      for (const input of fields) if (!input.reportValidity()) return;
      const [amount, humidity, air, duration] = fields.map((x) => x.valueAsNumber);
      const start = st.minute,
        end = start + duration;
      if (end > 1440) {
        set(ui.warn, t('하루 범위인 1,440분 안에서 설정하세요.', 'Stay within the 1,440-minute day.'));
        return;
      }
      if (st.events.some((e) => e.kind === 'heat' && e.at < end && e.at + e.duration > start)) {
        set(
          ui.warn,
          t(
            '기존 기온 일정과 겹칩니다. 시간이나 길이를 바꾸세요.',
            'A room event overlaps this interval. Change the start or duration.',
          ),
        );
        return;
      }
      added = actions.addHeat({ amount, humidity, air, duration });
      if (added) weather = false;
    }
    function command(k) {
      if (!active(st)) return false;
      if (lab && k === 'motion') return true;
      if (k === 'motion') k = 'ht-play';
      if (!k.startsWith('ht-')) return false;
      k = k.slice(3);
      if (k.startsWith('ab-') && comparing()) {
        ab.command(k.slice(3), site, choose, (event, replace) => {
          const result = actions.addHeat(event, event.at, replace);
          if (!result) return;
          added = result;
          changeMode('sweat');
        });
        return true;
      }
      if (k === 'mode-patch' || k === 'g-patch') {
        changeMode('patch');
        return true;
      }
      if (k === 'lab-reset') {
        posterior = true;
        fit();
        return true;
      }
      if (k === 'g-peak') {
        const index = gland.peak();
        if (index) actions.setTime(index);
        return true;
      }
      if (k.startsWith('lab-')) {
        if (k === 'lab-close') changeMode('sweat');
        else gland.study.command(k.slice(4));
        return true;
      }
      if (k.startsWith('g-')) {
        gland.handle(k.slice(2));
        return true;
      }
      if (k.startsWith('ref-')) {
        const i = others[Number(k.slice(4)) % 3];
        if (i != null) choose(i);
      } else if (k === 'change') delta = !delta;
      else if (k === 'climate') {
        if (appended()) {
          added = null;
          actions.undo();
        } else {
          weather = !weather;
          config = false;
          actions.play(false);
        }
      } else if (k === 'apply') apply();
      else if (k.startsWith('mode-') && H.modes.includes(k.slice(5))) changeMode(k.slice(5));
      else if (k === 'focus') {
        focus = !focus;
        fit();
      } else if (k === 'rotate') {
        posterior = !posterior;
        fit();
      } else if (k === 'side') side = 1 - side;
      else if (k === 'configure') {
        config = !config;
        weather = false;
      } else if (k === 'collar') {
        choices.collar = !choices.collar;
        day = null;
      } else if (k === 'play') {
        if (track || (sweating() && !lab)) {
          actions.play(false);
          st.motion = !st.motion;
        }
      } else if (k === 'pulse') {
        fan.at = st.minute;
        actions.setTime(fan.at + fan.duration);
      } else if (k === 'prev' || k === 'next') {
        block = Math.max(0, Math.min(record.series.length - 1, block + (k === 'prev' ? -1 : 1)));
      } else if (k === 'back') {
        if (lab) changeMode('sweat');
        else if (comparing() && ab.editing()) ab.command('cancel');
        else if (weather || config) config = weather = false;
        else if (sweating() && gland.back()) return true;
        else if (focus || st.view.zoom !== 1 || orbit.zoom !== 1) {
          focus = false;
          fit();
        } else if (mode !== 'layers') changeMode('layers');
        else actions.command('preset-state');
      } else return false;
      return true;
    }
    function advance(dt) {
      if (sweating() && !lab) gland.advance(dt);
      if (track) phase = S.WorldStride.advance(phase, track, dt * 0.45);
      return false;
    }
    function compute() {
      if (run !== st.result.current) {
        day = null;
        run = st.result.current;
        signature = '';
      }
      if (lab) {
        probe = { values: [null, null] };
        return;
      }
      if (studies()) {
        record = H.measured(trial, hypothesis);
        const r = record.series[block];
        probe = { values: [r.observed, r.model], r };
        return;
      }
      if (comparing()) {
        probe = ab.compute(run, choices);
        return;
      }
      if (!day) {
        day = H.trace(run, choices);
        wind = null;
        signature = '';
      }
      if (mode === 'fan') {
        const id = [fan.at, fan.speed, region()].join('/');
        if (!wind || wind.id !== id)
          wind = { ...H.trace(run, { ...choices, fan: { ...fan, region: region() } }), id };
      }
      probe = sweating() ? gland.inspect(day, st.minute, site) : H.pair(day, wind, mode, st.minute, delta);
    }

    ui.seek.addEventListener('pointerdown', (e) => {
      windowAt = Number(ui.seek.min);
      ui.seek.setPointerCapture(e.pointerId);
    });
    const release = () => {
      windowAt = null;
    };
    ui.seek.addEventListener('pointerup', release);
    ui.seek.addEventListener('pointercancel', release);
    ui.seek.addEventListener('lostpointercapture', release);
    function graph() {
      const measured = studies(),
        limit = measured ? record.series.length - 1 : run.n;
      const point = measured ? block : st.minute;
      const width = mode === 'fan' ? 30 : comparing() ? Math.max(60, ab.period().duration + 30) : 120;
      // Pin the exposure window while comparing nearby points. A moving
      // x axis would otherwise hide the beginning of a long trial.
      const interval = comparing() ? ab.period() : null;
      const desired =
        interval && point >= interval.at - 15 && point <= interval.end + 15
          ? interval.at - Math.floor((width - interval.duration) / 2)
          : point - Math.round(width * 0.45);
      const a = measured ? 0 : (windowAt ?? Math.max(0, Math.min(limit - width, desired)));
      const b = measured ? limit : Math.min(limit, a + width);
      const time = (x) => (measured ? 30 + 5 * x + minutes : at(run.start, x));
      const X = (x) => 6 + (488 * (x - a)) / (b - a);
      const series = [[], []],
        range = [[], []];
      for (let i = a; i <= b; i++) {
        if (measured) {
          const r = record.series[i];
          series[0].push(r.observed[site]);
          series[1].push(r.model[site]);
          range[0].push(r.low[site]);
          range[1].push(r.high[site]);
        } else {
          const v = comparing()
            ? ab.values(i)
            : sweating()
              ? gland.values(i)
              : H.pair(day, wind, mode, i, delta).values;
          for (let j = 0; j < 2; j++) series[j].push(v[j]?.[site]);
        }
      }
      const points = [...series.flat(), ...range.flat()].filter(Number.isFinite);
      let low = Math.min(...points),
        high = Math.max(...points);
      if (!points.length) {
        low = 0;
        high = 1;
      }
      const gap = comparing() && ab.field() === 'gap';
      if (gap) {
        low = Math.min(0, low);
        high = Math.max(0, high);
      }
      const margin = Math.max(
        comparing() ? (S.HeatPair.moisture(ab.field()) ? 0.03 : 0.08) : 0.2,
        0.06 * (high - low),
      );
      low -= margin;
      high += margin;
      const Y = (y, j) => {
        if (mode === 'exchange') {
          const { min, max } = M.scales.exchange[j];
          return Math.max(3, Math.min(53, 53 - (50 * (y - min)) / (max - min)));
        }
        return 53 - (50 * (y - low)) / (high - low);
      };
      const trace = (s, j, flip = false) => {
        const xy = [];
        for (let k = 0; k < s.length; k++)
          if (Number.isFinite(s[k])) xy.push(X(a + k).toFixed(1) + ',' + Y(s[k], j).toFixed(1));
        if (flip) xy.reverse();
        return xy.join(' ');
      };
      let svg = '<path d="M6 28H494M6 53H494" stroke="#284051" stroke-dasharray="4 4"/>';
      const span = (start, end, color) => {
        const x = Math.max(start, a),
          y = Math.min(end, b);
        if (y > x)
          svg += `<rect x="${X(x)}" width="${X(y) - X(x)}" height="56" fill="${color}" opacity=".15"/>`;
      };
      if (mode === 'fan') span(fan.at, fan.at + fan.duration, '#6fd5ff');
      else if (comparing()) {
        const { at, end } = ab.period();
        span(at, end, '#ad9afa');
        if (gap)
          svg += `<path d="M6 ${Y(0)}H494" stroke="#ced6d7" stroke-opacity=".65" stroke-dasharray="4 3"/>`;
      } else if (!measured) {
        for (const e of run.events)
          if (e.kind === 'heat' || S.Dynamics.events[e.kind].exercise)
            span(e.at, e.at + e.duration, e.kind === 'heat' ? '#ff8650' : '#88baf5');
      } else {
        svg += `<polygon points="${trace(range[0], 0)} ${trace(range[1], 0, true)}" fill="${left}" fill-opacity=".14"/>
          <path d="M6 ${Y(0, 0)}H494" stroke="#637d8b" stroke-dasharray="2 4"/>`;
      }
      svg += `<path d="M${X(point)} 0V56" stroke="#e2f7f7" stroke-width="1.25"/>`;
      series.forEach((s, j) => {
        const color = j ? right : left;
        svg += `<polyline points="${trace(s, j)}" stroke="${color}" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
        if (Number.isFinite(s[point - a]))
          svg += `<circle cx="${X(point)}" cy="${Y(s[point - a], j)}" r="${j ? 3.9 : 5}" fill="${color}" stroke="#122535"/>`;
      });
      ui.chart.innerHTML = svg;
      ui.seek.max = b;
      ui.seek.min = a;
      ui.seek.value = point;
      ui.seek.setAttribute('aria-valuetext', time(point));
      const pct = ((point - a) / (b - a)) * 100;
      for (const [i, v] of [a, point, b].entries()) set(ui.times.children[i], time(v));
      ui.times.children[1].style.left = Math.max(9, Math.min(91, pct)) + '%';
      ui.times.children[0].style.opacity = pct < 16 ? '0' : '1';
      ui.times.children[2].style.opacity = pct > 84 ? '0' : '1';
    }

    function drawPanel() {
      const study = studies(),
        breeze = mode === 'fan',
        exchange = mode === 'exchange';
      H.modes.forEach((k) => on('mode-' + k, k === mode));
      gland.toggle(sweating(), lab);
      root.dataset.compare = String(comparing());
      ab.toggle(comparing());
      prompt.placeholder = comparing() ? example : originalHint;
      if (lab) return;
      for (const [i, o] of [...ui.site.options].entries()) {
        o.disabled = !valid(i) || (study && (i === 8 || i === 9));
        o.hidden = o.disabled;
        set(o, name(i));
      }
      ui.site.value = site;
      ui.room.value = trial;
      ui.hypothesis.value = hypothesis;
      ui.hypothesis.hidden = trial !== 'fan';
      ui.fan.hidden = !breeze;
      ui.study.hidden = !study;
      ui.speed.value = String(fan.speed);
      ui.clo.value = String(choices.clo);
      ui.sex.value = choices.sex;
      ui.fat.value = String(choices.fat);
      buttons.configure.hidden = buttons.collar.hidden = study;
      buttons.change.hidden = study || breeze || exchange || sweating() || comparing();
      if (sweating()) buttons.collar.hidden = !config;
      buttons.climate.hidden = study || breeze;
      on('change', delta);
      on('climate', weather || appended());
      set(buttons.climate, appended() ? t('추가 취소', 'Undo room') : t('환경', 'Room'));
      title(
        buttons.climate,
        appended()
          ? t('추가한 기온 일정 취소', 'Undo room change')
          : t('기온·습도·풍속 일정', 'Edit room conditions'),
      );
      buttons.collar.disabled = !choices.clo;
      set(
        buttons.collar,
        choices.collar && choices.clo ? t('목 덮음', 'Covered') : t('목 노출', 'Bare neck'),
      );
      on('collar', !!(choices.clo && choices.collar));
      on('configure', config);
      on('focus', focus);
      on('rotate', posterior);
      ui.scope.value = String(target);
      buttons.pulse.disabled = st.minute + 5 > run.n;
      buttons.play.hidden = !track && !sweating();
      on('play', st.motion);
      buttons.play.innerHTML = icon(st.motion ? 'pause' : 'play', 14);
      title(buttons.play, st.motion ? t('동작 정지', 'Pause movement') : t('동작 재생', 'Play movement'));
      if (sweating())
        title(
          buttons.play,
          st.motion
            ? t('흐름 정지', 'Pause flow')
            : t('분비관의 흐름과 동작 재생', 'Play duct flow and movement'),
        );
      ui.config.hidden = !config;
      ui.series.hidden = config || weather || (comparing() && ab.editing());
      ui.weather.hidden = !weather;
      if (weather)
        set(
          ui.warn,
          at(run.start, st.minute) +
            t(
              '부터 추가 후 종료 시각으로 이동 · 맞바람이 있으면 해당 풍속 우선',
              ' start · Moves to the end · Scheduled wind takes precedence',
            ),
        );
      const read = (i, caption, value) => {
        const x = ui['k' + i];
        set(x.firstElementChild, caption);
        set(x.lastElementChild, value);
      };
      ui.alert.hidden = !probe.blocked;
      if (comparing()) {
        ab.describe(probe, site, name(site));
        ui.hint.hidden = true;
        readings();
        if (!ab.editing()) graph();
        return;
      }
      const data = probe.values.map((v) => v?.[site]);
      for (const [i, card] of [ui.first, ui.last].entries()) {
        const v = data[i],
          scale = M.scales[mode][i];
        set(card.children[0], t(...captions[mode][i]));
        const number = study || delta ? sign(v, 2) : show(v, sweating() ? 3 : exchange ? 0 : 2);
        set(card.children[1], number);
        set(card.children[2], scale.unit);
      }
      if (probe.blocked) {
        set(
          ui.alert,
          probe.blocked === 'vapor'
            ? t(
                '증발 조건을 벗어나 계산을 멈췄습니다. 기온 또는 습도를 낮춰 비교하세요.',
                'Vapor gradient reversed. Try a lower temperature or humidity.',
              )
            : probe.blocked === 'start'
              ? t('첫 1분이 지나면 열 교환이 표시됩니다.', 'Select a minute after the start for heat fluxes.')
              : t(
                  '계산 범위를 벗어났습니다. 앞 시간의 결과를 확인하세요.',
                  'Outside the model range. Check an earlier time.',
                ),
        );
      }
      const scale = M.scales[delta ? 'records' : mode][0];
      set(ui.scale.children[0], exchange ? '0 / −20' : String(scale.min));
      set(ui.scale.children[2], exchange ? '220 / 200' : scale.max + '°C');
      ui.scale.children[1].style.background =
        'linear-gradient(90deg,' + scale.colors.map((c) => '#' + c).join(',') + ')';
      if (study) {
        const { r } = probe;
        buttons.prev.disabled = block === 0;
        buttons.next.disabled = block === record.series.length - 1;
        set(ui.caption, t('모델 오차', 'Model error') + ' ' + sign(data[1] - data[0], 2) + '°');
        const room = trial === 'fan';
        read(
          0,
          room ? t('풍속계', 'Air speed') : t('기온', 'Air'),
          show(room ? r.air[3] : r.air[0], room ? 2 : 1) + (room ? ' m/s' : '°C'),
        );
        read(1, t('기준 실측', 'Baseline'), show(record.base[site], 2) + '°C');
        read(2, t('실측 중간 50%', 'Middle 50%'), sign(r.low[site]) + ' ~ ' + sign(r.high[site]));
        read(3, t('5분 평균', '5-min mean'), 'n = ' + record.n);
        set(ui.note, room ? 'Perugia' : 'La Rochelle');
        set(
          ui.hint,
          hypothesis === 'collar'
            ? t(
                '* 결과를 본 뒤 목 단열만 변경한 탐색 분석 · 경과 시간은 실험 기준',
                '* Exploratory change to neck insulation after scoring · Study time',
              )
            : t(
                '실험 시각 · 26~30분 대비 · 회색은 미측정 · 양팔은 같은 자료 · 띠는 실측 중간 50%',
                'Study time · Δ from min 26–30 · Gray unmeasured · Arms mirrored · Band shows middle 50%',
              ),
        );
      } else {
        const b = probe.budget;
        const watts = (x) => (Number.isFinite(x) ? Math.round(x) + ' W' : '—');
        set(
          ui.caption,
          delta
            ? t('시작 대비', 'From start')
            : breeze
              ? t('차이 ', 'Change ') + sign(data[1] - data[0], 2) + '°'
              : exchange
                ? t('면적당', 'Per m²')
                : mode === 'vessels'
                  ? t('동맥−정맥 ', 'A−V ') + sign(data[0] - data[1], 2) + '°'
                  : t('안팎 차이 ', 'Deep−skin ') + sign(data[1] - data[0], 1) + '°',
        );
        if (breeze) {
          read(0, t('바람 시작', 'Start'), at(run.start, fan.at));
          read(1, t('종료', 'End'), at(run.start, Math.min(run.n, fan.at + fan.duration)));
          read(2, t('기존 풍속', 'Day air'), show(b?.room.air) + ' m/s');
          read(
            3,
            t('피부 평균 차', 'Mean skin Δ'),
            probe.blocked ? '—' : sign(wind.points[st.minute].mean - probe.mean, 2) + '°C',
          );
        } else if (exchange) {
          read(0, t('건성 열 방출', 'Dry loss'), watts(b?.dry));
          read(1, t('증발 열 손실', 'Evaporation'), watts(b?.evaporation));
          read(2, t('호흡 열 손실', 'Respiration'), watts(b?.respiration));
          read(3, t('피부 혈류', 'Skin flow'), show(b?.perfusion, 2) + ' L/min');
        } else {
          read(0, t('평균 피부', 'Mean skin'), show(probe.mean, 2) + '°C');
          read(1, t('중앙 혈액', 'Central blood'), show(probe.central, 2) + '°C');
          read(2, t('열 생산', 'Generation'), watts(b?.generated));
          read(3, t('열 축적률', 'Heat storage'), b ? sign(b.stored, 0) + ' W' : '—');
        }
        const outside = b?.room;
        const ambient = outside
          ? show(outside.temperature) +
            '°C · ' +
            Math.round(outside.humidity) +
            '% · ' +
            show(outside.air) +
            ' m/s'
          : st.minute
            ? '—'
            : t('중립 초기값', 'Neutral start');
        set(ui.note, breeze ? '' : ambient);
        set(
          ui.transfer,
          b
            ? t('대사열 ', 'Heat ') +
                watts(b.generated) +
                ' − ' +
                t('피부 ', 'Skin ') +
                watts(b.dry + b.evaporation) +
                ' − ' +
                t('호흡 ', 'Resp. ') +
                watts(b.respiration) +
                ' ≈ ' +
                watts(b.stored) +
                ' · ' +
                t('떨림 ', 'Shivering ') +
                watts(b.shivering)
            : '—',
        );
        const caution = outside?.rateFloor
          ? t('기초대사 하한', 'Basal floor')
          : outside?.capped
            ? t('운동량 상한', 'Demand capped')
            : '';
        set(
          ui.hint,
          config
            ? ''
            : breeze
              ? t('바람 → ', 'Fan → ') +
                (target === -1 ? t('전신', 'All sites') : t(...sites[target])) +
                t(' · 푸른 구간만 변경 · ', ' · Blue interval only · ') +
                ambient
              : (caution ? caution + ' · ' : '') +
                (exchange
                  ? t(
                      '왼쪽 혈류와 오른쪽 열 방출은 각각 다른 눈금 · 열 방출은 증발 포함',
                      'Separate flow and flux scales · Heat loss includes evaporation',
                    )
                  : t(
                      '17부위 모형 · 절대 온도는 추정치 · 파랑은 운동, 주황은 더운 환경',
                      '17 regions · Simulated temperatures · Blue activity, orange heat',
                    )),
        );
      }
      if (sweating()) gland.describe(read, probe, name(site));
      ui.hint.hidden = config || weather;
      readings();
      if (!config && !weather) graph();
    }

    function tick(light) {
      if (!active(st)) {
        root.hidden = true;
        return;
      }
      root.hidden = false;
      if (run !== st.result.current) signature = '';
      const id = [
        mode,
        lab,
        site,
        st.minute,
        trial,
        block,
        hypothesis,
        choices.clo,
        choices.fat,
        choices.sex,
        choices.collar,
        fan.speed,
        fan.at,
        target,
        config,
        focus,
        posterior,
        st.motion,
        side,
        delta,
        weather,
        appended(),
        ab.signature(),
      ].join('/');
      if (id !== signature) {
        compute();
        const riding = track?.group.riding,
          running = track?.group.running;
        track = studies() || lab ? null : S.WorldStride.sample(run, st.minute);
        if (!track && (!sweating() || lab)) st.motion = false;
        if (
          !focus &&
          !posterior &&
          (!!track?.group.riding !== !!riding || !!track?.group.running !== !!running)
        )
          fit();
        drawPanel();
        signature = id;
      }
      const stance = [
        phase,
        track?.speed,
        track?.group.riding,
        track?.group.running,
        st.minute,
        mode,
        track?.cadence,
      ].join('/');
      if (stance !== poseKey) {
        pose = track ? S.ReachRig.walk(S.WorldStride.makePose(track, phase)) : null;
        poseKey = stance;
      }
      const split = root.clientHeight < 304;
      root.dataset.side = side ? 'right' : 'left';
      root.dataset.compact = String(split);
      buttons.side.hidden = !split || sweating();
      const height = ui.dock.offsetHeight;
      head = ui.top.offsetHeight + 10;
      foot = split ? 4 : height + 10;
      reserved = split ? ui.dock.offsetWidth + 9 : 0;
      ui.space.style.inset = head + 'px ' + reserved + 'px ' + foot + 'px 0';
      if (lab) {
        ui.patchView.style.top = head + 'px';
        reserved = gland.study.width();
        foot = 8;
      } else if (sweating()) {
        const top = ui.cards.offsetHeight + 6;
        ui.section.style.top = top + 'px';
        reserved += ui.section.offsetWidth;
        gland.draw();
      }
      const build = (i) =>
        comparing()
          ? ab.material(i, probe.values[i], site, pose)
          : M.material(mode, i, probe.values[i], site, pose, delta);
      frame = sweating() ? [build(0)] : [build(0), build(1)];
      if (lab) {
        frame[0].levels = [0.83, 0.83, 0.42, 0.5, 0, 0, 0, 0];
        delete frame[0].regional;
      }
      if (light) {
        for (const f of frame) if (f.regional?.tissue === 1) f.levels = [1, 0, 0, 0.7, 0, 0, 0, 0];
        for (const f of frame) if (f.regional?.tissue === 2) f.levels = [0.1, 0.92, 0.42, 0, 0.96, 0, 0, 0];
      }
    }

    const centerX = (w) => (w - reserved) / 2;
    const centerY = (h) => (h + head - foot + 17) / 2;
    function aim(view, w, h) {
      const narrow = w - reserved < 205;
      const entire = lab && h - head > (w - reserved) * 2.27;
      const pos = lab
        ? entire
          ? [0, 0.953, 0]
          : [0, 1.22, -0.09]
        : focus
          ? marker()
          : [0, track?.group.riding ? 0.815 : 0.855, 0];
      const basis = B.frame({ ...view, x: 0, y: 0, zoom: 1 }, 0.795, 1.825);
      const [x, y] = basis.project(pos);
      const span = lab
        ? entire
          ? [0.645, 2.43]
          : [0.62, 1.11]
        : focus
          ? [0.34, 0.45]
          : track?.group.riding
            ? [1.41, 2.03]
            : track?.group.running
              ? [1.44, 1.96]
              : track
                ? [1.11, 1.89]
                : [0.782, 1.79];
      const banner = lab ? 12 : ui.cards.offsetHeight + (narrow ? 4 : 2);
      const k =
        view.zoom * Math.min((w - reserved) / span[0], Math.max(38, h - head - foot - banner - 27) / span[1]);
      return {
        ...view,
        x: view.x + 0.795 / 2 - x - reserved / (2 * k),
        y: view.y + y - 1.825 / 2 + (foot - head - banner + 25) / (2 * k),
        zoom: k / Math.min(w / 0.795, h / 1.825),
      };
    }
    function camera(w, h) {
      if (dual()) {
        const v = aim(leftView(), w, h);
        context = { view: { ...frame[0], camera: v }, projection: B.frame(v, w, h) };
      } else context = null;
      return aim(st.view, w, h);
    }
    // A few linked readings make it possible to see distant sites respond
    // without moving the observation point or changing the airflow target.
    function readings() {
      const selected = [];
      if (sweating()) {
        others = [];
        return;
      }
      const consider = (candidates) => {
        for (const k of candidates) {
          if (k === site || !valid(k) || !probe.values.every((p) => Number.isFinite(p?.[k]))) continue;
          selected.push(k);
          return;
        }
      };
      if (studies()) {
        for (const k of posterior ? [1, 5, 6] : [1, 2, 5, 6]) if (selected.length < 3) consider([k]);
      } else {
        consider([1, 0]);
        consider(posterior ? [3, 4] : [2, 4]);
        consider([12, 13]);
      }
      others = selected;
      const activeDelta = studies() || delta,
        flux = mode === 'exchange';
      for (let i = 0; i < 6; i++) {
        const button = buttons['ref-' + i],
          k = others[i % 3],
          side = +(i >= 3);
        button.hidden = k == null;
        if (k == null) continue;
        const v = probe.values[side][k];
        if (comparing()) {
          const value = ab.format(v);
          set(button.firstElementChild, name(k));
          set(button.lastElementChild, value);
          title(button, name(k) + ' · ' + (side ? 'B ' : 'A ') + value + ' ' + ab.unit());
          continue;
        }
        const unit = M.scales[mode][side].unit;
        const number = activeDelta ? sign(v, 2) : show(v, flux ? 0 : 2);
        set(button.firstElementChild, name(k));
        set(button.lastElementChild, number + (flux ? '' : '°'));
        title(button, name(k) + ' · ' + t(...captions[mode][side]) + ' ' + number + ' ' + unit);
      }
    }
    function lines(width, currentFrame) {
      const w = width * 2,
        h = ui.space.clientHeight;
      const visible =
        st.labels &&
        dual() &&
        !focus &&
        width >= 293 &&
        h >= 245 &&
        others.length > 0 &&
        st.view.zoom < 1.23 &&
        leftView().zoom < 1.23 &&
        !track?.group.riding;
      ui.traces.hidden = !visible;
      const start = ui.cards.offsetHeight + 46,
        end = h - 58;
      for (let i = 0; i < 6; i++) {
        const k = others[i % 3],
          node = ui['line' + i],
          button = buttons['ref-' + i];
        node.style.display = 'none';
        if (!visible || k == null) continue;
        const j = i % 3,
          second = i >= 3;
        const y0 = start + ((end - start) * j) / (others.length > 1 ? others.length - 1 : 1);
        const anchor = M.anchor(k, pose, posterior);
        const projection = second ? currentFrame : context.projection;
        const q = projection.project(anchor);
        const x = q[0] + (second ? width : 0),
          y = q[1] - head;
        const x0 = second ? w - 81 : 81;
        const fits =
          y >= ui.cards.offsetHeight &&
          y <= h - 16 &&
          q[0] > 15 &&
          q[0] < width - 15 &&
          (second ? x0 - x : x - x0) > 23;
        button.hidden = !fits;
        if (!fits) continue;
        button.style.top = y0 + 'px';
        node.style.display = '';
        node.firstElementChild.setAttribute(
          'd',
          'M' + x0 + ' ' + y0 + 'h' + (second ? -13 : 13) + 'L' + x + ' ' + y,
        );
        node.lastElementChild.setAttribute('cx', x);
        node.lastElementChild.setAttribute('cy', y);
      }
    }
    function annotate(current) {
      if (lab) {
        gland.study.annotate(current);
        return;
      }
      const width = current.width,
        px = marker(),
        guide = ui.guide;
      guide.style.display = st.labels ? '' : 'none';
      lines(width, current);
      if (!st.labels) return;
      const windAt =
        mode === 'fan' ? probe.second?.room.fan : studies() && trial === 'fan' && probe.r.air[3] > 1;
      ui.air.style.display = 'none';
      for (let i = 0; i < 2; i++) {
        const pin = i ? ui.pinB : ui.pinA,
          link = i ? ui.linkB : ui.linkA;
        const show = dual() || side === i;
        pin.style.display = link.style.display = show ? '' : 'none';
        if (!show) continue;
        const f = i || !dual() ? current : context.projection;
        let [x, y] = f.project(px);
        const dx = dual() && i ? width : 0;
        x += dx;
        y -= head;
        pin.setAttribute('transform', 'translate(' + x + ' ' + y + ')');
        const card = i ? ui.last : ui.first;
        const start = ui.cards.offsetLeft + card.offsetLeft + card.offsetWidth / 2;
        const bottom = ui.cards.offsetTop + card.offsetTop + card.offsetHeight;
        link.setAttribute('d', 'M' + start + ' ' + bottom + 'v4L' + x + ' ' + y);
        if (windAt && i === 1) {
          ui.air.style.display = '';
          const all = studies() ? hypothesis === 'jos' : target < 0;
          const targets = all ? [1, 2, 4, 11, 14, 12, 15] : [studies() ? 1 : target];
          let d = '';
          for (const k of targets) {
            const [x0, y0] = f.project(M.anchor(k, pose, posterior)),
              cx = x0 + dx,
              cy = y0 - head;
            const n = all ? 0 : 2,
              dir = x0 < width * 0.62 ? 1 : -1;
            for (let j = -n; j <= n; j++) {
              const start = cx + dir * Math.min(85, width * 0.26),
                row = cy + 5 * j;
              d +=
                'M' +
                start +
                ' ' +
                (cy + 9 * j) +
                ' Q' +
                (cx + dir * 32) +
                ' ' +
                row +
                ' ' +
                (cx + dir * 10) +
                ' ' +
                row;
            }
          }
          ui.air.setAttribute('d', d);
        }
      }
    }
    function info() {
      if (!active(st) || !probe) return null;
      return {
        mode,
        site,
        focus,
        delta,
        weather,
        appended: appended(),
        minute: st.minute,
        choices,
        dual: dual(),
        playing: st.motion,
        sweat: sweating() ? gland.info() : null,
        phase,
        posterior,
        region: region(),
        fans: { ...fan },
        track: !!track,
        values: probe.values.map((x) => x?.[site] ?? null),
        blocked: probe.blocked,
        mean: probe.mean,
        central: probe.central,
        budget: probe.budget,
        study: studies() ? { trial, hypothesis, block, minute: probe.r.minute, n: record.n } : null,
        anchor: marker(),
        comparison: comparing() ? ab.info(probe, site) : null,
        yaw: leftView().yaw,
        zoom: leftView().zoom,
      };
    }
    // Preserve controls during a language change. Do not keep old DOM nodes,
    // time series or a second copy of the person's day in the renderer.
    function snapshot() {
      if (!active(st)) return null;
      return {
        mode,
        site,
        lab,
        focus,
        config,
        phase,
        originalMotion,
        added,
        weather,
        delta,
        posterior,
        orbit,
        side,
        trial,
        hypothesis,
        block,
        choices,
        fan,
        target,
        gland: gland.snapshot(),
        ab: ab.snapshot(),
        inputs: Object.fromEntries(
          [...root.querySelectorAll('input[type=number]')].map((el) => [el.id, el.value]),
        ),
      };
    }
    function restore(state) {
      ({
        mode,
        site,
        lab,
        focus,
        config,
        phase,
        originalMotion,
        added,
        weather,
        delta,
        posterior,
        orbit,
        side,
        trial,
        hypothesis,
        block,
        choices,
        fan,
        target,
      } = state);
      for (const [id, value] of Object.entries(state.inputs)) root.querySelector('#' + id).value = value;
      gland.restore(state.gland);
      ab.restore(state.ab);
      track = studies() || lab ? null : S.WorldStride.sample(st.result.current, st.minute);
    }
    return {
      snapshot,
      restore,
      compare: (request) => changeMode('compare', request),
      dispose: gland.clean,
      tick,
      open,
      close,
      fit,
      slider,
      command,
      advance,
      center: marker,
      centerX,
      centerY,
      camera,
      annotate,
      info,
      dual,
      bodyAt,
      orbit: leftView,
      projection: () => context?.projection,
      resetOrbit: () => (comparing() ? fit() : resetOrbit()),
      reference: () => context?.view,
      options: () => (active(st) ? frame[dual() ? 1 : side] : {}),
      pick: (p) => {
        if (!lab && p?.region != null) choose(p.region, false);
      },
    };
  }
  S.ThermalView = Object.freeze({ active, markup, create });
})(globalThis.HWMStudio);
