/* Lower-limb motion and numerical power are evaluated at the same
 * normalized phase. Moving a pin or fitting power never retargets a joint. */
(function (S) {
  'use strict';
  const G = S.GaitRig,
    H = S.CooldownGear,
    P = S.JointPower,
    layers = ['kit', 'split', 'muscle', 'skeleton', 'circulation', 'chest', 'state'],
    centers = ['hip', 'knee', 'ankle'],
    modes = ['body', 'legs', ...centers];
  // All motion inputs are public summaries. The level trial can only
  // change power, so never retain trial objects in the motion cache.
  const rigs = new Map(),
    trails = new WeakMap();
  function setup(run) {
    const key = [run.speed, run.degrees, run.seconds].join('/');
    if (!rigs.has(key)) {
      const group = S.Incline.paired(run.native, run.levelPose);
      if (rigs.size >= 12) rigs.delete(rigs.keys().next().value);
      rigs.set(key, { ...group, outsole: S.CooldownKit.outsoleHulls() });
    }
    return rigs.get(key);
  }
  function frame(run, phase, { layer = 'kit', split = 0.5, detail = true, cycles = 0 } = {}) {
    if (
      !layers.includes(layer) ||
      !(Number.isFinite(split) && split >= 0 && split <= 1) ||
      !Number.isFinite(phase) ||
      phase < 0 ||
      phase > 100 ||
      !Number.isSafeInteger(cycles)
    )
      throw new RangeError('power display');
    const g = setup(run);
    const bare = G.frame(g, phase);
    // At least one foot remains in stance throughout these walking
    // profiles. Mount the actual shoe tread directly on the belt.
    const clearance = 0;
    const angle = run.degrees,
      kit = layer === 'kit';
    const seconds = run.seconds * (cycles + phase / 100);
    const kin = {
      angle,
      clearance,
      travel: seconds * run.speed,
      pose: S.ReachRig.walk(S.Incline.tilt(bare, angle)),
    };
    const pose = H.wear(kin, 0, -1, detail, kit ? 'training' : 'soles');
    const state = {
      pose,
      levels: kit ? H.exterior : S.Body.presets[layer],
      immutablePose: true,
      liveMotion: true,
      highDetail: detail,
      skinStudy: kit ? H.study : null,
      reveal: layer === 'state',
      diaphragmOnly: layer === 'chest',
      // Illustrative resting rhythms, independent of mechanical power.
      beat: (seconds * 1.1) % 1,
      breath: (seconds * 0.22) % 1,
      tidal: 490,
    };
    if (layer === 'split')
      Object.assign(
        state,
        S.MotionLayers.options({ first: 'muscle', second: 'skeleton', at: split, axis: 'x' }),
      );
    const { first, point, sidePoint } = G.skeleton;
    const pins = centers.map((name, i) => {
      const k = (first(-1) + i) * 8;
      return point(pose.bones.subarray(k, k + 8), sidePoint(name, -1));
    });
    return { state, pose, phase, centers: pins, clearance };
  }
  function trail(run) {
    if (!trails.has(run)) {
      const curves = centers.map(() => []);
      for (let i = 0; i <= 50; i++) {
        const x = frame(run, 2 * i, { detail: false });
        x.centers.forEach((p, j) => curves[j].push({ p, value: P.at(run.power[j], 2 * i) }));
      }
      trails.set(run, curves);
    }
    return trails.get(run);
  }
  function start(mode) {
    const body = mode === 'body',
      legs = mode === 'legs';
    return {
      mode,
      zoom: 1,
      yaw: body ? -0.89 : legs ? -1.16 : -1.28,
      pitch: body ? -0.122 : legs ? -0.139 : -0.09,
    };
  }
  function camera(view, w, h, draw) {
    const set = (p, v, u) => S.EffortViewport.centered(view, w, h, p, v, u);
    const j = centers.indexOf(view.mode);
    if (j >= 0) return set(draw.centers[j], [0.76, 0.64, 0.48][j], [0.72, 0.63, 0.52][j]);
    if (view.mode === 'legs') return set([0, 0.46, 0.03], 1.48, 1.65);
    const span = 1.67 + 0.33 * Math.abs(Math.sin(view.yaw));
    return set([0, 0.735, -0.01], 2.45 + (h < 350 ? 0.09 : 0), span);
  }
  S.JointPowerRig = Object.freeze({ modes, layers, centers, setup, frame, trail, camera, start });
})(globalThis.HWMStudio);
