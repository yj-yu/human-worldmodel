/* Kept separate from the fixed bedside study. The cover travels across
 * the bed in material coordinates. The hands and the seam use the same
 * geometry. No fabric solver or pressure measurement is implied. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    M = S.HomeMesh,
    T = M.Mat;
  const pi = Math.PI,
    sin = Math.sin,
    cos = Math.cos;
  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));
  const g = (x) => Math.exp(-x * x);
  function point(u, v, q, rise = 0) {
    // The upper edge travels first. Narrow folds open from the edge
    // under tension. A softer roll follows the hand toward the foot.
    const travel = q + q * (1 - q) * (0.29 - 0.83 * v);
    const width = mix(0.846, 1.074, travel);
    const x =
      mix(3.458, 2.538, travel) + width * u + 0.011 * sin(13 * v + 7 * u) + 0.009 * cos(29 * v - 8 * u) * q;
    const dx = x - 3.075;
    const z =
      mix(-2.857, -2.842, travel) +
      1.496 * v +
      0.011 * cos(13 * u) +
      0.007 * sin(12 * v - 11 * u) +
      0.038 * sin(pi * travel) * sin(pi * u);
    const end = smooth((z + 1.466) / 0.104);
    const hem = g((v - 0.022) / 0.024) + g((v - 0.129) / 0.021) - 0.75 * g((v - 0.154) / 0.021);
    const channel =
      (0.5 + 0.5 * cos(2 * pi * (v - 0.14) * 6.2)) ** 6 + (0.5 + 0.5 * cos(2 * pi * 5 * u)) ** 6;
    const gather = 0.008 * sin(32 * u + 5 * v) + 0.007 * cos(41 * u - 12 * v) + 0.004 * sin(73 * u + 37 * v);
    const crease =
      0.007 * sin(41 * u - 18 * v + 0.75 * sin(47 * v)) +
      0.007 * cos(30 * u + 20 * v) +
      0.006 * g((v - 0.49) / 0.224) * sin(86 * u - 15 * v);
    const base = 0.766 + 0.016 * hem + (v > 0.145 ? 0.009 * (1 - channel) : 0) + mix(gather, crease, travel);
    const trunk =
      (0.257 + rise * g((v - 0.14) / 0.2)) *
      Math.exp(-((dx / 0.248) ** 4)) *
      (1 - 0.56 * smooth((v - 0.244) / 0.227));
    const thigh =
      (0.093 * g((v - 0.493) / 0.179) + 0.026) * Math.exp(-((dx / 0.242) ** 4)) * smooth((v - 0.16) / 0.23);
    const toes =
      0.168 * Math.exp(-(((z + 1.591) / 0.161) ** 4)) * (g((dx - 0.126) / 0.124) + g((dx + 0.126) / 0.124));
    const tent = 0.094 * sin(pi * travel) * (0.41 + 0.59 * g((v - 0.157) / 0.258)) * (1 - 0.51 * u);
    // Allow the hanging edges to fall only outside the rounded mattress.
    const fall = 0.149 * end + 0.066 * smooth((2.566 - x) / 0.07);
    const y = base + trunk + thigh + toes + tent - fall;
    return [x, y, z];
  }
  function pinch(q, side) {
    const [x, y, z] = point(side < 0 ? 0.091 + 0.163 * smooth(q / 0.42) : 0.074, side < 0 ? 0.102 : 0.074, q);
    return [3.075 - x + 0.007 * side, y + 0.078, -2.484 - z + 0.039];
  }

  const range = [
    [0, 0.042, 5, 0xe8e1cd],
    [0.042, 0.048, 1, 0x546e65],
    [0.048, 0.056, 1, 0xeae4dc],
    [0.056, 0.067, 1, 0x57796f],
    [0.067, 0.14, 10, 0xe8e1cd],
    [0.14, 1, 100, 0xddd9ca],
  ];
  // Keep a continuous normal at every coloured stripe and at both
  // resolutions. The interpolation cache is shared by all visits.
  function mesh(q, rise) {
    const m = M.create(),
      cols = 80;
    const d = 0.0003;
    const pt = (u, v) => point(u, v, q, rise);
    // Share the samples across panels. Using neighbouring weave rows for
    // normals saves four evaluations of the drape per interior vertex.
    const rows = [0];
    for (const [a, b, n] of range) for (let i = 1; i <= n; i++) rows.push(mix(a, b, i / n));
    const grid = rows.map((v) => Array.from({ length: cols + 1 }, (_, i) => pt(i / cols, v)));
    let offset = 0;
    for (const [low, high, n, color] of range) {
      m.patch(cols, n, 1.074, 1.496 * (high - low), color, T.linen, (_, __, i, j) => {
        const y = offset + j,
          line = grid[y];
        const along = M.sub(line[Math.min(cols, i + 1)], line[Math.max(0, i - 1)]);
        const down = M.sub(grid[Math.min(y + 1, rows.length - 1)][i], grid[Math.max(0, y - 1)][i]);
        return [line[i], M.unit(M.cross(down, along))];
      });
      offset += n;
      Object.assign(m.patches.at(-1), { region: 13, margin: [low, high - low] });
    }
    // The turned cuff and side hems give the moving sheet a visible
    // thickness even when viewed along the bed from the foot.
    function lip(n, depth, color, edge, direction) {
      m.patch(n, 6, 1, depth, color, T.linen, (u, v) => {
        const a = v * pi * 0.5;
        const p = edge(u),
          tangent = M.sub(edge(u + d), edge(u - d));
        const offset = M.scale(direction, 0.023 * sin(a));
        const normal = M.unit(
          M.cross(M.add([0, depth * sin(a), 0], M.scale(direction, -0.023 * cos(a))), tangent),
        );
        return [M.add(p, M.add(offset, [0, -depth * (1 - cos(a)), 0])), normal];
      });
    }
    lip(cols, 0.079, 0xc4b79d, (u) => pt(u, 0), [0, 0, -1]);
    lip(107, 0.067, 0xd4c9b6, (u) => pt(0, 1 - u), [-1, 0, 0]);
    lip(107, 0.064, 0xcbbfa9, (u) => pt(1, u), [1, 0, 0]);
    lip(cols, 0.034, 0xd7cdba, (u) => pt(1 - u, 1), [0, 0, 1]);
    return m.patches;
  }
  const cache = [];
  function draw(m, q, rise) {
    const get = (i) => (cache[i] ??= i === 11 ? mesh(1, 0.027) : mesh(i / 10, 0));
    if (q === 0) m.instance(get(0));
    else if (q === 1) m.blend(get(10), get(11), clamp(rise / 0.027));
    else {
      const i = Math.floor(q * 10);
      m.blend(get(i), get(i + 1), q * 10 - i);
    }
  }

  // Closed knitted socks follow the ankle. Leave the two shoes in their
  // planted poses so a seek never creates a second pair on the bed.
  const socks = new Map();
  function sock(side) {
    const m = M.create();
    const stations = [
      // Distance toward toes, half width, height, half thickness, offset.
      [-0.053, 0.003, -0.038, 0.005, 0],
      [-0.049, 0.022, -0.037, 0.028, 0],
      [-0.035, 0.036, -0.029, 0.049, 0],
      [-0.013, 0.041, -0.023, 0.057, 0],
      [0.012, 0.042, -0.024, 0.057, 0],
      [0.034, 0.042, -0.029, 0.05, 0],
      [0.054, 0.042, -0.035, 0.041, 0],
      [0.084, 0.045, -0.044, 0.032, 0],
      [0.099, 0.046, -0.047, 0.031, 0.001],
      [0.122, 0.048, -0.05, 0.029, 0.003],
      [0.137, 0.046, -0.052, 0.026, 0.005],
      [0.15, 0.041, -0.053, 0.023, 0.008],
      [0.161, 0.036, -0.056, 0.021, 0.012],
      [0.17, 0.024, -0.056, 0.015, 0.018],
      [0.177, 0.003, -0.056, 0.002, 0.02],
    ];
    const point = (u, i) => {
      const [z, w, y, h, x] = stations[i],
        t = u * pi * 2;
      return [cos(t) * w - x * side, y + h * sin(t), -z];
    };
    function panel(a, b, color) {
      m.patch(24, b - a, 0.26, b - a, color, T.linen, (u, v) => {
        const i = a + Math.round(v * (b - a)),
          p = point(u, i);
        const along = M.sub(point(u + 0.001, i), point(u - 0.001, i));
        const tangent = M.sub(point(u, Math.min(i + 1, stations.length - 1)), point(u, Math.max(0, i - 1)));
        return [p, M.unit(M.cross(tangent, along))];
      });
    }
    panel(0, 3, 0x75887f);
    panel(3, 9, 0xf3ecdb);
    panel(9, 10, 0x57746e);
    panel(10, 11, 0xf3ecdb);
    panel(11, 14, 0x71928a);
    m.ball(0, 0.004, 0.003, 0.04, 0.049, 0.042, 0xe4dcc8, T.linen, 22);
    return m.patches;
  }
  function foot(m, f) {
    if (!socks.has(f.side)) socks.set(f.side, sock(f.side));
    m.group(...f.ankle, f.toeOut, () => m.instance(socks.get(f.side)), 0, f.pitch);
  }
  function shoes(m, coarse) {
    const standing = S.HomeBed.stance();
    m.group(standing.center[0], 0, standing.center[1], -standing.angle, () => {
      for (const f of standing.gait.feet) {
        m.group(...f.ankle, f.toeOut, () => {
          S.HomeSneaker.draw(m, f.side, f.boot, coarse);
          m.ball(0, 0.019, 0.011, 0.036, 0.005, 0.045, 0x343e3c, T.linen, 18);
        });
      }
    });
  }
  S.HomeQuilt = Object.freeze({ point, pinch, draw, foot, shoes });
})(globalThis);
