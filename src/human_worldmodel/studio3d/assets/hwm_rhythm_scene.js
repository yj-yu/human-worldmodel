/* Two coordinated cameras. The chest attachment follows the torso bone.
 * The depth input drives the independent lobar deformation in millilitres. */
(function (S) {
  'use strict';
  const B = S.Body,
    clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const lungView = () => ({ yaw: 0.21, pitch: 0.035, zoom: 1.045 });
  const bodyView = () => ({ yaw: -0.15, pitch: -0.042 });
  function create(root, t, signal, redraw) {
    const $ = (id) => root.querySelector('#rh-' + id);
    const body = $('body'),
      lung = $('lung'),
      floor = $('ground'),
      canvas = floor.getContext('2d');
    const bridge = root.querySelector('.rh-bridge');
    const scaler = root.querySelector('.rh-ruler i');
    const labels = S.RhythmView.lobes(t);
    let mesh,
      detail,
      disposed = false,
      selected = -1,
      picked = null,
      drag = null;
    let camera = lungView(),
      angle = bodyView(),
      split = false,
      refining = false;
    const on = (node, k, f) => node.addEventListener(k, f, { signal });
    function reset() {
      angle = bodyView();
      camera = lungView();
      picked = null;
      selected = -1;
    }
    function orbit(node, isLung) {
      function rotate(y, p) {
        const v = isLung ? camera : angle;
        v.yaw = y;
        v.pitch = clamp(p, isLung ? -1.36 : -0.68, isLung ? 1.36 : 0.78);
        redraw();
      }
      on(node, 'pointerdown', (e) => {
        if (drag || e.button !== 0) return;
        node.setPointerCapture(e.pointerId);
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, view: { ...(isLung ? camera : angle) } };
      });
      on(node, 'pointermove', (e) => {
        if (drag?.id !== e.pointerId) return;
        const x = e.clientX - drag.x,
          y = e.clientY - drag.y;
        if (Math.hypot(x, y) > 4) drag.moved = true;
        if (drag.moved) rotate(drag.view.yaw + 0.01 * x, drag.view.pitch + 0.006 * y);
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
        on(node, type, (e) => {
          if (drag?.id !== e.pointerId) return;
          if (!drag.moved && e.type === 'pointerup') {
            if (isLung) {
              const id = detail.pick(e);
              selected = id < 0 || id >= 5 || selected === id ? -1 : id;
              picked = null;
            } else {
              const r = node.getBoundingClientRect(),
                target = mesh.pick(e.clientX - r.left, e.clientY - r.top);
              picked = picked?.id === target?.id ? null : target;
              selected = -1;
            }
          }
          drag = null;
          redraw();
        });
      on(node, 'keydown', (e) => {
        const v = isLung ? camera : angle;
        const dirs = { ArrowLeft: [-0.22, 0], ArrowRight: [0.22, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] };
        if (e.key === 'Home') {
          reset();
          redraw();
        } else if (Object.hasOwn(dirs, e.key)) {
          const [yaw, pitch] = dirs[e.key];
          rotate(v.yaw + yaw, v.pitch + pitch);
        } else return;
        e.stopPropagation();
        e.preventDefault();
      });
    }
    orbit(body, false);
    orbit(lung, true);
    on($('layer'), 'change', () => {
      picked = null;
      redraw();
    });
    on($('surface'), 'change', () => {
      selected = -1;
      if (['tree', 'blood'].includes($('surface').value)) split = false;
      redraw();
    });
    function set(k) {
      if (k === 'home') reset();
      else if (k === 'in' || k === 'out')
        camera.zoom = clamp(camera.zoom * (k === 'out' ? 1 / 1.19 : 1.19), 0.66, 2.65);
      else if (k === 'split') {
        split = !split;
        if (split && ['tree', 'blood'].includes($('surface').value)) $('surface').value = 'lobe';
      } else return false;
      redraw();
      return true;
    }
    function drawFloor(frame, pose, moving) {
      if (!canvas) return;
      const dpr = moving ? 1.3 : 2;
      const w = frame.width,
        h = frame.height;
      if (floor.width !== Math.round(w * dpr) || floor.height !== Math.round(h * dpr)) {
        floor.width = Math.round(w * dpr);
        floor.height = Math.round(h * dpr);
      }
      canvas.save();
      canvas.setTransform(dpr, 0, 0, dpr, 0, 0);
      canvas.clearRect(0, 0, w, h);
      S.Footing.panel(canvas, frame, pose);
      canvas.restore();
    }
    function connect(frame, pose, w, h) {
      const v = S.ReachRig.point(pose.bones.subarray(8, 16), [0.05, 1.34, 0.066]);
      const [x, py] = frame.project(v);
      const offset = body.parentElement.offsetTop;
      const y = py + offset;
      const end =
          w +
          Math.max(
            15,
            (lung.clientWidth - Math.min(lung.clientWidth * 0.83, window.innerHeight * 0.41) * 0.9) / 2,
          ),
        top = offset + h * 0.27;
      const [line, start, stop] = bridge.children;
      line.setAttribute('d', `M${x} ${y} H${w * 0.82} L${w * 0.82 + Math.abs(top - y)} ${top} H${end}`);
      for (const [circle, cx, cy] of [
        [start, x, y],
        [stop, end, top],
      ]) {
        circle.setAttribute('cx', cx);
        circle.setAttribute('cy', cy);
      }
    }
    let bodyFrame = '',
      lungFrame = '';
    function draw(walk, s, moving) {
      const w = body.clientWidth,
        h = body.clientHeight;
      if (disposed || !w || !h) return;
      moving = moving || !!drag;
      mesh ??= B.create(body, { rig: S.ReachRig, pixels: 695000, motionPixels: 113000 });
      detail ??= S.LungRender.create(
        lung,
        () => {
          lungFrame = '';
          redraw();
        },
        mesh.info().software ? { motionPixels: 180000, softwareMotion: true } : {},
      );
      // A camera or lobe pick on one side does not invalidate the other
      // framebuffer. High-detail stills can be expensive on software GL.
      const nextBody = [
        w,
        h,
        angle.yaw,
        angle.pitch,
        walk.speed,
        s.gait,
        s.beat,
        s.bodyBreath,
        s.depth,
        $('layer').value,
        picked?.id,
        moving,
        window.devicePixelRatio,
      ].join('/');
      if (nextBody !== bodyFrame) {
        bodyFrame = nextBody;
        const view = S.WorldSequence.camera([{ row: { move: { kind: 'walk' } } }], w, h, 0);
        view.yaw += angle.yaw;
        view.pitch += angle.pitch;
        const pose = S.ReachRig.walk(S.WorldStride.makePose(walk.item, s.gait));
        const frame = B.frame(view, w, h);
        drawFloor(frame, pose, moving);
        connect(frame, pose, w, h);
        mesh.draw(
          view,
          {
            pose,
            levels: B.presets[$('layer').value],
            beat: s.beat,
            breath: s.bodyBreath,
            tidal: s.depth,
            part: picked?.id ?? 0,
          },
          moving,
        );
      }
      const key = $('surface').value,
        tree = key === 'tree',
        blood = key === 'blood';
      const maxDepth = Math.min(S.Lung.LIMIT, Math.max(1350, Math.ceil(walk.ceiling / 100) * 100));
      const volume = Math.min(S.Lung.LIMIT, s.depth) * s.fill;
      const mapLimit = Math.max(2, Math.ceil(maxDepth / 320)) / 10;
      const nextLung = [
        lung.clientWidth,
        lung.clientHeight,
        key,
        maxDepth,
        volume,
        split,
        selected,
        camera.yaw,
        camera.pitch,
        camera.zoom,
        moving,
        window.devicePixelRatio,
      ].join('/');
      if (nextLung !== lungFrame) {
        lungFrame = nextLung;
        const result = detail.draw(
          [
            {
              maxDepth,
              volume,
              selected,
              mode: 'free',
              split,
              map: key === 'strain' ? 2 : key === 'lobe' ? 1 : 0,
              mapLimit,
              opacity: tree ? 0.13 : blood ? 0.1 : 0.955,
              airway: !split && !blood,
              vessels: !split && !tree,
            },
          ],
          camera,
          348 + maxDepth * 0.041 + (split ? 78 : 0),
          moving,
        );
        if (result) scaler.style.width = 50 * result.ppm + 'px';
      }
      if (!moving && !refining && detail.canRefine()) {
        refining = true;
        detail.refine().catch(() => {
          /* Motion geometry remains available. */
        });
      }
      $('map').hidden = key !== 'strain';
      if (key === 'strain') $('map').lastElementChild.textContent = '0 – ' + Math.round(mapLimit * 100) + '%+';
      root.querySelector('[data-rh="split"]').setAttribute('aria-pressed', String(split));
      const desc = picked
        ? t(picked.ko || picked.name, picked.name)
        : selected >= 0
          ? labels[selected] + '  ·  ' + Math.round(detail.calibration('free').shares[selected] * volume) + ' mL'
          : '';
      $('picked').textContent = desc;
      $('picked').hidden = !desc;
      body.dataset.phase = s.gait.toFixed(3);
      lung.dataset.volume = volume.toFixed(4);
      lung.dataset.phase = s.phi.toFixed(6);
    }
    function dispose() {
      disposed = true;
      mesh?.dispose();
      detail?.dispose();
    }
    return { draw, dispose, set };
  }
  S.RhythmScene = Object.freeze({ create });
})(globalThis.HWMStudio);
