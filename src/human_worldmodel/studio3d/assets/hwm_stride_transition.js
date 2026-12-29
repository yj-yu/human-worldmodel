/* Connect standing, walking and running in the same scan-space skeleton.
 * The source strides are population profiles. Starts, stops and changes
 * of pace are geometric transitions, not measured force or EMG samples. */
(function (S) {
  'use strict';
  const R = S.GaitRig;
  const {
    sidePoint,
    pelvis,
    neck,
    spine,
    coordinates,
    first,
    kneecap,
    transform,
    point,
    blend,
    swing,
    add,
    sub,
    mul,
    dot,
    norm,
    unit,
    mix,
  } = R.skeleton;
  const origin = [0, 0, 0],
    neutral = [0, 0, 0, 1, 0, 0, 0, 0];
  const joint = (pose, j) => (pose ? pose.bones.subarray(8 * j, 8 * j + 8) : neutral);
  const ease = (t) => t * t * t * (10 + t * (6 * t - 15));
  const legKeys = ['hip', 'knee', 'ankle', 'ball'];
  const soles = new Map();
  // An ankle can turn out of the pitch plane on the way to standing.
  // Search the actual skin at both resolutions, grouped by toe weight.
  function samples(s) {
    if (soles.has(s)) return soles.get(s);
    const buckets = new Map();
    for (const quick of [false, true]) {
      const layer = S.Body.anatomy(quick).layers[0],
        v = layer.vertices,
        w = R.bind(layer);
      for (let i = 0, j = 0; i < v.length; i += 12, j += 8) {
        if (v[i] * s <= 0 || v[i + 1] > 0.046) continue;
        const toe = w[j + 6];
        if (!buckets.has(toe)) buckets.set(toe, []);
        buckets.get(toe).push(v[i], v[i + 1], v[i + 2]);
      }
    }
    const groups = Array.from(buckets, ([weight, values]) => ({
      toe: weight / 255,
      xyz: new Float32Array(values),
    }));
    soles.set(s, groups);
    return groups;
  }
  function bottom(s, ankle, toe) {
    let min = Infinity,
      contact;
    for (const group of samples(s)) {
      const { xyz: v, toe: t } = group;
      const q = t === 0 ? ankle : t === 1 ? toe : blend(ankle, toe, t);
      const [x, y, z, w] = q;
      const a = 2 * (x * y + w * z),
        b = 1 - 2 * (x * x + z * z),
        c = 2 * (y * z - w * x),
        d = point(q, origin)[1];
      let pick = -1;
      for (let i = 0; i < v.length; i += 3) {
        const h = a * v[i] + b * v[i + 1] + c * v[i + 2] + d;
        if (h < min) {
          min = h;
          pick = i;
        }
      }
      if (pick >= 0) contact = point(q, [v[pick], v[pick + 1], v[pick + 2]]);
    }
    return { min, contact };
  }
  function foot(s, from, to, t, rotation, position) {
    const j = first(s),
      [hip, knee, ankle, ball] = legKeys.map((key) => sidePoint(key, s));
    const below = (pose) => (pose ? bottom(s, joint(pose, j + 2), joint(pose, j + 3)).min : 0);
    const lift = Math.max(0, below(from) * (1 - t) + below(to) * t);
    const a = transform(rotation(j + 2), ankle, origin);
    const b = transform(rotation(j + 3), ball, point(a, ball));
    const { min, contact } = bottom(s, a, b);
    const goal = position(j + 2, ankle);
    goal[1] = lift - min;
    return {
      j,
      s,
      hip,
      knee,
      ankle,
      ball,
      goal,
      lift,
      support: add(goal, contact),
      upper: norm(sub(knee, hip)),
      lower: norm(sub(ankle, knee)),
    };
  }
  // Rotate the bending direction in the plane normal to hip-to-ankle.
  // A linear blend of knee positions would shorten both rigid segments.
  function kneePosition(leg, h, from, to, t) {
    const { j, hip, knee, ankle, goal, upper, lower } = leg;
    const axis = sub(goal, h),
      length = norm(axis),
      dir = unit(axis);
    const parallel = (length ** 2 + upper ** 2 - lower ** 2) / (2 * length);
    const height = Math.sqrt(Math.max(0, upper ** 2 - parallel ** 2));
    const pole = (pose) => {
      const a = point(joint(pose, j), hip);
      const v = sub(point(joint(pose, j), knee), a);
      const u = unit(sub(point(joint(pose, j + 2), ankle), a));
      const projected = sub(v, mul(u, dot(u, v)));
      // Preserve bend magnitude while selecting the plane. The almost
      // straight scan has a tiny medial offset which otherwise swings a
      // deeply flexed knee through the opposite leg during take-off.
      return sub(projected, mul(dir, dot(dir, projected)));
    };
    const p = unit(mix(pole(from), pole(to), t));
    return add(h, add(mul(dir, parallel), mul(p, height)));
  }
  function join(a, b, fraction) {
    // Re-solve steady endpoints too. A sub-millimetre difference between
    // the preview heel and the scan can otherwise pop a nearly straight
    // knee when switching from the transition to the normal gait cycle.
    if (fraction <= 0) b = a;
    if (fraction >= 1) a = b;
    if (!a && !b) return null;
    const t = a === b ? 0 : ease(fraction);
    const rotation = (j) => {
      const q = joint(a, j),
        p = joint(b, j);
      const flip = dot(q, p) + q[3] * p[3] < 0;
      return blend(q, flip ? p.map((x) => -x) : p, t).slice(0, 4);
    };
    const position = (j, p) => mix(point(joint(a, j), p), point(joint(b, j), p), t);
    const bones = new Float32Array(8 * R.skeleton.jointCount);
    const set = (i, q) => {
      bones.set(q, 8 * i);
      return q;
    };
    const legs = [-1, 1].map((s) => foot(s, a, b, t, rotation, position));
    const root = position(0, pelvis),
      q0 = rotation(0);
    const temp = transform(q0, pelvis, root);
    let drop = 0;
    for (const { hip, upper, lower, goal } of legs) {
      const [x, y, z] = sub(point(temp, hip), goal);
      drop = Math.max(drop, y - Math.sqrt(Math.max(0, (upper + lower - 1e-7) ** 2 - x * x - z * z)));
    }
    root[1] -= drop;
    const base = set(0, transform(q0, pelvis, root));
    const mid = position(1, spine);
    mid[1] -= drop;
    const thorax = set(1, transform(rotation(1), spine, mid));
    set(2, transform(rotation(2), neck, point(thorax, neck)));
    const markers = [];
    for (const leg of legs) {
      const { j, s, hip, knee, ankle, ball, goal: p, lift } = leg;
      const h = point(base, hip),
        k = kneePosition(leg, h, a, b, t);
      const thigh = set(j, transform(swing(sub(knee, hip), sub(k, h)), hip, h));
      const shin = set(j + 1, transform(swing(sub(ankle, knee), sub(p, k)), knee, k));
      const foot = set(j + 2, transform(rotation(j + 2), ankle, p));
      const ballPoint = point(foot, ball);
      set(j + 3, transform(rotation(j + 3), ball, ballPoint));
      set(kneecap(s), blend(thigh, shin, 0.45));
      const shoulder = sidePoint('shoulder', s),
        elbow = sidePoint('elbow', s);
      const arm = set(j + 4, transform(rotation(j + 4), shoulder, point(thorax, shoulder)));
      set(j + 5, transform(rotation(j + 5), elbow, point(arm, elbow)));
      markers.push({
        hip: h,
        knee: k,
        ankle: p,
        ball: ballPoint,
        contact: leg.support,
        stance: a === b ? a.markers[markers.length].stance : lift < 0.001,
      });
    }
    // Keep one set of shoulder, thigh and finger weights across the whole
    // motion. Changing the exterior mesh binding halfway through a blend
    // would jump the skin even though every joint is continuous.
    const body = { bones, markers, coordinates: coordinates(bones), motionSkin: true };
    if (a === b) return { ...a, ...body };
    const source = t < 0.5 ? a || b : b || a;
    const run = (a?.running ? 1 - t : 0) + (b?.running ? t : 0);
    const grip = (q) => q?.curl ?? (q?.running ? 1 : 0);
    const curl = (1 - t) * grip(a) + t * grip(b);
    return {
      ...body,
      signal: new Float32Array(R.sites.length).fill(-1),
      running: run >= 0.5,
      curl,
      activity: false,
      track: { ...source.track, transition: true },
    };
  }
  S.StrideTransition = Object.freeze({ join });
})(globalThis.HWMStudio);
