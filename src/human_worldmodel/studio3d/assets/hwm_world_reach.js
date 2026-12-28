/* One grasp inside a selected intake. Seconds belong to the gesture.
 * Only the main timeline or editing an event can change physiology. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    R = S.ReachRig,
    D = S.Dynamics;
  function shapeOf(e) {
    if (e?.kind === 'water' || (e?.kind === 'meal' && e.drinkRate)) return 'glass';
    if (e?.kind === 'coffee') return 'cup';
    if (e?.kind === 'meal') {
      const items = D.offered(e).items;
      return items?.length === 1 && items[0].id === 'apple' ? 'apple' : 'food';
    }
    return null;
  }
  function active(events, minute, index) {
    const picked = events[index];
    const e =
      shapeOf(picked) && D.intakeRate(picked, minute, 1) >= 1e-4
        ? picked
        : S.WorldSession.movements(events, minute).intake;
    if (!e) return null;
    const shape = shapeOf(e),
      { seconds, task, phase } = R.pathFor(shape);
    return { event: e, shape, task, seconds, peak: phase[2] };
  }
  // An explicit row selects that intake, even when two events start at
  // the same minute. U prefers a current event and otherwise navigates to
  // the most recent intake. A future event needs an explicit time jump.
  function locate(st, index) {
    const { current, base } = st.result,
      minute = st.minute;
    if (index !== undefined) {
      const e = current.events[index];
      return shapeOf(e) ? { minute: e.at, index } : null;
    }
    if (active(current.events, minute) || (st.pair && active(base.events, minute))) return { minute };
    const order = [...current.events, ...(st.pair ? base.events : [])]
      .filter(shapeOf)
      .map((e) => e.at)
      .sort((a, b) => a - b);
    return order.length ? { minute: order.findLast((at) => at <= minute) ?? order[0] } : null;
  }
  function motionName(shape, t) {
    return shape === 'cup'
      ? t('커피 마시기', 'Sip coffee')
      : shape === 'glass'
        ? t('마시기', 'Drink')
        : t('한입 먹기', 'Take a bite');
  }
  function objectName(shape, t) {
    return shape === 'cup'
      ? t('머그잔', 'Mug')
      : shape === 'glass'
        ? t('물잔', 'Tumbler')
        : shape === 'apple'
          ? t('사과', 'Apple')
          : t('음식 모형', 'Food model');
  }
  function stageName(stage, shape, t) {
    const drink = shape === 'glass' || shape === 'cup';
    switch (stage) {
      case 'reach':
        return t('손 뻗기', 'Reach');
      case 'carry':
        return t('들어 올리기', 'Lift');
      case 'sip':
        return drink ? t('한 모금', 'Sip') : t('한입', 'Bite');
      case 'place':
        return t('내려놓기', 'Lower');
      case 'return':
        return t('손 거두기', 'Return');
      default:
        return t('휴식', 'Rest');
    }
  }
  function markup({ t }) {
    const { btn, tool, icon } = S.WorldView;
    return `<div id="w-reach" hidden>
   ${btn('reach', t('이 시점의 섭취 동작 (U)', 'Intake gesture at this time (U)'), icon('play', 14) + '<span></span>', 'w-reach-start')}
   <div id="w-reach-tools" hidden>
     <div class="w-reach-title">
       <strong id="w-reach-object"></strong><span id="w-reach-phase"></span>
       <span id="w-reach-angle"></span>
       ${btn('reach-study', t('학습 데이터와 동작 예측', 'Motion data and forecasts'), icon('chart', 14) + '<span>' + t('예측', 'Forecast') + '</span>', 'w-reach-study')}
     </div>
     <div class="w-reach-play">
       ${tool('reach-play', t('재생 또는 일시 정지 (U)', 'Play or pause (U)'), 'play')}
       <input id="w-reach-position" type="range" min="0" max="1000" step="1" value="0" aria-label="${t('동작 재생 위치', 'Gesture position')}">
       <span id="w-reach-time"></span>
       ${btn('reach-speed', t('동작 재생 속도', 'Gesture playback rate'), '1×', 'w-reach-rate')}
       ${tool('reach-camera', t('전신과 상체 전환', 'Switch between body and upper body'), 'focus')}
       ${tool('reach-stop', t('동작을 닫고 원래 화면으로 (Esc)', 'Leave gesture and restore camera (Esc)'), 'close')}
     </div>
   </div>
 </div>`;
  }
  function create(host, st) {
    const { t } = st.l;
    const panel = host.querySelector('#w-reach'),
      q = (sel) => panel.querySelector(sel),
      button = (k) => q('[data-w="reach-' + k + '"]');
    const shortcut = q('.w-reach-start'),
      tools = q('#w-reach-tools'),
      slider = q('input'),
      timer = q('#w-reach-time'),
      label = q('#w-reach-object'),
      phase = q('#w-reach-phase'),
      angle = q('#w-reach-angle');
    const { icon } = S.WorldView;
    let state = null,
      current = null,
      reference = null,
      key,
      stamp = '';
    let ready;
    function context() {
      const run = st.result;
      if (state && (state.run !== run || state.minute !== st.minute || st.section)) stop();
      if (key && key.run === run && key.minute === st.minute && key.pair === st.pair && key.index === state?.index)
        return;
      key = { run, minute: st.minute, pair: st.pair, index: state?.index };
      current = active(run.current.events, st.minute, state?.index);
      reference = st.pair ? active(run.base.events, st.minute) : null;
      if (state && !current && !reference) stop();
      if (state) state.time = Math.min(duration(), state.time);
    }
    function duration() {
      return Math.max(current?.seconds || 0, reference?.seconds || 0);
    }
    function begin(index) {
      if (state) stop();
      const run = st.result;
      const initial =
        active(run.current.events, st.minute, index) || (st.pair && active(run.base.events, st.minute));
      if (!initial || st.section) return false;
      const still = root.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const original = { view: { ...st.view }, pan: st.pan };
      st.pan = false;
      st.lens = null;
      st.part = null;
      st.focus = -1;
      state = st.reach = {
        run,
        minute: st.minute,
        index,
        playing: !still,
        time: still ? initial.peak * initial.seconds : 0,
        rate: 1,
        upper: true,
        original,
      };
      key = null;
      context();
      return true;
    }
    function stop() {
      if (state) Object.assign(st, state.original);
      state = st.reach = null;
      key = null;
    }
    function toggle() {
      if (!state) return false;
      if (state.time >= duration()) state.time = 0;
      state.playing = !state.playing;
      return true;
    }
    function seek(value) {
      if (!state || !Number.isFinite(value)) return;
      state.playing = false;
      state.time = duration() * Math.min(1, Math.max(0, value / 1000));
    }
    function stepRate() {
      if (state) state.rate = state.rate === 1 ? 0.5 : state.rate === 0.5 ? 0.25 : 1;
    }
    function pause() {
      if (state) state.playing = false;
    }
    function tick(dt) {
      if (!state?.playing) return;
      state.time = Math.min(duration(), state.time + dt * state.rate);
      if (state.time === duration()) state.playing = false;
    }
    function pose(base = false) {
      if (!state) return null;
      const item = base ? reference : current;
      if (!item) return (ready ??= R.neutral());
      if (item.last !== state.time) {
        item.last = state.time;
        item.pose = R.frame(item.shape, state.time / item.seconds);
      }
      return item.pose;
    }
    function info() {
      if (!state) return null;
      const side = (item, base) => {
        if (!item) return null;
        const p = pose(base);
        return {
          kind: item.event.kind,
          at: item.event.at,
          shape: item.shape,
          task: item.task,
          seconds: item.seconds,
          phase: p.phase,
          stage: p.stage,
          elbow: p.arm.elbowAngle,
          tilt: p.tilt,
        };
      };
      return {
        playing: state.playing,
        rate: state.rate,
        elapsed: state.time,
        duration: duration(),
        upper: state.upper,
        current: side(current, false),
        reference: side(reference, true),
      };
    }
    function update() {
      context();
      const item = current || reference,
        on = !!state;
      // A meal on the timeline may suggest a reach action. Do not draw
      // that shortcut over a different anatomical study's controls.
      const off =
        (!state && !!st.studyMode) ||
        !!st.sequence ||
        !!st.section ||
        !!st.part ||
        !!st.stride ||
        !item ||
        (!state && (st.lens || st.view.zoom > 1.75 || !host.querySelector('#w-stride').hidden));
      if (host.dataset.reach !== String(on)) host.dataset.reach = String(on);
      if (panel.hidden !== !!off) panel.hidden = !!off;
      if (off) return;
      const id = [
        on,
        item.shape,
        current?.shape,
        reference?.shape,
        state?.playing,
        state?.rate,
        state?.upper,
        st.pair,
      ].join('/');
      if (id !== stamp) {
        stamp = id;
        shortcut.hidden = on;
        tools.hidden = !on;
        const name = motionName(item.shape, t);
        shortcut.querySelector('span').textContent = name;
        shortcut.title = shortcut.ariaLabel = name + ' (U)';
        if (on) {
          const moving = state.playing;
          const ctl = button('play');
          ctl.setAttribute('aria-pressed', String(moving));
          ctl.title = ctl.ariaLabel =
            (moving ? t('동작 멈춤', 'Pause gesture') : t('동작 재생', 'Play gesture')) + ' (U)';
          ctl.innerHTML = icon(moving ? 'pause' : 'play', 16);
          button('speed').textContent = state.rate + '×';
          button('camera').setAttribute('aria-pressed', String(!state.upper));
          button('camera').title = button('camera').ariaLabel = state.upper
            ? t('앉은 전신 보기', 'View seated body')
            : t('상체 확대', 'Frame upper body');
          button('camera').innerHTML = icon(state.upper ? 'focus' : 'lens', 16);
          const caption = (it) => (it ? objectName(it.shape, t) : t('휴식', 'Rest'));
          label.textContent = st.pair ? caption(reference) + ' / ' + caption(current) : name;
          label.title = t(
            '앉아서 한 번 하는 동작입니다. 섭취량과 생리 시간은 바뀌지 않습니다.',
            'One seated gesture. Intake and simulation time stay fixed.',
          );
        }
      }
      if (!on) return;
      const p = pose(!current);
      const title = stageName(p.stage, item.shape, t);
      if (phase.textContent !== title) phase.textContent = title;
      const reading = t('팔꿈치 ', 'Elbow ') + Math.round(p.arm.elbowAngle) + '°';
      if (angle.textContent !== reading) angle.textContent = reading;
      const s = state.time.toFixed(1) + ' / ' + duration().toFixed(1) + t('초', ' s');
      if (timer.textContent !== s) {
        timer.textContent = s;
        slider.setAttribute('aria-valuetext', title + ' · ' + s);
      }
      slider.value = String(Math.round((state.time / duration()) * 1000));
    }
    return {
      begin,
      toggle,
      pause,
      seek,
      stepRate,
      tick,
      stop,
      update,
      info,
      pose,
      moving: () => !!state?.playing,
    };
  }
  S.WorldReach = Object.freeze({ shapeOf, active, locate, motionName, objectName, stageName, markup, create });
})(globalThis);
