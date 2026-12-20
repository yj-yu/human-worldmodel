/* The trail follows the model's wrist joint in the same camera as the
 * skin. Raw marker observations and forecasts belong to the chart. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    B = S.Body,
    R = S.ReachRig;
  const clamp = (a, l, h) => Math.max(l, Math.min(h, a));
  function camera(yaw, pitch, w, h, power = 1, thumb = false) {
    const view = { ...B.initialView(), yaw, pitch };
    const at = thumb ? [-0.093, 1.071, 0.043] : [-0.05, 0.987, 0.074];
    const frame = B.frame(view, w, h),
      [x, y] = frame.project(at);
    view.x = (w / 2 - x) / frame.scale;
    view.y = (y - h / 2) / frame.scale;
    view.zoom = (Math.min(w / 0.883, h / 0.865) / frame.scale) * power;
    return view;
  }
  function thumbnail(host, size) {
    const scene = B.create(host, { rig: R });
    scene.draw(camera(0.82, -0.16, size, size, 1.46, true), {
      pose: R.frame('glass', 0.425, { room: false }),
      levels: B.presets.state,
    });
    return scene;
  }
  function create(outer) {
    const el = outer.querySelector('#ar-model'),
      overlay = outer.querySelector('#ar-lines');
    const scene = B.create(el, { rig: R, pixels: 820000, motionPixels: 170000 });
    let yaw = 1.13,
      pitch = -0.19,
      power = 1,
      disposed = false,
      drag = null,
      hi = 0,
      last,
      raf = 0;
    const modes = ['surface', 'state', 'muscle', 'skeleton'];
    function draw(frame, fast = false) {
      if (disposed) return;
      last = frame;
      const w = el.clientWidth,
        h = el.clientHeight;
      if (!frame || !w || !h) return;
      const { pose, trace, points, layer } = frame;
      const f = scene.draw(
        camera(yaw, pitch, w, h, power),
        {
          pose,
          levels: B.presets[modes[layer]],
          reveal: layer === 1,
        },
        fast || !!drag,
      );
      overlay.hidden = !trace;
      overlay.style.display = trace ? 'block' : 'none';
      if (!trace || !f) return;
      overlay.setAttribute('viewBox', `0 0 ${w} ${h}`);
      const xy = (p) =>
        f
          .project(p)
          .slice(0, 2)
          .map((v) => v.toFixed(1))
          .join(',');
      const wrist = xy(pose.arm.wrist),
        elbow = xy(pose.arm.elbow);
      let path = '';
      for (const pt of points) path += (path ? 'L' : 'M') + xy(pt);
      path += (path ? 'L' : 'M') + wrist;
      overlay.querySelectorAll('path').forEach((p) => p.setAttribute('d', path));
      overlay.querySelector('.ar-wrist').setAttribute('transform', 'translate(' + wrist + ')');
      overlay.querySelector('.ar-elbow').setAttribute('transform', 'translate(' + elbow + ')');
    }
    function request() {
      if (raf || disposed) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        draw(last, true);
        clearTimeout(hi);
        hi = setTimeout(() => draw(last), 155);
      });
    }
    function orbit(dx, dy) {
      yaw += dx;
      pitch = clamp(pitch + dy, -1.25, 1.25);
      request();
    }
    function zoom(ratio) {
      power = clamp(power * ratio, 0.56, 3.8);
      request();
    }
    function reset() {
      yaw = 1.13;
      pitch = -0.19;
      power = 1;
      request();
    }
    el.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== drag?.id) return;
      orbit((drag.x - e.clientX) * 0.009, (drag.y - e.clientY) * 0.009);
      drag.x = e.clientX;
      drag.y = e.clientY;
    });
    el.addEventListener('lostpointercapture', (e) => {
      if (e.pointerId === drag?.id) {
        drag = null;
        request();
      }
    });
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        zoom(Math.exp(-0.0017 * e.deltaY));
      },
      { passive: false },
    );
    el.addEventListener('dblclick', reset);
    el.addEventListener('keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      switch (e.key) {
        case 'ArrowUp':
          orbit(0, 0.13);
          break;
        case 'ArrowDown':
          orbit(0, -0.13);
          break;
        case 'ArrowLeft':
          orbit(0.14, 0);
          break;
        case 'ArrowRight':
          orbit(-0.14, 0);
          break;
        case '+':
        case '=':
          zoom(1.19);
          break;
        case '-':
          zoom(0.84);
          break;
        case '0':
          reset();
          break;
        default:
          return;
      }
      e.preventDefault();
      e.stopPropagation();
    });
    const observer = new ResizeObserver(request);
    observer.observe(el);
    return {
      draw,
      reset,
      zoom,
      dispose() {
        disposed = true;
        clearTimeout(hi);
        cancelAnimationFrame(raf);
        observer.disconnect();
        scene.dispose();
        last = null;
      },
    };
  }
  S.ReachScene = Object.freeze({ create, thumbnail, camera });
})(globalThis);
