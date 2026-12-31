/* One clock, six views. A change of observation never restarts a step.
 * In section view the real cut stays rigid and only the arterial tint pulses. */
(function (S) {
  'use strict';
  const B = S.Body,
    G = S.CooldownGear,
    C = S.CooldownCut,
    R = S.CooldownRun;
  const viewport = S.EffortViewport;
  const modes = ['body', 'cuff', 'section', 'pads', 'chest', 'stride'];
  const colors = { light: '#e2f2f4', red: '#ff9a87', mint: '#5bedcd', blue: '#89d4fc', gold: '#ffbf74' };
  const start = (mode, side = -1) => {
    const [yaw, pitch] = {
      body: [side * 0.73, -0.178],
      cuff: [side * 1.105, -0.074],
      section: [-0.63, 0.28],
      pads: [-0.29, -0.026],
      chest: [-0.35, 0.078],
      stride: [-1.12, -0.254],
    }[mode];
    return { mode, yaw, pitch, zoom: 1 };
  };
  function camera(view, w, h, pose, a = G.anchors(pose)) {
    const use = (p, span, width) => viewport.centered(view, w, h, p, span, width);
    switch (view.mode) {
      case 'pads':
        return use(a.pads, 0.627, 0.542);
      case 'chest':
        return use([a.heart[0] - 0.02, a.heart[1] + 0.027, a.heart[2]], 0.511, 0.493);
      case 'cuff':
        return use(a.cuff, 0.311, 0.254);
      case 'stride':
        return use([0, 0.29, 0.042], 1.026, 1.16);
      default: {
        const extra = Math.max(0, Math.min(1, (430 - h) / 160));
        const across = 0.82 * Math.abs(Math.cos(view.yaw)) + 2.06 * Math.abs(Math.sin(view.yaw));
        return use([0, 0.754 + 0.076 * extra, 0], 2.3 + 0.17 * extra, Math.max(1.225, across));
      }
    }
  }
  function flex({ knee, hip, ankle }) {
    const { dot, unit, sub, clip } = S.GaitRig.skeleton;
    const angle = dot(unit(sub(knee, hip)), unit(sub(ankle, knee)));
    return (Math.acos(clip(angle, -1, 1)) * 180) / Math.PI;
  }
  function backdrop(node, cam, pose) {
    const { width: w, height: h, project } = cam;
    node.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const at = (x, z) =>
      project([x, pose.ground, z])
        .slice(0, 2)
        .map((x) => x.toFixed(2))
        .join(' ');
    const grid = [];
    for (let i = -10; i <= 10; i++) {
      const d = i * 0.21;
      grid.push('M' + at(d, -2.4) + 'L' + at(d, 2.4), 'M' + at(-2.4, d) + 'L' + at(2.4, d));
    }
    const shape = `M${at(-0.382, -1.01)}L${at(0.382, -1.01)}L${at(0.382, 1.01)}L${at(-0.382, 1.01)}Z`;
    node.innerHTML = `<defs>
   <radialGradient id="cd-fade"><stop stop-color="#63adc1" stop-opacity=".43"/><stop offset="1" stop-color="#5790ac" stop-opacity="0"/></radialGradient>
   <filter id="cd-soft" x="-40%" width="180%" y="-90%" height="280%"><feGaussianBlur stdDeviation="${Math.min(14, cam.scale * 0.052)}"/></filter>
   </defs>
   <path d="${grid.join('')}" fill="none" stroke="url(#cd-fade)" stroke-width=".72"/>
   <path d="${shape}" fill="#010714" opacity=".84" filter="url(#cd-soft)"/>`;
  }
  function create(root, l, signal, software, redraw, choose) {
    const { t } = l,
      q = (id) => root.querySelector('#ys-' + id);
    const host = q('mesh'),
      micro = q('sac'),
      surface = q('stage'),
      scale = q('scale'),
      floor = q('floor');
    let side = -1,
      body,
      film,
      last = '';
    const controls = viewport.create(root, signal, redraw, choose, modes, (k) => start(k, side));
    const { mint, blue, light, gold, red } = colors;
    function cut(f, opts, quick) {
      const { view, tags, guideLines, txt } = controls;
      const { h, gap, focus } = opts;
      const arm = S.CooldownArm.forSide(side),
        ids = arm.ids;
      const id = ids[focus] ?? 0;
      const { byId, metrics } = arm.section(h);
      film ??= C.create(micro, () => redraw());
      const cam = film.draw({ ...view, mode: 'arm', h, gap, side, focus: id }, { beat: f.beat }, quick);
      if (!cam) return;
      const info = film.info();
      surface.dataset.backend = info.backend;
      surface.dataset.triangles = String(info.triangles);
      surface.dataset.area = metrics.area.toFixed(6);
      surface.dataset.focus = String(id);
      if (info.error) surface.dataset.error = 'shader';
      if (!tags) return;
      const aim = (k) => C.anchor(h, ids[k], gap, side);
      const size = [20, 10, 5, 2, 1, 0.5].find((x) => x * cam.scale < Math.min(cam.w * 0.23, 95)) ?? 0.5;
      txt(scale, size + ' mm');
      scale.style.width = size * cam.scale + 'px';
      const area = (k) => byId[ids[k]].area.toFixed(k === 'artery' ? 2 : 1) + ' mm²';
      const label = {
        artery: t('위팔동맥', 'Brachial artery'),
        vein: t('위팔정맥', 'Brachial vein'),
        bone: t('위팔뼈', 'Humerus'),
        biceps: t('위팔두갈래근 긴갈래', 'Long head · biceps'),
      };
      const pin = (k, color, y) => [aim(k), label[k], area(k), focus === k ? 'all' : k, color, y];
      const pair =
        focus === 'artery' || focus === 'vein'
          ? [pin('vein', blue, 0.294), pin('artery', red, 0.69)]
          : focus === 'bone' || focus === 'biceps'
            ? [pin('biceps', gold, 0.275), pin('bone', light, 0.68)]
            : [pin('artery', red, 0.323), pin('bone', light, 0.706)];
      guideLines({ ...cam, width: cam.w, height: cam.h }, pair);
    }
    function paint(f, kin, opts, quick = false) {
      const { view, tags } = controls;
      const { mode } = view;
      const { skin, h } = opts;
      const w = surface.clientWidth,
        height = surface.clientHeight;
      if (w < 40 || height < 60 || signal.aborted) return;
      const section = mode === 'section';
      surface.dataset.layer = mode;
      surface.dataset.seconds = f.elapsed.toFixed(3);
      surface.dataset.beat = f.beat.toFixed(6);
      surface.dataset.pulse = f.hr.toFixed(4);
      surface.dataset.side = String(side);
      surface.dataset.phase = kin.phase.toFixed(4);
      surface.dataset.angle = kin.angle.toFixed(4);
      const fill = R.cuffFill(f.elapsed);
      surface.dataset.fill = fill.toFixed(5);
      host.hidden = section;
      micro.hidden = !section;
      q('guide').toggleAttribute('hidden', !tags);
      scale.hidden = !section || !tags;
      floor.toggleAttribute('hidden', mode !== 'body' || view.pitch > -0.031);
      quick = quick || controls.dragging;
      if (section) return cut(f, opts, quick);
      body ??= B.create(host, {
        studio: true,
        thorax: true,
        rig: G.rig,
        software,
        pixels: 1350000,
        motionPixels: 181000,
        fallback: () => redraw(),
      });
      const chest = mode === 'chest',
        close = mode === 'cuff' || mode === 'pads';
      const dressed = close || (!chest && skin === 'kit');
      const pose = G.wear(kin, fill, side, !quick, dressed ? 'body' : 'deck');
      const c = S.Thorax.frame(f.breath, f.tidal);
      const a = G.anchors(pose, h, c);
      const levels = dressed ? G.exterior : chest ? B.presets.chest : B.presets[skin];
      const cam = body.draw(
        camera(view, w, height, pose, a),
        {
          pose,
          levels,
          skinStudy: dressed ? G.study : null,
          immutablePose: true,
          liveMotion: true,
          highDetail: !quick,
          reveal: !chest && !dressed && skin === 'state',
          diaphragmOnly: chest,
          beat: f.beat,
          breath: f.breath,
          tidal: f.tidal,
        },
        quick,
      );
      if (!cam) return;
      const info = body.info();
      surface.dataset.backend = info.backend;
      surface.dataset.triangles = String(info.triangleCount);
      if (info.shaderErrors?.length) surface.dataset.error = 'shader';
      if (mode === 'body') {
        const key = [w, height, view.yaw, view.pitch, view.zoom, pose.ground.toFixed(4)].join('/');
        if (last !== key) {
          last = key;
          backdrop(floor, cam, pose);
        }
      }
      if (!tags) return;

      const part = (id) => {
        const p = body.find(id);
        return S.ReachRig.anchor(p, pose, S.Thorax.center(p, c));
      };
      const bpm = Math.round(f.hr) + ' bpm';
      const rate = f.breaths.toFixed(1) + t(' 회/분', ' /min');
      const lung = [part('lung-right-upper'), t('호흡', 'Breathing'), rate, 'pads', blue, 0.646];
      const heart = [part('FJ2428'), t('심박수', 'Heart rate'), bpm, 'chest', red, 0.285];
      const cuff = [
        dressed ? a.dial : a.artery,
        dressed ? t('혈압 커프', 'Cuff') : t('위팔동맥', 'Brachial artery'),
        side === -1 ? t('오른팔', 'Right arm') : t('왼팔', 'Left arm'),
        'cuff',
        mint,
        0.42,
      ];

      const ankle = pose.markers[0],
        knee = pose.markers[1];
      const kit = [a.hub, t('전극', 'Electrodes'), t('4개', '4 contacts'), 'body', mint, 0.642];
      let rows;
      if (mode === 'body') rows = side === -1 ? [heart, cuff] : [cuff, heart];
      else if (chest)
        rows = [
          [heart[0], t('박출량', 'Stroke volume'), f.stroke.toFixed(1) + ' mL', 'body', red, 0.32],
          lung,
        ];
      else if (mode === 'pads') rows = [heart, kit];
      else if (mode === 'stride')
        rows = [
          [knee.knee, t('왼쪽 무릎', 'Left knee'), Math.round(flex(knee)) + '°', 'body', gold, 0.27],
          [
            ankle.ankle,
            t('보행 표현', 'Motion'),
            (kin.row.speed * 3.6).toFixed(2) + ' km/h',
            'body',
            mint,
            0.713,
          ],
        ];
      else
        rows = [
          [a.dial, t('커프 모식도', 'Cuff model'), Math.round(fill * 100) + '%', 'body', mint, 0.24],
          [a.artery, t('위팔 단면', 'Cut plane'), h + ' mm', 'section', red, 0.72],
        ];
      controls.guideLines(cam, rows);
    }
    signal.addEventListener(
      'abort',
      () => {
        body?.dispose();
        film?.dispose();
      },
      { once: true },
    );
    return {
      paint,
      reset: (next, s = side) => {
        side = s;
        controls.reset(next);
      },
    };
  }
  S.CooldownScene = Object.freeze({ modes, create, camera, start, flex, backdrop });
})(globalThis.HWMStudio);
