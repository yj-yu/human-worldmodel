/* Map a completed activity estimate to a motion reference. The reference
 * has no access to future predictions, video labels or sensor magnitudes.
 * Contact, gear and the two probes share one dual-quaternion pose. */
(function (S) {
  'use strict';
  const H = S.CooldownGear,
    K = S.CooldownKit,
    Stage = S.StairsStage,
    G = S.GaitRig.skeleton;
  const { point, turn, transform, qx, qmul, add, coordinates } = G;
  const zero = [0, 0, 0],
    eye = [0, 0, 0, 1];
  const codes = { walk: 3, run: 12, cycle: 16, shuffle: 1 },
    plans = new Map();
  const move = (markers, fn) =>
    markers.map((row) =>
      Object.fromEntries(Object.entries(row).map(([k, p]) => [k, Array.isArray(p) ? fn(p) : p])),
    );
  const shapes = ['walk', 'run', 'stand', 'shuffle', 'sit'];
  const pick = (x) => S.DailyModel.actions[x.indexOf(Math.max(...x))];
  function reference(kind) {
    if (!plans.has(kind)) {
      if (['up', 'down'].includes(kind)) plans.set(kind, S.StairsRig.reference(kind, 146, 'loop'));
      else if (Object.hasOwn(codes, kind)) plans.set(kind, S.EffortMotion.clock(codes[kind], codes[kind]));
      else if (['sit', 'stand', 'lie'].includes(kind))
        plans.set(kind, S.SitMotion.transfer('lower', kind === 'sit' ? 1 : 0));
      else throw new RangeError('daily-activity');
    }
    return plans.get(kind);
  }
  function step(kind, t) {
    const v = reference(kind);
    if (kind === 'sit' || kind === 'stand') return v;
    if (kind === 'shuffle') {
      const walk = v.frame(t).pose;
      return S.ReachRig.walk(S.StrideTransition.join(reference('stand'), walk, 0.39));
    }
    return v.frame(t).pose;
  }
  function floorPose(kind, time, from, age) {
    const duration = from === 'sit' || kind === 'sit' ? 1.55 : 1.1;
    if (kind === from || !shapes.includes(from) || age >= duration) return step(kind, time);
    const f = age / duration;
    if (from === 'stand' && kind === 'sit') return S.SitMotion.transfer('lower', f);
    if (from === 'sit' && kind === 'stand') return S.SitMotion.transfer('rise', f);
    const pose = S.StrideTransition.join(step(from, time), step(kind, time), f);
    return S.ReachRig.walk(pose);
  }
  function rest(pose) {
    // A rigid rotation of the complete skeleton. The head is at -Z.
    const rot = qx(-Math.PI / 2);
    const toBed = (p) => add(turn(rot, p), [0, 0.545, 0.864]);
    const bones = pose.bones.slice();
    for (let j = 0; j < bones.length; j += 8) {
      const q = bones.subarray(j, j + 8);
      const r = qmul(rot, q.subarray(0, 4));
      bones.set(transform(r, zero, toBed(point(q, zero))), j);
    }
    return { ...pose, bones, coordinates: coordinates(bones), markers: move(pose.markers, toBed) };
  }
  // The anatomical bind pose is supinated. As an arm hangs, turn
  // the palm towards the leg. Rotate about the elbow-to-wrist line
  // in local space, preserving both landmarks. Retain the original
  // reach of each arm and a softer curl when seated.
  function relax(bones, seated) {
    const { sub, dot, unit, sidePoint, cross, mul, first, clip, qy } = G;
    const curl = 0.48 - 0.17 * seated;
    for (const side of [-1, 1]) {
      const id = (first(side) + 5) * 8;
      const q = bones.subarray(id, id + 8);
      const a = sidePoint('elbow', side);
      const axis = unit(sub(sidePoint('wrist', side), a));
      const dir = turn(q, axis);
      const v = turn(q, turn(qy(-side * 0.69 * curl), [0, 0, 1]));
      const want = [-side * (1 - 0.72 * seated), -0.77 * seated, 0.2 - 0.32 * seated];
      const angle = clip(
        Math.atan2(dot(dir, cross(v, want)), dot(v, want) - dot(v, dir) * dot(want, dir)),
        -1.65,
        1.65,
      );
      const r = qmul(q, [...mul(axis, Math.sin(0.5 * angle)), Math.cos(0.5 * angle)]);
      bones.set(transform(r, a, point(q, a)), id);
    }
    S.ReachRig.closeHands(bones, null, curl);
  }
  function body(kind, time, from, age, kit, detail, focus) {
    if (kind === 'up' || kind === 'down') {
      const group = reference(kind);
      const phase = 2 * ((time / group.duration + 0.23) % 1);
      const p = S.StairsRig.pose(group, phase);
      const posed = Stage.wear(group, p, detail, kit, false);
      const props = S.DailyGear.outfit('stairs', kit, detail, posed.props);
      return { ...posed, props };
    }
    const cycle = kind === 'cycle',
      lying = kind === 'lie';
    const seat = kind === 'sit' || (from === 'sit' && age < 1.55);
    const p = lying ? rest(reference(kind)) : cycle ? step(kind, time) : floorPose(kind, time, from, age);
    const bones = new Float32Array(Stage.rig.joints * 8);
    bones.set(p.bones);
    if (!lying && !cycle && !p.running) relax(bones, p.seated ?? (kind === 'sit' ? 1 : 0));
    bones.set(transform(eye, zero, zero), H.deck * 8);
    let shift = zero;
    if (!lying && !cycle && kit) {
      const lift = Math.max(0, Math.min(...p.markers.map((q) => q.contact?.[1] ?? 0)));
      shift = K.fit(bones, eye, lift);
    }
    const props = S.DailyGear.outfit(
      focus === 'back' && (seat || lying) ? 'open' : lying ? 'lie' : cycle ? 'cycle' : seat ? 'sit' : 'walk',
      kit,
      detail,
      cycle ? p.props : null,
    );
    return {
      ...p,
      bones,
      props,
      coordinates: coordinates(bones),
      closeMask: kit,
      plainKit: true,
      markers: move(p.markers, (x) => add(x, shift)),
      contacts: lying || cycle ? null : K.contacts(bones, eye),
      torso: point(bones.subarray(8, 16), [0, 1.16, 0]),
    };
  }

  const rig = { ...Stage.rig, maxProps: 10 };
  const layers = ['kit', 'state', 'muscle', 'skeleton', 'circulation', 'chest', 'digest', 'split'];
  function frame(
    kind,
    time,
    { from = kind, age = 3, layer = 'kit', detail = true, split = 0.5, focus = 'body' } = {},
  ) {
    if (
      !S.DailyModel.actions.includes(kind) ||
      !S.DailyModel.actions.includes(from) ||
      !Number.isFinite(time) ||
      time < 0 ||
      !Number.isFinite(age) ||
      age < 0 ||
      !layers.includes(layer) ||
      !(split >= 0 && split <= 1)
    )
      throw new RangeError('daily-pose');
    const kit = layer === 'kit';
    const pose = body(kind, time, from, age, kit, detail, focus);
    // A quiet illustrative breath. Neither heart nor lung readings
    // are available from this pair of accelerometers.
    const breath = (time * 0.22) % 1,
      tidal = 490;
    const chest = S.Thorax.frame(breath, tidal);
    const pins = S.DailyGear.markers(pose, chest);
    const state = {
      pose,
      levels: kit ? H.exterior : S.Body.presets[layer],
      skinStudy: kit ? H.study : null,
      immutablePose: true,
      liveMotion: true,
      highDetail: detail,
      reveal: layer === 'state',
      diaphragmOnly: layer === 'chest',
      beat: (time * 1.1) % 1,
      breath,
      tidal,
    };
    if (layer === 'split') {
      Object.assign(
        state,
        S.MotionLayers.options({ first: 'muscle', second: 'skeleton', at: split, axis: 'x' }),
      );
    }
    return { kind, from, pins, pose, state };
  }
  const modes = ['body', 'back', 'thigh'];
  function initial(mode = 'body', kind = 'walk') {
    const lie = kind === 'lie',
      sit = kind === 'sit';
    const [yaw, pitch] =
      mode === 'back'
        ? [3.13, lie ? 1.17 : 0.025]
        : mode === 'thigh'
          ? lie || sit
            ? sit
              ? [1.63, -0.875]
              : [-0.6, -1.21]
            : [0.24, kind === 'cycle' ? -0.85 : -0.28]
          : lie
            ? [-1.27, -0.39]
            : kind === 'cycle'
              ? [-1.13, -0.24]
              : kind === 'up' || kind === 'down'
                ? [-0.94, -0.159]
                : [-0.435, -0.168];
    return { mode, zoom: 1, yaw, pitch };
  }
  function camera(view, w, h, d) {
    const { pose, pins, kind } = d;
    const centered = (p, span, wide) => S.EffortViewport.centered(view, w, h, p, span, wide);
    if (view.mode === 'back' || view.mode === 'thigh') {
      const target = view.mode === 'back' ? 0 : 1;
      return centered(pins[target], target ? 0.395 : 0.46, 0.43);
    }
    if (kind === 'lie') return centered([0, 0.48, 0], 1.32 + 0.96 * Math.abs(Math.sin(view.pitch)), 2.33);
    if (kind === 'cycle') return S.ExerciseStepScene.camera(view, w, h, pose);
    if (kind === 'up' || kind === 'down') return S.StairsScene.center(view, w, h, pose);
    const low = kind === 'sit',
      pad = h < 385 ? 0.08 : 0;
    return centered(
      [0, low ? 0.68 : 0.835, low ? -0.12 : 0],
      (low ? 1.96 : 2.25) + pad,
      1.53 + 0.14 * Math.abs(Math.sin(view.yaw)),
    );
  }
  S.DailyRig = Object.freeze({ rig, modes, layers, initial, pick, frame, camera });
})(globalThis.HWMStudio);
