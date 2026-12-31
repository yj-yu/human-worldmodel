/* A second-resolved, reversible view of the current day. No separate
 * recovery model, fabricated measurements or writable profile here. */
(function (S) {
  'use strict';
  const B = S.Body,
    M = S.LiveMotion,
    P = S.LiveMotionPlot,
    Compare = S.MotionCompareView,
    Split = S.MotionLayers,
    F = S.MuscleFollowView,
    U = S.SoleView,
    V = S.WorldView;
  const active = (st) => st.studyMode === 'liveMotion';
  const button = (key, label, html = label, cls = '') => V.btn('mv-' + key, label, html, cls);
  const ic = (key, size = 16) => V.icon(key, size);
  const keys = ['hr', 'breaths', 'oxygen', 'cadence'];
  const rates = [0.25, 1, 4, 15, 60];
  const studyRates = [...rates, 300, 900];
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const numerical = (row, meta, k) => row[k].toFixed(meta[k][2]);
  function trigger(t) {
    return button(
      'open',
      t('동작과 심폐를 초 단위로 재생', 'Play movement and cardiorespiratory changes in seconds'),
      ic('walk') +
        '<span>' +
        t('실시간 전신', 'Body in motion') +
        '</span><b>' +
        t('걸음 · 심박 · 호흡', 'Steps · HR · breaths') +
        '</b>' +
        ic('more', 14),
      'w-lv-open wmv-launch',
    );
  }
  function markup(t) {
    const m = P.metrics(t);
    const systems = {
      state: 'human',
      muscle: 'biceps',
      skeleton: 'bone',
      circulation: 'vessels',
      chest: 'lungs',
      tract: 'void',
    };
    const jump = [
      [-6, '−6s'],
      [0, t('종료', 'Stop')],
      [30, '+30s'],
      [60, '+60s'],
      [120, '+2m'],
    ];
    const seek = t('초 단위로 시각 이동', 'Seek in seconds');
    return `<section id="w-move" hidden aria-label="${t('실시간 전신', 'Body in motion')}">
     <div class="wmv-top">
      <b>${ic('walk')}<span>${t('실시간 전신', 'Body in motion')}</span></b>
      ${Split.title(t, button, ic)}
      <div id="wmv-labtitle">${t('평지 5분 · 내 설정', 'Level walk · 5 min')}</div>
      <div id="wmv-break-title">${t('식후 6시간', 'Meals · 6h')}</div>
      <select id="wmv-bout" aria-label="${t('운동 구간 선택', 'Select exercise')}"></select>
      ${button('fit', t('시점 초기화 (0)', 'Reset camera (0)'), ic('reset'))}
      ${button('hd', t('정지 장면의 해상도와 축척 표시 전환', 'Pause and toggle high resolution with scale bars'), 'HD', 'wmv-inspect')}
      ${button('png', t('3D 장면과 축척을 PNG로 저장', 'Save the 3D view with scale bars as PNG'), 'PNG', 'wmv-inspect')}
      ${button('wide', t('화면 확장 또는 복귀', 'Toggle expanded view'), ic('focus'))}
      ${button('back', t('현재 분에서 닫기', 'Close at this minute'), ic('close'))}
     </div>
     <div id="wmv-layers">${Object.entries(P.layers(t))
       .map(([k, v]) => button('layer-' + k, v, ic(systems[k]) + '<b>' + v + '</b>', 'wmv-system'))
       .join(
         '',
       )}${button('follow', t('근육 따라가기', 'Follow a muscle'), ic('pin', 14) + '<span>' + t('추적', 'Follow') + '</span>')}${U.switcher(t, button, ic)}${Split.toggle(t, button, ic)}${button('duo', t('두 전신의 속도와 상태 비교', 'Compare two bodies at different speeds'), ic('pair', 14) + '<span>' + t('비교', 'Compare') + '</span>')}</div>
     ${S.BiteTraceView.tools(t)}
     ${Split.tools(t, button, ic)}
     <div id="wmv-field">
      <span id="wmv-scale-a" class="wmv-scale" hidden></span>
      <span id="wmv-scale-b" class="wmv-scale" hidden></span>
       ${Split.overlay(t)}
       ${S.MotionCatalog.panel(t, button, ic)}
       ${Compare.overlay(t)}
       ${S.MotionTract.markup(t)}
       ${S.MotionSipView.overlay(t)}
       ${S.MotionBiteView.overlay(t)}
       ${S.BiteTraceView.overlay(t)}
       ${F.overlay(t, button, ic)}
       ${U.overlay(t, button, ic)}
       <svg id="wmv-lines" aria-hidden="true">${keys.map((k) => `<g style="color:${m[k][3]}"><path/><circle r="3.5"/></g>`).join('')}</svg>
       ${keys
         .map(
           (k) => `<div class="wmv-cell wmv-${k}" style="--tone:${m[k][3]}">
          ${button('metric-' + k, m[k][0] + ' · ' + m[k][1], `${k === 'oxygen' ? '<span class="wmv-uptake">' + m[k][0] + '</span><span class="wmv-vo2">VO₂</span>' : '<span>' + m[k][0] + '</span>'}<strong id="wmv-${k}"></strong><small>${m[k][1]}</small>`)}
       </div>`,
         )
         .join('')}
       <div id="wmv-feet"><span>${t('오른발', 'Right')}</span><span>${t('왼발', 'Left')}</span></div>
     </div>
     <div id="wmv-controls">
       <div class="wmv-time"><strong id="wmv-time"></strong><b id="wmv-phase"></b><span id="wmv-delta"></span></div>
       <div class="wmv-play">
        ${button('play', t('재생 또는 멈춤', 'Play or pause'), ic('play'))}
        <input id="wmv-bite" type="range" min="0" max="1" step="any" aria-label="${t('한입 동작 시간', 'Bite motion time')}">
        <input id="wmv-sip" type="range" min="0" max="1" step="any" aria-label="${t('한 모금 동작 시간', 'Sip motion time')}">
        <input id="wmv-drain" type="range" min="0" max="1" step="any" aria-label="${t('배뇨 재생 시간', 'Void replay time')}">
        <input id="wmv-second" type="range" min="0" max="1" step=".1" aria-label="${seek}">
        ${button('speed', t('재생 속도', 'Playback rate'), '1×')}
       </div>
       <div id="wmv-jump">${button('start', t('시작', 'Start'))}${jump.map(([s, label]) => button('at-' + s, t('종료 기준 ', 'From stop ') + label, label)).join('')}</div>
     </div>
   </section>`;
  }
  function boardHTML(t, m) {
    const ledgers = [
      ['beats', t('박동', 'Beats')],
      ['breathCount', t('호흡', 'Breaths')],
      ['oxygenL', t('산소 섭취', 'Oxygen used')],
      ['airL', t('환기', 'Air moved')],
      ['steps', t('걸음', 'Steps')],
    ];
    return `${button('duo-day-open', t('내 일정에 걷기를 더해 비교', 'Add walking breaks to my day'), ic('walk', 14) + ' ' + t('내 일정에 걷기 추가', 'Add walks to my day'))}${button('duo-breaks-open', t('식후 6시간 걷기 비교', 'Compare six hours after breakfast'), ic('walk', 14) + ' ' + t('식후 걷기와 앉기', 'Meals and walking breaks'))}${S.MotionTract.details(t)}${Compare.board(t)}${U.board(t, button)}${F.board(t, button)}<div class="wmv-row"><b>${t('현재 상태', 'Current state')}</b><small>${t('모의값', 'Simulated')}</small></div>
   <div id="wmv-title" class="wmv-row">
    <select id="wmv-signal" aria-label="${t('그래프에 표시할 지표', 'Quantity to plot')}">${Object.entries(m)
      .map(([k, v]) => `<option value="${k}">${v[0]}</option>`)
      .join('')}</select>
    <div><strong id="wmv-value"></strong> <small id="wmv-unit"></small></div>
   </div>
   <div class="wmv-axis"><div id="wmv-chart"></div><input id="wmv-graph" type="range" step=".1" aria-label="${t('곡선에서 시각 선택', 'Seek on the curve')}"></div>
   <div class="wmv-row wmv-legend"><span>${t('운동 구간', 'Exercise')}</span><span id="wmv-extrema"></span></div>
   <div id="wmv-mini">${['flow', 'stroke', 'ventilation', 'tidal'].map((k) => button('metric-' + k, m[k][0], `<span>${m[k][0]}</span><b id="wmv-${k}"></b> <small>${m[k][1]}</small>`)).join('')}</div>
   <div id="wmv-activity">
    <div class="wmv-row"><b>${t('표면 근전도', 'Surface EMG')}</b><small id="wmv-speedRef"></small></div>
    <div id="wmv-bars"></div>
    ${button('choose', t('근육 선택해서 따라가기', 'Choose a muscle to follow'), ic('pin', 14) + t('근육 따라가기', 'Follow a muscle'))}
    <p id="wmv-emg-note"></p>
   </div>
   <div class="wmv-row"><b>${t('최근 6초', 'Last 6 seconds')}</b><small>${t('계산된 주기', 'Model cycles')}</small></div>
   <div class="wmv-strip">
    <div>${t('박동<br>호흡<br>걸음', 'Beats<br>Breaths<br>Steps')}</div>
    <svg id="wmv-ticks" viewBox="0 0 300 33" preserveAspectRatio="none" aria-hidden="true">
     <path stroke="#ff8a96"/><path stroke="#78e4cd"/><path stroke="#f1bc77"/>
    </svg>
   </div>
   <div class="wmv-row"><b id="wmv-period"></b><small id="wmv-from"></small></div>
   <dl class="wmv-totals">${ledgers.map(([k, v]) => `<div><dt>${v}</dt><dd id="wmv-total-${k}"></dd></div>`).join('')}</dl>
   <p id="wmv-caution"></p>
   ${button('compare', t('같은 운동의 회복식 비교', 'Compare recovery rules'), ic('pulse') + ' ' + t('같은 운동의 회복식 비교', 'Compare recovery rules'))}
   <details><summary>${t('계산 방법과 범위', 'Methods and scope')}</summary>
    <p>${t('하루 모형이 매 분 정하는 목표와 시간 상수를 이용해 그 사이의 심박수와 산소 섭취량을 계산합니다. 호흡은 운동 강도와 걸음, 실내 자전거 보정, 더위, 긴장의 영향을 함께 받습니다. 운동 종류 변경으로 자전거 보정이 초기화되면 그 1분은 직선으로 잇습니다.', 'The day model supplies targets and time constants each minute. Breathing combines effort, walking, a cycling correction, heat and stress. When another effort resets the cycling correction, its value changes linearly over that minute.')}</p>
    <p>${t('박동과 호흡의 누적은 속도를 적분한 값입니다. 눈금은 심전도나 호흡 측정값이 아닙니다. 시계는 1배속이 기준이며 화면이 느리면 시간이 늦어질 수 있습니다.', 'Beat and breath totals integrate rates. The marks are model cycles, not an ECG or recorded breaths. At 1× the clock aims for real time. It can slow down on busy devices.')}</p>
    <p>${t('평지 보행과 달리기는 공개 평균 자세에 맞춥니다. 속도 전환, 출발과 정지는 관절과 발바닥 위치를 맞춘 합성 동작입니다. 걸음 수는 양발을 합친 추정치로, 발 접촉 표시는 기준 자세에서 정합니다.', 'Level gait uses public group profiles. Starts, stops and pace changes use joint and sole constraints. Step count estimates both feet together. Contact labels use the reference pose.')}</p>
    <p>${t('운동 후 회복 비교는 두 시작값만 사용하는 별도 실험입니다. 이 화면은 뒤이은 운동과 환경까지 포함한 현재 일정을 따릅니다. 개인의 측정값이나 건강 평가로 해석할 수 없습니다.', 'The separate recovery comparison holds two anchors fixed. Here the day continues through later activities and environmental changes. These values are not personal measurements or a health assessment.')}</p>
   </details>`;
  }

  function create(host, st, actions, position) {
    const { t, at, eventName } = st.l,
      m = P.metrics(t);
    const root = host.querySelector('#w-move'),
      board = host.querySelector('#w-moveBoard');
    const ui = (k) => host.querySelector('#wmv-' + k);
    const ctl = (k) => host.querySelector('[data-w="mv-' + k + '"]');
    function label(el, val) {
      if (el.textContent !== val) el.textContent = val;
    }
    const tag = (k, v) => label(ui(k), v);
    const plate = S.MotionPlate.create(root, t, actions.toast);
    plate.set(false);
    const follow = F.create(host, t);
    const sole = U.create(host, t);
    const duo = Compare.create(host, st);
    const drain = S.MotionTract.create(host, root, t);
    const sip = S.MotionSipView.create(host, root, t);
    const bite = S.MotionBiteView.create(host, root, t);
    const trace = S.BiteTraceView.create(host, root, t, bite, position);
    const tempo = S.MealTempoView.create(host, root, t);
    const intake = () => (bite.active() ? bite : sip.active() ? sip : null);
    const days = () => (duo.active() ? [run, duo.model().other] : [run]);
    const divider = Split.create(host, t);
    const finder = S.MotionCatalog.create(root, t, (key) => actions.command('mv-split-site-' + key));
    let previousFraming = null;
    function frameSelection() {
      if (divider.tracked()) {
        if (previousFraming) return;
        const { x, y, zoom } = st.view;
        previousFraming = { x, y, zoom };
        Object.assign(st.view, { x: 0, y: 0, zoom: 1 });
      } else if (previousFraming) {
        Object.assign(st.view, previousFraming);
        previousFraming = null;
      }
    }
    const press = (el, value) => {
      if (el.getAttribute('aria-pressed') !== String(value)) el.setAttribute('aria-pressed', String(value));
    };
    let original,
      run = null,
      source = null,
      beforeTempo = null,
      originalDay = null,
      session = null,
      index = null,
      range = null,
      row = null,
      seconds = 0,
      speed = 1,
      layer = 'state',
      signal = 'hr';
    let cursor,
      strip,
      pending,
      head = 0,
      foot = 0,
      sceneKey = '',
      lastBars = '',
      bars = [],
      lastButton,
      player = null,
      width = 0,
      height = 0;
    function drawPlot() {
      const measure = m[signal];
      root.dataset.layer = layer;
      for (const k of Object.keys(P.layers(t))) press(ctl('layer-' + k), k === layer);
      sceneKey = '';
      if (duo.active()) return;
      ui('signal').value = signal;
      ui('title').style.setProperty('--line', measure[3]);
      tag('unit', measure[1]);
      cursor = P.plot(ui('chart'), session, range, signal, measure, run);
      for (const [k] of Object.entries(m)) {
        const el = ctl('metric-' + k);
        if (el) press(el, k === signal);
      }
      const limits = [session.clock.frame(range.from)[signal], session.clock.frame(range.to)[signal]];
      tag(
        'extrema',
        t('시작 → 끝  ', 'Start → end  ') + limits.map((v) => v.toFixed(measure[2])).join(' → '),
      );
    }
    function select(next, when = null, pair = duo.snapshot()) {
      drain.release();
      if (trace.active()) speed = trace.release();
      if (intake()) endIntake();
      index = next;
      range = session.windowFor(index);
      const avail = !!pair?.trial || S.MotionCompare.allowed(run.events[index]);
      ctl('duo').hidden = !avail;
      if (avail && pair) {
        const option = pair.index === index ? pair.option : null;
        duo.configure(run, session, index, option, pair.key, pair.evidence, pair.trial);
        range.to = duo.model().to;
      } else duo.clear();
      sip.setup(session, duo.model());
      bite.setup(session, duo.model());
      trace.available(duo.model()?.trial);
      tempo.setup(duo.model()?.trial);
      const { from, to, bout, zero } = range;
      ui('bout').value = bout ? String(bout.index) : 'all';
      ctl('compare').hidden = !bout;
      ui('jump').hidden = !bout;
      for (const k of ['second', 'graph']) {
        ui(k).min = String(from);
        ui(k).max = String(to);
      }
      for (const offset of [-6, 0, 30, 60, 120]) {
        ctl('at-' + offset).disabled = zero + offset < from || zero + offset > to;
      }
      seconds = clamp(when ?? (bout ? zero - 6 : 60 * st.minute), from, to);
      strip = P.strip(ui('ticks'), pair?.trial ? duo.model().peer : session, from, to);
      drawPlot();
      updateMinute();
    }
    function updateMinute() {
      if (originalDay) return;
      const minute = Math.floor(seconds / 60);
      if (st.minute !== minute) {
        st.minute = minute;
        actions.values();
      }
    }
    function init(preferred, saved, pair = duo.snapshot()) {
      source = st.result.current;
      run = source;
      const selectEl = ui('bout');
      if (pair?.breaks) {
        const trial = pair.breaks.day
          ? S.WalkDay.trial(source, pair.breaks.options)
          : S.MealBreaks.trial(source.person, pair.breaks.options);
        run = trial.a;
        pair = { ...pair, trial };
        preferred = null;
      } else if (pair?.evidence) {
        const trial = S.PacePair.trial(source.person, pair.evidence.pair);
        run = trial.run;
        pair = { ...pair, index: 0, option: trial.option };
        preferred = 0;
      }
      selectEl.disabled = !!(pair?.evidence || pair?.trial);
      session = pair?.trial ? S.SitMotion.compile(run, pair.trial.day) : M.compile(run);
      selectEl.replaceChildren();
      for (const b of session.bouts) {
        const e = run.events[b.index];
        const pace = ['walk', 'run'].includes(e.kind) ? ' · ' + e.amount + ' km/h' : '';
        const title = eventName(b.kind) + pace + ' · ' + at(run.start, b.start) + '–' + at(run.start, b.end);
        selectEl.add(new Option(title, String(b.index)));
      }
      selectEl.add(new Option(t('하루 전체', 'Entire day'), 'all'));
      const next =
        preferred === null || session.bouts.some((e) => e.index === preferred)
          ? preferred
          : session.nearest(st.minute * 60);
      const bounds = session.windowFor(next);
      const end = pair && bounds.bout ? Math.min(session.clock.duration, bounds.zero + 7200) : bounds.to;
      select(saved != null && (saved < bounds.from || saved > end) ? null : next, saved, pair);
      lastBars = '';
      lastButton = null;
    }
    function open(event, here) {
      actions.play(false);
      beforeTempo = originalDay = null;
      drain.close();
      original = st.motion;
      st.motion = !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      st.studyMode = 'liveMotion';
      st.tall = false;
      st.labels = true;
      speed = 1;
      layer = Object.hasOwn(P.layers(t), here?.layer) ? here.layer : 'state';
      signal = 'hr';
      board.innerHTML = boardHTML(t, m);
      follow.set(null);
      sole.set(null);
      duo.clear();
      finder.close();
      divider.set(null);
      fit();
      init(event, here?.seconds);
    }
    function snapshot() {
      if (!active(st) || !run) return null;
      return {
        original,
        highDetail: plate.show(),
        seconds,
        speed,
        layer,
        signal,
        index,
        following: follow.info(),
        support: sole.snapshot(),
        comparison: duo.snapshot(),
        split: divider.snapshot(),
        previousFraming,
        tract: drain.snapshot(),
        sip: sip.snapshot(),
        bite: bite.snapshot(),
        trace: trace.snapshot(),
        beforeTempo,
        ...(originalDay ? { originalDay } : {}),
      };
    }
    function restore(saved) {
      pending = saved;
      beforeTempo = saved.beforeTempo ?? null;
      plate.set(saved.highDetail);
      divider.set(saved.split);
      previousFraming = saved.previousFraming ?? null;
      originalDay = saved.originalDay ?? null;
      ({ original, speed, layer, signal } = saved);
      st.motion = false;
      board.innerHTML = boardHTML(t, m);
      follow.set(saved.following?.key, saved.following?.isolated);
      sole.set(
        saved.support?.side,
        saved.support?.axis,
        saved.support?.upper,
        saved.support?.lower,
        saved.support?.prediction,
      );
    }
    function close() {
      plate.set(false);
      player?.dispose();
      drain.close();
      sip.release();
      bite.release();
      trace.release();
      player = null;
      if (active(st)) {
        st.motion = original;
        actions.play(false);
      }
      root.hidden = board.hidden = true;
      duo.clear();
      finder.close();
      divider.set(null);
      previousFraming = null;
      follow.set(null);
      sole.set(null);
      board.replaceChildren();
      ui('bout').replaceChildren();
      bars = [];
      beforeTempo = source = originalDay = run = session = row = pending = range = cursor = strip = null;
    }
    function setDay(minute) {
      if (!active(st) || !range) return;
      st.motion = false;
      if (originalDay) {
        leaveStudy(false, 60 * minute);
        actions.layersChanged();
        return;
      }
      const next = 60 * minute;
      if (next < range.from || next > range.to) select(null, next);
      seconds = next;
      sceneKey = '';
    }
    function endIntake() {
      if (!intake()) return;
      st.motion = false;
      intake().release();
      sceneKey = '';
      lastButton = null;
      fit();
      actions.layersChanged();
    }
    function endTrace() {
      if (!trace.active()) return;
      speed = trace.release();
      st.motion = false;
      sceneKey = '';
      lastButton = null;
      fit();
      actions.layersChanged();
    }

    function openTempo(options = {}) {
      let spec;
      try {
        spec = S.MealTempo.resolve(st.result.current, options);
      } catch (err) {
        if (!(err instanceof RangeError)) throw err;
        actions.toast(
          err.message === 'tempo-time'
            ? t(
                '식사 시간을 다음 일정 전까지로 줄여 주세요.',
                'Choose durations that fit before the next event.',
              )
            : t(
                '겹치지 않는 고형 식사와 연동된 콩팥 모형이 필요합니다.',
                'Choose a solid meal with room in the day and coupled renal flow.',
              ),
        );
        return;
      }
      if (!duo.model()?.trial?.tempo) {
        const original = duo.snapshot();
        beforeTempo = original?.breaks?.day ? { options: original.breaks.options, key: original.key } : null;
      }
      endTrace();
      endIntake();
      const { index: meal, first, second, at } = spec;
      const minute = Math.min(at + 30, st.result.current.n);
      enterBreaks({ mode: 'tempo', meal, first, second }, minute * 60, 'glucose', true);
      startTrace();
      traceAction('minute', minute);
    }
    function tempoControl(key, value) {
      const draft = tempo.info();
      if (!draft) return;
      if (key === 'csv') return tempo.csv();
      if (key === 'sample' && draft.now?.sample) {
        if (!trace.active()) startTrace();
        traceAction('minute', draft.now.sample.minute);
        traceAction('site-5');
        return;
      }
      if (key === 'leave') {
        endTrace();
        endIntake();
        enterBreaks(beforeTempo?.options ?? {}, seconds, beforeTempo?.key ?? 'glucose', true);
        beforeTempo = null;
        return;
      }
      if (key === 'meal') return openTempo({ meal: value });
      const { at, index, after, change, first, second } = draft;
      if (['minute', '30', '60', 'change', 'post-a', 'post-b'].includes(key)) {
        const minute =
          key === 'change'
            ? change?.[1]
            : key.startsWith('post-')
              ? after[key === 'post-a' ? 0 : 1]?.minute
              : at + (key === 'minute' ? value : Number(key));
        if (minute == null || minute > run.n || minute < at) return;
        if (!trace.active()) startTrace();
        traceAction('minute', minute);
        return;
      }
      const next = { mode: 'tempo', meal: index, first, second };
      if (key === 'reset') {
        const base = S.MealTempo.resolve(st.result.current, { meal: index });
        next.first = base.first;
        next.second = base.second;
      } else if (key === 'swap') [next.first, next.second] = [second, first];
      else if (key === 'match') next.second = first;
      else if (key === 'first' || key === 'second') {
        if (!Number.isInteger(value) || value < 1 || value > draft.max) {
          ui('tm-' + key).value = String(draft[key]);
          actions.toast(t('입력 범위는 1–' + draft.max + '분입니다.', 'Enter 1–' + draft.max + ' minutes.'));
          return;
        }
        next[key] = value;
      } else return;
      if (first === next.first && second === next.second) return;
      endIntake();
      enterBreaks(next, seconds, duo.snapshot().key, true);
      if (!trace.active()) {
        const here = seconds;
        startTrace();
        seek(here);
      }
    }
    function startTrace(detail) {
      if (detail?.ordinal != null && duo.model()?.trial?.tempo) tempoControl('leave');
      const available = duo.model()?.trial?.day;
      if (detail?.options || !available)
        enterBreaks(detail?.options ?? {}, undefined, detail?.signal ?? 'glucose', true);
      const trial = duo.model()?.trial;
      if (!S.BiteTrace.available(trial, bite.selection())) {
        actions.toast(t('식사와 연동된 콩팥 모형이 필요합니다.', 'Choose a meal with coupled renal flow.'));
        return;
      }
      endIntake();
      split(false);
      if (layer !== 'state') switchLayer('state');
      const rate = trace.active() ? trace.snapshot().rate : speed;
      if (!trace.open(trial, detail?.ordinal, rate)) {
        actions.toast(t('선택한 한입을 이 식사에서 찾을 수 없습니다.', 'No such bite for this meal.'));
        return;
      }
      const p = trace.active();
      const minute = p.post ?? Math.min(trial.a.n, p.plan.at + p.plan.minutes + 1);
      seek(minute * 60);
      ui('break-sample').value = 'live';
      speed = 300;
      lastButton = null;
      sceneKey = '';
      board.parentElement.scrollTop = 0;
      fit();
      actions.layersChanged();
    }
    function traceAction(key, value) {
      if (!trace.active()) return;
      if (key === 'csv') return trace.save();
      if (key === 'leave') return endTrace();
      if (key === 'mouth') return playBite('enter');
      st.motion = false;
      if (key === 'minute') seek(value * 60);
      else if (
        key.startsWith('site-') ||
        ['zoom', 'natural', 'meal', 'a', 'b', 'link', 'first-last'].includes(key)
      ) {
        const site = key.startsWith('site-');
        if (site) trace.change('site', Number(key.slice(5)));
        else trace.change(key, value);
        if (site || key === 'zoom') fit();
      } else {
        const minute = trace.jump(key, Math.floor(seconds / 60));
        if (minute != null) {
          seek(minute * 60);
          if (key === 'void') fit();
        }
      }
      sceneKey = '';
      ui('break-sample').value = 'live';
    }
    function openBite(detail, through = false) {
      if (detail?.options || !duo.model()?.trial?.day)
        enterBreaks(detail?.options ?? {}, undefined, detail?.signal ?? 'glucose', true);
      if (!bite.snapshot()) {
        actions.toast(t('앉아서 먹을 수 있는 식사 구간이 없습니다.', 'No seated solid meal is available.'));
        return;
      }
      if (through && detail?.ordinal != null) {
        const { plan, index } = bite.selection();
        const i = detail.ordinal === -1 ? plan.count - 1 : detail.ordinal - 1;
        if (
          !plan.mapped ||
          !bite
            .options()
            .find((x) => x.index === index)
            .list.some((x) => x.i === i)
        ) {
          actions.toast(t('선택한 한입을 이 식사에서 찾을 수 없습니다.', 'No such bite for this meal.'));
          return;
        }
        bite.select(index, i);
      }
      playBite(through ? 'passage' : 'open');
    }
    function passageControl(k, value) {
      if (!bite.passage.active()) return;
      if (k === 'back') return playBite('swallow');
      if (k === 'leave') return endIntake();
      bite.passage.action(k, value);
      if (k === 'csv') return;
      st.motion = k === 'restart';
      if (k === 'zoom') fit();
      sceneKey = '';
    }
    function playBite(action, value) {
      endTrace();
      if (!duo.model()?.trial?.day || !bite.snapshot()) return;
      if (action === 'later') {
        const at = bite.horizon()?.minute;
        if (at != null) {
          duo.command('break-metric-glucose', seek);
          seek(at * 60);
        }
        return;
      }
      if (sip.active()) endIntake();
      split(false);
      if (layer === 'tract' || layer === 'chest') switchLayer('state');
      const previous = bite.active(),
        through = bite.passage.active();
      seconds = bite.begin(action, seconds, value);
      updateMinute();
      ui('break-sample').value = 'live';
      st.motion = action === 'replay';
      lastButton = null;
      sceneKey = '';
      if (!previous || action === 'dental' || through !== bite.passage.active()) {
        fit();
        actions.layersChanged();
      }
    }
    function openSip(mode, detail) {
      endTrace();
      const specified = detail?.options;
      if (specified || !duo.model()?.trial?.day || !sip.snapshot()) {
        enterBreaks(specified ?? { mode: 'water' }, undefined, detail?.signal ?? 'bladder', true);
        const trial = duo.model()?.trial;
        if (!trial?.drink || !sip.snapshot() || sip.snapshot().at !== trial.drink.at) return;
      }
      playSip(mode === 'transit' ? 'half' : 'contact');
    }
    function playSip(k) {
      endTrace();
      if (bite.active()) endIntake();
      if (!duo.model()?.trial?.day) return;
      split(false);
      if (layer === 'tract' || layer === 'chest') switchLayer('state');
      const same = sip.active(),
        previous = sip.transit();
      const start = sip.begin(k, seconds);
      if (start == null) return;
      seconds = start;
      updateMinute();
      ui('break-sample').value = 'live';
      st.motion = k === 'replay' || k === 'transit' || k === 'through';
      lastButton = null;
      sceneKey = '';
      if (!same || previous !== sip.transit()) {
        fit();
        actions.layersChanged();
      }
    }
    function seek(next) {
      drain.release();
      endIntake();
      st.motion = false;
      seconds = clamp(next, range.from, range.to);
      updateMinute();
    }
    function sample(time) {
      const next = session.frame(time, layer === 'muscle');
      const data = S.MotionPlayback.sample(next, viewAt(width, height, next));
      if (!duo.active()) return data;
      const alt = duo.model().peer.frame(time, layer === 'muscle');
      return { ...S.MotionPlayback.sample(alt, viewAt(width, height, alt, duo.model().other)), left: data };
    }
    function advance(dt) {
      if (!range) return false;
      if (bite.passage.active()) {
        const done = bite.passage.advance(dt * bite.speed());
        if (done) st.motion = false;
        return done;
      }
      if (intake()) {
        const { end } = intake().active();
        seconds = Math.min(end, seconds + dt * intake().speed());
        if (seconds >= end) st.motion = false;
        updateMinute();
        return !st.motion;
      }
      if (drain.playing()) {
        const done = drain.advance(dt);
        if (done) st.motion = false;
        return done;
      }
      seconds = player ? player.advance(dt, speed) : Math.min(range.to, seconds + dt * speed);
      updateMinute();
      if (seconds >= range.to) {
        st.motion = false;
        return true;
      }
      return !!player?.ready();
    }
    function contact() {
      const cells = ui('feet');
      cells.hidden = !row.pose || layer === 'chest' || !!follow.selected();
      if (!cells.hidden)
        row.pose.markers.forEach((foot, i) => {
          const el = cells.children[i];
          const state = foot.stance ? '1' : '0';
          if (el.dataset.on !== state) {
            el.dataset.on = state;
            const name = i === 0 ? t('오른발', 'Right') : t('왼발', 'Left');
            label(el, name + ' · ' + (foot.stance ? t('착지', 'Stance') : t('공중', 'Swing')));
          }
        });
    }
    function muscle() {
      ui('activity').hidden = layer !== 'muscle';
      ctl('choose').hidden = !!follow.selected();
      if (layer !== 'muscle') return;
      const g = row.item?.group,
        code =
          row.channels.map((c) => c.index).join(',') + '/' + g?.speed + '/' + (follow.selected()?.key || '');
      if (code !== lastBars) {
        lastBars = code;
        bars = [];
        ui('bars').replaceChildren();
        tag('speedRef', row.channels.length ? g.speed + ' km/h · n=' + g.emg.n : '');
        tag(
          'emg-note',
          !row.channels.length
            ? t(
                '이 구간의 근전도 자료가 없어 기본 근육색으로 표시합니다.',
                'No EMG profile for this interval. Anatomical colours are retained.',
              )
            : (g.emg.sites
                ? t('지면 보행 · 오른쪽만. ', 'Overground · right only. ')
                : t('트레드밀 보행 · 양쪽. ', 'Treadmill · bilateral. ')) +
                t(
                  '가까운 속도에서 부위별 95백분위 전압을 100%로 둔 그룹 파형입니다. 100%를 넘을 수 있으며 힘이나 개인의 측정값을 뜻하지 않습니다.',
                  'Group profile at the closest pace, scaled by each site’s 95th percentile voltage. It can exceed 100%. This does not measure force or your own activity.',
                ),
        );
        for (const { key } of row.channels) {
          const part = B.anatomy().ranges.get(key);
          const el = document.createElement('div');
          const name = t(part.ko, part.name);
          el.innerHTML = button(
            'pick-' + key,
            t('근육 추적 · ', 'Follow · ') + name,
            '<span></span><i><i></i></i><small></small>',
          );
          const btn = el.firstElementChild;
          btn.firstElementChild.textContent = name;
          press(btn, follow.selected()?.key === key);
          ui('bars').appendChild(el);
          bars.push([btn.querySelector('i i'), btn.lastElementChild]);
        }
      }
      row.channels.forEach(({ value }, i) => {
        const [bar, text] = bars[i];
        const color = S.GaitRig.tint(Math.min(1, value / 100));
        bar.style.transform = 'scaleX(' + Math.min(1, value / 100) + ')';
        bar.style.background = 'rgb(' + color.map((v) => Math.round(255 * v)).join(',') + ')';
        label(text, Math.round(value) + '%');
      });
    }

    function phase() {
      const { bout, item, transition } = row;
      if (transition)
        return {
          start: t('출발', 'Starting'),
          change: t('속도 전환', 'Changing pace'),
          stop: t('멈추는 중', 'Stopping'),
        }[transition];
      if (item?.group.stairs) return t(item.group.stairs.direction === 'up' ? '계단 오르기' : '계단 내려가기', item.group.stairs.direction === 'up' ? 'Climb stairs' : 'Descend stairs') + ' · ' + item.cadence + t('보/분', ' spm');
      if (item) return eventName(bout.kind) + ' · ' + Number(item.speed.toFixed(2)) + ' km/h';
      if (bout) return eventName(bout.kind);
      return range.bout && seconds >= range.zero
        ? t('운동 후', 'After exercise')
        : t('운동 없음', 'No exercise');
    }
    function transport() {
      if (lastButton !== st.motion) {
        lastButton = st.motion;
        player?.dispose();
        player =
          st.motion && layer !== 'tract' && !intake() && !trace.active() && S.MotionPlayback
            ? S.MotionPlayback.create(seconds, speed, range.to, sample)
            : null;
        ctl('play').innerHTML = ic(st.motion ? 'pause' : 'play');
        press(ctl('play'), st.motion);
      }
      const shared = host.querySelector('[data-w="play"]');
      if (shared.dataset.moving !== String(st.motion) || !shared.querySelector('svg')) {
        shared.dataset.moving = String(st.motion);
        shared.innerHTML = ic(st.motion ? 'pause' : 'play');
        shared.title = t(
          st.motion ? '초 단위 재생 멈춤' : '초 단위로 재생',
          st.motion ? 'Pause in seconds' : 'Play in seconds',
        );
        shared.setAttribute('aria-label', shared.title);
      }
      const shownRate = intake() ? intake().speed() : drain.playing() ? drain.speed() : speed;
      label(ctl('speed'), shownRate + '×');
      label(host.querySelector('[data-w="speed"]'), shownRate + '×');
    }
    function tick() {
      root.hidden = board.hidden = !active(st);
      if (!active(st)) return;
      if (pending) {
        init(pending.index, pending.seconds, pending.comparison);
        drain.restore(pending.tract);
        sip.restore(pending.sip);
        bite.restore(pending.bite);
        if (pending.trace) trace.open(duo.model().trial, null, speed, pending.trace);
        pending = null;
      } else if (source !== st.result.current) {
        st.motion = false;
        if (originalDay) {
          originalDay = { seconds: 60 * st.minute, speed: originalDay.speed };
          // A new schedule has different event indices and duration limits.
          if (duo.model()?.trial?.tempo) {
            beforeTempo = null;
            init(0, seconds, { breaks: { options: {}, day: true }, key: 'glucose' });
          } else init(0, seconds);
        } else init(undefined);
      } else if (!originalDay && st.minute !== Math.floor(seconds / 60)) setDay(st.minute);
      const field = ui('field');
      head = field.offsetTop;
      foot = Math.max(0, root.clientHeight - head - field.offsetHeight);
      transport();
      const key = [seconds, signal, layer, index, drain.stamp(), bite.passage.stamp()].join('/');
      if (key === sceneKey) return;
      sceneKey = key;
      row = session.frame(seconds, layer === 'muscle');
      const state = row.state;
      const meal = duo.model()?.trial;
      tag('time', P.time(run, seconds, true).slice(originalDay && !meal ? 3 : 0));
      tag(
        'phase',
        meal
          ? (meal.day ? t('일정 경과 ', 'Elapsed ') : t('식후 경과 ', 'Since meal ')) +
              P.time({ ...run, start: 0 }, seconds, true)
          : (duo.active() ? 'A · ' : '') + phase(),
      );
      tag(
        'delta',
        meal ? t('모의값', 'Model') : range.bout ? t('종료 ', 'Stop ') + P.delta(seconds - range.zero) : '',
      );
      for (const key of ['second', 'graph']) {
        ui(key).value = String(seconds);
        ui(key).setAttribute('aria-valuetext', P.time(run, seconds, true));
      }
      if (layer === 'tract') drain.frame(days(), range, seconds);
      if (duo.active()) {
        duo.update(row, layer === 'muscle');
        sip.show(row, duo.other(), seconds);
        bite.show(row, duo.other(), seconds);
        trace.show(seconds);
        tempo.show(seconds);
        return;
      }
      for (const k of Object.keys(m)) {
        const target = ui(k);
        if (target) label(target, numerical(state, m, k));
      }
      tag('value', numerical(state, m, signal));
      cursor(state);
      strip(seconds);
      contact();
      muscle();
      follow.update(row, layer, range);
      sole.update(row, st.person.mass, range);
      const stop = range.bout && seconds >= range.zero;
      const begin = stop ? range.zero : range.bout ? Math.min(seconds, range.bout.start * 60) : 0;
      const change = session.clock.between(begin, seconds);
      tag(
        'period',
        stop
          ? t('운동 종료 후 누적', 'Since the stop')
          : range.bout
            ? t('운동 시작 후 누적', 'Since starting')
            : t('하루 누적', 'Since day start'),
      );
      tag('from', P.delta(seconds - begin));
      for (const [k, v] of Object.entries(change)) {
        const litres = k.endsWith('L');
        tag('total-' + k, v.toFixed(litres ? 2 : 1) + (litres ? ' L' : ''));
      }
      const warning = row.bout && !row.item;
      const note = warning
        ? t(
            '이 운동은 심폐 계산에 반영합니다. 이 화면에 맞는 동작 자료가 없어 전신은 기준 자세로 보입니다.',
            'This effort affects the scenario. The body remains in its reference pose because no corresponding gait is available here.',
          )
        : row.item?.group.stairs
          ? t(`한 단 ${row.item.rise} mm · 자세 기준 ${row.item.group.stairs.rise} mm.${row.item.direction === 'both' ? ' 왕복 부하는 평균으로, 동작은 절반씩 나눠 표시합니다.' : ''}`,
              `Riser ${row.item.rise} mm · pose at ${row.item.group.stairs.rise} mm.${row.item.direction === 'both' ? ' Workload is averaged. Motion switches at halfway.' : ''}`)
        : row.item
          ? row.transition
            ? t('기준 자세 사이의 전환 동작입니다.', 'Synthesised transition between reference poses.')
            : (row.item.group.condition === 'C3'
                ? t('박자 보행 기준 ', 'Paced reference ')
                : t('자세 기준 ', 'Pose reference ')) +
              row.item.group.speed +
              ' km/h · ' +
              t('걸음 수는 현재 조건에서 추정합니다.', 'Cadence follows the scenario.')
          : t(
              '같은 일정의 식사·환경과 다음 운동까지 계산에 포함합니다.',
              'This clock includes meals, environment and later activities in the same day.',
            );
      tag('caution', note);
      ui('caution').dataset.warning = String(!!warning);
    }
    function actor(frame) {
      if (bite.active()) return bite.pose(frame === row);
      const pose = frame?.pose;
      return pose?.drink && (layer === 'tract' || layer === 'chest' || sip.transit())
        ? { ...pose, props: null }
        : (pose ?? null);
    }
    function options() {
      if (!active(st) || !row) return {};
      const other = duo.other();
      const partner = other
        ? {
            pose: actor(other),
            beat: other.state.beat,
            breath: other.state.breath,
            tidal: other.state.tidal,
            bladder: duo.model().other.data.bladder[other.state.minute],
            leftBladder: run.data.bladder[row.state.minute],
          }
        : {};
      return {
        levels: follow.only(layer) ? [0.175, 1, 0.71, 0.11, 0.04, 0.025, 0.02, 0.18] : B.presets[layer],
        footScan: sole.mask(),
        muscleOnly: follow.only(layer) ? follow.selected().part.id : 0,
        reveal: layer === 'state',
        tractOnly: layer === 'tract',
        bladder: run.data.bladder[row.state.minute],
        diaphragmOnly: layer === 'chest',
        liveMotion: true,
        highDetail: plate.show() && !st.motion,
        playback: bite.active() || row.pose?.drink || other?.pose?.drink ? null : player,
        motionView: [
          st.view.x,
          st.view.y,
          width,
          height,
          head,
          foot,
          follow.selected()?.key,
          sole.side(),
          divider.tracked()?.id,
        ],
        beat: row.state.beat,
        breath: row.state.breath,
        tidal: row.state.tidal,
        focus: -1,
        part: 0,
        delta: false,
        effects: [0, 0, 0, 0, 0, 0, 0, 0],
        ...partner,
        ...(layer === 'tract' ? drain.geometry(duo.active() ? 1 : 0) : {}),
        ...(bite.active() ? bite.geometry(false) : sip.geometry(false, seconds)),
        ...divider.options(head, foot, root.clientHeight),
        ...trace.geometry(false, actor(other)),
      };
    }
    function centerY(h) {
      return (h + head - foot) / 2;
    }
    function local(index, p, actor = row?.pose) {
      return actor ? S.GaitRig.point(actor.bones.subarray(index * 8, index * 8 + 8), p) : p;
    }
    function camera(w, h) {
      width = w;
      height = h;
      return duo.active() ? viewAt(w, h, duo.other(), duo.model().other) : viewAt(w, h, row);
    }
    function viewAt(w, h, frame, day = run) {
      const actor = frame?.pose;
      const pin = divider.tracked();
      const tracking = pin && frame ? Split.target(pin, frame, day.data.bladder[frame.state.minute]) : null;
      const mouth = trace.framing(frame, st.view, frame === row) ?? bite.framing(frame === row, st.view);
      const v = mouth?.view ?? st.view,
        chest = layer === 'chest',
        tract =
          mouth ??
          (sip.transit()
            ? sip.stomach()
              ? { center: [0.028, 0.804, -0.339], span: 0.179, height: 0.178, bottom: 75, gap: 36 }
              : { center: [0.021, 0.914, -0.35], span: 0.251, height: 0.444, bottom: 78, gap: 36 }
            : sip.active()
              ? sip.detail()
                ? { center: [-0.015, 1.15, -0.314], span: 0.399, height: 0.438, bottom: 82, gap: 36 }
                : { center: [-0.065, 0.936, -0.235], span: 0.696, height: 0.792, bottom: 82, gap: 36 }
              : layer === 'tract'
                ? drain.camera(duo.active(), Math.max(0, h - head - foot))
                : null);
      const spot = follow.selected();
      const focusFoot = !!sole.side();
      const target = tracking
        ? tracking.center
        : focusFoot
          ? sole.center(actor)
          : spot
            ? follow.center(actor)
            : tract
              ? (tract.center ?? local(0, [0, 0.984, 0], actor))
              : chest
                ? local(1, [0, 1.231, 0], actor)
                : [0, 0.865, 0];
      const width = Math.max(28, w - 12);
      const span = tracking
        ? tracking.size
        : focusFoot
          ? 0.415
          : spot?.height
            ? 0.52
            : tract
              ? tract.span
              : chest
                ? 0.55
                : Math.max(0.86, 1.5 * Math.abs(Math.sin(v.yaw)) + 0.49 * Math.abs(Math.cos(v.yaw)));
      const space = Math.max(0, h - head - foot);
      const pad = tract
        ? tract.gap
        : divider.active()
          ? duo.active()
            ? clamp(space * 0.133, 36, 55)
            : Math.min(21, 0.14 * space)
          : duo.active()
            ? clamp(space * 0.116, 25, 38)
            : focusFoot
              ? Math.min(39, space * 0.18)
              : spot
                ? Math.min(38, 0.19 * space)
                : 0;
      const bottom = tract
        ? tract.bottom
        : duo.active()
          ? clamp(space * 0.219, 45, 76)
          : focusFoot
            ? Math.min(65, space * 0.18)
            : 0;
      const height = Math.max(28, space - pad - bottom);
      const scale =
        v.zoom *
        Math.min(
          width / span,
          height /
            (tracking
              ? tracking.size
              : focusFoot
                ? 0.319
                : spot
                  ? spot.height
                  : tract
                    ? tract.height
                    : chest
                      ? 0.54
                      : actor?.stairs ? 2.24 : 1.9),
        );
      const [x, y] = B.frame({ ...v, x: 0, y: 0, zoom: 1 }, 0.795, 1.825).project(target);
      return {
        ...v,
        x: v.x + 0.795 / 2 - x,
        y: v.y + y - 1.825 / 2 + (foot + bottom - head - pad) / (2 * scale),
        zoom: scale / Math.min(w / 0.795, h / 1.825),
      };
    }
    function fit() {
      st.view = {
        ...S.Footing.home(),
        yaw:
          follow.selected()?.yaw ??
          (sip.transit()
            ? -0.05
            : sip.active()
              ? sip.detail()
                ? 1.22
                : -0.89
              : layer === 'tract'
                ? -0.135
                : layer === 'chest'
                  ? -0.15
                  : row?.pose?.stairs ? -1.16
                  : duo.model()?.trial
                    ? -0.86
                    : -0.55),
        ...(sole.side() ? sole.home() : {}),
        ...(bite.active()
          ? bite.passage.active()
            ? { yaw: -0.088, pitch: -0.018 }
            : { yaw: 1.75, pitch: -0.046 }
          : {}),
        ...(trace.active() ? trace.home() : {}),
      };
      st.focus = -1;
      st.part = null;
      st.pan = false;
    }
    function annotate(f) {
      if (!row || divider.active() || layer === 'tract') return;
      if (duo.active()) {
        const left = B.frame(viewAt(width, height, row), width, height);
        if (trace.active()) return trace.annotate(left, f, row, duo.other(), seconds, head);
        return duo.annotate(left, f, head, layer);
      }
      if (sole.side()) return sole.annotate(f, head);
      const lines = ui('lines'),
        w = lines.clientWidth,
        h = lines.clientHeight;
      if (!w || !h) return;
      const leg = local(4, S.GaitRig.skeleton.sidePoint('knee', -1));
      const watching = !!follow.selected();
      const targets = watching
        ? follow.points(row.pose)
        : [
            local(1, [0.017, 1.29, 0.052]),
            local(1, [-0.085, 1.25, 0.022]),
            local(1, [0.078, 1.18, 0.013]),
            leg,
          ];
      // Read all four cells before the first SVG write to avoid a new
      // layout pass for each leader line on small CPU-only devices.
      const anchors = (watching ? ['amplitude', 'knee'] : keys).map((k, i) => {
        const cell = ui(k).closest('.wmv-cell');
        const left = i === 0 || i === 2;
        const a = left ? cell.offsetLeft + cell.offsetWidth : cell.offsetLeft;
        return { left, a, b: cell.offsetTop + 0.53 * cell.offsetHeight, visible: !!cell.offsetWidth };
      });
      for (const [i, g] of [...lines.children].entries()) {
        if (!anchors[i]) {
          g.style.display = 'none';
          continue;
        }
        const { left, a, b, visible } = anchors[i];
        let [x, y] = f.project(targets[i]);
        y -= head;
        const hide =
          layer === 'chest' || x < 9 || x > w - 9 || y < 0 || y > h || !visible || (left ? x <= a : x >= a);
        g.style.display = hide ? 'none' : '';
        if (hide) continue;
        g.firstElementChild.setAttribute(
          'd',
          'M' + a + ' ' + b + 'H' + (a + 0.34 * (x - a)) + 'L' + x + ' ' + y,
        );
        g.lastElementChild.setAttribute('cx', x);
        g.lastElementChild.setAttribute('cy', y);
      }
    }
    function split(on) {
      if (divider.active() === on) return;
      const recenter = follow.selected() || sole.side();
      if (on) {
        endTrace();
        endIntake();
      }
      if (on && layer === 'tract') switchLayer('state');
      if (on) {
        follow.set(null);
        sole.set(null);
      }
      finder.close();
      divider.set(on ? Split.initial(layer) : null);
      frameSelection();
      if (recenter) fit();
      sceneKey = '';
      actions.layersChanged();
    }
    function focusPart(key) {
      const part = B.anatomy().ranges.get(key);
      if (!part) return;
      st.motion = false;
      if (!divider.active()) split(true);
      const restore = finder.visible();
      finder.close(restore);
      divider.set(Split.locate(part));
      frameSelection();
      const site = S.DepthCatalog.preset(part);
      Object.assign(st.view, { yaw: site.yaw, pitch: -0.04, x: 0, y: 0, zoom: 1 });
      sceneKey = '';
      actions.layersChanged();
    }
    function switchLayer(k) {
      endTrace();
      if (sip.transit()) endIntake();
      if (!P.layers(t)[k] || (k === layer && !divider.active())) return;
      split(false);
      if (k === 'tract' || k === 'chest') endIntake();
      const reset = ['chest', 'tract'].includes(layer) || ['chest', 'tract'].includes(k);
      const urinary = layer === 'tract' || k === 'tract';
      if (urinary) {
        if (drain.playing()) st.motion = false;
        drain.close();
        if (layer !== k) lastButton = null;
      }
      layer = k;
      if (['chest', 'tract'].includes(layer) && (follow.selected() || sole.side())) {
        follow.set(null);
        sole.set(null);
        actions.layersChanged();
      }
      if (reset) fit();
      drawPlot();
      if (urinary) actions.layersChanged();
    }
    // A study changes neither the editable schedule nor its selected minute.
    // Only this view traverses a temporary comparison.
    function enterBreaks(options = {}, when, signal, day = false) {
      st.motion = false;
      const now = duo.snapshot();
      if (!originalDay) {
        originalDay = { seconds, index, comparison: now, speed };
        follow.set(null);
        sole.set(null);
      }
      const first = !now?.breaks || !!now.breaks.day !== day;
      // Keep the same tracer and viewpoint when only the comparison changes.
      const same = day && !first && source === st.result.current;
      const keep =
        same && !!duo.model()?.trial?.tempo === (options.mode === 'tempo') && trace.active()
          ? { trace: trace.snapshot(), bite: bite.snapshot(), speed }
          : null;
      const transit = same && when === seconds && bite.passage.active() ? bite.snapshot() : null;
      if (first) speed = 1;
      if (day && when == null) {
        const scenario = S.WalkDay.schedule(st.result.current, options);
        const firstWalk = scenario.walks[0];
        const at = S.WalkDay.checkpoint(st.result.current, scenario.drink);
        when = firstWalk
          ? firstWalk.at * 60 + (firstWalk.duration === 1 ? 30 : 75)
          : 60 * (at?.minute ?? st.minute);
      }
      init(null, when ?? 60 * (options.interval ?? 30) + (options.duration === 1 ? 30 : 75), {
        breaks: { options, day },
        key: signal ?? (day ? 'glucose' : now?.breaks ? now.key : 'insulin'),
      });
      if (keep) {
        bite.restore(keep.bite);
        if (trace.open(duo.model().trial, null, keep.trace.rate, keep.trace)) speed = keep.speed;
        sceneKey = '';
      } else if (transit) {
        // A changed drink time can occupy the selected bite's seated slot.
        // Restore the same bite if available. Never substitute another dose.
        const item = bite.options().find((m) => m.index === transit.index);
        if (item?.list.some((slot) => slot.i === transit.i)) {
          bite.restore(transit);
          seconds = bite.active().handoff;
          updateMinute();
        } else {
          actions.toast(
            t(
              '이 일정에는 선택한 한입을 표시할 자리가 없습니다.',
              'No seated slot for this bite in the new schedule.',
            ),
          );
          fit();
          actions.layersChanged();
        }
        sceneKey = '';
      }
      if (first) {
        board.parentElement.scrollTop = 0;
        fit();
        actions.layersChanged();
      }
    }
    function changeBreaks(el) {
      const current = duo.snapshot();
      if (!current?.breaks || !el.id.startsWith('wmv-break-')) return false;
      const k = el.id.slice('wmv-break-'.length).replace(/^(?:num|side|mini)-/, '');
      if (el.type === 'number' && (!Number.isFinite(el.valueAsNumber) || !el.validity.valid)) {
        el.value = host.querySelector('#wmv-break-' + k).value;
        return true;
      }
      if (current.breaks.day && (k === 'water' || k === 'drinkAt')) {
        const options = current.breaks.options;
        if (el.valueAsNumber !== options[k])
          enterBreaks({ ...options, [k]: el.valueAsNumber }, seconds, current.key, true);
        return true;
      }
      if (current.breaks.day && (k === 'anchor' || k === 'anchor-mini')) {
        enterBreaks({ ...current.breaks.options, anchor: Number(el.value) }, undefined, current.key, true);
        return true;
      }
      if (current.breaks.day && k === 'read') {
        ui('break-sample').value = 'live';
        seek(60 * el.valueAsNumber);
        return true;
      }
      if (current.breaks.day && k === 'sample') {
        S.WalkDayView.select(host, duo.model().trial, seconds, seek, t);
        return true;
      }
      if (k === 'bout') {
        const bout = duo.model().trial.walks[Number(el.value)];
        if (bout) seek(60 * bout.at + 15);
        return true;
      }
      if (!Object.hasOwn(S.MealBreaksView.inputs(t), k) || !Number.isFinite(el.valueAsNumber)) return false;
      const value = el.valueAsNumber / (k === 'gi' ? 100 : 1);
      const options = current.breaks.options;
      if (options[k] !== value) {
        let when = seconds;
        if (current.breaks.day) {
          const next = { ...options, [k]: value };
          const { walks } = S.WalkDay.schedule(st.result.current, next);
          if (k === 'interval' && walks.length)
            when = walks[Math.min(Math.max(duo.info().breaks.index, 0), walks.length - 1)].at * 60 + 15;
          enterBreaks(next, when, current.key, true);
          return true;
        }
        if (k === 'interval') {
          const index = duo.info().breaks.index;
          const first = Math.min(index + 1, Math.floor((360 - options.duration) / value));
          when = 60 * value * first + 15;
        }
        enterBreaks({ ...options, [k]: value }, when, current.key);
      }
      return true;
    }
    function enterStudy(pair = 'primary') {
      st.motion = false;
      const now = duo.snapshot();
      const switching = !!originalDay;
      if (!switching) {
        originalDay = { seconds, index, comparison: now, speed };
        follow.set(null);
        sole.set(null);
      }
      const evidence = { pair, band: now?.evidence?.band ?? 'middle' };
      if (now?.breaks) speed = 1;
      init(0, switching && !now?.breaks ? seconds : 225, { evidence, key: now?.key ?? 'hr' });
      if (!switching || now?.breaks) {
        board.parentElement.scrollTop = 0;
        fit();
        actions.layersChanged();
      }
    }
    function leaveStudy(restore = true, when) {
      const previous = originalDay;
      if (!previous) return;
      st.motion = false;
      originalDay = null;
      speed = previous.speed ?? 1;
      init(previous.index, when ?? previous.seconds, restore ? previous.comparison : null);
      board.parentElement.scrollTop = 0;
      fit();
    }
    function compare(on, option) {
      if (originalDay) {
        leaveStudy(false);
        actions.layersChanged();
        if (!on) return;
      }
      if (!on && !duo.active()) return;
      st.motion = false;
      if (on) {
        if (!S.MotionCompare.allowed(run.events[index])) {
          const pick = session.bouts.find((b) => S.MotionCompare.allowed(run.events[b.index]));
          if (!pick) {
            actions.toast(
              t(
                '걷기나 달리기를 추가하면 두 조건을 비교할 수 있습니다.',
                'Add a walk or run to compare two conditions.',
              ),
            );
            return;
          }
          select(pick.index);
        }
        follow.set(null);
        sole.set(null);
        select(index, seconds, { index, option, key: 'hr' });
      } else {
        const until = session.windowFor(index).to;
        select(seconds > until ? null : index, seconds, null);
      }
      board.parentElement.scrollTop = 0;
      fit();
      actions.layersChanged();
    }
    function track(key) {
      split(false);
      if (layer === 'tract') switchLayer('muscle');
      if (duo.active()) compare(false);
      if (sole.side()) sole.set(null);
      follow.set(key);
      fit();
      sceneKey = '';
      board.parentElement.scrollTop = 0;
      actions.layersChanged();
    }
    function loadPoint(value) {
      const now = row?.state.seconds === seconds ? row : session.frame(seconds);
      const time = sole.seek(session, now, range, value);
      if (time !== null) seek(time);
    }
    function support(side, center = false) {
      split(false);
      if (duo.active()) compare(false);
      if (side && follow.selected()) follow.set(null);
      if (side && (center || layer === 'chest' || layer === 'tract')) switchLayer('skeleton');
      if (side && !center && sole.side()) {
        const { axis, upper, lower, prediction } = sole.snapshot();
        sole.set(side, axis, upper, lower, prediction);
      } else sole.set(side);
      if (center) loadPoint(50);
      fit();
      sceneKey = '';
      board.parentElement.scrollTop = 0;
      actions.layersChanged();
    }
    function stride(value) {
      const time = follow.seek(session, row, range, value);
      if (time !== null) seek(time);
    }
    function slider(el) {
      if (!active(st) || !el.id?.startsWith('wmv-')) return false;
      if (el.id.startsWith('wmv-tm-')) {
        tempoControl(el.id.slice(7), Number(el.value));
        return true;
      }
      if (el.id.startsWith('wmv-bt-')) {
        traceAction(el.id.slice(7), Number(el.value));
        return true;
      }
      if (['wmv-bite-at', 'wmv-bite-index', 'wmv-bite-pace'].includes(el.id)) {
        playBite(el.id.slice(9), Number(el.value));
        return true;
      }
      if (el.id === 'wmv-bp-q') {
        passageControl('q', Number(el.value));
        return true;
      }
      if (el.id === 'wmv-bite' && bite.active()) {
        if (bite.passage.active()) {
          passageControl('seek', el.valueAsNumber);
          return true;
        }
        st.motion = false;
        seconds = clamp(bite.active().start + el.valueAsNumber, bite.active().start, bite.active().end);
        updateMinute();
        return true;
      }
      if (el.id === 'wmv-sip-at') {
        sip.select(Number(el.value));
        playSip('contact');
        return true;
      }
      if (el.id === 'wmv-sip' && sip.active()) {
        st.motion = false;
        seconds = clamp(sip.active().start + el.valueAsNumber, sip.active().start, sip.active().end);
        updateMinute();
        return true;
      }
      if (el.id === 'wmv-drain' && drain.playing()) {
        st.motion = false;
        drain.seek(el.valueAsNumber);
        return true;
      }
      if (changeBreaks(el) || divider.slider(el) || duo.slider(el, seek)) {
        frameSelection();
        st.motion = false;
        sceneKey = '';
        return true;
      }
      if (sole.slider(el)) return true;
      if (el.id === 'wmv-site') track(el.value);
      else if (el.id === 'wmv-foot' || el.id === 'wmv-load' || el.id === 'wmv-diff')
        loadPoint(el.valueAsNumber);
      else if (el.id === 'wmv-stride') stride(el.valueAsNumber);
      else if (el.id === 'wmv-bout') {
        st.motion = false;
        const was = duo.active();
        select(el.value === 'all' ? null : Number(el.value), el.value === 'all' ? seconds : null);
        if (was !== duo.active()) actions.layersChanged();
      } else if (el.id === 'wmv-signal') {
        signal = el.value;
        drawPlot();
      } else if (el.id === 'wmv-second' || el.id === 'wmv-graph') seek(el.valueAsNumber);
      else return false;
      return true;
    }

    function command(key, detail) {
      if (!active(st)) return false;
      if (key === 'motion') key = 'mv-play';
      if (key === 'home') key = 'mv-fit';
      if (!key.startsWith('mv-')) return false;
      const k = key.slice(3);
      if (k === 'tm-open') openTempo(detail?.options);
      else if (k.startsWith('tm-')) tempoControl(k.slice(3));
      else if (k === 'bt-open') startTrace(detail);
      else if (k.startsWith('bt-')) traceAction(k.slice(3));
      else if (k === 'bp-open') openBite(detail, true);
      else if (k.startsWith('bp-')) passageControl(k.slice(3));
      else if (k === 'bite-open') openBite(detail);
      else if (k === 'bite-leave') endIntake();
      else if (/^bite-(?:enter|prev|next|dental|touch|replay|chew|swallow|later)$/.test(k))
        playBite(k.slice(5));
      else if (k === 'sip-open-sip' || k === 'sip-open-transit') openSip(k.slice(9), detail);
      else if (k === 'sip-exit' || k === 'sip-leave') endIntake();
      else if (k === 'sip-zoom' || k === 'sip-stomach') {
        sip.zoom();
        fit();
        sceneKey = '';
      } else if (/^sip-(?:replay|grasp|contact|release|transit|through|reference|t90|half|vessel)$/.test(k))
        playSip(k.slice(4));
      else if (k === 'play' && intake()) {
        if (bite.passage.active()) bite.passage.action('play');
        else if (seconds >= intake().active().end) seconds = intake().active().start;
        st.motion = !st.motion;
      } else if (k === 'speed' && intake()) intake().cycle();
      else if (k === 'play' && drain.playing()) {
        drain.restart();
        st.motion = !st.motion;
      } else if (k === 'speed' && drain.playing()) {
        drain.cycle();
      } else if (k === 'drain-rate' || k === 'drain-mgSec') {
        drain.metric(k.slice(6));
      } else if (k === 'drain-csv') {
        drain.exportData();
      } else if (k === 'drain-tract' || k === 'drain-bladder') {
        if (layer !== 'tract') switchLayer('tract');
        drain.setCut(k === 'drain-bladder');
        fit();
        sceneKey = '';
        actions.layersChanged();
      } else if (k === 'drain-begin') {
        const planned = ui('break-sample')?.value;
        const when = duo.model()?.trial?.day && planned && planned !== 'live' ? Number(planned) : undefined;
        if (layer !== 'tract') switchLayer('tract');
        const start = drain.begin(days(), range, seconds, when);
        if (start != null) {
          seconds = start;
          updateMinute();
          if (duo.model()?.trial?.day) ui('break-sample').value = String(start / 60);
          st.motion = true;
          lastButton = null;
          fit();
          sceneKey = '';
          actions.layersChanged();
        }
      } else if (k === 'drain-end') {
        st.motion = false;
        drain.release();
        sceneKey = '';
      } else if (k === 'play') {
        if (seconds >= range.to) seek(range.bout ? range.zero - 6 : range.from);
        st.motion = !st.motion;
      } else if (k === 'speed') {
        const choices = duo.model()?.trial ? studyRates : rates;
        speed = choices[(choices.indexOf(speed) + 1) % choices.length];
      } else if (k === 'back') actions.command('preset-state');
      else if (k === 'wide') actions.command('expand');
      else if (k === 'hd' || k === 'png') {
        st.motion = false;
        plate.set(k === 'png' || !plate.show(), k === 'png');
        sceneKey = '';
      } else if (k === 'split' || k === 'split-off') split(k === 'split');
      else if (k === 'split-find' && divider.active()) {
        st.motion = false;
        finder.toggle();
      } else if (k === 'split-dismiss') finder.close(true);
      else if (k.startsWith('split-site-')) focusPart(k.slice('split-site-'.length));
      else if (k.startsWith('split-') && divider.command(k)) {
        frameSelection();
        sceneKey = '';
        if (k === 'split-clear' || k === 'split-focus') actions.layersChanged();
      } else if (k === 'duo-day-open') enterBreaks(detail?.options, undefined, detail?.signal, true);
      else if (duo.model()?.trial?.day && /^duo-day-mode-(?:water|both|walk)$/.test(k)) {
        const mode = k.slice('duo-day-mode-'.length);
        const current = duo.snapshot();
        if (mode !== current.breaks.options.mode) {
          const key = mode === 'water' && current.key === 'glucose' ? 'bladder' : current.key;
          const base =
            current.breaks.options.mode === 'tempo' ? beforeTempo?.options : current.breaks.options;
          enterBreaks({ ...base, mode }, seconds, key, true);
        }
      } else if (k === 'duo-breaks-open') enterBreaks(detail?.options, undefined, detail?.signal);
      else if (k === 'duo-break-reset' && duo.model()?.trial) {
        const day = !!duo.model().trial.day;
        enterBreaks({}, day ? undefined : 1875, duo.snapshot().key, day);
      } else if (k === 'duo-breaks' || k === 'duo-break-return') {
        if (duo.model()?.trial) {
          leaveStudy();
          actions.layersChanged();
        } else enterBreaks();
      } else if (k === 'duo-study-open') enterStudy();
      else if (k === 'duo-evidence') {
        if (originalDay && !duo.model()?.trial) {
          leaveStudy();
          actions.layersChanged();
        } else enterStudy();
      } else if (originalDay && (k === 'duo-study-primary' || k === 'duo-study-secondary'))
        enterStudy(k.slice(10));
      else if (k === 'duo') compare(!duo.active());
      else if (k === 'duo-close') compare(false);
      else if (k === 'duo-open' || k === 'duo-omit')
        compare(true, k === 'duo-omit' ? { kind: 'rest' } : undefined);
      else if (k.startsWith('duo-') && duo.command(k.slice(4), seek)) {
        st.motion = false;
        sceneKey = '';
      } else if (k === 'compare' && range.bout) actions.command('rt-event-' + index);
      else if (k === 'follow' || k === 'choose') track(row.channels[0]?.key || 'FJ1439');
      else if (k === 'sole') support(sole.side() ? null : follow.selected()?.side ? 'L' : 'R');
      else if (k === 'sole-R' || k === 'sole-L') support(k.at(-1), true);
      else if (k.startsWith('pf-') && sole.command(k)) {
        sceneKey = '';
        if (k === 'pf-lab' || k === 'pf-plate') {
          st.motion = false;
          board.parentElement.scrollTop = 0;
          actions.layersChanged();
        }
      } else if (k === 'foot-off') support(null);
      else if (k === 'foot-R' || k === 'foot-L') support(k.at(-1));
      else if (k === 'foot-top' || k === 'foot-bottom') {
        sole.toggle(k === 'foot-top');
        fit();
      } else if (k === 'foot-resume' && range.bout?.kind === 'walk') {
        seek(range.zero - 6);
        loadPoint(50);
      } else if (k === 'load-peak') loadPoint('peak');
      else if (k === 'load-10' || k === 'load-90') loadPoint(Number(k.slice(5)));
      else if (k.startsWith('load-step-')) loadPoint(Number(k.slice(10)));
      else if (k.startsWith('load-axis-') && sole.pick(k.slice(10))) sceneKey = '';
      else if (k === 'unfollow') track(null);
      else if (k === 'peak') stride('peak');
      else if (k === 'steady' && range.bout?.kind === 'walk') seek(range.zero - 6);
      else if (k === 'isolate') follow.toggle();
      else if (k.startsWith('pick-')) track(k.slice(5));
      else if (k === 'fit') fit();
      else if (k === 'start' && range.bout) seek(60 * range.bout.start);
      else if (k.startsWith('at-') && range.bout) seek(range.zero + Number(k.slice(3)));
      else if (k.startsWith('layer-')) switchLayer(k.slice(6));
      else if (k.startsWith('metric-') && m[k.slice(7)]) {
        signal = k.slice(7);
        drawPlot();
      } else return false;
      return true;
    }
    function pick(p) {
      if (divider.active()) {
        st.motion = false;
        finder.close();
        const wasTracking = !!divider.tracked();
        divider.pick(p);
        frameSelection();
        if (wasTracking) actions.layersChanged();
        sceneKey = '';
        return;
      }
      if (!p) return;
      if (!duo.active() && layer === 'muscle' && S.GaitRig.sites.includes(p.key)) return track(p.key);
      const layerKey = ['state', 'muscle', 'skeleton', null, null, 'chest', 'chest', 'circulation'][p.layer];
      if (layerKey && layer !== layerKey) switchLayer(layerKey);
    }
    function info() {
      if (!active(st) || !row) return null;
      return {
        index,
        seconds,
        inspection: plate.info(),
        speed,
        signal,
        layer,
        range: { ...range, bout: range.bout ? { ...range.bout } : null },
        phase: row.phase,
        transition: row.transition,
        activity: row.bout?.kind ?? null,
        state: { ...row.state },
        motion: st.motion,
        pipeline: player?.info() ?? null,
        ...(layer === 'tract' ? { urinary: drain.inspect() } : {}),
        sip: sip.info(row, duo.other(), seconds),
        bite: bite.info(),
        trace: trace.info(),
        tempo: tempo.info(),
        following: follow.info(),
        support: sole.info(),
        comparison: duo.info(),
        split: divider.snapshot(),
        posed: !!row.pose,
        channels: row.channels.map((x) => ({ ...x })),
        stance: row.pose?.markers.map((m) => m.stance) ?? null,
        bounds: [root.clientWidth, root.clientHeight, head, foot],
      };
    }
    return {
      open,
      close,
      tick,
      fit,
      advance,
      waiting: () => player?.waiting(),
      inspecting: plate.show,
      inspected: (frame) =>
        plate.finish(frame, {
          height,
          top: head,
          bottom: foot,
          layer: P.layers(t)[layer],
          clock: P.time(run, seconds),
          urinary: layer === 'tract',
          liquid: sip.transit(),
          split: divider.active(),
          order: bite.active()?.dose
            ? t('한입 ', 'Bite ') + (bite.active().i + 1) + '/' + bite.active().plan.count
            : '',
          bite: !!bite.active(),
          passage: bite.passage.active(),
          trace: !!trace.active(),
        }),
      camera,
      centerY,
      centerX: (w) => w / 2,
      options,
      dual: duo.active,
      peerPose: () => actor(duo.other()),
      reference: () =>
        duo.active() && row
          ? {
              liveMotion: true,
              pose: actor(row),
              camera: viewAt(width, height, row),
              beat: row.state.beat,
              breath: row.state.breath,
              tidal: row.state.tidal,
              bladder: run.data.bladder[row.state.minute],
              ...(layer === 'tract' ? drain.geometry(0) : {}),
              ...(bite.active()
                ? { levels: B.presets[layer], reveal: layer === 'state', ...bite.geometry(true) }
                : sip.geometry(true, seconds)),
              ...trace.geometry(true, actor(row)),
            }
          : null,
      bodyAt: () => false,
      center: (p) => p?.bounds?.center,
      tracking: () =>
        layer === 'tract' || sip.transit() || !!bite.active() || !!trace.active() || divider.tracked(),
      foot: sole.side,
      pose: () => actor(row),
      annotate,
      slider,
      command,
      info,
      snapshot,
      restore,
      pick,
      setDay,
      dispose: close,
    };
  }
  S.LiveMotionView = Object.freeze({ active, markup, trigger, create });
})(globalThis.HWMStudio);
