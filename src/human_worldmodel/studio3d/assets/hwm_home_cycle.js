/* A single visual breath at the rates of the held minute. Its origin is
 * the end of the preceding expiration in the visual clock. Preserve the
 * fractional cardiac phase at the cursor, instead of aligning the start
 * of every breath with an arbitrary reference heartbeat. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  function segment(motion, beats, hr) {
    const { cycle, phase } = motion;
    const span = (cycle.seconds * hr) / 60;
    const begin = beats - phase * span;
    function at(f) {
      const pump = begin + span * f;
      return { motion: { ...motion, ...S.Lung.sample(cycle, f), phase: f }, beats: pump };
    }
    return { cycle, span, begin, at };
  }
  // A separate monotonic stopwatch. The preview, the apartment clock and
  // the saved journal never receive the (possibly slowed) elapsed time.
  function cursor(initial = 1, minimumFrames = 1) {
    let phase = null,
      rate = initial,
      last = null,
      playing = false;
    function hold() {
      playing = false;
      last = null;
    }
    function clear() {
      hold();
      phase = null;
    }
    function seek(value) {
      phase = Math.max(0, Math.min(1, value));
      hold();
    }
    function toggle() {
      if (playing) return hold();
      if (phase == null || phase >= 1) phase = 0;
      last = null;
      playing = true;
    }
    function advance(ms, seconds) {
      if (!playing) return phase;
      // This is a local inspection cursor. On a slow display show the
      // intermediate poses instead of losing a whole breath in one draw.
      if (last !== null)
        phase += Math.min(1 / minimumFrames, Math.max(0, ms - last) / (1000 * seconds)) * rate;
      last = ms;
      if (phase >= 1) seek(1);
      return phase;
    }
    return {
      clear,
      hold,
      seek,
      toggle,
      advance,
      slow() {
        rate = rate === 1 ? 0.25 : 1;
        last = null;
      },
      get phase() {
        return phase;
      },
      get rate() {
        return rate;
      },
      get playing() {
        return playing;
      },
    };
  }
  function markup(t) {
    const { btn } = S.HomeView,
      { icon } = S.WorldView;
    const key = t('한 호흡 동안의 심장과 폐', 'Heart and lungs over one breath');
    return `<div id="hm-cycle" role="group" aria-label="${key}" hidden>
      <div class="hm-cycle-line">
       ${btn('section-pulse', t('한 호흡 재생', 'Play one breath'), icon('play', 15) + t('한 호흡', 'One breath'))}
       ${btn('section-slow', t('4배 느리게 보기', 'Quarter speed'), '1×', '', 'aria-pressed="false"')}
       <span id="hm-cycle-time"></span>
       ${btn('section-return', t('원래 순간으로', 'Return to current pose'), icon('reset', 15))}
      </div>
      <div id="hm-cycle-power" hidden><span></span><span></span></div>
      <div id="hm-stride-choice" hidden>
        <select id="hm-stride-place" aria-label="${t('경로를 미리 볼 목적지', 'Destination to preview')}"></select>
        <span id="hm-stride-span"></span>
      </div>
      <div id="hm-cycle-graph">
       <svg viewBox="0 0 280 44" preserveAspectRatio="none" aria-hidden="true">
        <path id="hm-cycle-lungs"></path><path id="hm-cycle-heart"></path>
        <path class="hm-stance"></path><path class="hm-stance"></path>
        <circle r="3.3"></circle><circle r="3.3"></circle>
       </svg>
       <input id="hm-cycle-track" type="range" min="0" max="1000" step="1" value="0" aria-label="${key}">
      </div>
      <output for="hm-cycle-track" id="hm-cycle-read"><span></span><span></span></output>
    </div>`;
  }
  // Normalise each curve separately. The lower one is a dimensionless
  // contraction reference, not an electrical signal or a pressure trace.
  function traces(clip) {
    const n = Math.max(280, Math.ceil(clip.span * 32));
    const lungs = [],
      heart = [];
    for (let i = 0; i <= n; i++) {
      const f = i / n,
        x = Number((280 * f).toFixed(2));
      const { motion, beats } = clip.at(f);
      lungs.push(x + ',' + (20 - 17 * motion.fraction).toFixed(2));
      heart.push(x + ',' + (41 - 15 * S.Body.wave(beats)).toFixed(2));
    }
    return [lungs, heart].map((list) => 'M' + list.join(' '));
  }

  function create(scope, t, signal, redraw, interactive) {
    const $ = (name) => scope.querySelector('#hm-' + name);
    const btn = (k) => scope.querySelector('[data-hm="section-' + k + '"]');
    const { icon } = S.WorldView;
    const box = $('cycle'),
      panel = $('section'),
      range = $('cycle-track'),
      graph = $('cycle-graph');
    const open = btn('cycle'),
      play = btn('pulse'),
      slow = btn('slow'),
      back = btn('return');
    const read = $('cycle-read'),
      air = read.firstElementChild,
      pulse = read.lastElementChild;
    const time = $('cycle-time');
    const breathClock = cursor(1, 12),
      turnClock = cursor(0.25, 12),
      walkClock = cursor(0.25, 12);
    const walking = S.HomeStride.controls(scope, t, signal, redraw);
    let clock = breathClock;
    let clip = null,
      src = null,
      key = '',
      lastHint = '',
      menu = '',
      returnFocus = false;
    function stop() {
      if (!clip) return;
      clock.clear();
      walking.hide();
      src = clip = null;
      returnFocus = false;
      box.hidden = open.hidden = true;
      menu = key = lastHint = '';
      delete panel.dataset.cycle;
      delete panel.dataset.trace;
      box.dataset.playing = 'false';
      delete box.dataset.phase;
    }
    function align() {
      const held = clock.phase !== null;
      const id = [held, clock.playing, clock.rate, clock.phase === 1].join('/');
      if (id === menu) return;
      menu = id;
      panel.dataset.cycle = held ? 'held' : 'ready';
      box.dataset.playing = String(clock.playing);
      const playing = clock.playing;
      const resuming = held && clock.phase < 1;
      const label =
        clock === walkClock
          ? t('걷기', 'Walk')
          : clock === turnClock
            ? t('한 바퀴', 'One turn')
            : t('한 호흡', 'One breath');
      const next = playing ? t('일시 정지', 'Pause') : resuming ? t('이어서', 'Resume') : label;
      play.innerHTML = icon(playing ? 'pause' : 'play', 14) + next;
      const resume =
        clock === walkClock
          ? t('걷기 이어서 재생', 'Resume walk')
          : clock === turnClock
            ? t('페달 이어서 재생', 'Resume turn')
            : t('한 호흡 이어서 재생', 'Resume breath');
      const title = playing ? t('재생 일시 정지', 'Pause playback') : resuming ? resume : open.title;
      play.title = title;
      play.setAttribute('aria-label', title);
      slow.textContent = clock.rate === 1 ? '1×' : '¼×';
      slow.setAttribute('aria-pressed', String(clock.rate !== 1));
      back.disabled = !held;
      if (returnFocus) {
        returnFocus = false;
        (open.offsetWidth ? open : play).focus({ preventScroll: true });
      }
    }
    function command(k) {
      if (!clip) return false;
      if (k === 'section-return') {
        // Publish 'ready' from frame(), in the same task that restores
        // the recorded pose, joint values and slider. The controls change
        // at narrow widths, so resolve keyboard focus only after layout.
        clock.clear();
        returnFocus = true;
      } else if (k === 'section-slow') clock.slow();
      else if (k === 'section-pulse' || k === 'section-cycle') {
        clock.toggle();
        if (k === 'section-cycle') {
          align();
          play.focus({ preventScroll: true });
        }
      } else return false;
      redraw();
      return true;
    }
    function pause() {
      if (clock.playing) {
        clock.hold();
        redraw();
      }
    }
    root.addEventListener('blur', pause, { signal });
    document.addEventListener('visibilitychange', pause, { signal });
    range.addEventListener(
      'input',
      () => {
        if (clip) {
          clock.seek(range.valueAsNumber / Number(range.max));
          interactive();
        }
      },
      { signal },
    );
    function setup(pedal, route) {
      if (route) {
        panel.dataset.trace = 'stride';
        $('cycle-power').hidden = true;
        const title = t('걷기 미리 보기', 'Preview walk');
        open.title = title;
        open.setAttribute('aria-label', title);
        open.innerHTML = icon('play', 14) + t('걷기', 'Walk');
        walking.start(clip);
        return;
      }
      walking.hide();
      const label = pedal
        ? t('왼쪽 페달 한 바퀴 동안의 무릎 굽힘', 'Knee flexion over one left pedal revolution')
        : t('한 호흡 동안의 심장과 폐', 'Heart and lungs over one breath');
      box.setAttribute('aria-label', label);
      range.setAttribute('aria-label', label);
      range.max = pedal ? 360 : 1000;
      const title = pedal
        ? t('페달 한 바퀴 재생', 'Play one revolution')
        : t('한 호흡 재생', 'Play one breath');
      open.title = title;
      open.setAttribute('aria-label', title);
      open.innerHTML =
        icon(pedal ? 'play' : 'pulse', 14) + (pedal ? t('한 바퀴', 'Turn') : t('한 호흡', 'Breath'));
      panel.dataset.trace = pedal ? 'pedal' : 'breath';
      const power = $('cycle-power');
      power.hidden = !pedal;
      if (pedal) {
        function metric(node, label, value) {
          const number = document.createElement('b');
          number.textContent = value;
          node.replaceChildren(label + ' ', number);
        }
        const cadence = clip.rpm + ' rpm' + (clip.assumed ? t(' 가정', ' assumed') : '');
        const duration = clip.seconds.toFixed(2) + ' s';
        power.firstElementChild.textContent = cadence + ' · ' + duration;
        power.lastElementChild.textContent = clip.watts + ' W';
        metric(air, t('한 바퀴의 일', 'Work per turn'), Number(clip.work.toFixed(1)) + ' J');
        metric(pulse, t('평균 크랭크 토크', 'Mean crank torque'), clip.torque.toFixed(1) + ' N·m');
      }
    }
    function turn(motion, beats) {
      const manual = clock.advance(performance.now(), clip.seconds);
      const f = manual ?? clip.phase;
      align();
      const hint = f.toFixed(5);
      if (hint !== lastHint) {
        lastHint = hint;
        box.dataset.phase = hint;
        const degrees = Math.round(f * 360);
        const elapsed = (f * clip.seconds).toFixed(2) + ' s';
        time.textContent = degrees + '° · ' + elapsed;
        range.value = String(degrees);
        graph.style.setProperty('--at', f * 100 + '%');
        const values = clip.angles(f);
        for (const [i, node] of graph.querySelectorAll('circle').entries()) {
          node.setAttribute('cx', String(280 * f));
          node.setAttribute('cy', String(S.HomePedal.plotY(values[i])));
        }
        range.setAttribute(
          'aria-valuetext',
          [
            t('왼쪽 페달', 'Left pedal') + ' ' + degrees + '°',
            t('왼쪽 무릎', 'Left knee') + ' ' + values[0].toFixed(1) + '°',
            t('오른쪽 무릎', 'Right knee') + ' ' + values[1].toFixed(1) + '°',
            elapsed,
          ].join(' · '),
        );
      }
      if (manual === null) return null;
      if (clock.playing) redraw();
      return { motion: { ...motion, playing: clock.playing }, beats, pedalTurn: f };
    }
    function frame(data, at, elapsed, motion, beats, locked, action, player) {
      if (!locked) {
        stop();
        return null;
      }
      const route = player && walking.prepare(player);
      if (player && !route) {
        stop();
        return null;
      }
      const id = route
        ? ['walk', route.key].join('/')
        : action
          ? [at, elapsed, action.phase, action.rpm, action.watts, 'pedal'].join('/')
          : [at, elapsed, beats, motion.phase].join('/');
      if (src !== data || id !== key) {
        clock.clear();
        clock = route ? walkClock : action ? turnClock : breathClock;
        src = data;
        key = id;
        box.hidden = open.hidden = false;
        clip = route
          ? S.HomeStride.clip(route.option)
          : action
            ? S.HomePedal.cycle(action)
            : segment(motion, beats, data.hr[at]);
        setup(!!action, route);
        const [lungs, heart] = route ? clip.curves : action ? S.HomePedal.traces(clip) : traces(clip);
        $('cycle-lungs').setAttribute('d', lungs);
        $('cycle-heart').setAttribute('d', heart);
        lastHint = menu = '';
      }
      if (route) {
        const f = clock.advance(performance.now(), clip.seconds);
        align();
        const walk = walking.sample(clip, f);
        if (!walk) return null;
        if (clock.playing) redraw();
        return { motion: { ...motion, playing: clock.playing }, beats, walk };
      }
      if (action) return turn(motion, beats);
      const { seconds, inspiratory } = clip.cycle;
      const manual = clock.advance(performance.now(), seconds);
      const f = manual ?? motion.phase;
      const frame = manual === null ? { motion, beats } : clip.at(f);
      const airNow = frame.motion;
      align();
      const hint = f.toFixed(5);
      if (hint !== lastHint) {
        lastHint = hint;
        box.dataset.phase = hint;
        const stamp = (seconds * f).toFixed(2) + ' / ' + seconds.toFixed(2) + ' s';
        const label =
          f === 1
            ? t('날숨 끝', 'End exhale')
            : f === inspiratory
              ? t('들숨 끝', 'Peak')
              : airNow.rising
                ? t('들숨', 'Inhale')
                : t('날숨', 'Exhale');
        const volume = '+' + Math.round(airNow.volume) + ' mL';
        const count = (clip.span * f).toFixed(2) + t(' 박동', ' beats');
        time.textContent = stamp;
        pulse.textContent = count;
        air.textContent = label + ' ' + volume;
        graph.style.setProperty('--at', f * 100 + '%');
        range.value = String(Math.round(f * 1000));
        range.setAttribute('aria-valuetext', [stamp, air.textContent, count].join(' · '));
      }
      if (manual === null) return null;
      if (clock.playing) redraw();
      return { ...frame, motion: { ...airNow, playing: clock.playing } };
    }
    return { command, frame, stop };
  }
  S.HomeCycle = Object.freeze({ segment, cursor, traces, markup, create });
})(globalThis);
