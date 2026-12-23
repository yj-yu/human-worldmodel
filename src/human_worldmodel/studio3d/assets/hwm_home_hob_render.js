/* Reversible stove choreography. Metres, in the person's standing frame.
 * The moving hand, spoon, wet end and wrist share a rigid grip transform.
 * All motion is a time-compressed illustration, separate from the heat balance. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    G = S.HomeMesh,
    T = G.Mat,
    A = S.HomeAvatar;
  const pi = Math.PI,
    tau = 2 * pi;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const seconds = 10;
  function stamp(draw) {
    let parts;
    return (m, size = 1) => {
      if (!parts) {
        const tmp = G.create();
        draw(tmp);
        parts = tmp.patches;
      }
      m.instance(parts, false, false, size);
    };
  }
  const wrist = [0.045, -0.016, 0.076],
    controlWrist = [-0.04, 0.076, 0.129];
  const stirrer = stamp((m) => {
    // A long, tapered oiled beech spoon. The darker wet wood dips
    // into the broth. A small hanging hole is turned into the handle.
    m.lathe(
      0,
      0,
      0,
      [
        [0, -0.196],
        [0.004, -0.194],
        [0.005, -0.173],
        [0.006, -0.09],
        [0.0087, -0.015],
        [0.0086, 0.044],
        [0.0094, 0.077],
        [0.009, 0.084],
        [0.005, 0.088],
        [0, 0.089],
      ],
      0xb47539,
      T.oak,
      20,
    );
    m.ball(0, -0.197, 0, 0.018, 0.026, 0.0049, 0x8e4c25, T.oak, 22);
    m.ball(0, -0.211, 0, 0.0157, 0.0126, 0.0051, 0x75371c, T.oak, 20);
    m.group(
      0,
      0.076,
      0.009,
      0,
      () => {
        m.post(0, -0.0002, 0, 0.00235, 0.00042, 0x452413, T.paint, 12);
        m.arc(0, 0, 0, 0.00268, 0.00268, 0.00043, 0xd49a57, T.oak, 0, tau, 18);
      },
      0,
      pi / 2,
    );
    // Coordinates along the handle, millimetres. The fingers close in
    // front of the stem. The thumb crosses the index on the other side.
    A.palm(
      m,
      [
        [47, -17, 81, 4, 3],
        [45, -16, 76, 26, 21],
        [41, -13, 67, 30, 23],
        [36, -7, 47, 34, 21],
        [31, 0, 24, 40, 18],
        [26, 0, 4, 38, 15],
        [21, 0, -9, 34, 11],
        [18, 0, -15, 3, 2],
      ],
      [0, 1, 0],
    );
    for (let i = 0; i < 4; i++) {
      const h = 29 - i * 18,
        r = 9.47 - 0.52 * i;
      A.digit(
        m,
        [
          [28, h - 4, 12, r + 5],
          [20, h, -9, r + 3],
          [5, h + 1, -18, r + 1.3],
          [-12, h, -15, r],
          [-17, h - 1, -2, r - 0.5],
          [-13, h - 2, 10, r - 0.8],
          [-6, h - 4, 16, r - 1.3],
        ],
        [0, 0.27, 1],
      );
    }
    A.digit(
      m,
      [
        [37, 6, 50, 17],
        [21, 19, 38, 16],
        [8, 26, 26, 13],
        [-8, 26, 20, 11],
        [-21, 18, 14, 10],
      ],
      [-0.45, 0.85, 0.45],
      true,
    );
  });
  const keypad = stamp((m) => {
    A.palm(
      m,
      [
        [-42, 77, 134, 4, 3],
        [-40, 76, 129, 28, 22],
        [-35, 71, 116, 32, 23],
        [-28, 66, 98, 38, 20],
        [-25, 59, 77, 37, 17],
        [-24, 55, 65, 32, 11],
        [-22, 53, 61, 3, 2],
      ],
      [1, 0, 0],
    );
    for (let i = 0; i < 4; i++) {
      const x = -18.8 * i,
        r = 9.8 - 0.54 * i;
      A.digit(
        m,
        i === 0
          ? [
              [x - 6, 67, 89, 13],
              [x - 2, 55, 62, 11.4],
              [x + 1, 35, 34, 10],
              [x + 2, 20, 17, 9.4],
              [x, 9.4, 1, 8.7],
            ]
          : [
              [x - 5, 65, 84, r + 3],
              [x, 56, 63, r + 2],
              [x, 34, 50 + i * 3, r + 1],
              [x, 20 + i * 3, 65, r],
              [x, 23 + i * 3, 79, r - 0.85],
            ],
        [0, 0.85, -0.28],
      );
    }
    A.digit(
      m,
      [
        [-12, 64, 117, 17],
        [4, 52, 102, 16],
        [15, 37, 93, 13],
        [19, 24, 79, 11.8],
        [16, 17, 67, 10],
      ],
      [0.92, 0.45, 0],
      true,
    );
  });
  function pose(pot, t = 0) {
    const clock = pot?.time ?? t * seconds;
    const stir = !!(pot?.solid && !pot.pot.cover);
    const fade = clamp((clock - 1.05) / 1.38);
    const lower = fade * fade * (3 - 2 * fade);
    const press = Math.exp(-(((clock - 0.52) / 0.33) ** 2));
    const lean = 0.208 + 0.019 * Math.sin(2.38 * clock) + 0.029 * press;
    const shoulder = (k) => [0.168 * k, 0.932 + 0.45 * Math.cos(lean), -0.49 * Math.sin(lean)];
    const [x, z] = S.HomeMap.stations.hob[0],
      pan = S.HomeMap.hob;
    const button = [
      x + 2.996 - 0.07 * (1 - press),
      0.967 + 0.036 * (1 - press) + 0.015 * clamp(1 - press) * Math.cos(2 * clock),
      z - 3.191 + 0.091 * (1 - press),
    ];
    const start = G.add(button, controlWrist);
    // Pull clear of the controls before lowering the elbow to the side.
    const rest = [-0.239 - 0.019 * Math.cos(clock * 1.09), 0.883, -0.159 - 0.022 * Math.sin(clock * 1.57)];
    const palm = start.map((v, i) => v + (rest[i] - v) * lower);
    palm[1] += 0.035 * Math.sin(pi * lower);
    const controlTilt = -1.064 * lower,
      controlTurn = -0.427 * lower,
      controlRoll = -0.93 * lower;
    const local = G.basis(controlTurn, controlRoll, controlTilt);
    const left = G.sub(palm, G.apply(controlWrist, local));
    const hands = [
      {
        side: -1,
        shoulder: shoulder(-1),
        wrist: palm,
        tip: left,
        turn: controlTurn,
        roll: controlRoll,
        pitch: controlTilt,
      },
    ];
    const spin = clock * 4.69 - 0.42 * Math.sin(2.84 * clock);
    const target = [x - pan.x, pan.y + 0.042, z - pan.z];
    if (stir) {
      const end = G.add(target, [
        0.028 * Math.cos(spin),
        0.003 + 0.005 * Math.cos(1.7 * spin),
        0.028 * Math.sin(spin),
      ]);
      const turn = 0.16 + 0.113 * Math.sin(spin - 0.83),
        roll = -0.263 + 0.054 * Math.cos(spin + 0.4),
        pitch = 0.292 + 0.056 * Math.sin(spin + 0.26);
      const frame = G.basis(turn, roll, pitch);
      const grip = G.add(end, G.scale(frame[1], 0.197));
      hands.push({
        side: 1,
        shoulder: shoulder(1),
        wrist: G.add(grip, G.apply(wrist, frame)),
        tip: grip,
        turn,
        roll,
        pitch,
        end,
      });
    } else {
      const rest = [0.241 + 0.012 * Math.cos(clock), 0.886, -0.185 - 0.04 * Math.sin(clock * 1.81)];
      hands.push({ side: 1, shoulder: shoulder(1), wrist: rest, tip: G.add(rest, [0, -0.14, -0.022]) });
    }
    return { lean, hands, target };
  }
  function draw(m, q, body, capsule, bend, coarse, limb) {
    for (const { side, shoulder, wrist, tip, turn, roll, pitch, end } of q.hands) {
      const start = m.patches.length;
      const elbow = [],
        i = side < 0 ? 0 : 1;
      bend(shoulder, elbow, wrist, side, 0.96);
      if (body) capsule(6 + i, shoulder, elbow, 0.078, 0.064);
      capsule(8 + i, elbow, wrist, 0.061, 0.031);
      capsule(4 + i, wrist, tip, 0.031, 0.027);
      A.sleeve(m, shoulder, elbow, wrist, coarse);
      A.forearm(m, wrist, elbow, true);
      if (side < 0) m.group(...tip, turn, () => keypad(m), roll, pitch);
      else if (end) m.group(...tip, turn, () => stirrer(m), roll, pitch);
      else A.hand(m, wrist, 1);
      limb?.(start, side);
    }
  }
  const lid = stamp((m) => {
    const red = 0xc24a2b;
    m.lathe(
      0,
      0,
      0,
      [
        [0, 0.003],
        [0.073, 0.003],
        [0.085, 0],
        [0.09, 0.001],
        [0.092, 0.004],
        [0.09, 0.006],
        [0.081, 0.009],
        [0.078, 0.013],
        [0.071, 0.014],
        [0.064, 0.017],
        [0.046, 0.021],
        [0.024, 0.023],
        [0, 0.023],
      ],
      red,
      T.ceramic,
      56,
    );
    m.arc(0, 0.002, 0, 0.09, 0.09, 0.00155, 0x998880, T.chrome, 0, tau, 56);
    for (const [r, y] of [
      [0.075, 0.013],
      [0.061, 0.0175],
      [0.046, 0.021],
    ])
      m.arc(0, y, 0, r, r, 0.00149, 0xde6843, T.ceramic, 0, tau, 52);
    m.lathe(
      0,
      0,
      0,
      [
        [0, 0.021],
        [0.016, 0.021],
        [0.019, 0.024],
        [0.018, 0.026],
        [0.012, 0.027],
        [0.011, 0.036],
        [0.019, 0.04],
        [0.021, 0.045],
        [0.019, 0.05],
        [0.015, 0.052],
        [0, 0.052],
      ],
      0x342f2b,
      T.metal,
      32,
    );
    m.post(0, 0.052, 0, 0.005, 0.0009, 0xb79763, T.brass, 14);
    m.box(0, 0.053, 0, 0.006, 0.00033, 0.001, 0x4a3325, T.metal);
    m.post(0.032, 0.0191, 0.039, 0.0033, 0.0015, 0x252023, T.paint, 16);
    m.arc(0.032, 0.0208, 0.039, 0.003, 0.003, 0.0009, 0xbfa781, T.chrome, 0, tau, 22);
  });
  // Helical strands and scallion rings are cached in the surface frame.
  // Keep both ends of each strand below the stock to avoid sawn-off tips.
  const noodles = stamp((m) => {
    const rand = m.random;
    for (let i = 0; i < 25; i++) {
      const center = (rand() - 0.5) * 0.061,
        height = rand() * 0.005 - 0.0006;
      const phase = rand() * tau,
        bias = rand() * tau;
      const w = 0.051 + 0.013 * rand();
      m.group(0, height, 0, i * 2.4, () => {
        const at = (u) => {
          const twist = u * (tau * 5.4) + bias;
          return [
            (2 * u - 1) * w,
            0.0035 * Math.cos(twist) - 0.016 * (2 * u - 1) ** 8,
            center + 0.012 * Math.sin(phase + u * 7) + 0.0037 * Math.sin(twist),
          ];
        };
        const frames = Array.from({ length: 65 }, (_, j) => {
          const u = j / 64;
          const along = G.unit(G.sub(at(u + 0.001), at(u - 0.001)));
          const right = G.unit(G.cross(along, [0, 1, 0]));
          return [at(u), right, G.cross(right, along)];
        });
        m.patch(
          64,
          7,
          0.159,
          0.0084,
          [0xf5c158, 0xffd379, 0xffdf93, 0xefba58][i % 4],
          T.ceramic,
          (u, v, j) => {
            const [p, x, y] = frames[j],
              a = v * tau;
            const n = G.add(G.scale(x, Math.cos(a)), G.scale(y, Math.sin(a)));
            return [G.add(p, G.scale(n, 0.00158)), n];
          },
        );
      });
    }
    for (let i = 0; i < 32; i++) {
      const a = rand() * tau,
        r = Math.sqrt(rand()) * 0.067;
      m.group(
        Math.cos(a) * r,
        0.001 + rand() * 0.004,
        Math.sin(a) * r,
        rand() * tau,
        () => {
          if (i < 13) {
            m.arc(0, 0, 0, 0.004, 0.003, 0.00174, i % 3 ? 0x477637 : 0xa8b94a, T.leaf, 0, tau, 12);
            m.arc(0, 0.001, 0, 0.0038, 0.003, 0.00068, 0xcdd978, T.ceramic, 0, tau, 12);
          } else if (i < 21) m.ball(0, 0, 0, 0.006, 0.002, 0.003, 0x833429, T.ceramic, 10);
          else m.box(0, 0, 0, 0.007, 0.003, 0.004, i % 2 ? 0xdd3412 : 0x35531e, T.paint, 0.0008, 2);
        },
        (rand() - 0.5) * 0.8,
        (rand() - 0.5) * 0.85,
      );
    }
  });
  function broth(m, s, coarse) {
    const { r } = S.HomeMap.hob;
    const soup = s.solid > 0;
    const t = s.time || 0;
    const boiling = Number(s.phase === 'simmer'),
      stir = Number(soup && s.time !== undefined);
    // One millilitre per gram for the illustrative fill height. Heat/mass
    // balance uses the water and solids separately in HomeHob.
    const height = 0.009 + ((s.water + s.solid) * 1e-6) / (pi * r * r);
    const surface = (x, z) => {
      const radial = Math.hypot(x, z) / r;
      const wave = Math.sin(158 * x + 47 * z - 13 * t) + 0.63 * Math.sin(317 * z - 24 * t - 104 * x);
      const crest = 0.0013 * boiling * wave + 0.00018 * Math.sin(187 * z - 41 * x);
      return height + crest + 0.0027 * radial ** 18 + 0.0021 * stir * (radial * radial - 0.5);
    };
    const eps = 0.00045;
    m.patch(coarse ? 28 : 60, coarse ? 12 : 27, tau * r, r, soup ? 0xd9440d : 0x8eb8ba, T.water, (u, v) => {
      const a = u * tau,
        x = r * (1 - v) * Math.cos(a),
        z = r * (1 - v) * Math.sin(a);
      const nx = surface(x - eps, z) - surface(x + eps, z),
        nz = surface(x, z - eps) - surface(x, z + eps);
      return [[x, surface(x, z), z], G.unit([nx, 2 * eps, nz])];
    });
    if (soup)
      m.group(
        0,
        height + 0.0015 + 0.00085 * Math.sin(7 * t),
        0,
        -t * 0.76,
        () => noodles(m),
        0.016 * Math.sin(t * 5.25),
      );
    // Irregular overlapping domes under a thin bright film. Droplets
    // rise and collapse on independent repeatable cycles as the user seeks.
    if (boiling) {
      for (let i = 0; i < (coarse ? 27 : 59); i++) {
        const u = (i * 0.43247 + t * (2.31 + 0.54 * Math.sin(i))) % 1;
        const a = i * 2.399 + t * (soup ? 0.81 : 0.012);
        const d = 0.078 * Math.sqrt((i * 0.5437) % 1);
        const x = d * Math.cos(a),
          z = d * Math.sin(a);
        const k = (0.0016 + 0.0032 * (0.5 + 0.5 * Math.cos(i * 5.03))) * Math.sin(pi * u);
        if (k < 0.0003) continue;
        const y = surface(x, z);
        m.ball(x, y, z, k, k * 0.87, k, soup ? 0xe18225 : 0xcee1df, T.water, 10);
        if (!coarse && i % 2 === 0)
          m.arc(x, y + k * 0.46, z, k * 0.91, k * 0.91, 0.00028, 0xffe4bd, T.foam, 0, tau, 10);
      }
    }
  }
  function setting(m, s, coarse) {
    const { x, y, z, lip } = S.HomeMap.hob;
    if (!s) return;
    if (s.power > 0) {
      const count = Math.ceil(s.power / 250);
      for (let i = 0; i < count; i++)
        m.box(-2.945 + i * 0.008, y + 0.0007, 3.161, 0.005, 0.0011, 0.009, 0xfb4617, T.bulb);
      m.arc(-2.996, y + 0.001, 3.191, 0.012, 0.012, 0.00145, 0xff4c22, T.bulb, -0.99, pi + 0.99, 24);
    }
    if (s.pot.cover) m.group(x, y + lip + 0.0018, z, 0, () => lid(m));
    else {
      m.group(-2.8, y + 0.0009, 3.514, 0.38, () => lid(m));
      m.group(x, y, z, 0, () => broth(m, s, coarse));
    }
  }
  // At the same clock position a full replay, a cut replay and the
  // original visit must return the same pose, including the steam.
  function sample(plan, position, kept) {
    const elapsed = position * 60 * kept;
    const out = S.HomeHob.sample(plan, elapsed);
    out.time = (elapsed * seconds) / (plan.duration * 60);
    return out;
  }
  function key(s) {
    return s ? [s.pot.cover, s.solid, s.water, s.temp, s.power, s.phase, s.time].join(',') : '';
  }
  S.HomeHobRender = Object.freeze({ seconds, pose, draw, setting, sample, key, noodles });
})(globalThis);
