/* Compare a straight section at 15 mm with the same location in a
 * normalized atlas artery. Only the network can drive the atlas. */
(function (S) {
  'use strict';
  const I = S.RenalInlet;
  const initial = (k) =>
    k === 'section'
      ? { yaw: 0.68, pitch: 0.43, opening: 2.72 }
      : { yaw: k === 'renal' ? -0.16 : 0.16, pitch: k === 'renal' ? 0.08 : -0.025, zoom: 1 };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const targets = {
    renal: [[0, 1.12, 0.026], 0.326, 0.272],
    trunk: [[0, 1.222, 0.026], 0.435, 0.548],
    body: [[0, 0.865, 0.004], 0.76, 1.825],
  };
  function camera(mode, view, w, h) {
    const [aim, x, y] = targets[mode],
      scale = Math.min(w / x, h / y) * view.zoom;
    const cam = { ...view, x: 0, y: 0, zoom: scale / Math.min(w / 0.795, h / 1.825) };
    const [u, v] = S.Body.frame(cam, w, h).project(aim);
    cam.x = (w / 2 - u) / scale;
    cam.y = (v - h / 2) / scale;
    return cam;
  }
  // The artery meshes are different specimens from the 1D model.
  // The location is a normalized longitudinal station, in atlas space.
  function marker(mesh, seg) {
    const u = I.position(seg),
      point = [0, 0, 0];
    let total = 0;
    for (let i = 0; i < mesh.arterial; i++) {
      if (mesh.row[i] !== seg.id) continue;
      const d = (mesh.frac[i] - u) / 0.047;
      if (Math.abs(d) > 4) continue;
      const a = Math.exp(-0.5 * d * d);
      for (let j = 0; j < 3; j++) point[j] += mesh.original[i * 3 + j] * a;
      total += a;
    }
    return total ? point.map((v) => v / total) : mesh.locations.get(seg.id).point;
  }
  function create(root, t, signal, software, bladder, visible) {
    const q = (id) => root.querySelector('#rm-' + id);
    const on = (el, evt, fn) => el.addEventListener(evt, fn, { signal });
    const stage = q('stage'),
      host = q('body'),
      solid = q('solid'),
      motion = q('motion'),
      pin = q('pin');
    const lens = S.RenalLens.create(solid, motion);
    let mode = 'section',
      view = initial(mode),
      drag = null,
      active = true,
      closed = false,
      dirty = 0;
    const poses = new Map();
    let renderer,
      state,
      model,
      tints,
      marks,
      lastFrame = '';
    function draw(move = false) {
      const w = stage.clientWidth,
        h = stage.clientHeight;
      if (closed || !active || !state || w < 24 || h < 24 || document.hidden) return;
      const { data, net, side, physical, moving } = state;
      if (mode === 'section') {
        lens.draw(
          view,
          physical ? data.physical : data.prediction,
          physical ? data.physical.diameter : I.fixed.diameter,
          physical,
          !!drag || move,
        );
        return;
      }
      if (!renderer) {
        renderer = S.Body.create(host, {
          cardiac: true,
          tract: true,
          studio: true,
          software,
          pixels: software ? 456000 : 1210000,
          motionPixels: 148000,
          fallback: () => {
            lastFrame = '';
            draw();
          },
        });
      }
      const draft = !!drag || move || moving;
      const frame = [mode, w, h, view.yaw, view.pitch, view.zoom, side, data.ms, draft].join('/');
      if (model === net && frame === lastFrame) return;
      if (model !== net) {
        model = net;
        tints = S.Perfusion.tints(net.beat, 3);
        for (let i = 0; i < 6; i++) tints.rgba[4 * i + 3] = i === 3 ? 0.72 : 0.12;
        marks = I.ids.map((id) => marker(S.PulseMesh.mesh(), net.beat.model.rows[id]));
      }
      const cam = camera(mode, view, w, h);
      tints.levels =
        mode === 'body'
          ? [0.18, 0.034, 0.17, 0.045, 0.056, 0, 0.93, 1]
          : [0.059, 0.019, 0.097, 0.04, 0.045, 0, 0.79, 1];
      const arteries = {
        run: net.beat,
        emphasis: true,
        branches: 'renal',
        hot: I.ids[side],
        tissues: tints,
        phase: data.arterial,
        onset: net.open,
      };
      renderer.draw(
        cam,
        { beat: data.beat, arteries, tractOnly: true, bladder, liveMotion: true, highDetail: !draft },
        draft,
        true,
      );
      lastFrame = frame;
      const [x, y] = S.Body.frame(cam, w, h).project(marks[side]);
      pin.style.left = x.toFixed(2) + 'px';
      pin.style.top = y.toFixed(2) + 'px';
      pin.classList.toggle('rm-west', x < w / 2);
      pin.textContent = side ? t('왼 신동맥', 'L renal') : t('오른 신동맥', 'R renal');
    }
    function reset(saved = false) {
      view = saved === true && poses.has(mode) ? poses.get(mode) : initial(mode);
      const cut = mode === 'section';
      const knob = q('angle');
      knob.min = cut ? 40 : 70;
      knob.max = cut ? 179 : 150;
      knob.value = cut ? Math.round((view.opening * 180) / Math.PI) : Math.round(view.zoom * 100);
      q('angle-title').textContent = cut ? t('절개 각도', 'Opening') : t('확대', 'Zoom');
      update();
    }
    function update(move = false) {
      const value = q('angle').valueAsNumber,
        cut = mode === 'section';
      if (cut) view.opening = (value * Math.PI) / 180;
      else view.zoom = value / 100;
      q('angle-value').textContent = value + (cut ? '°' : '%');
      draw(move);
    }
    function switchMode(k) {
      poses.set(mode, view);
      mode = k;
      const cut = k === 'section';
      stage.dataset.layer = k;
      host.hidden = pin.hidden = cut;
      solid.hidden = motion.hidden = !cut;
      reset(true);
    }
    function rotate(x, y) {
      const cut = mode === 'section';
      view.yaw = cut ? clamp(view.yaw + x, -1.27, 1.27) : view.yaw + x;
      view.pitch = clamp(view.pitch + y, cut ? -0.87 : -1.49, cut ? 1.26 : 1.49);
    }
    function draft() {
      if (!dirty)
        dirty = requestAnimationFrame(() => {
          dirty = 0;
          draw(true);
        });
    }
    function settle() {
      cancelAnimationFrame(dirty);
      dirty = 0;
      draw();
    }
    on(stage, 'pointerdown', (e) => {
      if (drag || e.button !== 0) return;
      stage.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    on(stage, 'pointermove', (e) => {
      if (e.pointerId !== drag?.id) return;
      rotate((e.clientX - drag.x) * 0.009, (e.clientY - drag.y) * 0.009);
      drag.x = e.clientX;
      drag.y = e.clientY;
      draft();
    });
    on(stage, 'lostpointercapture', (e) => {
      if (e.pointerId === drag?.id) {
        drag = null;
        settle();
      }
    });
    on(stage, 'keydown', (e) => {
      const d = { ArrowLeft: [-0.13, 0], ArrowRight: [0.13, 0], ArrowUp: [0, -0.13], ArrowDown: [0, 0.13] }[
        e.key
      ];
      if (!d && e.key !== 'Home') return;
      e.stopPropagation();
      e.preventDefault();
      if (d) {
        rotate(...d);
        draw();
      } else reset();
    });
    on(q('angle'), 'input', () => update(true));
    on(q('angle'), 'change', settle);
    on(q('home'), 'click', reset);
    const size = new ResizeObserver(() => draw());
    const observer = new IntersectionObserver(([e]) => {
      active = e.isIntersecting;
      if (active) draw();
      visible(active);
    });
    size.observe(stage);
    observer.observe(stage);
    return {
      switchMode,
      show(data, net, side, physical, moving) {
        state = { data, net, side, physical, moving };
        draw();
      },
      dispose() {
        closed = true;
        cancelAnimationFrame(dirty);
        observer.disconnect();
        size.disconnect();
        lens.dispose();
        renderer?.dispose();
      },
    };
  }
  S.RenalMRIScene = Object.freeze({ create, camera, marker });
})(globalThis.HWMStudio);
