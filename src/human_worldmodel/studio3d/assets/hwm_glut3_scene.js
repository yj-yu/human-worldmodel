/* One Å frame across the archive views. Fly-throughs interpolate the camera
 * only. A change of crystal is always a cut, never an atomic interpolation. */
(function (S) {
  'use strict';
  const G = S.Glut3,
    C = S.Glut3Camera,
    M = S.Glut3Mesh,
    H = S.Glut3Marks;
  const { max, min, ceil, round, abs, hypot, sqrt } = Math;
  const clamp = (n, a, b) => min(b, max(a, n));
  function lanes(v) {
    if (v.mode !== 'pair' || v.deck === 'right') return [v.i];
    return v.deck === 'left' ? [1] : [1, v.i];
  }
  // Keep two measurements in view even for user-selected distal residues.
  function fitPair(v) {
    const q = G.pose(1);
    const ref = C.view('pair', v.i);
    for (const k of ['yaw', 'pitch', 'zoom', 'x', 'y']) v[k] = ref[k];
    v.aim = null;
    if (v.a === 29 && v.b === 290 && v.tm === 7) return;
    const ts = new Set([q.by[v.a].tm, q.by[v.b].tm, v.tm]);
    const points = q.chain
      .filter((a) => (a.tm && ts.has(a.tm)) || a.n === v.a || a.n === v.b)
      .map((a) => a.ca.p);
    points.push(q.site);
    const axes = G.face(v.yaw, v.pitch);
    const extents = axes.map((axis) => {
      const p = points.map((x) => G.dot(axis, x));
      return [min(...p) - 3, max(...p) + 3];
    });
    v.aim = axes.map((p, i) => G.mul(p, (extents[i][0] + extents[i][1]) * 0.5)).reduce(G.add);
    v.zoom = min(1, 36 / (extents[0][1] - extents[0][0]), 42 / (extents[1][1] - extents[1][0]));
  }
  function reset(v) {
    if (v.mode === 'pair') return fitPair(v);
    const ref = C.view(v.mode, v.i);
    for (const k of ['yaw', 'pitch', 'zoom', 'x', 'y']) v[k] = ref[k];
    v.aim = null;
  }
  function focus(v) {
    const chosen = H.selection(v);
    if (!chosen.length) return reset(v);
    v.aim = G.mean(chosen.map((a) => a.p));
    v.x = v.y = 0;
    const gap = chosen.length === 2 ? G.distance(chosen[0].p, chosen[1].p) : 0;
    const span = v.mode === 'whole' ? 65 : v.mode === 'pair' ? 34 : 16;
    v.zoom = clamp(span / max(v.mode === 'whole' ? 22 : 8, 1.5 * gap), 0.45, 4);
  }
  function scene(node, t, picked, onFrame) {
    const hud = node.querySelector('#g3-canvas');
    const ctx = hud.getContext('2d');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const abort = new AbortController(),
      signal = abort.signal;
    const bind = (target, type, fn, options = {}) =>
      target.addEventListener(type, fn, { signal, ...options });
    const panels = [],
      pointers = new Map();
    let v,
      raf = 0,
      pause = 0,
      dragging = false,
      disposed = false,
      flight = null,
      spin = false,
      then = 0,
      dirty = false;
    const create = (idx, cpu = false) => {
      let layer = document.createElement('canvas'),
        r;
      if (!cpu) {
        try {
          r = S.Glut3Gpu.renderer(layer);
        } catch {
          layer = document.createElement('canvas');
        }
      }
      r ??= S.Glut3Cpu.renderer(layer);
      layer.className = 'g3-layer';
      layer.dataset.device = r.gpu ? 'webgl2' : 'cpu';
      layer.setAttribute('aria-hidden', 'true');
      const old = panels[idx];
      if (old) {
        old.layer.replaceWith(layer);
        old.r.dispose();
      } else node.insertBefore(layer, hud);
      const unit = (panels[idx] = { layer, r });
      if (r.gpu)
        bind(layer, 'webglcontextlost', (e) => {
          e.preventDefault();
          if (disposed || panels[idx] !== unit) return;
          create(idx, true);
          request();
        });
      return unit;
    };
    function request() {
      if (!raf && !disposed && !document.hidden) raf = requestAnimationFrame(paint);
    }
    function endFlight() {
      flight = null;
      if (panels[1]) panels[1].layer.style.opacity = '';
    }
    function busy() {
      endFlight();
      dirty = true;
      clearTimeout(pause);
      pause = setTimeout(() => {
        dirty = false;
        request();
      }, 135);
      request();
    }
    function set(next, tour = false) {
      const animate =
        tour &&
        !reduce.matches &&
        v &&
        next.i === v.i &&
        next.mode !== v.mode &&
        v.mode !== 'pair' &&
        next.mode !== 'pair' &&
        panels[0];
      endFlight();
      if (animate) flight = { from: { ...v }, start: null };
      v = next;
      request();
    }
    function ensure(p, state) {
      // A camera gesture or label change reuses GPU buffers and packed CPU arrays.
      const s = state;
      const id = [
        s.mode,
        s.i,
        s.form,
        s.tm,
        s.a,
        s.b,
        s.showSugar,
        s.reference,
        s.membrane,
        s.highlight,
        s.space,
        s.contact,
        s.overlay,
        s.map,
        s.map ? s.sigma : 0,
        s.water,
        s.isolate,
        s.contacts,
      ].join('|');
      if (p.key !== id) {
        p.mesh = M.build(state);
        p.key = id;
      }
      return p.mesh;
    }
    function lane(idx, state, w, h, fast, ratio, override) {
      let p = panels[idx] || create(idx);
      const mesh = ensure(p, state),
        c = override || C.camera(state, w, h);
      try {
        p.r.draw(c, mesh, fast);
      } catch (e) {
        if (!p.r.gpu) throw e;
        p = create(idx, true);
        p.r.draw(c, mesh, fast);
      }
      p.layer.hidden = false;
      p.c = c;
      p.state = state;
      const x = flight ? 0 : idx * w;
      p.layer.style.left = x ? '50%' : '0';
      p.layer.style.width = flight || w === hud.width ? '100%' : '50%';
      p.layer.style.opacity = '';
      if (!flight) {
        ctx.save();
        ctx.translate(x, 0);
        H.draw(ctx, c, state, t, ratio);
        ctx.restore();
      }
    }
    function paint(now, photo = false) {
      raf = 0;
      if (!v || disposed || document.hidden) return;
      const width = hud.clientWidth,
        height = hud.clientHeight;
      if (!width || !height) return;
      if (spin && !photo && then && !pointers.size && !flight) v.yaw += min(100, now - then) * 0.00024;
      then = now;
      let f = 1;
      if (flight) {
        flight.start ??= now;
        const u = clamp((now - flight.start) / 1060, 0, 1);
        f = u * u * (3 - 2 * u);
        if (f === 1) endFlight();
      }
      const display = lanes(v),
        n = display.length;
      if (!panels.length) create(0);
      const fast = !photo && !!(flight || dragging || dirty || spin);
      const gpu = panels[0].r.gpu;
      const maxArea = photo ? 4500000 : fast ? (gpu ? 355000 : 142000) : gpu ? 1740000 : 1120000;
      const dpr = photo ? max(2, min(4, 1800 / width)) : fast ? 1.03 : clamp(devicePixelRatio, 1.45, 2.05);
      const pixel = min(dpr, sqrt(maxArea / (width * height)), 3660 / max(width, height));
      const w = max(1, round((width * pixel) / n)),
        h = max(1, round(height * pixel)),
        ratio = (w * n) / width;
      if (hud.width !== w * n || hud.height !== h) {
        hud.width = w * n;
        hud.height = h;
      } else ctx.clearRect(0, 0, w * n, h);
      if (flight) {
        // Move the same sugar centre through both projections, with matching
        // rotation and pixels per Å as ribbon details fade into the local site.
        const prev = flight.from,
          from = C.camera(prev, w, h),
          to = C.camera(v, w, h);
        const yaw = prev.yaw + Math.atan2(Math.sin(v.yaw - prev.yaw), Math.cos(v.yaw - prev.yaw)) * f;
        const along = {
          yaw,
          pitch: prev.pitch + (v.pitch - prev.pitch) * f,
          x: 0,
          y: 0,
          aim: G.mix(from.aim, to.aim, f),
        };
        const scale = from.scale * (to.scale / from.scale) ** f;
        for (const [idx, state, base] of [
          [0, prev, from],
          [1, v, to],
        ]) {
          const cam = C.camera({ ...state, ...along, zoom: (state.zoom * scale) / base.scale }, w, h);
          lane(idx, state, w, h, true, ratio, cam);
        }
        panels[1].layer.style.opacity = String(clamp((f - 0.21) / 0.55, 0, 1));
      } else {
        for (let idx = 0; idx < n; idx++) lane(idx, { ...v, i: display[idx] }, w, h, fast, ratio);
        if (n === 1 && panels[1]) panels[1].layer.hidden = true;
        if (n === 2) {
          ctx.fillStyle = '#33546a';
          ctx.fillRect(w, 0, ceil(ratio), h);
        }
      }
      hud.dataset.layout = flight ? 'zoom' : display.join('-');
      hud.dataset.device = panels[0].layer.dataset.device;
      hud.dataset.scale = (panels[0].c.scale / ratio).toFixed(4);
      if (!photo) onFrame?.();
      hud.dataset.precision = photo ? 'print' : fast ? 'motion' : 'full';
      if (!photo && (flight || spin)) request();
    }
    function photo() {
      if (!hud.clientHeight || !hud.clientWidth) return null;
      endFlight();
      cancelAnimationFrame(raf);
      paint(performance.now(), true);
      const out = document.createElement('canvas');
      out.width = hud.width;
      out.height = hud.height;
      const copy = out.getContext('2d');
      for (const [j, p] of panels.entries()) if (!p.layer.hidden) copy.drawImage(p.layer, j * p.c.w, 0);
      copy.drawImage(hud, 0, 0);
      request();
      return out;
    }
    function hit(x, y) {
      if (!panels.length || flight) return;
      const r = hud.getBoundingClientRect();
      const count = lanes(v).length,
        w = r.width / count;
      const idx = clamp(Math.floor(x / w), 0, count - 1),
        p = panels[idx];
      if (!p || p.layer.hidden) return;
      const id = p.r.pick(((x - idx * w) * p.c.w) / w, (y * p.c.h) / r.height);
      const a = G.pose(p.state.i).all[id - 1];
      if (a) picked(a, p.state.i);
    }
    const positions = () => Array.from(pointers.values());
    const span = (a, b) => hypot(a.x - b.x, a.y - b.y);
    const scale = () => Number(hud.dataset.scale) || 1;
    bind(hud, 'contextmenu', (e) => e.preventDefault());
    bind(hud, 'pointerdown', (e) => {
      if (![0, 1, 2].includes(e.button)) return;
      hud.setPointerCapture(e.pointerId);
      hud.focus({ preventScroll: true });
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, pan: e.shiftKey || e.button !== 0, dist: 0 });
      if (pointers.size > 1) dragging = true;
    });
    bind(hud, 'pointermove', (e) => {
      const old = pointers.get(e.pointerId);
      if (!old) return;
      const dx = e.clientX - old.x,
        dy = e.clientY - old.y;
      const dist = old.dist + hypot(dx, dy),
        prev = positions();
      pointers.set(e.pointerId, { ...old, x: e.clientX, y: e.clientY, dist });
      if (dist < 3 && !dragging) return;
      dragging = true;
      if (pointers.size === 2) {
        const next = positions();
        C.dolly(v, max(4, span(...next)) / max(4, span(...prev)));
        C.pan(v, dx * 0.5, dy * 0.5, scale());
      } else if (old.pan) C.pan(v, dx, dy, scale());
      else C.drag(v, dx, dy);
      busy();
    });
    function release(e) {
      const data = pointers.get(e.pointerId);
      if (!data) return;
      pointers.delete(e.pointerId);
      if (!dragging && e.type === 'pointerup' && !data.pan) {
        const r = hud.getBoundingClientRect();
        hit(e.clientX - r.left, e.clientY - r.top);
      }
      if (!pointers.size) {
        dragging = false;
        request();
      }
    }
    for (const key of ['pointerup', 'lostpointercapture', 'pointercancel']) bind(hud, key, release);
    bind(
      hud,
      'wheel',
      (e) => {
        e.preventDefault();
        C.dolly(v, Math.exp(clamp(-e.deltaY * (e.deltaMode === 0 ? 0.0014 : 0.047), -0.46, 0.46)));
        busy();
      },
      { passive: false },
    );
    bind(hud, 'keydown', (e) => {
      const steps = { ArrowRight: [-13, 0], ArrowLeft: [13, 0], ArrowUp: [0, -13], ArrowDown: [0, 13] };
      if (Object.hasOwn(steps, e.key)) {
        if (e.shiftKey) C.pan(v, ...steps[e.key], scale());
        else C.drag(v, ...steps[e.key]);
      } else if (e.key === 'Home') reset(v);
      else if (['+', '=', '-'].includes(e.key)) C.dolly(v, e.key === '-' ? 0.8 : 1.25);
      else if (e.key === 'Enter') focus(v);
      else return;
      e.preventDefault();
      e.stopPropagation();
      busy();
    });
    bind(document, 'visibilitychange', () => {
      then = 0;
      request();
    });
    const obs = new ResizeObserver(request);
    obs.observe(hud);
    return {
      set,
      photo,
      request,
      busy,
      focus: () => {
        focus(v);
        busy();
      },
      reset: () => {
        reset(v);
        busy();
      },
      spin(active) {
        spin = active;
        then = 0;
        request();
      },
      dispose() {
        disposed = true;
        clearTimeout(pause);
        cancelAnimationFrame(raf);
        abort.abort();
        obs.disconnect();
        for (const p of panels) {
          p.r.dispose();
          p.layer.remove();
        }
        panels.length = 0;
      },
    };
  }
  S.Glut3Scene = Object.freeze({ scene, fitPair, reset, focus, lanes });
})(globalThis.HWMStudio);
