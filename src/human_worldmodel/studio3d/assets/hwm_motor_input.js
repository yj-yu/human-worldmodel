/* Pointer, wheel and keyboard access to the native lattice. */
(function (S) {
  'use strict';
  const M = S.MotorMaps;
  function camera(s, angle = 'oblique') {
    const [yaw, pitch] = {
      oblique: [0.16, 0.59],
      back: [0, 0],
      top: [0, Math.PI / 2],
      left: [-Math.PI / 2, 0],
      right: [Math.PI / 2, 0],
    }[angle];
    Object.assign(s, { yaw, pitch, panX: 0, panY: 0, zoom: 0.984 });
  }
  function zoom(s, factor, u = 0.5, v = 0.5) {
    const next = M.clamp(s.zoom * factor, 0.55, 4.6),
      k = next / s.zoom;
    s.panX = M.clamp(s.panX * k + (0.5 - u) * (k - 1), -1.6, 1.6);
    s.panY = M.clamp(s.panY * k + (0.5 - v) * (k - 1), -1.6, 1.6);
    s.zoom = next;
  }
  function attach(el, i, s, signal, { locate, schedule, step, swap, reset }) {
    const on = (name, handler) => el.addEventListener(name, handler, { signal, passive: false });
    const ux = (event) => {
      const b = el.getBoundingClientRect();
      return [(event.clientX - b.x) / b.width, (event.clientY - b.y) / b.height];
    };
    const dist = (a, b) => Math.hypot((b[0] - a[0]) * el.clientWidth, (b[1] - a[1]) * el.clientHeight);
    const points = new Map();
    let start = null,
      changed = false;
    on('pointerdown', (e) => {
      if (e.button !== 0 || points.size > 1) return;
      const pos = ux(e);
      el.setPointerCapture(e.pointerId);
      points.set(e.pointerId, pos);
      if (points.size === 1) {
        changed = false;
        start = pos;
      } else changed = true;
      if (i !== 3 && points.size === 1) locate(i, ...pos);
    });
    on('pointermove', (e) => {
      if (!points.has(e.pointerId)) return;
      const prev = points.get(e.pointerId),
        p = ux(e);
      points.set(e.pointerId, p);
      if (!changed && dist(p, start) < 3) return;
      changed = true;
      if (i !== 3) {
        if (points.size === 1) locate(i, ...p);
        return;
      }
      const dx = p[0] - prev[0],
        dy = p[1] - prev[1];
      if (points.size === 2) {
        const anchor = points.values().next().value;
        const other = anchor === p ? Array.from(points.values())[1] : anchor;
        zoom(
          s,
          dist(p, other) / Math.max(1, dist(prev, other)),
          (prev[0] + other[0]) / 2,
          (prev[1] + other[1]) / 2,
        );
        s.panX = M.clamp(s.panX + dx / 2, -1.6, 1.6);
        s.panY = M.clamp(s.panY + dy / 2, -1.6, 1.6);
      } else if (e.shiftKey || e.altKey) {
        s.panX = M.clamp(s.panX + dx, -1.6, 1.6);
        s.panY = M.clamp(s.panY + dy, -1.6, 1.6);
      } else {
        s.yaw += dx * 5.7;
        s.pitch = M.clamp(s.pitch + dy * 3.9, -Math.PI / 2, Math.PI / 2);
      }
      schedule(true);
    });
    function finish(e) {
      if (!points.delete(e.pointerId)) return;
      if (e.type === 'pointerup' && !changed && i === 3) locate(i, ...ux(e));
      if (i === 3 && changed) schedule();
    }
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) on(end, finish);
    on('wheel', (e) => {
      if (e.ctrlKey || !e.deltaY) return;
      e.preventDefault();
      if (i === 3) {
        zoom(s, Math.exp(M.clamp(-e.deltaY * (e.deltaMode ? 0.04 : 0.0019), -0.44, 0.44)), ...ux(e));
        schedule(true);
      } else step(i, -Math.sign(e.deltaY));
    });
    on('dblclick', (e) => {
      if (i !== 3 || s.primary !== 3) swap(i);
      else reset();
    });
    on('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key;
      const dir = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1 }[key];
      if (key === 'Enter' || key === ' ') swap(i);
      else if (i === 3 && ['-', '+', '='].includes(key)) {
        zoom(s, key === '-' ? 0.8 : 1.25);
        schedule();
      } else if (key === '0') reset();
      else if (!dir) return;
      else if (i !== 3) step(i, dir * (e.shiftKey ? 5 : 1));
      else {
        if (key === 'ArrowRight' || key === 'ArrowLeft') s.yaw += dir * 0.14;
        else s.pitch = M.clamp(s.pitch + dir * 0.11, -Math.PI / 2, Math.PI / 2);
        schedule(true);
      }
      e.preventDefault();
      e.stopPropagation();
    });
  }
  S.MotorInput = Object.freeze({ camera, zoom, attach });
})(globalThis.HWMStudio);
