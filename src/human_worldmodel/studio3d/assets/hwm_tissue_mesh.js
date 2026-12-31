/* Separate coordinate frames. The skin block is in mm, the sensor tip in 10 µm, the cut
 * capillary in µm and ideal CCD glucose in Å. Drawn particles are symbols.
 * Construction, scales and physical limits are in docs/136-sensor-gap.md. */
(function (S) {
  'use strict';
  const M = S.MicroMesh,
    { Vec3: V } = S.Math;
  const { sin, cos, PI, floor, sqrt } = Math,
    turn = 2 * PI;
  const K = Object.freeze({
    red: 0,
    lumen: 3,
    wall: 4,
    endothelium: 5,
    collagen: 6,
    glow: 7,
    nucleus: 9,
    epidermis: 10,
    dermis: 11,
    subcutis: 12,
    follicle: 13,
    shaft: 14,
    sebaceous: 15,
    pili: 16,
    sweat: 17,
    arteriole: 18,
    venule: 19,
    ending: 20,
    receptor: 21,
    sheath: 22,
    insulator: 23,
    metal: 24,
    trace: 25,
    adipose: 26,
    septum: 27,
    nucleolus: 28,
    carbon: 29,
    oxygen: 30,
    hydrogen: 31,
    link: 32,
    pad: 33,
    body: 34,
    stroma: 35,
    lipid: 36,
    fibril: 37,
    mem: 38,
    electrode: 39,
    microVein: 40,
    microArtery: 41,
    gold: 42,
  });
  const draw = (mesh, fixed = true, pose = {}) => ({ mesh, fixed, pose: { ...M.identity, ...pose } });
  function generator(seed) {
    return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  }
  const curve = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
  const probePoint = (t) => [
    0.25 + 0.17 * t - 0.12 * sin(PI * t),
    1.36 - 5 * t,
    0.664 + 0.073 * sin(2.5 * t),
  ];
  function probe() {
    const b = M.builder(),
      point = probePoint;
    // A magnified cut through the central contact, not a full device or insertion guide.
    for (const [bottom, top, r, k] of [
      [1.29, 1.35, 0.81, K.pad],
      [1.35, 1.45, 0.74, K.insulator],
      [1.45, 1.51, 0.64, K.trace],
      [1.51, 1.77, 0.7, K.body],
      [1.77, 1.81, 0.55, K.sheath],
      [1.81, 1.88, 0.46, K.metal],
    ]) {
      M.line(
        b,
        k,
        [
          [0.25, bottom, 0.17],
          [0.25, top, 0.17],
        ],
        r,
        44,
      );
    }
    M.line(
      b,
      K.sheath,
      curve(40, (t) => point(t)),
      (t) => 0.087 * (1 - 0.6 * t ** 12),
      18,
    );
    M.line(
      b,
      K.metal,
      curve(40, (t) => V.add(point(t), [0.026, 0, 0.071 - 0.037 * t ** 12])),
      0.022,
      12,
    );
    M.line(
      b,
      K.trace,
      curve(39, (t) => V.add(point(t * 0.96), [-0.037, 0, 0.074])),
      0.011,
      8,
    );
    for (let j = 0; j < 4; j++) {
      const at = 0.89 + j * 0.025;
      M.line(
        b,
        j === 2 ? K.glow : K.trace,
        curve(4, (t) => point(at + 0.016 * t)),
        0.105 - j * 0.006,
        22,
      );
    }
    M.ball(b, K.glow, point(1), [0.065, 0.109, 0.066], 18, 10);
    return b.finish();
  }
  function block(low) {
    const geometry = S.Skin.buildSkinModel(0, low),
      parts = [];
    for (const [key, part] of geometry) {
      const kind = K[key.slice(5)];
      if (!Number.isInteger(kind)) throw new RangeError('skin material');
      const g = part.geometry,
        values = new Float32Array(g.positions.length);
      for (let i = 0; i < part.n; i++) {
        values[3 * i] = kind;
        values[3 * i + 1] = g.uvs[2 * i + 1];
      }
      const mesh = {
        positions: g.positions.map((x) => x * 1000),
        indices: g.indices,
        normals: g.normals,
        values,
      };
      parts.push({ kind, mesh });
    }
    return parts;
  }
  // Lobules continue beneath the atlas skin. Fine texture represents
  // individual adipocytes. The larger meshes bound groups of cells.
  function lobules(low) {
    const b = M.builder(),
      rng = generator(59917);
    const w = 2.43,
      reach = 1.82,
      levels = 6;
    for (let k = 0; k < (low ? 3 : 4); k++) {
      for (let j = 0; j < levels; j++) {
        const n = 9 + ((k + j) % 2);
        for (let i = 0; i < n; i++) {
          const d = (2 * w) / n;
          const x = -w + (i + 0.5) * d + 0.068 * (rng() - 0.5);
          const y =
            -1.63 -
            0.455 * j +
            0.168 * (rng() - 0.5) +
            0.093 * sin(x * 4.87 + k) +
            0.067 * sin(1.9 * x + 2.2 * j);
          const z = 0.22 - (k * reach) / (low ? 3 : 4) + 0.15 * (rng() - 0.5) + 0.035 * sin(7 * x);
          const radii = [d * (0.58 + 0.19 * rng()), 0.245 + 0.123 * rng(), 0.279 + 0.083 * rng()];
          const angle = 1.6 * (rng() - 0.5);
          const axes = {
            right: [cos(angle), sin(angle), 0],
            up: [-sin(angle), cos(angle), 0],
            front: [0, 0, 1],
          };
          M.ball(b, K.adipose, [x, y, z], radii, low ? 9 : 16, low ? 7 : 13, 0.74 + 0.28 * rng(), axes);
        }
      }
    }
    for (let j = 0; j < 10; j++) {
      const x = (j - 4.5) * 0.495,
        phase = rng() * turn;
      const path = curve(28, (t) => [
        x + 0.107 * sin(13 * t + phase),
        -1.38 - 2.65 * t,
        0.528 + 0.068 * cos(8 * t + phase),
      ]);
      M.line(b, K.septum, path, (t) => 0.012 + 0.009 * sin(17 * t + phase), 7);
    }
    return b.finish();
  }
  function plexus(low) {
    const b = M.builder();
    const rng = generator(21);
    // A supply and return pair linked by tapering arches. Their ends meet
    // both cut planes. Keep the centre behind the sensing strip.
    const trunk = (u, j) => [
      (u - 0.5) * 5,
      -2.09 - 1.08 * j + 0.2 * sin(8 * u + j) + 0.081 * sin(16 * u + 2 * j),
      0.586 + 0.057 * cos(11 * u + j) - 0.17 * Math.exp(-((u - 0.58) ** 2) / 0.006),
    ];
    for (let j = 0; j < 2; j++) {
      M.line(
        b,
        j ? K.venule : K.arteriole,
        curve(88, (u) => trunk(u, j)),
        (t) => 0.042 + 0.01 * cos(12 * t - j),
        low ? 8 : 14,
      );
    }
    for (let i = 0; i < 12; i++) {
      const start = (i + 0.36 + 0.28 * rng()) / 12,
        end = start + 0.043 * (rng() - 0.5);
      const a = trunk(start, 0),
        v = trunk(end, 1);
      const phase = turn * rng(),
        width = 0.082 + 0.064 * rng();
      const arch = (t) => {
        const amount = sin(PI * t);
        return [
          a[0] + (v[0] - a[0]) * t + width * amount * sin(6.6 * t + phase),
          a[1] + (v[1] - a[1]) * t + 0.098 * amount * sin(10 * t + phase),
          a[2] + (v[2] - a[2]) * t + 0.068 * amount * sin(8 * t + phase),
        ];
      };
      // Branches leave the upper arteriole and rejoin the lower venule.
      for (let j = 0; j < 2; j++) {
        const type = j ? K.venule : K.arteriole;
        const point = (t) => arch(j ? 1 - t * 0.5 : t * 0.5);
        M.line(b, type, curve(15, point), (t) => 0.019 - 0.012 * t, low ? 6 : 9);
      }
      for (let k = 0; k < 2; k++) {
        const u = 0.08 + 0.13 * rng(),
          w = 0.78 + 0.15 * rng();
        const side = k ? 1 : -1;
        const point = (t) => {
          const p = arch(u + (w - u) * t);
          const amount = sin(PI * t);
          return V.add(p, [
            side * amount * (0.145 + 0.054 * sin(t * 13 + phase)),
            0.109 * sin(t * 12 + phase) * amount,
            0.071 * amount * cos(t * 7 + phase),
          ]);
        };
        for (let j = 0; j < 2; j++)
          M.line(
            b,
            j ? K.venule : K.arteriole,
            curve(15, (t) => point(0.5 * (t + j))),
            0.0065,
            low ? 4 : 6,
          );
      }
    }
    return b.finish();
  }
  function skin(store, view, c, low) {
    const parts = (store.parts ??= block(low));
    const out = [];
    for (const { kind, mesh } of parts) {
      if (view.peel && ![K.venule, K.arteriole, K.sweat, K.ending, K.follicle, K.shaft].includes(kind))
        continue;
      out.push(draw(mesh));
    }
    if (!view.peel) out.push(draw((store.fat ??= lobules(low))));
    out.push(draw((store.plexus ??= plexus(low))), draw((store.probe ??= probe())));
    const light = (store.light ??= marker(low));
    for (let i = 0; i < 18; i++) {
      const angle = i * 2.39996 + c.phase * 0.24;
      const radius = 0.17 + 0.29 * (0.5 + 0.5 * sin(i * 3.7 + c.phase * 0.62));
      out.push(
        draw(light, false, {
          center: V.add(probePoint(0.89 + (i % 5) * 0.029), [
            radius * cos(angle),
            0.15 * sin(angle),
            0.121 + 0.136 * sin(angle),
          ]),
          scale: 0.018 + 0.008 * cos(i + c.phase * 0.93),
          tint: 0.85 + Math.min(0.4, c.fluid / 550),
        }),
      );
    }
    return out;
  }
  function marker(low) {
    const b = M.builder();
    M.ball(b, K.glow, [0, 0, 0], 1, low ? 6 : 10, low ? 4 : 8);
    return b.finish();
  }
  const vesselCenter = (x) => [x, 2.95 + 0.125 * x + 0.57 * sin(0.21 * x), 0.42 * cos(0.2 * x)];
  const vesselPoint = (x, a, r) => {
    const center = vesselCenter(x);
    return [x, center[1] + r * cos(a), center[2] - r * sin(a)];
  };
  function spindle(b, low) {
    // Exposed portion of a fibroblast in the connective tissue.
    const point = (u) => [
      u * 33 - 14,
      -8.58 + 2.2 * u + 0.52 * sin(4.1 * u + 1.72),
      0.23 + 0.38 * sin(u * 5.7),
    ];
    M.line(
      b,
      K.stroma,
      curve(54, point),
      (u) => 0.073 + 1.29 * Math.exp(-(((u - 0.58) * 8.34) ** 2)) + 0.34 * sin(u * PI),
      low ? 10 : 22,
    );
    const axis = V.normalize(V.sub(point(0.59), point(0.57)));
    const up = V.normalize(V.cross([0, 0, 1], axis));
    const front = V.cross(axis, up);
    const origin = V.add(point(0.58), [0, 0.07, 0.86]);
    M.ball(b, K.nucleus, origin, [3.15, 1.22, 0.98], low ? 14 : 30, low ? 10 : 18, 1, {
      right: axis,
      up,
      front,
    });
    for (let side = 0; side < 2; side++) {
      for (let i = 0; i < 4; i++) {
        const from = 0.21 + 0.11 * i + 0.08 * side;
        const process = curve(24, (t) => {
          const p = point(from + (side ? 0.3 : -0.31) * t);
          return V.add(p, [
            0,
            (i % 2 ? -1 : 1) * t * (1.42 + 0.63 * cos(5 * t + 1.37 * i)),
            0.52 * t * cos(t * 4 + i),
          ]);
        });
        M.line(b, K.stroma, process, (t) => 0.033 + 0.215 * (1 - t) ** 2, low ? 6 : 9);
      }
    }
  }
  function section(low) {
    const b = M.builder(),
      rng = generator(4219);
    const left = -0.24,
      right = PI + 0.24;
    const x = (u) => (u - 0.5) * 58;
    const angle = (v) => left + v * (right - left);
    const radius = (u, v) => 4.81 + 0.072 * sin(42 * u + 9 * v) + 0.043 * cos(84 * u - 11 * v);
    const wall = (u, v, w) => vesselPoint(x(u), angle(v), radius(u, v) + w);
    const [n, m] = low ? [66, 16] : [151, 38];
    b.patch(n, m, (u, v) => [wall(u, v, 0), K.lumen, 0.87 + 0.14 * sin(4 * v + 13 * u), v]);
    b.patch(n, m, (u, v) => [wall(u, v, 0.74), K.wall, 0.85, v], false, 0, true);
    for (const f of [0, 1]) {
      b.patch(n, 6, (u, v) => [wall(u, f, 0.74 * v), K.endothelium, 1, v]);
      b.patch(m, 4, (u, v) => [wall(f, u, 0.74 * v), K.endothelium, 1, v]);
      for (const side of [0, 0.714]) {
        const path = curve(n, (u) => wall(u, f, side));
        M.line(b, side ? K.collagen : K.endothelium, path, side ? 0.119 : 0.088, low ? 6 : 10);
      }
    }
    // Irregular endothelial borders. Neighboring cells follow the same bend.
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 7; j++) {
        const a = (i + 0.11 + rng() * 0.85) / 3,
          u = (j + 0.43 + rng() * 0.39) / 7;
        const p = wall(u, a, -0.053);
        M.ball(b, K.nucleus, p, [1.76, 0.62, 0.66], low ? 10 : 22, low ? 7 : 15);
        for (let k = 0; k < (low ? 3 : 8); k++)
          M.ball(
            b,
            K.nucleolus,
            V.add(p, [1.45 * (rng() - 0.5), 0.47 * (rng() - 0.5), 0.48]),
            0.11 + 0.12 * rng(),
            7,
            6,
          );
        if (j)
          M.line(
            b,
            K.endothelium,
            curve(13, (t) => wall((j + 0.26 * i + 0.087 * sin(t * 9 + i)) / 7, (i + t) / 3, -0.032)),
            0.039,
            6,
          );
        if (i)
          M.line(
            b,
            K.endothelium,
            curve(16, (t) => wall((j + t) / 7, i / 3 + 0.033 * cos(6 * t + j), -0.034)),
            0.046,
            6,
          );
      }
    }
    // The extracellular matrix surrounds the cut. Use tapered, curved fibres
    // instead of intersecting the open lumen with a flat background plane.
    spindle(b, low);
    for (let j = 0; j < (low ? 25 : 54); j++) {
      const x0 = -35 + rng() * 31,
        y0 = -5.2 - 11.7 * rng(),
        z0 = -6.4 + 7.7 * rng(),
        phase = turn * rng();
      const trace = curve(37, (t) => [
        x0 + t * 42,
        y0 + 1.12 * sin(10 * t + phase) + 0.34 * sin(19 * t + phase) + 0.05 * (x0 + 42 * t),
        z0 + 0.67 * sin(14 * t + phase),
      ]);
      M.line(
        b,
        j % 3 ? K.septum : K.collagen,
        trace,
        (t) => 0.064 + 0.032 * cos(4.7 * t + phase) + 0.028 * (j % 3),
        low ? 5 : 9,
        0.68 + 0.24 * rng(),
      );
    }
    for (let i = 0; i < 14; i++) {
      const x = -31 + 5 * i,
        y = -15.9 + 2.9 * sin(i * 0.9);
      M.ball(b, K.adipose, [x, y, -5.6], [5.2, 5.9, 5.2], low ? 10 : 23, low ? 7 : 17, 0.76 + 0.22 * rng());
    }
    return b.finish();
  }
  function cells(store, view, c, low) {
    const wall = (store.wall ??= section(low));
    const disc = (store.red ??= S.GasMesh.erythrocyte(low));
    const markerMesh = (store.light ??= marker(low));
    const out = [draw(wall)];
    const phase = c.phase;
    const mod = (x, n) => x - n * floor(x / n);
    for (let i = 0; i < 8; i++) {
      const x = mod(i * 8.56 + phase * 4.5 + 34.24, 68.48) - 34.24;
      const angle = 0.75 + 0.96 * sin(i * 4.23 + phase * 0.42);
      const front = V.normalize([sin(angle), 0.45 * sin(0.3 * phase + 1.3 * i), cos(angle)]);
      const up = V.normalize(V.cross(front, [1, 0, 0]));
      const right = V.cross(up, front);
      const center = V.add(vesselCenter(x), [0, 0.21 * sin(i + phase * 0.47), 0.15]);
      out.push(draw(disc, false, { center, right, up, front, tint: 0.96 + 0.08 * sin(i + phase * 0.34) }));
    }
    // Bidirectional exchange is qualitative. Weight directions by the sign
    // of the current gradient. The exaggerated dots are not molecule counts.
    const balance = 0.5 + 0.37 * Math.tanh(c.rate * 1.7);
    for (let i = 0; i < 41; i++) {
      const outward = mod(0.61803398875 * i + 0.31, 1) < balance;
      const p = mod(i * 0.1473 + phase * (0.167 + 0.025 * cos(i)), 1);
      const t = outward ? p : 1 - p;
      const x =
        mod(i * 14.63 + 1.23, 39) - 19.5 + 0.52 * sin(phase + 7 * i) + 0.37 * sin(phase * 2.2 + 2 * i);
      const q = vesselCenter(x);
      const y = q[1] - 1.17 - 9.32 * t + 0.25 * cos(phase * 2.4 + i);
      const z = q[2] + 1.95 + 0.77 * sin(phase * 1.32 + 2 * i) + 0.81 * t;
      out.push(
        draw(markerMesh, false, {
          center: [x, y, z],
          scale: 0.045 + 0.129 * Math.sqrt(sin(PI * p)),
          tint: 0.93 + 0.15 * sin(i + 0.47 * phase),
        }),
      );
    }
    return out;
  }
  function sugar(key, space, low) {
    if (!['GLC', 'BGC'].includes(key)) throw new RangeError('structure');
    const b = M.builder(),
      data = S.GlucopyranoseData;
    const kinds = { C: K.carbon, O: K.oxygen, H: K.hydrogen };
    const radii = space ? { C: 1.7, O: 1.52, H: 1.2 } : { C: 0.47, O: 0.453, H: 0.265 };
    for (const [i, p] of data[key].entries()) {
      const el = data.names[i][0];
      M.ball(b, kinds[el], p, radii[el], low ? 18 : 38, low ? 14 : 27);
    }
    if (!space) {
      for (const [a, z] of data.bonds) {
        const start = data[key][a],
          end = data[key][z];
        for (const [p, el] of [
          [start, a],
          [end, z],
        ]) {
          const h = data.names[el][0];
          const mid = p.map((_, i) => (start[i] + end[i]) * 0.5);
          M.line(b, h === 'C' ? K.link : kinds[h], [p, mid], 0.126, low ? 10 : 22, 1, false);
        }
      }
    }
    return b.finish();
  }
  function layers(store, view, c, low) {
    if (view.mode === 'tip') return S.TissueTip.layers((store.tip ??= {}), view, c, low);
    if (view.mode === 'skin') return skin(store, view, c, low);
    if (view.mode === 'capillary') return cells(store, view, c, low);
    const key = view.anomer;
    const id = key + String(!!view.solid);
    return [draw((store[id] ??= sugar(key, view.solid, low)))];
  }
  S.TissueMesh = Object.freeze({ K, layers, probePoint, vesselPoint, vesselCenter, sugar });
})(globalThis.HWMStudio);
