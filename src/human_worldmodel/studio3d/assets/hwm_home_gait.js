/* Retarget Schreiber & Moissenet, 2019, comfortable walking (C4).
 * Marker-derived angles and timings, CC BY 4.0. See tools/evidence/OVERGROUND.md
 * for data provenance, tools/atlas/HOME.md for the apartment rig. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const data = S.WalkwayMotion.speeds.find((g) => g.condition === 'C4').motion;
  const tau = 2 * Math.PI,
    deg = tau / 360,
    stride = 1.32;
  const thigh = 0.441,
    shin = 0.433;
  const clamp = (u) => Math.max(0, Math.min(1, u));
  const smooth = (t) => {
    const x = clamp(t);
    return x * x * (3 - 2 * x);
  };
  const mix = (a, b, t) => a + (b - a) * t;
  const wrap = (t) => t - Math.floor(t);
  // The movement controller starts in mid-swing. Its +1/4 turn is right
  // heel strike. Interpolate periodic samples with a common seam tangent.
  const cycle = (phase) => wrap(phase / tau + 0.75);
  function read(channel, t) {
    const series = data.pose[channel];
    const q = wrap(t) * series.length;
    const i = Math.floor(q),
      x = q - i,
      n = series.length;
    const a = series[(i + n - 1) % n],
      b = series[i % n],
      c = series[(i + 1) % n],
      d = series[(i + 2) % n];
    return b + 0.5 * x * (c - a + x * (2 * a - 5 * b + 4 * c - d + x * (3 * (b - c) + d - a)));
  }
  // A rolling sole. u increases toward the toes in the unbent shoe.
  // The centreline through the ball of the foot is a circular arc of
  // fixed length. Both mesh and floor tests use these same points.
  const heel = -0.052,
    sole = -0.097,
    pivot = -0.055,
    back = 0.092,
    front = 0.163;
  const toe = [
    [0.171, sole],
    [0.184, -0.093],
    [0.195, -0.086],
    [0.201, -0.075],
  ];
  function shoe(pitch = 0, tip = pitch) {
    const c = Math.cos(pitch),
      s = Math.sin(pitch);
    const delta = tip - pitch;
    const y0 = pivot * c + back * s;
    const z0 = pivot * s - back * c;
    function strip(u) {
      if (u <= back || Math.abs(delta) < 1e-8) return { y: pivot * c + u * s, z: pivot * s - u * c, c, s };
      const a = clamp((u - back) / (front - back)),
        theta = pitch + delta * a,
        cos = Math.cos(theta),
        sin = Math.sin(theta);
      const r = (front - back) / delta,
        tail = Math.max(0, u - front);
      return { y: y0 + r * (c - cos) + tail * sin, z: z0 + r * (s - sin) - tail * cos, c: cos, s: sin };
    }
    function below(u, h = sole) {
      const r = strip(u);
      return [r.y + (h - pivot) * r.c, r.z + (h - pivot) * r.s];
    }
    // Select the lowest edge. In stance subtract its horizontal position
    // from the corresponding distance along the sole to prevent skating.
    const hold = pitch > 0 ? heel : front;
    const [base, d] = below(hold);
    let shift = -hold - d;
    let height = -base;
    if (tip < 0) {
      let len = front,
        u0 = front,
        h0 = sole;
      for (const [u, h] of toe) {
        len += Math.hypot(u - u0, h - h0);
        u0 = u;
        h0 = h;
        const [y, z] = below(u, h);
        if (-y > height) {
          height = -y;
          shift = -len - z;
        }
      }
    }
    return { pitch, tip, shift, height, below, strip };
  }
  // First-person head bob is deliberately attenuated.
  function bob(phase) {
    return 0.00068 * read('vertical', cycle(phase));
  }
  // Compare the flexed outsole to the floor under each tread sample.
  // Away from a threshold, a bounding disc gives the answer directly.
  // Widen the approach during swing, with a 9 mm edge band in stance.
  // The band keeps a rolling heel from dropping a whole rug thickness
  // in one frame when it lands just beyond an edge.
  const flatBoot = shoe();
  function floorLevel(track, x, z, turn, side, boot = flatBoot, reach = 0) {
    if (!track?.p) return 0;
    const { heading, p } = track;
    const c = Math.cos(heading),
      s = Math.sin(heading);
    const cos = Math.cos(heading - turn),
      sin = Math.sin(heading - turn);
    const ox = p[0] + x * c - z * s,
      oz = p[1] + z * c + x * s;
    let height = 0;
    const margin = 0.009 + reach;
    for (const t of S.HomeMap.coverings) {
      const u = Math.abs(ox - t.x) - t.width * 0.5,
        v = Math.abs(oz - t.z) - t.depth * 0.5;
      if (u > 0.25 + margin || v > 0.25 + margin) continue;
      if (u < -0.25 && v < -0.25) return t.height;
      for (const [forward, width, base, inset] of S.HomeSneaker.tread) {
        const [dy, dz] = boot.below(forward, base);
        const available = t.height - boot.height - dy;
        if (available <= height) continue;
        for (let i = -1; i <= 1; i += 2) {
          const sx = i * width - side * inset;
          const px = ox + cos * sx - sin * dz,
            pz = oz + sin * sx + cos * dz;
          const gap = Math.max(Math.abs(px - t.x) - t.width * 0.5, Math.abs(pz - t.z) - t.depth * 0.5);
          height = Math.max(height, available * smooth(1 - gap / margin));
          if (height >= available) break;
        }
        if (height >= t.height - 1e-9) break;
      }
    }
    return height;
  }
  // The reference trial only describes forward walking. Manual side and
  // backward steps use a shorter, synthetic path. Keep the shoulders
  // facing the gaze. Length is metres travelled per full stride.
  function direction(right, forward) {
    const norm = Math.hypot(right, forward);
    if (norm < 1e-7 || (forward > 0 && Math.abs(right) < 1e-6 * norm)) return null;
    const x = right / norm,
      z = forward / norm;
    const length = 1 / Math.hypot(x / 0.46, z / (z > 0 ? stride : 0.89));
    return { right: x, forward: z, length };
  }
  function placement(walk, side, u, sweep, desired) {
    const { right, forward, length } = walk;
    const lateral = right * length;
    // Widen each track by half the lateral step. When the trailing
    // foot closes, the two shoes still have the regular standing gap.
    // In stance, the flat contact cancels the full root displacement.
    const centre = mix(0.3, 0.332 / stride, Math.max(0, forward));
    const z = u - centre - sweep;
    return {
      x: side * (0.084 + 0.25 * Math.abs(lateral)) - lateral * z,
      z: length * forward * mix(z, desired / stride, Math.max(0, forward)),
      turn: 0,
    };
  }
  function target(side, t, root, track) {
    const right = side > 0,
      tag = right ? 'R' : 'L';
    // Equal step lengths and half-cycle sound cues in HomePlayer. Sample
    // the left markers relative to their own measured contact time.
    const u = wrap(t + (right ? 0 : 0.5));
    const contact = (right ? data.stance : data.leftStance) / 100;
    const walk = track?.direction;
    // Walking backward meets the floor toe-first. Reverse the order of
    // support angles while keeping the same two landing phases.
    const position = walk?.forward < 0 ? wrap(contact - u) : u;
    const f = right ? position : position + data.leftOn / 100;
    const angle = (key) => read(tag + key, f) * deg;
    const since = u - contact,
      until = 1 - u,
      swing = since > 0;
    const level = root.strength;
    const raw = level * angle('foot') * Math.abs(walk?.forward ?? 1),
      pitch = raw * smooth(Math.abs(raw) / 0.026);
    // The markers describe the rigid foot, not the shoe's flexibility.
    // Hold the toe box flat until the last part of double support.
    const tip = pitch < 0 ? pitch * smooth((position - 0.581) / 0.079) : pitch;
    const boot = shoe(pitch, tip);
    const hip = [
      root.x + side * 0.088 * Math.cos(root.yaw),
      side * 0.088 * Math.sin(root.roll),
      -side * 0.088 * Math.sin(root.yaw),
    ];
    const upper = angle('thigh'),
      lower = angle('shank');
    // Map the free ankle target to distance along the actual path.
    const offset = 4.3 * deg;
    const marker = hip[2] - thigh * Math.sin(upper - offset) - shin * Math.sin(lower - offset);
    const sweep = smooth(since / (1 - contact));
    const edge = Math.min(since, until);
    const active = smooth(since / 0.065) * smooth(until / 0.0485);
    const desired = mix(u * stride - 0.332 - stride * sweep, marker, active);
    const progress = mix(sweep, clamp(u - 0.25 - marker / stride), active);
    const pose = track?.guide
      ? S.HomeFootsteps.contact(track, side, u, progress)
      : walk
        ? placement(walk, side, u, sweep, desired)
        : null;
    const toeOut = -side * 0.055 + (pose?.turn || 0);
    const s = Math.sin(toeOut),
      c = Math.cos(toeOut);
    const x0 = pose?.x ?? 0.084 * side,
      flat = pose?.z ?? desired;
    const shift = (1 - active) * boot.shift;
    const dx = shift * s + 0.013 * level * side * smooth(edge / 0.074),
      dz = shift * c;
    const [x, z] = track?.freeStep
      ? S.HomeMap.fitShoe(track, x0 + dx, flat + dz, toeOut, side)
      : [x0 + dx, flat + dz];
    let y = boot.height,
      weight = 1 - smooth((u - 0.479) / 0.09);
    if (swing) {
      const measured = read(tag + 'rise', f) * (thigh + shin) * 1.064;
      const lateral = 0.064 * Math.sin((Math.PI * since) / (1 - contact)) ** 2;
      const lift = walk ? mix(lateral, measured, Math.abs(walk.forward)) : measured;
      y += level * Math.max(0.011, 0.097 + lift - y) * smooth(edge / 0.045);
      weight = smooth((u - 0.927) / 0.073);
    }
    // Blend the expected landing surfaces. A raised edge in between
    // needs only enough extra lift to clear the actual curved tread.
    let floor = floorLevel(track, x, z, toeOut, side, boot, 0.084 * smooth(edge / 0.086));
    let bodyLevel = floor;
    if (swing && track) {
      const at = (k) => {
        const point = track.guide
          ? S.HomeFootsteps.contact(track, side, u, k)
          : walk
            ? placement(walk, side, u, k, (u - k) * stride - 0.332)
            : null;
        return floorLevel(
          track,
          point?.x ?? side * 0.084,
          point?.z ?? (u - k) * stride - 0.332,
          (point?.turn ?? 0) - side * 0.055,
          side,
        );
      };
      const start = at(0),
        end = at(1);
      const h = mix(start, end, smooth((end > start ? since : u - 0.831) / 0.134));
      bodyLevel = mix(floor, h, smooth(edge / 0.037));
      floor = Math.max(floor - 0.76 * (y - boot.height), mix(floor, h, smooth(edge / 0.102)));
    }
    y += floor;
    const ankle = [x, y, z],
      lateral = x - hip[0],
      forward = z - hip[2];
    const rise = (d2) => Math.sqrt(Math.max(0.01, d2 - forward * forward - lateral * lateral));
    const d2 = thigh * thigh + shin * shin + 2 * thigh * shin * Math.cos(mix(8 * deg, upper - lower, level));
    // Absorb 60% of extra swing clearance at the knee instead of
    // moving the pelvis by the full change in sole height.
    const base = y - 0.6 * Math.max(0, floor - bodyLevel) - hip[1];
    const fitY = base + rise(d2);
    const ceiling = base + rise((thigh + shin) ** 2);
    // The floor shader tracks the planted footprint or the height of
    // the swinging midsole. The shoe itself pivots from heel to toe.
    const lift = swing ? smooth(Math.min(since, until) / 0.032) * (y - floor + boot.below(0.043)[0]) : 0;
    const anchor = swing ? [x - 0.043 * s, z - 0.043 * c, lift] : [x - dx - 0.043 * s, z - dz - 0.043 * c, 0];
    return {
      hip,
      ankle,
      anchor,
      floor,
      boot,
      side,
      toeOut,
      swing,
      weight: 0.008 + 0.992 * weight,
      fitY,
      ceiling,
      arm: mix(-0.15, angle('arm'), level),
      elbow: mix(0.449, angle('elbow'), level),
    };
  }
  function frame(phase, track) {
    const t = cycle(phase);
    const walk = track?.direction;
    const forward = walk?.forward ?? 1;
    const strength = track?.guide?.strength ?? 0.55 + Math.abs(forward) * (forward < 0 ? 0.18 : 0.45);
    const root = {
      strength,
      x: -read('lateral', t) * 0.001,
      yaw: read('pelvis', t) * deg,
      roll: read('roll', t) * deg,
      chest: read('chest', t) * deg,
      lean: read('lean', t) * deg,
      bend: read('bend', t) * deg,
    };
    for (const k of ['x', 'yaw', 'roll', 'chest', 'bend']) root[k] *= strength;
    root.lean = mix(0.035, root.lean, strength);
    const feet = [-1, 1].map((side) => target(side, t, root, track));
    const [a, b] = feet;
    // Transfer support continuously between legs. Round off the minimum
    // within 2.53 mm, or 10 mm for turns and nonuniform steps on a route.
    const fit = (a.fitY * a.weight + b.fitY * b.weight) / (a.weight + b.weight);
    const r = track?.guide ? 0.01 : 0.00253;
    const slack = track?.guide ? 0.0014 : 0.00013;
    const soft = (v, w) => Math.min(v, w) - 0.25 * r * (1 - clamp(Math.abs(v - w) / r)) ** 2;
    const y = soft(soft(fit, a.ceiling - slack), b.ceiling - slack);
    return articulate(root, feet, y);
  }
  function stand(pivot, track) {
    const sway = !pivot && track?.sway;
    const feet = [-1, 1].map((side) => {
      const motion = pivot ? S.HomeFootsteps.pivotFoot(pivot, side) : null;
      const { turn, lift } = motion ?? { turn: 0, lift: 0 };
      const toeOut = turn - side * 0.055;
      let x = side * 0.084 * Math.cos(turn),
        z = -side * 0.084 * Math.sin(turn);
      if (track?.freeStep) [x, z] = S.HomeMap.fitShoe(track, x, z, toeOut, side);
      const floor = floorLevel(track, x, z, toeOut, side, flatBoot, lift * 4) + (sway?.pad || 0);
      const hip = [side * 0.088 + (sway?.x || 0), 0, sway?.z || 0],
        ankle = [x, 0.097 + lift + floor, z];
      const anchor = [x - 0.043 * Math.sin(toeOut), z - 0.043 * Math.cos(toeOut), lift];
      return { side, toeOut, hip, ankle, anchor, floor, swing: lift > 0, arm: -0.15, elbow: 0.449, boot: shoe() };
    });
    return articulate(
      { x: 0, yaw: 0, roll: 0, chest: 0, bend: 0, lean: 0.035, strength: 0, ...sway },
      feet,
      0.96886 + Math.min(feet[0].floor, feet[1].floor) - (sway?.drop || 0),
    );
  }
  function articulate(root, feet, y) {
    for (const foot of feet) {
      const { hip, ankle, side } = foot;
      hip[1] += y;
      const px = ankle[0] - hip[0],
        py = ankle[1] - hip[1],
        pz = ankle[2] - hip[2];
      // The knee lies on the intersection of two spheres. Bias it
      // forward and slightly outward in the plane of the foot.
      const d = Math.hypot(px, py, pz),
        c = (thigh * thigh - shin * shin + d * d) / (2 * d * d);
      const lift = Math.sqrt(Math.max(0, thigh * thigh - c * c * d * d));
      const out = 0.118 * side;
      const dot = (px * out - pz) / (d * d);
      const u = out - px * dot,
        v = -py * dot,
        w = -1 - pz * dot;
      const mag = lift / Math.hypot(u, v, w);
      foot.knee = [hip[0] + c * px + mag * u, hip[1] + c * py + mag * v, hip[2] + c * pz + mag * w];
    }
    return { feet, root, y };
  }
  S.HomeGait = Object.freeze({
    stride,
    direction,
    frame,
    stand,
    floorLevel,
    shoe,
    bob,
    thigh,
    shin,
    pivot,
    articulate,
  });
})(globalThis);
