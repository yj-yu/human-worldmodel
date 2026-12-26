/* Nodeul Island, before redevelopment. The field, terraced seating,
 * recessed court, pale hall and elevated footbridge share their local
 * coordinates with the walks. Volumes and finishes are approximations. */
(function (S) {
  'use strict';
  const H = S.HanGeo,
    { M, frame, pi, up, random, transform, add } = H;
  const { sign, bench, lamp } = S.HanSigns;
  const chalk = 0xdad9cf,
    cream = 0xe1d9c9,
    metal = 0x454d51,
    iron = 0x54595a,
    slate = 0x899297;
  function operations(m, x, z, angle) {
    const f = frame(x, z, angle);
    const p = f.point;
    function box(u, v, y, w, h, d, c, mat = 0, roof = c, turn = 0) {
      m.box(p(u, v, y), w, h, d, c, mat, angle + turn, roof);
    }
    function slab(x0, z0, x1, z1, y, c, mat = M.walk) {
      m.quad(p(x0, z0, y), p(x1, z0, y), p(x1, z1, y), p(x0, z1, y), c, mat, up, x1 - x0, z1 - z0);
    }
    function text(x, z, y, id, w, rot = 0, c) {
      sign(m, p(x, z, y), angle + rot, id, w, c);
    }
    return { p, box, slab, text, coord: f.coord, angle };
  }

  // Match the unroofed parts of the level plaza in plan and 3D.
  const plinth = [
    [-26, -19, -11.5, 21.4],
    [-11.5, -19, 11.65, -2.5],
    [11.65, -19, 61.4, 27.5],
    [-19, 21.4, 11.65, 27.5],
    [-19, 27.5, 0.12, 52.6],
    [48.6, -55, 61.4, -19],
    [61.4, -57, 78.4, 54],
    [40.7, -61.6, 74.3, -55.1],
    [61.4, 54, 68.4, 56.9],
    [78.4, -56, 80.3, 44],
  ];
  function nodeul(m, extras, g, green) {
    const { x: ox, z: oz, yaw } = S.HanParks.nodeulFrame;
    const { p, box, slab, text, coord } = operations(m, ox, oz, yaw);
    const fine = operations(extras, ox, oz, yaw).box;
    const rand = random(9938);
    const y = g.ground,
      deck = 12.4,
      upper = 19.4;
    function barrier(x, z, a, b, h, c = iron) {
      const A = p(x, z, h),
        B = p(a, b, h);
      const points = [A, B];
      S.HanCity.rail(m, points, 1.08, c, 1.78, 2);
      const v = H.unit(H.sub(B, A)),
        e = [-v[2], 0, v[0]];
      H.along(
        points,
        0.152,
        (q) => {
          const l = add(q, v, -0.014),
            r = add(q, v, 0.014);
          extras.quad(l, r, add(r, up, 1.09), add(l, up, 1.09), c, M.steel, e);
        },
        0.054,
      );
    }
    function planter(x, z, w, d, h, ochre = false) {
      const c = ochre ? 0x9f6846 : 0x766958;
      box(x, z, h, w, 0.53, d, c, M.wood, 0x5e5037);
      for (const side of [-1, 1])
        fine(x, z + side * (d * 0.5 - 0.037), h + 0.46, w + 0.07, 0.12, 0.18, 0xc39765, M.wood);
      for (let i = 0; i < Math.floor(w / 0.82); i++) {
        for (let j = 0; j < Math.floor(d / 0.92); j++) {
          const u = x + 0.43 + i * 0.82 + 0.19 * rand() - w / 2,
            v = z + 0.65 + j * 0.92 + 0.18 * rand() - d / 2;
          green.cover(p(u, v, h + 0.42), 0.92 + rand() * 0.93, 5, 1.42, ochre ? 0xe0ba7b : 0xc8c490);
        }
      }
    }
    // Recessed storefront. Projection out of the wall, including a
    // continuous canopy, glazing bars, entrance leaves and a lintel.
    function gallery(x, z, h, w, rise, turn = 0, id = -1, shade = false) {
      const t = yaw + turn;
      const [cx, , cz] = p(x, z, h);
      const { box: b, text: label } = operations(m, cx, cz, t);
      const f = operations(extras, cx, cz, t).box;
      const n = Math.max(2, Math.round(w / 4.14)),
        bay = w / n;
      const top = h + rise;
      b(0, 0, h, w, rise, 0.21, 0x526974, M.glazing);
      b(0, 0.265, top - 0.73, w + 0.45, 0.77, 0.78, shade ? metal : chalk, M.panel);
      b(0, 0.72, top - 0.76, w + 0.5, 0.14, 1.43, 0x64645f, M.steel);
      f(0, 0.97, top - 0.82, w - 0.12, 0.053, 0.076, 0xffdb93, M.bulb);
      for (let j = 0; j <= n; j++) {
        const u = -w / 2 + bay * j;
        b(u, 0.27, h, 0.36, rise - 0.61, 0.61, shade ? iron : chalk, M.panel);
        if (j === n) break;
        const mid = u + bay / 2;
        for (let a = 1; a < 3; a++) f(u + (bay * a) / 3, 0.114, h, 0.062, rise - 0.79, 0.067, metal, M.steel);
        f(mid, 0.112, top - 1.46, bay, 0.07, 0.079, metal, M.steel);
        f(mid, 0.112, h + 0.08, bay, 0.139, 0.093, metal, M.steel);
        if (j % 3 === 1) {
          f(mid, 0.183, h, 1.94, rise - 1.5, 0.118, 0x314249, M.glazing);
          f(mid, 0.26, h, 0.052, rise - 1.5, 0.064, metal, M.steel);
          for (const dir of [-1, 1])
            f(mid + 0.142 * dir, 0.293, h + 0.84, 0.046, 1.05, 0.056, 0xb2b1a8, M.steel);
        }
      }
      if (id !== -1) {
        const w0 = Math.min(w * 0.66, 8.4);
        b(0, 0.683, top - 0.42, w0 + 0.34, 0.301 * w0, 0.13, 0x394444, M.steel);
        label(0, 0.755, top - 0.42 + (0.301 * w0) / 2, id, w0);
      }
    }
    // Continuous lower level, with room for the access ramps either side.
    slab(-55, -50, 54, 53, y + 0.048, 0xb9b6a9, M.paver);
    slab(54, -41, 74, 39, y + 0.051, 0xbeb399, M.paver);
    m.sheet(g.way(989393022), y + 0.082, 0x8da158, M.grass);
    // Overlook at road level. Leave an actual opening through the square,
    // from (-11.5,-2.5) to (11.65,21.4), for sunlight and the lower court.
    for (const [x, z, a, b] of plinth) {
      box((x + a) / 2, (z + b) / 2, y, a - x, deck - y - 0.024, b - z, 0xbcb7ad, M.panel);
      slab(x, z, a, b, deck + 0.011, 0xc1bfb4, M.paver);
    }
    // Existing building footprints at the three mapped sites.
    for (const id of g.structures) {
      const i = id === 813097034 ? 0 : id === 813097036 ? 1 : 2;
      const from = i === 2 ? 12.23 : y;
      const cap = [19.19, 12.39, 19.04][i];
      const pts = g.way(id);
      m.block(pts, from, cap - from, [0xd2cec1, 0xc5beb1, 0xb8b5a4][i], M.panel, 0xc5c1b4, M.paver);
      m.walls(pts, cap - 0.43, 0.4, slate, M.steel);
    }
    // Opaque, translucent-looking channel glass with a shallow standing
    // seam roof. A narrow terrace beside the hall meets the bridge deck.
    box(27.93, -39.82, 18.97, 39.28, 8.83, 24.91, 0xb6cabb, M.frost, 0xb9b4a7);
    for (const offset of [-12.54, 12.54]) {
      for (let i = 0; i <= 8; i++) {
        const x = 8.35 + 4.9 * i;
        box(x, -39.82 + offset, 19.1, 0.173, 8.76, 0.198, 0xc4c9c2, M.steel);
      }
      for (const h of [19.3, 22.18, 25.14, 27.66])
        box(27.94, -39.82 + offset, h, 39.48, 0.154, 0.207, chalk, M.steel);
    }
    for (const x of [8.22, 47.64]) {
      for (const h of [19.21, 22.18, 25.13, 27.66]) box(x, -39.82, h, 0.167, 0.16, 25.22, chalk, M.steel);
      for (let i = 0; i <= 5; i++) box(x, -52.2 + 4.94 * i, 19.15, 0.16, 8.73, 0.171, chalk, M.steel);
    }
    text(8.103, -39, 25.55, 1, 11.73, pi * 0.5, 0x3a4141);
    text(28, -27.111, 25.33, 1, 10.33, 0, 0x3b4543);
    // Roof lanterns, vents, parapets and gratings.
    for (const v of [-52.17, -27.43]) box(27.94, v, 27.8, 39.29, 0.48, 0.25, slate, M.steel);
    for (let i = 0; i < 5; i++) {
      const u = 32 + i * 2.9;
      box(u, -46.6, 27.8, 2.39, 0.82, 4.71, 0xbbb7aa, M.panel, 0x647171);
      for (let j = 0; j < 10; j++) fine(u, -48.68 + 0.45 * j, 28.62, 2.3, 0.036, 0.091, 0x3a4646, M.steel);
    }
    box(18, -49.2, 27.8, 5.82, 0.73, 2.61, 0xd7d2c5, M.panel);
    // Gallery wing with a full-height glazed corner toward the west.
    box(-10.01, -39.1, 18.97, 22.72, 0.51, 23.3, 0xc8c1b5, M.panel, 0xbeb8ad);
    box(-21.86, -38.4, y + 0.19, 0.81, 12.55, 20.86, 0x48616a, M.glazing);
    for (let j = 0; j < 9; j++) box(-22.32, -48.88 + j * 2.62, y + 0.13, 0.12, 12.64, 0.127, iron, M.steel);
    for (const h of [5.52, 9.7, 13.84, 17.74]) box(-22.27, -38.42, h, 0.17, 0.19, 21.09, iron, M.steel);
    barrier(-21.31, -50.47, -21.31, -27.84, 19.47);
    barrier(-21.31, -27.84, 1.15, -27.84, 19.47);
    box(-23.9, -22.07, 18.94, 5.61, 4.06, 5.48, slate, M.panel, 0x9c9a94);
    for (const u of [-25.1, -23.65]) fine(u, -19.28, 21.3, 0.44, 0.63, 0.08, iron, M.steel);
    gallery(-26.51, -2.4, y + 0.13, 11.16, 5.28, pi * 0.5, 2);
    // A two-storey line of gallery fronts and the roof walk facing north.
    box(31.36, 36.59, 12.39, 59.42, 4.79, 17.19, 0xdad5cc, M.panel, 0xc8c0af);
    gallery(30.92, 27.97, 12.43, 58.1, 4.61, pi);
    box(39.12, 37.44, 17.18, 39.75, 4.24, 12.12, 0xd7d5ca, M.panel, 0xc9c2b6);
    gallery(39.12, 31.35, 17.26, 38.62, 3.71, pi);
    barrier(1.76, 28.18, 60.88, 28.18, 17.18);
    barrier(1.76, 28.18, 1.76, 45.07, 17.18);
    for (let i = 0; i < 5; i++)
      box(8.23, 32.86 + i * 2.13, 17.18, 8.04, 0.38, 1.48, 0x4e6471, M.steel, 0x384f55);
    // The south-facing shop floor under the roof walk.
    // The avenue-facing face returns around the setback in the mapped wall.
    gallery(-9.72, -18.64, 12.5, 31.95, 5.24, 0, -1, true);
    gallery(14.48, -13.73, 12.47, 14.54, 5.12, 0, 1, true);
    gallery(35.66, -17.43, 12.47, 23.48, 5.37);
    gallery(-26.17, 11.82, 5.32, 14.2, 5.18, pi * 0.5);
    gallery(-19.19, 29.26, 5.32, 12.68, 5.29, pi * 0.5);
    gallery(1.52, 36.37, 12.47, 15.11, 4.67, pi * 0.5);
    for (let i = 0; i < 6; i++) {
      const x = 3.9 + 5.3 * i;
      box(x, 27.06, 12.44, 3.55, 0.61, 1.75, 0x846047, M.wood, 0xd2b88b);
      for (let j = 0; j < 3; j++)
        green.cover(p(x + (j - 1) * 1.12, 27.05, 12.99), 0.81 + 0.37 * rand(), 4, 1.47);
    }
    // The inclined concrete spine bears the original gallery steps and
    // hides the exposed underside of the landings from the riverside.
    for (const id of ['book-steps', 'book-landing']) {
      const t = g.byId.get(id);
      for (let k = 1; k < t.points.length; k++) {
        const a = t.points[k - 1],
          b = t.points[k];
        if (Math.max(a[1], b[1]) < y + 0.1) continue;
        const dir = H.unit([b[2] - a[2], 0, a[0] - b[0]]);
        for (const side of [-1, 1]) {
          const v = (t.width * 0.5 - 0.09) * side;
          const A = add(add(a, dir, v), up, -0.127),
            B = add(add(b, dir, v), up, -0.127);
          const low = id === 'book-steps' ? y - 0.2 : deck - 0.27;
          m.quad(
            A,
            B,
            [B[0], low, B[2]],
            [A[0], low, A[2]],
            0xc5beb1,
            M.panel,
            dir.map((x) => x * side),
          );
        }
      }
    }
    // Seated ledges and a small glass kiosk on the western approach.
    for (let i = 0; i < 3; i++) {
      const u = -44.8 + i * 4.34;
      bench(extras, p(u, -18.6, y + 0.13), yaw, 2.88);
    }
    box(-17.51, 14.35, deck + 0.04, 1.88, 2.83, 7.24, 0x7e9c9e, M.glazing, 0x859392);
    for (const v of [10.62, 12.47, 14.32, 16.17, 18.02]) {
      for (const side of [-1, 1]) {
        box(-17.51 + side * 0.96, v, deck + 0.03, 0.085, 2.85, 0.088, cream, M.steel);
        m.beam(p(-17.51 + side * 0.96, v, 15.24), p(-17.51, v, 16.02), 0.083, 0.077, cream, M.steel);
      }
    }
    for (const side of [-1, 1]) {
      box(-17.51 + side * 0.92, 14.32, 15.19, 0.097, 0.08, 7.54, cream, M.steel);
      m.quad(
        p(-17.51 + side * 0.94, 10.57, 15.21),
        p(-17.51 + side * 0.94, 18.07, 15.21),
        p(-17.51, 18.07, 16),
        p(-17.51, 10.57, 16),
        0xb4c1bc,
        M.frost,
        [0, 0.9, 0.1],
      );
    }
    box(-17.51, 14.32, 15.94, 0.15, 0.14, 7.69, chalk, M.steel);

    // The broad west stair looks across the field. The central aisle and
    // stair to the inner court are routes, the bench rows remain separate.
    for (let i = 0; i < 12; i++) {
      const run = 21.5 / 12,
        x = -40.5 + run * (i + 0.5),
        top = y + 0.6 * (i + 1);
      for (const [a, b] of [
        [22.81, 36.17],
        [39.83, 52.1],
      ]) {
        box(
          x,
          (a + b) / 2,
          y + 0.017,
          run + 0.006,
          top - y - 0.017,
          b - a,
          i % 3 === 2 ? 0xc6c0b3 : 0xd6cebd,
          M.panel,
        );
        if (i % 2 === 0 || i === 11) {
          for (let u = 0; u < 3; u++) {
            box(x - 0.54 + 0.176 * u, (a + b) / 2, top + 0.04, 0.167, 0.124, b - a - 0.38, 0xbd8650, M.wood);
          }
          for (const v of [a + 0.37, (a + b) / 2, b - 0.37])
            fine(x - 0.36, v, top, 0.56, 0.048, 0.103, iron, M.steel);
        }
      }
    }
    for (const v of [22.76, 52.14])
      S.HanCity.rail(m, [p(-40.6, v, y + 0.56), p(-19.1, v, deck + 0.57)], 1.05, iron, 2.1, 2);
    // An open light well. The railing leaves a gate to the descending
    // stair, and no roof crosses that stair or the pedestrian route below.
    for (const side of [-11.45, 11.6]) barrier(side, -2.47, side, 21.28, deck + 0.02);
    barrier(-11.5, 21.33, 11.59, 21.33, deck + 0.02);
    barrier(-5.91, -2.54, 11.59, -2.54, deck + 0.02);
    barrier(-11.5, -2.54, -9.52, -2.54, deck + 0.02);
    gallery(11.63, 9.98, y + 0.14, 21.9, 5.06, pi * 0.5, -1, true);
    gallery(2, -2.5, y + 0.15, 14.45, 5.31);
    box(0.114, 9.75, y + 0.1, 7.22, 0.62, 10.84, 0x956746, M.wood, 0x706040);
    for (let j = 0; j < 4; j++) {
      const x = j % 2 ? -1.56 : 1.56,
        z = 5.6 + 2.71 * j;
      green.tree(p(x, z, y + 0.56), 6.7 + rand() * 2.1, j % 2, 0x98a35f);
      green.cover(p(x, z - 1, y + 0.66), 1.37, 4, 2.53, 0x99a970);
    }
    for (const v of [4.35, 15.1]) bench(extras, p(0.11, v, y + 0.16), yaw, 6.8, false);
    // Plantings and warm decking divide the level roof into smaller bays.
    for (const v of [3.5, 21.81]) planter(30, v, 23.1, 2.37, deck + 0.02, true);
    for (const u of [17.33, 44.4]) planter(u, 11.97, 2.16, 12.5, deck + 0.02);
    slab(19, 4.68, 42.5, 20.5, deck + 0.06, 0x809651, M.grass);
    slab(45.98, 1.36, 56, 23.46, deck + 0.059, 0x9d7352, M.wood);
    planter(-3.6, 24.53, 11.7, 1.97, deck + 0.02);
    for (const [u, v] of [
      [19, 0.03],
      [40.5, 0.03],
      [45.1, 23.8],
      [16.73, 23.8],
      [-19.1, 11],
      [58, -2],
      [64, -33],
    ])
      lamp(m, p(u, v, deck + 0.05), 4.38);
    // Thin lettering on a low pale monument faces the inner court.
    box(34.2, 10.8, deck + 0.07, 10.12, 1.61, 0.39, 0xc8c0a9, M.panel);
    text(34.2, 10.58, deck + 0.87, 11, 6.18, pi, 0x343b3d);
    text(34.2, 11.01, deck + 0.87, 11, 6.18, 0, 0x343b3d);
    // A pale through truss above the road. Build the long span from
    // the mapped centreline instead of rotating a horizontal deck by eye.
    const bridge = g.byId.get(816969707);
    const start = bridge.points[0],
      end = bridge.points[1];
    const dir = H.unit(H.sub(end, start)),
      norm = [-dir[2], 0, dir[0]];
    const station = (d, side, h) => add(add(add(start, dir, d), norm, side), up, h);
    const span = S.HanParks.gap(start, end);
    for (const side of [-3.26, 3.26]) {
      m.beam(
        station(0, side, -0.21),
        station(side > 0 ? span - 3.5 : span, side, -0.21),
        0.36,
        0.89,
        chalk,
        M.steel,
      );
      m.beam(station(0, side, 3.56), station(span, side, 3.56), 0.41, 0.46, chalk, M.steel);
      for (let i = 0; i < (side > 0 ? 25 : 26); i++) {
        const a = station((span * i) / 26, side, 0),
          b = station((span * (i + 1)) / 26, side, 0);
        if (i % 2 === 0) {
          m.beam(a, add(a, up, 3.51), 0.226, 0.211, cream, M.steel);
          m.beam(a, add(b, up, 3.56), 0.281, 0.24, chalk, M.steel);
        } else m.beam(add(a, up, 3.56), b, 0.281, 0.24, chalk, M.steel);
        if (side < 0 && i % 2 === 0)
          m.beam(add(a, up, 3.29), add(add(a, norm, -2 * side), up, 3.29), 0.205, 0.213, slate, M.steel);
      }
    }
    for (let i = 0; i < 13; i++) {
      const k = (span * i) / 13,
        l = (span * (i + 1)) / 13;
      m.quad(
        station(k, -3.44, 3.79),
        station(k, 3.44, 3.79),
        station(l, 3.44, 3.79),
        station(l, -3.44, 3.79),
        0xd8d9cf,
        M.panel,
        up,
      );
      m.beam(station(k, -2.78, 3.21), station(l, -2.78, 3.21), 0.075, 0.058, 0xffe5b7, M.bulb);
    }
    for (const d of [32.2, 87.3]) {
      for (const side of [-2.5, 2.5]) {
        const q = station(d, side, -0.28);
        m.rod([q[0], deck - 0.17, q[2]], q, 0.44, 0x97958e, M.steel, 10, 0.36);
      }
      const q = station(d, 6.69, -7.3);
      m.box(q, 6.19, 12.53, 6.51, 0x928b84, M.panel, yaw);
      // Slender vertical profiles and the lift doors at both levels.
      const f = transform(q, yaw);
      for (const x of [-3.14, 3.14]) {
        for (let i = 0; i < 10; i++)
          m.box(f(x, 0.17, -3.05 + i * 0.674), 0.11, 12.17, 0.056, 0x665b53, M.steel, yaw);
        m.box(f(x * 1.014, 8.72, 0), 0.11, 2.84, 3.69, 0x536064, M.glazing, yaw);
      }
      for (const h of [0.37, 7.27]) {
        for (const s of [-1, 1]) m.box(f(s * 0.71, h, 3.31), 1.33, 2.97, 0.17, 0x455054, M.steel, yaw);
        m.box(f(0, h + 3.01, 3.57), 3.63, 0.19, 0.86, metal, M.steel, yaw);
      }
      sign(m, f(0, 10.88, 3.302), yaw, 0, 4.13);
      m.box(add(q, up, 12.52), 6.32, 0.32, 6.65, slate, M.steel, yaw);
    }
    box(148, -7, 12.32, 12.42, 5.87, 41.54, 0x97abaa, M.frost, 0x7f8274);
    for (let j = -26; j < 14.5; j += 0.87) box(154.95, j, 12.47, 0.55, 6.45, 0.21, 0x8c664f, M.steel);
    box(155.28, -6, 14.12, 0.4, 3.54, 15.5, metal, M.steel);
    text(155.52, -6, 15.83, 3, 11.5, -pi * 0.5);
    // Large lettering faces the lawn. Paired benches, entrance bollards,
    // market canopies, shade planting, bus platforms and roof planters.
    box(-54, 11, y + 0.02, 0.61, 3.43, 17.9, 0x674938, M.wood);
    text(-54.4, 11, y + 1.82, 0, 12.97, pi * 0.5, 0xfff4db);
    for (let z = -16; z < 31; z += 6.42) {
      bench(extras, p(-52.5, z, y + 0.06), yaw + pi * 0.5, 3.45);
      if (z < 2 || z > 20) green.tree(p(-51.5, z, y + 0.04), 6 + rand() * 2, 0);
    }
    for (const v of [-38, -27])
      for (const u of [-51, -45, -39]) green.tree(p(u, v, y + 0.04), 4.93 + rand() * 1.48, 0);
    for (let j = 0; j < 14; j++) {
      const x = -89 + rand() * 20,
        z = -26 + rand() * 46;
      const [px, , pz] = p(x, z, y);
      if (!green.clear(px, pz, 2)) continue;
      if (rand() > 0.34) continue;
      const color = [0x9f5944, 0x576e6a, 0xeee1cc, 0x998d77][j % 4];
      fine(x, z, y + 0.076, 1.9, 0.05, 2.43, color, M.wood);
    }
    // Plant beds and the lawn edge remain clear of the mapped service lane.
    for (let i = 0; i < 9; i++) {
      const x = -20 + 7.9 * i;
      green.cover(p(x, -55, y + 0.06), 0.87, 4, 3.2);
    }
    for (const [x, z] of [
      [-68, -34],
      [-64, 23],
      [-83, 12],
      [-81, -23],
    ])
      green.tree(p(x, z, y), 5.2 + rand() * 1.6, 1);
    for (const [x, z] of [
      [-43.4, -14],
      [-43, -7],
      [-45, 5],
      [-44, 12],
    ]) {
      green.tree(p(x, z, y + 0.08), 5.26 + rand() * 1.84, 0);
      green.cover(p(x, z, y + 0.05), 0.75 + rand() * 0.6, 6, 3.72);
    }
    for (const u of [-16, -3, 7.7, 19]) {
      for (const v of [-15.86, -11.94])
        m.rod(p(u, v, deck - 0.16), p(u, v, upper - 0.23), 0.243, iron, M.steel, 8);
    }
    // Piers and approach beds around the two bridge-side bus stops.
    for (const id of [946008036, 946008042]) {
      const t = g.byId.get(id);
      const c = t.points[id === 946008036 ? 11 : 6];
      const f = transform(c, yaw + 0.07);
      const s = id === 946008036 ? -1 : 1;
      m.box(f(s * 1.94, 0, 0), 1.2, 2.29, 7.97, 0x586e71, M.glass, yaw);
      m.box(f(s * 1.7, 2.4, 0), 2.57, 0.28, 9.44, 0x634f3d, M.steel, yaw);
      m.box(f(s * 1.7, 2.29, 0), 2.76, 0.16, 9.92, 0xddbf89, M.bulb, yaw);
    }
    // Slender tree pits break up the west forecourt. A timber brace
    // on each side of a young tree holds it above its groundcover.
    for (const [u, v, height, c] of [
      [-27.8, -36.7, 9.26, 0xba6743],
      [-33.4, -25.7, 7.82, 0x98a744],
      [-39.1, -36.9, 8.46, 0xabc576],
      [-31.1, -17.64, 6.6, 0xc48d40],
      [-35.7, -5, 8.37, 0x92a84d],
      [-36, 3.73, 6.91, 0xa4b366],
      [-40.9, 46.4, 6.35, 0x8da354],
      [-47.8, 44.71, 6.93, 0x9dba6b],
    ]) {
      slab(u - 2.21, v - 2.4, u + 2.21, v + 2.4, y + 0.067, 0x799342, M.grass);
      green.tree(p(u, v, y + 0.055), height, 1, c);
      for (let j = 0; j < 3; j++) {
        const a = (j * pi * 2) / 3,
          dx = Math.sin(a),
          dz = Math.cos(a);
        extras.rod(
          p(u + dx * 1.07, v + dz * 1.07, y + 0.06),
          p(u + dx * 0.097, v + dz * 0.097, y + 2.13),
          0.054,
          0x8e7246,
          M.bark,
          5,
        );
        green.cover(p(u + dx * 1.68, v + dz * 1.64, y + 0.055), 0.65 + rand() * 0.45, 4, 2.18, 0xc2c873);
      }
    }
    // Low steel banners sit beside the central planted area. Each panel
    // hangs below a narrow arm, clear of the glass wall and the stair.
    for (const [u, v] of [
      [13.64, 1.87],
      [13.64, 21.52],
      [43.41, 0.29],
      [44.54, 22.93],
    ]) {
      const s = v > 10 ? 1 : -1;
      fine(u, v, deck + 0.01, 0.086, 4.25, 0.086, slate, M.steel);
      fine(u, v + s * 0.52, deck + 4.13, 0.081, 0.075, 1.27, slate, M.steel);
      fine(u, v + s * 0.58, deck + 2.19, 0.04, 1.93, 0.993, s > 0 ? 0xf0e5cc : 0xc88654, M.paint);
      fine(u - 0.032, v + s * 0.58, deck + 2.38, 0.028, 0.53, 0.968, s > 0 ? 0xc87551 : 0xeac481, M.paint);
    }
    // A strip of low planting lines the approach to the bus stops.
    for (let i = 0; i < 5; i++) {
      const u = [52, 56.1, 60.2, 72.2, 76.3][i];
      box(u, -48.7, deck + 0.04, 3.7, 0.4, 2.39, 0xb8b297, M.panel, 0x796440);
      green.tree(p(u, -48.7, deck + 0.44), 5.8 + rand() * 2.5, 0, 0x98a34a);
      for (const a of [-1, 1]) green.cover(p(u + a, -48.29, deck + 0.4), 1.29, 4, 2.8);
    }
    green.avoid((x, z) => {
      const [u, v] = coord([x, z]);
      return u > -56 && u < 170 && v > -61 && v < 64;
    });
  }
  function draw(m, detail, g, green) {
    if (g.nodeul) nodeul(m, detail, g, green);
    S.HanSigns.furnish(m, detail, g, green);
  }
  S.HanPavilions = Object.freeze({ operations, draw, plinth });
})(globalThis.HWMStudio);
