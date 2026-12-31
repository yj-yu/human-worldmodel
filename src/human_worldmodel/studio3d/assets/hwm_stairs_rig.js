/* Stair motion in the fixed atlas. +Y is up, +Z is forward even
 * during descent. The two-foot fit runs in tools/evidence/stairs_fit.py.
 * Playback interpolates joint parameters, never skinned vertices. */
(function (S) {
  'use strict';
  const D = S.StairsData,
    G = S.GaitRig,
    A = G.skeleton;
  const {
    sidePoint,
    spine,
    pelvis,
    neck,
    first,
    kneecap,
    coordinates,
    arm,
    turn,
    qx,
    qy,
    qmul,
    orient,
    transform,
    add,
    sub,
    mul,
    norm,
    swing,
    point,
    clip,
  } = A;
  const deg = Math.PI / 180;
  const sides = [-1, 1];
  const keys = ['hip', 'knee', 'ankle', 'ball'];
  const limbs = sides.map((s) => {
    const [hip, knee, ankle, ball] = keys.map((k) => sidePoint(k, s));
    const center = ([y, z]) => [knee[0], y * 0.001, z * 0.001];
    return { s, hip, ankle, ball, axis: center(D.hinge), cap: center(D.cap) };
  });
  const sizes = D.groups.slice(0, 4).map((g) => g.rise);
  function nearest(rise) {
    if (!Number.isFinite(rise)) throw new RangeError('rise');
    return sizes.reduce((a, b) => (Math.abs(a - rise) <= Math.abs(b - rise) ? a : b));
  }
  function reference(direction = 'up', rise = 146, mode = 'flight') {
    const row = D.groups.find((g) => g.direction === direction && g.rise === rise);
    if (!row || !['flight', 'loop'].includes(mode)) throw new RangeError('stair setting');
    const { label, depth } = row,
      { knots, step } = row[mode];
    const ends = [0];
    for (const seconds of step) ends.push(ends[ends.length - 1] + seconds);
    const duration = ends[step.length],
      sign = direction === 'up' ? 1 : -1;
    return {
      direction,
      sign,
      rise,
      depth,
      label,
      loop: mode === 'loop',
      step,
      knots,
      ends,
      duration,
      cadence: (60 * step.length) / duration,
    };
  }
  function steps(g, seconds) {
    if (!Number.isFinite(seconds)) throw new RangeError('stair clock');
    if (g.loop) return (G.loop(seconds, g.duration) * 2) / g.duration;
    const t = clip(seconds, 0, g.duration);
    let i = 0;
    while (i < g.step.length - 1 && t >= g.ends[i + 1]) i++;
    return i + (t - g.ends[i]) / g.step[i];
  }
  function time(g, index) {
    if (!Number.isFinite(index)) throw new RangeError('step');
    if (g.loop) return (g.duration * index) / 2;
    const u = clip(index, 0, g.step.length),
      i = Math.min(Math.floor(u), g.step.length - 1);
    return g.ends[i] + g.step[i] * (u - i);
  }
  // Preserve the two-tread advance across both ends of a repeated
  // stride. A real four-riser pass instead uses its own end conditions.
  function sample(g, index) {
    if (!Number.isFinite(index)) throw new RangeError('step');
    const progress = g.loop ? G.loop(index, 2) : clip(index, 0, g.step.length);
    const f = progress * D.knotsPerStep;
    const { knots } = g,
      n = knots.length;
    const j = Math.floor(f),
      t = f - j;
    const at = (i, k) => {
      if (g.loop) {
        const value = knots[G.loop(i, n)][k];
        if (k > 1) return value;
        return value + 20 * Math.floor(i / n) * (k === 0 ? g.sign * g.rise : g.depth);
      }
      if (i < 0) return 2 * knots[0][k] - knots[1][k];
      if (i >= n) return 2 * knots[n - 1][k] - knots[n - 2][k];
      return knots[i][k];
    };
    function curve(k, scale = 0.01) {
      const a = at(j - 1, k),
        b = at(j, k),
        c = at(j + 1, k),
        d = at(j + 2, k);
      return scale * (b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))));
    }
    // Both surrounding knots must still be planted. Rounding to a
    // single knot would mark a foot as planted before touchdown.
    const mask = at(Math.floor(f + 1e-8), 22) & at(Math.ceil(f - 1e-8), 22);
    const yaw = curve(2),
      bank = curve(3);
    // Reserve 1 mm for tread lugs between the rounded
    // fit knots. This is a rendering tolerance, not measured clearance.
    const root = [curve(8, 0.0001), curve(0, 0.0001) + 0.001, curve(1, 0.0001)];
    const offset = g.loop
      ? [0, -g.sign * (2 + progress) * g.rise * 0.001, -(1 + progress) * g.depth * 0.001]
      : [0, -g.sign * 2 * g.rise * 0.001, -1.5 * g.depth * 0.001];
    const legs = sides.map((s, i) => ({
      thigh: curve(4 + 2 * i),
      flex: curve(5 + 2 * i),
      x: curve(9 + i, 0.0001),
      pitch: curve(11 + i),
      toe: curve(13 + i),
      reference: [curve(16 + 3 * i), curve(17 + 3 * i), curve(18 + 3 * i)],
      stance: !!(mask & (1 << i)),
    }));
    return {
      root: add(root, offset),
      offset,
      yaw,
      bank,
      legs,
      progress,
      tilt: curve(15),
      phase: G.loop(progress + (g.loop ? 0 : 1), 2) * 50,
    };
  }
  // Hinge coordinates are fitted to both native atlas knees. The
  // contact problem uses this same rigid transform (stairs_fit.py).
  // A common centre at the top of the shin would drive the tibial
  // plateau through the posterior femoral surface in deeper flexion.
  function solve(bones, side, leg) {
    const { hip, ankle, ball, s, axis, cap } = limbs[side];
    const h = point(bones[0], hip),
      bend = leg.flex * deg;
    const rotate = qx(bend);
    const clear = turn(qx(0.5 * bend), [0, -0.001 * D.hinge[2], 0]);
    const tibia = add(axis, clear);
    const reference = sub(add(tibia, turn(rotate, sub(ankle, axis))), hip);
    const thigh = leg.thigh * deg - Math.atan2(axis[2] - hip[2], hip[1] - axis[1]);
    const [, dy, dz] = turn(qx(-thigh), reference);
    const sx = leg.x - h[0];
    const factor = Math.sqrt((norm(reference) ** 2 - sx * sx) / (dy * dy + dz * dz));
    const line = [sx, factor * dy, factor * dz],
      p = add(h, line);
    const face = qy(s * deg * 6);
    const femur = qmul(swing(turn(face, reference), line), face);
    const start = first(s);
    bones[start] = transform(femur, hip, h);
    const k = point(bones[start], axis);
    bones[start + 1] = transform(qmul(femur, rotate), axis, point(bones[start], tibia));
    const align = (angle) => qmul(qy(s * deg * D.yaw), qmul(qx(-angle * deg), qy(-s * 0.4363)));
    bones[start + 2] = transform(align(leg.pitch), ankle, p);
    const met = point(bones[start + 2], ball);
    bones[start + 3] = transform(align(leg.toe), ball, met);
    // Preserve the 45% normalized rotation rule. Translation follows
    // its own arc, preventing the kneecap from leaving the groove.
    const local = patellar(leg.flex);
    const center = point(bones[start], add(cap, [0, 0, D.cap[2] * 0.001]));
    bones[kneecap(s)] = transform(qmul(femur, qx(local * deg)), cap, center);
    return { hip: h, knee: k, ankle: p, ball: met, stance: leg.stance };
  }
  function patellar(flex) {
    const half = (flex * deg) / 2;
    return (2 * Math.atan2(0.45 * Math.sin(half), 0.55 + 0.45 * Math.cos(half))) / deg;
  }
  // The source has lower-body angles. Use the level-walk arm rhythm
  // and a small forward lean for the unmeasured upper body.
  function trunk(bones, g, x) {
    const { root, yaw, bank, tilt, phase } = x;
    const posture = S.GaitData.speeds[2].motion.pose;
    const cycle = (key) => G.at(posture[key], phase);
    const lean = clip((g.sign === 1 ? 6.1 : 2.2) + 0.58 * (tilt - 10) + cycle('lean'), 1, 14);
    const counter = cycle('chest') * 0.58 - 0.44 * yaw;
    const shift = turn(orient((yaw + counter) * 0.5, lean, -cycle('sway')), sub(spine, pelvis));
    bones[0] = transform(orient(yaw, 0, bank), pelvis, root);
    bones[1] = transform(orient(counter, lean, -cycle('bend') - 0.15 * bank), spine, add(root, shift));
    const gaze = g.sign === 1 ? 6 : 14;
    bones[2] = transform(
      orient(0.17 * counter, gaze + 0.34 * lean, -0.16 * bank),
      neck,
      point(bones[1], neck),
    );
    for (const s of sides) {
      const side = s < 0 ? 'R' : 'L',
        swing = cycle(side + 'arm') * 1.08 - 3;
      const elbow = cycle(side + 'elbow') * 0.85 + 19;
      arm(bones, bones[1], { [side + 'arm']: swing, [side + 'elbow']: Math.max(swing + 15, elbow) }, s);
      // Turn the scan's anterior-facing palm inwards about the
      // forearm axis. Preserve both the wrist and elbow positions.
      const j = first(s) + 5,
        proximal = sidePoint('elbow', s);
      const axis = sub(sidePoint('wrist', s), proximal);
      const a = s * (0.514 + 0.042 * Math.sin(phase * 0.02 * Math.PI));
      const roll = [...mul(axis, Math.sin(a) / norm(axis)), Math.cos(a)];
      bones[j] = transform(qmul(bones[j], roll), proximal, point(bones[j], proximal));
    }
  }
  function pose(g, index) {
    const x = sample(g, index);
    const bones = Array(A.jointCount);
    trunk(bones, g, x);
    const markers = x.legs.map((leg, i) => solve(bones, i, leg));
    const packed = new Float32Array(bones.flat());
    return S.ReachRig.walk({
      ...x,
      markers,
      bones: packed,
      coordinates: coordinates(packed),
      signal: new Float32Array(16).fill(-1),
      activity: false,
      curl: 0.51,
    });
  }
  function frame(g, seconds) {
    return pose(g, steps(g, seconds));
  }
  function surface(g, z) {
    const k = Math.floor((z * 1000) / g.depth) + 1;
    return 0.001 * g.sign * g.rise * (g.loop ? k : clip(k, 0, 4));
  }
  S.StairsRig = Object.freeze({
    sizes,
    nearest,
    patellar,
    reference,
    steps,
    time,
    sample,
    pose,
    frame,
    surface,
  });
})(globalThis.HWMStudio);
