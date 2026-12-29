/* Retarget the normalized COMFI transfer paths used in HomeChair to the
 * atlas. The two soles stay in bind space from sitting through lift-off.
 * This changes only the pose. No extra exercise is added to the day. */
(function (S) {
  'use strict';
  const identity = [0, 0, 0, 1];
  let rest, mount;
  // Match MotionSip's change of frame once at rest. Never parent the
  // stool to the rotating pelvis, fingertips or the moving hand.
  function support(pose) {
    const P = S.ReachProps;
    if (!mount) {
      const { transform, point, spine, add, sub } = S.GaitRig.skeleton;
      const offset = sub(point(pose.bones.subarray(0, 8), spine), add(spine, P.shift));
      mount = transform(identity, [0, 0, 0], offset);
    }
    pose.bones.set(mount, 8 * P.still);
    pose.props = P.mesh('empty', 'stool');
    return pose;
  }
  function transfer(direction, fraction) {
    const { fold, setback, lean } = S.HomeChair.path(direction, fraction);
    const R = S.GaitRig;
    const {
      sidePoint,
      spine,
      pelvis,
      neck,
      first,
      kneecap,
      coordinates,
      transform,
      qx,
      qy,
      qz,
      qmul,
      add,
      sub,
      mul,
      dot,
      norm,
      unit,
      mix,
      clip,
      swing,
      point,
      blend,
    } = R.skeleton;
    const bones = new Float32Array(R.skeleton.jointCount * 8);
    function set(j, q) {
      bones.set(q, 8 * j);
      return q;
    }
    const shift = [0, -0.367 * fold, -0.398 * setback];
    // Keep the original leg length even when setback and height peak at
    // slightly different times. Both legs are symmetric in the bind pose.
    const h = sidePoint('hip', 1),
      k = sidePoint('knee', 1),
      a = sidePoint('ankle', 1);
    const upper = norm(sub(k, h)),
      lower = norm(sub(a, k));
    const [dx, dy, dz] = sub(add(h, shift), a);
    shift[1] -= Math.max(0, dy - Math.sqrt((upper + lower) ** 2 - dx * dx - dz * dz));
    const tilt = lean - 0.035;
    const base = set(0, transform(qx(0.43 * tilt), pelvis, add(pelvis, shift)));
    const chest = set(1, transform(qx(tilt), spine, point(base, spine)));
    set(2, transform(qx(0.6 * tilt + 0.048 * fold), neck, point(chest, neck)));
    const markers = [];
    for (const side of [-1, 1]) {
      const joint = (name) => sidePoint(name, side);
      const j = first(side),
        hip = joint('hip'),
        knee = joint('knee'),
        ankle = joint('ankle');
      const top = point(base, hip),
        target = sub(ankle, top),
        length = norm(target),
        axis = unit(target);
      const along = (upper ** 2 - lower ** 2 + length ** 2) / (2 * length);
      const radius = Math.sqrt(Math.max(0, upper ** 2 - along ** 2));
      // Start exactly at the reference knee. Resolve its pole toward the
      // front as the femur rotates. No linear shortening of limb segments.
      const legAxis = unit(sub(ankle, hip));
      const delta = sub(knee, hip);
      const neutral = unit(sub(delta, mul(legAxis, dot(delta, legAxis))));
      const hint = mix(neutral, [side * 0.13, 0, 1], clip(12 * (setback + fold), 0, 1));
      const pole = unit(sub(hint, mul(axis, dot(hint, axis))));
      const bend = add(top, add(mul(axis, along), mul(pole, radius)));
      const thigh = set(j, transform(swing(delta, sub(bend, top)), hip, top));
      const shin = set(j + 1, transform(swing(sub(ankle, knee), sub(ankle, bend)), knee, bend));
      const fixed = transform(identity, ankle, ankle);
      set(j + 2, fixed);
      set(j + 3, fixed);
      set(kneecap(side), blend(thigh, shin, 0.45));
      markers.push({ hip: top, knee: bend, ankle, ball: joint('ball'), stance: true });
      // The hands clear the knee on the way up. The free arms hang in
      // the neutral frame at both gait joins. Their path is illustrative.
      const shoulder = joint('shoulder'),
        elbow = joint('elbow');
      const flex = clip(0.66 * fold + 0.34 * setback, 0, 1);
      const humerus = qmul(qz(side * 0.06 * flex), qx(-0.05 * flex - 0.21 * tilt));
      const forearm = qmul(qy(-side * 0.49 * flex), qx(-0.82 * flex - 0.38 * tilt));
      const upperArm = set(j + 4, transform(humerus, shoulder, point(chest, shoulder)));
      set(j + 5, transform(forearm, elbow, point(upperArm, elbow)));
    }
    const pose = S.ReachRig.walk({
      bones,
      markers,
      coordinates: coordinates(bones),
      signal: new Float32Array(R.sites.length).fill(-1),
      motionSkin: true,
      activity: false,
      curl: 0.11 * fold,
      seated: fold,
    });
    return pose;
  }
  function compile(run, day = false) {
    const incline = S.Incline.sampler(run);
    const base = S.LiveMotion.compile(
      run,
      day
        ? (i) => incline(i) ?? (run.data.stepRate[i + 1] > 0 ? S.WorldStride.sample(run, i + 1) : null)
        : incline,
    );
    const asleep = day ? run.events.filter((e) => e.kind === 'asleep') : [];
    const windows = base.bouts.map(({ start, end }) => [60 * start, 60 * end]);
    const rise = S.HomeChair.seconds('rise'),
      lower = S.HomeChair.seconds('lower');
    const drinks = day ? S.MotionSip.clips(run, windows, lower, rise) : [];
    function frame(seconds, activity = false) {
      const out = base.frame(seconds, activity);
      if (out.item) return day && out.bout?.kind === 'run' ? { ...out, posture: 'run' } : out;
      const t = out.state.seconds;
      if (day && (out.bout || asleep.some((e) => t >= 60 * e.at && t < 60 * (e.at + e.duration))))
        return { ...out, posture: 'neutral' };
      rest ??= support(transfer('rise', 0));
      for (const [start, end] of windows) {
        if (t >= start - rise && t < start)
          return { ...out, posture: 'rise', pose: support(transfer('rise', 1 - (start - t) / rise)) };
        if (t >= end && t < end + lower)
          return { ...out, posture: 'lower', pose: support(transfer('lower', (t - end) / lower)) };
      }
      const serving = drinks.find((d) => d.start <= t && t <= d.end);
      if (serving) {
        const pose = S.MotionSip.pose(rest, t - serving.start);
        return { ...out, posture: 'drink', pose, serving };
      }
      return { ...out, posture: 'seated', pose: rest };
    }
    return Object.freeze({ ...base, drinks, frame });
  }
  S.SitMotion = Object.freeze({ transfer, compile });
})(globalThis.HWMStudio);
