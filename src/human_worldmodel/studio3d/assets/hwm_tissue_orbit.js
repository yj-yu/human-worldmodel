/* Shared pointer capture, cursor-anchored zoom and signed depth picking for
 * microanatomy. A fresh state accessor also handles context replacement. */
(function (S) {
  'use strict';
  const { clamp } = S.Math;
  function create(host, on, state, { queue, home, magnification, picked, maxZoom = () => 10 }) {
    const movements = new Map();
    const units = (canvas, v) =>
      S.TissueRenderer.project(v, Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight)).unit;
    function zoom(factor, x = 0, y = 0) {
      const { canvas, v } = state();
      const next = clamp(v.zoom * factor, 0.7, maxZoom(v));
      const unit = units(canvas, v);
      v.dx = clamp(v.dx - ((1 - v.zoom / next) * x) / unit, -214, 214);
      v.dy = clamp(v.dy + ((1 - v.zoom / next) * y) / unit, -230, 230);
      v.zoom = next;
      magnification();
    }
    function move(x, y, panning) {
      const { canvas, v } = state();
      const unit = units(canvas, v);
      if (panning) {
        v.dx = clamp(v.dx + x / unit, -214, 214);
        v.dy = clamp(v.dy - y / unit, -230, 230);
      } else {
        v.yaw += 0.009 * x;
        v.pitch = clamp(v.pitch + 0.009 * y, -1.55, 1.55);
      }
    }
    on(host, 'keydown', (e) => {
      if (e.target !== state().canvas) return;
      const k = e.key;
      if (['+', '=', '-', '_'].includes(k)) zoom(['-', '_'].includes(k) ? 0.83 : 1.2);
      else if (k === 'Home') home();
      else if (k.startsWith('Arrow'))
        move(
          (Number(k === 'ArrowRight') - Number(k === 'ArrowLeft')) * 16,
          (Number(k === 'ArrowDown') - Number(k === 'ArrowUp')) * 16,
          e.shiftKey || state().pan,
        );
      else return;
      e.stopPropagation();
      e.preventDefault();
      queue(true);
    });
    const point = (e) => {
      const b = state().canvas.getBoundingClientRect();
      return [e.clientX - b.left - b.width * 0.5, e.clientY - b.top - b.height * 0.5];
    };
    on(
      host,
      'wheel',
      (e) => {
        if (e.target !== state().canvas) return;
        e.preventDefault();
        zoom(Math.exp(-0.0013 * clamp(e.deltaY * (e.deltaMode === 1 ? 25 : 1), -250, 250)), ...point(e));
        queue(true);
      },
      { passive: false },
    );
    let drag = null;
    const distance = () => {
      const [a, b] = movements.values();
      return Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]));
    };
    on(host, 'pointerdown', (e) => {
      const { canvas } = state();
      if (e.target !== canvas || e.button !== 0) return;
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(e.pointerId);
      const cur = point(e);
      movements.set(e.pointerId, cur);
      drag = movements.size === 1 ? cur : null;
    });
    on(host, 'pointermove', (e) => {
      if (!movements.has(e.pointerId)) return;
      const prev = movements.get(e.pointerId);
      const d = movements.size === 2 ? distance() : 0;
      const cur = point(e);
      if (drag && Math.hypot(drag[0] - cur[0], drag[1] - cur[1]) < 4) return;
      movements.set(e.pointerId, cur);
      drag = null;
      if (d) {
        const [a, b] = movements.values();
        zoom(distance() / d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      } else move(cur[0] - prev[0], cur[1] - prev[1], e.shiftKey || state().pan);
      queue(true);
    });
    for (const kind of ['pointerup', 'pointercancel', 'lostpointercapture'])
      on(host, kind, (e) => {
        if (!movements.delete(e.pointerId)) return;
        const { canvas, v, engine, projection } = state();
        if (drag && kind === 'pointerup' && projection) {
          const [x, y] = point(e);
          const coord = (a, n) => clamp(Math.floor(a * n), 0, n - 1);
          v.selected = engine.pick(
            coord(0.5 + x / canvas.clientWidth, projection.width),
            coord(0.5 - y / canvas.clientHeight, projection.height),
          );
          picked(v.selected);
          queue();
        }
        drag = null;
      });

    return {
      zoom,
      clear() {
        movements.clear();
        drag = null;
      },
    };
  }
  S.TissueOrbit = Object.freeze({ create });
})(globalThis.HWMStudio);
