/* Optional time at rest. Moving already contributes walking minutes, and
 * playback owns its own clock. Neither may be counted as standing time. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const speeds = Object.freeze([0, 1, 10, 30, 60]);
  // A tab can be suspended for hours. Count only adjacent active heartbeats,
  // from the monotonic clock, without a backlog when a device resumes.
  function counter() {
    let rate = 0,
      last = null,
      elapsed = 0,
      seconds = 0;
    function set(value) {
      if (!speeds.includes(value)) throw new RangeError('time');
      rate = value;
      gap();
    }
    function gap() {
      last = null;
      seconds = 0;
    }
    function clear() {
      set(0);
      elapsed = 0;
    }
    function pulse(now, available) {
      if (!rate || !available || !Number.isFinite(now)) {
        gap();
        return false;
      }
      seconds = 0;
      const delta = last == null ? 0 : now - last;
      last = now;
      if (delta <= 0 || delta > 1000) return false;
      seconds = delta / 1000;
      elapsed += delta * rate;
      if (elapsed < 60000) return false;
      elapsed -= 60000;
      return true;
    }
    return {
      set,
      gap,
      clear,
      pulse,
      get rate() {
        return rate;
      },
      // Visual motion stays at 1× regardless of virtual minutes per second.
      get seconds() {
        return seconds;
      },
      get fraction() {
        return elapsed / 60000;
      },
    };
  }
  // One growing wait per uninterrupted stretch, with the same events and
  // rounding as a manually entered wait. Any intervening change of day,
  // including a sub-minute walking fragment, starts a separate stretch.
  function extend(day, batch = null, place = null) {
    const base = batch?.end === day && batch.minutes < 240 ? batch.base : day;
    const minutes = day.at - base.at + 1;
    return { base, minutes, end: S.HomeDay.wait(base, minutes, place) };
  }
  function create(scope, signal, { available, commit, problem, t, rest }) {
    const button = scope.querySelector('#hm-flow');
    const state = counter();
    let previous = 10,
      scheduled = null,
      painted = '';
    const active = () =>
      !document.hidden && document.hasFocus() && !document.activeElement?.closest?.('#hm-input') && available();
    function paint(ready) {
      const rate = state.rate;
      const label = rate
        ? ready
          ? t('흐르는 시간 멈추기', 'Pause time at rest')
          : t('대기 시간 재생 끄기', 'Stop time at rest')
        : t('가만히 있을 때 시간 재생', 'Run time while idle');
      const title = label + ' · ' + (rate || previous) + '× (P)';
      if (title !== painted) {
        painted = title;
        scope.dataset.rate = String(rate);
        scope.dataset.ticking = String(!!rate && ready);
        button.setAttribute('aria-pressed', String(!!rate));
        button.title = title;
        button.setAttribute('aria-label', title);
        button.innerHTML =
          S.WorldView.icon(rate ? 'pause' : 'play', 14) + (rate ? '<span>' + rate + '×</span>' : '');
      }
      button.style.setProperty('--hm-elapsed', (360 * state.fraction).toFixed(1) + 'deg');
    }
    function advance() {
      clearTimeout(scheduled);
      if (signal.aborted) return;
      const ready = active();
      if (state.pulse(performance.now(), ready)) {
        try {
          if (!commit()) state.clear();
        } catch (e) {
          state.clear();
          problem(e);
        }
      }
      paint(ready);
      rest?.(!!state.rate && ready, state.seconds);
      if (state.rate && !document.hidden && document.hasFocus()) {
        scheduled = setTimeout(advance, ready ? (state.rate >= 30 ? 50 : 125) : 225);
      }
    }
    function set(rate) {
      if (rate) previous = rate;
      state.set(rate);
      advance();
    }
    function stop() {
      state.clear();
      advance();
    }
    function suspend() {
      state.gap();
      advance();
    }
    for (const ev of ['focus', 'blur', 'pagehide', 'pageshow']) root.addEventListener(ev, suspend, { signal });
    document.addEventListener('visibilitychange', suspend, { signal });
    const field = scope.querySelector('#hm-input');
    for (const ev of ['focus', 'blur']) field.addEventListener(ev, suspend, { signal });
    signal.addEventListener('abort', () => clearTimeout(scheduled), { once: true });
    paint(false);
    return {
      set,
      stop,
      suspend,
      gap: state.gap,
      toggle: () => set(state.rate ? 0 : previous),
      get rate() {
        return state.rate;
      },
    };
  }
  S.HomeClock = Object.freeze({ counter, extend, speeds, create });
})(globalThis);
