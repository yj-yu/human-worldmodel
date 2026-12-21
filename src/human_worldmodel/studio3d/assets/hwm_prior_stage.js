/* A second camera for the previous visit. The right half is the oral
 * route. An individual assay cannot determine local tissue perfusion. */
(function (S) {
  'use strict';
  const A = S.PriorAnatomy,
    B = S.Body;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function outline(f, trace) {
    const xy = trace.points.map((q) => f.project(q));
    const path = xy.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2)).join('');
    const dot = ([x, y], end) =>
      `<circle cx="${x}" cy="${y}" r="${end ? 3 : 5}" fill="${end ? 'currentColor' : '#061724'}" stroke="currentColor" stroke-width="1.5"/>`;
    return `<g data-trace="${trace.name}" style="color:${A.color[trace.name]}">
   <path d="${path}" opacity=".53" stroke="#071825" stroke-width="6"/>
   <path d="${path}" opacity=".34" stroke="currentColor" stroke-width="4"/>
   <path d="${path}" stroke="currentColor" stroke-width="1.8"/>
   <path d="${path}" class="vm-flow" stroke="#fff" stroke-width="2.2" stroke-dasharray="3 17"/>
   ${dot(xy[0], false)}${dot(xy.at(-1), true)}</g>`;
  }
  function create(root, on, select) {
    const el = (k) => root.querySelector('#vm-' + k);
    const host = el('canvas'),
      surface = el('surface'),
      overlay = el('overlay');
    const mesh = A.build();
    const renderer = B.create(host, { studyLayers: mesh.studyLayers, pixels: 925000, motionPixels: 154000 });
    let pose = A.home(),
      view = 0,
      mode = 0,
      id = 0,
      drag = null,
      dead = false,
      reveal = true,
      highlight = 0,
      pan = false;
    function draw() {
      id = 0;
      if (dead || !host.clientWidth || !host.clientHeight) return;
      const halves = view === 0 ? [0, 1] : [view - 1];
      const w = host.clientWidth / halves.length,
        h = host.clientHeight;
      const cameras = halves.map((side) => A.camera(pose, side, w, h));
      const config = (i) => ({ levels: A.opacity(halves[i], mode), reveal: false, part: highlight });
      const snapshot = config(halves.length - 1);
      if (!view) snapshot.reference = { ...config(0), camera: cameras[0] };
      renderer.draw(cameras.at(-1), snapshot, !!drag);
      el('wait')?.remove();
      overlay.setAttribute('viewBox', `0 0 ${host.clientWidth} ${h}`);
      overlay.innerHTML = halves
        .map((side, i) => {
          const f = B.frame(cameras[i], w, h);
          const traces = side ? mesh.traces.slice(1) : mesh.traces.slice(0, 1);
          return `<svg x="${w * i}" width="${w}" height="${h}" overflow="hidden" fill="none" stroke-linejoin="round" stroke-linecap="round">${traces.map((tr) => outline(f, tr)).join('')}</svg>`;
        })
        .join('');
    }
    const schedule = () => {
      if (!id && !dead) id = requestAnimationFrame(draw);
    };
    function active(button, value) {
      root.querySelector('[data-vm="' + button + '"]')?.setAttribute('aria-pressed', String(!!value));
    }
    function update() {
      surface.dataset.view = String(view);
      [0, 1, 2].forEach((i) => {
        active('view' + i, i === view);
        active('mode' + i, i === mode);
      });
      active('pan', pan);
      active('flow', reveal);
      overlay.style.display = reveal ? '' : 'none';
      surface.classList.toggle('vm-panning', pan);
      schedule();
    }
    function reset() {
      pose = A.home();
      highlight = 0;
      pan = false;
      select(null);
    }
    function zoom(factor) {
      pose.zoom = clamp(pose.zoom * factor, 0.67, 3.55);
      schedule();
    }
    function shift(x, y) {
      if (pan) {
        pose.dx = clamp(pose.dx + x, -host.clientWidth * 0.6, host.clientWidth * 0.6);
        pose.dy = clamp(pose.dy + y, -host.clientHeight * 0.7, host.clientHeight * 0.7);
      } else {
        pose.yaw += x * 0.011;
        pose.pitch = clamp(pose.pitch + y * 0.009, -1.28, 1.28);
      }
      schedule();
    }
    function action(key) {
      if (/^view[012]$/u.test(key)) {
        view = Number(key.at(-1));
        reset();
      } else if (/^mode[012]$/u.test(key)) {
        mode = Number(key.at(-1));
      } else if (key === 'home') {
        mode = 0;
        reveal = true;
        reset();
      } else if (key === 'flow') reveal = !reveal;
      else if (key === 'pan') pan = !pan;
      else if (key === 'zoom-in' || key === 'zoom-out') zoom(key === 'zoom-in' ? 1.22 : 1 / 1.22);
      else if (/^site[012]$/u.test(key)) {
        const i = Number(key.at(-1));
        view = i ? 2 : 1;
        reset();
        reveal = true;
        const pos = mesh.traces[i].points;
        pose.site = pos[Math.round((pos.length - 1) * [0.36, 0.79, 0.86][i])];
        pose.zoom = [1.64, 1.55, 2.02][i];
        mode = i === 1 ? 0 : 1;
      } else return false;
      update();
      return true;
    }
    on(surface, 'pointerdown', (e) => {
      if (drag || !e.isPrimary || e.button !== 0) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, distance: 0 };
      surface.setPointerCapture(e.pointerId);
    });
    on(surface, 'pointermove', (e) => {
      if (e.pointerId !== drag?.id) return;
      const x = e.clientX - drag.x,
        y = e.clientY - drag.y;
      drag.distance += Math.hypot(x, y);
      if (drag.distance > 3) shift(x, y);
      drag.x = e.clientX;
      drag.y = e.clientY;
    });
    on(surface, 'pointerup', (e) => {
      if (e.pointerId !== drag?.id || drag.distance > 3) return;
      const box = host.getBoundingClientRect();
      const part = renderer.pick(e.clientX - box.left, e.clientY - box.top);
      highlight = part?.id || 0;
      select(part);
    });
    on(surface, 'lostpointercapture', (e) => {
      if (drag?.id !== e.pointerId) return;
      drag = null;
      schedule();
    });
    on(
      surface,
      'wheel',
      (e) => {
        if (e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        zoom(Math.exp(clamp(-0.0015 * e.deltaY, -0.36, 0.36)));
      },
      { passive: false },
    );
    on(surface, 'keydown', (e) => {
      const keys = { ArrowLeft: [-14, 0], ArrowRight: [14, 0], ArrowUp: [0, -14], ArrowDown: [0, 14] };
      if (Object.hasOwn(keys, e.key)) shift(...keys[e.key]);
      else if (e.key === 'Home') action('home');
      else if (e.key === '+' || e.key === '=') zoom(1.22);
      else if (e.key === '-') zoom(1 / 1.22);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    const resize = new ResizeObserver(schedule);
    resize.observe(host);
    update();
    return {
      action,
      refresh: schedule,
      dispose() {
        dead = true;
        resize.disconnect();
        cancelAnimationFrame(id);
        renderer.dispose();
      },
    };
  }
  S.PriorStage = Object.freeze({ create });
})(globalThis.HWMStudio);
