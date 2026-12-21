/* Two target visits viewed through the same anatomical camera.
 * The drawn portal and arterial markers locate pathways. They are
 * visual guides, not samples, particle counts or vascular velocities. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    B = S.Body,
    P = S.PathwayMesh,
    C = S.PathwayStage;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  function home() {
    return { ...C.origin(), yaw: -0.22, pitch: 0.065, zoom: 1.08, dy: -0.025 };
  }
  function path(f, points) {
    return points
      .map((v, i) => {
        const [x, y] = f.project(v);
        return (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2);
      })
      .join('');
  }
  function create(node, on) {
    const el = node.querySelector('#gtp-surface'),
      clip = node.querySelector('#gtp-organs'),
      svg = node.querySelector('#gtp-traces');
    const { studyLayers, routes } = P.build();
    const renderer = B.create(clip, { studyLayers, pixels: 700000, motionPixels: 176000 });
    let pos = home(),
      frame,
      drag = null,
      renderId = 0,
      vascular = false,
      closed = false,
      targets,
      metric,
      minute = 0;
    function guides() {
      if (!frame) return;
      const { width: w, height: h } = frame;
      svg.setAttribute('viewBox', `0 0 ${w * 2} ${h}`);
      const arterial = path(frame, routes.aorta),
        appearance = path(frame, routes.portal);
      const direction = (p, kind) => `<g data-guide="${kind}">
       <path d="${p}" stroke="#0b2233" stroke-width="5.5" opacity=".68"/>
       <path d="${p}" stroke="currentColor" opacity=".83" data-width=""/>
       <path d="${p}" stroke="#fff" stroke-width="1.7" stroke-dasharray="2 16" class="gtp-particles"/>
      </g>`;
      // Clip the two guides to their camera halves as the user zooms.
      svg.innerHTML = [0, 1]
        .map(
          (i) => `<svg x="${i * w}" y="0" width="${w}" height="${h}" overflow="hidden">
       <g fill="none" stroke-linecap="round" stroke-linejoin="round">
        ${direction(arterial, 'glucose')}${direction(appearance, 'rate')}
       </g></svg>`,
        )
        .join('');
      paint();
    }
    function paint() {
      if (!targets || !frame) return;
      for (const [i, g] of svg.querySelectorAll('svg').entries()) {
        const { current } = targets[i];
        for (const route of g.querySelectorAll('[data-guide]')) {
          const key = route.dataset.guide,
            active = key === (metric === 'glucose' ? 'glucose' : 'rate');
          const value = current[key][minute];
          route.style.color = key === 'rate' ? '#75ffe2' : '#ffa599';
          route.style.opacity = active ? 1 : 0.35;
          const relative = clamp(Math.abs(value) / (key === 'rate' ? 0.76 : 110), 0, 1);
          route.querySelector('[data-width]').setAttribute('stroke-width', (1 + 3.2 * relative).toFixed(2));
          route.querySelector('.gtp-particles').style.opacity = key === 'rate' && value < 0.00001 ? 0 : 0.94;
        }
      }
    }
    function render() {
      renderId = 0;
      if (closed || !clip.clientWidth || !clip.clientHeight) return;
      const view = C.camera(pos, clip.clientWidth / 2, clip.clientHeight, 0, false);
      // Keep static tissue appearance identical between histories.
      // Only the overlay varies with the modelled systemic quantities.
      const levels = vascular
        ? [0.07, 0.105, 0.13, 0.28, 0.28, 0, 0, 1]
        : [0.145, 0.71, 0.85, 0.54, 0.92, 0, 0, 1];
      frame = renderer.draw(view, { levels, reveal: false, reference: {} }, !!drag);
      node.querySelector('#gtp-loading')?.remove();
      guides();
    }
    function schedule() {
      if (!closed && !renderId) renderId = requestAnimationFrame(render);
    }
    function move(yaw, pitch) {
      pos.yaw += yaw;
      pos.pitch = clamp(pos.pitch + pitch, -1.15, 1.15);
      schedule();
    }
    function action(k) {
      if (k === 'home') pos = home();
      else if (k === 'vessels') {
        vascular = !vascular;
        node.querySelector('[data-gtp="vessels"]').setAttribute('aria-pressed', String(vascular));
      } else if (k === 'plus' || k === 'minus')
        pos.zoom = clamp(pos.zoom * (k === 'plus' ? 1.21 : 1 / 1.21), 0.72, 2.6);
      else return false;
      schedule();
      return true;
    }
    on(el, 'pointerdown', (e) => {
      if (drag || e.button !== 0 || !e.isPrimary) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
      el.classList.add('is-moving');
    });
    on(el, 'pointermove', (e) => {
      if (drag?.id !== e.pointerId) return;
      move((e.clientX - drag.x) * 0.011, (e.clientY - drag.y) * 0.008);
      drag.x = e.clientX;
      drag.y = e.clientY;
    });
    on(el, 'lostpointercapture', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      el.classList.remove('is-moving');
      schedule();
    });
    on(el, 'keydown', (e) => {
      const jump = { ArrowLeft: [-0.17, 0], ArrowRight: [0.17, 0], ArrowUp: [0, -0.13], ArrowDown: [0, 0.13] };
      if (Object.hasOwn(jump, e.key)) move(...jump[e.key]);
      else if (e.key === 'Home') action('home');
      else if (e.key === '+' || e.key === '=') action('plus');
      else if (e.key === '-') action('minus');
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    const size = new ResizeObserver(schedule);
    size.observe(clip);
    return {
      action,
      set(pair, at, key) {
        targets = pair;
        minute = at;
        metric = key;
        paint();
      },
      dispose() {
        closed = true;
        size.disconnect();
        cancelAnimationFrame(renderId);
        renderer.dispose();
      },
    };
  }
  S.TransferStage = Object.freeze({ create });
})(globalThis);
