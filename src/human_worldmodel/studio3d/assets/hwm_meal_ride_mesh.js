/* The capillary section and the two resting muscle samples are in µm.
 * Each GLUT4 backbone is one archival structure in Å. The illustrative
 * cell bath, myofilaments and lipids are not a biopsy reconstruction. */
(function (S) {
  'use strict';
  const M = S.MicroMesh,
    V = S.Math.Vec3,
    { sin, cos, PI, abs, floor, sqrt } = Math;
  const turn = 2 * PI;
  const draw = (mesh, fixed = true, changes = {}) => ({ mesh, fixed, pose: { ...M.identity, ...changes } });
  const K = Object.freeze({
    blood: 0,
    lumen: 3,
    vascular: 4,
    edge: 5,
    nucleus: 6,
    nuc: 7,
    membrane: 8,
    fat: 9,
    fibril: 10,
    zdisk: 11,
    myosin: 12,
    actin: 13,
    band: 14,
    mito: 15,
    crest: 16,
    collagen: 17,
    head: 18,
    tail: 19,
    outer: 20,
    inner: 21,
    loop: 22,
    middle: 23,
    tip: 24,
    sheath: 25,
  });
  const samples = Object.freeze([
    Object.freeze({ angle: 50, length: 2.84, sd: 0.16 }),
    Object.freeze({ angle: 110, length: 3.17, sd: 0.13 }),
  ]);
  const trace = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n, i));
  const pos = (x) => [x, 5.56 + 0.54 * sin(0.16 * x) + 0.16 * sin(0.36 * x), 0.42 * cos(x * 0.23) + 0.49];
  function random(seed) {
    return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  }
  function capillary(b, low) {
    const n = low ? 46 : 88,
      steps = low ? 24 : 52;
    const surface = (u, v, r) => {
      const x = 52 * v - 26;
      const theta = PI * (1.07 + 0.605 * u + 0.035 * sin(0.3 * x)) * 2;
      const [a, h, z] = pos(x);
      r += 0.065 * sin(0.6 * x + theta * 4) + 0.055 * cos(0.3 * x - 2 * theta);
      return [a, h + sin(theta) * r, z + cos(theta) * r];
    };
    // Keep the near wall open so the biconcave cells remain visible.
    for (const [k, r] of [
      [K.lumen, 4.46],
      [K.vascular, 4.98],
    ])
      b.patch(steps, n, (u, v) => [surface(u, v, r), k, u, v], false, 0, k === K.vascular);
    for (const side of [0, 1]) {
      b.patch(3, n, (u, v) => [surface(side, v, 4.46 + 0.52 * u), K.edge, u, v], false, 0, side === 0);
      M.line(
        b,
        K.edge,
        trace(n, (v) => surface(side, v, 4.71)),
        0.29,
        low ? 6 : 12,
      );
    }
    for (let i = 0; i < 6; i++) {
      const loc = surface(0.45 + 0.27 * sin(i * 2.1), 0.085 + 0.169 * i, 4.35);
      M.ball(b, K.nucleus, loc, [2.8, 1.13, 0.72], low ? 11 : 23, low ? 6 : 15);
    }
  }
  function mitochondrion(b, p, low) {
    M.ball(b, K.mito, p, [1.03, 0.39, 0.41], low ? 10 : 20, low ? 7 : 12);
    for (let j = -3; j <= 3; j++) {
      const a = j * 0.216;
      M.line(
        b,
        K.crest,
        trace(low ? 5 : 12, (t) => {
          const x = a + 0.04 * sin(6 * t + j);
          const r = sqrt(1 - (x / 1.03) ** 2);
          return [p[0] + x, p[1] + 0.39 * r * sin(3.35 * (t - 0.5)), p[2] + 0.41 * r * cos(3.35 * (t - 0.5))];
        }),
        0.037,
        low ? 4 : 7,
      );
    }
  }
  function fiber(low) {
    const b = M.builder(),
      gen = random(416);
    capillary(b, low);
    // A cut along the side of the fibre. Offset the striations slightly
    // between adjacent bundles, leaving a strip of intact membrane behind.
    const outline = (u, v) => {
      const x = 54 * u - 27,
        z = -4.6 + 6.1 * v;
      return [x, -0.43 + 0.14 * cos(0.89 * x + 0.6 * z) - 0.035 * z * z, z];
    };
    b.patch(68, 15, (u, v) => [outline(u, v), K.membrane, u, v]);
    M.line(
      b,
      K.sheath,
      trace(80, (t) => outline(t, 1)),
      0.18,
      low ? 6 : 12,
    );
    for (let i = 0; i < 8; i++) {
      const y = -1.44 - 1.44 * i,
        phase = gen() * 0.35;
      const z = 1.18 + 0.9 * sin(i * 0.59);
      const center = (x) => [
        x,
        y + 0.096 * sin(0.6 * x + phase) + 0.11 * cos(i * 0.35),
        z + 0.11 * cos(0.53 * x),
      ];
      const n = low ? 110 : 230;
      // Values.u is the axial coordinate measured in illustrative repeats.
      b.patch(
        low ? 10 : 24,
        n,
        (u, v) => {
          const x = 53 * v - 26.5;
          const a = turn * u,
            r = 0.723 + 0.026 * sin(3.7 * x + phase) + 0.014 * cos(8 * a);
          const [_, h, d] = center(x);
          return [[x, h + r * cos(a), d + r * sin(a)], K.fibril, (x - phase) / 3.0, i];
        },
        true,
      );
      for (let j = -8; j <= 8; j++) {
        let x = 3 * j + phase;
        M.line(b, K.zdisk, [center(x - 0.044), center(x + 0.044)], 0.77, low ? 8 : 15, 1, false);
        M.line(b, K.band, [center(x + 1.472), center(x + 1.528)], 0.745, low ? 8 : 15, 1, false);
      }
      if (i !== 7) {
        for (let j = 0; j < 3; j++) {
          const x = (j - 1) * 12 + (gen() - 0.5) * 8;
          const [_, h, d] = center(x);
          mitochondrion(b, [x, h - 0.65, d + 0.51], low);
        }
        for (let t = 0; t < (low ? 1 : 3); t++)
          M.line(
            b,
            K.collagen,
            trace(55, (k) => [k * 48 - 24, y - 0.66 + 0.095 * sin(k * 60 + t), z + 0.33 + 0.036 * t]),
            0.039,
            low ? 4 : 6,
          );
      }
    }
    const p = [8, -1.04, 1.86];
    M.ball(b, K.nucleus, p, [3.72, 0.97, 0.78], low ? 12 : 25, low ? 8 : 15);
    M.ball(b, K.nuc, [7.39, -0.97, 2.49], [0.53, 0.3, 0.23], low ? 8 : 14, 8);
    // Endomysial strands bridge the narrow space around the small vessel.
    for (let i = 0; i < (low ? 11 : 28); i++) {
      const z = gen() * 4 - 3;
      const v = gen();
      M.line(
        b,
        K.collagen,
        trace(75, (t) => [
          51 * t - 25.5,
          -0.14 + 0.44 * v + 0.15 * sin(21 * t + 2 * i) + 0.052 * sin(89 * t + i),
          z + 0.13 * cos(35 * t + i),
        ]),
        0.02 + 0.047 * gen(),
        low ? 4 : 6,
      );
    }
    return b.finish();
  }
  function circulation(store, c, low) {
    const wall = (store.wall ??= fiber(low));
    const red = (store.red ??= S.GasMesh.erythrocyte(low));
    const output = [draw(wall)];
    // A monotonic phase from the integrated whole-body beat clock. Neither
    // the local velocity nor the hematocrit was measured by these trials.
    const phase = c.beats + 0.055 * sin(turn * c.beats);
    for (let i = 0; i < 8; i++) {
      const s = i + phase * 0.46;
      const x = (s - 8 * floor(s / 8)) * 8.87 - 35.48;
      const a = 0.62 + 0.83 * sin(i * 4.36 + 0.37 * phase);
      const front = V.normalize([sin(a), 0.31 * cos(0.36 * phase + i), cos(a)]);
      const up = V.normalize(V.cross(front, [1, 0, 0]));
      const center = V.add(pos(x), [0, 0.115 * sin(i + phase * 0.4), 0.17]);
      output.push(
        draw(red, false, {
          right: V.cross(up, front),
          up,
          front,
          center,
          tint: 0.95 + 0.06 * sin(phase * 0.3 + i),
        }),
      );
    }
    return output;
  }
  // Three illustrative lengths spanning the biopsy means in other muscles.
  const lengths = Object.freeze([1.19, 1.28, 1.37]);
  function geometry(preset = 0, choice = 1) {
    const selected = samples[preset],
      thin = lengths[choice],
      thick = 1.65;
    if (!selected || !thin) throw new RangeError('filament reference');
    const z = selected.length / 2,
      end = z - thin;
    return { ...selected, z, end, thin, thick, overlap: Math.min(thin, thick / 2 - end) };
  }
  function unit(low, g) {
    const b = M.builder();
    const { z, end, thick } = g;
    const beads = low ? 9 : 21,
      rows = low ? 5 : 7;
    // An expanded transverse section so that longitudinal overlap is readable.
    for (const side of [-1, 1]) {
      const x = z * side;
      for (let j = 0; j < (low ? 8 : 19); j++) {
        const p = (j * turn) / (low ? 8 : 19);
        const ring = trace(20, (s) => [x + 0.034 * cos(8 * s + p), -0.64 + s * 1.28, -0.46 + 0.4 * cos(p)]);
        M.line(b, K.zdisk, ring, 0.029, low ? 5 : 7);
      }
      for (let j = 0; j < 15; j++) {
        const y = -0.61 + j * 0.088;
        M.line(
          b,
          K.zdisk,
          trace(14, (s) => [x - 0.035 * sin(7 * s + j), y + 0.03 * sin(7 * s + j), -0.83 + s * 0.867]),
          0.024,
          low ? 4 : 7,
        );
      }
      M.line(
        b,
        K.zdisk,
        [
          [x, -0.67, -0.45],
          [x, 0.67, -0.45],
        ],
        0.056,
        12,
      );
    }
    for (let k = 0; k < (low ? 2 : 3); k++) {
      const depth = -k * 0.29;
      for (let i = 0; i < rows; i++) {
        const y = (i - (rows - 1) * 0.5) * (1.046 / (rows - 1));
        const length = thick / 2;
        const thickLine = [
          [-length, y, depth],
          [length, y, depth],
        ];
        M.line(b, K.myosin, thickLine, 0.04, low ? 7 : 12);
        M.line(
          b,
          K.middle,
          [
            [-0.037, y, depth],
            [0.037, y, depth],
          ],
          0.049,
          low ? 7 : 12,
        );
        for (const side of [-1, 1]) {
          const h = y + 0.08;
          const origin = depth + 0.062;
          const path = (v, sign) => {
            const a = v * turn * (low ? 5 : 9) + sign;
            return [side * (end + (z - end) * v), h + 0.018 * sin(a), origin + 0.018 * cos(a)];
          };
          for (const angle of [0, PI]) {
            M.line(
              b,
              K.actin,
              trace(low ? 23 : 58, (v) => path(v, angle)),
              0.014,
              low ? 4 : 6,
            );
            if (!low && k === 0)
              for (let j = 0; j < 33; j++) M.ball(b, K.actin, path((j + 0.5) / 33, angle), 0.019, 6, 4);
          }
          for (let j = 0; j < beads; j++) {
            const a = turn * j * 0.375 + (i + 0.6) * 0.25;
            const x = side * (0.092 + ((length - 0.13) * (j + 0.5)) / beads);
            const one = [x, y + 0.025 * cos(a), depth + 0.025 * sin(a)];
            const two = [x + side * 0.024, y + 0.065 * cos(a), depth + 0.065 * sin(a)];
            M.line(b, K.myosin, [one, two], 0.011, low ? 4 : 6);
            M.ball(b, K.tip, two, [0.025, 0.016, 0.016], low ? 5 : 8, low ? 3 : 5);
          }
          // A schematic elastic path joins the edge of the A band to the disc.
          M.line(
            b,
            K.collagen,
            trace(low ? 12 : 32, (t) => [
              side * (length + (z - length) * t),
              y + 0.013 * sin(48 * t),
              depth + 0.01 * cos(48 * t),
            ]),
            0.006,
            low ? 4 : 6,
          );
        }
      }
      M.line(
        b,
        K.middle,
        [
          [0, -0.64, depth],
          [0, 0.64, depth],
        ],
        0.018,
        7,
      );
    }
    return b.finish();
  }
  function points(model) {
    const d = S.Glut4Data;
    const a = d.models[model].xyz;
    return Array.from({ length: a.length / 3 }, (_, i) => a.slice(i * 3, i * 3 + 3).map((x) => x / d.scale));
  }
  function backbone(model, low) {
    const { start, spans } = S.Glut4Data,
      p = points(model),
      b = M.builder();
    // The tube follows deposited C-alpha positions. Broad helical strips
    // follow the same trace with their normals defined by local curvature.
    M.line(b, K.loop, S.MicroMesh.samples(p, low ? 2 : 3), 0.71, low ? 5 : 8);
    for (const [j, [i0, i1]] of spans.entries()) {
      const raw = p.slice(i0 - start, i1 + 1 - start);
      const n = low ? 3 : 6;
      const rail = M.samples(raw, n);
      const t = rail.map((r, i) =>
        V.normalize(V.sub(rail[Math.min(i + 1, rail.length - 1)], rail[Math.max(0, i - 1)])),
      );
      const across = rail.map((p, i) => {
        const a = rail[Math.max(0, i - 2 * n)],
          b = rail[Math.min(i + 2 * n, rail.length - 1)];
        const radial = V.sub(p, V.scale(V.add(a, b), 0.5));
        return V.normalize(V.cross(radial, t[i]));
      });
      const k = j < 6 ? K.outer : K.inner;
      const r = M.frames(rail);
      b.patch(
        low ? 6 : 10,
        rail.length - 1,
        (u, v) => {
          const i = Math.round(v * (rail.length - 1));
          let y = across[i];
          if (!Number.isFinite(y[0]) || V.dot(y, y) < 0.8) y = r[i].up;
          const x = V.cross(y, t[i]);
          const f = 0.53 + 0.47 * Math.min(1, v * 7, (1 - v) * 7);
          return [
            M.point(
              { center: rail[i], right: x, up: y, front: t[i] },
              0.84 * cos(turn * u) * f,
              1.86 * sin(turn * u) * f,
            ),
            k,
            u,
            v,
          ];
        },
        true,
      );
    }
    return b.finish();
  }
  function bilayer(low) {
    const b = M.builder(),
      gen = random(821);
    for (let iy = -5; iy <= 5; iy++) {
      for (let ix = -7; ix <= 7; ix++) {
        const x = 6.31 * ix + (iy % 2) * 2.95 + 0.92 * (gen() - 0.5);
        const z = 5.86 * iy + 1.08 * (gen() - 0.5);
        // Keep the viewing window cut away on the near side.
        if ((x * x) / 28 ** 2 + (z * z) / 25 ** 2 < 1 || (z > 4 && abs(x) < 27 + 0.23 * z)) continue;
        for (const s of [-1, 1]) {
          const y = s * (18.2 + gen() * 1.8);
          M.ball(b, K.head, [x, y, z], [2.51, 2.69, 2.44], low ? 7 : 11, low ? 4 : 8);
          for (let i = -1; i <= 1; i += 2) {
            const phase = gen() * turn;
            M.line(
              b,
              K.tail,
              trace(low ? 5 : 9, (f) => [
                x + 1.17 * i + 0.58 * sin(f * 8 + phase),
                y * (1 - f * 0.918),
                z + 0.7 * cos(f * 8 + phase) + 0.33 * f,
              ]),
              1.08,
              low ? 4 : 7,
            );
          }
        }
      }
    }
    return b.finish();
  }
  function layers(store, view, clock, low) {
    if (view.mode === 'fiber') return circulation(store, clock, low);
    if (view.mode === 'unit') {
      const g = geometry(clock.posture, clock.length);
      const code = 'unit' + clock.posture + '-' + clock.length;
      return [draw((store[code] ??= unit(low, g)))];
    }
    if (view.mode !== 'glut') throw new RangeError('muscle view');
    const n = clock.structure;
    const items = [draw((store['backbone' + n] ??= backbone(n, low)))];
    if (clock.lipids) items.push(draw((store.bilayer ??= bilayer(low))));
    return items;
  }
  S.MealRideMesh = Object.freeze({ layers, K, samples, lengths, geometry, points });
})(globalThis.HWMStudio);
