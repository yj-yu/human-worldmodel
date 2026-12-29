/* Two independent cardiac phases in one orthographic frame. The atlas
 * preserves its own scale. The LV-only wall is fitted to the simulated
 * volume. A change of view never feeds back into the day or the clock. */
(function (S) {
  'use strict';
  const modes = ['four', 'short', 'wall', 'valves', 'surface', 'casts', 'chest', 'whole'];
  const fit = {
    four: [0.133, 0.147],
    short: [0.131, 0.124],
    valves: [0.101, 0.102],
    surface: [0.155, 0.15],
    casts: [0.116, 0.138],
    chest: [0.415, 0.382],
    whole: [0.722, 1.857],
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const cut = (k) => k === 'four' || k === 'short';
  const torso = (k) => k === 'chest' || k === 'whole';
  function initial(k) {
    if (!modes.includes(k)) throw RangeError('Beat layer');
    if (k === 'wall') return { yaw: -0.24, pitch: 0.32, roll: 0.29, zoom: 1 };
    if (torso(k)) return { ...S.Body.initialView(), yaw: k === 'whole' ? 0.11 : -0.08 };
    return S.HeartView.initial(k);
  }
  function camera(k, view, w, h) {
    // Fit the artwork alone. The two captions and the clock have their
    // own rows, so their heights do not change the registration.
    const [span, rise] = fit[k];
    const m = view.zoom * Math.min(w / span, h / rise);
    const v = { ...view, zoom: m / Math.min(w / 0.795, h / 1.825), x: 0, y: 0 };
    const pivot = k === 'whole' ? [0, 0.87, 0] : k === 'chest' ? [0, 1.282, 0.017] : [0.02, 1.303, 0.034];
    const [x, y] = S.Body.frame(v, w, h).project(pivot);
    return { ...v, x: (w / 2 - x) / m, y: (y - h / 2) / m };
  }
  function marks(frame, mode, depth, a, b) {
    if (!cut(mode)) return [];
    const pairs = [];
    for (const [slot, phase] of [a, b].entries()) {
      const f = S.BodyHeart.scene(mode, S.Body.wave(phase), depth, slot === 0);
      const { clip, cap } = f;
      const front = -(clip[0] * frame.m[2] + clip[1] * frame.m[5] + clip[2] * frame.m[8]);
      for (const [i, p] of cap.markers.entries()) {
        if (!p || front < 0.18 || cap.areas[i] < 0.05) continue;
        const [x, y] = frame.project(p);
        if (x < 5 || x > frame.width - 5 || y < 5 || y > frame.height - 5) continue;
        pairs.push({ i, slot, x, y, area: cap.areas[i] });
      }
    }
    return pairs;
  }
  function create(host, opts) {
    const bodyHost = host.querySelector('[data-beat-body]');
    const lvHost = host.querySelector('[data-beat-lv]');
    let mode = 'four',
      depth = 0,
      view = initial(mode),
      part = null;
    let body,
      lv,
      models,
      disposed = false,
      dragged = false,
      moved = false,
      wait = 0;
    const touches = new Map();
    function layer(next) {
      if (next !== mode) {
        view = initial(next);
        mode = next;
        part = null;
        opts.selected(null);
      }
      bodyHost.hidden = mode === 'wall';
      lvHost.hidden = !bodyHost.hidden;
    }
    function draw(q, v, moving = false, large = false) {
      if (disposed || !host.clientHeight || !host.clientWidth) return;
      if (mode === 'wall') {
        if (!lv) {
          models = [S.Ventricle.model(0), S.Ventricle.model(0)];
          lv = S.LVRenderer.create(lvHost, () => opts.change(false));
        }
        const list = [v.baseBeat, v.beat].map((phase, i) => {
          const model = models[i];
          S.Ventricle.pose(model, phase, q.heart);
          return { model, opening: 20, blood: false, cut: S.Ventricle.section(model, 0.5).y };
        });
        const scale = lv.draw(list, view, Math.max(109, 108 * Math.sqrt(q.heart.full / 150)));
        return {
          canvas: lvHost.querySelector('canvas'),
          mm: scale,
          labels: [],
          ml: models.map((x) => x.volume),
          backend: lv.software ? 'Canvas 2D' : 'WebGL 2',
        };
      }
      if (!body)
        body = S.Body.create(bodyHost, {
          thorax: true,
          cardiac: true,
          studio: true,
          software: opts.software,
          pixels: opts.software ? 665000 : 1500000,
          motionPixels: 164000,
          fallback: () => opts.change(false),
        });
      const w = bodyHost.clientWidth / 2,
        h = bodyHost.clientHeight;
      const cam = camera(mode, view, w, h);
      const heart = torso(mode) ? null : { mode, depth: cut(mode) ? depth : 0 };
      const frame = body.draw(
        cam,
        {
          levels: mode === 'whole' ? S.Body.presets.state : S.Body.presets.chest,
          reveal: mode === 'whole',
          diaphragmOnly: mode === 'chest',
          liveMotion: true,
          highDetail: large,
          breath: v.phase,
          tidal: q.depth,
          beat: v.beat,
          heart,
          part: part?.id ?? 0,
          reference: { beat: v.baseBeat, heart },
        },
        moving,
      );
      if (!frame) return;
      const visible =
        body.inspection()?.canvas ??
        Array.from(bodyHost.querySelectorAll('canvas')).find((c) => c.style.display !== 'none');
      const info = body.info();
      return {
        canvas: visible,
        mm: frame.scale / 1000,
        backend: info.surfaceBackend,
        errors: info.shaderErrors,
        labels: marks(frame, mode, depth, v.baseBeat, v.beat),
      };
    }
    const distance = () => {
      const [a, b] = [...touches.values()];
      return b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
    };
    function rotate(dx, dy) {
      view.yaw += dx;
      view.pitch = clamp(view.pitch + dy, -1.53, 1.53);
    }
    function zoom(f) {
      view.zoom = clamp(view.zoom * f, 0.55, 3.6);
    }
    function select(next) {
      part = next;
      opts.selected(part);
      opts.change(false);
    }
    function action(key) {
      if (key === 'reset') {
        view = initial(mode);
        select(null);
        return;
      }
      if (key === 'clear') {
        select(null);
        return;
      }
      if (key === 'in' || key === 'out') zoom(key === 'in' ? 1.16 : 1 / 1.16);
      else if (key === 'left' || key === 'right') rotate(key === 'left' ? 0.15 : -0.15, 0);
      else if (key === 'up' || key === 'down') rotate(0, key === 'up' ? 0.11 : -0.11);
      else return;
      opts.change(false);
    }
    const controller = new AbortController();
    const on = (name, cb) => host.addEventListener(name, cb, { signal: controller.signal });
    on('pointerdown', (e) => {
      if (e.button !== 0 || touches.size >= 2) return;
      host.focus({ preventScroll: true });
      host.setPointerCapture(e.pointerId);
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      dragged = touches.size === 2;
      moved = false;
    });
    on('pointermove', (e) => {
      const old = touches.get(e.pointerId);
      if (!old) return;
      const dx = e.clientX - old.x,
        dy = e.clientY - old.y,
        previous = distance();
      if (!dragged && Math.hypot(dx, dy) < 3) return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      dragged = moved = true;
      if (previous > 0) zoom(distance() / previous);
      else rotate(-dx * 0.008, dy * 0.008);
      opts.change(true);
    });
    function finish(e) {
      if (!touches.delete(e.pointerId) || touches.size) return;
      if (e.type === 'pointerup' && !dragged && body && mode !== 'wall') {
        const r = bodyHost.getBoundingClientRect();
        const hit = body.pick(e.clientX - r.left, e.clientY - r.top);
        select(hit && hit.id !== part?.id ? hit : null);
      } else if (moved) opts.change(false);
    }
    for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) on(k, finish);
    on('wheel', (e) => {
      e.preventDefault();
      zoom(Math.exp(clamp(-e.deltaY * (e.deltaMode ? 16 : 1) * 0.0017, -0.24, 0.24)));
      opts.change(true);
      clearTimeout(wait);
      wait = setTimeout(() => opts.change(false), 125);
    });
    on('keydown', (e) => {
      const move = {
        ArrowLeft: 'left',
        ArrowRight: 'right',
        ArrowUp: 'up',
        ArrowDown: 'down',
        '+': 'in',
        '=': 'in',
        '-': 'out',
        0: 'reset',
      }[e.key];
      if (!move) return;
      e.preventDefault();
      e.stopPropagation();
      action(move);
    });
    return {
      draw,
      action,
      layer,
      mode: () => mode,
      view: () => ({ ...view }),
      depth: () => depth,
      section(z) {
        if (!Number.isFinite(z) || Math.abs(z) > 24) throw RangeError('Beat section');
        depth = z;
        part = null;
        opts.selected(null);
      },
      dispose() {
        disposed = true;
        controller.abort();
        clearTimeout(wait);
        touches.clear();
        body?.dispose();
        lv?.dispose();
      },
    };
  }
  S.BeatScene = Object.freeze({ modes: Object.freeze(modes), initial, camera, cut, create });
})(globalThis.HWMStudio);
