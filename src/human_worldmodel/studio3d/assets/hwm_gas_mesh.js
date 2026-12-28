/* Pulmonary inset in micrometres. The acinus, cut vessel and erythrocyte
 * are constructed examples at three resolutions, not registered histology.
 * Scale references, assumptions and display limits in docs/88-gas.md. */
(function (S) {
  'use strict';
  const { Vec3: V, computeSmoothNormals, smoothstep, clamp, lerp } = S.Math;
  const { PI, cos, sin, sqrt, floor, hypot, abs } = Math;
  const TAU = 2 * PI;
  const Z = [0, 0, 1];
  const origin = [0, 0, 0];
  const material = Object.freeze({
    cell: 0,
    lining: 1,
    rim: 2,
    vessel: 3,
    lumen: 4,
    edge: 5,
    wall: 6,
    oxygen: 7,
    carbon: 8,
    section: 9,
  });
  const disc = Object.freeze({ radius: 3.91, center: 0.81, thick: 2.52, peak: 2.76 });
  const duct = Object.freeze({ radius: 153, count: 7, volume: 4200000 });
  const lumen = 4.62;
  const width = (TAU * duct.radius) / duct.count;
  const height = (width * sqrt(3)) / 2;

  function builder() {
    const p = [],
      values = [],
      idx = [];
    // Winding runs along u, then v. Welded poles are single vertices.
    function patch(nx, ny, sample, wrap = false, poles = 0, reverse = false) {
      let row;
      const tri = (a, b, c) => {
        if (a !== b && b !== c && c !== a) idx.push(a, reverse ? c : b, reverse ? b : c);
      };
      for (let j = 0; j <= ny; j++) {
        const prev = row;
        row = [];
        const pole = (!j && poles & 1) || (j === ny && poles & 2);
        for (let i = 0; i <= nx; i++) {
          if (i && (pole || (wrap && i === nx))) row.push(row[0]);
          else {
            const [pos, kind, a = 0, b = 0] = sample(i / nx, j / ny);
            row.push(p.length / 3);
            p.push(pos[0], pos[1], pos[2]);
            values.push(kind, a, b);
          }
          if (i && j) {
            tri(prev[i - 1], prev[i], row[i]);
            tri(prev[i - 1], row[i], row[i - 1]);
          }
        }
      }
    }
    function finish() {
      const positions = new Float32Array(p);
      const indices = new Uint32Array(idx);
      return {
        positions,
        indices,
        values: new Float32Array(values),
        normals: computeSmoothNormals(positions, indices),
      };
    }
    return { patch, finish };
  }

  // Evans–Fung form. Solve P(x) and P'(x) at the specified thickness
  // maximum with x = (r/R)^2. P(0) is the full central thickness.
  const xp = (disc.peak / disc.radius) ** 2,
    value = disc.thick / sqrt(1 - xp),
    slope = value / (2 * (1 - xp));
  const a0 = disc.center;
  const a1 = (2 * (value - a0) - xp * slope) / xp;
  const a2 = (xp * slope - value + a0) / (xp * xp);
  function thickness(radius) {
    if (!Number.isFinite(radius) || radius < 0 || radius > disc.radius) throw RangeError('cell radius');
    const x = (radius / disc.radius) ** 2;
    return sqrt(1 - x) * (a0 + x * (a1 + x * a2));
  }
  function spindle(kind, sides, bands, section = false) {
    const b = builder();
    b.patch(
      sides,
      bands,
      (u, v) => {
        const s = (v - 0.5) * PI,
          x = cos(s) ** 2;
        const cell = kind === material.cell;
        const z = cell ? 0.5 * sin(s) * (a0 + x * (a1 + x * a2)) : sin(s);
        const r = !v || v === 1 ? 0 : cos(s) * (cell ? disc.radius : 1);
        const angle = section ? PI * (1 + u) : TAU * u;
        return [[r * cos(angle), section && (u === 0 || u === 1) ? 0 : r * sin(angle), z], kind, x, v];
      },
      !section,
      3,
    );
    if (section) {
      // Keep a hard normal at the cut. Both patches follow the identical
      // meridian sampling, including the shared poles and equator.
      b.patch(
        1,
        bands,
        (u, v) => {
          const x = v === 0.5 ? 0 : -disc.radius * cos(PI * v);
          return [[x, 0, (u - 0.5) * thickness(abs(x))], material.section, x / disc.radius, u];
        },
        false,
        3,
      );
    }
    return b.finish();
  }

  // The rim is shared in unrolled duct coordinates, including the warp.
  // Deeper into a pocket the corners round and the floor varies gently.
  function boundary(u) {
    const n = u * 6,
      k = floor(n),
      a = ((k + 0.5) * PI) / 3,
      b = a + PI / 3;
    const h = width / sqrt(3);
    return [h * lerp(cos(a), cos(b), n - k), h * lerp(sin(a), sin(b), n - k)];
  }
  function surface(cx, cy, depth) {
    const local = 1 + 0.042 * sin(0.066 * cx + 0.08 * cy) + 0.025 * sin(0.03 * cx - 0.016 * cy);
    return (u, v) => {
      const [dx, dy] = boundary(u);
      const round = (1 - v) * ((0.85 * width * 0.492) / hypot(dx, dy) - 0.85);
      const k = (1 + round) * (1 - (1 - v) ** 3.27);
      const s = cx + dx * k,
        t = cy + dy * k;
      const phi = (s + 6.2 * sin(0.042 * t + 0.012 * s) + 4.2 * sin(0.03 * s - 0.021 * t)) / duct.radius;
      const y = t + 6.8 * sin(0.033 * s + 0.02 * t) - 4.6 * sin(0.043 * t - 0.009 * s);
      const ridges =
        4.3 * sin(0.04 * s + 0.034 * t) +
        3.4 * sin(0.068 * t - 0.012 * s) +
        2.3 * cos(0.07 * s) * sin(0.08 * t);
      const r = duct.radius + depth * local * cos(0.5 * PI * v) * (0.985 + 0.015 * cos(4 * v)) + ridges;
      return [r * sin(phi), y, duct.radius - r * cos(phi)];
    };
  }
  // Close the curved lip by a consistently oriented fan for the volume
  // convention. The mouth fan is absent from the displayed open surface.
  function volume(face, nx = 60, ny = 22) {
    let sum = 0,
      ring;
    const center = face(0, 0);
    const rim = [0, 0, 0];
    for (let i = 0; i < nx; i++) {
      const p = face(i / nx, 1);
      for (let j = 0; j < 3; j++) rim[j] += p[j] / nx;
    }
    const det = (a, b, c) =>
      a[0] * (b[1] * c[2] - b[2] * c[1]) +
      a[1] * (b[2] * c[0] - b[0] * c[2]) +
      a[2] * (b[0] * c[1] - b[1] * c[0]);
    for (let j = 0; j <= ny; j++) {
      const prev = ring;
      ring = [];
      for (let i = 0; i <= nx; i++) {
        ring.push(j ? face(i / nx, j / ny) : center);
        if (!j || !i) continue;
        sum += det(prev[i - 1], prev[i], ring[i]) + det(prev[i - 1], ring[i], ring[i - 1]);
        if (j === ny) sum += det(rim, ring[i - 1], ring[i]);
      }
    }
    return Math.abs(sum / 6);
  }
  let calibrated;
  function depth() {
    if (calibrated) return calibrated;
    let lo = 90,
      hi = 260;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2;
      if (volume(surface(0, 0, mid)) < duct.volume) lo = mid;
      else hi = mid;
    }
    return (calibrated = (lo + hi) / 2);
  }
  function breathing(pos, f) {
    const [x, y, z] = pos;
    const r = hypot(x, duct.radius - z);
    const mult = (duct.radius * (1 + 0.035 * f) + (r - duct.radius) * (1 - 0.06 * f)) / r;
    return [x * mult, y, duct.radius + (z - duct.radius) * mult];
  }
  // Construct a moving frame relative to the local surface. The
  // second transverse unit vector points towards the mouth of the cut.
  function basis(path, t, front) {
    const p = path(t);
    const tangent = V.normalize(V.sub(path(Math.min(1, t + 0.001)), path(Math.max(0, t - 0.001))));
    const up = V.normalize(V.cross(front ? front(p) : Z, tangent));
    return [p, up, V.cross(tangent, up)];
  }
  function ring(frame, r, angle) {
    const [p, a, b] = frame;
    const u = r * cos(angle),
      v = r * sin(angle);
    return [p[0] + a[0] * u + b[0] * v, p[1] + a[1] * u + b[1] * v, p[2] + a[2] * u + b[2] * v];
  }
  function cord(b, kind, path, radius, nx, ny, front, tint = 0, trim = null) {
    const frames = Array.from({ length: ny + 1 }, (_, j) => basis(path, j / ny, front));
    b.patch(
      nx,
      ny,
      (u, v) => {
        const frame = frames[Math.round(v * ny)];
        const p = ring(frame, radius(v), TAU * u);
        return [trim ? trim(p) : p, kind, tint, v];
      },
      true,
    );
  }

  function acinus(low = false) {
    const b = builder(),
      D = depth();
    const edges = new Set(),
      nodes = new Set();
    const forward = ([x, , z]) => [-x, 0, duct.radius - z];
    const key = (p) => p.map(Math.round).join(',');
    for (let j = -2; j <= 2; j++) {
      const offset = (abs(j) % 2) * 0.5;
      for (let i = -1 - offset; i <= 1 + offset; i++) {
        const face = surface(width * i, j * height, D);
        const focus = i === 0 && j === 0;
        const a = focus ? 60 : low ? 24 : 48,
          n = focus ? 22 : low ? 10 : 18;
        b.patch(a, n, (u, v) => [face(u, v), material.lining, v, focus ? 1 : 0], true, 1, true);
        for (let k = 0; k < 6; k++) {
          const path = (t) => face((k + t) / 6, 1);
          const id = [key(path(0)), key(path(1))].sort().join('/');
          if (edges.has(id)) continue;
          edges.add(id);
          for (const p of [path(0), path(1)]) {
            if (nodes.has(key(p))) continue;
            nodes.add(key(p));
            b.patch(
              low ? 8 : 14,
              low ? 5 : 10,
              (u, v) => {
                const radius = 8.08 + 0.45 * sin(0.3 * p[1]);
                return [
                  [
                    p[0] + radius * sin(PI * v) * cos(TAU * u),
                    p[1] + radius * sin(PI * v) * sin(TAU * u),
                    p[2] + radius * cos(PI * v),
                  ],
                  material.rim,
                ];
              },
              true,
              3,
              true,
            );
          }
          cord(
            b,
            material.rim,
            path,
            (t) => 6.15 + 0.56 * cos(t * 11 + i + j) + 0.63 * cos(t * TAU) + 0.47 * sin(t * 21 + i),
            low ? 7 : 12,
            low ? 6 : 12,
            forward,
          );
        }
      }
    }
    return b.finish();
  }
  const channel = (x) => [x, 2.2 * sin(0.106 * x + 0.33) - 0.145 * x, 0.92 * cos(0.14 * x + 0.14)];
  const length = 104;
  const path = (t) => channel(length * (t - 0.5));
  // Project side branches onto the outside of the curved cutaway.
  // Otherwise their open ends can poke through the far wall into the lumen.
  function junction(p) {
    let t = p[0];
    for (let j = 0; j < 5; j++) {
      const q = channel(t),
        a = 0.2332 * cos(0.106 * t + 0.33) - 0.145,
        b = -0.1288 * sin(0.14 * t + 0.14);
      t += (p[0] - t + (p[1] - q[1]) * a + (p[2] - q[2]) * b) / (1 + a * a + b * b);
    }
    const q = channel(t),
      r = V.distance(q, p);
    return r >= 4.94 ? p : V.scaleAndAdd(q, V.sub(p, q), 4.94 / r);
  }
  function capillary(low = false) {
    const b = builder();
    const ny = low ? 96 : 168;
    const frames = Array.from({ length: ny + 1 }, (_, j) => basis(path, j / ny));
    // Both faces of the lumen and the lips of the cut use the same basis.
    // Leave the back half intact so cells can be seen rotating inside.
    const wall = (a, t, h, kind) => {
      const x = length * (t - 0.5);
      const f = frames[Math.round(t * ny)];
      const half = 1.32 - 0.21 * smoothstep(21, 39, abs(x));
      const r = lumen + 0.45 * h + 0.067 * cos(4 * t * TAU) + 0.04 * sin(8 * TAU * t + 2 * a);
      const theta = PI * 0.5 + half + (TAU - 2 * half) * a;
      return [ring(f, r, theta), kind, t, h];
    };
    const na = low ? 16 : 36;
    b.patch(na, ny, (u, v) => wall(u, v, 1, material.vessel));
    b.patch(na, ny, (u, v) => wall(u, v, 0, material.lumen), false, 0, true);
    for (let side = 0; side < 2; side++)
      b.patch(2, ny, (u, v) => wall(side, v, u, material.edge), false, 0, side === 1);
    for (let end = 0; end < 2; end++)
      b.patch(na, 1, (u, v) => wall(u, end, v, material.edge), false, 0, end === 1);
    // Adjacent loops recede into a corrugated interalveolar septum.
    const bed = (x, y) => -11.4 + 1.76 * cos(0.137 * x + 0.072 * y) + 1.3 * sin(0.125 * y - 0.08 * x);
    b.patch(low ? 36 : 78, low ? 28 : 60, (u, v) => {
      const x = (u - 0.5) * 126,
        y = (v - 0.5) * 105;
      return [[x, y, bed(x, y)], material.wall, u, v];
    });
    for (const side of [-1, 1]) {
      const rail = (x, n = 1) => {
        const y =
          channel(x)[1] + side * (17.2 * n + 2.7 * cos(0.19 * x + n + side) + 2.3 * sin(0.13 * x + 3 * n));
        return [x, y, bed(x, y) + 4.8 + 0.8 * cos(0.11 * x - 0.086 * y)];
      };
      for (const n of [1, 2]) {
        cord(
          b,
          material.vessel,
          (t) => rail(length * (t - 0.5), n),
          (t) => 3.8 + 0.5 * sin(t * 32 + side + n),
          low ? 9 : 16,
          low ? 52 : 96,
          null,
          side,
        );
        for (let i = -2; i <= 2; i++) {
          const x = i * 20 + 3.2 * cos(i * n + 0.6) + side * n * 0.88;
          const x1 = x + 4 * cos(i * 4 + side + n);
          const a = n === 1 ? channel(x) : rail(x, n - 1),
            z = rail(x1, n);
          if (n === 1) a[2] -= 6.1;
          const arc = (t) => [
            lerp(x, x1, t) + sin(PI * t) * 3.2 * cos(x + n),
            lerp(a[1], z[1], t),
            lerp(a[2], z[2], t) + 0.9 * sin(PI * t),
          ];
          cord(
            b,
            material.vessel,
            arc,
            (t) => 3.42 + 0.39 * cos(t * TAU) - (n === 1 ? 1.76 * (1 - smoothstep(0.025, 0.45, t)) : 0),
            low ? 13 : 17,
            low ? 17 : 23,
            null,
            side,
            n === 1 ? junction : null,
          );
        }
      }
    }
    return b.finish();
  }
  // Rigid cell basis. The two small rocking angles vary with the local
  // position, so a cell exiting the cut does not reset its neighbours.
  function transit(x) {
    const center = channel(x);
    const angle = 0.69 + 0.47 * sin(0.23 * x + 0.52);
    const spin = 0.41 * sin(0.32 * x - 1);
    const [, , front] = basis(path, 0.5 + x / length);
    const dir = V.normalize(V.sub(channel(x + 0.01), channel(x - 0.01)));
    const up = V.cross(front, dir);
    const across = V.add(V.scale(up, cos(angle)), V.scale(front, sin(angle)));
    const axis = V.cross(dir, across);
    const right = V.add(V.scale(dir, cos(spin)), V.scale(axis, sin(spin)));
    return { center, right, up: across, front: V.cross(right, across), tint: smoothstep(-24, 24, x) };
  }
  const wrap = (t) => t - floor(t);
  const base = Object.freeze({
    center: origin,
    right: [1, 0, 0],
    up: [0, 1, 0],
    front: Z,
    tint: 0.82,
    scale: 1,
  });
  function scene(mode, low = false) {
    if (mode === 'profile') return { main: spindle(material.cell, low ? 32 : 64, low ? 40 : 88, true) };
    if (mode === 'cell') return { main: spindle(material.cell, low ? 64 : 128, low ? 40 : 88) };
    if (mode === 'sac') return { main: acinus(low) };
    if (mode !== 'vessel') throw RangeError('lung detail');
    return {
      main: capillary(low),
      cell: spindle(material.cell, low ? 22 : 40, low ? 14 : 24),
      oxygen: spindle(material.oxygen, low ? 8 : 14, low ? 6 : 10),
      carbon: spindle(material.carbon, low ? 8 : 14, low ? 6 : 10),
    };
  }

  // These are slow-motion direction cues. The number of markers is not a
  // count of molecules. In particular it is not an oxygen saturation.
  // One whole-bed turnover advances two visible spacings. This lets the
  // tracked cell enter from the left and leave to the right at every zoom.
  // The passage is a time cue, not a measured local speed in µm/s.
  const spacing = 10.4;
  const marker = (phase) => spacing * (phase * 2 - 1);
  function instances(scene, phase, valid = true, track = false) {
    const draws = [{ mesh: scene.main, pose: base }];
    if (!scene.cell) return draws;
    for (let j = -5; j < 5; j++) {
      const x = spacing * (j + wrap(phase * 2));
      if (abs(x) > length * 0.5 - 4.6) continue;
      const marked = track && Math.abs(x - marker(phase)) < 1e-6;
      draws.push({ mesh: scene.cell, pose: { ...transit(x), scale: 1, marked } });
    }
    if (valid)
      for (const inward of [true, false]) {
        const mesh = inward ? scene.oxygen : scene.carbon;
        for (let i = -3; i <= 3; i++) {
          const t = wrap(phase * 3 + i * 0.414 + (inward ? 0.12 : 0.55));
          const x = i * 10.2 + (inward ? -2.45 : 2.45) + 0.86 * sin(t * PI + i);
          const h = inward ? 1 - t : t;
          const [p, y, z] = channel(x);
          const center = [p, y + 1 + 10.5 * h, z + 2.9 + 4.3 * h];
          const size = 0.64 * smoothstep(0, 0.14, Math.min(t, 1 - t));
          if (size > 0.04) draws.push({ mesh, pose: { ...base, center, scale: size, tint: inward ? 1 : 0 } });
        }
      }
    return draws;
  }
  S.GasMesh = Object.freeze({
    material,
    disc,
    duct,
    width,
    height,
    lumen,
    length,
    thickness,
    surface,
    volume,
    depth,
    breathing,
    channel,
    transit,
    marker,
    scene,
    instances,
  });
})(globalThis.HWMStudio);
