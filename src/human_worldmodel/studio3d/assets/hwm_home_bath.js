/* Fully clothed transfer at the bathroom fixture. The walk stops at the
 * reachable station. Foot placement inside the visit is local to the pose,
 * so reversing or cancelling never changes distance or spent minutes. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const chair = S.HomeChair,
    G = S.HomeGait,
    F = S.HomeFootsteps;
  const rim = S.HomeMap.toiletSeat;
  const mark = S.HomeMap.stations.toilet[0];
  const planted = 2.839,
    depth = rim.z - 0.041 - planted,
    height = rim.y + rim.tube + 0.0833;
  const reposition = 0.84,
    clamp = (u) => Math.min(1, Math.max(0, u));
  const fade = (u) => clamp(u) ** 2 * (3 - 2 * clamp(u));
  function timeline(from, profile) {
    const a = { heading: from };
    F.face(a, 0, 0);
    const spin = a.pivot ? a.pivot.count * a.pivot.seconds : 0;
    const down = spin + reposition;
    const rest = down + chair.seconds('lower');
    const up = rest + 1.35 + Math.min(2.25, (profile?.total || 0) / 9);
    const step = up + chair.seconds('rise');
    const turn = step + reposition;
    return { spin, down, rest, up, step, turn, length: turn + spin };
  }
  // Keep the transfers at real speed and let the active pulse occupy
  // its actual duration on the visit clock whenever it fits. The solver
  // books a single minute even for extreme volumes. In that case only
  // the replay clock is compressed. Never raise the assumed flow rate.
  function clock(cfg) {
    const times = timeline(cfg.facing ?? Math.PI, cfg.bath);
    const { rest, up, length } = times;
    const duration = 60 * cfg.kept;
    const seated = duration - rest - (length - up);
    const active = cfg.bath.total;
    if (!active) return { ...chair.warp(times, cfg.kept), times };
    const span = Math.min(0.94 * seated, active);
    const lead = (seated - span) / 2;
    const film = [0, rest, rest + 0.1 * (up - rest), up - 0.1 * (up - rest), up, length];
    const visit = [0, rest, rest + lead, rest + lead + span, rest + seated, duration];
    function map(f, source, target) {
      const x = clamp(f) * source.at(-1);
      let i = 1;
      while (x > source[i]) i++;
      const u = (x - source[i - 1]) / (source[i] - source[i - 1]);
      return (target[i - 1] + u * (target[i] - target[i - 1])) / target.at(-1);
    }
    times.compressed = active > span;
    return {
      times,
      end: 1,
      seconds: length,
      read: (f) => map(f, film, visit),
      seek: (f) => map(f, visit, film),
    };
  }
  function progress(times, phase) {
    const t = clamp(phase) * times.length;
    const { spin, down, rest, up, step, turn } = times;
    if (t < spin) return ['turn', t / spin];
    if (t < down) return ['back', (t - spin) / reposition];
    if (t < rest) return ['lower', (t - down) / (rest - down)];
    if (t < up) return ['rest', (t - rest) / (up - rest)];
    if (t < step) return ['rise', (t - up) / (step - up)];
    if (t < turn) return ['forward', (t - step) / reposition];
    return ['return', spin ? clamp((t - turn) / spin) : 1];
  }
  function reading(cfg, phase, times) {
    const [stage, u] = progress(times, phase);
    const f =
      stage === 'rest' ? clamp((u - 0.1) / 0.8) : ['rise', 'forward', 'return'].includes(stage) ? 1 : 0;
    return {
      ...S.HomeUroflow.frame(cfg.bath, f * cfg.bath.total),
      stage,
      compressed: !!times.compressed,
      at: cfg.bath.sample.at,
    };
  }
  // Invert the same elliptical tube parametrization as HomeMesh.arc.
  // Constrain the fabric only at the annulus, never across its opening.
  function support(x, z) {
    const dx = (x - rim.x) ** 2,
      dz = (z - rim.z) ** 2;
    const radial = (h) => dx / (rim.rx + h) ** 2 + dz / (rim.rz + h) ** 2;
    if (radial(rim.tube) > 1 || radial(-rim.tube) < 1) return 0;
    let lo = -rim.tube,
      hi = rim.tube;
    for (let i = 0; i < 13; i++) {
      const mid = (lo + hi) * 0.5;
      if (radial(mid) > 1) lo = mid;
      else hi = mid;
    }
    return rim.y + Math.sqrt(Math.max(0, rim.tube ** 2 - ((lo + hi) * 0.5) ** 2)) + 0.001;
  }
  function pose(stage, angle, center, gait, extra = {}) {
    return { bath: true, stage, angle, center, gait, reach: 0, fold: 0, relax: 0, ...extra };
  }
  function bound(gait, y) {
    for (const {
      ankle: [x, h, z],
      hip,
    } of gait.feet) {
      const length = G.thigh + G.shin;
      y = Math.min(y, h + Math.sqrt(length * length - (x - hip[0]) ** 2 - z * z) - 0.002);
    }
    for (const foot of gait.feet) foot.hip[1] = 0;
    return G.articulate(gait.root, gait.feet, y);
  }

  // Two short steps, each with one stationary sole. Moving the root with
  // the foot mean keeps the stance knee within the measured link lengths.
  function approach(stage, u) {
    const feet = [fade((u - 0.02) / 0.44), fade((u - 0.54) / 0.44)];
    const span = planted - mark[1];
    const back = (feet[0] + feet[1]) * 0.5;
    const center = [rim.x, mark[1] + span * back];
    const gait = G.stand(null, { p: center, heading: 0 });
    const shift = 0.035 * Math.sin(u * 2 * Math.PI) * Math.sin(Math.PI * u);
    gait.root.x = shift;
    gait.root.lean += 0.04 * Math.sin(Math.PI * u) ** 2;
    for (const [i, foot] of gait.feet.entries()) {
      const z = span * (feet[i] - back);
      const lift = 0.048 * Math.sin(Math.PI * feet[i]);
      foot.hip[0] += shift;
      foot.ankle[1] += lift;
      foot.ankle[2] += z;
      foot.anchor[1] += z;
      foot.anchor[2] = lift;
      foot.swing = lift > 0.0001;
    }
    return pose(stage, 0, center, bound(gait, gait.y - 0.018 * Math.sin(Math.PI * u) ** 2));
  }

  function sit(stage, u) {
    const resting = stage === 'rest';
    const path = chair.path(resting ? 'lower' : stage, resting ? 1 : u);
    const rest = resting ? fade(Math.min(u, 1 - u) / 0.28) : 0;
    const back = depth * path.setback;
    const center = [rim.x, planted + back];
    const gait = G.stand(null, { p: [rim.x, planted], heading: 0 });
    const y = gait.y + (height - gait.y) * path.fold;
    gait.root.lean = path.lean + 0.062 * path.fold + 0.056 * rest;
    for (const foot of gait.feet) {
      foot.ankle[2] -= back;
      foot.anchor[1] -= back;
    }
    const seatHeight = (x, z) => support(center[0] + x, center[1] + z);
    return pose(stage, 0, center, bound(gait, y), {
      fold: path.fold,
      reach: fade(path.setback / 0.65),
      relax: rest * 0.27,
      seatHeight,
    });
  }

  function frame(action, heading = Math.PI) {
    const from = action.facing ?? heading;
    const times = timeline(from, action.bath);
    const [stage, u] = progress(times, action.phase ?? 0.5);
    if (stage === 'turn' || stage === 'return') {
      const enter = stage === 'turn',
        pivot = { heading: enter ? from : 0 };
      F.face(pivot, enter ? 0 : from, u * times.spin);
      const gait = G.stand(pivot.pivot, { p: mark, heading: pivot.heading });
      return pose(stage, pivot.heading, mark, gait, { facing: enter ? u : 1 - u });
    }
    if (stage === 'back' || stage === 'forward') return approach(stage, stage === 'back' ? u : 1 - u);
    return sit(stage, u);
  }
  function eye(pose, pitch) {
    const { center, angle, fold, gait } = pose;
    const lean = gait.root.lean;
    const shift = 0.53 * (Math.sin(lean) - Math.sin(0.035));
    return {
      p: [center[0], center[1] - shift],
      height: gait.y + 0.54314 + 0.53 * (Math.cos(lean) - Math.cos(0.035)),
      yaw: angle,
      pitch: pitch + (-0.255 - 0.19 * fold - 0.33 * (lean - 0.035) - pitch) * fade(pose.facing ?? 1),
    };
  }
  S.HomeBath = Object.freeze({ clock, timeline, progress, reading, support, frame, eye });
})(globalThis);
