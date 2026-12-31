/* All projections sample one leg pair, at the same fractional step.
 * Zoom and dissection never change the simulation clock. */
(function (S) {
  'use strict';
  const A = S.GaitRig.skeleton,
    E = S.EffortViewport,
    B = S.Body,
    R = S.StairsRig,
    T = S.StairsStage,
    D = S.StairsKnee;
  const { mix, point } = A;
  const modes = ['body', 'feet', 'knee', 'muscle', 'vessels', 'chest'];
  const detail = (k) => k === 'knee' || k === 'muscle' || k === 'vessels';
  const normal = {
    body: [-1.16, -0.126],
    feet: [-1.22, -0.295],
    knee: [-1.092, -0.036],
    muscle: [-0.52, -0.021],
    vessels: [-2.91, 0.026],
    chest: [-0.32, -0.043],
  };
  const start = (mode) => ({ mode, yaw: normal[mode][0], pitch: normal[mode][1], zoom: 1 });
  const gold = '#ffd58e',
    mint = '#7df7da',
    light = '#edf6fa',
    blue = '#93d6ff',
    red = '#ffa697';
  function center(view, w, h, p) {
    const mid = (p, height, width) => E.centered(view, w, h, p, height, width);
    const chest = point(p.bones.subarray(8, 16), [0, 1.238, 0.016]);
    if (view.mode === 'chest') return mid(chest, 0.639, 0.583);
    if (detail(view.mode)) {
      const knee = p.markers[0].knee;
      if (view.mode === 'muscle') return mid(mix(knee, p.markers[0].hip, 0.151), 0.581, 0.47);
      const width = view.mode === 'vessels' ? 0.276 : 0.263;
      return mid(mix(knee, D.mesh().anchor(3381, p), 0.29), width * 1.08, width);
    }
    const legs = mix(p.markers[0].ankle, p.markers[1].ankle, 0.5);
    if (view.mode === 'feet') {
      return mid(
        [0, 0.5 * (legs[1] + p.root[1]) - 0.19, 0.61 * p.root[2] + 0.39 * legs[2] + 0.021],
        1.035,
        1.31,
      );
    }
    const front = Math.abs(Math.cos(view.yaw));
    const focus = [0, p.root[1] - 0.018, 0.87 * p.root[2] + 0.055];
    return mid(focus, 2.29 + Math.max(0, (402 - h) / 850), 2.05 - 0.58 * front * front);
  }
  function cameraArc(cam, p) {
    const { pivot, curve, from, to } = D.arc(p);
    const xy = (v) =>
      cam
        .project(v)
        .slice(0, 2)
        .map((x) => x.toFixed(2))
        .join(' ');
    const [x, y] = cam.project(pivot);
    return `<g stroke="${gold}" stroke-width="1.6">
   <path d="M${xy(from)}L${xy(pivot)}" opacity=".89" stroke-dasharray="4 4"/>
   <path d="M${xy(pivot)}L${xy(to)}" opacity=".94"/>
   <path d="M${curve.map(xy).join('L')}" stroke-width="3.2" stroke-linecap="round"/>
   <circle cx="${x}" cy="${y}" r="4.5" fill="#163444"/>
   </g>`;
  }
  function anchors(p, t, mode, air, anatomy) {
    const { knee, stance } = p.markers[0];
    const deg = (x) => x.toFixed(1) + '°',
      flex = p.legs[0].flex;
    const joint = [knee, t('오른쪽 무릎', 'Right knee'), deg(flex), 'knee', gold, 0.633];
    if (mode === 'body' || mode === 'chest') {
      // The ventricular wall moves with both the diaphragm and the torso.
      const frame = S.Thorax.frame(air.breath, air.tidal);
      const target = (key) => {
        const part = anatomy.find(key);
        return S.ReachRig.anchor(part, p, S.Thorax.center(part, frame));
      };
      const focus = mode === 'chest';
      const heart = [
        target('FJ2428'),
        t('심박수', 'Heart rate'),
        Math.round(air.hr) + ' bpm',
        focus ? 'body' : 'chest',
        red,
        focus ? 0.63 : 0.313,
      ];
      if (!focus) return [heart, joint];
      return [
        heart,
        [
          target('lung-right-upper'),
          t('호흡', 'Breathing'),
          air.breaths.toFixed(1) + t('회/분', '/min'),
          'body',
          blue,
          0.345,
        ],
      ];
    }
    if (mode === 'feet')
      return [
        [
          p.markers[1].ball,
          t('왼발', 'Left foot'),
          p.legs[1].stance ? t('지지', 'Support') : t('이동', 'Swing'),
          'body',
          mint,
          0.39,
        ],
        [
          p.markers[0].ball,
          t('오른발', 'Right foot'),
          stance ? t('지지', 'Support') : t('이동', 'Swing'),
          'knee',
          gold,
          0.695,
        ],
      ];
    const at = (code) => D.mesh().anchor(code, p);
    if (mode === 'muscle')
      return [
        [at(1433), t('넙다리곧은근', 'Rectus femoris'), t('무릎 펴기', 'Extension'), 'knee', gold, 0.257],
        [at(1394), t('장딴지근', 'Gastrocnemius'), t('가쪽갈래', 'Lateral head'), 'vessels', mint, 0.718],
      ];
    if (mode === 'vessels')
      return [
        [at(2170), t('오금동맥', 'Popliteal artery'), t('동맥', 'Arterial'), 'knee', red, 0.676],
        [at(2171), t('오금정맥', 'Popliteal vein'), t('정맥', 'Venous'), 'muscle', blue, 0.315],
      ];
    return [
      [at(3381), t('무릎뼈 회전', 'Patellar turn'), deg(R.patellar(flex)), 'muscle', gold, 0.282],
      [at(3387), t('무릎 굽힘', 'Knee flexion'), deg(flex), 'vessels', light, 0.742],
    ];
  }
  function create(root, l, signal, software, redraw, choose) {
    const { t } = l,
      q = (id) => root.querySelector('#ys-' + id);
    const surface = q('stage'),
      host = q('mesh'),
      inner = q('sac'),
      scale = q('scale');
    const ctl = E.create(root, signal, redraw, choose, modes, start);
    let body, knee, active;
    function paint(g, pose, air, options, quick) {
      const { view, tags, guideLines, txt } = ctl;
      const { mode } = view,
        w = surface.clientWidth,
        h = surface.clientHeight;
      if (w < 40 || h < 50 || signal.aborted) return;
      const local = detail(mode),
        chest = mode === 'chest',
        dressed = mode === 'feet' || (!chest && options.skin === 'kit');
      quick = quick || ctl.dragging;
      host.hidden = local;
      inner.hidden = !local;
      if (local) {
        knee ??= B.create(inner, {
          studyLayers: D.mesh().layers,
          rig: D.rig,
          software,
          pixels: 1090000,
          motionPixels: 218000,
          fallback: () => redraw(),
        });
        active = knee;
      } else {
        body ??= B.create(host, {
          studio: true,
          thorax: true,
          rig: T.rig,
          software,
          pixels: 1450000,
          motionPixels: 179000,
          fallback: () => redraw(),
        });
        active = body;
      }
      const p = local
        ? D.prepare(pose)
        : chest
          ? { ...pose, bones: new Float32Array([...pose.bones, 0, 0, 0, 1, 0, 0, 0, 0]) }
          : T.wear(g, pose, !quick, dressed, options.rail);
      const levels = local
        ? D.levels(mode, options.opacity)
        : chest
          ? B.presets.chest
          : dressed
            ? S.CooldownGear.exterior
            : B.presets[options.skin];
      const frame = center(view, w, h, p);
      const cam = active.draw(
        frame,
        {
          pose: p,
          levels,
          skinStudy: !local && dressed ? S.CooldownGear.study : null,
          immutablePose: true,
          liveMotion: true,
          highDetail: !quick,
          reveal: mode === 'body' && !dressed && options.skin === 'state',
          diaphragmOnly: chest,
          beat: air.beat,
          breath: air.breath,
          tidal: air.tidal,
        },
        quick,
      );
      if (!cam) return;
      const info = active.info();
      Object.assign(surface.dataset, {
        layer: mode,
        backend: info.surfaceBackend,
        triangles: String(
          local
            ? D.mesh().layers.reduce((n, x, i) => n + (levels[i] > 0 ? x.triangles : 0), 0)
            : info.triangleCount,
        ),
        props: String(p.props?.triangles ?? 0),
        flex: p.legs[0].flex.toFixed(4),
        patella: R.patellar(p.legs[0].flex).toFixed(4),
        step: p.progress.toFixed(5),
        phase: p.phase.toFixed(5),
        detail: String(!quick),
      });
      if (info.shaderErrors?.length) surface.dataset.error = 'shader';
      q('guide').toggleAttribute('hidden', !tags);
      scale.hidden = !tags || chest;
      if (!tags) return cam;
      const mm =
        [500, 250, 100, 50, 20, 10, 5, 2].find((x) => x * cam.scale * 0.001 < Math.min(91, w * 0.21)) ?? 1;
      txt(scale, mm >= 100 ? mm / 10 + ' cm' : mm + ' mm');
      scale.style.width = mm * cam.scale * 0.001 + 'px';
      const lines = mode === 'knee' && options.arc ? [cameraArc(cam, p)] : [];
      guideLines(cam, anchors(p, t, mode, air, active), lines);
      return cam;
    }
    signal.addEventListener(
      'abort',
      () => {
        body?.dispose();
        knee?.dispose();
      },
      { once: true },
    );
    return { paint, reset: ctl.reset, pick: (x, y) => active?.pick(x, y) ?? null };
  }
  S.StairsScene = Object.freeze({ modes, detail, start, center, anchors, create });
})(globalThis.HWMStudio);
