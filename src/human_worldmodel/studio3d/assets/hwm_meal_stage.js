/* One anatomical camera, two physical ledgers. Sensor training never
 * provides a tissue color, organ geometry, plasma value or flow rate. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    B = S.Body,
    P = S.PathwayMesh,
    C = S.PathwayStage;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const origin = (mode) => (mode === 0 ? { ...C.origin(), yaw: -0.26, pitch: 0.045 } : C.origin(mode));
  const layers = [null, 'stomach', 'glucose', 'bladder'];
  function create(surface, on, pick) {
    const el = surface.querySelector('#mw-mesh'),
      canvas = surface.querySelector('#mw-flow'),
      ctx = canvas.getContext('2d');
    const scene = B.create(el, {
      studyLayers: P.build().studyLayers,
      rig: P.rig,
      pixels: 840000,
      motionPixels: 147000,
    });
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const pointers = new Map();
    let data,
      visible = true,
      mode = 0,
      pos = origin(mode),
      focus = 'glucose',
      minute = 0,
      selected = 0,
      depth = null,
      tracers = true,
      closed = false,
      drawId = 0,
      tickId = 0,
      refine = 0,
      wheel = 0,
      phase = 0.54,
      last = 0,
      frame,
      lines = [],
      lastDrag,
      before = false,
      overlay = false,
      refresh = false,
      signature = '';
    function paint() {
      if (!frame || closed) return;
      const { width: w, height: h } = frame;
      ctx.clearRect(0, 0, 2 * w, h);
      if (!tracers || depth !== null) return;
      for (const [j, arcs] of lines.entries()) {
        ctx.save();
        ctx.translate(j * w, 0);
        ctx.beginPath();
        ctx.rect(0, 0, w, h);
        ctx.clip();
        for (const [points, color, power] of arcs) C.flow(ctx, points, color, phase, power);
        ctx.restore();
      }
    }
    function animate() {
      if (!tickId && !closed && visible && !reduced.matches && !document.hidden && tracers && depth === null) {
        tickId = requestAnimationFrame((now) => {
          tickId = 0;
          if (now - last >= 34) {
            phase = (phase + Math.min(100, now - last) * 0.00023) % 1;
            last = now;
            paint();
          }
          animate();
        });
      }
    }
    function render(full) {
      if (!data || closed || !el.clientWidth || !el.clientHeight) return;
      const w = el.clientWidth,
        h = el.clientHeight;
      const states = data.lanes.map(({ ledger }, i) => {
        const state = C.snapshot(ledger, data.lanes[0].ledger, minute, {
          mode,
          key: focus,
          before,
          delta: overlay,
          selected,
        });
        if (overlay && i === 0) state.delta = false;
        if (depth !== null) state.plane = [0, 0, -1, depth * 0.001];
        // Keep the paired foreground structures legible at overview scale.
        if (!mode) state.levels[0] = 0.105;
        return state;
      });
      const stamp = [
        w,
        h,
        mode,
        focus,
        overlay,
        selected,
        depth,
        full,
        ...Object.values(pos),
        ...states.map((s) => s.pose.shown),
        ...(overlay ? states[1].effects : []),
      ].join('/');
      if (stamp !== signature) {
        signature = stamp;
        const view = C.camera(pos, w / 2, h, mode, false);
        frame = scene.draw(view, { ...states[1], reference: states[0] }, !full);
        surface.querySelector('.mw-loading')?.remove();
      }
      if (!frame) return;
      const ratio = Math.min(2, Math.max(1, root.devicePixelRatio || 1));
      if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
        canvas.width = Math.round(w * ratio);
        canvas.height = Math.round(h * ratio);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.lineJoin = ctx.lineCap = 'round';
      lines = states.map((s, j) => C.pathways(frame, s.pose, { mode, ledger: data.lanes[j].ledger, t: minute }));
      paint();
      animate();
    }
    function queue(full = true) {
      refresh ||= full;
      if (closed || drawId) return;
      drawId = requestAnimationFrame(() => {
        drawId = 0;
        const high = refresh;
        refresh = false;
        render(high);
      });
    }
    function delay() {
      clearTimeout(refine);
      queue(false);
      refine = setTimeout(() => queue(), 180);
    }
    const distance = () => {
      const [a, b] = [...pointers.values()];
      return b ? Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) : 0;
    };
    function zoom(r) {
      pos.zoom = clamp(pos.zoom * r, 0.62, 3.6);
    }
    function rotate(dx, dy) {
      pos.yaw += dx * 0.011;
      pos.pitch = clamp(pos.pitch + dy * 0.009, -1.18, 1.18);
    }
    on(surface, 'pointerdown', (e) => {
      if (e.button !== 0 || pointers.size >= 2) return;
      surface.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      lastDrag = pointers.size === 1 ? { x: e.clientX, y: e.clientY } : null;
      surface.classList.add('is-moving');
    });
    on(surface, 'pointermove', (e) => {
      const prior = pointers.get(e.pointerId);
      if (!prior) return;
      const d = distance();
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (d) {
        zoom(distance() / d);
      } else {
        if (lastDrag && Math.hypot(lastDrag.x - e.clientX, lastDrag.y - e.clientY) < 4) return;
        lastDrag = null;
        rotate(e.clientX - prior.x, e.clientY - prior.y);
      }
      queue(false);
    });
    function end(e) {
      if (!pointers.delete(e.pointerId) || pointers.size) return;
      const pt = lastDrag;
      lastDrag = null;
      surface.classList.remove('is-moving');
      if (pt && e.type === 'pointerup' && Math.hypot(e.clientX - pt.x, e.clientY - pt.y) < 5 && frame) {
        const box = el.getBoundingClientRect();
        const organ = scene.pick(e.clientX - box.left, e.clientY - box.top);
        const key = organ && P.signal(organ);
        if (key) {
          pick(key);
          selected = organ.id;
        } else selected = 0;
      }
      queue();
    }
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) on(surface, event, end);
    on(
      surface,
      'wheel',
      (e) => {
        if (!e.ctrlKey && !e.shiftKey) return;
        e.preventDefault();
        zoom(Math.exp(-clamp(e.deltaY, -180, 180) * 0.0026));
        clearTimeout(wheel);
        queue(false);
        wheel = setTimeout(() => queue(), 160);
      },
      { passive: false },
    );
    on(surface, 'keydown', (e) => {
      const dirs = { ArrowLeft: [-14, 0], ArrowRight: [14, 0], ArrowUp: [0, -14], ArrowDown: [0, 14] };
      if (Object.hasOwn(dirs, e.key)) rotate(...dirs[e.key]);
      else if (e.key === 'Home') pos = origin(mode);
      else if (['+', '=', '-'].includes(e.key)) zoom(e.key === '-' ? 1 / 1.2 : 1.2);
      else return;
      e.preventDefault();
      queue();
    });
    on(document, 'visibilitychange', animate);
    on(reduced, 'change', animate);
    const resize = new ResizeObserver(() => queue());
    resize.observe(el);
    const visibleObserver = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) animate();
    });
    visibleObserver.observe(surface);
    return {
      render(pair, t, key, moving, preVoid) {
        data = pair;
        before = preVoid;
        minute = t;
        const signal =
          {
            volume: 'bladder',
            filled: 'bladder',
            released: 'bladder',
            hr: 'glucose',
            consumed: 'stomach',
            absorbed: 'intestine',
            sensor: 'glucose',
          }[key] || key;
        if (focus !== signal) {
          focus = signal;
          selected = 0;
        }
        if (moving) delay();
        else queue();
      },
      action(id, setting) {
        if (id === 'zoomIn') zoom(1.24);
        else if (id === 'zoomOut') zoom(1 / 1.24);
        else if (id === 'color') overlay = setting;
        else if (id === 'arcs') tracers = setting;
        else if (id === 'cut') {
          depth = setting;
          delay();
          return;
        } else if (id === 'view' && Number.isInteger(setting) && setting >= 0 && setting < layers.length) {
          mode = setting;
          pos = origin(mode);
          selected = 0;
        } else if (id === 'center') {
          pos = origin(mode);
          selected = 0;
        }
        queue();
      },
      info: scene.info,
      dispose() {
        closed = true;
        resize.disconnect();
        visibleObserver.disconnect();
        clearTimeout(wheel);
        clearTimeout(refine);
        cancelAnimationFrame(tickId);
        cancelAnimationFrame(drawId);
        scene.dispose();
      },
    };
  }
  S.MealStage = Object.freeze({ create });
})(globalThis);
