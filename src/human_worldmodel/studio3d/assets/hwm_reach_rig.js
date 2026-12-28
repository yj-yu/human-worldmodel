/* Retarget a learned wrist path to the reference scan. Marker space,
 * rigid body geometry and contact corrections are kept separate. Only
 * raw marker-space forecasts were evaluated in the U-Limb experiment. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    R = S.GaitRig,
    P = S.ReachProps,
    Bind = S.ReachBinding;
  const {
    sidePoint,
    spine,
    pelvis,
    neck,
    first,
    kneecap,
    coordinates,
    transform,
    turn,
    qx,
    qy,
    qz,
    qmul,
    qnorm,
    orient,
    add,
    sub,
    mul,
    dot,
    norm,
    unit,
    mix,
    clip,
    smooth,
    swing,
    point,
    blend,
  } = R.skeleton;
  const deg = Math.PI / 180,
    identity = [0, 0, 0, 1],
    zero = [0, 0, 0];
  const mouth = [0.001, 1.539, 0.1];
  const right = -1;
  const seated = (p) => add(p, P.shift);
  const cache = new Map();
  // Reference palm faces +Z, thumb points along -X. A neutral grip
  // faces the midline with the thumb up and the fingers anterior.
  const palm = [-0.5, 0.5, -0.5, 0.5];
  function sameSide(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? b.map((v) => -v) : b;
  }
  function actionFor(shape) {
    return shape === 'food' ? 'apple' : shape;
  }
  function pathFor(shape) {
    const task = actionFor(shape);
    if (cache.has(task)) return cache.get(task);
    const states = Array.from({ length: 101 }, (_, i) => S.Reach.sample(task, i / 100));
    function peak(i, j, key) {
      let k = i;
      for (let n = i + 1; n <= j; n++) if (states[n].x[key] > states[k].x[key]) k = n;
      return k;
    }
    // Landmarks of the fitted path only. The markers have no contact
    // switches. Maximal height separates outward and return reaches.
    const lift = peak(0, 100, 1),
      grasp = peak(0, lift, 2),
      release = peak(lift, 100, 2);
    const samples = [0, grasp, lift, release, 100];
    const track = {
      task,
      seconds: S.ReachWeights.models[task].durations[2],
      phase: samples.map((i) => i / 100),
      anchors: samples.map((i) => states[i].x.slice(0, 3)),
    };
    cache.set(task, track);
    return track;
  }
  function body(bones, measured, elevation, sip, tilt) {
    const [dx, , dz] = measured.x.slice(6, 9).map((n) => n / 1000);
    const q = orient(clip(dz * 155, -6, 6), clip(3 + dz * 74 + 1.4 * elevation, 1, 9), -dx * 64);
    bones[0] = transform(identity, pelvis, seated(pelvis));
    bones[1] = transform(q, spine, seated(spine));
    const head = orient(-7 + 3 * sip, 10 * (1 - elevation) + 3 * elevation - tilt * 0.17, -2 * elevation);
    bones[2] = transform(head, neck, point(bones[1], neck));
    return point(bones[2], mouth);
  }
  function sit(bones, s) {
    const id = first(s),
      hip = sidePoint('hip', s),
      knee = sidePoint('knee', s),
      ankle = sidePoint('ankle', s);
    const h = seated(hip),
      delta = sub(knee, hip);
    // Place the shanks vertically under the seated knees. A pure
    // translation of each shank and foot preserves floor contact.
    const d = [s * 0.024, knee[1] - h[1], 0];
    d[2] = Math.sqrt(dot(delta, delta) - dot(d, d));
    const k = add(h, d);
    bones[id] = transform(swing(delta, d), hip, h);
    bones[id + 1] = transform(identity, knee, k);
    bones[id + 2] = bones[id + 3] = bones[id + 1];
    bones[kneecap(s)] = blend(bones[id], bones[id + 1], 0.45);
    return { hip: h, knee: k, ankle: point(bones[id + 2], ankle), stance: true };
  }
  // A two-link solve keeps the reference humerus and forearm lengths
  // fixed. Project the observed lateral elbow into the residual plane.
  function arm(bones, s, target, pole, hand, gripBar = false) {
    const id = first(s) + 4;
    const shoulder = sidePoint('shoulder', s),
      elbow = sidePoint('elbow', s),
      wrist = sidePoint('wrist', s);
    const origin = point(bones[1], shoulder);
    const dir = unit(sub(target, origin)),
      upper = sub(elbow, shoulder),
      lower = sub(wrist, elbow);
    const a = norm(upper),
      b = norm(lower),
      len = clip(norm(sub(target, origin)), Math.abs(a - b) + 0.002, a + b - 0.001);
    const along = (len * len + a * a - b * b) / (2 * len);
    const radial = Math.sqrt(Math.max(0, a * a - along * along));
    const hint = sub(pole, origin);
    const plane = unit(sub(hint, mul(dir, dot(dir, hint))));
    const e = add(add(origin, mul(dir, along)), mul(plane, radial));
    const w = add(origin, mul(dir, len));
    let armRot = swing(upper, sub(e, origin));
    if (gripBar) {
      const t = s * 0.28;
      armRot = qmul(armRot, [...mul(unit(upper), Math.sin(t)), Math.cos(t)]);
    }
    const foreDir = unit(sub(w, e));
    // Apply pronation as a twist around the forearm axis. Constrain
    // the remaining wrist swing without moving the wrist landmark.
    const rest = unit(lower),
      axis = turn(hand, rest);
    let q = qnorm(qmul(swing(axis, foreDir), hand));
    q = sameSide(armRot, q);
    if (gripBar) {
      const restFore = qmul(swing(turn(armRot, rest), foreDir), armRot);
      q = blend(restFore, sameSide(restFore, q), 0.4);
    }
    bones[id] = transform(armRot, shoulder, origin);
    bones[id + 1] = transform(q, elbow, e);
    bones[s < 0 ? 17 : 24] = transform(sameSide(q, hand), wrist, w);
    const elbowAngle = Math.acos(clip(dot(unit(sub(e, origin)), foreDir), -1, 1)) / deg;
    const wristAngle = Math.acos(clip(dot(axis, foreDir), -1, 1)) / deg;
    // A soft-tissue correction for the skin at the axilla. A fraction
    // of the rise of the elbow lifts the fold, with no joint motion.
    const rise = clip(e[1] - point(bones[1], elbow)[1], 0, 0.24);
    const lifted = add(origin, [0, rise * 0.96, rise * 0.31]);
    bones[s < 0 ? 38 : 39] = transform(bones[1].slice(0, 4), shoulder, lifted);
    bones[s < 0 ? 40 : 41] = transform(armRot, shoulder, lifted);
    return { shoulder: origin, elbow: e, wrist: w, elbowAngle, wristAngle };
  }
  // Grip fit for the reference skin, independent of movement timing.
  // offset in mm, palm pitch/roll/yaw, four sets of finger flexion
  // (MCP, PIP, DIP) + MCP spread, then thumb rotations in degrees.
  // These angles are offsets from the slightly flexed reference hand.
  const grips = {
    glass: {
      offset: [84.66, 17, 75.87],
      palm: [5.8, -6.56, 0.67],
      fingers: [
        [1.12, 16.64, 7.65, 3.35],
        [5.95, 22.38, 7.78, 2.8],
        [3.39, 19.49, 7.39, 2.81],
        [0.68, 15.55, 5.79, 2.77],
      ],
      thumb: [45.53, -24.77, -10.03, 5.02, 6.67, -6.27, 13.76, -3.04],
    },
    cup: {
      offset: [111.54, 13.77, 82.47],
      palm: [7.02, -2.25, -3.28],
      fingers: [
        [11.3, 24.62, 12.45, 3.91],
        [3.84, 21.36, 11.25, 3.69],
        [0.84, 19.5, 11.72, 3.68],
        [4.62, 19.52, 10.34, 2.88],
      ],
      thumb: [15.71, 10.38, -25.62, 38.12, 22.58, 12.68, 38.07, -19.75],
    },
    apple: {
      offset: [90.04, 6.63, 76.09],
      palm: [13.65, -17.86, 4.72],
      fingers: [
        [11.73, 37.49, 11.95, 4.03],
        [-1.02, 24.93, 8.54, 2.08],
        [-5.68, 19.85, 6.85, -0.38],
        [4.37, 18.57, 2.56, -5.41],
      ],
      thumb: [44.16, -23.18, -10.75, 7.45, 7.15, -7.53, 13.52, -2.11],
    },
    food: {
      offset: [92.56, -13.53, 86.22],
      palm: [7.76, -30, 6.62],
      fingers: [
        [5.89, 20.49, 4.07, 11.71],
        [-12.85, 20.95, 7.2, 6.03],
        [-7.34, 10.78, 5.3, -2.34],
        [-2.3, -2.69, -8.49, -12.94],
      ],
      thumb: [28.35, 1.46, -12.18, -3.59, 1.66, 7.02, 10.48, 2.63],
    },
  };
  function curl(bones, grip, shape, open) {
    function set(i, parent, joint, change) {
      const base = bones[parent];
      bones[i] = transform(qmul(base, change), joint, point(base, joint));
    }
    const k = grip * deg,
      { fingers, thumb } = grips[shape];
    Bind.digits.forEach(([id, mcp, pip, dip], i) => {
      const [a, b, c, d] = fingers[i];
      set(id, 17, mcp, qmul(qz(d * k), qx(-a * k + open * 0.17)));
      set(id + 1, id, pip, qx(-b * k + open * 0.25));
      set(id + 2, id + 1, dip, qx(-c * k + open * 0.12));
    });
    const [a, b, c, d, e, f, g, h] = thumb;
    set(
      21,
      17,
      Bind.thumbJoints[0],
      qmul(qy(a * k + 0.14 * open), qmul(qx(b * k - 0.397 * open), qz(c * k))),
    );
    set(22, 21, Bind.thumbJoints[1], qmul(qz(d * k), qmul(qy(e * k), qx(f * k))));
    set(23, 22, Bind.thumbJoints[2], qmul(qy(g * k), qx(h * k)));
  }
  function frame(shape, phase, { room = true, foodHalf } = {}) {
    // Match both the resting tray and the rim at the lips to the solid.
    const spec =
      shape === 'food' && foodHalf !== undefined ? { ...P.vessel.food, h: foodHalf } : P.vessel[shape];
    if (!Object.hasOwn(P.vessel, shape) || !Number.isFinite(phase)) throw new RangeError('motion');
    const track = pathFor(shape);
    const t = clip(phase, 0, 1),
      [, grasp, peak, release] = track.phase;
    const measured = S.Reach.sample(track.task, t);
    const k = t < grasp ? 0 : t < peak ? 1 : t < release ? 2 : 3;
    const a = track.anchors[k],
      b = track.anchors[k + 1],
      x = measured.x.slice(0, 3);
    const chord = sub(b, a);
    const rel = clip(dot(sub(x, a), chord) / dot(chord, chord), 0, 1);
    const u = (t - track.phase[k]) / (track.phase[k + 1] - track.phase[k]);
    const e = smooth(0, 1, 0.34 * u + 0.66 * rel);
    const residual = mul(sub(x, mix(a, b, rel)), 0.00074 * Math.sin(u * Math.PI) ** 2);
    const reach = k === 0 ? e : k === 3 ? 1 - e : 1;
    const rise = k === 1 ? e : k === 2 ? 1 - e : 0;
    const grip = smooth(grasp - 0.052, grasp, t) * (1 - smooth(release, release + 0.069, t));
    const contact = smooth(peak - 0.112, peak - 0.032, t) * (1 - smooth(peak + 0.037, peak + 0.116, t));
    const drink = shape === 'glass' || shape === 'cup';
    const tilt = drink
      ? 18 * rise +
        (shape === 'cup' ? 20 : 25) *
          smooth(peak - 0.056, peak + 0.018, t) *
          (1 - smooth(peak + 0.019, peak + 0.105, t))
      : 0;
    const bones = Array(Bind.joints);
    const lip = body(bones, measured, rise, contact, tilt);
    const markers = [sit(bones, -1), sit(bones, 1)];
    bones[36] = bones[3];
    bones[37] = bones[9];
    const resting = seated([-0.26, 1.165, 0.197]);
    const yaw = (3 * reach + (shape === 'cup' ? 54 : drink ? 50 : shape === 'apple' ? 69 : 61) * rise) * deg;
    // Present the free edge of the food, keeping the fingers clear of
    // the cheek. Keep each cup upright until it leaves the table.
    const angle = (drink ? tilt : -(shape === 'apple' ? 10 : 14) * rise) * deg;
    const bank = drink ? 0 : (shape === 'apple' ? 42 : 34) * rise * deg;
    const axis = qmul(qz(bank), qx(-angle));
    const rot = qmul(axis, qy(yaw));
    const rotAtRest = qy(3 * deg);
    const { offset, palm: twist } = grips[shape];
    const [pitch, roll, extra] = twist.map((x) => x * deg * reach);
    const gripRot = qmul(rot, qmul(qy(extra), qmul(qx(-pitch), qz(roll - 55 * (1 - reach) * deg))));
    const hand = qmul(gripRot, palm);
    const center = [
      shape === 'cup' ? -0.093 : -0.101,
      P.top + spec.h - (shape === 'apple' ? 0.00145 : 0),
      0.31,
    ];
    const restingOffset = mul(offset, 0.001);
    const carriedOffset = turn(rot, restingOffset);
    const gripAt = sub(center, turn(rotAtRest, restingOffset));
    let desired, prop;
    if (k === 0 || k === 3) {
      prop = center;
      const lift = Math.sin(reach * Math.PI);
      desired = add(
        mix(resting, gripAt, reach),
        add(residual, [-0.024 * lift - 0.014 * reach * (1 - grip), 0.06 * lift, -0.01 * lift]),
      );
    } else {
      const rim = drink
        ? turn(qx(-angle), [0, spec.h - 0.001, -spec.r + 0.001])
        : shape === 'apple'
          ? [0, 0.01, -spec.r + 0.001]
          : turn(axis, [0.0024, spec.h, -0.034]);
      const goal = add(sub(lip, rim), [0, 0, shape === 'apple' ? 0 : 0.0008]);
      const arc = Math.sin(rise * Math.PI) * (1 - contact);
      prop = add(
        mix(center, goal, rise + (1 - rise) * contact),
        add(mul(residual, 1 - contact), [-0.016 * arc, 0.014 * arc, 0.047 * arc]),
      );
      prop[1] = Math.max(prop[1], center[1]);
      desired = sub(prop, carriedOffset);
    }
    const position = add(
      point(bones[1], sidePoint('shoulder', right)),
      add(mul(measured.x.slice(3, 6), 0.00086), [0.021, -0.015, -0.041]),
    );
    const selected = arm(bones, right, desired, position, hand);
    curl(bones, grip, shape, reach * (1 - grip));
    arm(
      bones,
      1,
      seated([0.158, 1.133, 0.257]),
      seated([0.271, 1.12, 0.04]),
      qmul(qy(-31 * deg), qmul(qx(-0.235), qmul(qz(69 * deg), [-0.5, -0.5, 0.5, 0.5]))),
    );
    bones[P.still] = transform(identity, zero, zero);
    bones[P.held] = transform(k === 0 || k === 3 ? rotAtRest : rot, zero, prop);
    for (let i = 42; i < Bind.mandible; i++) bones[i] = bones[24];
    bones[Bind.mandible] = bones[2];
    const packed = new Float32Array(bones.flat());
    const pose = {
      bones: packed,
      markers,
      signal: new Float32Array(16),
      activity: false,
      coordinates: coordinates(packed),
      props: P.mesh(shape, room),
      shape,
      lip,
      prop,
      arm: selected,
      grip,
      tilt,
      contact,
      goal: desired,
      raw: measured,
      phase: t,
      stage: k === 0 ? 'reach' : contact > 0.48 ? 'sip' : k === 1 ? 'carry' : k === 2 ? 'place' : 'return',
    };
    if (drink) {
      const slope = Math.tan(angle);
      const full = spec.h - (shape === 'cup' ? 0.017 : 0.019);
      const maxTilt = (shape === 'cup' ? 38 : 43) * deg;
      const low = spec.h - 0.002 - (spec.r - 0.0035) * Math.tan(maxTilt);
      pose.sx = -Math.sin(yaw) * slope;
      pose.sz = Math.cos(yaw) * slope;
      pose.level = t >= peak + 0.018 ? low : Math.min(full, spec.h - 0.002 - (spec.r - 0.0035) * slope);
    }
    return pose;
  }
  // Reference arm for a comparison run without an intake at this time.
  function neutral(room = true) {
    const rest = frame('glass', 0, { room });
    return {
      ...rest,
      shape: null,
      stage: 'rest',
      prop: null,
      props: room ? P.mesh('empty') : null,
      raw: null,
    };
  }
  S.ReachRig = Object.freeze({ ...Bind, mouth, point, frame, arm, pathFor, actionFor, neutral });
})(globalThis);
