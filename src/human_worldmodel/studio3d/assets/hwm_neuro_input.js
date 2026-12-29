/* Gestures always refer to the canvas under the pointer. Reordering
 * views leaves pointer capture, plane orientation and RAS unchanged. */
(function (S) {
  'use strict';
  const M = S.NeuroMRI;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const camera = () => ({ yaw: -1.97, pitch: 0.268, zoom: 1, panX: 0, panY: 0 });
  function initial(slices) {
    return {
      ...camera(),
      layer: 't1',
      point: M.guide.centre.slice(),
      guide: true,
      cross: true,
      primary: slices ? 0 : 3,
      axis: 0,
      cut: false,
      side: -1,
    };
  }
  function face(v) {
    v.panX = v.panY = 0;
    if (v.axis === 0) {
      v.yaw = v.side * 1.36;
      v.pitch = 0.18;
    }
    if (v.axis === 1) {
      v.yaw = v.side === 1 ? -2.84 : -0.3;
      v.pitch = 0.24;
    }
    if (v.axis === 2) {
      v.yaw = -0.18;
      v.pitch = v.side * 1.39;
    }
  }
  function move(v, k, value) {
    const select = (i) => {
      if (i !== v.axis) {
        v.axis = i;
        if (v.cut) {
          v.side = -1;
          face(v);
        }
      }
      if (k === 'axis' && v.primary !== 3) v.primary = i;
    };
    if (k === 'axis' || k === 'locate') select(value);
    else if (k === 'primary') {
      v.primary = value;
      if (value !== 3) select(value);
    } else if (k === 'coord') {
      const next = v.point.slice();
      next[v.axis] = value;
      v.point = M.snap(next);
    } else if (k === 'guide' || k === 'cross') v[k] = !v[k];
    else if (k === 'home') Object.assign(v, camera(), { cut: false });
    else if (k === 'centre') {
      v.point = M.guide.centre.slice();
      v.cross = v.guide = true;
      if (v.cut) face(v);
    } else if (k === 'cut') {
      v.cut = !v.cut;
      v.primary = 3;
      if (v.cut) {
        const eye = S.NeuroCast.frame(1, 1, v).eye;
        v.side = eye[v.axis] < 0 ? -1 : 1;
        face(v);
      }
    } else if (k === 'flip') {
      v.cut = true;
      v.primary = 3;
      v.side = -v.side;
      face(v);
    } else if (k === 'zoom') {
      v.zoom = clamp(v.zoom * value, 0.67, 5);
    } else if (k === 'pan') {
      v.panX = clamp(v.panX + value[0], -v.zoom * 0.48, v.zoom * 0.48);
      v.panY = clamp(v.panY + value[1], -v.zoom * 0.48, v.zoom * 0.48);
    } else if (k === 'orbit') {
      v.yaw += value[0];
      v.pitch = clamp(v.pitch + value[1], -1.564, 1.564);
    } else return false;
    if (k === 'zoom') move(v, 'pan', [0, 0]);
    return true;
  }
  function bind(root, state, view, update, signal) {
    function choose(i, u, v) {
      const p = view.locate(i, u, v);
      if (!p) return;
      if (i !== 3) move(state, 'locate', i);
      state.point = p;
      state.cross = true;
      update(state.cut && state.axis === i);
    }
    for (const el of root.querySelectorAll('[data-nr-screen]')) {
      const i = Number(el.dataset.nrScreen),
        space = i === 3,
        points = new Map();
      const listen = (type, fn, opts) => el.addEventListener(type, fn, { signal, ...opts });
      function local(e) {
        const b = el.getBoundingClientRect();
        return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height];
      }
      function pair() {
        const [a, b] = [...points.values()];
        if (!a || !b) return null;
        return {
          dist: Math.max(3, Math.hypot(a.x - b.x, a.y - b.y)),
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
        };
      }
      listen('pointerdown', (e) => {
        if (e.button !== 0 || points.size >= (space ? 2 : 1)) return;
        el.focus({ preventScroll: true });
        el.setPointerCapture(e.pointerId);
        points.set(e.pointerId, {
          x: e.clientX,
          y: e.clientY,
          downX: e.clientX,
          downY: e.clientY,
          moved: false,
        });
        if (points.size > 1) for (const point of points.values()) point.moved = true;
        if (!space) choose(i, ...local(e));
      });
      listen('pointermove', (e) => {
        const p = points.get(e.pointerId);
        if (!p) return;
        const before = pair(),
          x = e.clientX,
          y = e.clientY,
          dx = x - p.x,
          dy = y - p.y;
        if (!p.moved && Math.hypot(x - p.downX, y - p.downY) < 3) return;
        Object.assign(p, { x, y, moved: true });
        if (!space) return choose(i, ...local(e));
        const after = pair();
        if (before) {
          move(state, 'zoom', after.dist / before.dist);
          move(state, 'pan', [(after.x - before.x) / el.clientWidth, (after.y - before.y) / el.clientHeight]);
        } else if (e.shiftKey) move(state, 'pan', [dx / el.clientWidth, dy / el.clientHeight]);
        else {
          const f = 3.4 / Math.max(185, Math.min(el.clientHeight, el.clientWidth));
          move(state, 'orbit', [-dx * f, dy * f]);
        }
        update(true);
      });
      listen('pointerup', (e) => {
        const p = points.get(e.pointerId);
        points.delete(e.pointerId);
        if (p && !p.moved && space) choose(i, ...local(e));
      });
      for (const k of ['lostpointercapture', 'pointercancel']) listen(k, (e) => points.delete(e.pointerId));
      listen('dblclick', () => {
        move(state, 'primary', i === state.primary ? 3 : i);
        update();
      });
      listen(
        'wheel',
        (e) => {
          if (e.ctrlKey || !e.deltaY) return;
          e.preventDefault();
          if (space)
            move(state, 'zoom', Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1) * 0.002, -0.24, 0.24)));
          else {
            move(state, 'locate', i);
            move(state, 'coord', state.point[i] - Math.sign(e.deltaY) * (e.shiftKey ? 5 : 1));
          }
          update(true);
        },
        { passive: false },
      );
      listen('keydown', (e) => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        const step = e.shiftKey ? 5 : 1,
          k = e.key;
        const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowDown: [0, -1], ArrowUp: [0, 1] }[k];
        if (k === 'Enter' || k === ' ') move(state, 'primary', i === state.primary ? 3 : i);
        else if (k === 'Home') move(state, space ? 'home' : 'centre');
        else if (arrow && space)
          move(
            state,
            'orbit',
            arrow.map((x) => x * 0.09 * step),
          );
        else if (space && ['+', '=', '-'].includes(k)) move(state, 'zoom', k === '-' ? 1 / 1.17 : 1.17);
        else if (!space && (arrow || k === 'PageUp' || k === 'PageDown')) {
          move(state, 'locate', i);
          if (arrow) {
            const next = state.point.slice(),
              { h, v } = M.axes[i];
            next[h] += arrow[0] * (i === 0 ? -step : step);
            next[v] += arrow[1] * step;
            state.point = M.snap(next);
            state.cross = true;
          } else move(state, 'coord', state.point[i] + (k === 'PageUp' ? step : -step));
        } else return;
        e.stopPropagation();
        e.preventDefault();
        update(true);
      });
    }
  }
  S.NeuroInput = Object.freeze({ initial, bind, move });
})(globalThis.HWMStudio);
