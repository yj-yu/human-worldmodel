/* Shared molecular camera for the body clock and the independent study. */
(function (S) {
  'use strict';
  const P = S.Plasma,
    R = S.PlasmaRender;
  const { max, min } = Math;
  const clamp = (v, a, b) => min(b, max(a, v));
  const molecule = () => ({ pitch: -0.8, yaw: 0.32, zoom: 1.14 });
  const volume = () => ({ pitch: 0.29, yaw: -0.49, zoom: 1 });
  function create(canvas, update, onFrame) {
    const state = {
      progress: 0,
      box: volume(),
      detail: molecule(),
      selected: null,
      form: '',
      labels: true,
      atom: 6,
      space: false,
    };
    const render = R.create(canvas),
      reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const abort = new AbortController(),
      on = (n, x, f, extra = {}) => n.addEventListener(x, f, { ...extra, signal: abort.signal });
    let field,
      sample,
      last = 0,
      diffuse = false,
      target = null,
      pending = 0,
      suspended = false,
      dirty = true,
      drag = null,
      disposed = false;
    const pose = () => (state.progress > 0.5 ? state.detail : state.box);
    const resetPick = () => {
      state.atom = 6;
      state.form = '';
    };
    function info() {
      const p = field?.points[state.selected];
      return {
        sample,
        progress: state.progress,
        index: state.selected,
        form: state.form || p?.key,
        origin: p?.key,
        ns: field?.time,
        atom: state.atom,
        labels: state.labels,
        space: state.space,
        diffuse,
        target,
      };
    }
    function request() {
      if (!pending && !suspended && !disposed && !document.hidden && field)
        pending = requestAnimationFrame(paint);
    }
    function redraw(updateBars = true) {
      dirty = true;
      if (updateBars) update(info());
      request();
    }
    function ensure() {
      if (state.selected === null || state.selected >= field.count) {
        state.selected = R.nearest(field);
        resetPick();
      }
      if (!field.count) {
        diffuse = false;
        state.progress = 0;
        target = null;
      }
    }
    function set(mmol, side) {
      if (!field || field.side !== side) {
        field = P.field(side);
        state.selected = null;
        state.progress = 0;
        target = null;
        diffuse = false;
      }
      sample = field.set(mmol);
      ensure();
      redraw();
    }
    function frame(moving) {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (w && h) {
        render.draw(field, state, w, h, devicePixelRatio, moving);
        onFrame?.();
      }
    }
    function paint(now) {
      pending = 0;
      if (disposed || !field || document.hidden) return;
      const dt = last ? clamp((now - last) * 0.001, 0, 0.065) : 0;
      const moving = diffuse || target !== null;
      if (moving && dt > 0 && dt < 0.025 && !dirty) return request();
      last = now;
      if (diffuse) field.advance(dt * 0.7);
      if (target !== null) {
        const dir = Math.sign(target - state.progress);
        state.progress = clamp(state.progress + dir * dt * 0.69, 0, 1);
        if ((target - state.progress) * dir <= 0 || reduced.matches) {
          state.progress = target;
          target = null;
        }
      }
      if (dirty || moving) {
        dirty = false;
        frame(!!drag || diffuse || target !== null);
        if (moving) update(info());
      }
      if (diffuse || target !== null) request();
    }
    function zoom(n) {
      const z = pose();
      z.zoom = clamp(z.zoom * n, 0.55, 3.6);
      redraw(false);
    }
    function seek(f, animate = true) {
      if (!field.count) return;
      diffuse = false;
      last = 0;
      const v = clamp(f, 0, 1);
      if (v < 1) state.form = '';
      if (animate && !reduced.matches) {
        target = v;
      } else {
        target = null;
        state.progress = v;
      }
      redraw();
    }
    function action(k) {
      if (k === 'in') return zoom(1.19);
      if (k === 'out') return zoom(1 / 1.19);
      if (k === 'single') return seek(1);
      if (k === 'box') return seek(0);
      if (k === 'origin') {
        state.box = volume();
        state.detail = molecule();
        state.atom = 6;
      }
      if (k === 'space') state.space = !state.space;
      if (k === 'labels') state.labels = !state.labels;
      if (k === 'GLC' || k === 'BGC') {
        state.form = k;
        state.atom = 6;
      }
      if (k === 'diffuse' && state.progress === 0 && field.count) {
        diffuse = !diffuse;
        last = 0;
        target = null;
      }
      if (k === 'new') {
        field = null;
        set(sample.mmol, sample.side);
        return;
      }
      redraw();
    }
    function pick(x, y) {
      if (target !== null) return;
      const i = render.pick(x, y, 12);
      if (i === null) return;
      if (state.progress === 1) {
        state.atom = i;
        redraw();
        return;
      }
      if (i >= field.count) return;
      state.selected = i;
      resetPick();
      seek(1);
    }
    function down(e) {
      if (e.button !== 0 || drag) return;
      const x = e.clientX,
        y = e.clientY;
      drag = { x, y, id: e.pointerId, moved: false, startX: x, startY: y };
      canvas.setPointerCapture(e.pointerId);
      canvas.focus({ preventScroll: true });
    }
    function move(e) {
      if (e.pointerId !== drag?.id) return;
      const p = pose(),
        fac = 3.8 / max(134, min(canvas.clientWidth, canvas.clientHeight));
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 4 && !drag.moved) return;
      drag.moved = true;
      p.yaw += (e.clientX - drag.x) * fac;
      p.pitch += (e.clientY - drag.y) * fac;
      drag.x = e.clientX;
      drag.y = e.clientY;
      redraw(false);
    }
    function up(e) {
      if (e.pointerId !== drag?.id) return;
      const choose = !drag.moved && e.type === 'pointerup';
      drag = null;
      if (choose) {
        const b = canvas.getBoundingClientRect();
        pick(e.clientX - b.left, e.clientY - b.top);
      }
      redraw(false);
    }
    on(canvas, 'pointerdown', down);
    on(canvas, 'pointermove', move);
    for (const k of ['lostpointercapture', 'pointerup', 'pointercancel']) on(canvas, k, up);
    on(
      canvas,
      'wheel',
      (e) => {
        e.preventDefault();
        zoom(e.deltaY > 0 ? 0.91 : 1.1);
      },
      { passive: false },
    );
    on(canvas, 'keydown', (e) => {
      const key = e.key,
        p = pose();
      if (key === 'ArrowLeft') p.yaw -= 0.13;
      else if (key === 'ArrowRight') p.yaw += 0.13;
      else if (key === 'ArrowUp') p.pitch -= 0.13;
      else if (key === 'ArrowDown') p.pitch += 0.13;
      else if (['+', '=', '-', 'Home', 'Enter'].includes(key)) {
        if (key === 'Enter') seek(state.progress === 1 ? 0 : 1);
        else action(key === 'Home' ? 'origin' : key === '-' ? 'out' : 'in');
      } else return;
      e.stopPropagation();
      e.preventDefault();
      redraw(false);
    });
    on(document, 'visibilitychange', () => {
      last = 0;
      redraw(false);
    });
    const observer = new ResizeObserver(() => redraw(false));
    observer.observe(canvas);
    return {
      set,
      seek,
      info,
      action,
      suspend(on) {
        suspended = on;
        cancelAnimationFrame(pending);
        pending = last = 0;
        if (!on) redraw(false);
      },
      dispose() {
        disposed = true;
        cancelAnimationFrame(pending);
        observer.disconnect();
        abort.abort();
      },
    };
  }
  S.PlasmaScene = Object.freeze({ create });
})(globalThis.HWMStudio);
