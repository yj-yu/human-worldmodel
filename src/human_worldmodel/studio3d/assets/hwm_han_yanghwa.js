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
  const tools = H.framed;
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

  // The east venue sits at the mapped tea house. The west venue is
  // fitted to the opposite sidewalk beside its bus stop. Both face along
  // the pedestrian route, with local +v from the roadway to the river.
  const tea = frame(50.14, 379.89, -1.00924);
  const coffee = frame(9.1744, 366.947, 2.074);
  const span = 14.76,
    front = -1.617,
    back = 4.152,
    floor = 10.246,
    soffit = 13.306;
  const cafe = (west) => (west ? coffee : tea);
  // Split only the outer handrail where the sidewalk abuts a café wall.
  // The opposite railing against the carriageway stays continuous.
  function frontage(points, west) {
    const f = cafe(west);
    const u = ([x, , z]) => f.coord([x, z])[0];
    const sides = [[], []];
    for (let i = 0; i < points.length; i++) {
      const b = points[i],
        x = u(b);
      if (i) {
        const a = points[i - 1],
          prev = u(a);
        for (const s of [-1, 1]) {
          const at = s * (span - 0.12);
          if (prev < at && x >= at) sides[s === -1 ? 0 : 1].push(P.mix(a, b, (at - prev) / (x - prev)));
        }
      }
      if (x < -span + 0.12) sides[0].push(b);
      if (x > span - 0.12) sides[1].push(b);
    }
    return sides;
  }
  const kiosk = frame(-387.03, 81.84, -0.846);
  const lifts = (g) =>
    [
      [g.way(657857607).at(-1), g.way(657857607).at(-2), -1],
      [g.way(657857576)[0], g.way(657857576)[1], 1],
    ].map(([a, b, side]) => ({ side, f: frame(...a, Math.atan2(b[1] - a[1], b[0] - a[0])) }));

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
    const rooms = [tea, coffee].map((f) => rect(f, 0, (front + back) / 2, span * 2, back - front));
    return [rect(kiosk, 0, 0.08, 12.04, 5.74), ...rooms, ...shafts];
  }
  // Upper and lower doors are at different levels. Neither a road
  // surface nor a line projected through the shaft is a walking route.
  function southBridge(g, m, d, glass, green) {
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
    for (const west of [false, true]) bridgeRoom(west, m, d, glass, green);
  }
  const zinc = 0x343d44,
    ash = 0x5b5954,
    wood = 0xb78255,
    sandstone = 0xd9cbb9;

  // A wall with a real aperture. The radial grid hits each corner of
  // the rectangle and joins the annular reveal without a depth mask.
  // Each pane has two faces with a small rebate behind the trim.
  function opening(m, glass, { point: p, yaw }, x, z, y, w, h, r, depth, side, small = false) {
    const n = small ? 16 : 40;
    const lip = small ? 0.017 : 0.068;
    const out = (side * depth) / 2;
    const q = (i, dist, b = 0) => {
      const angle = (tau * i) / n,
        c = Math.cos(angle),
        s = Math.sin(angle);
      const scale = 1 / Math.max(Math.abs(c), Math.abs(s));
      const u = dist === null ? w * 0.5 * scale : dist,
        v = dist === null ? h * 0.5 * scale : dist;
      return p(x + c * u, z + b, y + s * v);
    };
    const norm = [-Math.sin(yaw) * side, 0, Math.cos(yaw) * side];
    const inv = norm.map((c) => -c);
    for (let i = 0; i < n; i++) {
      const j = i + 1;
      for (const sign of [-1, 1]) {
        const at = out * sign,
          N = sign > 0 ? norm : inv;
        const c = small ? ash : sign > 0 ? zinc : sandstone;
        m.quad(
          q(i, null, at),
          q(j, null, at),
          q(j, r + lip, at),
          q(i, r + lip, at),
          c,
          sign < 0 && !small ? M.lining : M.paint,
          N,
        );
        m.quad(
          q(i, r + lip, at),
          q(j, r + lip, at),
          q(j, r, at * 1.076),
          q(i, r, at * 1.076),
          black,
          M.steel,
          N,
        );
      }
      m.quad(
        q(i, r, -out * 1.076),
        q(j, r, -out * 1.076),
        q(j, r, out * 1.076),
        q(i, r, out * 1.076),
        0x404447,
        M.steel,
      );
    }
    for (const s of [-1, 1]) {
      const corner = (u, v) => p(x + r * u, z + side * s * 0.006, y + r * v);
      glass.quad(
        corner(-1, -1),
        corner(1, -1),
        corner(1, 1),
        corner(-1, 1),
        0x8fb4c8,
        M.pane,
        s === 1 ? norm : inv,
      );
    }
  }
  function envelope(m, d, glass, f) {
    const { box, bar } = tools(m, f),
      fine = tools(d, f);
    const mid = (front + back) / 2,
      width = back - front;
    // Diagonal outriggers pick up both rims. The four lower paths stay
    // in the clear. No supports are placed in the transverse walk.
    const offset = f === coffee ? 3.033 : 1.471;
    for (const x of f === coffee ? [-12.49, -4.381, 6.72, 13.274] : [-9.514, 0.68, 10.473]) {
      box(x, offset, 4.78, 1.816, 0.53, 2.44, 0x979888, M.concrete);
      box(x, offset, 5.3, 1.239, 4.589, 1.803, 0xafa89c, M.concrete);
      for (const s of [-1, 1]) {
        bar([x, offset, 6.87], [x, mid + s * (width / 2 - 0.232), 9.581], 0.461, 0.517, teal);
      }
    }
    for (let i = -5; i <= 5; i++) {
      const u = i * 2.812;
      box(u, mid, 9.39, 0.249, 0.356, width + 0.97, teal);
      box(u, mid, 9.374, 0.401, 0.086, width + 0.973, 0x557970);
    }
    box(0, mid, 9.698, span * 2 + 0.42, 0.43, width + 1.146, 0x698681, M.steel);
    box(0, mid, 10.124, span * 2 + 0.36, 0.122, width + 1.112, wood, M.deck);
    box(0, mid, 10.109, span * 2 - 0.13, 0.138, width - 0.202, 0xba926d, M.parquet);
    for (const s of [-1, 1]) {
      box(0, mid + s * (width * 0.5 + 0.47), 9.894, span * 2 + 0.39, 0.305, 0.217, zinc);
      box(0, mid + s * (width * 0.5 + 0.47), 10.134, span * 2 + 0.39, 0.041, 0.224, 0xc7d2be);
      box(0, 1.47 + s * 2.73, 9.165, span * 2 + 0.18, 0.571, 0.278, 0x35675e);
      box(0, 1.47 + s * 2.73, 9.088, span * 2 + 0.23, 0.134, 0.468, 0x416c63);
      box(s * (span - 0.046), mid, floor, 0.112, soffit - floor, width, zinc, M.panel);
      box(s * (span - 0.139), mid, floor, 0.106, soffit - floor, width - 0.168, 0xbca98d, M.millwork);
    }
    // Broad timber ceiling and low standing seam roof.
    box(0, mid, soffit, span * 2 + 0.527, 0.232, width + 0.681, zinc);
    box(0, mid, soffit - 0.067, span * 2 - 0.214, 0.082, width - 0.196, 0xc1a585, M.millwork);
    box(0, mid, soffit + 0.231, span * 2 + 0.44, 0.154, width + 0.585, 0x676b6b, M.panel);
    for (let i = -14; i <= 14; i++)
      fine.box(i * 1.015, mid, soffit + 0.384, 0.063, 0.059, width + 0.509, rail);
    for (let i = -5; i <= 5; i++)
      for (const t of [0, 1]) {
        const z = 0.217 + t * 2.396;
        fine.box(i * 2.549, z, soffit - 0.128, 0.287, 0.068, 0.29, zinc);
        fine.box(i * 2.549, z, soffit - 0.138, 0.214, 0.017, 0.196, 0xffebbb, M.beacon);
      }
    for (let i = -5; i <= 5; i++)
      opening(m, glass, f, i * 2.666, back, (floor + soffit) * 0.5, 2.666, soffit - floor, 0.815, 0.253, 1);
    // Posts beside the windows are set just in from the timber lining.
    for (let i = -5; i < 6; i++) {
      fine.box((i + 0.5) * 2.666, back - 0.11, floor, 0.067, soffit - floor, 0.163, 0xd4bd9f, M.millwork);
    }
    for (const y of [floor, soffit - 0.126])
      box(0, back - 0.131, y, span * 2 - 0.351, 0.126, 0.13, 0xae9074, M.millwork);
  }
  function frontWall(f, west, m, d, glass) {
    const { p, box } = tools(m, f),
      fine = tools(d, f);
    // The ends of the café are different. A full-height window runs
    // along the tables. The grille hides the back of the drink counter.
    const from = -span + 0.098,
      to = -0.878;
    const at = (u, y) => p(u, front, y);
    const norm = [Math.sin(f.yaw), 0, -Math.cos(f.yaw)];
    glass.quad(
      at(from, floor + 0.096),
      at(to, floor + 0.096),
      at(to, soffit - 0.19),
      at(from, soffit - 0.19),
      0x92b4bb,
      M.pane,
      norm,
    );
    for (let i = 0; i <= 6; i++) {
      const x = from + ((to - from) * i) / 6;
      box(x, front, floor, 0.119, soffit - floor, 0.176, black);
    }
    for (const h of [floor, soffit - 0.203]) box((from + to) / 2, front, h, to - from, 0.211, 0.208, zinc);
    const service = 0.884;
    box((span + service) * 0.5, front + 0.013, floor, span - service, 0.156, 0.194, zinc);
    box((span + service) * 0.5, front + 0.028, floor + 0.135, span - service, 2.906, 0.156, ash, M.panel);
    box((span + service) * 0.5, front + 0.149, soffit - 0.189, span - service, 0.194, 0.39, black);
    for (let j = 0; j < 8; j++) {
      const x = service + ((span - service) * j) / 7;
      box(x, front - 0.044, floor, 0.184, soffit - floor, 0.264, zinc);
    }
    for (let j = 0; j < 46; j++)
      fine.box(
        (span + service) * 0.5,
        front - 0.079,
        floor + 0.173 + 0.0615 * j,
        span - service,
        0.019,
        0.059,
        0x3e4343,
      );
    // Small round windows on both leaves. Warm pulls, a shallow
    // projecting visor, and the signage facing the bridge walk.
    for (const s of [-1, 1]) {
      const x = s * 0.397;
      for (let j = 0; j < 3; j++)
        opening(d, glass, f, x, front, 10.979 + 0.541 * j, 0.782, 0.541, 0.127, 0.112, -1, true);
      box(x, front, floor, 0.782, 0.462, 0.113, ash, M.panel);
      box(x, front, 12.331, 0.782, 0.438, 0.113, ash, M.panel);
      box(s * 0.835, front, floor, 0.105, 2.727, 0.162, zinc);
      fine.rod([s * 0.109, front - 0.184, 11.072], [s * 0.109, front - 0.184, 11.747], 0.029, 0xe3b465);
      for (const y of [11.119, 11.704])
        fine.rod([s * 0.109, front - 0.082, y], [s * 0.109, front - 0.184, y], 0.017, rail);
    }
    box(0, front, 12.761, 1.701, 0.581, 0.173, black);
    box(0, front - 0.632, 12.806, 2.414, 0.281, 1.464, black);
    box(0, front - 0.775, 12.789, 0.525, 0.028, 0.096, 0xffebc0, M.beacon);
    sign(d, p(0, front - 1.371, 12.951), f.yaw + pi, west ? 30 : 29, 1.124, ivory, 0.245);
    const x = -6.46;
    box(x, front - 0.104, 13.009, 4.461, 0.911, 0.214, zinc);
    sign(d, p(x, front - 0.224, 13.456), f.yaw + pi, west ? 30 : 29, 3.271);
    for (const s of [1, -1]) {
      box(span * s, 1.276, 11.43, 0.197, 0.964, 3.972, black);
      sign(d, p((span + 0.113) * s, 1.276, 11.934), f.yaw - s * pi * 0.5, west ? 30 : 29, 3.208);
    }
  }
  function counter(f, west, m, d) {
    const { box } = tools(m, f),
      fine = tools(d, f);
    const counter = west ? 0x807768 : 0xccb68e;
    box(7.87, 0.559, floor, 12.482, 0.922, 1.043, counter, M.millwork);
    box(7.87, 0.559, floor + 0.916, 12.67, 0.086, 1.117, west ? 0xbbada4 : ivory, M.panel);
    box(7.87, 0.559, floor + 0.979, 12.72, 0.029, 1.189, 0xddd4bf);
    box(7.87, 0.972, floor + 0.811, 12.7, 0.063, 0.256, 0xffddb3, M.beacon);
    box(7.87, -1.24, floor, 12.6, soffit - floor, 0.319, counter, M.millwork);
    for (let j = 0; j <= 11; j++)
      fine.box(1.753 + 1.116 * j, 1.088, floor, 0.042, 0.859, 0.046, wood, M.millwork);
    for (const y of [11.147, 11.752, 12.331, 12.929]) {
      box(7.814, -0.934, y, 12.369, 0.062, 0.505, counter, M.millwork);
      fine.box(7.814, -0.923, y - 0.029, 11.982, 0.031, 0.193, 0xffddb5, M.beacon);
    }
    for (let j = 0; j < 7; j++) box(1.659 + 2.058 * j, -0.96, 11.183, 0.086, 1.834, 0.449, wood, M.millwork);
    // Two open shelves display teaware or coffee canisters.
    const stoneware = [0xe0d5c7, 0x4b4543, 0x647866, 0x322f2c, 0x969990];
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 23; i++) {
        const k = 1.896 + i * 0.516;
        const tint = stoneware[(i * 3 + row) % 5];
        const u = west ? 0.131 : 0.086,
          h = west ? 0.268 : 0.089 + (i % 3) * 0.016;
        const z = -0.837,
          y = [11.207, 11.813, 12.392][row];
        fine.rod([k, z, y], [k, z, y + h], u, tint, M.ceramic, west ? u : u + 0.041);
        fine.rod(
          [k, z, y + h - 0.006],
          [k, z, y + h + 0.012],
          west ? u + 0.014 : u + 0.031,
          west ? wood : black,
          M.bar,
        );
      }
    }
    for (const [x, c] of [
      [2.544, rail],
      [5.6, black],
      [11.529, rail],
    ]) {
      const y = 11.254;
      if (west) {
        box(x, 0.614, y, 1.68, 0.134, 0.786, black, M.bar);
        box(x, 0.242, y + 0.084, 1.626, 0.541, 0.26, c);
        box(x, 0.58, y + 0.462, 1.71, 0.208, 0.79, black, M.bar);
        fine.box(x, 0.975, y + 0.49, 1.602, 0.088, 0.019, 0xdab988);
        for (const q of [-0.53, 0, 0.53]) {
          fine.rod([x + q, 0.806, y + 0.411], [x + q, 0.806, y + 0.528], 0.082, rail);
          fine.rod([x + q, 0.891, y + 0.431], [x + q, 1.069, y + 0.416], 0.036, black, M.bar);
          fine.rod([x + q, 0.761, y + 0.131], [x + q, 0.761, y + 0.261], 0.069, ivory, M.paint, 0.089);
        }
      } else {
        box(x, 0.533, y, 1.977, 0.029, 0.599, ash, M.millwork);
        for (let i = -1; i <= 1; i++) service(f, d, x + i * 0.627, 0.541, y + 0.029, i !== 0);
      }
    }
    for (let j = 0; j < 5; j++) {
      const x = 2.109 + 2.793 * j;
      fine.rod([x, 0.413, 12.298], [x, 0.413, 13.287], 0.014, black, M.bar);
      fine.rod([x, 0.413, 12.229], [x, 0.413, 12.453], 0.237, west ? rail : wood, M.steel, 0.089);
      fine.box(x, 0.413, 12.212, 0.18, 0.021, 0.176, 0xffdc98, M.beacon);
    }
  }
  // A small parabolic tea bowl or a straight cup, with a dark drink,
  // an inset foot and a shallow saucer. Dimensions in metres.
  function service(f, d, x, z, y, tea) {
    const p = f.point;
    const r = tea ? 0.079 : 0.054;
    const h = tea ? 0.074 : 0.103;
    const band = (z0, z1, r0, r1, c) =>
      d.rod(p(x, z, y + z0), p(x, z, y + z1), r0, c, M.ceramic, 14, r1, true);
    const tone = tea ? 0x6c725b : 0xf7eee1;
    band(0, 0.016, r * 1.29, r * 1.508, 0xc8b092);
    band(0.016, 0.031, r * 0.628, r * 0.619, tone);
    band(0.031, h, r * 0.584, r, tone);
    band(h, h + 0.008, r, r, tone);
    band(h + 0.008, h + 0.009, r - 0.009, r - 0.009, tea ? 0x726135 : 0x492619);
    if (!tea)
      for (let i = 0; i < 6; i++) {
        const point = (j) =>
          p(x + r + 0.036 * Math.sin((j * pi) / 6), z, y + 0.071 + 0.024 * Math.cos((j * pi) / 6));
        d.rod(point(i), point(i + 1), 0.006, tone, M.ceramic, 5);
      }
  }
  function stools(f, west, m, d) {
    const { p, box } = tools(m, f),
      fine = tools(d, f);
    for (let j = -5; j <= 5; j++) {
      const u = j * 2.666,
        near = j <= 0;
      const edge = 3.489;
      if (near) {
        // Continuous timber sill, with the grain across the view.
        box(u, edge, 11.041, 2.656, 0.086, 0.923, 0xba8b61, M.worktop);
        for (const s of [-1, 1]) {
          fine.box(u + s * 1.053, edge, floor, 0.113, 0.824, 0.873, wood, M.millwork);
        }
        service(f, d, u - 0.36, edge - 0.021, 11.127, !west);
        service(f, d, u + 0.514, edge + 0.068, 11.127, west);
      }
      // Round tables with three splayed stool legs. Alternate two
      // settings to keep the walkway along the counter free.
      const v = near ? 0.377 : 3.214;
      if (near) {
        m.rod(p(u, v, 10.934), p(u, v, 11.005), 0.463, 0xb17c55, M.millwork, 18, 0.463, true);
        m.disk(p(u, v, 11.007), 0.462, 0xc19164, M.worktop, 18);
        fine.rod([u, v, floor], [u, v, 10.953], 0.076, black);
        fine.rod([u, v, floor], [u, v, 10.295], 0.302, black);
        service(f, d, u + 0.084, v - 0.086, 11.007, !west);
      } else {
        box(u, 3.612, 11.032, 2.658, 0.083, 0.778, 0xb48258, M.worktop);
        fine.box(u + 0.945, 3.631, floor, 0.084, 0.827, 0.734, wood, M.millwork);
        service(f, d, u + 0.194, 3.598, 11.115, !west);
      }
      const seat = (x, z) => {
        const y = floor + 0.474;
        m.rod(p(x, z, y), p(x, z, y + 0.059), 0.206, wood, M.millwork, 14, 0.212, true);
        m.disk(p(x, z, y + 0.061), 0.211, west ? 0xaf7650 : 0xc49a75, M.millwork, 14);
        for (let i = 0; i < 3; i++) {
          const t = (i * tau) / 3;
          const leg = (theta, r, h) => [x + r * Math.cos(theta), z + r * Math.sin(theta), h];
          fine.rod(leg(t, 0.189, floor), leg(t, 0.117, y), 0.026, wood, M.millwork, 0.033);
          fine.rod(leg(t, 0.163, 10.424), leg(t + tau / 3, 0.163, 10.424), 0.013, wood, M.millwork);
        }
      };
      if (near) for (const s of [-1, 1]) seat(u + s * 0.739, v + s * 0.137);
      if (!near || j % 2 === 0) seat(u + 0.286, 2.697);
    }
  }
  // Ceramics on the tea house window ledge. The spout, bail, lid,
  // foot and pouring lip are separate from the tapered body.
  function teaSet(f, d, glass) {
    const x = -5.332,
      z = 3.547,
      y = 11.127;
    const { p, box } = tools(d, f);
    const celadon = 0x769587,
      slip = 0x405e50,
      honey = 0x895528;
    function piece(x, z, profile) {
      for (let j = 1; j < profile.length; j++) {
        const [a, r] = profile[j - 1],
          [b, s, c] = profile[j];
        d.rod(p(x, z, y + a), p(x, z, y + b), r, c, M.ceramic, 23, s, true);
      }
    }
    function contact(x, z, w, l, height = y + 0.003) {
      const q = (u, v) => p(x + w * u, z + l * v, height);
      glass.quad(q(-1, -1), q(-1, 1), q(1, 1), q(1, -1), [0.716, 0, 0], M.contact, up, 1, 1);
    }
    const at = x + 0.022;
    box(at, z, y + 0.001, 0.46, 0.016, 0.331, 0x5c3e29, M.millwork);
    for (const s of [-1, 1]) box(at + s * 0.223, z, y + 0.014, 0.017, 0.018, 0.327, honey, M.millwork);
    piece(at, z, [
      [0.015, 0.067],
      [0.036, 0.082, slip],
      [0.052, 0.106, celadon],
      [0.068, 0.119, celadon],
      [0.092, 0.125, celadon],
      [0.109, 0.124, celadon],
      [0.129, 0.117, celadon],
      [0.142, 0.108, celadon],
      [0.164, 0.078, celadon],
      [0.174, 0.086, slip],
      [0.193, 0.047, celadon],
      [0.194, 0.014, celadon],
      [0.208, 0.026, honey],
      [0.221, 0.022, honey],
    ]);
    const curve = (u, v, h) => p(at + u, z + v, y + h);
    d.rod(curve(0.084, 0, 0.073), curve(0.165, 0, 0.113), 0.051, celadon, M.ceramic, 12, 0.033);
    d.rod(curve(0.15, 0, 0.096), curve(0.208, 0, 0.176), 0.033, celadon, M.ceramic, 12, 0.024, true);
    d.rod(curve(0.207, 0, 0.175), curve(0.211, 0, 0.18), 0.017, slip, M.ceramic, 12, 0.017, true);
    const handle = (i) =>
      curve(-0.072 - 0.121 * Math.sin((i * pi) / 16), 0, 0.102 + 0.059 * Math.cos((i * pi) / 16));
    for (let i = 0; i < 16; i++) d.rod(handle(i), handle(i + 1), 0.0135, slip, M.ceramic, 8);
    contact(at, z, 0.433, 0.254);
    contact(at, z, 0.214, 0.181, y + 0.018);
    contact(x - 0.36, 3.468, 0.189, 0.184);
    contact(x + 0.514, 3.557, 0.169, 0.16);
    const vase = x + 0.937;
    piece(vase, 3.741, [
      [0, 0.072],
      [0.042, 0.087, 0x7b6254],
      [0.177, 0.078, 0xae9382],
      [0.246, 0.038, 0xa38c79],
      [0.266, 0.042, 0xbca885],
    ]);
    contact(vase, 3.741, 0.142, 0.139);
    const rng = random(733);
    for (let j = 0; j < 8; j++) {
      const a = 2.521 * j,
        dx = Math.cos(a),
        dz = Math.sin(a),
        height = 0.41 + rng() * 0.314;
      const point = (u, v = 0, h = 0) =>
        p(vase + dx * u * u * 0.23 + dz * v, 3.741 + dz * u * u * 0.21 - dx * v, y + 0.249 + height * u + h);
      for (let k = 1; k <= 7; k++) {
        const u = k / 7;
        d.rod(point(u - 1 / 7), point(u), 0.003, 0x6c693f, M.paint, 4);
        if (k === 1) continue;
        const s = k % 2 ? 1 : -1;
        d.quad(
          point(u),
          point(u + 0.107, 0.057 * s, 0.017),
          point(u + 0.13, 0.109 * s, 0.028),
          point(u - 0.008, 0.059 * s, 0.011),
          rng() < 0.5 ? 0x849763 : 0x637749,
          M.paint,
          up,
        );
      }
    }
  }
  function alcove(f, west, m, d) {
    const { p, box } = tools(m, f),
      fine = tools(d, f);
    const x = -(span - 0.315),
      z = 1.173;
    box(x, z, 11.323, 0.174, 1.476, 2.846, 0x594537, M.millwork);
    box(x + 0.08, z, 11.402, 0.091, 1.312, 2.674, 0xe9dfbf, M.lining);
    box(x + 0.119, z, 11.551, 0.057, 1.035, 2.446, zinc);
    sign(d, p(x + 0.159, z, 12.058), f.yaw - pi * 0.5, west ? 30 : 29, 2.19);
    const rng = random(75943);
    for (const s of [1, -1]) {
      const u = x + 1.239,
        v = z + s * 1.876;
      m.rod(p(u, v, floor), p(u, v, floor + 0.456), 0.212, 0x75685c, M.ceramic, 14, 0.296, true);
      m.rod(p(u, v, floor + 0.445), p(u, v, floor + 0.461), 0.263, 0x4e3e30, M.bar, 14, 0.263, true);
      for (let t = 0; t < 29; t++) {
        const a = t * 2.4,
          dx = Math.cos(a),
          dz = Math.sin(a),
          reach = 0.354 + 0.29 * rng(),
          h = 0.366 + 0.944 * rng();
        const bend = (j, w) =>
          p(u + dx * reach * j + dz * w, v + dz * reach * j - dx * w, floor + 0.46 + h * Math.sin(1.879 * j));
        const c = [0x829754, 0x65824c, 0x52734c, 0x687c43][t % 4];
        fine.rod(
          [u, v, floor + 0.428],
          [u + dx * reach * 0.417, v + dz * reach * 0.417, floor + 0.46 + 0.702 * h],
          0.008,
          c,
          M.paint,
        );
        for (let j = 0; j < 3; j++) {
          const a = 0.418 + j * 0.194,
            b = a + 0.194,
            r = (i) => 0.087 * Math.sin((pi * (i + 0.1)) / 3.2);
          d.quad(bend(a, -r(j)), bend(b, -r(j + 1)), bend(b, r(j + 1)), bend(a, r(j)), c, M.paint, up);
        }
      }
    }
  }
  // Bus stop furniture is on the pedestrian side of the guardrail,
  // projected to the pavement from each transit stop.
  function busStop(f, west, m, d, green) {
    const { p, box, rod } = tools(m, f),
      fine = tools(d, f);
    const x = west ? 4.436 : -10.56,
      z = west ? -4.631 : -4.898;
    rod([x, z, 10.117], [x, z, 13.608], 0.067, rail);
    box(x, z, 10.198, 0.313, 0.264, 0.313, zinc);
    box(x, z, 11.094, 0.082, 1.744, 0.833, 0x255650);
    const tint = 0x167760;
    m.rod(p(x - 0.053, z, 13.188), p(x + 0.053, z, 13.188), 0.412, tint, M.paint, 20, 0.412, true);
    for (const s of [-1, 1]) {
      const at = x + s * 0.056,
        face = x + s * 0.081;
      fine.box(at, z, 11.178, 0.046, 1.323, 0.681, ivory);
      fine.box(at, z, 12.617, 0.047, 0.372, 0.957, 0x2d4d54);
      fine.box(at, z, 10.919, 0.047, 0.327, 0.824, 0x345791);
      sign(d, p(face, z, 12.783), f.yaw - s * pi * 0.5, 31, 0.903);
      for (let j = 0; j < 9; j++) {
        const u = 11.239 + j * 0.135;
        fine.box(face, z, u, 0.018, 0.019, 0.552, rail);
        fine.box(face, z - 0.233, u + 0.046, 0.017, 0.048, 0.081, j % 3 ? teal : 0x345791);
      }
      // White bus silhouette with paired headlamps.
      fine.box(at, z, 13.053, 0.043, 0.316, 0.426, 0xf6f3dc);
      fine.box(face, z, 13.151, 0.019, 0.143, 0.332, tint);
      for (const k of [-1, 1]) {
        fine.box(face, z + k * 0.126, 13.074, 0.019, 0.043, 0.047, tint);
        fine.box(at, z + k * 0.123, 12.988, 0.043, 0.091, 0.076, ivory);
      }
    }
    green.fixtures.push([p(x, z, 10.22), 9.72, 109]);
  }
  function bridgeRoom(west, m, d, glass, green) {
    const f = cafe(west),
      start = m.count(),
      details = d.count();
    envelope(m, d, glass, f);
    frontWall(f, west, m, d, glass);
    counter(f, west, m, d);
    stools(f, west, m, d);
    if (!west) teaSet(f, d, glass);
    alcove(f, west, m, d);
    m.planarUV(start, f, M.millwork, M.worktop);
    d.planarUV(details, f, M.millwork, M.worktop);
    busStop(f, west, m, d, green);
    for (const u of [-10, -3, 4, 11]) green.fixtures.push([f.point(u, 1.746, floor), 6.965, 118]);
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
    // The interior cameras preview a view from the venue. The walk
    // still ends on the public pavement or trail named in the drawer.
    const inside = {
      tea: [tea, -10.38, 1.604, 1.564, 0.276, 1.629, 1.324],
      window: [tea, -5.596, 1.585, 1.213, -5.329, 3.556, 1.278],
      coffee: [coffee, -6.784, 1.728, 1.427, 3.656, 1.226, 1.37],
      bus: [coffee, -2.255, -3.15, 1.562, 8.29, -3.421, 1.65],
    }[code];
    if (Array.isArray(inside)) {
      const [f, u, v, y, a, b, c] = inside;
      return { eye: f.point(u, v, y + floor), target: f.point(a, b, c + floor) };
    }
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
    southBridge(g, m, d, glass, green);
    store(m, d, glass);
    shoreline(g, m, d, green);
    grounds(g, m, d, green);
    meadow(g, m, d, green);
    green.fixtures.push([kiosk.point(0, 6, 5), 13, 118]);
    const pier = yard(g);
    for (const u of [18.5, 33, 48.5, 65, 79.5]) green.fixtures.push([pier.point(u, 18, 1), 16.9, 121]);
    return glass.finish();
  }
  S.HanYanghwa = Object.freeze({ draw, lens, reserve, seats, outlines, frontage });
})(globalThis.HWMStudio);
