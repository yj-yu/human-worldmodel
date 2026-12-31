/* A schematic zoom from the existing skin cutaway. One scene unit is
 * 10 µm. The origin follows the tip of the curved filament. The material
 * layers, cut surfaces and enlarged tracers illustrate a sensing site.
 * They do not specify a device, chemistry, insertion procedure or latency. */
(function (S) {
  'use strict';
  const M = S.MicroMesh,
    T = S.TissueMesh,
    K = T.K;
  const { PI, sin, cos } = Math,
    tau = 2 * PI;
  const arc = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
  const end = T.probePoint(1);
  function axis(h) {
    const p = T.probePoint(1 - h / 500);
    return [(p[0] - end[0]) * 100, h, (p[2] - end[2]) * 100];
  }
  function surface(h, r, a) {
    const [x, y, z] = axis(h);
    return [x + r * cos(a), y, z + r * sin(a)];
  }
  // Rounded outer casing and narrow contacts at the same heights as in skin.
  function filament(low) {
    const b = M.builder();
    const n = low ? 32 : 84;
    function ring(kind, h, r) {
      const frame = [
        [-0.43, -3.2],
        [-0.36, -0.67],
        [-0.3, -0.2],
        [0, 0],
        [0.45, 0.35],
        [0.95, 0.44],
        [6.95, 0.44],
        [7.55, 0.35],
        [8, 0],
        [8.18, -0.5],
        [8.22, -3.2],
      ];
      b.patch(
        n,
        frame.length - 1,
        (u, v) => {
          const [offset, bump] = frame[Math.round(v * (frame.length - 1))];
          return [surface(h + offset, r + bump, tau * u), kind, 1, v];
        },
        true,
      );
    }
    const core = [
      [-10, 0],
      [-9.5, 2.1],
      [-8.7, 3.4],
      [-7.8, 4.2],
      [-6.8, 4.78],
      [-5.4, 5.38],
      [-3.5, 5.85],
      [-1.75, 6],
      [1, 6.32],
      [4, 6.41],
      [8.6, 6.58],
      [13.3, 6.53],
      [20, 6.74],
      [28, 7.15],
      [36, 7.4],
      [47, 7.8],
      [56, 8.2],
      [64, 8.3],
    ];
    b.patch(
      n,
      core.length - 1,
      (u, v) => {
        const j = Math.round(v * (core.length - 1)),
          [h, r] = core[j];
        return [surface(h, j ? r : 0, tau * u), h > 7 ? K.sheath : K.mem, 1, v];
      },
      true,
      1,
    );
    for (let i = 0; i < 4; i++) {
      const h = 47 - i * 12.5,
        r = 10.5 - i * 0.6;
      ring(i === 2 ? K.mem : K.gold, h, r);
      for (const y of [h + 0.6, h + 7.4]) {
        // Fine circumferential highlights at the two rounded seams.
        b.patch(
          n,
          low ? 4 : 7,
          (u, v) => [surface(y + 0.17 * sin(tau * v), r + 0.4 + 0.17 * cos(tau * v), tau * u), K.metal],
          true,
        );
      }
    }
    // A visible strip connecting the contacts. The surface and filament
    // use a common curved axis, including when the camera goes behind it.
    for (let j = 0; j < 3; j++) {
      const a = 1.18 + j * 0.24;
      M.line(
        b,
        j === 1 ? K.gold : K.metal,
        arc(23, (t) => surface(4 + t * 56, 6.29 + 2 * t, a)),
        j === 1 ? 0.39 : 0.21,
        low ? 6 : 13,
      );
    }
    // Iridescent membrane and rounded metal ribs on the illustrated end.
    for (let j = 0; j < 18; j++) {
      const angle = (tau * (j + 0.5)) / 18;
      M.line(
        b,
        K.electrode,
        arc(10, (t) => surface(-5.3 + 14.9 * t, 5.5 + 1.04 * t + 0.33 * sin(PI * t), angle + 0.17 * t)),
        0.115,
        low ? 4 : 9,
      );
    }
    for (const [h, r] of [
      [-5.2, 5.65],
      [2.85, 6.47],
      [8.6, 6.77],
      [17.8, 6.88],
      [30.38, 7.43],
    ]) {
      M.line(
        b,
        K.electrode,
        arc(n, (u) => surface(h, r, tau * u)),
        0.23,
        low ? 5 : 10,
      );
    }
    return b.finish();
  }
  function seed() {
    let k = 11701;
    return () => (k = (Math.imul(k, 1664525) + 1013904223) >>> 0) / 4294967296;
  }
  function stroma(low) {
    const b = M.builder(),
      rng = seed();
    // Staggered lobules at the edges of the section. Each cell has a
    // flattened peripheral nucleus. Cells do not cover the probe cut.
    for (let k = 0; k < 3; k++)
      for (let row = 0; row < 7; row++)
        for (let col = 0; col < 9; col++) {
          const q = (col - 4) * 10.7 + ((row + k) % 2 ? 4.9 : 0) + 1.9 * rng() - 0.95;
          const h = -24 + row * 10.6 + 2.1 * rng() + 3 * k;
          const x = q + 3.3 * cos(h * 0.121 + 0.3 * k) + 1.2 * sin(h * 0.17 + 0.14 * q);
          const y = h + 3.1 * sin(0.123 * x + row * 0.27) + 2.4 * cos(k + q * 0.078);
          const z = Math.min(
            -3.68,
            -24 + k * 10.3 + 3.2 * rng() - 1.6 * cos(q * 0.14) + 1.7 * cos(h * 0.23 + q * 0.16),
          );
          if (k > 0 && Math.hypot(Math.min(0, y + 1), x + 1, z * 0.77) < 20) continue;
          const a = rng() * tau,
            r = 5.02 + 1.11 * rng(),
            tone = 0.53 + 0.79 * rng(),
            roundness = 0.69 + rng() * 0.27;
          const rounded = (t) => M.power(t, roundness);
          b.patch(
            low ? 10 : 20,
            low ? 7 : 14,
            (u, v) => {
              const angle = tau * u,
                t = (v - 0.5) * PI;
              const width = r * (1 + 0.079 * cos(3 * angle + a) * cos(t) + 0.023 * sin(t * 7 + a));
              return [
                [
                  x + width * rounded(cos(t) * cos(angle)),
                  y + 0.97 * width * rounded(cos(t) * sin(angle)) + 0.82 * sin(angle + a * 0.41) * cos(t),
                  z + 0.95 * r * rounded(sin(t)),
                ],
                K.lipid,
                tone,
                v,
              ];
            },
            true,
            3,
          );
          if (k > 0) {
            M.ball(
              b,
              K.nucleus,
              [x + 0.78 * r * cos(a), y + 0.78 * r * sin(a), z + 0.63 * r],
              [0.91, 0.67, 0.52],
              low ? 7 : 13,
              low ? 4 : 8,
            );
            // A thin connective fibre following the surface of the lobule.
            for (let j = 0; j < 2; j++) {
              M.line(
                b,
                K.fibril,
                arc(13, (t) => {
                  const u = a + j * 1.7 + t * 2;
                  return [
                    x + rounded(cos(u)) * 0.98 * r,
                    y + rounded(sin(u)) * 0.93 * r,
                    z + 0.42 * r + 0.2 * sin(t * 7),
                  ];
                }),
                j ? 0.072 : 0.12,
                low ? 4 : 7,
              );
            }
          }
        }
    // Fine bundles run in two planes. Keep the cut surface visible centrally.
    for (let side of [-1, 1])
      for (let j = 0; j < 11; j++) {
        const off = rng() * 3,
          x = 16 + 2.37 * j;
        const width = 0.035 + 0.121 * rng();
        for (let k = 0; k < (low ? 2 : 5); k++) {
          const pts = arc(low ? 27 : 53, (t) => [
            side *
              (x + 3.1 * sin(t * 7 + off) + 0.33 * cos(13 * t + off) + 0.22 * k + 0.24 * sin(t * 27 + k)),
            -25 + t * 72,
            2.3 + 1.75 * sin(12 * t + off) + 0.25 * cos(51 * t + off + k),
          ]);
          M.line(b, k % 4 === 0 ? K.stroma : K.fibril, pts, width, low ? 4 : 7);
        }
      }
    return b.finish();
  }

  // Tortuous vessels travel between lobules, behind and beside the contact.
  function branch(t, side) {
    const a = t * 8 + side,
      height = -24 + 69 * t;
    return [
      side * (19.3 + 3.65 * sin(a) + 1.43 * sin(t * 19) - 0.65 * cos(32 * t)),
      height,
      6.54 + 1.8 * cos(9 * t) + 0.62 * sin(a * 3),
    ];
  }
  function network(low) {
    const b = M.builder(),
      rng = seed();
    for (const side of [-1, 1]) {
      const main = arc(low ? 48 : 98, (t) => branch(t, side));
      M.line(
        b,
        side === -1 ? K.microVein : K.microArtery,
        main,
        (t) => 1.4 - 0.57 * t + 0.065 * sin(t * 61),
        low ? 9 : 19,
      );
      for (let i = 0; i < 7; i++) {
        const origin = branch((i + 0.6) / 8, side);
        const alpha = rng() * tau,
          height = 3 + 12 * rng(),
          turn = i % 2 ? -1 : 1;
        const twig = (t) => [
          origin[0] + side * (t * 26 + 1.25 * (sin(9 * t + alpha) - sin(alpha))),
          origin[1] + turn * (height * t + 1.26 * (sin(alpha + 8 * t) - sin(alpha)) + 0.56 * sin(t * 19)),
          origin[2] + 1.78 * (cos(alpha + t * 7) - cos(alpha)) - 8 * t ** 4,
        ];
        const path = arc(low ? 22 : 43, twig);
        M.line(b, side === -1 ? K.microVein : K.microArtery, path, (t) => 0.67 - 0.31 * t, low ? 7 : 12);
        const mid = twig(0.32 + 0.26 * rng());
        M.line(
          b,
          K.microArtery,
          arc(22, (t) => [
            mid[0] + side * (8 * t + sin(7 * t)),
            mid[1] - turn * (10 * t + 1.24 * sin(t * 11)),
            mid[2] - 9.14 * t * t + sin(t * 9),
          ]),
          (t) => 0.34 - 0.16 * t,
          low ? 5 : 9,
        );
      }
      for (let j = 1; j <= 24; j++) {
        const t = j / 25,
          center = branch(t, side),
          a = t * 136;
        const r = 1.23 - 0.45 * t;
        M.ball(
          b,
          K.nucleus,
          [center[0] + cos(a) * r, center[1], center[2] + sin(a) * r],
          [0.31, 0.62, 0.32],
          low ? 6 : 9,
          low ? 4 : 7,
        );
      }
    }
    const bottom = M.samples(
      [branch(0.15, -1), [-14, -13, 5], [-6, -15, 5], [3, -17.4, 4], [10, -11.9, 4], branch(0.18, 1)],
      low ? 6 : 16,
    );
    M.line(b, K.microArtery, bottom, (t) => 0.53 + 0.15 * cos(tau * t), low ? 8 : 14);
    return b.finish();
  }
  function marker(low) {
    const b = M.builder();
    M.ball(b, K.glow, [0, 0, 0], 1, low ? 6 : 12, low ? 4 : 8);
    return b.finish();
  }
  function layers(cache, view, c, low) {
    const draw = (mesh) => ({ mesh, pose: M.identity, fixed: true });
    const list = [draw((cache.contact ??= filament(low))), draw((cache.vessels ??= network(low)))];
    if (!view.peel) list.push(draw((cache.lobules ??= stroma(low))));
    const sphere = (cache.symbol ??= marker(low));
    // Smooth irregular tracer motion, no optical claim about counts,
    // molecular paths or actual electrical response.
    for (let j = 0; j < 48; j++) {
      const t = c.phase * 0.45,
        u = t + j * 1.724;
      const r = 9.92 + 3.28 * (1 + sin(1.73 * u + 0.21 * sin(4.31 * u))) + 0.31 * sin(3.11 * u);
      const a = 2.3999632 * j + 0.16 * sin(t + j) + 0.11 * cos(2.79 * u);
      const y = -8.7 + ((j * 11.4) % 38) + 1.1 * cos(u) + 0.54 * sin(3.79 * u);
      const center = surface(y, r, a);
      list.push({
        mesh: sphere,
        fixed: false,
        pose: {
          ...M.identity,
          center,
          scale: 0.21 + 0.17 * (0.5 + 0.5 * cos(u * 2.47)),
          tint: 0.72 + Math.min(0.5, c.fluid / 400),
        },
      });
    }
    return list;
  }
  S.TissueTip = Object.freeze({ layers, axis, branch, surface });
})(globalThis.HWMStudio);
