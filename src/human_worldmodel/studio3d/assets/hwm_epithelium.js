/* Illustrative proximal epithelial ultrastructure, in micrometres.
 * A small subset of the brush and organelles are drawn for legibility.
 * The same cut surface is mapped to a tubule wall or a single cell. */
(function (S) {
  'use strict';
  const { builder, ball, line, power, samples } = S.MicroMesh;
  const { PI, sin, cos, sqrt, floor, max, round, abs } = Math;
  const tau = PI * 2;
  function random(seed) {
    let value = (seed * 2654435761) >>> 0;
    return () => (value = (Math.imul(value, 1664525) + 1013904223) >>> 0) / 4294967296;
  }
  const mat = Object.freeze({
    cortex: 10,
    membrane: 11,
    microvillus: 12,
    nucleus: 13,
    nucleolus: 14,
    mitochondrion: 15,
    crista: 16,
    matrix: 17,
    vessel: 18,
    wall: 19,
    blood: 20,
    sugar: 21,
    trace: 22,
    spill: 23,
    base: 24,
    vesicle: 25,
    junction: 26,
    cytosol: 27,
    glut: 28,
    pump: 29,
    coat: 39,
    granule: 40,
    golgi: 41,
    sodium: 42,
    cap: 43,
    channel: 44,
    er: 45,
    filament: 46,
    route: 47,
  });
  // An oblique cut leaves a small amount of relief. Mapping each disc
  // through the same chart as its cell keeps details on the exposed face.
  function disc(b, map, kind, x, y, w, h, z, lift, angle, n, texture = 0) {
    const c = cos(angle),
      s = sin(angle);
    b.patch(
      n,
      n >= 30 ? 8 : 3,
      (u, v) => {
        const t = tau * u,
          r = sin(PI * 0.5 * v);
        const d = texture * (0.028 * sin(3 * t + 0.4) + 0.019 * cos(5 * t - 1.3)) * r;
        const i = w * cos(t) * r * (1 + d),
          j = h * sin(t) * r * (1 + d);
        return [map(x + c * i - s * j, y + s * i + c * j, z + lift * cos(PI * 0.5 * v)), kind, 1 - r, r];
      },
      true,
      1,
      true,
    );
  }
  function organelles(b, map, key, big = false, low = false) {
    const rand = random(key + 124),
      rich = big && !low;
    const x0 = (rand() - 0.5) * 0.165,
      y0 = -0.055 + 0.13 * (rand() - 0.5);
    const rx = 0.371 + 0.072 * rand(),
      ry = 0.343 + 0.052 * rand(),
      N = rich ? 58 : big ? 32 : low ? 11 : 22;
    const face = (m, x, y, w, h, z, d, a = 0, n = N, k = 0) => disc(b, map, m, x, y, w, h, z, d, a, n, k);
    // The perinuclear rim and darker central section are distinct surfaces.
    face(mat.membrane, x0, y0, rx + 0.044, ry + 0.042, 0, 0.17, 0, N, 1);
    face(mat.nucleolus, x0, y0, rx + 0.022, ry + 0.025, 0.052, 0.15, 0, N, 1);
    face(mat.nucleus, x0, y0, rx, ry, 0.09, big ? 0.59 : 0.28, 0, N, 1);
    face(
      mat.granule,
      x0 - 0.092,
      y0 - 0.018,
      0.116,
      0.1,
      big ? 0.632 : 0.336,
      big ? 0.28 : 0.13,
      0.42,
      rich ? 31 : 10,
      1,
    );
    if (big) {
      for (let j = 0; j < (rich ? 112 : 27); j++) {
        const t = tau * rand(),
          r = 0.29 + 0.66 * sqrt(rand());
        const x = x0 + rx * r * cos(t),
          y = y0 + ry * r * sin(t),
          s = 0.004 + 0.021 * rand();
        if ((x - x0 + 0.092) ** 2 + (y - y0 + 0.018) ** 2 < 0.015) continue;
        face(
          j % 3 ? mat.granule : mat.nucleolus,
          x,
          y,
          s,
          s * 0.86,
          0.095 + 0.59 * sqrt(1 - r * r),
          0.02,
          t,
          7,
        );
      }
      for (let j = 0; j < (rich ? 29 : 10); j++) {
        const a = (tau * j) / (rich ? 29 : 10);
        face(
          mat.nucleolus,
          x0 + (rx + 0.014) * cos(a),
          y0 + (ry + 0.01) * sin(a),
          0.015,
          0.009,
          0.102,
          0.072,
          a,
          8,
        );
      }
    }
    function mitochondrion(x, y, w, h, a) {
      const steps = rich ? 24 : big ? 15 : low ? 7 : 10;
      face(mat.mitochondrion, x, y, w, h, 0, 0.145, a, steps);
      if (low && !big) return;
      face(mat.crista, x, y, w * 0.84, h * 0.91, 0.07, 0.124, a, steps);
      face(mat.mitochondrion, x, y, w * 0.76, h * 0.84, 0.12, 0.098, a, steps);
      if (big) {
        // Alternating folds of the inner membrane.
        const count = rich ? 7 : 4;
        for (let i = 0; i < count; i++) {
          const v = 0.66 * ((2 * i) / (count - 1) - 1);
          const sign = i % 2 ? 1 : -1,
            amount = sqrt(1 - v * v);
          const p = Array.from({ length: rich ? 7 : 4 }, (_, j) => {
            const t = j / (rich ? 6 : 3),
              u = sign * (0.83 - 1.25 * t) * amount;
            const px = w * u,
              py = h * (v + 0.08 * sin(t * PI) * sign);
            return map(
              x + cos(a) * px - sin(a) * py,
              y + sin(a) * px + cos(a) * py,
              0.166 + 0.064 * sqrt(max(0.001, 1 - v * v - u * u)),
            );
          });
          line(b, mat.crista, p, rich ? 0.029 : 0.038, rich ? 6 : 4);
        }
      }
    }
    for (let j = 0; j < 6; j++) {
      if (low && !big && j % 2) continue;
      const x = -0.77 + 0.306 * j + 0.095 * rand(),
        h = 0.088 + 0.114 * rand();
      mitochondrion(x, -0.765 + 0.124 * rand(), 0.052 + 0.039 * rand(), h, (rand() - 0.5) * 0.86);
    }
    for (const side of [-1, 1]) {
      for (let j = 0; j < (big ? 4 : 2); j++) {
        const x = side * (0.62 + 0.105 * (j % 2) + 0.086 * rand());
        mitochondrion(
          x,
          -0.39 + 0.272 * j + 0.09 * rand(),
          0.064 + 0.012 * rand(),
          0.081 + 0.063 * rand(),
          (rand() - 0.5) * 1.08,
        );
      }
    }
    // Subapical endocytic vesicles. Their number is an illustration only.
    for (let j = 0; j < (rich ? 67 : big ? 23 : low ? 2 : 9); j++) {
      const x = 1.76 * rand() - 0.88,
        y = 0.6 + 0.286 * rand(),
        r = 0.008 + 0.047 * rand() ** 2;
      face(mat.vesicle, x, y, r, r * 0.9, 0.02, 0.096, 0, rich ? 12 : 7);
      if (big && r > 0.026) face(mat.junction, x, y, r * 0.62, r * 0.58, 0.08, 0.056, 0, 10);
    }
    if (!big) return;
    if (rich) {
      for (let j = 0; j < 288; j++) {
        const x = rand() * 1.94 - 0.97,
          y = rand() * 1.86 - 0.93;
        if (((x - x0) / rx) ** 2 + ((y - y0) / ry) ** 2 < 1.22) continue;
        const r = 0.012 + 0.069 * rand() ** 4;
        ball(b, j % 3 === 0 ? mat.junction : mat.filament, map(x, y, 0.017), [r, 0.9 * r, r], 5, 3);
      }
    }
    for (let k = 0; k < 4; k++) {
      const path = Array.from({ length: 20 }, (_, j) => {
        const t = j / 19;
        return map(
          -0.42 + 0.68 * t - 0.018 * k,
          0.49 + 0.048 * k - 0.054 * sin(PI * t) + 0.028 * sin(t * 5 + 2),
          0.107,
        );
      });
      line(b, mat.golgi, path, (t) => 0.056 + 0.042 * abs(cos(PI * t)) ** 6, rich ? 8 : 5);
    }
    // Curved sheets around the nuclear envelope with occasional granules.
    for (const side of [-1, 1])
      for (let j = 0; j < 3; j++) {
        const path = Array.from({ length: 24 }, (_, i) => {
          const a = i * 0.063 - 0.67 - j * 0.084;
          const r = 0.466 + 0.043 * j + 0.011 * cos(a * 13 + j);
          return map(x0 + side * r * cos(a), y0 + r * sin(a), 0.064);
        });
        line(b, mat.er, path, 0.051, rich ? 7 : 4);
        if (rich) for (let i = 1; i < 24; i += 2) ball(b, mat.granule, path[i], 0.067, 7, 4);
      }
    for (let j = 0; j < 13; j++) {
      const x = -0.91 + j * 0.152;
      const path = Array.from({ length: 12 }, (_, i) => {
        const t = i / 11,
          h = j % 2 ? 0.126 : 0.337;
        return map(x + 0.012 * sin(4 * t + j), -0.991 + h * sin(t * PI), 0.044);
      });
      line(b, mat.membrane, path, 0.027, 5);
    }
  }
  function brush(b, base, tangent, length, radius, key, high) {
    const c = sin(key),
      s = cos(key);
    // Vary the tip only slightly and keep the basal end inside the cell.
    const n = high ? 9 : 4;
    const radii = high ? [0.74, 1.1, 0.92, 0.89, 0.94, 0.93, 0.98, 0.92, 0.7, 0] : [0.78, 1, 0.94, 0.8, 0];
    b.patch(
      high ? 8 : 5,
      n,
      (u, v) => {
        const h = high
          ? [-0.06, 0.05, 0.18, 0.36, 0.56, 0.72, 0.85, 0.94, 0.978, 1][round(v * n)]
          : [-0.06, 0.17, 0.67, 0.94, 1][round(v * n)];
        const theta = tau * u,
          rad = radius * radii[round(v * n)];
        const px = rad * cos(theta),
          py = h * length,
          pz = rad * sin(theta);
        const wobble = radius * h * h * 0.8;
        const r = tangent.right,
          f = tangent.front,
          d = tangent.up;
        return [
          base.map((x, j) => x + (px + wobble * c) * r[j] + py * d[j] + (pz + wobble * s) * f[j]),
          mat.microvillus,
          h,
          0.5 + 0.5 * c,
        ];
      },
      true,
      2,
      true,
    );
  }
  const top = (x, z) =>
    7 + 0.15 * cos(x * 0.77) + 0.14 * sin(z * 1.22 + x * 0.42) + 0.096 * cos(1.4 * x + z * 1.7);
  const lip = (x, z) => -7 + 0.11 * sin(1.8 * x + z);
  const half = 6.42;
  function outline(u, v, z, shift = 0) {
    const t = 0.5 + 0.5 * v;
    const a = shift + half * u;
    // Adjacent faces share a folded lateral boundary.
    const x =
      a +
      0.175 * sin(13 * v + z + a * 0.24) +
      0.369 * sin(5 * v + 0.15 * z + 0.214 * a) +
      0.27 * cos(2 * v + a * 0.57);
    const relief =
      0.16 * (1 - u * u) * (1 - v * v) +
      0.062 * sin(x * 1.34 + v * 2.47) * cos(5 * v) +
      0.061 * cos(6 * v - 0.6 * x);
    return [x, lip(x, z) * (1 - t) + top(x, z) * t, z + relief];
  }
  function cell(low) {
    const b = builder(),
      rand = random(146),
      n = low ? 17 : 36;
    const offsets = [-2 * half, 0, 2 * half];
    for (const center of offsets) {
      const map = (x, y, z) => outline(x, y, z, center);
      const main = !center;
      const cut = (x, y, z) => map(x, y, z);
      // Front section, back, apical, basal and lateral faces.
      for (const z of [0, -11])
        b.patch(
          n,
          n,
          (u, v) => [map(2 * u - 1, 2 * v - 1, z), z ? mat.cortex : mat.cytosol, u, v],
          false,
          0,
          !!z,
        );
      for (const side of [-1, 1]) {
        b.patch(
          n,
          n,
          (u, v) => [map(2 * u - 1, side, -11 * v), side === 1 ? mat.cortex : mat.base, 1, u],
          false,
          0,
          side < 0,
        );
        b.patch(n, n, (u, v) => [map(side, 2 * v - 1, -11 * u), mat.membrane, u, v], false, 0, side < 0);
        const edge = Array.from({ length: 54 }, (_, i) => map(side, (2 * i) / 53 - 1, 0.005));
        line(b, mat.membrane, edge, 0.093, low ? 5 : 8);
        const junction = Array.from({ length: 12 }, (_, i) => map(side, 0.86, -i));
        line(b, mat.junction, junction, 0.17, 7);
        const seam = Array.from({ length: 54 }, (_, i) => map((2 * i) / 53 - 1, side, 0.018));
        line(b, side < 0 ? mat.base : mat.coat, seam, 0.104, 7);
      }
      organelles(b, cut, Math.round(30 + center), true, low || !main);
      const nx = low ? 26 : main ? 53 : 38,
        nz = low ? 9 : main ? 23 : 14;
      const axes = { right: [1, 0, 0], up: [0, 1, 0], front: [0, 0, 1] };
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < nz; j++) {
          const base = map(
            ((i + 0.33 + 0.32 * rand()) * 1.96) / nx - 0.98,
            1,
            -0.066 - ((j + 0.41 * rand()) * 10.74) / nz,
          );
          const h = 1.68 + 0.54 * rand() + 0.14 * cos(i * 0.4 + j * 0.2);
          brush(
            b,
            base,
            axes,
            h,
            (0.87 + 0.21 * rand()) * (low ? 0.194 : main ? 0.097 : 0.143),
            rand() * tau,
            !low && main && j < 6,
          );
          if (j === 0 && main) {
            const root = [
              base,
              [base[0], base[1] - 0.32, base[2] + 0.17],
              [base[0] + 0.093, base[1] - 0.61, 0.04],
            ];
            line(b, mat.filament, root, 0.033, 4);
          }
        }
    }
    for (let j = 0; j < 3; j++) {
      const a = Array.from({ length: 151 }, (_, i) => {
        const x = 40 * (i / 150 - 0.5);
        return [x, -7.27 - 0.113 * j + 0.066 * sin(x * 1.6) + 0.031 * sin(x * 4 + j), -0.6 + 0.21 * j];
      });
      line(b, mat.base, a, 0.087, 7);
    }
    return b.finish();
  }
  S.Epithelium = Object.freeze({ mat, random, disc, organelles, brush, outline, top, cell });
})(globalThis.HWMStudio);
