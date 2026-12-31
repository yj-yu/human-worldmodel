/* The track, shadow, joint centers and sampled path share one 3D camera. */
(function (S) {
  'use strict';
  const R = S.JointPowerRig,
    V = S.EffortViewport,
    H = S.CooldownGear,
    A = S.JointPowerPlot;
  const pair = (cam, p) =>
    cam
      .project(p)
      .slice(0, 2)
      .map((x) => x.toFixed(2))
      .join(' ');
  function floor(node, cam, y) {
    const point = (x, z) => pair(cam, [x, y, z]);
    const paths = [];
    for (let j = -16; j <= 16; j++) {
      const t = j * 0.18;
      paths.push('M' + point(t, -2.9) + 'L' + point(t, 2.9), 'M' + point(-2.9, t) + 'L' + point(2.9, t));
    }
    const shadow = Array.from({ length: 10 }, (_, j) => {
      const r = 1 - j * 0.056;
      return `<path d="${Array.from({ length: 53 }, (_, k) => {
        const t = (2 * Math.PI * k) / 52;
        return (k ? 'L' : 'M') + point(0.66 * r * Math.cos(t), 1.51 * r * Math.sin(t));
      }).join('')}Z" fill="#030e18" opacity=".098"/>`;
    });
    node.setAttribute('viewBox', `0 0 ${cam.width} ${cam.height}`);
    node.innerHTML = `<defs><radialGradient id="jp-floor-fade" cx="50%" cy="50%" r="50%"><stop stop-color="#bbe4ff" stop-opacity=".3"/><stop offset="1" stop-color="#87b7dc" stop-opacity="0"/></radialGradient></defs>
    <path d="${paths.join('')}" stroke="url(#jp-floor-fade)" fill="none" stroke-width=".7"/>${shadow.join('')}`;
  }
  function trajectory(cam, line, phase) {
    const projected = line.map((v) => pair(cam, v.p));
    const path = [`<path stroke="#04121f" stroke-width="4" opacity=".48" d="M${projected.join('L')}"/>`];
    for (let i = 1; i < projected.length; i++) {
      const x = (line[i - 1].value + line[i].value) / 2;
      const age = (phase - 2 * i + 100) % 100;
      path.push(
        `<path stroke="${A.tone(x)}" stroke-linecap="round" stroke-width="${(1.1 + Math.min(2.6, Math.abs(x))).toFixed(2)}" d="M${projected[i - 1]}L${projected[i]}" opacity="${(0.38 + 0.57 * Math.max(0, 1 - age / 40)).toFixed(3)}"/>`,
      );
    }
    return path.join('');
  }
  function ring(cam, pos, value, selected) {
    const [x, y] = cam.project(pos);
    const r = (selected ? 13 : 9) + Math.min(10, Math.abs(value) * 3.3);
    const color = A.tone(value),
      sweep = Math.min(1, Math.abs(value) / 4) * 100;
    return `<g transform="translate(${x} ${y})">
      <circle r="${r + 7}" fill="${color}" opacity="${selected ? 0.13 : 0.06}"/>
      <circle r="${r}" stroke="#10202e" stroke-width="4.6" opacity=".6"/>
      <circle r="${r}" stroke="${color}" stroke-width="1.2" opacity=".61"/>
      <circle r="${r}" stroke="${color}" stroke-width="${selected ? 3.5 : 2.8}" stroke-linecap="round" pathLength="100" stroke-dasharray="${sweep.toFixed(2)} 101" transform="rotate(-90) scale(1 ${value < 0 ? -1 : 1})"/>
      ${selected ? `<path stroke="${color}" stroke-width="1.3" d="M0 ${-r - 6}v5 M0 ${r + 6}v-5 M${-r - 6} 0h5 M${r + 6} 0h-5"/>` : ''}
    </g>`;
  }
  function create(root, signal, software, redraw, choose, names) {
    const q = (k) => root.querySelector('#ys-' + k);
    const node = q('stage'),
      host = q('mesh'),
      ground = q('floor'),
      edge = q('split-line');
    const ctl = V.create(root, signal, redraw, choose, R.modes, R.start, 3);
    let viewer, previous, last;
    function draw({ run, joint, phase, layer, split, cycles, trail, m: mass, values }, quick) {
      const { view, dragging, guideLines } = ctl,
        { mode } = view;
      const w = node.clientWidth,
        h = node.clientHeight;
      if (signal.aborted || w < 24 || h < 24 || !node.isConnected) return;
      const reduced = quick || dragging;
      const d = R.frame(run, phase, { layer, split, cycles, detail: !reduced });
      viewer ??= S.Body.create(host, {
        software,
        studio: true,
        thorax: true,
        rig: H.rig,
        pixels: 1580000,
        motionPixels: 225000,
        fallback: () => {
          last = null;
          redraw();
        },
      });
      // Unit, chart, study and model changes can update just the overlay.
      const stamp = [
        w,
        h,
        devicePixelRatio,
        view.zoom,
        view.yaw,
        view.pitch,
        mode,
        layer,
        split,
        reduced,
        run.speed,
        run.degrees,
        run.seconds,
        phase,
        cycles,
      ].join('/');
      const cam = last?.stamp === stamp ? last.cam : viewer.draw(R.camera(view, w, h, d), d.state, reduced);
      if (!cam) return;
      last = { stamp, cam };
      const info = viewer.info(),
        detail = R.centers.includes(mode);
      const attrs = {
        backend: info.surfaceBackend,
        triangles: info.triangleCount,
        mode,
        layer,
        detail: !reduced,
        props: d.pose.props.indices.length / 3,
        phase: phase.toFixed(4),
        slope: run.degrees,
        speed: run.speed,
        contact: d.pose.markers[0].stance,
      };
      for (const [k, v] of Object.entries(attrs))
        if (node.dataset[k] !== String(v)) node.dataset[k] = String(v);
      if (info.shaderErrors?.length) node.dataset.error = 'shader';
      const key = [mode, w, h, view.yaw, view.pitch, view.zoom, d.pose.ground].join('/');
      ground.toggleAttribute('hidden', detail);
      if (!detail && key !== previous) {
        floor(ground, cam, d.pose.ground);
        previous = key;
      }
      edge.hidden = layer !== 'split';
      if (!edge.hidden) edge.style.left = 100 * split + '%';
      const paths = [];
      if (trail && !detail) paths.push(trajectory(cam, R.trail(run)[joint], phase));
      if (ctl.tags)
        for (let j = 0; j < 3; j++) {
          if (detail && joint !== j) continue;
          paths.push(ring(cam, d.centers[j], values[j].power / mass, j === joint));
        }
      const offsets = mode === 'legs' ? [0.26, 0.59, 0.82] : [0.39, 0.626, 0.787];
      const rows = d.centers.map((p, j) => {
        if (detail && joint !== j) return null;
        const val = values[j].power;
        const label = A.sign(val, mass === 1 ? 2 : 1) + (mass === 1 ? ' W/kg' : ' W');
        const pin = ctl.pins[j];
        pin.dataset.active = String(j === joint);
        return [p, names[j], label, R.centers[j], A.tone(val / mass), detail ? 0.32 : offsets[j]];
      });
      guideLines(cam, rows, paths);
    }
    signal.addEventListener('abort', () => viewer?.dispose(), { once: true });
    return {
      draw,
      reset: ctl.reset,
      get mode() {
        return ctl.view.mode;
      },
    };
  }
  S.JointPowerScene = Object.freeze({ create });
})(globalThis.HWMStudio);
