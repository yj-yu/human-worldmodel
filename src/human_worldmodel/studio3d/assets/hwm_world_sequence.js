/* Schedule playback in the whole-body viewer. The active scenario and
 * reference share simulation minutes and a variable-rate playhead. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    T = S.ActionTrack,
    V = S.WorldView,
    B = S.Body;
  function transport(t) {
    return `<div class="w-rate-stack">
      ${V.btn('speed', t('재생 속도', 'Playback speed'), '1×', 'w-speed')}
      ${V.btn('sequence', t('일정 처음부터 동작 재생 (X)', 'Play actions from the start (X)'), V.icon('film', 15) + '<span>' + t('동작', 'Actions') + '</span>', 'w-sequence-switch', 'aria-pressed="false" aria-keyshortcuts="X"')}
    </div>`;
  }
  function markup(t) {
    const card = (id) =>
      `<div class="wsq-lane" id="wsq-${id}"><div><b></b><span></span></div><strong></strong></div>`;
    return `<section id="w-sequence" hidden aria-label="${t('일정에 맞춘 동작과 내부 상태', 'Scheduled actions and internal state')}">
    <div class="wsq-captions">${card('base')}${card('current')}</div>
    <div class="wsq-bar">
      ${V.tool('sequence-restart', t('처음부터 동작 재생', 'Replay actions'), 'reset')}
      ${V.tool('sequence-earlier', t('이전 동작 경계로', 'Previous action boundary'), 'back')}
      <label><span id="wsq-clock"></span><input type="range" id="w-sequence-position" min="0" max="10000" step="1" aria-label="${t('동작 재생 위치 · 시뮬레이션 시간은 가변 속도', 'Action playhead · variable simulation speed')}"></label>
      ${V.tool('sequence-later', t('다음 동작 경계로', 'Next action boundary'), 'forward')}
      ${V.tool('sequence-detail', t('현재 일정의 포도당 경로 (F)', 'Glucose pathways for this schedule (F)'), 'stomach')}
      ${V.tool('sequence-stop', t('동작 닫기 (X)', 'Leave action playback (X)'), 'close')}
    </div></section>`;
  }
  // Keep both panels at the same scale, with room for a table or cycle.
  function camera(sides, w, h, space) {
    const rows = sides.map((side) => side.row);
    const allSeated = rows.every((r) => r.seated),
      table = rows.some((r) => r.seated);
    const ride = rows.some((r) => r.move?.kind === 'ergometer'),
      running = rows.some((r) => r.move?.kind === 'run'),
      stairs = rows.some((r) => r.move?.kind === 'stairs');
    const moving = rows.some((r) => r.move);
    const depth = stairs ? 1.52 : ride ? 1.47 : running ? 1.45 : table ? 1.18 : moving ? 1.12 : 0.8;
    const height = stairs ? 2.24 : allSeated ? 1.52 : ride ? 2.06 : 1.875;
    const yaw = stairs ? -1.16 : ride ? -1.04 : running ? -1.0 : table ? -0.84 : moving ? -0.74 : -0.26;
    const scale = Math.min((w - space) / depth, h / height);
    const zoom = scale / B.frame(B.initialView(), w, h).scale;
    return {
      ...B.initialView(),
      yaw,
      zoom,
      pitch: allSeated ? -0.12 : -0.106,
      y: allSeated ? 0.215 : 0,
      x: (table ? -0.062 : 0) + space / (2 * scale),
    };
  }
  function create(host, st, actions) {
    const { t, at, eventName, eventLine } = st.l;
    const inset = S.ActionInset.create(host, st);
    const panel = host.querySelector('#w-sequence'),
      el = host.querySelector('#w-surface');
    const control = (k) => host.querySelector('[data-w="sequence-' + k + '"]');
    const toggle = host.querySelector('[data-w="sequence"]'),
      slider = panel.querySelector('input');
    const clock = panel.querySelector('#wsq-clock'),
      prev = control('earlier'),
      next = control('later');
    const left = panel.querySelector('#wsq-base'),
      right = panel.querySelector('#wsq-current');
    const still = root.matchMedia('(prefers-reduced-motion: reduce)');
    const stamp = (node, value) => {
      if (node.textContent !== value) node.textContent = value;
    };
    let state = null,
      fit = null;
    function offset(seconds) {
      const { track } = state;
      state.frame = T.frame(track, seconds);
      st.minute = state.frame.minute;
    }
    function seek(minute, fraction = 0.5) {
      if (state) offset(T.at(state.track, minute, fraction));
    }
    function sync() {
      if (!state) return;
      const { current, base } = st.result;
      if (state.track && st.pair === !!state.track.reference) return;
      state.track = T.compile(current, st.pair ? base : null);
      left.hidden = !st.pair;
      seek(st.minute, state.frame?.fraction ?? 0);
      state.stamp = '';
    }
    function begin() {
      const label = t('동작 닫기 (X)', 'Leave action playback (X)');
      toggle.title = toggle.ariaLabel = label;
      toggle.setAttribute('aria-pressed', 'true');
      panel.hidden = false;
      host.dataset.sequence = 'true';
      state = st.sequence = { snapshot: { view: { ...st.view }, pan: st.pan }, rate: 1 };
      st.part = null;
      st.pan = false;
      st.lens = null;
      st.focus = -1;
      st.minute = 0;
      sync();
      seek(0, still.matches ? 0.5 : 0);
      return !still.matches;
    }
    function stop() {
      if (!state) return;
      inset.reset();
      Object.assign(st, state.snapshot);
      state = st.sequence = fit = null;
      const label = t('일정 처음부터 동작 재생 (X)', 'Play actions from the start (X)');
      toggle.title = toggle.ariaLabel = label;
      toggle.setAttribute('aria-pressed', 'false');
      panel.hidden = true;
      host.dataset.sequence = 'false';
    }
    function jump(direction) {
      if (!state) return;
      sync();
      const { marks } = state.track;
      const target =
        direction > 0
          ? marks.find((m) => m > st.minute)
          : direction < 0
            ? marks.findLast((m) => m < st.minute)
            : 0;
      if (target !== undefined) seek(target, direction === 0 ? 0 : 0.5);
    }
    function scrub(value) {
      if (state && Number.isFinite(value)) offset((state.track.seconds * value) / 10000);
    }
    function moving() {
      return !!state && st.playing;
    }
    function tick(dt) {
      if (!moving()) return;
      const before = st.minute;
      offset(state.frame.elapsed + dt * state.rate);
      if (before !== st.minute) actions.values();
      if (state.frame.elapsed >= state.track.seconds) actions.play(false);
    }
    function setCamera(sides) {
      const w = el.clientWidth / (st.multi ? 3 : sides.length),
        h = el.clientHeight;
      if (!w || !h) return;
      if (fit && !state.manual) {
        if (['x', 'y', 'zoom'].some((k) => fit[k] !== st.view[k])) state.manual = true;
        if (fit.yaw !== st.view.yaw || fit.pitch !== st.view.pitch)
          state.angle = { yaw: st.view.yaw, pitch: st.view.pitch };
      }
      const space = inset.layout(state, w, h);
      if (state.manual) return;
      fit = Object.assign(camera(sides, w, h, space), state.angle);
      Object.assign(st.view, fit);
    }
    function recenter() {
      if (state) {
        state.manual = false;
        state.angle = null;
        fit = null;
      }
    }
    function scene(side) {
      if (!side) return null;
      if (!('pose' in side)) side.pose = T.pose(side);
      return side.pose;
    }
    function label(node, side, lane) {
      const { row: r } = side,
        { run } = lane,
        m = st.minute;
      const { sample: s, exercise: e, feed: f } = r;
      const extras = r.feeds.filter((it) => e || s || it !== f).map((it) => it.event);
      const reading = (k) => V.value(k, run.data[k][m], 1) + ' ' + V.unit(k);
      const pulse = Math.round(run.data.hr[m]) + ' bpm';
      let kind = 'rest',
        title,
        sub,
        measure;
      if (s) {
        kind = 'void';
        title = t('배뇨', 'Void') + ' · ' + Number(s.ml.toFixed(1)) + ' mL';
        sub = root.innerWidth < 370 ? t('모의', 'Sim.') : t('모의 검체', 'Model sample');
        measure =
          s.mgDl === null
            ? t('빈 방광 · 농도 없음', 'Empty bladder · no concentration')
            : t('요당 ', 'Glucose ') + s.mg.toFixed(2) + ' mg · ' + s.weightVolumePct.toFixed(5) + '% w/v';
        if (e) extras.push(e);
      } else if (e) {
        kind = e.kind;
        title = eventName(e.kind);
        sub = r.move
          ? Math.round(r.cadence) + (r.move.rpm ? ' rpm' : t('보/분', ' spm'))
          : t('수치만', 'Values only');
        measure = pulse + ' · ' + reading('oxygen');
      } else if (f) {
        const p = scene(side);
        kind = f.event.kind;
        title = f.event.items
          ? t(...S.Foods.record(f.event.items[0].id).name) + (f.event.items.length > 1 ? ' +' : '')
          : S.WorldReach.motionName(f.shape, t);
        sub = S.WorldReach.stageName(p.stage, f.shape, t);
      } else if (r.conditions.length) {
        const a = r.conditions[0];
        kind = a.kind;
        title = eventName(a.kind);
        sub = eventLine(a);
      } else {
        title = r.seated ? t('앉아서 휴식', 'Seated rest') : t('휴식', 'Rest');
        sub = pulse;
      }
      if (!measure) {
        const meal = run.events.some((v) => v.kind === 'meal' && v.at <= m);
        if (meal) {
          const { mass } = (lane.ledger ??= S.Pathway.ledger(run));
          measure = reading('glucose') + ' · ' + t('흡수 ', 'Absorbed ') + mass.absorbed[m].toFixed(1) + ' g';
        } else if (f?.event.kind === 'coffee')
          measure = pulse + ' · ' + t('카페인 ', 'Caffeine ') + reading('caffeine');
        else if (run.events.some((v) => ['void', 'water'].includes(v.kind) && v.at <= m))
          measure = pulse + ' · ' + t('방광 ', 'Bladder ') + reading('bladder');
        else measure = reading('glucose') + ' · ' + reading('breaths');
      }
      const extra = extras.map((a) => eventName(a.kind) + ' ' + a.amount + ' ' + st.l.eUnit(a.kind)).join(' + ');
      if (extra) sub = extra;
      const id = [m, title, sub, measure].join('|');
      if (node.hwmState !== id) {
        node.hwmState = id;
        node.dataset.kind = kind;
        stamp(node.querySelector('b'), title);
        stamp(node.querySelector('span'), sub);
        stamp(node.querySelector('strong'), measure);
        const full = [e, ...r.feeds.map((it) => it.event), ...r.conditions]
          .filter(Boolean)
          .map((a) => eventName(a.kind) + ' · ' + eventLine(a));
        if (s?.mgDl != null) full.push(s.mgDl.toFixed(2) + ' mg/dL');
        node.title = [at(run.start, m), ...full, measure].join('\n');
      }
    }
    function update() {
      if (!state) return;
      sync();
      const { frame, track } = state;
      const { current, reference, elapsed } = frame;
      const sides = reference ? [reference, current] : [current];
      setCamera(sides);
      if (reference) label(left, reference, track.reference);
      label(right, current, track.current);
      prev.disabled = st.minute <= 0;
      next.disabled = st.minute >= track.n;
      slider.value = String(Math.round((10000 * elapsed) / track.seconds));
      const text = at(track.current.run.start, st.minute);
      if (state.stamp !== text) {
        state.stamp = text;
        slider.setAttribute('aria-valuetext', text);
        const pace = t('가변 속도', 'Variable rate');
        stamp(clock, pace);
        clock.title = t(
          '한 동작으로 섭취를 나타냅니다. 걷기와 달리기는 분당 걸음 수, 페달은 분당 회전수에 맞춰 재생합니다. 생리 시간은 빠르게 흐릅니다.',
          'Each intake is represented by a gesture. Cadence follows display time while physiology advances in accelerated minutes.',
        );
      }
    }
    function info() {
      if (!state) return null;
      const { frame, track, rate } = state;
      const read = (side) => {
        if (!side) return null;
        const r = side.row;
        return {
          action: r.exercise?.kind ?? r.feed?.event.kind ?? null,
          shape: !r.exercise ? (r.feed?.shape ?? null) : null,
          posture: r.seated ? 'seated' : (r.move?.kind ?? 'standing'),
          phase: side.phase,
          cadence: r.cadence ?? null,
          stage: r.feed && !r.exercise ? (scene(side)?.stage ?? null) : null,
          feeds: r.feeds.map((x) => x.event.kind),
          sample: r.sample ? { ...r.sample } : null,
        };
      };
      return {
        playing: moving(),
        inset: inset.info(),
        elapsed: frame.elapsed,
        seconds: track.seconds,
        rate,
        minute: frame.minute,
        current: read(frame.current),
        reference: read(frame.reference),
      };
    }
    function resume() {
      if (state && state.frame.elapsed >= state.track.seconds) {
        offset(0);
        actions.values();
      }
    }
    return {
      begin,
      stop,
      update,
      moving,
      tick,
      seek,
      jump,
      scrub,
      recenter,
      info,
      resume,
      inset,
      annotate(view, body, pose) {
        if (state) inset.render(state, view, body, pose);
      },
      pose: (base = false) => (state ? scene(base ? state.frame.reference : state.frame.current) : null),
    };
  }
  S.WorldSequence = Object.freeze({ markup, transport, create, camera });
})(globalThis);
