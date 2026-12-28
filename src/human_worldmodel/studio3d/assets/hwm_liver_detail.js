/* Illustrative human sinusoid and hepatocyte in micrometres.
 * Static tissue is built once. Moving cells follow a centreline parametrised
 * by arc length. Time here is a microscope clock, independent of meal time. */
(function (S) {
  'use strict';
  const M = S.MicroMesh,
    V = S.Math.Vec3,
    D = S.LiverMesh,
    A = S.Liver.anatomy;
  const { K, each, tau, offset, point, random, lerp, draw, path, place } = D;
  const { PI, abs, hypot, sin, cos, min, max, sqrt } = Math;
  const lumen = A.diameter * 0.5;
  // Smooth biconcave approximation. Local y is the disc normal.
  function erythrocyte(low = false) {
    const b = M.builder();
    b.patch(
      low ? 16 : 32,
      low ? 12 : 24,
      (u, v) => {
        const a = tau * u,
          q = PI * (v - 0.5),
          r = cos(q),
          x = r * r;
        const thick = 0.5 * sin(q) * (0.81 + 7.83 * x - 4.39 * x * x);
        return [[3.65 * r * cos(a), thick, 3.61 * r * sin(a)], K.blood, 0.77 + 0.32 * x, v];
      },
      true,
      3,
      true,
    );
    return b.finish();
  }
  function stream(mesh, line, seconds, seed, step = 12.8) {
    const n = Math.max(1, Math.floor(line.length / step));
    const stride = line.length / n;
    return each(n, (u, i) => {
      const k = i + seed * 43;
      const dist = seconds * A.speed + u * line.length + (seed % 1) * stride + 1.53 * sin(k * 23);
      const item = place(
        mesh,
        line,
        dist,
        0.93 + 0.056 * cos(k * 3.7),
        0,
        0.31 * sin(k * 6.8 + seconds * 22),
      );
      const p = item.pose,
        { up, front } = p;
      const roll = 0.51 * sin(k * 48 + seconds * 16) + 0.51 * cos(0.12 * p.center[0] + k);
      p.up = V.scaleAndAdd(V.scale(up, cos(roll)), front, -sin(roll));
      p.front = V.cross(p.right, p.up);
      p.center = V.scaleAndAdd(p.center, p.right, 0.11 * cos(k * 12));
      return item;
    });
  }
  function bileMarkers(mesh, line, seconds, n) {
    // Bile markers communicate direction only. No fitted bile flux.
    return each(n, (u) => place(mesh, line, seconds * A.speed * 0.19 + u * line.length, 0.59, 0.29));
  }
  function wall(path, low, cut) {
    const b = M.builder();
    const r = lumen + 0.38;
    D.vessel(b, K.endo, path, r, 0.38, low ? 13 : 29, cut, 0.05);
    const f = M.frames(path);
    const last = f.length - 1;
    const seed = random(892);
    // Endothelial junctions and flattened nuclei on the abluminal surface.
    for (let j = 0; j < (cut ? 2 : 4); j++) {
      const a = PI + (j * PI) / 2 + 0.08;
      const edges = f.map((q, i) => {
        const phase = a + 0.13 * sin(i * 0.18 + j * 2) + 0.082 * cos(i * 0.37 + j);
        return M.point(q, r * cos(phase), r * sin(phase));
      });
      M.line(b, K.thread, edges, 0.086, 5, 0.83);
      for (let i = 3 + j * 7; i < last - 3; i += 16 + Math.floor(7 * seed())) {
        const q = f[i],
          angle = a + (j === 1 ? 0.95 : 0.21) * PI * 0.5;
        const y = cos(angle),
          z = sin(angle);
        const center = M.point(q, 4.76 * y, 4.76 * z);
        const dir = V.normalize(V.sub(center, q.center));
        const base = { right: q.front, up: V.cross(dir, q.front), front: dir };
        M.ball(b, K.endon, center, [2.44, 1.16, 0.53], low ? 8 : 14, 6, 1.06, base);
        const seam = [];
        for (let t = -4; t <= 4; t++) {
          const g = f[max(0, min(last, i + t))];
          const v = angle + t * 0.18;
          seam.push(M.point(g, 4.31 * cos(v), 4.31 * sin(v)));
        }
        M.line(b, K.endo, seam, 0.12, 5, 0.78);
      }
    }
    return b.finish();
  }
  function macrophage(b, f, seed, low) {
    const rand = random(seed);
    const p = M.point(f, -3.5, -1.9);
    const phase = rand() * tau;
    b.patch(
      low ? 11 : 21,
      low ? 7 : 13,
      (u, v) => {
        const a = u * tau,
          q = PI * (v - 0.5),
          r = cos(q);
        const g = 1 + 0.14 * cos(5 * a + phase + sin(5 * q)) + 0.12 * sin(7 * q - 2 * a);
        return [
          offset(p, 3.91 * r * cos(a) * g, 1.55 * r * sin(a) * g, 1.9 * sin(q) * (0.96 + 0.08 * cos(4 * q))),
          K.kupffer,
          1 + 0.15 * cos(a) * r,
          v,
        ];
      },
      true,
      3,
    );
    M.ball(b, K.endon, offset(p, -0.41, 0, 1.26), [2.07, 1.21, 0.81], 12, 7);
    for (let i = 0; i < 21; i++) {
      const a = rand() * tau,
        t = sin(a),
        j = cos(a);
      const q = offset(p, j * 3.7, t * 0.91, rand() - 0.46);
      const pts = [
        q,
        offset(q, j, t * 0.6, rand() - 0.45),
        offset(q, j * 2.4, -1.55 * rand(), 1.85 * rand() - 0.9),
      ];
      M.line(b, K.kupffer, M.samples(pts, 3), (s) => 0.38 * (1 - s) + 0.062, 5, 0.94);
    }
  }

  function sinPoint(x, row = 0) {
    return point(
      x,
      row * A.spacing +
        2.21 * sin(0.069 * x - 0.43 + row * 0.23) +
        1.55 * sin(0.141 * x + row * 0.81) +
        0.53 * cos(0.29 * x - 0.75 * row) +
        1.4 * cos(0.121 * x - row * 0.61),
      0.8 * sin(0.133 * x + 0.44 * row) - 0.56 * cos(0.051 * x + row),
    );
  }
  function sinusoid(low = false) {
    const b = M.builder(),
      ground = M.builder(),
      cap = M.builder(),
      bile = M.builder(),
      fluff = M.builder();
    const rand = random(65);
    const n = low ? 96 : 198;
    const lines = each(5, (_, i) => {
      const y = i - 2;
      const pts = Array.from({ length: n + 1 }, (_, j) => sinPoint((j / n - 0.5) * (146 - abs(y) * 8), y));
      return { lane: y, line: path(pts.slice().reverse()), pts, frames: M.frames(pts) };
    });
    const main = lines[2];
    const closed = wall(main.pts, low, false);
    const opened = wall(main.pts, low, true);
    const neighbours = lines.filter((x) => x.lane).map((x) => wall(x.pts, low, true));
    const trails = [];
    for (const row of [-1.5, -0.5, 0.5, 1.5]) {
      const span = abs(row) === 0.5 ? 139 : 129;
      const length = 8 + Math.round(rand());
      const stride = span / length;
      const start = -span * 0.5 + rand() * 4 - 2;
      for (let i = 0; i < length; i++) {
        const x = start + stride * (i + 0.5) + rand() * 1.5 - 0.75;
        const p = sinPoint(x, row);
        const center = offset(p, rand() - 0.5, 0, -4.51 + rand());
        const yRadius = 6.31 + 0.89 * rand();
        for (let layer = 1; layer <= 2; layer++) {
          D.parenchyma(
            ground,
            offset(center, layer === 1 ? 3 : -1, rand() * 1.8 - 0.9, -layer * 13.42),
            [stride * 0.562, 7.65, 7.57],
            rand(),
            true,
            false,
          );
        }
        D.parenchyma(b, center, [stride * 0.55, yRadius, 7.84], rand(), low);
        // Cytoplasmic lipid droplets. They are morphological marks only.
        for (let j = 0; j < (low ? 8 : 19); j++) {
          const a = tau * rand(),
            d = 3.1 + rand() * 2.48;
          const q = offset(center, d * cos(a), d * 0.71 * sin(a), 7.7 - 0.68 * (d / 5) ** 2 + rand() * 0.24);
          M.ball(
            b,
            j % 3 ? K.lipid : K.thread,
            q,
            [0.41, 0.34, 0.28],
            low ? 6 : 9,
            low ? 4 : 6,
            0.72 + 0.32 * rand(),
          );
        }
        if (i) {
          // Lateral intercellular canaliculi branch into the longitudinal route.
          const q = sinPoint(x - stride * 0.5, row);
          const edge = each(18, (t) =>
            offset(q, 0.49 * cos(10 * t + row), 10.6 * (t - 0.47), 1.56 + 3.77 * sin(PI * t)),
          );
          M.line(bile, K.bile, edge, (t) => 0.47 + 0.21 * sin(t * PI), 7, 1.08);
        }
      }
      const count = low ? 92 : 183;
      const route = each(count, (t) => {
        const x = start + span * ((t * count) / (count - 1));
        const q = sinPoint(x, row);
        return offset(
          q,
          0.11,
          2.36 * sin(x * (0.276 + 0.06 * cos(row * 5)) + row * 2) + 1.3 * sin(0.173 * x + row * 4),
          5.13 + 0.23 * sin(0.59 * x + row * 2),
        );
      });
      M.line(bile, K.bile, route, (t) => 0.54 + 0.085 * sin(t * 62), low ? 6 : 10, 0.97);
      trails.push(path(route));
    }
    for (const { frames: f, lane } of lines) {
      const rad = lumen + 0.86;
      // The perisinusoidal space is open. Villi fall short of the lumen.
      for (const dir of [-1, 1]) {
        if (abs(lane) === 2 && lane * dir > 0) continue;
        for (let i = 2; i < f.length - 2; i++) {
          const base = f[i],
            r = 0.2 * rand();
          const q = M.point(base, dir * (rad + 1 + r), 1.68 + rand() * 1.4);
          const p = M.point(base, dir * (rad - 0.31 + r), 1 + rand() * 1.4, rand() - 0.5);
          M.line(
            fluff,
            K.microvillus,
            [q, offset(lerp(q, p, 0.54), 0.11, 0.08, 0.21), p],
            (u) => 0.08 + (1 - u) * 0.095,
            5,
            0.79 + 0.32 * rand(),
          );
        }
      }
      // A narrow layer at the exposed back of the lumen. Leave the
      // central stream unobstructed even as erythrocytes roll.
      cap.patch(
        low ? 8 : 16,
        n,
        (u, v) => {
          const ang = PI * (1.13 + u * 0.74);
          const r = lumen - 0.194 + 0.06 * cos(21 * v + 2 * ang);
          return [
            M.point(f[Math.round(v * n)], r * cos(ang), r * sin(ang)),
            K.plasma,
            0.85 + 0.2 * sin(tau * v * 11),
            v,
          ];
        },
        false,
        0,
        true,
      );
      if (!lane) macrophage(fluff, f[Math.round(n * 0.694)], 474, low);
      if (lane === 1 || lane === -1)
        macrophage(fluff, f[Math.round(n * (lane === 1 ? 0.25 : 0.55))], 34 + lane, low);
    }
    return {
      surface: b.finish(),
      rock: ground.finish(),
      plasma: cap.finish(),
      bile: bile.finish(),
      fringe: fluff.finish(),
      closed,
      opened,
      neighbours,
      lines,
      trails,
      main: main.line,
    };
  }

  // Local oblique slice through a hepatocyte. The same perimeter drives the
  // closed membrane, the cut face, and its narrow edge.
  function rim(a) {
    const t = 0.93 - 0.053 * cos(6 * a + 0.6) + 0.052 * cos(3 * a - 1.2) + 0.029 * sin(5 * a);
    return [11.85 * t * cos(a), 10.47 * t * sin(a), 0.12 * sin(4 * a) + 0.22 * cos(3 * a)];
  }
  function shell(low, cut) {
    const b = M.builder();
    const n = low ? 48 : 92;
    const surface = (u, v) => {
      const a = tau * u,
        w = PI * ((cut ? 0.5 : 1) * v - 0.5),
        q = rim(a);
      const z = M.power(sin(w), 0.72),
        t = M.power(cos(w), 0.63);
      const r = t * (1 - 0.048 * cos(6 * w + 3 * a) * z * z + 0.019 * sin(8 * a) * sin(4 * w));
      return [
        [q[0] * r, q[1] * r, 9.19 * z + q[2] * r],
        K.tissue,
        0.87 + 0.05 * cos(5 * a) * r + 0.16 * max(0, z),
        v,
      ];
    };
    b.patch(n, low ? 15 : 28, surface, true, cut ? 1 : 3);
    if (cut)
      b.patch(
        n,
        low ? 11 : 21,
        (u, v) => {
          const p = rim(u * tau);
          const d = 0.068 * sin(17 * u + 3 * v) * v * (1 - v);
          return [[p[0] * v, p[1] * v, p[2] * v + d - 0.14 * (1 - v)], K.tissue, 0.98 - 0.14 * v ** 3, v];
        },
        true,
        1,
        true,
      );
    M.line(
      b,
      K.membrane,
      Array.from({ length: n + 1 }, (_, i) => rim((tau * i) / n)),
      0.127,
      8,
      0.99,
    );
    return b.finish();
  }
  function mitochondrion(b, p, angle, scale, low, seed) {
    const to = (x, y, z) =>
      offset(
        p,
        scale * (cos(angle) * x - sin(angle) * y),
        scale * (sin(angle) * x + cos(angle) * y),
        z * scale,
      );
    const bend = (x) => 0.31 * cos(x * 1.86 + seed * 1.1);
    const count = low ? 10 : 19;
    b.patch(
      low ? 9 : 21,
      count,
      (u, v) => {
        const a = tau * u,
          w = PI * (v - 0.5),
          x = 1.118 * sin(w);
        const r = 0.479 * M.power(cos(w), 0.76);
        return [to(x, bend(x) + r * cos(a), r * sin(a)), K.mito, 0.94 + 0.15 * cos(w), v];
      },
      true,
      3,
    );
    // Matrix and interlocking folds are modelled near the section plane.
    const at = (x, y, d) => to(x, bend(x) + y, d);
    b.patch(
      low ? 9 : 17,
      6,
      (u, v) => {
        const a = u * tau,
          x = 0.918 * v * cos(a),
          y = 0.331 * v * sin(a);
        return [at(x, y, 0.521 - 0.187 * x * x - 0.52 * y * y), K.matrix, 0.9 + 0.16 * v, v];
      },
      true,
      1,
      true,
    );
    for (let i = -2; i <= 2; i++) {
      const x = i * 0.291,
        side = i % 2 ? 1 : -1;
      const arc = each(6, (t) => {
        const k = x + 0.083 * sin(PI * t * 1.2);
        const y = (0.274 - t * 0.51) * side;
        return at(k, y, 0.554 - 0.187 * k * k - 0.52 * y * y);
      });
      M.line(b, K.crista, arc, 0.037 * scale, 5, 1.07);
    }
  }
  function nucleus(b, low, rand) {
    const q = point(-1.46, 0.43, 0.048);
    M.ball(b, K.nucleus, q, [3.88, 3.68, 3.23], low ? 20 : 41, low ? 14 : 28, 0.91);
    M.ball(b, K.nucleolus, offset(q, 0.82, -0.29, 2.85), [1.09, 0.99, 0.51], low ? 14 : 24, 12, 0.95);
    for (let i = 0; i < 74; i++) {
      const a = rand() * tau,
        r = 0.98 * sqrt(rand()),
        w = sqrt(1 - r * r);
      const p = offset(q, 3.88 * r * cos(a), 3.68 * r * sin(a), 3.23 * w);
      M.ball(b, i % 3 === 1 ? K.nucleus : K.chromatin, p, 0.04 + 0.12 * rand(), 7, 4, 0.76 + 0.32 * rand());
    }
    for (let i = 0; i < 3; i++) {
      const edge = each(76, (t) =>
        offset(
          q,
          (3.91 - i * 0.024) * cos(t * tau),
          (3.71 - i * 0.024) * sin(t * tau),
          0.025 + 0.188 * i + 0.076 * sin(7 * t * tau),
        ),
      );
      M.line(b, K.chromatin, [...edge, edge[0]], 0.093, 7, i === 1 ? 0.72 : 1);
    }
  }
  function reticulum(b, low, rand) {
    // Stacked rough ER cisternae wrapping part way around the nucleus.
    for (const [start, stop, count] of [
      [0.41, 2.71, 3],
      [3.12, 4.86, 4],
      [-0.97, -0.19, 2],
    ]) {
      for (let i = 0; i < count; i++) {
        const len = low ? 21 : 37;
        const first = start + 0.18 * rand(),
          last = stop - ((0.38 * i) / count) * rand();
        const s = (u, v) => {
          const a = first + (last - first) * u;
          const r = 4.22 + 0.59 * i + 0.42 * v + 0.118 * sin(11 * a + 0.42 * i);
          const h = 0.27 + 0.146 * sin(tau * v) + 0.147 * cos(a * 7 + i * 0.34);
          return offset([-1.46, 0.43, 0], r * cos(a), 0.98 * r * sin(a), h);
        };
        b.patch(len, 5, (u, v) => [s(u, v), K.er, 0.82 + 0.22 * v, v]);
        M.line(
          b,
          K.er,
          each(len + 1, (_, k) => s(k / len, 0)),
          0.083,
          6,
          1.14,
        );
        for (let j = 0; j < (low ? 11 : 23); j++)
          M.ball(b, K.thread, s(rand(), 0.15 + rand() * 0.19), 0.057, 5, 3, 0.87);
      }
    }
  }
  function cytoplasm(low) {
    const b = M.builder();
    const rand = random(922);
    nucleus(b, low, rand);
    reticulum(b, low, rand);
    const spots = [
      [4.94, 3.01, 0.85, 1.27],
      [6.95, 2.26, -1.16, 0.82],
      [3.68, 5.32, 0.81, 0.77],
      [0.39, 7.69, -0.32, 1.19],
      [-2.45, 7.83, 0.19, 0.82],
      [-5.13, 6.32, 0.6, 0.98],
      [-7.59, 3.55, -1.2, 1.14],
      [-9.04, 0.61, 0.92, 0.88],
      [-8.39, -2.47, -0.94, 0.69],
      [-6.38, -4.74, -0.77, 1.12],
      [-3.92, -6.94, 0.61, 0.96],
      [0.67, -6.45, -0.58, 1],
      [1.03, -4.44, 0.93, 0.89],
      [3.57, -5.34, 0.91, 1.12],
      [5.51, -4.18, 0.57, 0.73],
      [5.73, -1.48, 1.78, 1.05],
      [3.66, 0.58, 2.01, 0.77],
      [8.78, 0.15, -1.06, 1.16],
    ];
    for (const [x, y, a, r] of spots) mitochondrion(b, [x, y, 0.31], a, r, low, rand() * tau);
    const rosettes = [
      [6, -3, 1],
      [3.62, -2.61, 1.1],
      [5.91, 5.07, 0.72],
      [-5.08, -5.71, 0.58],
      [-0.04, -7.92, 0.58],
      [8.08, -1.81, 0.67],
      [-7.62, 1.17, 0.56],
      [2.41, 6.02, 0.64],
    ];
    const focusPatch = [];
    for (const [g, [x, y, scale]] of rosettes.entries()) {
      if (g === 1) focusPatch.push(b.indexCount());
      for (let i = 0; i < (low ? 22 : 64); i++) {
        const a = rand() * tau,
          r = scale * sqrt(rand());
        const p = point(x + r * cos(a), y + r * sin(a), 0.19 + 0.23 * rand() + 0.26 * (scale - r));
        M.ball(b, K.glycogen, p, 0.069 + 0.103 * rand(), low ? 5 : 7, low ? 3 : 5, 0.86 + 0.29 * rand());
      }
      if (g === 1) focusPatch.push(b.indexCount());
    }
    for (let i = 0; i < (low ? 230 : 615); i++) {
      const a = tau * rand(),
        k = sqrt(rand() * 0.9),
        p = V.scale(rim(a), k);
      if (hypot(p[0] + 1.46, p[1] - 0.43) < 4.2) continue;
      p[2] += 0.143 * rand();
      const r = 0.062 + 0.146 * rand();
      M.ball(b, i % 4 ? K.thread : K.lipid, p, [r, r * 0.94, r * 0.7], 6, 4, 0.64 + 0.43 * rand());
    }
    return { ...b.finish(), focusPatch };
  }

  function cell(low = false) {
    const b = M.builder(),
      edge = M.builder(),
      villi = M.builder();
    const rand = random(279);
    const pts = each(45, (_, i) =>
      point(i * 0.8 - 17.6, -14.97 + 0.47 * sin(i * 0.257), -3.91 + 0.37 * cos(i * 0.122)),
    );
    const line = path(pts.slice().reverse());
    const open = wall(pts, low, true);
    const closed = wall(pts, low, false);
    const bile = edge;
    const apical = each(56, (t) => {
      const q = rim(2.64 - 2.44 * t);
      return [q[0] * 1.051, q[1] * 1.067, q[2] - 0.24];
    });
    M.line(bile, K.bile, apical, (t) => 0.574 + 0.063 * sin(8 * tau * t), low ? 9 : 14);
    const trail = path(apical);
    for (let i = 0; i < 130; i++) {
      const q = rim(PI * (1.32 + 0.42 * rand()));
      const p = offset(q, 0, 0.26, -2.71 * rand());
      const front = offset(p, 0.51 * rand() - 0.22, -0.73 - rand() * 0.56, -0.27);
      M.line(
        villi,
        K.microvillus,
        [p, offset(lerp(p, front, 0.59), 0.097, 0, 0.046), front],
        (t) => 0.094 - t * 0.047,
        5,
        0.68 + rand() * 0.37,
      );
    }
    // Foreground faces of adjacent cells are sectioned a little deeper.
    // Polarity and the canaliculus stay visible when rotating the scene.
    for (const dir of [-1, 1]) {
      D.parenchyma(b, [10.63 * dir, 16.2, -10.45], [11.63, 10.44, 8.12], dir * 0.27 + 0.63, low);
      D.parenchyma(b, [20.31 * dir, 0.14, -11.24], [11.15, 11.31, 9.16], dir * 0.27 + 0.48, low);
      D.parenchyma(b, [7.23 * dir, 1.51, -18.18], [10.19, 11.79, 7.04], dir * 0.19 + 0.52, low, false);
    }
    return {
      closed,
      open,
      villi: villi.finish(),
      adjacent: b.finish(),
      shell: shell(low, false),
      cut: shell(low, true),
      line,
      trail,
      bile: bile.finish(),
      cytoplasm: cytoplasm(low),
    };
  }
  function layers(store, view, c, low) {
    const red = (store.red ??= erythrocyte(low));
    const green = (store.green ??= D.bead(K.canal));
    const all = [],
      tint = D.tint(c.marker, c.zone);
    if (view.mode === 'cell') {
      const d = (store.cell ??= cell(low));
      all.push(draw(d.adjacent, tint), draw(c.section ? d.cut : d.shell, tint), draw(d.villi));
      if (c.section) all.push(draw(d.cytoplasm, c.glycoTone == null ? 0 : 1 + c.glycoTone));
      if (c.vessels) {
        all.push(draw(c.section ? d.open : d.closed));
        if (c.section) all.push(...stream(red, d.line, c.time, 0.47));
      }
      if (c.bile) {
        all.push(draw(d.bile));
        if (c.markers) all.push(...bileMarkers(green, d.trail, c.time, 3));
      }
    } else {
      const d = (store.sinusoid ??= sinusoid(low));
      all.push(draw(d.rock, tint), draw(d.surface, tint), draw(d.fringe));
      if (c.vessels) {
        all.push(draw(c.section ? d.opened : d.closed), ...d.neighbours.map((m) => draw(m)), draw(d.plasma));
        d.lines.forEach(({ line, lane }, i) => {
          if (lane || c.section) all.push(...stream(red, line, c.time, 0.31 + i * 0.319));
        });
      }
      if (c.bile) {
        all.push(draw(d.bile));
        if (c.markers) for (const t of d.trails) all.push(...bileMarkers(green, t, c.time, 7));
      }
    }
    return all;
  }
  S.LiverDetail = Object.freeze({ erythrocyte, stream, sinPoint, sinusoid, cell, layers });
})(globalThis.HWMStudio);
