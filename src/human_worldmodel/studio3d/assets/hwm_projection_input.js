(function (S) {
  'use strict';
  const M = S.ProjectionModel;
  function bind({ glass, cut, signal, view, update, reset, probe, point, selectCut, isPan, stop }) {
    const on = (e, k, f, options) => e.addEventListener(k, f, { signal, ...options });
    const pointers = new Map();
    let dirty = false;
    function camera() {
      return M.camera(view(), glass.firstElementChild.clientWidth, glass.clientHeight);
    }
    function local(e) {
      const r = glass.getBoundingClientRect(),
        w = glass.firstElementChild.getBoundingClientRect().width;
      return [(e.clientX - r.left) % w, e.clientY - r.top];
    }
    function rotate(dx, dy) {
      const v = view();
      v.yaw = (v.yaw + dx) % (Math.PI * 2);
      v.pitch = M.clip(v.pitch + dy, -1.12, 1.12);
    }
    function pointerdown(e) {
      if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
      stop();
      glass.focus({ preventScroll: true });
      if (!pointers.size) dirty = false;
      else dirty = true;
      pointers.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
        move: isPan() || e.shiftKey || e.button === 2,
      });
      glass.setPointerCapture(e.pointerId);
    }
    function move(e) {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x,
        dy = e.clientY - p.y;
      if (!dirty && dx * dx + dy * dy < 9) return;
      dirty = true;
      const v = view(),
        f = camera();
      if (pointers.size >= 2) {
        const q = Array.from(pointers.values()).find((i) => i !== p);
        const old = Math.hypot(q.x - p.x, q.y - p.y),
          now = Math.hypot(q.x - e.clientX, q.y - e.clientY);
        if (old > 6 && now > 6) M.zoom(v, f, now / old);
        M.pan(v, camera(), dx * 0.5, dy * 0.5);
      } else if (p.move) M.pan(v, f, dx, dy);
      else rotate((-dx * 5.4) / Math.max(305, f.width), (dy * 3.2) / Math.max(305, f.height));
      p.x = e.clientX;
      p.y = e.clientY;
      update(true);
    }
    function up(e) {
      if (!pointers.delete(e.pointerId)) return;
      if (!pointers.size) {
        if (!dirty && e.type === 'pointerup') {
          const [x, y] = local(e),
            f = camera();
          probe(x / f.width, y / f.height);
        } else update();
      }
    }
    on(glass, 'pointerdown', pointerdown);
    on(glass, 'pointermove', move);
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) on(glass, name, up);
    on(glass, 'contextmenu', (e) => e.preventDefault());
    on(
      glass,
      'wheel',
      (e) => {
        e.preventDefault();
        stop();
        const f = camera();
        M.zoom(
          view(),
          f,
          Math.exp(-M.clip(e.deltaY * (e.deltaMode ? 22 : 1), -240, 240) * 0.0024),
          ...local(e),
        );
        update(true);
      },
      { passive: false },
    );
    on(glass, 'keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const k = e.key.toLowerCase();
      if (
        !['arrowleft', 'arrowright', 'arrowdown', 'arrowup', '+', '=', '-', '0', 'a', 'd', 'w', 's'].includes(
          k,
        )
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      stop();
      if (k === '0') return reset();
      const f = camera();
      const i = +(k === 'arrowright') - +(k === 'arrowleft'),
        j = +(k === 'arrowdown') - +(k === 'arrowup');
      if (i || j) {
        if (e.shiftKey) M.pan(view(), f, i * 18, j * 18);
        else rotate((i * Math.PI) / 24, (j * Math.PI) / 32);
      } else if (k === '+' || k === '=' || k === '-') M.zoom(view(), f, k === '-' ? 0.8 : 1.25);
      else {
        const dx = +(k === 'd') - +(k === 'a'),
          dy = +(k === 's') - +(k === 'w');
        const [x, y] = f.project(point());
        const step = e.shiftKey ? 16 : 3;
        return probe((x + dx * step) / f.width, (y + dy * step) / f.height);
      }
      update(e.repeat);
    });
    function dragCut(e) {
      const r = cut.getBoundingClientRect();
      selectCut(e.clientX - r.left, e.clientY - r.top);
    }
    on(cut, 'pointerdown', (e) => {
      stop();
      cut.setPointerCapture(e.pointerId);
      dragCut(e);
    });
    on(cut, 'pointermove', (e) => {
      if (cut.hasPointerCapture(e.pointerId)) dragCut(e);
    });
  }
  // The two plates already live in the same camera. Moving this boundary
  // changes one CSS clip path and never requests another geometry pass.
  function divider({ element, glass, signal, display }) {
    let value = 50;
    const on = (name, fn) => element.addEventListener(name, fn, { signal });
    function apply(n) {
      value = M.clip(Math.round(n * 10) / 10, 0, 100);
      element.setAttribute('aria-valuenow', String(value));
      glass.style.setProperty('--pj-seam', value + '%');
      display(value);
    }
    function drag(e) {
      if (!element.hasPointerCapture(e.pointerId)) return;
      e.stopPropagation();
      const r = glass.getBoundingClientRect();
      apply((100 * (e.clientX - r.left)) / r.width);
    }
    on('pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      e.stopPropagation();
      element.focus({ preventScroll: true });
      element.setPointerCapture(e.pointerId);
      drag(e);
    });
    on('pointermove', drag);
    on('pointerup', drag);
    on('keydown', (e) => {
      const step = e.shiftKey ? 10 : 1;
      const choices = {
        ArrowLeft: value - step,
        ArrowRight: value + step,
        ArrowUp: value + step,
        ArrowDown: value - step,
        PageUp: value + 10,
        PageDown: value - 10,
        Home: 0,
        End: 100,
        Enter: 50,
      };
      if (!Object.hasOwn(choices, e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      apply(choices[e.key]);
    });
    apply(50);
    return apply;
  }
  S.ProjectionInput = Object.freeze({ bind, divider });
})(globalThis.HWMStudio);
