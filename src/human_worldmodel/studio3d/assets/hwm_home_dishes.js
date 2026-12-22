/* The plate is the contact frame for both hands and the sponge.
 * Pose and water depend only on the seek position, including on replay.
 * The activity and used-plate ledger live in Dynamics and HomeDay. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    G = S.HomeMesh,
    T = G.Mat,
    A = S.HomeAvatar;
  const pi = Math.PI,
    tau = 2 * pi;
  const seconds = 6.1;
  // Eating history sets the plate identity. The seekbar measures
  // simulated minutes, not the number of strokes in the short animation.
  // Cutting a visit keeps the next wash on that same plate and phase.
  function schedule(queue, minutes) {
    const parts = [];
    let at = 0;
    const span = S.HomeDay.minutesPerPlate;
    for (const p of queue) {
      if (at >= minutes) break;
      parts.push({ at, end: at + p.left, span, from: span - p.left, food: p.food, plate: p.at });
      at += p.left;
    }
    if (at < minutes)
      parts.push({ at, end: minutes, span: minutes - at, from: 0, food: 'mixed', plate: null });
    return { parts, minutes, seconds: seconds * Math.min(3, parts.length) };
  }
  function sample(schedule, position) {
    const { minutes, parts } = schedule;
    const now = position * minutes;
    const p = parts.find((row) => now < row.end - 1e-8) ?? parts.at(-1);
    const phase = Math.min(1, Math.max(0, (now - p.at + p.from) / p.span));
    return { phase, plateFood: p.food, washingAt: p.plate };
  }
  function ease(a, b, t) {
    const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
    return u * u * (3 - 2 * u);
  }
  // Local +x is to the right at the west counter. The tap maps back
  // to the nozzle already used for filling a cup, in metres.
  const { feet, spout } = S.HomeCup.sink;
  const tap = [feet[1] - spout[2], spout[1], spout[0] - feet[0]];
  const wet = (t) => ease(0, 0.024, t) - ease(0.096, 0.128, t) + ease(0.759, 0.794, t) - ease(0.913, 0.95, t);
  const leftWrist = [-0.174, -0.001, 0.084],
    rightWrist = [0.002, 0.076, 0.099];
  const angle = (t) => tau * 3.56 * Math.min(1, Math.max(0, (t - 0.216) / 0.417));
  function path(t) {
    const a = angle(t);
    const radius = 0.0194 + 0.00294 * Math.cos(1.53 * a);
    return [0.0068 + radius * Math.cos(a), 0, radius * Math.sin(a)];
  }
  function pose(t) {
    const w = tau * t;
    const forward = 1 - ease(0.126, 0.215, t) + ease(0.641, 0.76, t) - ease(0.952, 1, t);
    // Clear the raised rim before moving across it.
    const lifted = 1 - ease(0.163, 0.216, t) + ease(0.633, 0.694, t);
    const away = 1 - ease(0.124, 0.188, t) + ease(0.664, 0.738, t);
    const lean = 0.284 + 0.092 * forward + 0.014 * Math.sin(w * 2.5);
    const turn = -0.132 + 0.141 * Math.sin(2.3 * w) + 0.047 * Math.sin(5 * w);
    const roll = -0.081 + 0.047 * Math.sin(w * 3.8) + 0.1 * ease(0.915, 1, t);
    const pitch = 0.217 + 0.043 * Math.sin(w * 3.3) - 0.036 * forward + 0.158 * ease(0.907, 1, t);
    const center = [
      0.054 + 0.017 * Math.sin(w * 3.16),
      1.054 + 0.007 * Math.cos(w * 3.54) - 0.005 * forward,
      -0.436 - 0.114 * forward + 0.012 * Math.sin(w * 3.8),
    ];
    const frame = G.basis(turn, roll, pitch);
    const inPlate = (q) => G.add(center, G.apply(q, frame));
    const start = path(t);
    const pad = [start[0] + away * 0.148, 0.00045 + lifted * 0.052, start[2] + away * 0.058];
    const twist = 0.38 + 0.157 * Math.cos(angle(t) - 0.7) + 0.135 * lifted;
    const padFrame = G.basis(twist, 0, 0);
    const inPad = (q) => inPlate(G.add(pad, G.apply(q, padFrame)));
    // The spout intersects the flat well during both running intervals.
    const n = frame[1];
    const level = center[1] - ((tap[0] - center[0]) * n[0] + (tap[2] - center[2]) * n[2]) / n[1];
    const hit = [tap[0], level, tap[2]];
    const hands = [-1, 1].map((side) => ({
      side,
      shoulder: [side * 0.168, 0.932 + 0.45 * Math.cos(lean), -0.49 * Math.sin(lean)],
      wrist: side < 0 ? inPlate(leftWrist) : inPad(rightWrist),
      tip: side < 0 ? inPlate([-0.07, -0.01, 0.01]) : inPad([0, 0.029, -0.023]),
    }));
    return { t, center, turn, roll, pitch, lean, hands, hit, water: wet(t), pad, twist, inPlate, inPad };
  }
  // Cache the high-detail contact meshes in their own local coordinates.
  const stamps = new Map();
  function stamp(m, fn) {
    if (!stamps.has(fn)) {
      const g = G.create();
      fn(g);
      stamps.set(fn, g.patches);
    }
    m.instance(stamps.get(fn));
  }
  // Contact shapes below are in millimetres, with the same dorsal
  // frames, finger pads and two-part nails as the food grips.
  function support(m) {
    A.palm(
      m,
      [
        [-187, 1, 90, 4, 3],
        [-176, 0, 85, 25, 22],
        [-154, -3, 74, 35, 24],
        [-139, -9, 60, 39, 19],
        [-124, -18, 44, 39, 14],
        [-114, -23, 36, 34, 10],
        [-109, -23, 31, 24, 7],
        [-104, -22, 29, 2, 2],
      ],
      [0.52, 0, 0.87],
    );
    // Four fingers support the underside, the thumb presses the rim.
    for (let i = 0; i < 4; i++) {
      const x = -131 + 8.2 * i,
        z = 14 + 17 * i,
        r = 9.7 - 0.72 * i;
      const length = [64, 69, 61, 48][i],
        lift = [1.6, -0.73, 0.08, 3.86][i];
      A.digit(
        m,
        [
          [x, -20, z, r + 1],
          [x + length * 0.34, -20, z - 9, r],
          [x + length * 0.68, -20.2 + lift * 0.55, z - 17, r - 0.4],
          [x + length * 0.895, -17.9 + lift * 0.9, z - 21, r - 1],
          [x + length, -16.2 + lift, z - 23, r - 1.27],
        ],
        [0, -1, 0],
      );
    }
    A.digit(
      m,
      [
        [-164, 6, 63, 18.1],
        [-148, 19, 44, 15.45],
        [-131, 32, 22, 12.15],
        [-115, 32.43, 11, 11.6],
        [-104, 19.14, 4, 10.28],
      ],
      [0.44, 0.83, -0.15],
      true,
      ([x, y, z]) => {
        const r = Math.hypot(x, z);
        const surface = Math.min(21.3, Math.max(0.6, (r - 92) * 0.791));
        return [x, y + Math.max(0, surface - y) * (1 - ease(127, 148, r)), z];
      },
    );
  }
  const spongeColor = 0xf3bf55;
  function scrubber(m) {
    // The abrasive layer rests on the well. Colour variation and the
    // pinholes follow the sponge when it is lifted out of the runoff.
    m.box(0, 0.0037, 0, 0.1, 0.0074, 0.076, 0x215e50, T.linen, 0.0036, 4);
    m.box(0, 0.0173, 0, 0.102, 0.022, 0.077, spongeColor, T.linen, 0.009, 4);
    for (let i = 0; i < 99; i++) {
      const f = (Math.sin(i * 34.107) + 1) * 0.5;
      const x = -0.04 + 0.08 * ((i * 0.683) % 1);
      const y = 0.011 + 0.01 * ((i * 0.259) % 1),
        z = i % 8 ? -0.0385 : 0.0385;
      const r = 0.00037 + 0.00083 * f;
      const col = i % 6 ? 0xc28d34 : 0xffdf85;
      if (i % 2 === 0)
        m.ball(x, 0.02836, -0.008 - 0.022 * ((i * 0.411) % 1), r, r * 0.29, r * 0.8, col, T.linen, 6);
      else m.ball(x, y, z, r, r * 0.84, r * 0.25, col, T.linen, 6);
    }
    // The fingers spread across the soft face. Their pads flatten at
    // the top of the foam and the thumb steadies the side.
    A.palm(
      m,
      [
        [2, 82, 110, 4, 4],
        [2, 76, 99, 26, 23],
        [2, 63, 76, 32, 21],
        [1, 51, 57, 36, 19],
        [0, 47, 36, 39, 17],
        [0, 45, 26, 37, 15],
        [0, 45, 16, 26, 9],
        [0, 44, 12, 2, 2],
      ],
      [1, 0, 0],
    );
    const tips = [-17, -22, -18, -9];
    for (let i = 0; i < 4; i++) {
      const x = -28.2 + i * 18.95,
        r = [10.1, 10, 9.42, 8.5][i];
      const z = tips[i],
        spread = 1.2 * i - 2.2;
      A.digit(
        m,
        [
          [x, 45.3, 34, r + 1.33],
          [x + 0.46 * spread, 44.1, 18, r + 0.32],
          [x + 0.85 * spread, 41.4, z * 0.13 + 6, r],
          [x + spread, 37.85, z * 0.66, r - 0.87],
          [x + 1.15 * spread, 35.68, z, r - 1.41],
        ],
        [0, 1, -0.03],
        false,
        ([a, y, z]) => [a, Math.max(y, 28.48), z],
      );
    }
    A.digit(
      m,
      [
        [-19, 53, 67, 16.6],
        [-33, 47, 54, 15.7],
        [-51, 41, 38, 13.7],
        [-61.65, 26, 19, 11.4],
        [-61.9, 15.9, -1, 10.7],
      ],
      [-0.92, 0.45, 0.04],
      true,
      // Project the pad onto the rounded corner, including the
      // triangles spanning the transition to the upper face.
      ([x, y, z]) => {
        const dy = Math.max(0, y - 19.3, 15.3 - y),
          dz = Math.max(0, Math.abs(z) - 29.5);
        const d = Math.hypot(dy, dz);
        return [d < 10 ? Math.min(x, -42 - Math.sqrt(100 - d * d)) : x, y, z];
      },
    );
  }
  function ceramic(m) {
    // Flat well, sloping lip, chamfered beige foot and blue glaze.
    m.lathe(
      0,
      0,
      0,
      [
        [0, -0.006],
        [0.052, -0.006],
        [0.054, -0.009],
        [0.059, -0.009],
        [0.061, -0.006],
        [0.089, -0.006],
        [0.094, -0.0058],
        [0.099, -0.0048],
        [0.106, -0.001],
        [0.118, 0.011],
        [0.125, 0.015],
        [0.126, 0.017],
        [0.1255, 0.019],
        [0.124, 0.02],
        [0.122, 0.02],
        [0.116, 0.017],
        [0.103, 0.005],
        [0.099, 0.0023],
        [0.094, 0.0003],
        [0.0915, 0],
        [0, 0],
      ],
      0xe3e9e2,
      T.ceramic,
      72,
    );
    m.arc(0, 0.0199, 0, 0.123, 0.123, 0.0014, 0x31728a, T.ceramic, 0, tau, 72);
    m.arc(0, 0.0147, 0, 0.113, 0.113, 0.00082, 0x5a99a2, T.ceramic, 0, tau, 72);
    m.arc(0, 0.00143, 0, 0.096, 0.096, 0.00063, 0x87afb4, T.ceramic, 0, tau, 72);
  }
  // Each crumb or smear is anchored to a real contact along the path.
  // Decouple its angle and distance from the order in which it is hit.
  const residue = Array.from({ length: 84 }, (_, i) => {
    const unit = (k) => {
      const r = Math.sin((i + 0.379) * k) * 32768.837;
      return r - Math.floor(r);
    };
    const at = 0.214 + 0.409 * unit(5.19);
    const [x, , z] = path(at),
      a = tau * unit(43.691),
      r = 0.027 * Math.sqrt(unit(11.881));
    const u = x + r * Math.cos(a),
      v = z + r * Math.sin(a);
    let start = 0.216;
    while (start < at) {
      const [sx, , sz] = path(start);
      if (Math.hypot(u - sx, v - sz) < 0.032) break;
      start += 0.001;
    }
    return { u, v, start, r: 0.00043 + 0.00263 * unit(31.98) ** 2, a };
  });
  const colours = {
    pie: [0x48291d, 0x633321, 0x83462a, 0xde9760, 0xffead2],
    rice: [0xfbf0ce, 0xe6d0ab, 0xfff6e3, 0xe9ddcf],
    bread: [0xc68337, 0xd5994f, 0xffde9b],
    apple: [0xb13729, 0xe79362, 0xffdf9e, 0xeac885],
    orange: [0xff8f1a, 0xe6a838, 0xfdca4a],
    potato: [0xad7536, 0xfbd775],
    banana: [0xc49b5c, 0xf7d579, 0xf7d092],
    egg: [0xedae26, 0xf5eaac, 0xf7c318],
    gimbap: [0x44553a, 0x272f24, 0xf7eba1, 0xef872d],
    mixed: [0xb45131, 0x834c35, 0xe1af60, 0x9a602d, 0xac683e],
  };
  function crumbs(m, t, coarse, food) {
    const count = coarse ? 33 : residue.length;
    const swatch = colours[food] ?? colours.mixed;
    for (let i = 0; i < count; i++) {
      const { u, v, start, r, a } = residue[i];
      const size = r * (1 - ease(start, start + 0.008, t));
      if (size < 0.00012) continue;
      const col = swatch[i % swatch.length];
      const length = food === 'rice' ? 1.84 : i % 6 ? 0.86 : 2.54;
      m.group(u, 0.00027, v, a, () =>
        m.ball(0, 0, 0, size * length, size * (i % 5 ? 0.52 : 0.32), size * 0.72, col, 0, 7),
      );
    }
  }
  function bubbles(m, q, coarse) {
    const t = q.t,
      secondsPassed = t * seconds;
    const washing = ease(0.765, 0.91, t);
    // Lather along the path already covered. Move downhill as the
    // second rinse reaches the plate. No random state between frames.
    for (let i = 0; i < (coarse ? 53 : 152); i++) {
      const source = 0.211 + 0.422 * ((i * 0.618034) % 1);
      const visible =
        ease(source, source + 0.014, t) * (1 - ease(0.787 + (i % 11) * 0.011, 0.917 + (i % 11) * 0.003, t));
      if (visible < 0.017) continue;
      const [x, , z] = path(source);
      const a = i * 2.172 + 0.31 * Math.cos(i * 6.718);
      const u = x + (0.04 + 0.012 * Math.sin(i * 1.874)) * Math.cos(a),
        v = z + (0.034 + 0.019 * Math.sin(i * 2.152)) * Math.sin(a) + washing * 0.043;
      const radial = Math.hypot(u, v);
      const r =
        (0.00193 + 0.00588 * ((i * 0.379) % 1)) * visible * (0.92 + 0.08 * Math.sin(i + 5 * secondsPassed));
      if (radial > 0.096 || (Math.hypot(u - q.pad[0], v - q.pad[2]) < 0.032 && q.pad[1] < 0.003)) continue;
      const y = 0.0006 + 0.52 * r;
      m.ball(u, y, v, r * 1.25, r, r, i % 5 ? 0xf1f8f6 : 0xb5dfe7, T.foam, 7);
      if (!coarse && i % 2 === 1)
        m.ball(u + r * 0.45, y + 0.73 * r, v, r * 0.38, r * 0.38, r * 0.38, 0xcdedf4, T.jet, 7);
    }
    // Smaller beads left on the clean glaze.
    if (q.t < 0.762) return;
    for (let i = 0; i < (coarse ? 10 : 37); i++) {
      const age = ease(0.762 + (i % 7) * 0.018, 0.88 + (i % 7) * 0.012, t);
      const r = 0.0025 * age * (0.43 + 0.57 * ((i * 0.726) % 1));
      if (r < 0.00013) continue;
      m.ball(
        0.076 * Math.sin(i * 6.98),
        0.00055,
        0.048 * Math.cos(i * 4.749) + 0.013 * age,
        r,
        r * 0.54,
        r * 1.156,
        0xc0e7ec,
        T.jet,
        7,
      );
    }
  }
  function pour(m, q, coarse) {
    if (q.water < 0.0029) return;
    const sec = q.t * seconds;
    m.group(tap[0], 0, tap[2], 0, () => m.stream(tap[1], 0, q.hit[1], q.water, sec));
    // Expanding wavelets stay in the tilted well. Limit the
    // radius to the space between the jet and the curved lip.
    const normal = G.basis(q.turn, q.roll, q.pitch);
    const limit = 0.089 - Math.hypot(...G.sub(q.hit, q.center));
    for (let j = 0; j < (coarse ? 1 : 3); j++) {
      const u = (sec * 4.38 + j / 3) % 1;
      const fade = q.water * Math.sin(pi * u) * (1 - u);
      const radius = 0.006 + u * (limit - 0.01),
        width = 0.0032;
      if (fade < 0.012) continue;
      m.patch(coarse ? 18 : 32, 3, tau * radius, width, 0xa4cdd3, T.jet, (s, v) => {
        const a = tau * s,
          c = Math.cos(a),
          d = Math.sin(a);
        const r = radius + v * width;
        const h = 0.00053 + 0.0016 * Math.sin(pi * v) * fade;
        const k = (v - 0.5) * 1.34 * fade;
        return [G.add(q.hit, G.apply([r * c, h, r * d], normal)), G.apply(G.unit([k * c, 1, k * d]), normal)];
      });
    }
    // Small rivulets detach from the downhill rim and fall to the
    // recessed sink floor. Screen time never enters the water budget.
    const drain = q.inPlate([0.032, 0.019, 0.12]);
    const depth = drain[1] - 0.89;
    const span = Math.sqrt((2 * depth) / 9.81);
    for (let i = 0; i < (coarse ? 4 : 11); i++) {
      const age = (sec / span + i * 0.347) % 1,
        flight = span * age;
      const r = 0.00184 * q.water * Math.sqrt(Math.sin(pi * age));
      if (r < 0.0001) continue;
      const x = drain[0] + 0.02 * Math.sin(i * 1.24);
      const z = drain[2] + (0.07 + 0.054 * Math.cos(3.8 * i)) * flight;
      const y = drain[1] - 4.905 * flight * flight;
      m.ball(x, y, z, r, r * (1.25 + age), r, 0xbadce3, T.jet, 7);
    }
    const length = coarse ? 12 : 33;
    // A parcel with initial upward velocity v returns in 2v/g.
    for (let i = 0; i < length; i++) {
      const speed = 0.296 + 0.203 * ((i * 0.689) % 1),
        span = (2 * speed) / 9.81;
      const flight = (sec + i * 0.06183) % span;
      const h = flight * (speed - 4.905 * flight);
      const radius = 0.0055 + flight * (0.123 + 0.229 * ((i * 0.246) % 1));
      const a = i * 2.393 + 0.61 * sec;
      const r = 0.00149 * q.water * Math.sin((pi * flight) / span);
      if (r <= 0.0001) continue;
      const offset = G.apply([Math.cos(a) * radius, h, Math.sin(a) * radius], normal);
      m.ball(...G.add(q.hit, offset), r, 1.3 * r, r, 0xcde7ed, T.jet, 6);
    }
  }
  function waiting(m, queue) {
    const count = queue.length;
    // The plate stack sits on the worktop to the left of the cutout.
    // Stagger taller stacks along the clear section of the counter.
    for (let i = 0; i < count; i++) {
      m.group(-4.462, 0.952 + (i % 8) * 0.015, 0.808 + Math.floor(i / 8) * 0.276, 0.53 * i, () => {
        stamp(m, ceramic);
        if (i === count - 1) {
          const current = queue[0];
          const t = 1 - current.left / S.HomeDay.minutesPerPlate;
          crumbs(m, t, true, current.food);
          if (t > 0) bubbles(m, { t, pad: [0, 1, 0] }, true);
        }
      });
    }
  }
  function draw(m, q, body, capsule, bend, coarse, food, limb) {
    for (const { side, shoulder, wrist, tip } of q.hands) {
      const start = m.patches.length;
      const elbow = [],
        slot = side < 0 ? 0 : 1;
      bend(shoulder, elbow, wrist, side, 1.45);
      if (body) {
        capsule(6 + slot, shoulder, elbow, 0.078, 0.064);
      }
      // The eye can see the elbow when the plate reaches the faucet.
      // Include both fitted links and finish with the knitted hem.
      A.sleeve(m, shoulder, elbow, wrist, coarse);
      m.rod(
        elbow.map((v, i) => v + 0.76 * (wrist[i] - v)),
        elbow.map((v, i) => v + 0.864 * (wrist[i] - v)),
        0.053,
        0x327272,
        T.linen,
        22,
        0.044,
      );
      capsule(8 + slot, elbow, wrist, 0.061, 0.031);
      capsule(4 + slot, wrist, tip, 0.031, 0.026);
      A.forearm(m, wrist, elbow, true);
      limb?.(start, side);
    }
    m.group(
      ...q.center,
      q.turn,
      () => {
        stamp(m, ceramic);
        stamp(m, support);
        crumbs(m, q.t, coarse, food);
        m.group(...q.pad, q.twist, () => stamp(m, scrubber));
        bubbles(m, q, coarse);
      },
      q.roll,
      q.pitch,
    );
    pour(m, q, coarse);
  }
  S.HomeDishes = Object.freeze({ seconds, pose, draw, waiting, wet, schedule, sample });
})(globalThis);
