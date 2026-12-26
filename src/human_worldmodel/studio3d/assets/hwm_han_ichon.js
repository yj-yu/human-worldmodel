/* North bank, Hangang Bridge. The eastern café is reconstructed
 * in the frame of the projected bus stop. The street-facing profile
 * and garden are informed by the city's photographs. Dimensions,
 * stair layout and furniture are illustrative. */
(function (S) {
  'use strict';
  const H = S.HanGeo,
    P = S.HanParks;
  const { M, framed, frame, up, pi, tau, random } = H;
  const iron = 0x384852,
    zinc = 0x94a5a8,
    ivory = 0xe1dfd6,
    wood = 0xc4935c,
    cream = 0xe7ceb1,
    gold = 0xc79c62,
    ink = 0x203439,
    concrete = 0xbbbbb1,
    soil = 0x422e1f;
  const street = 12.52,
    floor = 16.14,
    high = 20.81;
  const a = -6.56,
    b = 9.22,
    west = -1.03,
    east = 9.29;
  const rise = (x) => high + Math.min(0, x + 1.22) * 0.192;
  function outline(g) {
    const { point } = g.urban;
    return [
      [a, west],
      [b, west],
      [b, east],
      [a, east],
    ].map(([x, z]) => {
      const [u, , v] = point(x, z, 0);
      return [u, v];
    });
  }
  function reserve(g, x, z) {
    if (x < 104 || x > 211 || z < -551 || z > -473) return false;
    const [u, v] = g.urban.coord([x, z]);
    return (u > -18 && u < 17 && v > -8 && v < 16) || Math.hypot(x - 127.5, z + 525) < 14;
  }
  function footprint(m, f, x0, x1, z0, z1, y, h, c, mat) {
    framed(m, f).box(0.5 * (x0 + x1), 0.5 * (z0 + z1), y, x1 - x0, h, z1 - z0, c, mat);
  }
  // Keep the low, open river lawn between the approach and the
  // north-bank towpath. The bank generator otherwise places mature
  // crowns uniformly across the grass, obscuring the whole waterline.
  function canopy(g, x, z, h) {
    if (!g.urban || x < 80 || x > 343 || z < -559 || z > -308) return h;
    const [u, v] = g.urban.coord([x, z]);
    const w = P.clamp(Math.min((-u - 18) / 15, (127 + u) / 28, (v + 13) / 14, (75 - v) / 35));
    return h + (Math.min(h, 2.83 + 0.247 * h) - h) * w * w * (3 - 2 * w);
  }
  // Only the public, river-facing bank is furnished. Keep a clear
  // strip between the cycle lane and the separate riverside footway.
  function riverside(g, m, d, green) {
    const q = S.HanDistrict.data(g).ways.find((v) => v.id === 1062499226);
    if (!q) return;
    const curve = q.line.map((r) => H.at(r, S.HanDistrict.bank + 0.128));
    const south = H.ribbon(curve, 0, 2.061).map((q) => q[0]);
    const north = H.ribbon(curve, 0, -2.246).map((q) => q[0]);
    const active = ([x, , z]) => x > 171 && x < 363 && z < -301;
    H.along(
      north,
      23.66,
      (p, yaw) => {
        if (!active(p)) return;
        S.HanSigns.lamp(m, p, 4.551, 0x405255);
        green.fixtures.push([p, 9.82, 106]);
        const f = frame(p[0], p[2], yaw);
        const [x, , z] = f.point(3.02, 0, p[1]);
        S.HanSigns.bench(m, [x, p[1], z], yaw + pi, 2.08);
        m.box([x, p[1] - 0.139, z], 2.66, 0.177, 1.067, 0xb4a68f, M.paver, yaw);
      },
      7.18,
    );
    H.along(
      south,
      17.85,
      (p, yaw) => {
        if (!active(p)) return;
        const f = frame(p[0], p[2], yaw);
        for (const x of [-1, 1]) {
          const r = f.point(x, 0, p[1]);
          green.cover(r, 0.91, 4, 1.944, 0x97ae65);
        }
      },
      3.42,
    );
  }
  // Keep the full width of the shared sidewalk open under the canopy.
  // Between the pillars an open doorway leads to a single stair on the
  // inland side. The lift core is scenery and does not join levels.
  function base(g, m, d, glass, green) {
    const f = g.urban,
      { p, box, bar, rod } = framed(m, f),
      trim = framed(d, f);
    const slab = (...args) => footprint(m, f, ...args);
    slab(-2.67, 9.33, 1.54, 9.36, 4.87, 0.47, concrete, M.concrete);
    slab(-2.13, 8.97, 2.03, 8.9, 5.34, 6.76, concrete, M.panel);
    slab(-2.59, 9.23, 1.59, 9.21, 12.026, 0.375, zinc, M.panel);
    slab(-2.67, 9.21, 1.55, 9.18, 12.401, 0.119, 0xadaba1, M.paver);
    // The park-facing lower glass and lift door.
    for (const h of [5.21, 12.49]) {
      const dz = h === 5.21 ? 6.85 : 3.42;
      box(3.45, 8.981, h, 11.55, dz, 0.16, 0x5e808d, M.glazing);
      for (let j = 0; j < 10; j++) box(-2.12 + 1.257 * j, 9.121, h, 0.086, dz, 0.14, zinc);
      for (const y of [h + 0.146, h + dz * 0.56, h + dz - 0.132])
        box(3.49, 9.122, y, 11.45, 0.088, 0.154, zinc);
    }
    box(3.29, 9.14, 5.05, 2.38, 2.67, 0.21, iron);
    for (const side of [-1, 1]) {
      trim.box(3.29 + side * 0.476, 9.276, 5.074, 0.935, 2.205, 0.073, zinc);
      trim.box(3.29 + side * 0.476, 9.319, 5.81, 0.779, 1.123, 0.02, 0x374851, M.glazing);
    }
    S.HanSigns.sign(d, p(3.29, 9.262, 7.514), f.yaw, 20, 0.85);
    green.fixtures.push([p(3.29, 9.452, 5.28), 8.83, 104]);
    // Atrium and stair enclosure.
    box(3.37, 7.06, street, 11.59, 3.52, 3.79, ivory, M.lining);
    box(3.42, 5.132, street, 11.64, 0.278, 0.103, iron);
    for (const x of [-2.414, 9.124]) {
      box(x, 3.38, street, 0.192, 3.6, 3.62, 0xc9c7bb, M.panel);
      for (let j = 0; j < 16; j++) trim.box(x, 1.71 + j * 0.216, street, 0.217, 3.5, 0.053, ivory);
    }
    for (const x of [-2.466, -1.181, 1.181, 2.466, 3.783, 5.1, 6.417, 7.734, 9.121])
      box(x, 1.688, street, 0.124, 3.548, 0.193, ivory);
    for (const [x, w] of [
      [-1.838, 1.23],
      [5.15, 7.82],
    ]) {
      box(x, 1.69, street, w, 0.107, 0.145, iron);
      const corners = (u, y) => p(x + u * w, 1.658, street + y);
      glass.quad(
        corners(-0.5, 0),
        corners(0.5, 0),
        corners(0.5, 3.26),
        corners(-0.5, 3.26),
        0x49708a,
        M.pane,
        [Math.sin(f.yaw), 0, -Math.cos(f.yaw)],
      );
      for (let j = 0; j < w / 0.362; j++)
        trim.box(x - w * 0.5 + j * 0.362, 1.618, street + 2.06, 0.036, 1.426, 0.094, zinc);
    }
    box(0, 1.672, street + 2.591, 2.39, 1.039, 0.195, 0x275348);
    S.HanSigns.sign(d, p(0, 1.563, street + 3.018), f.yaw + pi, 36, 2.035);
    trim.box(0, 1.465, street + 3.34, 2.37, 0.051, 0.27, 0xffdb8f, M.beacon);
    green.fixtures.push([p(0, 2, street), 8.91, 97]);
    for (const x of [-1.089, 1.089]) {
      trim.box(x, 1.632, street, 0.051, 2.57, 0.181, ink);
      trim.box(x, 1.612, street + 0.814, 0.093, 0.627, 0.26, 0xc7bf9e);
    }
    // A physical stairwell is cut through the floor. Treads use the
    // same construction as outdoor flights and sit on a continuous stringer.
    const steps = g.byId.get('plant-stair');
    S.HanCity.treads(m, steps.points, steps.width);
    m.strip(steps.points, steps.width, 0x9d8b72, M.wood, 0.081, 0, 0.237);
    const count = Math.ceil((floor - street) / 0.104);
    for (let j = 1; j < count; j++) {
      const x = 1.31 + (j * 5.6) / count;
      const y = 16.02 - ((count - j - 0.5) * 3.62) / count + 0.135;
      trim.box(
        x + 0.013,
        3.44,
        y - 0.032,
        0.04,
        0.036,
        1.836,
        j === count - 1 ? 0xeed966 : 0xcaae7d,
        M.millwork,
      );
    }
    for (const z of [2.414, 4.466]) {
      const s = street + 0.976;
      rod([1.223, z, s - 0.053], [6.999, z, s + 3.679], 0.049, wood, M.wood);
      for (let i = 0; i <= 18; i++) {
        const x = 1.31 + (5.6 * i) / 18,
          y = street + (3.62 * i) / 18;
        const w = i % 6 ? 0.021 : 0.043;
        box(x, z, y - 0.102, w, 1.074, w, iron);
      }
    }
    for (const [u, v, x, z] of [
      [1.038, 2.336, 6.956, 2.336],
      [1.038, 4.547, 6.956, 4.547],
      [1.038, 2.336, 1.038, 4.547],
    ]) {
      bar([u, v, floor + 0.998], [x, z, floor + 0.998], 0.086, 0.084, wood, M.millwork);
      const n = Math.round(Math.hypot(x - u, z - v) / 0.239);
      for (let j = 0; j <= n; j++)
        box(u + ((x - u) * j) / n, v + ((z - v) * j) / n, floor, 0.035, 1.01, 0.035, iron);
    }
    for (const [x, z] of [
      [-0.99, 5.058],
      [3.67, 5.058],
      [7.75, 5.058],
    ]) {
      trim.box(x, z, 13.19, 1.42, 1.77, 0.059, 0xb78c58, M.millwork);
      trim.box(x, z - 0.038, 13.255, 1.296, 1.628, 0.045, 0x587258, M.fabric);
    }
  }
  function shell(g, m, d, glass, green) {
    const f = g.urban,
      { p, box, bar } = framed(m, f),
      trim = framed(d, f);
    const slab = (...args) => footprint(m, f, ...args);
    for (const [l, r, j, k] of [
      [a, b, west, 2.34],
      [a, b, 4.54, east],
      [a, 1.026, 2.34, 4.54],
      [6.91, b, 2.34, 4.54],
    ]) {
      slab(l, r, j, k, floor - 0.55, 0.432, 0xbcbcb4, M.panel);
      slab(l, r, j, k, floor - 0.123, 0.123, 0xc7a272, M.parquet);
    }
    // Across the river-facing edge the soffit rises to the projecting sill.
    for (const [u, v] of [
      [a, -0.91],
      [-0.91, b],
    ]) {
      const y = (x) => 15.964 + Math.min(0, -(x - a) * 0.068);
      const low = (x) => Math.max(15.58, y(x));
      const end = (x) => p(x, west - 0.104, low(x));
      const rim = (x) => p(x, west - 0.104, floor + 0.119);
      m.quad(end(v), end(u), rim(u), rim(v), ivory, M.panel);
      m.quad(end(u), end(v), p(v, 1.655, low(v)), p(u, 1.655, low(u)), 0x83908c, M.steel);
      trim.bar([u, -0.918, low(u) - 0.022], [v, -0.918, low(v) - 0.022], 0.116, 0.031, 0xffe5a9, M.beacon);
      trim.bar([u, 1.178, low(u) - 0.022], [v, 1.178, low(v) - 0.022], 0.096, 0.031, 0xffeda7, M.beacon);
      const n = Math.round((v - u) / 0.491);
      for (let i = 0; i < n; i++) {
        const x = u + ((v - u) * i) / n;
        trim.box(x, west - 0.122, low(x), 0.051, floor + 0.119 - low(x), 0.055, 0xbfc4c3);
      }
    }
    // Set-back deck piers support the cantilever without obstructing the bus lane.
    for (const v of [2.11, 8.642]) {
      bar([-2.23, v, 10.23], [a + 0.3, v, 15.71], 0.28, 0.29, zinc);
      box(-4.13, v, 15.286, 4.311, 0.368, 0.39, concrete, M.concrete);
    }
    // Transoms, upright posts and a sloping roof over the observation bay.
    for (const [u, v, z, w, n] of [
      [a, b, west, west, 10],
      [b, b, west, east, 7],
      [b, a, east, east, 10],
      [a, a, east, west, 7],
    ]) {
      const dx = v - u,
        dz = w - z,
        len = Math.hypot(dx, dz);
      const nx = dz / len,
        nz = -dx / len;
      const normal = [
        Math.cos(f.yaw) * nx - Math.sin(f.yaw) * nz,
        0,
        Math.sin(f.yaw) * nx + Math.cos(f.yaw) * nz,
      ];
      for (let j = 0; j < n; j++) {
        const x = u + (dx * j) / n,
          k = z + (dz * j) / n,
          t = x + dx / n,
          q = k + dz / n;
        const left = rise(x),
          right = rise(t);
        const size = x === a ? 0.082 : 0.124;
        box(x, k, floor - 0.18, size, left - floor + 0.26, size, 0xbbc3bf);
        trim.box(x - 0.018 * nx, k - 0.018 * nz, floor, 0.082, left - floor, 0.088, iron);
        const color = 0x4d7c8b;
        glass.quad(
          p(x, k, floor + 0.049),
          p(t, q, floor + 0.049),
          p(t, q, right + 0.002),
          p(x, k, left + 0.002),
          color,
          M.pane,
          normal,
        );
        for (const y of [floor + 0.088, floor + 2.162]) bar([x, k, y], [t, q, y], 0.088, 0.09, zinc);
        // Lower transom splits the street windows only.
        if (z === west && j < 9) trim.box((x + t) / 2, k, floor + 0.04, 0.061, 2.117, 0.073, zinc);
        bar([x, k, left + 0.197], [t, q, right + 0.197], 0.329, 0.56, ivory);
        bar([x, k, left - 0.092], [t, q, right - 0.092], 0.152, 0.067, zinc);
        bar([x, k, floor - 0.283], [t, q, floor - 0.283], 0.18, 0.613, ivory);
        for (let r = 0; r < 3; r++) {
          const [l, bay, h] = P.mix([x, k, left], [t, q, right], r / 3);
          trim.box(l + nx * 0.17, bay + nz * 0.17, h - 0.096, 0.036, 0.571, 0.037, 0xb2bab6);
        }
      }
    }
    for (const [l, r] of [
      [a - 0.169, -1.22],
      [-1.22, b + 0.169],
    ]) {
      const panel = (x, z, h) => p(x, z, rise(x) + h);
      m.quad(
        panel(l, west - 0.154, 0.318),
        panel(l, east + 0.154, 0.318),
        panel(r, east + 0.154, 0.318),
        panel(r, west - 0.154, 0.318),
        0x899397,
        M.roof,
      );
      m.quad(panel(l, west, 0), panel(r, west, 0), panel(r, east, 0), panel(l, east, 0), 0xeee8dc, M.lining);
      for (let j = 0; j <= 14; j++) {
        const z = west + ((east - west) * j) / 14;
        trim.bar([l, z, rise(l) + 0.329], [r, z, rise(r) + 0.329], 0.047, 0.034, 0xadb6ae);
      }
    }
    // Ventilation plant, vents and short service aerial.
    for (const x of [5.1, 6.47]) {
      box(x, 6.14, high + 0.306, 1.23, 0.765, 1.872, zinc, M.panel);
      trim.box(x, 6.14, high + 1.072, 1.014, 0.036, 1.635, iron, M.grate);
      for (let i = -6; i <= 6; i++) trim.box(x, 6.14 + i * 0.12, high + 1.126, 1.102, 0.028, 0.037, zinc);
    }
    box(4.891, 1.673, high + 0.31, 0.146, 0.77, 0.146, zinc);
    trim.rod([4.891, 1.673, high + 1.05], [4.891, 1.673, high + 3.394], 0.029, iron);
    box(1.522, west - 0.06, 15.42, 1.713, 2.789, 0.225, ivory, M.panel);
    trim.box(1.522, west - 0.183, 17.314, 0.696, 0.505, 0.025, iron, M.grate);
    for (let i = 0; i <= 6; i++) trim.box(1.522, west - 0.21, 17.333 + i * 0.073, 0.686, 0.028, 0.066, zinc);
    green.fixtures.push([p(-4.167, 3.51, floor), 9.46, 86], [p(4.808, 6.238, floor), 9.2, 77]);
  }
  // Potted plants use two folded halves per leaf. Midribs and
  // segment lengths are in local metres, independent of tree sprites.
  function plants(m, d, f) {
    const rand = random(4112),
      { box, p } = framed(m, f),
      fine = framed(d, f);
    const colors = [0x49773c, 0x568d4b, 0x69883a, 0x7d9d50, 0x3f793c, 0x568142];
    function leaf(x, z, h, r, yaw, wide, sag) {
      const c = Math.cos(yaw),
        s = Math.sin(yaw),
        tone = colors[Math.floor(rand() * colors.length)];
      function at(t, w, k) {
        return p(x + r * t * c - s * w, z + r * t * s + c * w, h + r * (0.54 * t - sag * t * t) - k * wide);
      }
      const shape = [
        [0, 0.052],
        [0.31, 0.81],
        [0.61, 0.97],
        [1, 0.034],
      ];
      for (const side of [-1, 1]) {
        const edge = (i, sign) => {
          const [t, w] = shape[i];
          return at(t, sign * w * wide, sign ? w * 0.277 : 0);
        };
        for (let i = 0; i < 3; i++) {
          const j = side < 0 ? -1 : 0,
            k = j + 1;
          d.quad(
            edge(i, j),
            edge(i, k),
            edge(i + 1, k),
            edge(i + 1, j),
            tone,
            M.blade,
            null,
            0.5,
            shape[i + 1][0] - shape[i][0],
            j * 0.5 + 0.5,
            shape[i][0],
          );
        }
      }
    }
    function stem(x, z, base, h, breadth, n = 10) {
      const az = rand() * tau,
        r = h * 0.098;
      const u = x + Math.sin(az) * r,
        v = z + Math.cos(az) * r;
      fine.rod([x, z, base], [u, v, base + h], Math.min(0.031, 0.014 * h), 0x526037, M.bark, 0.006);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.12) / n,
          s = 0.291 + 0.695 * t,
          a = az + i * 2.391 + rand() * 0.34;
        const spread = breadth * (0.608 + rand() * 0.582) * (1.16 - t * 0.43);
        leaf(
          x + s * (u - x),
          z + s * (v - z),
          base + h * s,
          spread,
          a,
          spread * (0.168 + 0.139 * rand()),
          0.29 + rand() * 0.91 - t * 0.33,
        );
      }
    }
    function bed(x, z, y, w, l, height, count, size) {
      box(x, z, y, w, height, l, 0x926845, M.millwork);
      box(x, z, y + height - 0.041, w + 0.036, 0.071, l + 0.036, cream, M.millwork);
      box(x, z, y + height + 0.016, w - 0.103, 0.021, l - 0.096, soil, M.soil);
      const along = w >= l,
        n = Math.max(3, Math.ceil(Math.max(w, l) / 0.141));
      for (let i = 0; i < n; i++) {
        const k = (i + 0.5) / n - 0.5;
        for (const s of [-1, 1])
          fine.box(
            x + (along ? w * k : s * w * 0.5),
            z + (along ? s * l * 0.5 : l * k),
            y + 0.059,
            along ? w / n - 0.009 : 0.046,
            height - 0.061,
            along ? 0.046 : l / n - 0.009,
            i % 3 === 0 ? 0xc0935b : 0xc89a64,
            M.millwork,
          );
      }
      for (let i = 0; i < count; i++) {
        const t = ((i + 0.56) / count - 0.5) * 0.887,
          j = (rand() - 0.5) * 0.37;
        const a = x + w * (along ? t : j),
          b = z + l * (along ? j : t);
        stem(a, b, y + height, size * (0.75 + 0.51 * rand()), Math.min(0.635, size * 0.76));
        if (size > 1) stem(a + 0.023, b - 0.033, y + height, 0.454 + rand() * 0.33, 0.414, 8);
      }
    }
    function vine(x, z, y, L) {
      let u = x,
        v = z,
        w = y;
      for (let i = 0; i < L; i++) {
        const a = x + 0.057 * Math.sin(i * 0.79),
          b = z + 0.035 * Math.cos(i * 0.51),
          h = w - 0.104 - rand() * 0.074;
        fine.rod([u, v, w], [a, b, h], 0.009, 0x405729, M.bark);
        leaf(a, b, h, 0.213 + rand() * 0.146, i * 2.31 + rand() * 0.48, 0.094, 1.12 + rand() * 0.27);
        u = a;
        v = b;
        w = h;
      }
    }
    function planter(x, z, y, r, h) {
      d.rod(p(x, z, y), p(x, z, y + r * 1.39), r * 0.712, 0xd1ba9b, M.ceramic, 11, r, true);
      d.disk(p(x, z, y + r * 1.397), r * 0.878, soil, M.soil, 14);
      stem(x, z, y + r * 1.369, h, Math.min(0.54, r * 2.53), 11);
    }
    // Timber troughs at the ends of the window contract to low pots
    // in front of the stair. Leave the gallery and chairs clear.
    bed(-5.717, 8.191, floor, 1.09, 1.54, 0.638, 4, 1.613);
    bed(-5.813, 0.482, floor, 0.928, 2.162, 0.572, 6, 1.393);
    bed(-2.333, 3.652, floor, 1.08, 2.25, 0.579, 5, 1.83);
    bed(2.575, 4.901, floor, 2.043, 0.548, 0.522, 4, 0.721);
    bed(7.985, 8.426, floor, 1.546, 0.963, 0.527, 4, 1.837);
    bed(6.749, 4.771, street, 2.47, 0.416, 0.481, 4, 0.691);
    for (const [x, z] of [
      [-5.29, 7.732],
      [-5.294, 1.296],
      [-2.307, 4.205],
      [1.39, 8.57],
      [7.621, 2.218],
    ]) {
      const y = rise(x) - 0.467;
      fine.rod([x, z, y], [x, z, y + 0.47], 0.015, iron);
      planter(x, z, y - 0.079, 0.152, 0.237);
      for (let k = 0; k < 3; k++) vine(x + (k - 1) * 0.166, z, y - 0.099, 5 + Math.floor(rand() * 5));
    }
    planter(3.951, -0.196, floor, 0.394, 2.036);
    planter(-3.867, 8.53, floor, 0.359, 1.23);
    planter(7.036, 4.986, floor, 0.215, 1.084);
    planter(-5.891, 4.244, floor + 1.038, 0.089, 0.269);
    planter(-1.806, 4.216, street, 0.356, 1.312);
  }
  function tables(g, m, d, glass) {
    const f = g.urban,
      { p, box } = framed(m, f),
      fine = framed(d, f);
    const top = floor + 1.038,
      ash = 0xd5b98e;
    function stool(x, z, yaw, low = false) {
      const [a, , b] = p(x, z, floor),
        s = framed(d, frame(a, b, yaw + f.yaw));
      const h = low ? 0.461 : 0.738;
      s.box(0, 0, floor + h - 0.056, 0.457, 0.054, 0.441, ash, M.millwork);
      s.box(0, 0, floor + h - 0.002, 0.414, 0.046, 0.394, 0x919073, M.fabric);
      for (const j of [-1, 1]) {
        for (const k of [-1, 1])
          s.bar(
            [j * 0.208, k * 0.21, floor],
            [j * 0.153, k * 0.151, floor + h - 0.045],
            0.042,
            0.041,
            ash,
            M.millwork,
          );
        s.box(0.189, j * 0.178, floor + h - 0.118, 0.043, 0.414, 0.041, wood, M.millwork);
        s.box(0.006, j * 0.177, floor + 0.229, 0.354, 0.032, 0.033, wood, M.millwork);
      }
      s.box(0.215, 0, floor + h + 0.206, 0.055, 0.129, 0.474, ash, M.millwork);
      s.box(-0.176, 0, floor + 0.222, 0.056, 0.032, 0.376, zinc);
    }
    // Oak window ledge. Its open span keeps the river in view when seated.
    box(-5.965, 4.576, top - 0.079, 0.738, 0.079, 5.697, ash, M.worktop);
    for (const z of [1.81, 4.532, 7.354]) {
      fine.box(-5.965, z, floor, 0.701, 1.012, 0.079, cream, M.millwork);
    }
    fine.box(-6.246, 4.576, floor + 0.295, 0.077, 0.074, 5.549, wood, M.millwork);
    for (const [i, z] of [2.21, 3.44, 4.963, 6.745].entries())
      stool(-5.223 + (i % 2 ? 0.047 : -0.063), z, 0.19 * Math.sin(3 * i + 1));
    // Window tables facing the traffic, with a rail linking paired stools.
    for (let j = 0; j < 3; j++) {
      const x = -3.728 + j * 3.291;
      box(x, 0.011, top - 0.09, 1.862, 0.09, 0.834, ash, M.worktop);
      for (const k of [-1, 1]) {
        fine.box(x + k * 0.837, 0.006, floor, 0.095, 1.018, 0.76, ash, M.millwork);
        stool(x + k * 0.386, 0.771, pi * 0.47);
      }
      fine.box(x, -0.168, floor + 0.31, 1.734, 0.061, 0.044, wood);
    }
    const disc = (x, z, y, r, h, c, t = r, mat = M.ceramic) =>
      d.rod(p(x, z, y), p(x, z, y + h), r, c, mat, 20, t, true);
    for (const cx of [-0.299, 4.252]) {
      disc(cx, 7.994, floor, 0.281, 0.054, ink, 0.279, M.steel);
      disc(cx, 7.994, floor + 0.05, 0.053, 0.635, iron, 0.051, M.steel);
      disc(cx, 7.994, floor + 0.675, 0.613, 0.063, ash, 0.609, M.worktop);
      for (const j of [-1, 1]) stool(cx + j * 0.799, 7.923, j === 1 ? 0.089 : -3.21, true);
    }
    // Cup, saucer and espresso. A loop of micro tubes rounds the handle.
    function cup(x, z, y, shade) {
      disc(x, z, y, 0.083, 0.013, shade, 0.103);
      disc(x, z, y + 0.013, 0.044, 0.103, shade, 0.061);
      disc(x, z, y + 0.116, 0.056, 0.002, 0x80411b, 0.055);
      const ring = (j) =>
        p(x + 0.009, z + 0.049 + 0.052 * Math.sin((j * pi) / 8), y + 0.068 + 0.036 * Math.cos((j * pi) / 8));
      for (let i = 0; i < 8; i++) d.rod(ring(i), ring(i + 1), 0.009, shade, M.ceramic, 6);
      for (let i = 0; i < 4; i++)
        disc(x + 0.015 - i * 0.009, z, y + 0.119 + i * 0.00026, 0.009 + i * 0.002, 0.00035, 0xf6d9a3);
    }
    cup(-5.907, 6.083, top, 0xf5e9cf);
    cup(-6.014, 3.614, top, 0x366055);
    cup(-0.56, 0.018, top, 0xe9d5a1);
    cup(4.054, 7.776, floor + 0.739, 0x7b694c);
    // A small tray with open toast, herbs, soft egg and tomatoes.
    const x = -5.928,
      z = 5.698,
      patina = 0x92643a;
    box(x, z, top, 0.472, 0.022, 0.512, patina, M.millwork);
    for (const k of [-1, 1]) {
      fine.box(x, z + k * 0.254, top + 0.022, 0.473, 0.011, 0.008, wood, M.millwork);
      fine.box(x + k * 0.233, z, top + 0.022, 0.009, 0.011, 0.516, wood, M.millwork);
    }
    disc(x, z, top + 0.022, 0.131, 0.018, 0x9d987b, 0.149);
    disc(x, z, top + 0.04, 0.147, 0.016, 0xede0c3, 0.187);
    disc(x, z, top + 0.056, 0.186, 0.006, 0xf4ead3, 0.174);
    disc(x, z, top + 0.062, 0.147, 0.004, 0xdacaac, 0.153);
    const oval = (u, v, y, rx, rz, h, c, mat, angle = 0) => {
      const co = Math.cos(angle),
        si = Math.sin(angle);
      const pts = Array.from({ length: 21 }, (_, i) => {
        const m = rx * Math.cos((i * tau) / 21),
          n = rz * Math.sin((i * tau) / 21);
        const [X, , Z] = p(u + m * co - n * si, v + m * si + n * co, 0);
        return [X, Z];
      });
      d.block(pts, y, h, c, mat, c, mat);
    };
    const yolk = (u, v, y, r, h, c) => {
      const arc = [0.073, 0.65, 0.965, 1, 0.84, 0.492, 0.08];
      for (let i = 0; i < 6; i++) disc(u, v, y + (h * i) / 6, r * arc[i], h / 6 + 0.0003, c, r * arc[i + 1]);
    };
    const y = top + 0.066;
    oval(x - 0.021, z - 0.041, y, 0.083, 0.121, 0.026, 0x8b4e25, M.wood, 0.313);
    oval(x - 0.021, z - 0.041, y + 0.026, 0.078, 0.115, 0.007, 0xd9934c, M.millwork, 0.313);
    for (let i = 0; i < 7; i++) {
      const t = i / 6,
        u = x - 0.045 + t * 0.083,
        k = z + 0.033 - t * 0.152;
      oval(u, k, y + 0.031 + i * 0.002, 0.069, 0.027, 0.012, i % 2 ? 0x7f9e29 : 0x8faa3d, M.wood, 0.27);
      oval(u, k + 0.005, y + 0.043 + i * 0.002, 0.053, 0.011, 0.006, 0xb6c353, M.wood, 0.27);
    }
    oval(x - 0.027, z - 0.043, y + 0.052, 0.056, 0.069, 0.018, 0xf6f3d8, M.ceramic, 0.42);
    yolk(x - 0.023, z - 0.04, y + 0.065, 0.034, 0.029, 0xf4af20);
    for (const [u, v] of [
      [0.078, 0.089],
      [0.068, 0.132],
      [0.109, 0.062],
      [-0.092, 0.101],
    ]) {
      yolk(x + u, z + v, y, 0.024, 0.046, 0xc73b22);
      fine.box(x + u, z + v, y + 0.046, 0.018, 0.006, 0.014, 0x326329, M.bark);
    }
    for (let j = 0; j < 9; j++) {
      const u = x - 0.088 + 0.042 * Math.cos(j),
        v = z + 0.094 + 0.025 * Math.sin(j * 1.13);
      oval(u, v, y + 0.021 + j * 0.002, 0.053, 0.022, 0.004, j % 2 ? 0x477d29 : 0x659a39, M.wood, j * 0.81);
    }
    for (const u of [4.829, 6.917]) {
      disc(-6.027, u, top, 0.051, 0.132, 0xb87932, 0.056);
      glass.rod(p(-6.027, u, top), p(-6.027, u, top + 0.18), 0.057, 0x81a9a4, M.pane, 14, 0.066, false);
      disc(-6.027, u, top + 0.13, 0.052, 0.004, 0xf3c571, 0.051);
      for (const k of [-1, 1]) disc(-6.027, u + k * 0.022, top + 0.134, 0.016, 0.009, 0xe3e1bf, 0.014);
      fine.rod([-6.033, u, top + 0.032], [-6.105, u, top + 0.28], 0.005, ivory);
    }
    for (const k of [-1, 1]) {
      const u = z + k * 0.206;
      fine.box(x + 0.049, u, top + 0.022, 0.134, 0.012, 0.019, 0xa98151, M.millwork);
      fine.box(x - 0.047, u, top + 0.026, 0.084, 0.006, 0.011, zinc);
      if (k === 1)
        for (let j = -1; j <= 1; j++)
          fine.box(x - 0.093, u + j * 0.009, top + 0.025, 0.046, 0.006, 0.006, 0xcccabb);
      else fine.box(x - 0.069, u, top + 0.023, 0.091, 0.011, 0.026, 0xc0c3be);
    }
  }
  function fixtures(g, m, d, green) {
    const f = g.urban,
      { p, box, bar } = framed(m, f),
      fine = framed(d, f);
    const matte = 0x354344,
      light = 0xffdfab;
    // Exposed beams and conduits run up to the break in the roof.
    for (let i = 0; i <= 9; i++) {
      const x = -6.36 + 1.71 * i,
        y = rise(x);
      const slope = x < -1.22;
      box(x, 4.131, y - 0.18, 0.143, 0.161, 10.156, 0xc3b699, M.panel);
      fine.box(x, 4.131, y - 0.047, 0.212, 0.041, 10.187, 0xe6e5d6);
      fine.box(x, 4.131, y - 0.193, 0.219, 0.031, 10.187, 0xe8e4d9);
      for (let j = 1; j < 4; j++) {
        const v = x + j * 0.427;
        if (v < b) fine.box(v, 4.133, rise(v) - 0.018, 0.026, slope ? 0.026 : 0.012, 10.194, 0xb2a990);
      }
    }
    for (const z of [1.67, 6.67]) {
      for (const [u, v] of [
        [-6.42, -1.22],
        [-1.22, 9.11],
      ]) {
        bar([u, z, rise(u) - 0.23], [v, z, rise(v) - 0.23], 0.093, 0.083, ivory);
        fine.bar([u, z + 0.246, rise(u) - 0.22], [v, z + 0.246, rise(v) - 0.22], 0.061, 0.054, zinc);
      }
      for (let i = 0; i < 5; i++) {
        const x = -4.917 + i * 3.286,
          base = rise(x) - 0.263;
        const y = 17.943 + (i % 2 ? 0.273 : 0.072) + (z < 2 ? 0.118 : 0.3);
        const height = base - y;
        const chain = (start, end, ra, rb, c, mat = M.steel) =>
          d.rod(p(x, z, y + start), p(x, z, y + end), ra, c, mat, 12, rb, true);
        chain(height - 0.094, height, 0.084, 0.084, ivory);
        chain(0.214, height - 0.083, 0.012, 0.012, matte);
        chain(0.189, 0.266, 0.039, 0.044, matte);
        chain(0.1, 0.22, 0.109, 0.063, gold);
        chain(0.012, 0.119, 0.194, 0.094, 0x947049, M.bar);
        chain(0.011, 0.035, 0.202, 0.204, gold);
        chain(0.003, 0.011, 0.166, 0.166, light, M.beacon);
        chain(-0.069, 0.01, 0.062, 0.086, 0xffe3be, M.bulb);
        // Lamps above the actual paths remain outside head clearance.
        green.fixtures.push([p(x, z, floor), 4.97, 39]);
      }
    }
    // The espresso counter is in the north-west corner, across from
    // the stair landing. Shelves face inwards and conceal services.
    const counter = floor + 0.942;
    box(6.748, -0.782, floor, 4.674, 3.923, 0.282, 0x4e6354, M.panel);
    box(6.746, -0.542, floor, 4.668, 1.034, 0.471, cream, M.millwork);
    box(6.733, 1.456, floor, 4.618, 0.889, 0.894, wood, M.millwork);
    box(6.731, 1.481, counter - 0.075, 4.727, 0.078, 1.042, 0xc3bba7, M.worktop);
    fine.box(6.744, 1.933, floor + 0.802, 4.576, 0.024, 0.039, light, M.beacon);
    for (let j = 0; j < 37; j++)
      fine.box(4.56 + 0.121 * j, 1.923, floor + 0.04, 0.068, 0.766, 0.039, 0xb18150, M.millwork);
    box(6.773, -0.574, 18.706, 3.807, 0.971, 0.117, 0x1c5043, M.panel);
    S.HanSigns.sign(d, p(6.773, -0.494, 19.208), f.yaw, 36, 2.933);
    for (const y of [17.442, 18.019]) {
      fine.box(6.673, -0.438, y, 4.197, 0.048, 0.339, wood, M.millwork);
      fine.box(6.673, -0.29, y - 0.015, 4.15, 0.022, 0.022, light, M.beacon);
      for (let i = 0; i < 13; i++) {
        const x = 4.918 + i * 0.291;
        if (i % 5 === 3) continue;
        const mug = i % 3 ? 0xd8d1c0 : 0x658a6e;
        d.rod(p(x, -0.424, y + 0.025), p(x, -0.424, y + 0.161), 0.068, mug, M.ceramic, 9, 0.074, true);
      }
    }
    // Stainless steel machine, grinder and point of sale.
    for (let i = 0; i < 2; i++) {
      const x = 5.518 + i * 0.346;
      fine.box(x, 1.203, counter, 0.269, 0.432, 0.222, zinc, M.bar);
      fine.box(x, 1.506, counter + 0.32, 0.311, 0.187, 0.449, ink, M.bar);
      fine.box(x, 1.733, counter + 0.39, 0.134, 0.043, 0.018, 0xddeac7, M.beacon);
      fine.rod([x, 1.56, counter + 0.22], [x, 1.56, counter + 0.36], 0.048, zinc);
      fine.box(x, 1.47, counter, 0.318, 0.06, 0.669, zinc, M.grate);
    }
    fine.rod([6.274, 1.39, counter], [6.274, 1.39, counter + 0.395], 0.149, matte, M.bar, 0.112);
    fine.rod(
      [6.274, 1.39, counter + 0.396],
      [6.274, 1.39, counter + 0.736],
      0.072,
      0x52311c,
      M.ceramic,
      0.153,
    );
    fine.rod([6.274, 1.39, counter + 0.736], [6.274, 1.39, counter + 0.758], 0.165, ink);
    fine.box(7.737, 1.505, counter, 0.147, 0.312, 0.101, zinc);
    fine.box(7.737, 1.471, counter + 0.19, 0.466, 0.305, 0.093, ink, M.bar);
    fine.box(7.737, 1.517, counter + 0.211, 0.428, 0.271, 0.013, 0x59675a, M.glazing);
  }
  function interior(g, m, d, glass, green) {
    tables(g, m, d, glass);
    plants(m, d, g.urban);
    fixtures(g, m, d, green);
  }
  function lens(code, g) {
    const f = g.urban;
    const aim = (a, b, c, x, z, y) => ({ eye: f.point(a, b, c), target: f.point(x, z, y) });
    if (code === 'urban')
      return {
        ...aim(-13.56, -18.7, 15.38, 1.59, 2.57, 16.42),
        portrait: aim(-15.24, -29.44, 17.935, 1.357, 2.93, 16.813),
      };
    if (code === 'atrium')
      return {
        ...aim(6.699, 5.947, 17.796, -6.157, 5.128, 17.58),
        portrait: aim(6.724, 5.779, 17.767, -5.941, 5.505, 17.87),
      };
    if (code === 'gardenview')
      return {
        ...aim(-4.034, 5.251, 17.733, -12.971, 6.57, 16.722),
        portrait: aim(-4.147, 5.549, 17.682, -10.778, 5.715, 16.839),
      };
    return null;
  }
  function draw(g, m, d, green, glass) {
    riverside(g, m, d, green);
    base(g, m, d, glass, green);
    shell(g, m, d, glass, green);
    interior(g, m, d, glass, green);
  }
  S.HanIchon = Object.freeze({ lens, draw, reserve, outline, canopy });
})(globalThis.HWMStudio);
