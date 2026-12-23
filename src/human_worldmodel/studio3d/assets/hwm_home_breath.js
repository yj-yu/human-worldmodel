/* Animate in real seconds at the rate of the displayed body minute.
 * An action can cover many virtual minutes in one clip. Neither a blink
 * nor exploring one breath writes to the solver, route or day file. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    L = S.Lung;
  const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
  const smooth = (x) => x * x * (3 - 2 * x);

  // Integral in clip seconds of each minute's piecewise-constant rate.
  // The clock for drinking is nonlinear, including stationary intervals
  // for lifting the cup. Use exactly the same inverse as the seek bar.
  function track(rates, at, count, seconds, timeline = null) {
    const edge = new Float64Array(count + 1),
      turn = new Float64Array(count + 1);
    for (let i = 1; i <= count; i++) {
      edge[i] = seconds * (timeline ? timeline.seek(i / count) : i / count);
      turn[i] = turn[i - 1] + ((edge[i] - edge[i - 1]) * rates[at + i - 1]) / 60;
    }
    return (phase, shown) => {
      const i = clamp(shown - at, 0, count);
      const elapsed = seconds * phase;
      return { elapsed, turns: turn[i] + ((elapsed - edge[i]) * rates[at + i]) / 60 };
    };
  }

  // Deterministic eyelid path for replay. A fast close, brief contact
  // and slower reopening. No inference of fatigue or alertness.
  const intervals = [1.81, 5.34, 9.83, 13.52];
  // Visual time belongs to the visible figure. The day, position, action
  // and the editable lung cycle must not advance when its clock is off.
  function idlePace() {
    let last = null,
      cost = 0;
    function step(ms, ready) {
      const gap = last === null ? 0 : ms - last;
      last = ready ? ms : null;
      return ready && gap > 0 && gap <= 1000 ? gap / 1000 : 0;
    }
    // Reserve most of each interval for input and other work. Software
    // rendering is opt-in and uses the moving mesh at a lower cadence.
    function delay(ms, software, portrait) {
      cost += (clamp(ms, 0, 180) - cost) * 0.35;
      const period = Math.max(software ? 140 : portrait ? 40 : 54, 2.8 * cost);
      return Math.max(10, period - ms - 7);
    }
    function permitted(mode, reduced, software, saving) {
      return !reduced && (mode === 'on' || (mode === 'auto' && !software && !saving));
    }
    return { step, delay, permitted };
  }
  function blink(elapsed) {
    const u = elapsed % 17.35;
    for (const at of intervals) {
      const t = u - at;
      if (t >= 0 && t < 0.252) return smooth(clamp(Math.min(t / 0.09, (0.252 - t) / 0.137)));
    }
    return 0;
  }
  // Small visual shifts in head coordinates. Use the same clock as the
  // lids so revisiting a clip frame gives exactly the same fixation.
  const glances = [
    [0, 0, 0],
    [0.67, 0.025, 0.011],
    [intervals[0] + 0.04, -0.064, -0.027],
    [3.32, -0.035, 0.006],
    [4.96, -0.009, 0.003],
    [intervals[1] + 0.04, 0.039, -0.037],
    [6.58, 0.052, -0.013],
    [7.9, 0.018, 0.016],
    [intervals[2] + 0.04, -0.056, 0.006],
    [11, -0.029, -0.02],
    [11.94, -0.044, -0.011],
    [intervals[3] + 0.04, 0.037, 0.015],
    [15.94, 0, 0],
  ];
  function look(elapsed) {
    const u = elapsed % 17.35;
    let i = 0;
    while (i + 1 < glances.length && u >= glances[i + 1][0]) i++;
    const [at, x, y] = glances[i];
    const [, a, b] = glances[Math.max(0, i - 1)];
    const t = smooth(clamp((u - at) / 0.118));
    return [a + (x - a) * t, b + (y - b) * t];
  }
  function read(data, at, time, phase = null) {
    const cycle = L.breath(data.breaths[at], data.tidal[at]);
    const turns = time.turns + 0.115;
    const position = phase ?? turns - Math.floor(turns);
    const sample = L.sample(cycle, position);
    return { cycle, phase: position, ...sample, lid: blink(time.elapsed), look: look(time.elapsed) };
  }
  function controls(t, btn) {
    const label = t('한 호흡의 진행 단계', 'Phase of one breath');
    return `<div id="hm-breath" hidden>
       <div><output id="hm-breath-label" for="hm-breath-phase"></output><span id="hm-breath-seconds"></span></div>
       <input id="hm-breath-phase" type="range" min="0" max="1000" step="1" value="0" aria-label="${label}">
       <div>${btn('inside-cycle', t('한 호흡 재생', 'One breath'))}
       ${btn('inside-airways', t('기관지', 'Airways'), '', '', 'aria-pressed="false"')}</div>
       <small id="hm-breath-guide"></small>
    </div>`;
  }
  function measures(data, t) {
    return [
      ['breaths', '호흡수', 'Rate', data.breaths[t], '/min', 1],
      ['tidal', '1회 호흡량', 'Tidal volume', data.tidal[t], 'mL', 0],
      ['ventilation', '분당 환기량', 'Ventilation', data.ventilation[t], 'L/min', 1],
    ];
  }
  const camera = () => ({ yaw: 0.14, pitch: 0.055, zoom: 1 });
  function create(scope, t, signal, redraw) {
    const $ = (s) => scope.querySelector('#hm-' + s);
    const btn = (s) => scope.querySelector('[data-hm="inside-' + s + '"]');
    const panel = $('breath'),
      stage = $('breath-model'),
      pick = $('organ-pick');
    const range = $('breath-phase'),
      play = btn('cycle'),
      parts = btn('airways');
    const on = (target, kind, fn, f = {}) => target.addEventListener(kind, fn, { ...f, signal });
    const fingers = new Map();
    const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const span = () => Math.max(1, distance(...fingers.values()));
    let engine = null,
      view = camera(),
      drag = null,
      airways = false,
      selected = -1,
      detail = null;
    let manual = null,
      running = false,
      start = null,
      source = null,
      stamp = '',
      lastKey = '';
    function title() {
      const label = detail ? t(detail.ko || detail.name, detail.name) : t('돌려 보기', 'Rotate');
      pick.textContent = pick.title = label;
    }
    function resetTime() {
      running = false;
      start = manual = null;
      if ($('organs').dataset.side === 'breath') $('organs').dataset.side = 'now';
    }
    function stop() {
      resetTime();
      source = null;
      range.disabled = play.disabled = true;
      panel.dataset.locked = 'false';
      panel.dataset.playing = 'false';
      delete panel.dataset.phase;
      stamp = lastKey = '';
      fingers.clear();
      drag = null;
    }
    function reset() {
      view = camera();
      selected = -1;
      detail = null;
      title();
      redraw();
    }
    function active(value, day) {
      panel.hidden = stage.hidden = !value;
      $('organ-model').hidden = value;
      scope.querySelector('#hm-organ-stage .pf-glass').hidden = value;
      if (!value) {
        if (source) stop();
        return;
      }
      if (source !== day.run.data || !stamp.startsWith(day.at + '|')) stop();
      title();
      redraw();
    }
    function command(k) {
      if (k === 'inside-airways') {
        airways = !airways;
        selected = -1;
        detail = null;
        title();
        parts.setAttribute('aria-pressed', String(airways));
      } else if (k === 'inside-cycle') {
        if (play.disabled) return;
        if (running) {
          start = null;
          running = false;
        } else {
          if (manual === null || manual >= 1) manual = 0;
          running = true;
          start = null;
        }
      } else return false;
      redraw();
      return true;
    }
    function draw(state, moving) {
      const depth = Math.min(state.cycle.depth, L.LIMIT);
      engine ??= S.LungRender.create(
        stage,
        () => {
          lastKey = '';
          redraw();
        },
        { motionPixels: 72000 },
      );
      const key = [
        stage.clientWidth,
        stage.clientHeight,
        view.yaw,
        view.pitch,
        view.zoom,
        depth,
        state.volume,
        selected,
        airways,
        moving,
      ].join('|');
      if (key === lastKey) return;
      lastKey = key;
      engine.draw(
        [
          {
            volume: state.volume,
            maxDepth: depth,
            mapLimit: 0.6,
            mode: 'free',
            map: 0,
            split: false,
            opacity: airways ? 0.29 : 0.97,
            selected,
            airway: true,
            vessels: true,
          },
        ],
        view,
        348 + depth * 0.041,
        moving,
      );
    }
    function sample(motion, data, at, elapsed, locked) {
      const key = at + '|' + elapsed;
      if (source !== data || stamp !== key || !locked) resetTime();
      source = data;
      stamp = key;
      const now = performance.now();
      if (running) {
        start ??= now - manual * motion.cycle.seconds * 1000;
        manual = clamp((now - start) / (motion.cycle.seconds * 1000));
        if (manual >= 1) {
          running = false;
          start = null;
        } else redraw();
      }
      const phase = manual ?? motion.phase;
      const { cycle } = motion;
      const current = manual === null ? motion : { ...motion, ...L.sample(cycle, phase), phase, playing: running };
      const box = $('organs');
      box.dataset.side = running ? 'breath' : 'now';
      panel.dataset.playing = String(running);
      panel.dataset.phase = phase.toFixed(5);
      panel.dataset.volume = current.volume.toFixed(4);
      panel.dataset.locked = String(locked);
      const label =
        phase === 1
          ? t('날숨 끝', 'End exhale')
          : phase === cycle.inspiratory
            ? t('들숨 끝', 'Peak')
            : current.rising
              ? t('들숨', 'Inhale')
              : t('날숨', 'Exhale');
      const seconds = (phase * cycle.seconds).toFixed(2) + ' / ' + cycle.seconds.toFixed(2) + ' s';
      const expansion = '+' + Math.round(current.volume) + ' mL';
      $('breath-label').textContent = label + ' · ' + expansion;
      $('breath-seconds').textContent = seconds;
      range.disabled = play.disabled = !locked;
      range.value = String(Math.round(phase * 1000));
      range.setAttribute('aria-valuetext', label + ' · ' + expansion + ' · ' + seconds);
      const name = running
        ? t('일시 정지', 'Pause')
        : manual > 0 && manual < 1
          ? t('이어서', 'Resume')
          : t('한 호흡 재생', 'One breath');
      if (play.textContent !== name) {
        play.textContent = name;
        play.title = name;
        play.setAttribute('aria-label', name);
      }
      $('breath-guide').textContent = locked
        ? t('이 시각의 한 호흡을 실제 속도로 봅니다.', 'One breath at this minute, in real time.')
        : t('멈추면 한 호흡을 따로 볼 수 있습니다.', 'Pause to explore one breath.');
      draw(current, !locked || running || !!drag);
      return current;
    }
    on(range, 'input', () => {
      running = false;
      start = null;
      manual = Number(range.value) / 1000;
      redraw();
    });
    const orbit = (dx, dy, scale = 1) => {
      view.yaw += dx;
      view.pitch = clamp(view.pitch + dy, -1.49, 1.49);
      view.zoom = clamp(view.zoom * scale, 0.65, 3.5);
      redraw();
    };
    const point = (e) => [e.clientX, e.clientY];
    on(stage, 'pointerdown', (e) => {
      if (e.button !== 0 || fingers.size === 2) return;
      fingers.set(e.pointerId, point(e));
      stage.setPointerCapture(e.pointerId);
      const pair = fingers.size === 2;
      drag = { from: point(e), moved: pair };
    });
    on(stage, 'pointermove', (e) => {
      const pos = fingers.get(e.pointerId);
      if (!pos || !drag) return;
      const gap = fingers.size === 2 ? span() : null;
      fingers.set(e.pointerId, point(e));
      if (!drag.moved && distance(drag.from, point(e)) < 4) return;
      drag.moved = true;
      if (gap) orbit(0, 0, span() / gap);
      else orbit((pos[0] - e.clientX) * 0.014, (e.clientY - pos[1]) * 0.014);
    });
    function release(e) {
      if (!fingers.delete(e.pointerId)) return;
      if (engine && drag && !drag.moved && e.type === 'pointerup') {
        const id = engine.pick(e);
        selected = id === selected ? -1 : id;
        detail = selected < 0 ? null : engine.part(selected);
        title();
      }
      if (fingers.size === 0) drag = null;
      redraw();
    }
    for (const event of ['pointerup', 'lostpointercapture', 'pointercancel']) on(stage, event, release);
    on(
      stage,
      'wheel',
      (e) => {
        e.preventDefault();
        orbit(0, 0, Math.exp(clamp(-e.deltaY * 0.0015, -0.22, 0.22)));
      },
      { passive: false },
    );
    on(stage, 'keydown', (e) => {
      const shift = {
        ArrowLeft: [0.16, 0],
        ArrowRight: [-0.16, 0],
        ArrowUp: [0, -0.14],
        ArrowDown: [0, 0.14],
        '+': [0, 0, 1.15],
        '=': [0, 0, 1.15],
        '-': [0, 0, 1 / 1.15],
      }[e.key];
      if (shift) orbit(...shift);
      else if (e.key === 'Home') reset();
      else return;
      e.preventDefault();
    });
    on(document, 'visibilitychange', () => {
      if (document.hidden) {
        start = null;
        running = false;
      } else if (!panel.hidden) redraw();
    });
    const observer = new ResizeObserver(() => {
      if (!panel.hidden) redraw();
    });
    observer.observe(stage);
    signal.addEventListener(
      'abort',
      () => {
        stop();
        observer.disconnect();
        engine?.dispose();
        engine = null;
      },
      { once: true },
    );
    return { active, reset, sample, stop, command };
  }
  S.HomeBreath = Object.freeze({ idlePace, track, blink, look, read, controls, measures, create });
})(globalThis);
