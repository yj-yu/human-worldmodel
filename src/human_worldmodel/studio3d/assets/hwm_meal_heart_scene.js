/* The predicted summary drives only the clock of the shared heart atlas.
 * It does not estimate contraction strength, chamber size or a live ECG. */
(function (S) {
  'use strict';
  function create(root, t, software, signal) {
    const host = root.querySelector('#hbp-stage');
    const play = root.querySelector('#hbp-play');
    const depth = root.querySelector('#hbp-depth');
    const render = S.Body.create(host, {
      cardiac: true,
      software,
      studio: true,
      pixels: software ? 240000 : 750000,
      motionPixels: 90000,
    });
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let run = !reduced.matches,
      beat = 0.18,
      mode = 'four',
      view = S.BeatScene.initial(mode),
      bpm = 0;
    let start = 0,
      first = beat,
      frame = 0,
      last = 0,
      drag = null,
      visible = true,
      disposed = false;
    const draw = (moving = false) => {
      if (disposed || !visible || document.hidden || !host.clientWidth || !host.clientHeight || !bpm) return;
      const camera = S.BeatScene.camera(mode, view, host.clientWidth, host.clientHeight);
      render.draw(
        camera,
        { beat, heart: { mode, depth: S.BeatScene.cut(mode) ? Number(depth.value) : 0 }, liveMotion: true },
        moving,
      );
    };
    const active = () => run && bpm && visible && !document.hidden && !disposed && !drag;
    function tick(now) {
      frame = 0;
      if (!active()) return;
      if (now - last >= (software ? 66 : 31)) {
        beat = (first + (Math.max(0, now - start) * bpm) / 60000) % 1;
        draw(true);
        last = now;
      }
      if (active()) frame = requestAnimationFrame(tick);
    }
    function sync() {
      cancelAnimationFrame(frame);
      first = beat;
      start = performance.now();
      play.disabled = !bpm;
      play.textContent = run && bpm ? t('정지', 'Pause') : t('재생', 'Play');
      play.setAttribute('aria-pressed', String(!!(run && bpm)));
      draw();
      if (active()) frame = requestAnimationFrame(tick);
    }
    const on = (node, event, fn) => node.addEventListener(event, fn, { signal });
    on(play, 'click', () => {
      run = !run;
      sync();
    });
    const reset = () => {
      view = S.BeatScene.initial(mode);
      depth.value = 0;
      depth.parentElement.hidden = !S.BeatScene.cut(mode);
      root
        .querySelectorAll('[data-hbp-layer]')
        .forEach((el) => el.setAttribute('aria-pressed', String(el.dataset.hbpLayer === mode)));
      sync();
    };
    for (const btn of root.querySelectorAll('[data-hbp-layer]'))
      on(btn, 'click', () => {
        mode = btn.dataset.hbpLayer;
        reset();
      });
    on(root.querySelector('#hbp-home'), 'click', reset);
    on(depth, 'input', () => draw(true));
    on(depth, 'change', sync);
    const rotate = (x, y) => {
      view.yaw += x;
      view.pitch = Math.max(-1.46, Math.min(1.46, view.pitch + y));
    };
    on(host, 'pointerdown', (e) => {
      if (drag || e.button !== 0) return;
      host.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    on(host, 'pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      rotate((e.clientX - drag.x) * 0.012, (e.clientY - drag.y) * 0.012);
      drag.x = e.clientX;
      drag.y = e.clientY;
      draw(true);
    });
    on(host, 'lostpointercapture', (e) => {
      if (drag?.id !== e.pointerId) return;
      drag = null;
      sync();
    });
    on(host, 'keydown', (e) => {
      const move = {
        ArrowLeft: [-0.16, 0],
        ArrowRight: [0.16, 0],
        ArrowUp: [0, -0.16],
        ArrowDown: [0, 0.16],
      }[e.key];
      if (move) {
        e.preventDefault();
        e.stopPropagation();
        rotate(...move);
        draw();
      }
    });
    const size = new ResizeObserver(() => draw());
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    size.observe(host);
    intersection.observe(host);
    on(document, 'visibilitychange', sync);
    on(reduced, 'change', () => {
      if (reduced.matches) {
        run = false;
        sync();
      }
    });
    reset();
    return {
      set(rate) {
        const valid = S.MealHeart.validRate(rate);
        host.style.visibility = valid ? '' : 'hidden';
        const next = valid ? rate : 0;
        if (next !== bpm) {
          bpm = next;
          sync();
        }
      },
      dispose() {
        disposed = true;
        cancelAnimationFrame(frame);
        intersection.disconnect();
        size.disconnect();
        render.dispose();
      },
    };
  }
  S.MealHeartScene = Object.freeze({ create });
})(globalThis.HWMStudio);
