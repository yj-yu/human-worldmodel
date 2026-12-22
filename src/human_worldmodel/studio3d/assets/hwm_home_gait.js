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
  function target(side, t, root) {
    const right = side > 0,
      tag = right ? 'R' : 'L';
    // Equal step lengths and half-cycle sound cues in HomePlayer. Sample
    // the left markers relative to their own measured contact time.
    const u = wrap(t + (right ? 0 : 0.5));
    const f = right ? u : u + data.leftOn / 100;
    const angle = (key) => read(tag + key, f) * deg;
    const contact = (right ? data.stance : data.leftStance) / 100;
    const since = u - contact,
      until = 1 - u,
      swing = since > 0;
    const raw = angle('foot'),
      pitch = raw * smooth(Math.abs(raw) / 0.026);
    // The markers describe the rigid foot, not the shoe's flexibility.
    // Hold the toe box flat until the last part of double support.
    const tip = pitch < 0 ? pitch * smooth((u - 0.581) / 0.079) : pitch;
    const boot = shoe(pitch, tip);
    const toeOut = -side * 0.055;
    const c = Math.cos(toeOut),
      s = Math.sin(toeOut);
    const hip = [
      root.x + side * 0.088 * Math.cos(root.yaw),
      side * 0.088 * Math.sin(root.roll),
      -side * 0.088 * Math.sin(root.yaw),
    ];
    const upper = angle('thigh'),
      lower = angle('shank');
    const x0 = 0.084 * side,
      flat = u * stride - 0.332;
    let y = boot.height;
    let z = flat + boot.shift * c;
    let x = x0 + boot.shift * s;
    let weight = 1 - smooth((u - 0.479) / 0.09);
    if (swing) {
      const active = smooth(since / 0.065) * smooth(until / 0.0485);
      // Remove a common pitch bias when projecting the marker angles
      // onto these shorter legs. Unwrap one stride during swing.
      const offset = 4.3 * deg;
      const marker = hip[2] - thigh * Math.sin(upper - offset) - shin * Math.sin(lower - offset);
      z = mix(z - stride * smooth(since / (1 - contact)), marker, active);
      const edge = Math.min(since, until);
      const lift = read(tag + 'rise', f) * (thigh + shin) * 1.064;
      y += Math.max(0.011, 0.097 + lift - y) * smooth(edge / 0.045);
      x += 0.013 * side * smooth(edge / 0.074);
      weight = smooth((u - 0.927) / 0.073);
    }
    const ankle = [x, y, z],
      lateral = x - hip[0],
      forward = z - hip[2];
    const rise = (d2) => Math.sqrt(Math.max(0.01, d2 - forward * forward - lateral * lateral));
    const d2 = thigh * thigh + shin * shin + 2 * thigh * shin * Math.cos(upper - lower);
    const fitY = y - hip[1] + rise(d2);
    const ceiling = y - hip[1] + rise((thigh + shin) ** 2);
    // The floor shader tracks the planted footprint or the height of
    // the swinging midsole. The shoe itself pivots from heel to toe.
    const lift = swing ? smooth(Math.min(since, until) / 0.032) * (y + boot.below(0.043)[0]) : 0;
    const anchor = swing ? [x - 0.043 * s, z - 0.043 * c, lift] : [x0 - 0.043 * s, flat - 0.043 * c, 0];
    return {
      hip,
      ankle,
      anchor,
      boot,
      side,
      toeOut,
      swing,
      weight: 0.008 + 0.992 * weight,
      fitY,
      ceiling,
      arm: angle('arm'),
      elbow: angle('elbow'),
    };
  }
  function frame(phase) {
    const t = cycle(phase);
    const root = {
      x: -read('lateral', t) * 0.001,
      yaw: read('pelvis', t) * deg,
      roll: read('roll', t) * deg,
      chest: read('chest', t) * deg,
      lean: read('lean', t) * deg,
      bend: read('bend', t) * deg,
    };
    const feet = [-1, 1].map((side) => target(side, t, root));
    const [a, b] = feet;
    // Transfer support continuously between legs. Round off the minimum
    // within 2.53 mm and keep both knees just short of full extension.
    const fit = (a.fitY * a.weight + b.fitY * b.weight) / (a.weight + b.weight);
    const r = 0.00253;
    const soft = (v, w) => Math.min(v, w) - 0.25 * r * (1 - clamp(Math.abs(v - w) / r)) ** 2;
    const y = soft(soft(fit, a.ceiling - 0.00013), b.ceiling - 0.00013);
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
  S.HomeGait = Object.freeze({ stride, frame, shoe, bob, thigh, shin, pivot });
})(globalThis);
