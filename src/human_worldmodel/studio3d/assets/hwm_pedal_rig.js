/* Seat, grips and left crank are fixed to a common metre frame.
 * A reference foot places its ball 18 mm above the pedal axle.
 * Upper body, mirrored right leg and handle grasp are illustrative. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    R = S.GaitRig,
    P = S.PedalModel,
    H = S.ReachRig;
  const {
    transform,
    sidePoint,
    first,
    kneecap,
    turn,
    point,
    qx,
    qy,
    qmul,
    orient,
    add,
    sub,
    blend,
    swing,
    coordinates,
    pelvis,
    neck,
  } = R.skeleton;
  const zero = [0, 0, 0],
    identity = [0, 0, 0, 1],
    rad = Math.PI / 180;
  // Match the foot's bind-space yaw to the pedal width. Transform the
  // platform in the same foot frame so there is no skating as it tilts.
  const toe = Math.asin(0.021 / Math.hypot(0.047, 0.097)) - Math.atan2(0.047, 0.097);
  function cleat(s) {
    return { base: add(sidePoint('ball', s), [0, -0.044, 0]), rotate: qy(s * toe) };
  }
  function leg(bones, s, theta) {
    const id = first(s);
    const h = sidePoint('hip', s),
      k = sidePoint('knee', s),
      a = sidePoint('ankle', s);
    const m = P.leg(s, theta);
    bones[id] = transform(swing(sub(k, h), sub(m.knee, m.hip)), h, m.hip);
    bones[id + 1] = transform(swing(sub(a, k), sub(m.ankle, m.knee)), k, m.knee);
    const foot = qmul(qx(-m.beta), cleat(s).rotate);
    bones[id + 2] = bones[id + 3] = transform(foot, a, m.ankle);
    bones[kneecap(s)] = blend(bones[id], bones[id + 1], 0.45);
    bones[s < 0 ? 36 : 37] = bones[id];
    return m;
  }
  // Angle offsets fitted to the reference mesh around an 18 mm radius
  // cylinder. These finger contacts are independent of the study data.
  const bar = {
    fingers: [
      [34.011, 30.525, 18.271, 4.578],
      [33.543, 47.096, 17.867, -1.243],
      [18.215, 52.275, 20.597, -2.121],
      [12.423, 47.157, 18.711, 1.349],
    ],
    thumb: [9.556, -20.51, 15.682, 5.528, 31.819, -32.406, 15.582, -11.791],
  };
  function hand(bones, s) {
    const center = [s * P.grip[0], P.grip[1], P.grip[2]];
    const rot = qmul(qy(Math.PI), qx(Math.PI * 0.5));
    const contact = [s * 0.007, -0.06564, 0.064646];
    const target = sub(center, turn(rot, contact));
    const arm = H.arm(bones, s, target, [s * 0.33, 1.17, 0.05], rot, true);
    return { ...arm, center };
  }
  function frame(percent) {
    const theta = percent * 0.01 * 2 * Math.PI;
    const bones = Array(H.joints);
    // Lean from the pelvis, small motion through the trunk. The head
    // compensates to keep the line of sight close to horizontal.
    const rock = Math.sin(theta - 0.28),
      lean = 17 + 0.7 * Math.cos(2 * theta);
    bones[0] = transform(qx(6 * rad), pelvis, P.seat);
    bones[1] = transform(orient(-1.3 * rock, lean, -1.85 * rock), pelvis, P.seat);
    bones[2] = transform(orient(-0.45 * rock, 4.4, -0.67 * rock), neck, point(bones[1], neck));
    const markers = [leg(bones, -1, theta + Math.PI), leg(bones, 1, theta)];
    const arms = [hand(bones, -1), hand(bones, 1)];
    bones[S.ReachProps.still] = transform(identity, zero, zero);
    bones[S.ReachProps.held] = transform(qx(theta), zero, P.shaft);
    // Finger transforms are assigned directly into the packed buffer.
    bones[H.mandible] = bones[2];
    const packed = new Float32Array(H.joints * 8);
    bones.forEach((value, i) => packed.set(value, 8 * i));
    H.closeHands(packed, bar);
    return {
      bones: packed,
      coordinates: coordinates(packed),
      markers,
      arms,
      props: S.PedalProps.mesh(),
      activity: false,
      signal: new Float32Array(16),
      riding: true,
      phase: percent,
    };
  }
  S.PedalRig = Object.freeze({ frame, cleat });
})(globalThis);
