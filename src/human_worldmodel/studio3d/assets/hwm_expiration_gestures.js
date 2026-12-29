/* Pointer capture keeps orbiting, pinching and scrubbing local to this panel. */
(function (S) {
  'use strict';
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  function attach({ el, signal, view, refresh, pick, seek, toggle, reset, inside, scrubTime }) {
    const screen = el('screen'),
      chart = el('chart'),
      points = new Map();
    let tap = null,
      scrubbing = null;
    const on = (target, event, fn) => target.addEventListener(event, fn, { signal });
    const zoom = (scale, moving = false) => {
      if (inside.active()) {
        inside.zoom(scale);
        refresh(moving);
        return;
      }
      view.zoom = clamp(view.zoom * scale, 0.52, 5.6);
      refresh(moving);
    };
    function rotate(x, y, moving = false) {
      if (inside.active()) {
        inside.aim(x, -y);
        refresh(moving);
        return;
      }
      view.yaw = (view.yaw + x) % (2 * Math.PI);
      view.pitch = clamp(view.pitch + y, -1.53, 1.53);
      refresh(moving);
    }
    const distance = () => {
      const [a, b] = points.values();
      return Math.max(12, Math.hypot(b.x - a.x, b.y - a.y));
    };
    on(screen, 'pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button,#xp-inspector,.xp-orbit') || points.size >= 2) return;
      screen.setPointerCapture(e.pointerId);
      const p = { x: e.clientX, y: e.clientY };
      tap = points.size ? null : p;
      points.set(e.pointerId, p);
    });
    on(screen, 'pointermove', (e) => {
      const a = points.get(e.pointerId);
      if (!a) return;
      const p = { x: e.clientX, y: e.clientY };
      if (points.size === 2) {
        const d = distance();
        points.set(e.pointerId, p);
        zoom(distance() / d, true);
        return;
      }
      if (tap && Math.hypot(p.x - tap.x, p.y - tap.y) < 4) return;
      tap = null;
      points.set(e.pointerId, p);
      const k = 3.6 / Math.max(280, Math.min(screen.clientWidth, screen.clientHeight));
      const drag = inside.active() ? -k : k;
      rotate((p.x - a.x) * drag, (p.y - a.y) * drag, true);
    });
    function end(e) {
      if (!points.delete(e.pointerId)) return;
      if (tap && e.type === 'pointerup' && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 5) pick(e);
      tap = null;
      if (!points.size) refresh();
    }
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) on(screen, ev, end);
    screen.addEventListener(
      'wheel',
      (e) => {
        if (e.target.closest('button')) return;
        e.preventDefault();
        if (inside.active() && !e.ctrlKey)
          return inside.move(clamp(e.deltaY * (e.deltaMode ? 1.3 : 0.045), -12, 12), true);
        zoom(Math.exp(clamp(-e.deltaY * (e.deltaMode ? 0.045 : 0.0015), -0.46, 0.46)), true);
      },
      { signal, passive: false },
    );
    on(screen, 'keydown', (e) => {
      if (inside.keyboard(e)) return;
      if (e.target !== screen || e.metaKey || e.ctrlKey || e.altKey) return;
      const d = e.shiftKey ? 0.45 : 0.145;
      const keys = {
        ArrowLeft: () => rotate(-d, 0),
        ArrowRight: () => rotate(d, 0),
        ArrowUp: () => rotate(0, -d),
        ArrowDown: () => rotate(0, d),
        0: reset,
        '-': () => zoom(1 / 1.18),
        '+': () => zoom(1.18),
        '=': () => zoom(1.18),
        ' ': toggle,
      };
      if (!Object.hasOwn(keys, e.key)) return;
      e.preventDefault();
      if (!e.repeat || e.key !== ' ') keys[e.key]();
    });
    function scrub(e) {
      const r = chart.getBoundingClientRect();
      const x = e.clientX - r.left;
      seek(scrubTime ? scrubTime(x, r.width) : S.ExpirationChart.transform(r.width).at(x), true);
    }
    on(chart, 'pointerdown', (e) => {
      if (e.button !== 0 || scrubbing != null) return;
      scrubbing = e.pointerId;
      chart.setPointerCapture(e.pointerId);
      scrub(e);
    });
    on(chart, 'pointermove', (e) => {
      if (e.pointerId === scrubbing) scrub(e);
    });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'])
      on(chart, ev, (e) => {
        if (scrubbing !== e.pointerId) return;
        if (ev === 'pointerup') scrub(e);
        scrubbing = null;
        refresh();
      });
    return { zoom, rotate };
  }
  S.ExpirationGestures = Object.freeze({ attach });
})(globalThis.HWMStudio);
