/* A local route and a single reversible *clock* for seeking. Walking,
 * sitting and reaching inside a visit never book distance or minutes.
 * The two directions of the turn use different HAPT rotation clocks.
 * All spatial contacts are authored for this room. See tools/evidence/BED.md. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    M = S.HomeMesh,
    F = S.HomeFootsteps,
    G = S.HomeGait,
    C = S.HomeChair;
  const pi = Math.PI,
    west = -pi / 2;
  const mark = S.HomeMap.stations.bed[0],
    corner = [2.293, mark[1]],
    edge = [corner[0], -2.366];
  const hipX = 2.659,
    seat = 0.802,
    hipY = 0.861,
    pillow = [3.075, -2.484];
  const clamp = (u) => Math.min(1, Math.max(0, u));
  const mix = (a, b, u) => a + (b - a) * u;
  const fade = (u, a = 0, b = 1) => {
    const t = clamp((u - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const arc = (u, a, b) => Math.sin(pi * clamp((u - a) / (b - a))) ** 2;
  const profile = S.BedMotion;
  function amount(direction, fraction) {
    const v = clamp(fraction) * 100,
      i = Math.min(99, Math.floor(v)),
      values = profile[direction].phase;
    return mix(values[i], values[i + 1], v - i);
  }
  function timeline(from = 0, sleep = true) {
    const cuts = [];
    let length = 0;
    function add(stage, seconds, meta = {}) {
      if (seconds > 0) cuts.push({ stage, start: length, seconds, ...meta });
      length += seconds;
    }
    function turn(point, heading, target) {
      const p = { heading };
      F.face(p, target, 0);
      if (p.pivot) add('turn', p.pivot.count * p.pivot.seconds, { point, heading, target });
    }
    function walk(p, q) {
      const guide = F.prepare(p, [q], 0);
      add('walk', F.duration(guide), { guide });
    }
    turn(mark, from, west);
    walk(mark, corner);
    turn(corner, west, 0);
    walk(corner, edge);
    turn(edge, 0, west);
    add('lower', C.seconds('lower'));
    add('slip', 1.19);
    if (sleep) {
      add('lie', profile.lie.seconds);
      add('cover', 1.87);
    }
    const rest = length;
    add('rest', sleep ? 4.6 : 2.1);
    const up = length;
    if (sleep) {
      add('open', 1.56);
      add('sit', profile.sit.seconds);
    }
    add('dress', 1.25);
    add('rise', C.seconds('rise'));
    turn(edge, west, pi);
    walk(edge, corner);
    turn(corner, pi, -west);
    walk(corner, mark);
    turn(mark, -west, from);
    return { rest, up, length, cuts, sleep };
  }
  function clock(cfg) {
    const times = timeline(cfg.facing, cfg.kind === 'asleep');
    return { ...C.warp(times, cfg.kept), times };
  }
  function progress(times, phase) {
    const t = times.length * clamp(phase);
    const cut = times.cuts.find((c) => t < c.start + c.seconds) ?? times.cuts.at(-1);
    return { ...cut, u: clamp((t - cut.start) / cut.seconds) };
  }

  // Same rounded boxes as the apartment. The front lip rolls off 42%
  // of the cushion height. Leave a millimetre for swelling of the seam.
  function rounded(x, z, cx, cz, w, h, d, level) {
    const r = h * 0.42;
    const dx = Math.max(0, Math.abs(x - cx) - w * 0.5 + r),
      dz = Math.max(0, Math.abs(z - cz) - d * 0.5 + r);
    const square = r * r - dx * dx - dz * dz;
    return square < 0 ? 0 : level + h / 2 - r + Math.sqrt(square) + 0.001;
  }
  function support(x, z) {
    return Math.max(
      rounded(x, z, 3.48, -2.202, 1.801, 0.239, 1.533, 0.565),
      rounded(x, z, 3.48, -2.67, 1.833, 0.151, 0.334, 0.659),
      rounded(x, z, 3.48, -1.835, 1.81, 0.072, 0.417, 0.681),
    );
  }
  function pose(stage, center, angle, gait, extra = {}) {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    return {
      stage,
      bed: true,
      center,
      angle,
      gait,
      fold: 0,
      reach: 0,
      relax: 0,
      recline: 0,
      quilt: 0,
      lids: 0,
      seatHeight: (x, z) => support(center[0] + x * c - z * s, center[1] + x * s + z * c),
      ...extra,
    };
  }
  // Sitting begins on the rim. Lift each foot out of its shoe only
  // after the weight settles, on the return put it back before rising.
  function seated(stage, u, sleep) {
    const moving = stage === 'lower' || stage === 'rise';
    const rest = stage === 'rest';
    const path = moving ? C.path(stage, u) : C.path('lower', 1);
    const back = (hipX - edge[0]) * path.setback;
    const center = [edge[0] + back, edge[1]];
    const gait = G.stand(null, { p: edge, heading: west });
    const y = mix(gait.y, seat, path.fold);
    const bare = stage === 'dress' ? 1 - u : stage === 'slip' ? u : rest ? 1 : 0;
    const relax = rest && !sleep ? 0.55 * arc(u, 0, 1) : 0;
    gait.root.lean = path.lean - 0.085 * relax + 0.077 * arc(bare, 0, 1);
    for (const foot of gait.feet) {
      const lift = fade(bare, foot.side < 0 ? 0.02 : 0.32, foot.side < 0 ? 0.68 : 0.98);
      foot.hip[1] = 0;
      foot.ankle[2] += -back + 0.072 * lift;
      foot.ankle[1] += 0.243 * lift;
      foot.anchor[1] -= back;
      foot.sock = lift;
      foot.pitch = -0.239 * lift;
    }
    return pose(stage, center, west, G.articulate(gait.root, gait.feet, y), {
      fold: path.fold,
      reach: fade(path.setback, 0, 0.72),
      relax,
      shoes: bare > 0,
    });
  }
  // The projected forward pole in upright gait degenerates as the leg
  // approaches horizontal. Rotate the pole with the chord instead.
  function knee(foot, turn) {
    const { hip, ankle, side } = foot;
    const axis = M.sub(ankle, hip),
      d = Math.hypot(...axis),
      [x, y, z] = axis;
    const h = Math.hypot(y, z);
    const out = 0.118 * side * (1 - turn),
      weight = fade(turn, 0, 0.16);
    const pole = [out, (-z / h) * weight, mix(-1, y / h, weight)];
    const dot = x * out + y * pole[1] + z * pole[2];
    const normal = M.unit(M.sub(pole, M.scale(axis, dot / (d * d))));
    const a = (G.thigh ** 2 - G.shin ** 2 + d * d) / (2 * d);
    const b = Math.sqrt(Math.max(0, G.thigh ** 2 - a * a));
    foot.knee = M.add(hip, M.add(M.scale(axis, a / d), M.scale(normal, b)));
    const shin = M.sub(foot.knee, ankle);
    foot.pitch = mix(-0.239, Math.atan2(shin[2], shin[1]) - 0.134, fade(turn, 0, 0.22));
  }
  function orientation(q) {
    return {
      angle: west * (1 + fade(q, 0.203, 0.823)),
      lean: mix(0.081, -pi / 2, fade(q, 0.041, 0.974)),
      chest: -0.164 * arc(q, 0.024, 0.785),
      bend: -0.281 * arc(q, 0.014, 0.679),
    };
  }

  // Tilting the chest and turning toward the pillow overlap in the
  // middle. Calibrate the total rotation actually traced by this rig,
  // then invert that distance so the HAPT clock drives the trunk.
  const samples = 512;
  let lengths;
  function rotationArc() {
    const a = new Float64Array(samples + 1);
    let last;
    for (let i = 0; i <= samples; i++) {
      const { angle, lean, chest, bend } = orientation(i / samples);
      const axes = M.basis(chest - angle, bend, -lean);
      if (last) {
        // ||R-S||_F = 2 sqrt(2) sin(theta/2) for a relative rotation theta.
        let square = 0;
        for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) square += (axes[j][k] - last[j][k]) ** 2;
        a[i] = a[i - 1] + 2 * Math.asin(Math.sqrt(square / 8));
      }
      last = axes;
    }
    for (let i = 1; i <= samples; i++) a[i] /= a[samples];
    // The shoulders are nearly still while the hands and feet begin
    // moving. A raw inverse would jump across either flat end. Match
    // the interior slope at the first knot beyond 1% of travel and
    // use a cubic with zero endpoint speed for each transition.
    let first = 1,
      lastKnot = samples - 1;
    while (a[first] < 0.01) first++;
    while (a[lastKnot] > 0.99) lastKnot--;
    return { a, first, lastKnot };
  }
  function join(u, end, slope) {
    return (u * u * (end * (3 - 2 * u) + slope * (u - 1))) / samples;
  }
  function recline(f) {
    if (f <= 0 || f >= 1) return clamp(f);
    const { a, first, lastKnot } = (lengths ??= rotationArc());
    if (f < a[first]) return join(f / a[first], first, a[first] / (a[first + 1] - a[first]));
    if (f > a[lastKnot]) {
      const span = 1 - a[lastKnot];
      return 1 - join((1 - f) / span, samples - lastKnot, span / (a[lastKnot] - a[lastKnot - 1]));
    }
    let lo = first,
      hi = lastKnot;
    while (hi - lo > 1) {
      const m = (hi + lo) >> 1;
      if (a[m] < f) lo = m;
      else hi = m;
    }
    return (lo + (f - a[lo]) / (a[hi] - a[lo])) / samples;
  }
  function onBed(stage, u, q, quilt, reach, awake) {
    // Lean back onto the north elbow before bringing the farther leg
    // across the mattress. The nearer heel clears the edge first.
    const { angle, lean, chest, bend } = orientation(q);
    const slide = fade(q, 0.025, 0.848);
    const center = [mix(hipX, pillow[0], slide), mix(edge[1], pillow[1], slide)];
    const gait = G.stand(null, { p: edge, heading: west });
    const y = mix(seat, hipY, fade(q, 0.044, 0.675)) - 0.033 * arc(q, 0.001, 0.612);
    const head = fade(q, 0.573, 1);
    // Keep the eyelids on the short motion clock. One blink must not
    // take a fixed fraction of an eight-hour visit.
    const eyes = awake
      ? 0
      : stage === 'rest'
        ? 1
        : stage === 'cover'
          ? fade(u, 0.692, 0.994)
          : stage === 'open'
            ? 1 - fade(u, 0.006, 0.296)
            : 0;
    Object.assign(gait.root, { lean, chest, bend });
    for (const foot of gait.feet) {
      const { side } = foot;
      const r = q - side * 0.032 * arc(q, 0, 1);
      const radius = hipX - edge[0] - 0.072 + 0.127 * fade(r, 0, 0.34) + 0.448 * fade(r, 0.196, 0.952);
      const height = 0.34 + 0.622 * fade(r, 0.054, 0.501) - 0.145 * fade(r, 0.537, 0.956);
      foot.hip[1] = 0;
      foot.ankle = [side * mix(0.084, 0.115, fade(q, 0.1, 0.63)), height, -radius];
      foot.toeOut = -side * mix(0.055, 0.203, fade(q, 0.486, 0.95));
      foot.sock = 1;
      foot.anchor = [foot.ankle[0], -radius, height - 0.08];
    }
    G.articulate(gait.root, gait.feet, y);
    gait.y = y;
    for (const foot of gait.feet) knee(foot, q);
    return pose(stage, center, angle, gait, {
      shoes: true,
      fold: 1,
      reach: 1,
      recline: q,
      quilt,
      grasp: reach,
      lids: eyes,
      skull: [0, mix(0.684, 0.658, head), mix(-0.022, -0.078, head)],
      yaw: -gait.root.chest * 0.83 + head * mix(0.061, -0.13, eyes),
      roll: -gait.root.bend * 0.79 - 0.084 * head,
      pitch:
        mix(-0.0189 + 0.47 * (0.081 - 0.035), mix(-0.16, -0.105, eyes), head) - 0.27 * arc(q, 0.117, 0.905),
    });
  }
  function frame(action, heading = 0) {
    const times = timeline(action.facing ?? heading, action.kind === 'asleep');
    const { stage, point, heading: from, target, seconds, guide, u } = progress(times, action.phase ?? 0.5);
    if (stage === 'turn') {
      const p = { heading: from };
      F.face(p, target, u * seconds);
      return pose(stage, point, p.heading, G.stand(p.pivot, { p: point, heading: p.heading }));
    }
    if (stage === 'walk') {
      const s = F.sample(guide, u);
      const gait = G.frame(s.phase, s);
      // The walkway blends double support more softly than a pivot does.
      // Match the standing hip height at both seams while feet stay fixed.
      const settle = 1 - fade(Math.min(u, 1 - u), 0, 0.085);
      if (settle) {
        const y = mix(gait.y, G.stand(null, s).y, settle);
        for (const f of gait.feet) f.hip[1] -= gait.y;
        G.articulate(gait.root, gait.feet, y);
        gait.y = y;
      }
      return pose(stage, s.p, s.heading, gait, { walking: true });
    }
    if (stage === 'lie' || stage === 'sit') {
      const f = amount(stage, u),
        q = recline(stage === 'lie' ? f : 1 - f);
      return onBed(stage, u, q, 0, 0, true);
    }
    if (stage === 'cover' || stage === 'open' || (stage === 'rest' && times.sleep)) {
      const f = stage === 'open' ? 1 - u : stage === 'rest' ? 1 : u;
      return onBed(stage, u, 1, fade(f, 0.175, 0.846), fade(f, 0, 0.2) * fade(1 - f, 0, 0.191), action.awake);
    }
    return seated(stage, u, times.sleep);
  }
  // The ribbed waistband and shirt rotate with the chest while the seat
  // stays horizontal. Compress their underside against the rounded edge
  // just as HomeAvatar does for trouser panels. Points are now in metres
  // in the room, and no changes feed back into the shared clothing mesh.
  function tuck(patches, start) {
    for (let i = start; i < patches.length; i++) {
      const a = patches[i].points;
      for (let j = 0; j < a.length; j += 6) {
        if (a[j + 1] > 0.74) continue;
        const level = support(a[j], a[j + 2]);
        if (a[j + 1] < level) a[j + 1] = level;
      }
    }
  }
  function stance() {
    return pose('stand', edge, west, G.stand(null, { p: edge, heading: west }));
  }
  const grips = new Map();
  function restingHand(side) {
    if (!grips.has(side)) {
      const p = seated('slip', 1, true),
        f = p.gait.feet[side > 0 ? 1 : 0];
      const axes = M.basis(0, 0, -p.gait.root.lean);
      const shoulder = M.add([0, p.gait.y, 0], M.apply([side * 0.168, 0.45, 0], axes));
      grips.set(side, C.arm(p, f, shoulder));
    }
    return grips.get(side);
  }
  // Solve both links on their intersection circle. During the first
  // lean the north hand braces, the other follows the outside of the
  // moving thigh. The hands take successive holds on the same hem.
  function arm(p, foot, shoulder) {
    if (p.walking) {
      const x = p.gait.root.x + 0.231 * foot.side;
      const upper = Math.sqrt(0.28 ** 2 - (x - shoulder[0]) ** 2);
      const elbow = [x, shoulder[1] - upper * Math.cos(foot.arm), shoulder[2] - upper * Math.sin(foot.arm)];
      const wrist = [x, elbow[1] - 0.261 * Math.cos(foot.elbow), elbow[2] - 0.261 * Math.sin(foot.elbow)];
      const pitch = (-0.25 * (0.449 - foot.elbow)) / 0.493;
      return {
        elbow,
        wrist,
        pitch,
        tip: [x - 0.022 * foot.side, wrist[1] - 0.144, wrist[2] - 0.018 - 0.136 * pitch],
      };
    }
    if (!p.recline) return C.arm(p, foot, shoulder);
    const q = p.recline,
      side = foot.side;
    const { add, sub, scale, unit } = M;
    const seated = restingHand(side);
    const from = seated.wrist;
    const end = [0.122 * side, 1.067, 0.125 + 0.041 * side];
    const brace = side > 0 ? [0.363, 0.792, -0.086] : [-0.352, 1.205, -0.107];
    const reach = fade(q, 0.0, side > 0 ? 0.294 : 0.306),
      settle = fade(q, 0.334, 0.881);
    const wrist = from.map((v, i) => mix(mix(v, brace[i], reach), end[i], settle));
    wrist[1] += side < 0 ? 0.092 * arc(q, 0.18, 0.603) : 0.019 * arc(q, 0.15, 0.339);
    wrist[2] += side > 0 ? 0.184 * arc(q, 0.143, 0.672) : 0;
    const grasp = p.grasp * (side < 0 ? 1 - fade(p.quilt, 0.38, 0.72) : fade(p.quilt, 0.268, 0.548));
    if (grasp) {
      const pinch = S.HomeQuilt.pinch(p.quilt, side);
      for (let i = 0; i < 3; i++) wrist[i] = mix(wrist[i], pinch[i], grasp);
    }
    const vect = sub(wrist, shoulder),
      axis = unit(vect);
    const d = Math.min(0.538, Math.max(0.07, Math.hypot(...vect)));
    const along = (0.28 ** 2 - 0.261 ** 2 + d * d) / (2 * d);
    const pole = [0.228 * side, -0.22, 0.32].map((v, i) =>
      mix(v, [0.477 * side, -0.093, -0.038][i], fade(q, 0.005, 0.506)),
    );
    const dot = pole.reduce((sum, v, i) => sum + axis[i] * v, 0);
    const normal = unit(sub(pole, scale(axis, dot)));
    const elbow = add(shoulder, add(scale(axis, along), scale(normal, Math.sqrt(0.28 ** 2 - along ** 2))));
    const hand = add(shoulder, scale(axis, d));
    const yaw = side * (0.413 * settle + 0.103 * reach) * (1 - 0.71 * grasp);
    const pitch = mix(seated.pitch, -0.12, fade(q, 0, 0.06)) + 0.067 * arc(q, 0.034, 0.53);
    const tip = add(hand, M.apply([-0.022 * side, -0.009, -0.138], M.basis(yaw, 0, pitch)));
    return { elbow, wrist: hand, tip, pitch, yaw };
  }
  // A first-person eye follows the moving torso. Leave a narrow margin
  // above the shirt when the gaze falls toward the duvet.
  function eye(p, pitch) {
    const { root, y } = p.gait,
      q = p.recline;
    const shoulder = M.apply([0, 0.535, 0], M.basis(root.chest, root.bend, -root.lean));
    const [x, h, z] = M.apply(shoulder, M.basis(-p.angle, 0, 0));
    return {
      p: [p.center[0] + x, p.center[1] + z],
      height: y + h + 0.009 + 0.243 * q,
      yaw: p.angle - 0.1 * q,
      pitch: mix(mix(pitch, -0.47, p.fold), 0.26, q),
    };
  }
  S.HomeBed = Object.freeze({ frame, arm, eye, stance, tuck, timeline, progress, clock, amount, support });
})(globalThis);
