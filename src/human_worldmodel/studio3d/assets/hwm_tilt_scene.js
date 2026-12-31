/* A single scene clock serves the suspended atlas, the heart cut and
 * the separate, volume-constrained LV geometry. No display values feed
 * back to the physiology model. */
(function (S) {
  'use strict';
  const R = S.TiltRig,
    clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const init = () => ({ yaw: 0.68, pitch: 0.39, zoom: 1 });
  const bodyLayers = {
    circulation: [0.27, 0.046, 0.21, 0.06, 0.094, 0.17, 1, 1],
    organs: [0.19, 0.043, 0.14, 0.22, 1, 0.72, 1, 0.3],
    muscle: [0.1, 0.98, 0.5, 0.09, 0.09, 0.08, 0.21, 0.17],
    skeleton: [0.11, 0, 1, 0, 0.03, 0, 0.23, 0.17],
  };
  function create(root, t, signal, software, onVisibility) {
    const el = (id) => root.querySelector('#tt-' + id);
    const stage = el('stage'),
      host = el('body'),
      lv = el('lv'),
      support = el('support'),
      under = el('rig'),
      labels = el('marks');
    const on = (n, e, fn) => n.addEventListener(e, fn, { signal });
    let active = true,
      disposed = false,
      drag = null,
      mode = 'circulation',
      view = init(),
      depth = 0,
      pins = true;
    let state,
      beat,
      renderer,
      muscle,
      model,
      cache = '',
      legend = '',
      lastDraw = '';
    const onTable = () => Object.hasOwn(bodyLayers, mode);
    const cut = () => S.BeatScene.cut(mode);
    function draw(moving = false) {
      const w = stage.clientWidth,
        h = stage.clientHeight;
      if (!state || disposed || !active || w < 8 || h < 8 || stage.hidden || document.hidden) return;
      const table = onTable(),
        wall = mode === 'wall';
      under.hidden = !table;
      support.hidden = !table;
      labels.hidden = !table || !pins;
      lv.hidden = !wall;
      host.hidden = wall;
      const signature = [
        mode,
        w,
        h,
        view.yaw,
        view.pitch,
        view.zoom,
        depth,
        beat.phase,
        moving,
        table ? state.degree : 0,
        pins,
        table ? Math.round(state.current[0]) : 0,
        wall ? state.current[1] : 0,
      ].join('/');
      if (signature === lastDraw) return;
      lastDraw = signature;
      if (wall) {
        if (!muscle) {
          muscle = S.LVRenderer.create(lv, () => {
            lastDraw = '';
            draw();
          });
          model = S.Ventricle.model(0);
        }
        const heart = S.Ventricle.beat(...state.current.slice(0, 2));
        S.Ventricle.pose(model, beat.phase, heart);
        muscle.draw(
          [{ model, opening: 20, blood: false, cut: S.Ventricle.section(model, 0.5).y }],
          view,
          Math.max(112, 110 * Math.sqrt(heart.full / 150)),
        );
        return;
      }
      if (!renderer)
        renderer = S.Body.create(host, {
          cardiac: true,
          studio: true,
          software,
          pixels: software ? 399000 : 1190000,
          motionPixels: table ? 131000 : 95000,
          fallback: () => {
            lastDraw = '';
            draw();
          },
        });
      const live = { beat: beat.phase, liveMotion: true, highDetail: !moving };
      if (table) {
        const c = R.camera(w, h, state.degree, view);
        const stamp = [w, h, state.degree, view.yaw, view.pitch, view.zoom].join('/');
        if (cache !== stamp) {
          R.paint(R.brush(under, w, h), c, R.brush(support, w, h));
          cache = stamp;
        }
        const text = stamp + '/' + Math.round(state.current[0]);
        if (pins && legend !== text) {
          R.pointers(R.brush(labels, w, h), c, t, state.current[0]);
          legend = text;
        }
        renderer.draw(c.body, { ...live, levels: bodyLayers[mode], reveal: false }, moving, true);
      } else {
        const v = S.BeatScene.camera(mode, view, w, h);
        renderer.draw(v, { ...live, heart: { mode, depth: cut() ? depth : 0 } }, moving, true);
      }
    }
    function reset() {
      view = onTable() ? init() : S.BeatScene.initial(mode);
      depth = 0;
      el('depth').value = 0;
      el('depth').parentElement.hidden = !cut();
      draw();
    }
    function layer(k) {
      const both = onTable() && Object.hasOwn(bodyLayers, k);
      mode = k;
      stage.dataset.layer = k;
      if (!both) reset();
      else draw();
    }
    function rotate(dx, dy) {
      if (onTable()) {
        view.yaw = clamp(view.yaw + dx, 0.095, Math.PI - 0.095);
        view.pitch = clamp(view.pitch + dy, 0.08, 1.56);
      } else {
        view.yaw += dx;
        view.pitch = clamp(view.pitch + dy, -1.49, 1.49);
      }
    }
    on(stage, 'pointerdown', (e) => {
      if (drag || e.button !== 0) return;
      stage.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    on(stage, 'pointermove', (e) => {
      if (drag?.id !== e.pointerId) return;
      rotate((e.clientX - drag.x) * 0.011, (e.clientY - drag.y) * 0.009);
      drag.x = e.clientX;
      drag.y = e.clientY;
      draw(true);
    });
    on(stage, 'lostpointercapture', (e) => {
      if (e.pointerId === drag?.id) {
        drag = null;
        draw();
      }
    });
    on(stage, 'keydown', (e) => {
      const move = {
        ArrowLeft: [-0.145, 0],
        ArrowRight: [0.145, 0],
        ArrowDown: [0, 0.14],
        ArrowUp: [0, -0.14],
      }[e.key];
      if (!move && e.key !== 'Home') return;
      e.preventDefault();
      e.stopPropagation();
      if (move) {
        rotate(...move);
        draw();
      } else reset();
    });
    on(el('home'), 'click', reset);
    on(el('front'), 'click', () => {
      view = { yaw: Math.PI / 2, pitch: ((90 - state.degree) * Math.PI) / 180, zoom: 1 };
      draw();
    });
    on(el('pins'), 'click', () => {
      pins = !pins;
      el('pins').setAttribute('aria-pressed', String(pins));
      draw();
    });
    on(el('depth'), 'input', (e) => {
      depth = Number(e.target.value);
      draw(true);
    });
    on(el('depth'), 'change', () => draw());
    const geometry = new ResizeObserver(() => draw());
    geometry.observe(stage);
    const observer = new IntersectionObserver(([entry]) => {
      active = entry.isIntersecting;
      if (active) draw();
      onVisibility(active);
    });
    observer.observe(stage);
    return {
      layer,
      show(x, b, moving) {
        state = x;
        beat = b;
        draw(!!drag || moving);
      },
      dispose() {
        disposed = true;
        geometry.disconnect();
        observer.disconnect();
        renderer?.dispose();
        muscle?.dispose();
      },
    };
  }
  S.TiltScene = Object.freeze({ create });
})(globalThis.HWMStudio);
