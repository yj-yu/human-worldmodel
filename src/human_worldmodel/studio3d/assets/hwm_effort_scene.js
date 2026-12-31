/* A single activity clock drives the belt / crank / steps, anatomical
 * labels and recorder shells. Sensor results cannot drive the pose. */
(function (S) {
  'use strict';
  const B = S.Body,
    V = S.EffortViewport,
    Q = S.EffortMotion,
    L = S.EffortLimb,
    P = S.EffortRecorder,
    H = S.CooldownGear,
    F = S.ExerciseStepMask;
  const { mix, point } = S.GaitRig.skeleton;
  const modes = ['body', 'emg', 'single', 'sensors', 'chest', 'meter', 'sac'];
  const local = (mode) => mode === 'emg' || mode === 'single';
  const training = { ...H.rig, skinStudy: H.plain, maxProps: 6 };
  const teal = '#76ebd0',
    blue = '#8dd5fe',
    gold = '#ffd089',
    red = '#ff9a91';
  const fold = (v) => (v == null ? '—' : (2 ** v).toFixed(2) + '×');
  const viewFor = [-2.86, -0.27, -0.87, 2.93, -2.46, 2.94, -2.37, -0.35];
  function start(mode, site = 2, recorder = 0) {
    if (mode === 'sac') return S.GasRender.initial(mode);
    const [yaw, pitch] = {
      body: [-0.97, -0.121],
      emg: [viewFor[site], -0.13],
      single: [viewFor[site], -0.046],
      sensors: [recorder === 2 ? 0.71 : recorder === 3 ? -0.71 : -0.32, -0.072],
      chest: [-0.38, -0.06],
      meter: [0.81, -0.16],
    }[mode];
    return { mode, yaw, pitch, zoom: 1 };
  }
  function rig(kind) {
    return kind === 'stairs' ? S.StairsStage.rig : training;
  }
  function prepare(f, view, mode, opts, quick) {
    const { air, measures } = view;
    const chest = S.Thorax.frame(air.breath, air.tidal);
    const awake = mode === 'sensors' || (mode === 'body' && opts.skin === 'kit');
    const p = Q.wear(f, !quick, awake);
    const { kind } = f.row;
    if (local(mode)) {
      const limb = L.mesh().frame(p, measures.heat, opts.site, mode === 'single', opts.bones, opts.other);
      return { pose: limb.pose, limb, levels: limb.levels };
    }
    if (mode === 'meter') {
      const breath = S.Lung.sample(S.Lung.breath(air.breaths, air.tidal), air.breath);
      const reduced = { ...p, bones: p.bones.slice(0, S.ReachRig.joints * 8), props: null, closeMask: true };
      const pose = F.wear(reduced, breath, 0.32, !quick);
      return { pose, breath, levels: H.exterior, mask: F.anchors(pose), skinStudy: F.study };
    }
    let pose = awake ? P.mount(p, !quick) : p;
    if (kind === 'cycle') pose = { ...pose, closeMask: awake, plainKit: true };
    const target = rig(kind).joints * 8;
    if (pose.bones.length !== target) {
      const bones = new Float32Array(target);
      bones.set(pose.bones);
      for (let i = pose.bones.length; i < target; i += 8) bones[i + 3] = 1;
      pose = { ...pose, bones };
    }
    if (mode === 'chest') pose = { ...pose, props: null, closeMask: false };
    const levels = mode === 'chest' ? B.presets.chest : awake ? H.exterior : B.presets[opts.skin];
    return {
      pose,
      chest,
      levels,
      pods: awake ? P.anchors(pose, chest) : null,
      skinStudy: awake ? H.study : null,
    };
  }
  function camera(view, w, h, f, d, opts) {
    const { mode } = view;
    const focus = (point, span, wide) => V.centered(view, w, h, point, span, wide);
    const { pose: p } = d;
    if (mode === 'chest') return focus(point(p.bones.subarray(8, 16), [0.004, 1.257, 0.017]), 0.526, 0.487);
    if (mode === 'meter') return focus(mix(d.mask.sample, d.mask.screen, 0.43), 0.285, 0.339);
    if (mode === 'sensors') {
      const small = opts.recorder > 1;
      return focus(d.pods[opts.recorder], small ? 0.303 : 0.436, small ? 0.305 : 0.399);
    }
    const [a, b] = p.markers;
    if (mode === 'single') {
      const span = opts.site === 0 ? 0.417 : opts.site === 2 ? 0.54 : 0.574;
      return focus(d.limb.anchors[0], span, 0.524);
    }
    if (mode === 'emg') {
      const middle = mix(mix(a.ankle, b.ankle, 0.5), mix(a.hip, b.hip, 0.5), 0.56);
      const point = [0, middle[1] - 0.019, 0.048 + 0.67 * middle[2]];
      return focus(point, 1.223, 1.09 - 0.28 * Math.abs(Math.cos(view.yaw)));
    }
    if (f.row.kind === 'stairs') return S.StairsScene.center(view, w, h, p);
    if (f.row.kind === 'cycle') return S.ExerciseStepScene.camera(view, w, h, p);
    const pad = Math.max(0, (380 - h) / 860);
    return focus(
      [0, 0.79 + pad + 0.017 * f.angle, 0.036],
      2.26 + pad * 2,
      2.02 - 0.82 * Math.abs(Math.cos(view.yaw)),
    );
  }
  function labels(t, f, v, mode, d, opts, anatomy) {
    const { air } = v,
      { pose, limb, breath, mask, pods, chest } = d;
    const target = (id) => {
      const p = anatomy.find(id);
      return S.ReachRig.anchor(p, pose, S.Thorax.center(p, chest));
    };
    const selected = opts.site,
      heat = v.measures.heat;
    if (local(mode)) {
      const name = L.names(t)[selected],
        value = fold(heat?.[selected]);
      const style = heat ? L.color(heat[selected]) : blue;
      const single = mode === 'single';
      const lines = [[limb.anchors[0], name, value, single ? 'emg' : 'single', style, 0.305]];
      if (!single) {
        const i = selected === 7 ? 2 : 7;
        const second = L.mesh().anchors.get(L.key(i, 1))(pose);
        lines.push([
          second,
          L.names(t)[i],
          fold(heat?.[i]),
          'site' + i,
          heat ? L.color(heat[i]) : teal,
          0.716,
        ]);
      }
      return lines;
    }
    if (mode === 'sensors') {
      const r = opts.recorder;
      return [[pods[r], L.sites(t)[r], fold(v.measures.motion?.[r]), 'pod' + ((r + 1) % 4), blue, 0.32]];
    }
    if (mode === 'meter') {
      return [
        [
          mask.screen,
          t('호흡량계', 'Flow meter'),
          (breath.flow / 1000).toFixed(2) + ' L/s',
          'sac',
          teal,
          0.25,
        ],
        [mask.seal, t('한 번의 호흡', 'Tidal volume'), Math.round(air.tidal) + ' mL', 'chest', blue, 0.725],
      ];
    }
    const heart = [
      target('FJ2428'),
      t('심박수', 'Heart rate'),
      Math.round(air.hr) + ' bpm',
      mode === 'chest' ? 'body' : 'chest',
      red,
      0.292,
    ];
    if (mode === 'chest')
      return [
        heart,
        [
          target('lung-right-upper'),
          t('분당 환기량', 'Ventilation'),
          air.ventilation.toFixed(1) + ' L/min',
          'sac',
          teal,
          0.677,
        ],
      ];
    const m = pose.markers[0];
    const cadence = f.rate.toFixed(1) + (f.row.kind === 'cycle' ? ' rpm' : t(' 보/분', ' steps/min'));
    return [heart, [m.knee, t('동작 속도', 'Rhythm'), cadence, 'emg', gold, 0.729]];
  }
  function create(root, l, signal, software, redraw, choose) {
    const { t } = l,
      q = (id) => root.querySelector('#ys-' + id);
    const surface = q('stage'),
      guide = q('guide'),
      scale = q('scale'),
      floor = q('floor');
    const shell = q('mesh'),
      tissue = q('emg-host'),
      meter = q('meter-host'),
      micro = q('sac');
    let site = 2,
      recorder = 0;
    const ctl = V.create(root, signal, redraw, choose, modes, (k) => start(k, site, recorder));
    let body,
      face,
      limb,
      film,
      active,
      lastRig,
      lastGrid = '';
    const options = { software, fallback: () => redraw() };
    function drawGas(view, tags, air, w, quick) {
      film ??= S.GasRender.create(micro, () => redraw());
      const cam = film.draw(
        view,
        {
          phase: air.breath,
          transit: air.beat,
          valid: true,
          track: false,
          inflation: S.Thorax.frame(air.breath, air.tidal).t,
        },
        quick,
      );
      if (!cam) return;
      const info = film.info();
      surface.dataset.backend = info.backend;
      surface.dataset.triangles = String(info.triangles);
      const a = Math.min(w * 0.22, 105) / cam.scale,
        b = 10 ** Math.floor(Math.log10(a));
      const size = b * (a / b >= 5 ? 5 : a / b >= 2 ? 2 : 1);
      scale.style.width = size * cam.scale + 'px';
      ctl.txt(scale, +size.toPrecision(3) + ' µm');
      scale.hidden = !tags;
      return cam;
    }
    function paint(f, v, opts, quick) {
      const { view, tags, txt, guideLines, pins } = ctl,
        { mode } = view;
      const w = surface.clientWidth,
        h = surface.clientHeight;
      if (w < 40 || h < 55 || signal.aborted) return;
      quick = !!quick || ctl.dragging;
      const leg = local(mode),
        gauge = mode === 'meter',
        gas = mode === 'sac',
        valid = v.playable;
      const full = mode === 'body',
        kind = f.row.kind;
      const { air } = v;
      Object.assign(surface.dataset, {
        layer: mode,
        kind,
        phase: f.phase.toFixed(5),
        seconds: v.seconds.toFixed(5),
        rule: v.rule,
        rate: f.rate.toFixed(4),
        angle: f.angle.toFixed(4),
        channel: String(opts.site),
        available: String(!!(v.measures.emg || v.measures.motion)),
        samples: String(v.measures.trace.length),
        heat: String(!!v.measures.heat),
        binWidth: String(v.measures.period ?? 15),
        sensorEnd: String(v.measures.at ?? ''),
        beat: air.beat.toFixed(6),
        breath: air.breath.toFixed(6),
        detail: String(!quick),
        valid: String(valid),
      });
      active = null;
      shell.hidden = leg || gas || gauge || !valid;
      tissue.hidden = !leg || !valid;
      meter.hidden = !gauge || !valid;
      micro.hidden = !gas || !valid;
      q('stop').hidden = valid;
      floor.toggleAttribute('hidden', !full || !valid || kind === 'stairs');
      guide.toggleAttribute('hidden', gas || !valid || !tags);
      scale.hidden = !tags || !valid || full;
      if (!tags || !valid || gas) for (const pin of pins) pin.hidden = true;
      if (!valid) return;
      if (gas) return drawGas(view, tags, air, w, quick);
      const d = prepare(f, v, mode, opts, quick);
      if (leg) {
        limb ??= B.create(tissue, {
          ...options,
          studyLayers: L.mesh().layers,
          rig: L.rig,
          pixels: 1340000,
          motionPixels: 203000,
        });
        active = limb;
      } else if (gauge) {
        face ??= B.create(meter, {
          ...options,
          studio: true,
          thorax: true,
          rig: F.rig,
          pixels: 1290000,
          motionPixels: 176000,
        });
        active = face;
      } else {
        const current = rig(kind);
        if (lastRig !== current) {
          body?.dispose();
          body = B.create(shell, {
            ...options,
            studio: true,
            thorax: true,
            rig: current,
            pixels: 1450000,
            motionPixels: 201000,
          });
          lastRig = current;
        }
        active = body;
      }
      const cam = active.draw(
        camera(view, w, h, f, d, opts),
        {
          pose: d.pose,
          levels: d.levels,
          effortLimb: d.limb,
          skinStudy: d.skinStudy ?? null,
          immutablePose: true,
          liveMotion: true,
          highDetail: !quick,
          reveal: full && opts.skin === 'state',
          diaphragmOnly: mode === 'chest',
          beat: air.beat,
          breath: air.breath,
          tidal: air.tidal,
        },
        quick,
      );
      if (!cam) return;
      const info = active.info();
      surface.dataset.backend = info.surfaceBackend;
      surface.dataset.triangles = String(d.limb?.triangles ?? info.triangleCount);
      surface.dataset.props = String((d.pose.props?.indices.length ?? 0) / 3);
      if (info.shaderErrors?.length) surface.dataset.error = 'shader';
      if (full && kind !== 'stairs') {
        const key = [w, h, view.yaw, view.pitch, view.zoom, kind, f.angle.toFixed(3)].join('/');
        if (lastGrid !== key) {
          if (kind === 'cycle') S.CycleBreathScene.backdrop(floor, cam, 'ys-shadow');
          else S.CooldownScene.backdrop(floor, cam, d.pose);
          lastGrid = key;
        }
      }
      if (!tags) return cam;
      if (!full) {
        const mm =
          [500, 250, 100, 50, 20, 10, 5, 2].find((x) => x * cam.scale * 0.001 < Math.min(94, w * 0.21)) ?? 1;
        txt(scale, mm >= 100 ? mm / 10 + ' cm' : mm + ' mm');
        scale.style.width = mm * cam.scale * 0.001 + 'px';
      }
      guideLines(cam, labels(t, f, v, mode, d, opts, active));
      return cam;
    }
    signal.addEventListener(
      'abort',
      () => {
        body?.dispose();
        limb?.dispose();
        film?.dispose();
        face?.dispose();
      },
      { once: true },
    );
    return {
      paint,
      reset: (mode, index = site, pod = recorder) => {
        site = index;
        recorder = pod;
        ctl.reset(mode);
      },
      pick: (x, y) => active?.pick(x, y) ?? null,
    };
  }
  S.EffortScene = Object.freeze({ modes, local, start, prepare, camera, labels, create });
})(globalThis.HWMStudio);
