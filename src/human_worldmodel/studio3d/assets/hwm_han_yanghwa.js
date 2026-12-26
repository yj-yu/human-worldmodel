/* Yanghwa, on the south bank across from Seonyudo. Mapped plan
 * coordinates come from the park extract. Heights, boats, furnishings
 * and architectural details are illustrative, in local metres. */
(function (S) {
  'use strict';
  const H = S.HanGeo,
    P = S.HanParks;
  const { M, frame, add, pi, tau, up, ribbon, along, random } = H;
  const { lamp, bench, sign, marker } = S.HanSigns;
  const bank = 4.9,
    ivory = 0xece9dd,
    rail = 0x536069,
    black = 0x252d32,
    teal = 0x297675,
    amber = 0xffb455;
  function yard(g) {
    const [, , , a, b] = g.way(828792406);
    return frame(...a, Math.atan2(b[1] - a[1], b[0] - a[0]));
  }
  function tools(m, local) {
    const { point: p, yaw } = local;
    const box = (x, z, y, w, h, d, c, mat = M.steel) => m.box(p(x, z, y), w, h, d, c, mat, yaw, c, true);
    const rod = (a, b, r = 0.035, c = ivory, k = M.steel, t = r) =>
      m.rod(p(...a), p(...b), r, c, k, 6, t, true);
    const bar = (a, b, w, h, c = ivory, k = M.steel) => m.beam(p(...a), p(...b), w, h, c, k);
    return { p, box, rod, bar };
  }
  // V-section topsides and a flared bow. The narrow waterline and cabin
  // use the same station offsets so small boats can share a mooring plan.
  function launch(m, d, f, c, scale = 1) {
    const p = (x, z, y) => f.point(x * scale, z * scale, y * scale);
    const gear = tools(m, { point: p, yaw: f.yaw });
    const { box, rod, bar } = gear;
    const rows = [
      [-7.4, 1.68, 1.32],
      [-6.8, 2.22, 1.41],
      [-3, 2.42, 1.44],
      [1.4, 2.31, 1.52],
      [4.73, 1.94, 1.74],
      [6.72, 1, 1.96],
      [7.64, 0.068, 2.08],
    ];
    const ring = (ratio, inset = 0) => {
      const side = (sign) =>
        rows.map(([x, z, y]) =>
          p(x * (0.85 + 0.15 * ratio), z * sign * (0.59 + 0.41 * ratio - inset), y * ratio - 0.16),
        );
      return side(1).concat(side(-1).reverse());
    };
    const a = ring(-0.15),
      b = ring(0.41),
      q = ring(0.84),
      e = ring(0.937),
      top = ring(1);
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      for (const [lo, hi, paint] of [
        [a, b, c],
        [b, q, ivory],
        [q, e, black],
        [e, top, ivory],
      ])
        m.quad(lo[i], lo[j], hi[j], hi[i], paint, M.steel);
    }
    for (let i = 1; i < rows.length; i++)
      m.quad(top[i - 1], top[i], top.at(-i - 1), top.at(-i), 0xb7a387, M.wood, up);
    box(-0.81, 0, 1.173, 7.81, 0.775, 3.64, ivory, M.panel);
    box(-0.86, 0, 1.913, 7.08, 1.19, 3.27, 0x32516b, M.glazing);
    box(-1.21, 0, 3.101, 8.54, 0.183, 3.85, ivory);
    box(-1.42, 0, 3.28, 7.89, 0.071, 3.14, c);
    for (const s of [-1, 1]) {
      for (let i = -4; i < 3; i++) box(i * 1.121, s * 1.657, 1.847, 0.071, 1.33, 0.089, ivory);
      bar([2.84, s * 1.62, 1.918], [2.51, s * 1.62, 3.103], 0.094, 0.085);
      for (let i = 0; i < 4; i++)
        rod([-3.61 + 2.03 * i, s * 2.29, 0.56], [-3.47 + 2.03 * i, s * 2.29, 1.31], 0.16, black);
      const posts = rows.map(([x, z, y]) => {
        const end = p(x, z * 0.96 * s, y + 0.47);
        d.rod(p(x, z * 0.96 * s, y - 0.2), end, 0.037, ivory, M.steel, 5);
        return end;
      });
      for (let j = 1; j < posts.length; j++) d.rod(posts[j - 1], posts[j], 0.039, ivory, M.steel, 5);
      box(0.45, 1.65 * s, 3.307, 0.21, 0.112, 0.18, s > 0 ? 0x55c2a5 : 0xe04434, M.beacon);
    }
    rod([-0.9, 0, 3.29], [-1.14, 0, 4.96], 0.103, ivory, M.steel, 0.045);
    rod([-1.1, -0.94, 4.43], [-1.1, 0.94, 4.43], 0.068);
    rod([-1.14, 0, 4.75], [-1.14, 0, 5.06], 0.287, ivory);
    rod([-1.2, -0.38, 4.35], [-1.26, -0.4, 5.8], 0.016, rail);
    box(-5.66, 0, 1.31, 1.22, 0.31, 3.44, 0xa37750, M.wood);
  }
  function buoy(m, p, yaw, r = 0.435) {
    const f = H.transform(p, yaw);
    const pt = (j) => f(r * Math.cos((j * pi) / 8), r * Math.sin((j * pi) / 8), 0);
    for (let j = 0; j < 16; j++) m.rod(pt(j), pt(j + 1), r * 0.212, j % 4 ? 0xe44e23 : ivory, M.paint, 6);
  }

  function boatyard(g, m, d) {
    const f = yard(g),
      { point: p, yaw } = f;
    const deck = (H) => tools(H, f);
    const { box, rod } = deck(m),
      fine = deck(d);
    const way = g.way(828792406);
    m.block(way, 0.092, 1.12, 0x424e51, M.steel, 0xb6a083, M.deck);
    m.walls(way, 0.72, 0.149, 0xbd753f, M.paint);
    const line = way.map((q) => H.at(q, 0.871));
    along(
      line,
      4.7,
      (a, heading) => {
        const a0 = H.transform(a, heading);
        d.rod(a0(0, -0.71, 0), a0(0, 0.106, 0), 0.26, black, M.steel, 8, 0.27, true);
        d.rod(a0(0, 0.32, 0), a0(0, 0.664, 0), 0.082, rail, M.steel, 6);
        d.box(a0(0, 0.624, 0), 0.34, 0.072, 0.238, rail, M.steel, heading);
      },
      2.16,
    );
    // The sloping gangway meets the real cut in the floating yard. The
    // high end stays short of the mapped river walk and isn't a walk edge.
    const ramp = [p(44.1, 29, 1.236), p(45.45, 55.42, 4.98)];
    const edge = m.strip(ramp, 3.26, 0x8f775c, M.deck, 0, 0, 0.303, rail);
    for (const k of [0, 1]) {
      const [a, b] = edge.map((q) => q[k]);
      for (const h of [0.1, 1.18]) m.beam(add(a, up, h), add(b, up, h), 0.103, 0.106, ivory, M.steel);
      for (let j = 0; j < 21; j++) {
        const x = P.mix(a, b, j / 21),
          y = P.mix(a, b, (j + 1) / 21);
        d.beam(
          add(x, up, j % 2 ? 0.14 : 1.14),
          add(y, up, j % 2 ? 1.14 : 0.14),
          0.069,
          0.065,
          ivory,
          M.steel,
        );
        if (j % 3 === 0) d.beam(x, add(x, up, 1.196), 0.06, 0.071, rail, M.steel);
      }
    }
    for (const [x, v, h] of [
      [26, 3, 5.6],
      [79, 3, 5.6],
      [34, 21, 5.7],
      [67, 23, 5.7],
      [41, 49, 7.8],
      [49, 49, 7.8],
    ]) {
      rod([x, v, 0.27], [x, v, h], 0.152, rail);
      fine.rod([x, v, h - 0.38], [x, v, h], 0.166, amber, M.paint);
      fine.rod([x, v, h], [x, v, h + 0.205], 0.105, ivory, M.bulb);
    }
    // Two levels of glazing under a low overhanging canopy.
    box(48.5, 13.4, 1.22, 35.84, 3.5, 12.64, 0x406878, M.glazing);
    box(48.5, 13.4, 1.22, 35.96, 0.53, 12.77, teal, M.panel);
    box(48.5, 13.4, 4.72, 37.48, 0.41, 14.2, ivory, M.panel);
    box(46.18, 12.33, 5.13, 21.04, 2.92, 8.31, 0x557b8c, M.glazing);
    box(46.18, 12.33, 8.04, 23.12, 0.318, 10.91, ivory);
    box(46.18, 12.33, 8.35, 22.71, 0.108, 10.64, teal);
    for (let i = 0; i <= 14; i++) fine.box(30.67 + i * 2.55, 19.8, 1.29, 0.115, 3.41, 0.13, ivory);
    for (let i = 0; i <= 10; i++) fine.box(35.7 + i * 2.092, 16.56, 5.17, 0.091, 2.86, 0.145, ivory);
    for (const side of [1, -1]) {
      const line = (v) => p(v, 13.4 + side * 6.77, 1.24);
      for (let j = 0; j <= 4; j++)
        m.rod(line(30.47 + j * 9), add(line(30.47 + j * 9), up, 3.49), 0.125, ivory, M.steel, 8);
      m.box(p(46.18, 12.33 + side * 4.27, 5.66), 8.82, 1.97, 0.138, 0x284a4a, M.steel, yaw);
      sign(d, p(46.18, 12.33 + side * 4.349, 6.63), side > 0 ? yaw : yaw + pi, 17, 7.24);
      for (const x of [34, 63]) buoy(d, p(x, 13.4 + side * 6.481, 2.64), yaw, 0.412);
    }
    // Slatted timber shade over the open end of the pontoon.
    for (let j = 0; j < 3; j++)
      for (const v of [7, 16]) {
        const x = 69.27 + j * 5.98;
        box(x, v, 1.21, 0.173, 3.21, 0.176, ivory);
        box(x, 11.5, 4.39, 0.184, 0.166, 10.15, rail);
      }
    for (let j = 0; j <= 23; j++)
      fine.box(68.8 + j * 0.584, 11.5, 4.539, 0.32, 0.14, 10.18, 0xa77442, M.wood);
    for (const v of [7.7, 15.3])
      for (const u of [72.1, 78.1]) bench(d, p(u, v, 1.22), v === 7.7 ? yaw + pi : yaw, 4.3);
    for (const [x, v, s, color, angle] of [
      [14, -4.4, 0.77, 0x8b4438, 0.047],
      [46, -4.9, 1.21, 0x3c606d, pi],
      [79, -4.1, 0.84, 0x995639, -0.051],
      [10.8, 10.36, 0.92, teal, 0],
      [89.23, 16.3, 0.8, 0x425f98, pi * 0.5],
    ]) {
      const [a, , b] = p(x, v, 0);
      launch(m, d, frame(a, b, yaw + angle), color, s);
    }
    // Riverside landing and sign, read from the promenade.
    box(45.46, 55.78, 4.78, 5.53, 0.236, 3.6, 0x916b4b, M.deck);
    marker(d, p(49.3, 56.05, 4.9), yaw, 17);
  }

  const cafe = frame(50.14, 379.89, -1.018);
  const kiosk = frame(-387.03, 81.84, -0.846);
  const lifts = (g) =>
    [
      [g.way(657857607).at(-1), g.way(657857607).at(-2), -1],
      [g.way(657857576)[0], g.way(657857576)[1], 1],
    ].map(([a, b, side]) => ({ side, f: frame(...a, Math.atan2(b[1] - a[1], b[0] - a[0])) }));
  function ellipse(radius) {
    return Array.from({ length: 36 }, (_, k) => {
      const t = (tau * k) / 36,
        [x, , z] = cafe.point(8.03 * radius * Math.sin(t), 2.31 + 4.68 * radius * Math.cos(t), 0);
      return [x, z];
    });
  }

  function outlines(g) {
    const rect = (f, u, v, w, d) =>
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([s, t]) => {
        const [x, , z] = f.point(u + (s * w) / 2, v + (t * d) / 2, 0);
        return [x, z];
      });
    const shafts = lifts(g).map(({ side, f }) => rect(f, -2.91, 0.45 * side, 3.96, 4.26));
    return [rect(kiosk, 0, 0.08, 12.04, 5.74), ellipse(1), ...shafts];
  }
  // Upper and lower doors are at different levels. Neither a road
  // surface nor a line projected through the shaft is a walking route.
  function southBridge(g, m, d, glass) {
    for (const { side, f } of lifts(g)) {
      const [x, , v] = f.point(-0.78, 0, 0);
      const corner = frame(x, v, f.yaw);
      const { box, p } = tools(m, corner),
        fine = tools(d, corner);
      const z = 0.45 * side;
      box(0.35, z, 9.98, 1.07, 0.239, 3.22, 0x999285, M.walk);
      box(-2.13, z, 4.79, 3.96, 9.74, 4.26, 0x86a29f, M.frost);
      box(-2.13, z, 14.52, 4.51, 0.28, 4.78, 0xd8ddd8, M.panel);
      box(-2.13, z, 14.83, 3.46, 0.36, 3.25, rail);
      for (const x of [-4.07, -0.19])
        for (const b of [-1, 1]) box(x, z + b * 2.117, 4.83, 0.18, 9.74, 0.178, ivory);
      for (let j = 0; j <= 4; j++) fine.box(-2.13, z, 5.06 + j * 2.237, 4.05, 0.099, 4.42, rail);
      for (const h of [5.026, 10.224]) {
        box(-0.077, z, h, 0.108, 2.65, 2.12, 0x586062, M.panel);
        for (const s of [-1, 1]) {
          fine.box(-0.016, z + 0.435 * s, h, 0.065, 2.32, 0.819, 0xa6afa8);
          fine.box(0.02, z + 0.435 * s, h + 1.02, 0.039, 0.96, 0.572, 0x3a5252, M.glazing);
        }
        fine.box(-0.042, z + 1.314 * side, h + 1.06, 0.121, 0.414, 0.27, 0x44494a);
        fine.box(0.02, z + 1.314 * side, h + 1.14, 0.044, 0.095, 0.095, amber, M.beacon);
        sign(d, p(0.024, z, h + 2.481), f.yaw - pi * 0.5, 20, 0.964);
        box(0.277, z, h + 2.79, 1.035, 0.117, 3.96, ivory);
      }
      box(0.33, side * 2.9, 4.853, 5.5, 0.16, 5.14, 0xa99e83, M.paver);
      box(-1.936, z + 2.209 * side, 11.07, 3.47, 1.02, 0.088, 0x266059);
      sign(d, p(-1.936, z + 2.264 * side, 11.56), f.yaw + (side > 0 ? 0 : pi), 9, 3.12);
    }
    // A cantilevered tea room overlooking the path from bridge level.
    // Leave the entire cross-shore walk clear beneath the slab.
    const { p, box } = tools(m, cafe),
      fine = tools(d, cafe);
    for (const x of [-0.76, 3.47]) {
      box(x, 2.87, 4.79, 0.966, 4.59, 1.39, 0xa3a59a, M.concrete);
      fine.bar([x, 2.87, 7.07], [x, 6.11, 9.54], 0.423, 0.492, 0x548679);
    }
    for (const [y, h, r, color, mat] of [
      [9.26, 0.949, 1.23, 0x426659, M.steel],
      [10.208, 0.19, 1.24, ivory, M.panel],
      [10.393, 0.36, 1, 0x836b57, M.wood],
      [14.064, 0.53, 1.114, ivory, M.panel],
      [14.6, 0.13, 1.12, teal, M.steel],
    ]) {
      m.block(ellipse(r), y, h, color, mat, color, mat);
    }
    // Tables are tucked just inside the curved glass. A second, thin
    // pane pass lets the mullions, worktop and lights occlude one another.
    glass.walls(ellipse(1), 10.76, 3.25, 0x678ca0, M.pane);
    m.block(ellipse(0.997), 10.397, 0.36, 0x886d53, M.wood, 0xb78959, M.wood);
    m.block(ellipse(0.998), 13.76, 0.35, 0x5d564b, M.panel, 0x614531, M.wood);
    box(0, 1.19, 10.76, 6.37, 0.98, 1.46, 0x915f3c, M.wood);
    box(0, 1.19, 11.74, 6.45, 0.075, 1.51, 0xf2deb5, M.panel);
    box(0, 1.94, 11.59, 6.299, 0.04, 0.034, amber, M.beacon);
    for (const x of [-1.73, -0.91, 0.747, 1.521]) {
      fine.box(x, 1.232, 11.804, 0.553, 0.51, 0.495, 0x585653);
      fine.box(x, 1.491, 12.14, 0.497, 0.094, 0.06, amber, M.beacon);
    }
    for (let k = 0; k < 11; k++) {
      const t = (tau * k) / 11,
        x = 6.21 * Math.sin(t),
        z = 2.34 + 3.23 * Math.cos(t);
      const pt = (a, b, y) =>
        p(
          x + 0.71 * a * Math.cos(t) + 0.34 * b * Math.sin(t),
          z - 0.71 * a * Math.sin(t) + 0.34 * b * Math.cos(t),
          y,
        );
      fine.rod([x, z, 10.76], [x, z, 11.456], 0.057, rail);
      m.rod(p(x, z, 11.436), p(x, z, 11.514), 0.456, 0xbc8752, M.wood, 10, 0.456, true);
      fine.rod([x, z, 13.764], [x, z, 13.14], 0.012, black);
      m.rod(p(x, z, 13.096), p(x, z, 12.906), 0.108, 0xd7aa66, M.steel, 10, 0.256, true);
      m.rod(p(x, z, 12.894), p(x, z, 12.773), 0.151, 0xffd084, M.beacon, 9, 0.091, true);
      for (const side of [-1, 1]) {
        d.rod(pt(side, 0, 10.76), pt(side, 0, 11.23), 0.055, rail, M.steel, 5);
        d.rod(
          pt(side, 0, 11.16),
          pt(side, 0, 11.28),
          0.258,
          k % 2 ? 0x915a3e : 0x487372,
          M.panel,
          9,
          0.252,
          true,
        );
        d.beam(pt(side * 1.26, 0, 11.22), pt(side * 1.31, 0, 11.65), 0.392, 0.076, 0xbc8655, M.wood);
      }
      if (k % 2) fine.rod([x, z, 11.52], [x, z, 11.716], 0.077, ivory, M.panel, 0.097);
    }
    for (const q of ellipse(1.008)) d.rod(H.at(q, 10.38), H.at(q, 14.135), 0.063, ivory, M.steel, 6);
    const fence = ellipse(1.19)
      .slice(26)
      .concat(ellipse(1.19).slice(0, 11))
      .map((q) => H.at(q, 10.4));
    S.HanCity.rail(d, fence, 1.117, 0x91aaa1, 1.91, 3);
    box(0, 7.551, 12.69, 6.46, 1.493, 0.124, 0x404646);
    sign(d, p(0, 7.644, 13.439), cafe.yaw, 18, 5.15);
    box(-8.297, 2.17, 12.28, 0.11, 1.233, 4.77, 0x354b45);
    sign(d, p(-8.384, 2.17, 12.896), cafe.yaw + pi * 0.5, 18, 4.58);
    for (const x of [-3.96, 0, 3.96]) {
      fine.box(x, 1.58, 14.68, 2.48, 0.29, 1.38, 0x69756f, M.steel);
      for (let k = -4; k <= 4; k++) fine.box(x + k * 0.23, 1.58, 14.964, 0.105, 0.02, 1.184, rail);
    }
  }
  function store(m, d, glass) {
    const { p, box } = tools(m, kiosk),
      fine = tools(d, kiosk);
    const { yaw } = kiosk;
    box(0, 1.51, 4.83, 14.74, 0.203, 10.57, 0xb6a180, M.deck);
    box(0, -2.711, 5.03, 12.04, 3.63, 0.169, 0xc7b799, M.panel);
    for (const x of [-6, 6]) box(x, 0.082, 5.03, 0.21, 3.63, 5.74, ivory, M.panel);
    box(0, 2.96, 5.03, 11.94, 0.189, 0.18, rail);
    box(0, 2.899, 7.84, 11.93, 0.804, 0.201, 0x42594f, M.panel);
    const outward = [-Math.sin(yaw), 0, Math.cos(yaw)];
    glass.quad(
      p(-5.963, 3.052, 5.206),
      p(5.963, 3.052, 5.206),
      p(5.963, 3.052, 7.898),
      p(-5.963, 3.052, 7.898),
      0x6e98a4,
      M.pane,
      outward,
    );
    const rng = random(3855),
      grocery = [0xdb8574, 0xd7bc63, 0x97abc4, 0xd7d4be, 0x71916b, 0x955c42];
    // Small shelves and refrigerators sit behind the sliding doors.
    for (const x of [-4.21, -1.4, 1.4, 4.21]) {
      box(x, -1.53, 5.08, 2.69, 2.36, 0.384, 0x35494b, M.panel);
      box(x, -1.19, 7.48, 2.74, 0.09, 0.31, 0xf2d8ab, M.beacon);
      for (let i = 0; i < 5; i++) {
        const y = 5.34 + 0.412 * i;
        box(x, -1.25, y, 2.65, 0.069, 0.491, 0xb28a5d);
        for (let j = -5; j < 6; j++) {
          const c = grocery[Math.floor(rng() * grocery.length)];
          fine.box(x + 0.226 * j, -1.14, y + 0.073, 0.182, 0.21 + 0.087 * rng(), 0.18, c, M.paint);
        }
      }
    }
    for (const s of [-1, 1]) {
      box(3.66 * s, 1.2, 5.1, 3.23, 0.864, 0.84, 0xa07351, M.wood);
      box(3.66 * s, 1.2, 5.968, 3.26, 0.057, 0.95, 0xd4c2a5);
      box(3.03 * s, 1.2, 6.012, 0.473, 0.38, 0.29, black);
      for (const i of [0, 1]) box(3.66 * s, 0.91 + 1.52 * i, 7.69, 3.36, 0.054, 0.148, 0xfbe6c6, M.beacon);
    }

    box(0, 0.47, 8.68, 12.9, 0.218, 6.982, 0xd4ccc3, M.panel);
    box(0, 3.45, 8.064, 12.93, 0.623, 1.097, 0x2b655d);
    box(0, 3.49, 8.044, 12.94, 0.113, 1.128, 0xefc464, M.beacon);
    for (let i = -5; i <= 5; i++) fine.box(1.077 * i, 3.076, 5.176, 0.082, 2.94, 0.076, rail);
    for (const s of [-1, 1]) {
      fine.box(s * 0.19, 3.216, 5.87, 0.048, 0.76, 0.119, ivory);
      box(5.826 * s, 4.4, 5.06, 0.119, 3.13, 0.118, rail);
      box(4.72 * s, 4.199, 5.02, 1.061, 1.9, 0.767, 0x446f75, M.panel);
      for (let i = 0; i < 5; i++)
        fine.box(4.72 * s, 4.59, 5.912 + 0.157 * i, 0.92, 0.079, 0.034, i % 2 ? 0xf1cc78 : 0x959cbe, M.paint);
      box(4.72 * s, 4.59, 6.712, 0.962, 0.17, 0.021, ivory, M.bulb);
    }
    box(0, 4.34, 8.1, 12.59, 0.133, 2.746, 0x41635d);
    box(0, 4.03, 8.197, 4.94, 1.46, 0.408, 0x215646);
    sign(d, p(0, 4.25, 8.925), yaw, 19, 4.71);
    // Narrow timber seating along the front leaves a clear door aisle.
    for (const x of [-4.25, 4.25]) {
      bench(d, p(x, 6.031, 5.032), yaw, 3.67);
    }
  }

  // Low seasonal planting with a taller, irregular second line at the
  // bend. Keep the few necks between neighbouring paths free of foliage.
  const tables = [frame(-190, 226, 0.27), frame(-180, 225, 0.39), frame(-199, 227, 0.22)];
  function meadow(g, m, d, green) {
    const rng = random(8643);
    const walk = g.byId.get(64973839),
      bend = walk.points.slice(7, 13);
    for (const s of [-1, 1]) {
      const edge = s * (walk.width / 2 + 0.19);
      m.strip(bend, 0.119, 0xc2b596, M.concrete, 0.146, edge, 0.192);
      m.strip(bend, 1.65, 0x736345, M.soil, 0.048, edge + s * 0.86, 0.074);
      for (let row = 0; row < 2; row++) {
        const offset = s * (walk.width / 2 + 1.06 + row * 1.07);
        const line = ribbon(bend, 0, offset, -0.056).map((q) => q[0]);
        along(line, 0.733, (p, yaw, dist) => {
          if (row && Math.sin(dist * 0.31) + Math.cos(dist * 0.092) < -0.24) return;
          const q = H.transform(p, yaw)(rng() * 0.29, 0, rng() * 0.52 - 0.26);
          if (!green.clear(q[0], q[2], 0.66)) return;
          const warm = Math.sin(dist * 0.169 + s * 3.77) + rng() * 0.74 < 0.246;
          const h = 0.64 + row * 0.479 + rng() * 0.341;
          green.cover(q, h, warm ? 5 : 6, 1.23 + rng() * 0.343, warm ? 0xd5c487 : 0xcac4ce);
          if (row || !warm) return;
          // Small upright flower heads in the front of the border.
          for (let i = 0; i < 3; i++) {
            const v = H.transform(q, rng() * pi),
              u = 0.53 * rng() - 0.265;
            const y = 0.581 + 0.335 * rng(),
              t = 0.42 * rng() - 0.21;
            d.quad(
              v(-0.009, 0.013, 0),
              v(0.009, 0.013, 0),
              v(t + 0.008, y, u),
              v(t - 0.008, y, u),
              0x6d8535,
              M.blade,
            );
            const c = i === 2 ? 0xf3c78b : 0xffb833;
            const petal = (a, r) =>
              v(t + r * Math.cos(a), y + r * (0.12 + 0.77 * Math.sin(a)), u + r * 0.63 * Math.sin(a));
            for (let b = 0; b < 5; b++) {
              const a = b * tau * 0.2;
              d.quad(
                petal(a - 0.41, 0.011),
                petal(a - 0.44, 0.049),
                petal(a + 0.44, 0.049),
                petal(a + 0.41, 0.011),
                c,
                M.blade,
              );
            }
          }
        });
      }
    }
    for (const [j, f] of tables.entries()) {
      const { p, rod } = tools(m, f),
        { box, bar } = tools(d, f);
      // A timber table with splayed supports. The top of each plank
      // matches the seat anchor used by the visitor layer.
      for (const s of [-1, 1]) {
        for (const end of [-0.926, 0.926]) {
          bar([end, s * 0.72, 4.839], [end, s * 0.24, 5.607], 0.108, 0.105, rail);
          bar([end, 0, 5.198], [end, s * 1.097, 5.198], 0.112, 0.109, rail);
        }
        for (const k of [-1, 1]) box(0, s * 0.921 + 0.095 * k, 5.268, 2.411, 0.073, 0.177, 0xbd7a44, M.wood);
      }
      for (let i = -3; i <= 3; i++) box(0, i * 0.126, 5.596, 2.45, 0.081, 0.118, 0x995b34, M.wood);
      rod([0, 0, 4.84], [0, 0, 7.986], 0.049, rail);
      const shade = [0xb27140, 0x2e847b, 0xd49856][j];
      const rim = (i, r, h) => p(Math.cos((i * pi) / 5) * r, Math.sin((i * pi) / 5) * r, h);
      for (let i = 0; i < 10; i++) {
        const a = rim(i, 2.217, 7.057),
          b = rim(i + 1, 2.217, 7.057);
        m.quad(a, b, rim(i + 1, 0.043, 7.902), rim(i, 0.043, 7.902), i % 2 ? ivory : shade, M.paint);
        m.quad(a, b, add(b, [0, -0.141, 0]), add(a, [0, -0.141, 0]), shade, M.paint);
        d.rod(p(0, 0, 7.78), a, 0.019, rail, M.steel, 4);
      }
      green.fixtures.push([p(0, 0, 4.89), 3.013, 76]);
    }
  }
  function seats() {
    const a = [-5.059, -4.135, 4.395].map((x) => [kiosk.point(x, 6.061, 5.506), kiosk.yaw + pi * 0.5]);
    for (const [j, f] of tables.entries()) {
      if (j === 2) continue;
      for (const s of [-1, 1]) a.push([f.point(s * 0.493, s * 0.961, 5.341), f.yaw - s * pi * 0.5]);
    }
    return a;
  }
  // The channel still follows the extracted water polygon. Build a cap,
  // parapet and a wet stone toe along only the Yanghwa side of the reach.
  function shoreline(g, m, d, green) {
    const path = S.HanHorizon.land(g)
      .banks.map((poly) => poly.filter(([x, z]) => x >= -708 && x <= 171 && z >= -254 && z <= 440))
      .find((piece) => piece.length > 1);
    if (!path) return;
    const points = path.map((p) => H.at(p, bank));
    if (points[0][0] > points.at(-1)[0]) points.reverse();
    const rng = random(4855),
      f = yard(g);
    const strip = (dx, h) => ribbon(points, 0, dx, h - bank).map((q) => q[0]);
    const low = strip(-2.84, 0.026),
      high = strip(-0.07, 1.83);
    for (let j = 1; j < low.length; j++) m.quad(low[j - 1], low[j], high[j], high[j - 1], 0x877f72, M.basket);
    m.strip(points, 0.39, 0xafa797, M.concrete, 0.067, 0.063, 0.338);
    // Stop the upper handrail on either side of the gangway.
    const limits = [41.68, 49.43],
      pieces = [[], []];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i];
      const u = f.coord([a[0], a[2]])[0],
        v = f.coord([b[0], b[2]])[0];
      if (i === 1) pieces[0].push(a);
      for (let j = 0; j < 2; j++)
        if (u < limits[j] && v >= limits[j]) pieces[j].push(P.mix(a, b, (limits[j] - u) / (v - u)));
      if (v < limits[0] || v > limits[1]) pieces[v < limits[0] ? 0 : 1].push(b);
    }
    for (const line of pieces) {
      // The longer gaps along the lawn use a low twin rail.
      const bars = ribbon(line, 0, 0.057, 0.067).map((s) => s[0]);
      S.HanCity.rail(m, bars, 1.035, 0x4c6060, 3.816, 2);
      along(
        bars,
        83,
        (a, yaw) => {
          const t = H.transform(a, yaw);
          d.box(t(0, 0.049, 0.144), 0.11, 1.412, 0.137, 0xc95026, M.paint, yaw);
          d.box(t(0, 1.02, 0.164), 0.735, 0.366, 0.082, 0xbe4821, M.steel, yaw);
          d.box(t(0, 1.181, 0.207), 0.517, 0.075, 0.022, ivory, M.paint, yaw);
          buoy(d, t(0, 0.69, 0.244), yaw, 0.327);
        },
        28,
      );
    }
    along(
      points,
      2.08,
      (p, yaw) => {
        const t = H.transform(p, yaw),
          q = t(0, 0, -1.87);
        for (let j = 0; j < 2; j++) {
          const a = t(j * 0.89, -4.83 + 0.14 * rng(), -2.25 + 0.81 * rng());
          d.rod(
            a,
            add(a, [rng() - 0.5, 0.44 + 0.64 * rng(), 0.34]),
            0.61 + rng() * 0.464,
            rng() < 0.5 ? 0x686251 : 0x858273,
            M.rock,
            5,
            0.231 + rng() * 0.332,
            true,
          );
        }
        if (q[0] > -559 && rng() < 0.36)
          green.cover([q[0], 0.441, q[2]], 1.44 + rng() * 0.74, 5, 2.33 + rng() * 1.81, 0x939d6e);
      },
      1.13,
    );
  }
  function grounds(g, m, d, green) {
    const rng = random(30045),
      park = g.way(299177417),
      span = g.way(872068120);
    const occupied = [];
    function vacant(x, z, r) {
      if (!P.inside([x, z], park) || P.inside([x, z], span) || !green.clear(x, z, r)) return false;
      if (
        Math.hypot(x - kiosk.x, z - kiosk.z) < 12 + r ||
        Math.hypot(x - 50, z - 380) < 18 + r ||
        Math.hypot(x - 54, z - 436) < 11 + r
      )
        return false;
      if (occupied.some(([a, b, w]) => (x - a) ** 2 + (z - b) ** 2 < (w + r) ** 2)) return false;
      occupied.push([x, z, r]);
      return true;
    }
    for (const id of [64973839, 592121335, 592121347, 592121346, 592121344, 592121342]) {
      const track = g.byId.get(id);
      const edge = (bias) => ribbon(track.points, 0, bias, -0.023).map((q) => q[0]);
      const side = [592121347, 592121346, 592121344, 592121342].includes(id) ? -1 : 1;
      const depth = side * track.width * 0.5;
      along(
        edge(depth + side * 1.08),
        29.1,
        (p) => {
          if (vacant(p[0], p[2], 0.414)) {
            lamp(m, p, 4.134, 0x495555);
            green.fixtures.push([p, 14, 162]);
          }
        },
        5.73,
      );
      along(
        edge(depth + side * 2.31),
        37.3,
        (p, yaw) => {
          if (vacant(p[0], p[2], 1.29)) bench(d, p, yaw + (side < 0 ? 0 : pi), 2.46);
        },
        18.91,
      );
      // A double row on the inland walks leaves the channel visible in
      // both directions. The narrow shoreline has no line of tall trunks.
      if (side > 0) {
        for (const s of [1, -1]) {
          along(
            edge(s * (track.width * 0.5 + 4.55)),
            11.86,
            (p) => {
              const x = p[0] + rng() * 1.7 - 0.85,
                z = p[2] + rng() * 1.7 - 0.85;
              if (!vacant(x, z, 2.38)) return;
              const h = 8.13 + rng() * 6.31;
              green.tree(
                [x, 4.84, z],
                h,
                id === 592121335 ? 1 : 2,
                id === 592121335 ? 0x9fa980 : 0x94a170,
                h * (id === 592121335 ? 0.81 : 0.46),
              );
            },
            s > 0 ? 6 : 10,
          );
        }
      }
    }
    for (let k = 0; k < 830; k++) {
      const x = -701 + rng() * 851;
      const z = x * 0.784 + 365 + rng() * 146;
      if (!vacant(x, z, 4.3)) continue;
      const h = 6.3 + 8.78 * rng();
      green.tree([x, 4.85, z], h, k % 3, k % 2 ? 0x9ca771 : 0x839a6c, h * (k % 3 === 2 ? 0.46 : 0.84));
      if (k % 4 === 0) green.cover([x, 4.82, z], 1.04, 4, 3.38, 0x99a781);
    }
    marker(d, [-371.1, bank, 89.6], pi * 0.64, 16);
    marker(d, [-345.8, bank, 48.4], pi * 0.34, 6);
  }

  const vistas = {
    pier: [-565.14, -139.6, 12.97, -604, -219, 4.31],
    willow: [-346, 43.9, 7.09, -315, -33, 13.9],
    bank: [-79.42, 244.14, 6.83, -128, 198, 8.45],
    meadow: [-222.1, 228.7, 6.72, -182.04, 246.1, 6.83],
    south: [86.9, 411.2, 20.71, 31, 389, 11.2],
    store: [-373.44, 94.2, 6.554, -387.03, 81.84, 7.18],
    cafe: [72.54, 372.2, 14.02, 51, 382, 12.3],
  };
  function lens(code) {
    const v = vistas[code];
    if (!Array.isArray(v)) return null;
    const [a, b, c, x, z, h] = v;
    return { eye: [a, c, b], target: [x, h, z] };
  }
  // Replace the distant tree stand-ins within this reachable strip.
  function reserve(g, x, z) {
    return !g.nodeul && x > -733 && x < 184 && z > -269 && z < 529 && P.inside([x, z], g.way(299177417));
  }
  function draw(m, d, g, green) {
    if (g.nodeul) return;
    boatyard(g, m, d);
    const glass = H.writer();
    southBridge(g, m, d, glass);
    store(m, d, glass);
    shoreline(g, m, d, green);
    grounds(g, m, d, green);
    meadow(g, m, d, green);
    green.fixtures.push([kiosk.point(0, 6, 5), 13, 118], [cafe.point(0, 5, 13), 15, 76]);
    const pier = yard(g);
    for (const u of [18.5, 33, 48.5, 65, 79.5]) green.fixtures.push([pier.point(u, 18, 1), 16.9, 121]);
    return glass.finish();
  }
  S.HanYanghwa = Object.freeze({ draw, lens, reserve, seats, outlines });
})(globalThis.HWMStudio);
