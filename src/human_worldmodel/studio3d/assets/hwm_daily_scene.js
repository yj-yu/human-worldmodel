/* The selected current estimate drives the body. A future forecast, a
 * reference label and a change probability never select a pose here. */
(function (S) {
  'use strict';
  const R = S.DailyRig,
    V = S.EffortViewport,
    B = S.Body;
  const tones = ['#65f2da', '#ffc682'];
  function grid(node, cam, kind) {
    node.setAttribute('viewBox', '0 0 ' + cam.width + ' ' + cam.height);
    const at = (x, z) =>
      cam
        .project([x, 0, z])
        .slice(0, 2)
        .map((x) => x.toFixed(1))
        .join(' ');
    const lines = [];
    for (let i = -12; i <= 12; i++) {
      const d = i * 0.19;
      lines.push('M' + at(d, 2.4) + 'L' + at(d, -2.4), 'M' + at(-2.4, d) + 'L' + at(2.4, d));
    }
    const ring = (r) =>
      Array.from({ length: 121 }, (_, i) => {
        const a = (i * Math.PI) / 60;
        return (i ? 'L' : 'M') + at(r * Math.cos(a), r * Math.sin(a));
      }).join('');
    node.innerHTML = `<g fill="none" stroke="#96cce8" stroke-width=".8" opacity=".18">
      <path d="${lines.join('')}"/>
      ${['lie', 'up', 'down', 'cycle'].includes(kind) ? '' : `<path stroke-width="2" d="${ring(0.766)}"/><path stroke-dasharray="2 6" d="${ring(0.804)}"/>`}
    </g>`;
  }
  function create(root, { t }, signal, software, redraw, names) {
    const q = (k) => root.querySelector('#ys-' + k);
    const scene = q('stage'),
      host = q('mesh'),
      floor = q('floor'),
      edge = q('split-line');
    let current = 'walk',
      previous = '',
      viewer = null;
    const ctl = V.create(root, signal, redraw, choose, R.modes, (k) => R.initial(k, current));
    const reset = (k) => ctl.reset(k);
    function choose(mode) {
      const next = mode === ctl.view.mode ? 'body' : mode;
      reset(next);
    }
    const format = (x) => (x >= 10 ? x.toFixed(1) : x.toFixed(3)) + ' g';
    function draw({ kind, from, age, time, layer, split, frame, method }, quick) {
      if (signal.aborted || !scene.isConnected) return;
      const w = scene.clientWidth,
        h = scene.clientHeight;
      if (w < 2 || h < 2) return;
      const { view } = ctl,
        focus = view.mode;
      if (current !== kind) {
        const special = (k) => ['lie', 'sit', 'cycle', 'up', 'down'].includes(k);
        if (!ctl.dragging && (special(current) || special(kind))) {
          const a = R.initial(focus, current),
            b = R.initial(focus, kind);
          // Keep a user orbit across changes. Only move a default camera.
          if (view.yaw === a.yaw && view.pitch === a.pitch) {
            view.yaw = b.yaw;
            view.pitch = b.pitch;
          }
        }
        current = kind;
      }
      const d = R.frame(kind, time, { from, age, layer, split, detail: !quick, focus });
      viewer ??= B.create(host, {
        software,
        studio: true,
        thorax: true,
        rig: R.rig,
        pixels: 1450000,
        motionPixels: 201000,
        fallback: () => redraw(),
      });
      const cam = viewer.draw(R.camera(view, w, h, d), d.state, quick);
      if (!cam) return;
      const info = viewer.info();
      const attrs = {
        backend: info.surfaceBackend,
        triangles: info.triangleCount,
        props: d.pose.props.triangles,
        pose: kind,
        layer,
        mode: focus,
        read: frame.end,
        method,
        quality: quick ? 'preview' : 'full',
      };
      for (const [k, v] of Object.entries(attrs))
        if (scene.dataset[k] !== String(v)) scene.dataset[k] = String(v);
      if (info.shaderErrors?.length) scene.dataset.error = 'shader';
      floor.hidden = focus !== 'body';
      if (focus === 'body') {
        const key = [kind, w, h, view.zoom, view.yaw, view.pitch].join('/');
        if (previous !== key) {
          grid(floor, cam, kind);
          previous = key;
        }
      }
      edge.hidden = layer !== 'split';
      if (!edge.hidden) edge.style.left = split * 100 + '%';
      const offset = kind === 'lie' ? [0.31, 0.66] : [0.34, 0.64];
      const points = R.modes.slice(1).map((k, i) => {
        if (focus !== 'body' && focus !== k) return null;
        return [d.pins[i], names.sites[k], format(frame.signal[i][0]), k, tones[i], offset[i]];
      });
      ctl.guideLines(cam, points);
      ctl.txt(q('badge'), t('현재 추정', 'Now') + ' · ' + frame.end + ' s');
      ctl.txt(q('headline'), names.actions[kind]);
      root
        .querySelectorAll('[data-dy-focus]')
        .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.dyFocus === focus)));
      ctl.txt(
        q('pose-note'),
        focus === 'back' && ['lie', 'sit'].includes(kind)
          ? t('센서 확대 · 가구 숨김', 'Back sensor · furniture hidden')
          : t('참조 동작', 'Reference motion'),
      );
      return cam;
    }
    for (const el of root.querySelectorAll('[data-dy-focus]')) {
      el.addEventListener('click', () => reset(el.dataset.dyFocus), { signal });
    }
    signal.addEventListener(
      'abort',
      () => {
        viewer?.dispose();
        viewer = null;
      },
      { once: true },
    );
    return { draw, reset };
  }
  S.DailyScene = Object.freeze({ create, tones });
})(globalThis.HWMStudio);
