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
  function cursor() {
    let phase = null,
      rate = 1,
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
      if (last !== null) phase += (Math.max(0, ms - last) * rate) / (1000 * seconds);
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
      <div id="hm-cycle-graph">
       <svg viewBox="0 0 280 44" preserveAspectRatio="none" aria-hidden="true">
        <path id="hm-cycle-lungs"></path><path id="hm-cycle-heart"></path>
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
    const clock = cursor();
    let clip = null,
      src = null,
      key = '',
      lastHint = '',
      menu = '';
    function stop() {
      if (!clip) return;
      clock.clear();
      src = clip = null;
      box.hidden = open.hidden = true;
      menu = key = lastHint = '';
      delete panel.dataset.cycle;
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
      const next = clock.playing
        ? t('일시 정지', 'Pause')
        : held && clock.phase < 1
          ? t('이어서', 'Resume')
          : t('한 호흡', 'One breath');
      play.innerHTML = icon(clock.playing ? 'pause' : 'play', 14) + next;
      const title = clock.playing
        ? t('재생 일시 정지', 'Pause playback')
        : held && clock.phase < 1
          ? t('한 호흡 이어서 재생', 'Resume breath')
          : t('한 호흡 재생', 'Play one breath');
      play.title = title;
      play.setAttribute('aria-label', title);
      slow.textContent = clock.rate === 1 ? '1×' : '¼×';
      slow.setAttribute('aria-pressed', String(clock.rate !== 1));
      back.disabled = !held;
    }
    function command(k) {
      if (!clip) return false;
      if (k === 'section-return') {
        clock.clear();
        align();
        (open.offsetWidth ? open : play).focus({ preventScroll: true });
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
          clock.seek(range.valueAsNumber / 1000);
          interactive();
        }
      },
      { signal },
    );
    function frame(data, at, elapsed, motion, beats, locked) {
      if (!locked) {
        stop();
        return null;
      }
      const id = [at, elapsed, beats, motion.phase].join('/');
      if (src !== data || id !== key) {
        clock.clear();
        src = data;
        key = id;
        box.hidden = open.hidden = false;
        clip = segment(motion, beats, data.hr[at]);
        const [lungs, heart] = traces(clip);
        $('cycle-lungs').setAttribute('d', lungs);
        $('cycle-heart').setAttribute('d', heart);
        lastHint = menu = '';
      }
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
