/* Posed scanner cues. CeTI B6 is a population template, time-normalised
 * to the MSC pacing interval. Foot and tongue excursions are illustrations. */
(function (S) {
  'use strict';
  const step = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  const handFrames = () => S.HandSignals.load('B6');
  function handAngles(phase) {
    const m = handFrames(),
      r = m.sample(phase * m.end),
      initial = m.knots[0].mean,
      final = m.knots.at(-1).mean;
    // The average final posture is still partly closed. Blend the small
    // remainder back to the initial posture before another cycle starts.
    const blend = step((phase - 0.75) / 0.25);
    const mean = r.mean.map((v, i) => v - blend * (final[i] - initial[i]));
    return m.target({ mean }, {});
  }
  const family = (c) => (c === 5 ? 'tongue' : c > 2 ? 'foot' : 'hand');
  const mirror = (c) => c === 1 || c === 4;
  const presets = {
    hand: { center: [0.013, 0.844, 0.016], size: 0.263, yaw: 0.53, pitch: -0.135 },
    foot: { center: [0.094, 0.054, 0.043], size: 0.298, yaw: -0.76, pitch: -0.84 },
    tongue: { center: [-0.003, 1.529, 0.058], size: 0.128, yaw: 1.29, pitch: -0.22 },
  };
  function oral() {
    const state = { progress: 0, count: 1, gap: 15, lateral: 0, transfer: 0, transit: 0, contact: 0 };
    const { layer } = S.MouthMesh.frame(state);
    const bones = new Float32Array(8 * (S.MotionJaw.jaw + 1));
    for (let i = 3; i < bones.length; i += 8) bones[i] = 1;
    S.MotionJaw.pose(bones, state);
    const posed = S.GaitRig.deform(layer, { bones, activity: false, signal: [] }, 0, 0, layer.weights);
    const source = posed.vertices.slice(),
      vertices = source.slice(),
      moving = [];
    const f = layer.indices,
      sets = { skin: [], deep: [], bone: [] };
    for (let i = 0; i < source.length; i += 12)
      if ((source[i + 10] & 4095) === 872 && source[i + 8] === 4) moving.push(i);
    if (!moving.length) throw Error('Missing tongue mesh');
    for (let i = 0; i < f.length; i += 3) {
      const j = f[i] * 12,
        id = source[j + 10] & 4095;
      if (id === 4095) continue; // remove every bolus and food marker
      const x = source[j],
        y = source[j + 1],
        z = source[j + 2];
      if (y < 1.41 || y > 1.65 || z < -0.05 || x < -0.1) continue;
      const keys =
        id === 872 && source[j + 8] === 4
          ? ['skin', 'deep', 'bone']
          : S.MotionJaw.upper(id) || S.MotionJaw.lower(id)
            ? ['skin', 'deep']
            : ['skin'];
      for (const k of keys) sets[k].push(f[i], f[i + 1], f[i + 2]);
    }
    const modes = {};
    for (const [name, faces] of Object.entries(sets))
      modes[name] = {
        vertices,
        indices: new Uint32Array(faces),
        count: source.length / 12,
        triangles: faces.length / 3,
      };
    return function (phase, mode) {
      const lift = 7 * Math.sin(Math.PI * phase) ** 2,
        roll = 2.1 * Math.sin(2 * Math.PI * phase);
      for (const j of moving) {
        const part = (source[j + 2] - 0.034) / 0.048,
          amount = step(part);
        vertices[j] = source[j] + 0.001 * roll * amount;
        vertices[j + 1] = source[j + 1] + 0.001 * lift * amount;
        // Inverse transpose of the moving tip's local shear.
        const d = part > 0 && part < 1 ? (6 * part * (1 - part)) / 48 : 0;
        const x = source[j + 3],
          y = source[j + 4],
          z = source[j + 5] - d * (roll * x + lift * y),
          length = Math.hypot(x, y, z) || 1;
        vertices[j + 3] = x / length;
        vertices[j + 4] = y / length;
        vertices[j + 5] = z / length;
      }
      return { layer: modes[mode] ?? modes.skin, plane: [0, 0, 0, 1], proximal: 0 };
    };
  }
  function prepare() {
    let foot,
      mouth,
      revision = 0;
    return function sample(code, phase, mode) {
      const kind = family(code);
      if (
        !['skin', 'deep', 'bone', 'blood'].includes(mode) ||
        !Number.isFinite(phase) ||
        phase < 0 ||
        phase > 1 ||
        !Number.isInteger(code) ||
        code < 1 ||
        code > 5
      )
        throw Error('Invalid motor illustration');
      let part;
      if (kind === 'hand') {
        const angles = handAngles(phase);
        part = { ...S.HandMesh.mesh().frame(angles, mode), proximal: 0.958 };
      } else if (kind === 'foot') {
        foot ??= S.MotorFoot.model();
        part = foot.frame(Math.sin(Math.PI * phase) ** 2, mode);
      } else {
        mouth ??= oral();
        part = mouth(phase, mode);
      }
      return { ...part, revision: ++revision };
    };
  }
  function reset(view, code) {
    const { yaw, pitch } = presets[family(code)];
    Object.assign(view, { yaw, pitch, panX: 0, panY: 0, zoom: 1 });
  }
  function lens(w, h, state, code, mode) {
    const { center, size, yaw } = presets[family(code)];
    // Reserve space for the clock and layer switches without changing
    // magnification as the hand flexes.
    const fit = Math.min(w, h) / (code === 5 && mode === 'bone' ? 0.084 : size);
    const scale = state.zoom * (code < 3 ? Math.min(fit, Math.max(110, h - 113) / 0.268) : fit);
    const y = mirror(code) ? 2 * yaw - state.yaw : state.yaw;
    const v = { yaw: y, pitch: state.pitch, zoom: scale / Math.min(w / 0.795, h / 1.825), x: 0, y: 0 };
    const [a, b] = S.Body.frame(v, w, h).project(center);
    v.x = ((0.5 + (mirror(code) ? -1 : 1) * state.panX) * w - a) / scale;
    v.y = (b - (0.5 + state.panY) * h) / scale;
    return v;
  }
  function create(node) {
    const sample = prepare();
    let signature, key, part, renderer;
    const mounted = () => {
      if (!renderer) {
        renderer = S.Body.create(node, { partOnly: true, pixels: 735000, motionPixels: 130000 });
        node.dataset.renderer = renderer.info().backend;
      }
      return renderer;
    };
    function draw(camera, code, phase, mode, fast) {
      const w = node.clientWidth,
        h = node.clientHeight;
      if (!w || !h) return;
      const slot = fast ? Math.round(phase * 30) / 30 : phase;
      const geometry = [code, slot, mode].join('/');
      const next = [
        geometry,
        w,
        h,
        fast,
        camera.yaw,
        camera.pitch,
        camera.zoom,
        camera.panX,
        camera.panY,
      ].join('/');
      if (next === signature) return;
      if (geometry !== key) {
        part = sample(code, slot, mode);
        node.style.transform = mirror(code) ? 'scaleX(-1)' : '';
        node.dataset.side = code === 5 ? 'midline' : code % 2 ? 'left' : 'right';
        node.dataset.phase = slot.toFixed(3);
        node.dataset.mode = mode;
        key = geometry;
      }
      mounted().draw(lens(w, h, camera, code, mode), { hand: part }, fast);
      signature = next;
    }
    function pick(code, u, v) {
      return renderer?.pick((mirror(code) ? 1 - u : u) * node.clientWidth, v * node.clientHeight);
    }
    return { draw, pick, dispose: () => renderer?.dispose() };
  }
  S.MotorEffector = Object.freeze({ create, prepare, reset, lens, family, mirror, handAngles });
})(globalThis.HWMStudio);
