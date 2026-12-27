/* Right-leg exercise study. The agenda, the crank and the NIRS epoch
 * are independent. Reading a cohort signal cannot change a body state. */
(function (S) {
  'use strict';
  const O = S.MuscleOxygen,
    M = S.OxygenMesh,
    B = S.Body;
  const { icon, btn, research } = S.WorldView;
  const active = (st) => st.studyMode === 'oxygen';
  const names = [
    ['가쪽넓은근', 'Vastus lateralis', '허벅지 바깥', 'Outer thigh'],
    ['넙다리두갈래근 긴갈래', 'Biceps femoris · long head', '허벅지 뒤', 'Back thigh'],
    ['장딴지근 안쪽갈래', 'Medial gastrocnemius', '종아리 안', 'Inner calf'],
    ['앞정강근', 'Tibialis anterior', '정강이 앞', 'Shin'],
  ];
  const layers = [
    ['네 부위', '4 sites'],
    ['근육', 'Muscle'],
    ['혈관', 'Vessels'],
    ['뼈', 'Bones'],
  ];
  const abbr = S.MuscleOxygenData.sites;
  const sign = (v) => (v > 0 ? '+' : '') + v.toFixed(1).replace('-', '−');
  const tint = (v) => (v < -0.05 ? '#ffa183' : v > 0.05 ? '#83f1dc' : '#e6eef5');
  const stamp = (t) => Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
  function markup(t) {
    const tag = (k, ko, en, html = '', attr = '') => btn('oxy-' + k, t(ko, en), html, '', attr);
    return `<section id="w-oxygen" hidden aria-label="${t('다리 근육 산소와 혈중 젖산', 'Leg muscle oxygen and blood lactate')}">
      <div id="wmo-top">
        <strong>${icon('ergometer', 16)}${t('근육 산소', 'Muscle O₂')}</strong>
        <div id="wmo-mode">${O.modes.map((k, i) => tag('mode-' + k, ...layers[i])).join('')}</div>
        <div>${tag('context', '전신 보기', 'Show rider', '', 'hidden')}${research(t, 'oxygen')}${tag('wide', '화면 확장', 'Expand view', icon('arrow', 14))}</div>
      </div>
      <div id="wmo-space">
        <svg width="100%" height="100%" id="wmo-overlay" aria-hidden="true">
          <path fill="none" stroke="#aeece8" stroke-width="1.1" stroke-dasharray="3 3" id="wmo-lead"/>
          <circle id="wmo-whole" r="6" stroke="#a4f4e2" stroke-width="1.1" fill="#77ead526"/>
          <circle id="wmo-tip" r="9" fill="#10233077" stroke="#eeffff" stroke-opacity=".74"/>
          <circle id="wmo-dot" r="4" fill="white" stroke="#101921" stroke-width="1.5"/>
        </svg>
        <div id="wmo-signal" aria-live="polite">
          <strong id="wmo-label"></strong><b id="wmo-change"></b>
          <small id="wmo-iqr"></small><small id="wmo-level"></small>
        </div>
        <div id="wmo-pose">${tag('play', '페달 돌리기', 'Play crank', icon('play', 13))}
          <input type="range" min="0" max="100" value="28" step="0.1" id="wmo-crank" aria-label="${t('오른쪽 페달 위치', 'Right pedal position')}">
          ${tag('rate', '페달 재생 속도', 'Pedal playback speed', '¼×')}
          <small id="wmo-angle"></small>
        </div>
        ${tag('focus', '측정 부위 확대', 'Zoom to site', icon('focus', 15))}
        <div id="wmo-part"></div>
        <div id="wmo-day"></div>
      </div>
      <div id="wmo-dock">
        <div id="wmo-sites">${names.map(([ko, en, k, e], i) => tag('site-' + i, ko, en, `<span><i>${abbr[i]}</i>${t(k, e)}</span><b id="wmo-v${i}"></b>`)).join('')}</div>
        <div id="wmo-meter">
          <div id="wmo-exert">
            <span>${t('연구 부하', 'Study load')}</span><label><input type="number" min="1" max="4" step="0.5" id="wmo-load" aria-label="${t('연구 단계 부하 (W/kg)', 'Study power in W/kg')}"> W/kg</label>
            <small id="wmo-power"></small>
          </div>
          <div id="wmo-series">
            <svg viewBox="0 0 312 58" preserveAspectRatio="none" aria-hidden="true" id="wmo-curve"></svg>
            <input type="range" min="0" max="6" step="1" value="3" id="wmo-seek" aria-label="${t('운동 강도 단계', 'Power step')}">
            <div id="wmo-ticks" aria-hidden="true"></div>
          </div>
          <div id="wmo-blood">
            <span>${t('단계 말 젖산', 'End lactate')}</span><b id="wmo-lactate"></b>
            <small>mmol/L</small>
          </div>
        </div>
        <div id="wmo-controls">
          ${tag('fixed', '같은 15명만 비교', 'Compare the same 15 riders')}
          <span id="wmo-note"></span>
          ${tag('append', '이 단계까지 일정에 3분씩 추가', 'Add three minutes per stage through this load')}
          ${tag('match', '일정 부하와 가까운 단계', 'Nearest workload to this time', 'W', 'hidden')}
          ${tag('trace', '선택한 3분을 30초씩 보기', 'Inspect the three minutes in 30 s windows')}
        </div>
      </div>
    </section>`;
  }
  function create(host, st, actions) {
    const { t } = st.l;
    const root = host.querySelector('#w-oxygen');
    const ui = Object.fromEntries([...root.querySelectorAll('[id]')].map((el) => [el.id.slice(4), el]));
    const buttons = Object.fromEntries(
      [...root.querySelectorAll('button[data-w]')].map((el) => [el.dataset.w.slice(4), el]),
    );
    const set = (el, s) => {
      if (el.textContent !== s) el.textContent = s;
    };
    const press = (key, on) => buttons[key].setAttribute('aria-pressed', String(on));
    const pp = t('%p', 'pp');
    const base = () => ({ ...B.initialView(), yaw: -1.085, pitch: -0.053 });
    let state = null,
      frame = null,
      rider = null,
      context = null,
      orbit = base();
    let mode = 'sites',
      site = 0,
      index = 3,
      fixed = false,
      bin = null,
      phase = 28,
      rate = 0.25,
      focus = false;
    let avatar = false,
      light = false;
    let head = 0,
      foot = 0,
      reserved = 0,
      wasMoving = false,
      signature = '',
      locked = false,
      work = null,
      added = null;
    const appended = () => !!added && added.snapshot === st.history.at(-1) && added.events === st.events;
    const dual = () => active(st) && !reserved;
    const solo = () => active(st) && !!reserved && avatar;
    const bodyAt = (x) => solo() || (dual() && x < root.clientWidth / 2);
    const reset = () => {
      st.part = null;
      st.focus = -1;
    };
    function fit() {
      st.view = { ...B.initialView(), yaw: [-1.18, -2.59, 2.72, -0.63][site], pitch: -0.055 };
      st.pan = false;
      reset();
    }
    function current() {
      return O.workload(st.result.current, st.minute);
    }
    function open(fromGait) {
      actions.play(false);
      wasMoving = st.motion;
      st.motion = false;
      st.studyMode = 'oxygen';
      st.labels = true;
      st.tall = false;
      const now = current();
      index = now?.index ?? 3;
      site = 0;
      fixed = false;
      mode = 'sites';
      bin = null;
      focus = false;
      avatar = false;
      phase = now && fromGait != null ? (fromGait + 50) % 100 : 28;
      locked = now?.index != null;
      signature = '';
      rate = 0.25;
      orbit = base();
      fit();
    }
    function close() {
      st.motion = wasMoving;
      state = frame = rider = context = work = added = null;
      reset();
    }
    function choose(load) {
      index = load;
      locked = appended() && index <= added.index;
      if (locked) actions.setTime(added.start + 3 * (index + 1));
    }
    ui.load.addEventListener('blur', () => {
      if (state) ui.load.value = state.power.toFixed(1);
    });
    function slider(input) {
      if (!active(st)) return false;
      if (input === ui.crank) {
        st.motion = false;
        phase = input.valueAsNumber;
      } else if (input === ui.load) {
        if (input.validity.valid && Number.isFinite(input.valueAsNumber))
          choose(2 * (input.valueAsNumber - 1));
      } else if (input === ui.seek) {
        if (bin === null) choose(input.valueAsNumber);
        else bin = input.valueAsNumber;
      } else return false;
      return true;
    }
    function select(i) {
      site = i;
      if (!['muscle', 'sites'].includes(mode)) mode = 'sites';
      fit();
    }
    function command(k) {
      if (!active(st)) return false;
      if (k === 'motion') k = 'oxy-play';
      if (!k.startsWith('oxy-')) return false;
      k = k.slice(4);
      if (k === 'play') {
        actions.play(false);
        st.motion = !st.motion;
      } else if (k === 'rate') rate = rate === 0.25 ? 0.5 : rate === 0.5 ? 1 : 0.25;
      else if (k === 'fixed') fixed = !fixed;
      else if (k === 'append') {
        if (appended()) {
          added = null;
          locked = false;
          actions.undo();
        } else {
          if (O.ramp(st, st.minute, index).error) return true;
          bin = null;
          locked = true;
          added = actions.addCycling(index);
        }
        signature = '';
      } else if (k === 'match' && current()?.index != null) {
        index = current().index;
        locked = !locked;
        bin = null;
      } else if (k === 'trace') bin = bin == null ? 4 : null;
      else if (k === 'context') {
        avatar = !avatar;
        reset();
      } else if (k === 'focus') {
        focus = solo() || !focus;
        avatar = false;
        fit();
      } else if (/^site-[0-3]$/.test(k)) select(Number(k.at(-1)));
      else if (k.startsWith('mode-') && O.modes.includes(k.slice(5))) {
        mode = k.slice(5);
        reset();
      } else if (k === 'back') {
        if (st.part) reset();
        else if (solo()) avatar = false;
        else if (focus || st.view.zoom !== 1) {
          focus = false;
          fit();
        } else if (bin != null) bin = null;
        else actions.command('preset-state');
      } else return false;
      return true;
    }
    function advance(seconds) {
      phase = (phase + ((seconds * (work?.rpm ?? 90) * 100) / 60) * rate) % 100;
      return false;
    }

    function plot() {
      const detail = bin !== null;
      const rows = detail
        ? state.curve[index].sites[site].trace
        : state.curve.map((r) => r.sites[site].delta);
      const labels = rows.map((_, i) => (detail ? stamp(i * 30) : String(1 + i * 0.5)));
      const active = detail ? bin : index;
      const lo = Math.min(-3, ...rows.map((x) => x[0])),
        hi = Math.max(3, ...rows.map((x) => x[2]));
      const x = (i) => 7 + (i * 298) / (rows.length - 1);
      const y = (v) => 4 + (50 * (hi - v)) / (hi - lo);
      const points = (j) => rows.map((v, i) => x(i) + ',' + y(v[j]));
      const ink = tint(rows[active][1]);
      const ribbon = points(0).concat(points(2).reverse()).join(' ');
      ui.curve.innerHTML = `<path d="M0 ${y(0)}H312" stroke="#7594a5" stroke-dasharray="3,3"/>
        <path d="M${x(active)} 0V58" stroke="#b7dadc" stroke-opacity=".6"/>
        <polygon points="${ribbon}" fill="${ink}" fill-opacity=".16"/>
        <polyline points="${points(1).join(' ')}" vector-effect="non-scaling-stroke" stroke-width="1.7" stroke="${ink}" stroke-linejoin="round" fill="none"/>
        ${rows.map((v, i) => `<circle cx="${x(i)}" cy="${y(v[1])}" r="${i === active ? 4.2 : 2.3}" fill="${tint(v[1])}" stroke="#102331"/>`).join('')}`;
      ui.ticks.innerHTML = labels
        .map((l, i) => `<span style="left:${(100 * x(i)) / 312}%;" data-on="${i === active}">${l}</span>`)
        .join('');
      ui.seek.max = rows.length - 1;
      ui.seek.value = active;
      const range = detail ? stamp(state.start) + '–' + stamp(state.end) : state.power + ' W/kg';
      ui.seek.setAttribute(
        'aria-label',
        detail ? t('3분 안에서 30초 구간', '30 seconds within stage') : t('운동 강도 단계', 'Power step'),
      );
      ui.seek.setAttribute(
        'aria-valuetext',
        range + ' · ' + t(...names[site]) + ' ' + sign(rows[active][1]) + ' ' + pp,
      );
      ui.series.title = t(
        '준비운동 대비 변화 · 점은 중앙값, 띠는 중간 50%',
        'Change from warm-up · median and middle 50%',
      );
    }
    function update() {
      const trace = bin !== null,
        q = state.delta[site],
        n = q[3];
      const where = stamp(state.start) + '–' + stamp(state.end);
      for (let i = 0; i < 4; i++) {
        const u = state.delta[i][1];
        const b = buttons['site-' + i];
        set(ui['v' + i], sign(u) + ' ' + pp);
        b.style.setProperty('--site', tint(u));
        b.setAttribute('aria-label', t(...names[i]) + ' ' + sign(u) + ' ' + pp);
        press('site-' + i, site === i);
      }
      for (let k of O.modes) press('mode-' + k, k === mode);
      set(ui.label, t(...names[site]));
      set(ui.change, sign(q[1]) + ' ' + pp);
      ui.change.style.color = tint(q[1]);
      ui.dot.setAttribute('fill', tint(q[1]));
      set(ui.iqr, t('중간 50% ', 'IQR ') + sign(q[0]) + ' ~ ' + sign(q[2]));
      set(ui.level, (trace ? where : 'SmO₂ ' + state.level[site][1].toFixed(1) + '%') + ' · n=' + n);
      if (
        document.activeElement !== ui.load ||
        (ui.load.validity.valid && ui.load.valueAsNumber !== state.power)
      )
        ui.load.value = state.power.toFixed(1);
      const mass = st.result.current.person.mass;
      set(ui.power, Math.round(mass * state.power) + ' W');
      ui.exert.title = t('설정 체중으로 환산 · ', 'At the configured mass · ') + mass.toFixed(1) + ' kg';
      const lactate = state.lactate;
      set(ui.lactate, lactate[1].toFixed(2));
      ui.blood.title =
        t('귓불 혈중 젖산 · 중간 50% ', 'Earlobe lactate · middle 50% ') +
        lactate[0].toFixed(2) +
        '–' +
        lactate[2].toFixed(2) +
        ' mmol/L · n=' +
        lactate[3];
      set(
        buttons.fixed,
        fixed ? t('같은 15명', 'Same 15') : t('단계별 ' + lactate[3] + '명', 'Stage n=' + lactate[3]),
      );
      set(buttons.trace, trace ? t('강도별 보기', 'All loads') : t('30초씩', '30 s bins'));
      buttons.trace.title = buttons.trace.ariaLabel = trace
        ? t('7단계 운동 강도', 'Seven workloads')
        : t('선택한 3분을 30초씩 보기', 'Inspect the three minutes in 30 s windows');
      press('fixed', fixed);
      press('trace', trace);
      press('focus', focus);
      const applied = appended();
      const issue = applied ? null : O.ramp(st, st.minute, index).error;
      const duration = 3 * (index + 1);
      buttons.append.disabled = !!issue;
      set(
        buttons.append,
        applied
          ? t('추가 취소', 'Undo ride')
          : issue === 'ergometer'
            ? t('일정 50–200 W', 'Day 50–200 W')
            : issue
              ? t('일정 한도', 'Day limit')
              : t('일정에 ' + duration + '분 추가', 'Add ' + duration + ' min'),
      );
      const title = applied
        ? t('추가한 운동 취소', 'Undo this ride')
        : issue
          ? t(
              '하루 모형은 50–200 W, 최대 16개 일정, 24시간까지 지원합니다.',
              'Day model limits are 50–200 W, 16 entries and 24 hours.',
            )
          : t(
              '현재 일정 끝에 1 W/kg부터 3분씩 추가 · 90 rpm',
              'Append stages from 1 W/kg, 3 min each at 90 rpm',
            );
      buttons.append.title = buttons.append.ariaLabel = title;
      buttons.match.hidden = !work;
      if (work) {
        const outside = work.index == null;
        buttons.match.disabled = outside;
        set(
          buttons.match,
          (outside ? t('범위 밖 ', 'Outside ') : t('일정 ', 'Day ')) + Math.round(work.watts) + ' W',
        );
        buttons.match.title = buttons.match.ariaLabel =
          work.power.toFixed(2) +
          ' W/kg · ' +
          (outside
            ? t('비교 범위 1–4 W/kg', 'Range 1–4 W/kg')
            : t('가까운 강도 따라가기', 'Follow the nearest load'));
        press('match', !outside && locked);
      }
      set(ui.note, t('준비운동 대비 중앙값', 'Median vs warm-up') + ' · ' + where);
      set(
        ui.day,
        work?.index != null && locked
          ? t('일정과 가까운 강도', 'Nearest load on day') +
              ' · ' +
              Math.round(st.result.current.data.hr[st.minute]) +
              ' bpm'
          : t('훈련자 우세측 · 오른쪽 예시', 'Trained · dominant leg'),
      );
      ui.day.title = t(
        '훈련자 우세측 관측치 · 오른쪽 예시 · 일정의 심박수는 모의값',
        'Trained participants, dominant leg shown on the right. Daily heart rate is simulated.',
      );
      root.dataset.day = String(!!work);
      buttons.play.innerHTML = icon(st.motion ? 'pause' : 'play', 13);
      buttons.play.title = buttons.play.ariaLabel = st.motion
        ? t('페달 멈추기', 'Pause pedaling')
        : t('페달 돌리기', 'Play crank');
      set(buttons.rate, rate === 0.25 ? '¼×' : rate === 0.5 ? '½×' : '1×');
      buttons.rate.title = buttons.rate.ariaLabel =
        t('회전 재생 속도', 'Pedal speed') + ' · ' + (work?.rpm ?? 90) + ' rpm × ' + rate;
      plot();
    }
    function tick(moving = false) {
      if (!active(st)) {
        root.hidden = true;
        return;
      }
      root.hidden = false;
      work = current();
      if (locked && work?.index != null) index = work.index;
      const key = [
        site,
        mode,
        bin,
        fixed,
        index,
        st.motion,
        rate,
        focus,
        work?.watts,
        work?.rpm,
        st.result.current.person.mass,
        locked,
        appended(),
        st.minute,
        st.events.length,
        st.result.current.data.hr[st.minute],
      ].join('/');
      if (key !== signature) {
        state = O.read(index, fixed, bin);
        update();
        signature = key;
      }
      if (!rider || Math.abs(((phase + 50) % 100) - rider.phase) > 1e-7) rider = O.pose(phase);
      light = moving;
      frame = M.mesh(moving).frame(rider, state, site, mode);
      ui.crank.value = phase;
      const angle = Math.round(rider.markers[0].flex) + '°';
      set(ui.angle, t('무릎 ', 'Knee ') + angle);
      ui.crank.setAttribute('aria-valuetext', Math.round(3.6 * phase) + '° · ' + ui.angle.textContent);
      ui.part.hidden = !st.part;
      if (st.part) set(ui.part, st.part.name);
      const width = root.clientWidth;
      const split = width >= 372 && root.clientHeight < (width >= 430 ? 330 : 286);
      head = ui.top.offsetHeight + 9;
      foot = split ? 3 : ui.dock.offsetHeight + 11;
      reserved = split ? ui.dock.offsetWidth + 8 : 0;
      root.dataset.dual = String(dual());
      buttons.context.hidden = !split;
      if (split) {
        set(buttons.context, avatar ? t('다리', 'Leg') : t('전신', 'Rider'));
        buttons.context.title = buttons.context.ariaLabel = avatar
          ? t('다리 보기', 'Show leg')
          : t('전신 보기', 'Show rider');
      }
      ui.space.style.inset = head + 'px ' + reserved + 'px ' + foot + 'px 0';
    }
    const centerX = (w) => (w - reserved) / 2;
    const centerY = (h) => (h + head - foot) / 2;
    function aim(view, w, h, target, extent, inset = 0) {
      const basis = B.frame({ ...view, x: 0, y: 0, zoom: 1 }, 0.795, 1.825);
      const [x, y] = basis.project(target);
      const k =
        Math.min((w - reserved) / extent[0], Math.max(30, h - head - foot - inset) / extent[1]) * view.zoom;
      return {
        ...view,
        x: view.x + 0.795 / 2 - x - reserved / (2 * k),
        y: view.y + y - 1.825 / 2 + (foot - head - inset) / (2 * k),
        zoom: k / Math.min(w / 0.795, h / 1.825),
      };
    }
    function camera(w, h) {
      if (dual() || solo()) {
        const camera = aim(orbit, w, h, [0, 0.815, 0.005], [1.34, 2.04]);
        const levels =
          light && mode === 'sites'
            ? [0.54, 0.86, 0.42, 0, 0, 0, 0, 0]
            : light && mode === 'blood'
              ? [0.2, 0, 0.18, 0, 0, 0, 1, 1]
              : light && mode === 'muscle'
                ? [0.08, 1, 0.78, 0, 0, 0, 0, 0]
                : mode === 'blood'
                  ? B.presets.circulation
                  : mode === 'bone'
                    ? B.presets.skeleton
                    : mode === 'muscle'
                      ? B.presets.muscle
                      : [0.54, 0.86, 0.42, 0.22, 0.82, 0.8, 1, 0.36];
        const view = {
          camera,
          pose: rider,
          pedaling: null,
          levels,
          tissues: mode === 'sites' || mode === 'muscle' ? frame.tissues : null,
          plane: [0, 0, 0, 1],
          effects: [0, 0, 0, 0, 0, 0, 0, 0],
          reveal: false,
          part: 0,
        };
        context = { projection: B.frame(camera, w, h), view };
        if (solo()) return camera;
      } else context = null;
      const target = focus ? frame.pins[site] : [-0.086, 0.64, -0.038];
      return aim(st.view, w, h, target, focus ? [0.37, 0.44] : [0.848, 1.145]);
    }
    function annotate({ project, width, height }) {
      const show = st.labels && height - head - foot > 80;
      ui.overlay.style.display = show ? '' : 'none';
      ui.signal.hidden = !show;
      if (!show) return;
      const q = frame.pins[site];
      const [a, b] = project(q);
      const x = a + (dual() ? width : 0),
        y = b - head;
      const pin = (el, l, t) => {
        el.setAttribute('cx', l);
        el.setAttribute('cy', t);
      };
      ui.whole.style.display = dual() ? '' : 'none';
      if (dual()) {
        const [l, t] = context.projection.project(q);
        pin(ui.whole, l, t - head);
      }
      pin(ui.tip, x, y);
      pin(ui.dot, x, y);
      const left = ui.signal.offsetLeft + ui.signal.offsetWidth / 2,
        top = ui.signal.offsetTop + ui.signal.offsetHeight;
      ui.lead.setAttribute('d', 'M' + left + ' ' + top + 'v6L' + x + ' ' + y);
    }
    function center(p) {
      return M.mesh().ranges.has(p.key) ? M.mesh().anchor(p.key, rider) : frame.pins[site];
    }
    function info() {
      if (!state || !frame) return null;
      return {
        index,
        site,
        mode,
        fixed,
        bin,
        power: state.power,
        delta: state.delta,
        level: state.level,
        lactate: state.lactate,
        phase,
        rate,
        playing: st.motion,
        appended: appended(),
        dual: dual(),
        avatar: solo(),
        focus,
        part: st.part?.key ?? null,
        work,
        locked,
        count: M.mesh().ranges.size,
        triangles: frame.layer.triangles,
        zoom: orbit.zoom,
        yaw: orbit.yaw,
        angle: rider.markers[0].flex,
        revision: frame.revision,
        anchors: frame.pins,
      };
    }
    return {
      tick,
      open,
      close,
      fit,
      slider,
      command,
      advance,
      center,
      centerX,
      centerY,
      camera,
      annotate,
      info,
      dual,
      bodyAt,
      orbit: () => orbit,
      projection: () => context?.projection,
      resetOrbit: () => {
        orbit = base();
      },
      reference: () => context?.view,
      options: () =>
        solo() ? context.view : active(st) ? { pedaling: frame, effects: [0, 0, 0, 0, 0, 0, 0, 0] } : {},
      pick: (p) => {
        const i = O.sites.indexOf(p?.key);
        if (i >= 0 && i !== site) {
          site = i;
          signature = '';
        }
      },
    };
  }
  S.MuscleOxygenView = Object.freeze({ active, markup, create });
})(globalThis.HWMStudio);
