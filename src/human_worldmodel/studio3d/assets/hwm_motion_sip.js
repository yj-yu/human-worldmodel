/* One representative reach-to-drink on the moving day. The day solver
 * retains control of all intake amounts and minute boundaries. */
(function (S) {
  'use strict';
  const K = S.GaitRig.skeleton;
  const { add, sub, point, sidePoint, first, transform, smooth, clip, blend, spine, neck, coordinates } = K;
  const R = S.ReachRig,
    P = S.ReachProps;
  const fade = 0.86;
  const path = () => R.pathFor('glass');
  const total = () => path().seconds + 2 * fade;
  const peak = () => fade + path().phase[2] * path().seconds;
  const get = (a, j) => a.subarray(8 * j, 8 * j + 8);
  // Arms and fingers share a joint at both ends of each rotation. Blending
  // independent translations here would pull the wrist off the forearm.
  function articulated(rest, source, w) {
    const bones = rest.bones.slice();
    function join(j, parent, pivot) {
      const a = Array.from(get(rest.bones, j).subarray(0, 4));
      // The free hand keeps its seated joint angles as its shoulder moves.
      const free = j === 13 || j === 14 || j === 24 || j >= 42;
      const b = free ? a : Array.from(get(source.bones, j).subarray(0, 4));
      const dot = a.reduce((v, x, k) => v + x * b[k], 0);
      const q = blend(a, dot < 0 ? b.map((x) => -x) : b, w);
      bones.set(transform(q, pivot, point(get(bones, parent), pivot)), j * 8);
    }
    join(1, 0, spine);
    join(2, 1, neck);
    bones.set(get(bones, 2), 8 * R.mandible);
    for (const side of [-1, 1]) {
      const arm = first(side) + 4;
      const palm = side < 0 ? 17 : 24;
      join(arm, 1, sidePoint('shoulder', side));
      join(arm + 1, arm, sidePoint('elbow', side));
      join(palm, arm + 1, sidePoint('wrist', side));
      for (const [i, ...joints] of S.ReachBinding.fingerPivots) {
        let parent = palm;
        joints.forEach(([x, y, z], k) => {
          const j = side === -1 ? i + k : S.ReachBinding.opposite(i + k);
          join(j, parent, [-side * x, y, z]);
          parent = j;
        });
      }
      const chest = get(bones, 1),
        upper = get(bones, arm);
      const shoulder = sidePoint('shoulder', side),
        elbow = sidePoint('elbow', side);
      const lift = w * clip(point(upper, elbow)[1] - point(chest, elbow)[1], 0, 0.24);
      const pivot = add(point(chest, shoulder), [0, lift * 0.96, lift * 0.31]);
      for (const [id, from] of [
        [side < 0 ? 38 : 39, chest],
        [side < 0 ? 40 : 41, upper],
      ])
        bones.set(transform(Array.from(from.subarray(0, 4)), shoulder, pivot), 8 * id);
    }
    return bones;
  }
  function reach(rest, elapsed, shape = 'glass', foodHalf) {
    if (!Number.isFinite(elapsed) || !rest?.seated) throw RangeError('seated sip');
    const seconds = R.pathFor(shape).seconds;
    const duration = seconds + 2 * fade;
    const t = clip(elapsed, 0, duration);
    const phase = clip((t - fade) / seconds, 0, 1);
    const w = smooth(0, fade, Math.min(t, duration - t));
    const source = R.frame(shape, phase, { room: 'tray', foodHalf });
    const bones = articulated(rest, source, w);
    const origin = point(get(bones, 0), spine);
    const shift = sub(origin, point(get(source.bones, 0), spine));
    // The upper body and cup use precisely the same change of frame.
    // Keep the fixed tray flat while the liquid surface counter-rotates.
    const prop = add(source.prop, shift);
    const rotation = Array.from(get(source.bones, P.held).subarray(0, 4));
    bones.set(transform(rotation, [0, 0, 0], prop), 8 * P.held);
    bones.set(transform([0, 0, 0, 1], [0, 0, 0], shift), 8 * P.still);
    const lip = point(get(bones, 2), R.mouth);
    const stage = t < fade ? 'prepare' : t > duration - fade ? 'rest' : source.stage;
    return { bones, source, phase, t, lip, prop, stage };
  }
  function pose(rest, elapsed) {
    const { bones, source, phase, t, lip, prop, stage } = reach(rest, elapsed);
    return {
      ...rest,
      bones,
      coordinates: coordinates(bones),
      props: source.props,
      level: source.level,
      sx: source.sx,
      sz: source.sz,
      drink: {
        stage,
        phase,
        elapsed: t,
        lip,
        prop,
        contact: source.contact,
        grip: source.grip,
        tilt: source.tilt,
      },
    };
  }
  function clips(run, windows, lower, rise) {
    const drinks = [];
    for (const e of run.events) {
      if (e.kind !== 'water' || drinks.some((d) => d.at === e.at)) continue;
      let start = e.at * 60;
      for (const [, last] of windows) if (last === start) start += lower;
      const end = start + total();
      if (end > run.n * 60 || windows.some(([a, b]) => start < b + lower && end > a - rise)) continue;
      if (
        run.events.some(
          (other) =>
            (other.kind === 'asleep' || other.kind === 'void' || S.Dynamics.events[other.kind].exercise) &&
            start < (other.at + (other.duration || 1)) * 60 &&
            end > 60 * other.at,
        )
      )
        continue;
      const amount = run.events.reduce((n, r) => n + (r.kind === 'water' && r.at === e.at ? r.amount : 0), 0);
      drinks.push({ at: e.at, amount, start, peak: start + peak(), end });
    }
    return drinks.sort((a, b) => a.start - b.start);
  }
  function moment(k) {
    const i = { grasp: 1, contact: 2, release: 3 }[k];
    return i ? fade + path().phase[i] * path().seconds : 0;
  }
  // A shared minute need not mean simultaneous contact. An added
  // walking bout can end at that minute on just one side. Show all
  // of both gestures and use the later contact for the jump controls.
  function paired(a, b) {
    const combined = new Map();
    for (const [side, drinks] of [
      ['A', a],
      ['B', b],
    ])
      for (const e of drinks) {
        const row = combined.get(e.at);
        if (!row) {
          combined.set(e.at, { at: e.at, start: e.start, end: e.end, peak: e.peak, side, [side]: e });
          continue;
        }
        row.side = 'A+B';
        row[side] = e;
        row.start = Math.min(row.start, e.start);
        row.end = Math.max(row.end, e.end);
        row.peak = Math.max(row.peak, e.peak);
      }
    return [...combined.values()].sort((a, b) => a.at - b.at);
  }
  S.MotionSip = Object.freeze({ clips, paired, pose, peak, total, moment, reach, fade });
})(globalThis.HWMStudio);
