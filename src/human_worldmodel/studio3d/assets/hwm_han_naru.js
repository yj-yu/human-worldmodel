/* Noryangjin, south of Hangang Bridge. Measured outlines and shared
 * footway junctions are from HanData. The embankment profile, structures
 * above the plan, internal park paths and street furniture are modelled. */
(function (S) {
  'use strict';
  const H = S.HanGeo,
    P = S.HanParks;
  const { frame, framed, add, ribbon, along, pi, tau, M, up, random } = H;
  const { sign, lamp, bench } = S.HanSigns;
  const ivory = 0xe8e5d7,
    rail = 0x445457,
    stone = 0xaaa494,
    greenSteel = 0x365f54,
    ink = 0x243332;
  const deck = 12.4,
    bank = S.HanDistrict.bank,
    dy = 7.35;
  // u runs along the river, v runs inland. The stair and the sloping
  // shared path on the west stay on the outer face of this wall.
  const axis = frame(-278, 303, 0.52);
  const front = [
    [-526, 118],
    [-411, 98],
    [-295, 69],
    [-140, 23],
    [-81, 15.72],
    [-41, 14.45],
    [-37, 1.3],
    [-27, -6.1],
    [35, -10],
    [142, -14],
    [315, -19],
  ];
  function lip(u) {
    for (let j = 1; j < front.length; j++) {
      const [b, y] = front[j];
      if (u <= b) {
        const [a, x] = front[j - 1];
        return x + ((y - x) * (u - a)) / (b - a);
      }
    }
    return -19;
  }
  function rise(u, v) {
    const amount = Math.min(1, (u + 526) / 124, (315 - u) / 166, (514 - v) / 206);
    if (amount <= 0 || v < lip(u) - 0.02) return 0;
    return amount * dy;
  }
  function lift(x, z) {
    if (x < -1030 || x > 89 || z < 105 || z > 921) return 0;
    return rise(...axis.coord([x, z]));
  }
  function reserve(g, x, z) {
    if (g.nodeul && S.HanIchon.reserve(g, x, z)) return true;
    return (
      g.nodeul &&
      x > -694 &&
      x < -184 &&
      z > 202 &&
      z < 463 &&
      (P.inside([x, z], g.way(285364014)) ||
        Math.hypot(x + 318, z - 414) < 32 ||
        Math.hypot(x + 478, z - 414) < 13)
    );
  }
  // The street continues at the level of the abutment. A raised terrace
  // falls away towards the edge of the scene and retains the lower towpath.
  function terrace(m) {
    const u = front
      .map((p) => p[0])
      .concat([-402, 149])
      .sort((a, b) => a - b);
    const station = (a, i) => {
      const b = [lip(a), 308, 514][i];
      return axis.point(a, b, bank + rise(a, b));
    };
    for (let j = 1; j < u.length; j++) {
      const a = u[j - 1],
        b = u[j];
      const l = station(a, 0),
        r = station(b, 0);
      for (let i = 1; i <= 2; i++)
        m.quad(station(a, i - 1), station(a, i), station(b, i), station(b, i - 1), 0x989989, M.urban, up);
      const left = [l[0], 4.72, l[2]],
        right = [r[0], 4.72, r[2]];
      if (l[1] > 4.86 || r[1] > 4.86) m.quad(left, right, r, l, 0xa19883, M.riverwall);
      m.strip([l, r], 0.56, 0xb0aaa0, M.concrete, 0.164, 0, 0.396);
    }
  }
  // Raised riverside roads pass beneath the bridge. Nodeul-ro, in turn,
  // crosses above both marked street crossings on the landward side.
  const flyover = [469332627, 623373675];
  const express = [228476234, 228476242, 1384129336];
  function profile(id, u, v, base) {
    if (flyover.includes(id)) return 18.482 - Math.max(0, Math.abs(u) - 81) * 0.0062;
    if (express.includes(id)) {
      const f = P.clamp((Math.abs(u) - 168) / 158, 0, 1);
      return 6.047 + f * f * (3 - 2 * f) * (base - 6.047);
    }
    if ([224899191, 359930751, 359930769].includes(id)) return base;
    return base + rise(u, v);
  }
  function road(id, points) {
    // The mapped ramp terminates at the lift centre on another level.
    if (id === 532697905) points = S.HanCity.shorten(points, 0, 7.72);
    const result = [],
      p0 = points[0];
    function place([x, h, z]) {
      const [u, v] = axis.coord([x, z]);
      result.push([x, profile(id, u, v, h), z]);
    }
    place(p0);
    for (let j = 1; j < points.length; j++) {
      const a = points[j - 1],
        b = points[j];
      const steps =
        Math.max(a[0], b[0]) < -1040 ||
        Math.min(a[0], b[0]) > 121 ||
        Math.min(a[2], b[2]) > 929 ||
        Math.max(a[2], b[2]) < 98
          ? 1
          : Math.ceil(P.gap(a, b) / 7);
      for (let i = 1; i < steps; i++) place(P.mix(a, b, i / steps));
      place(b);
    }
    return result;
  }
  function support(id, p, yaw, w, m) {
    const [x, y, z] = p;
    const fly = flyover.includes(id);
    // Keep the two marked crossings and turn pockets clear of posts.
    if (fly) {
      const [u] = axis.coord([x, z]);
      if (Math.min(Math.abs(u + 32), Math.abs(u - 51)) < 8) return;
    }
    if (y < 7.03) return;
    m.box([x, -0.3, z], 2.4, y - 1.31, w * 0.45, 0xb8b5a8, M.stone, yaw);
    if (fly) m.box([x, y - 2.41, z], 2.74, 0.787, w * 0.731, 0xb2afa6, M.concrete, yaw);
  }
  // Foot of the two flights, on the river side of the retaining wall.
  // The steps and upper walkway share a landing. The handrail ends
  // short of the junction, where people step sideways onto the ramp.
  function abutment(g, m, d, green) {
    const ramp = g.byId.get(537813369).points.slice(0, 3);
    const stair = g.byId.get(630100248).points;
    const { rail: handrail, shorten } = S.HanCity;
    function flank(pts, width, steps) {
      const edges = ribbon(pts, width, 0, steps ? 0.062 : 0.124);
      for (const side of [0, 1]) {
        const line = edges.map((row) => row[side]);
        for (let i = 1; i < line.length; i++) {
          const a = line[i - 1],
            b = line[i];
          const base = (q) => [q[0], 4.716, q[2]];
          m.quad(
            base(a),
            base(b),
            b,
            a,
            0x948c7e,
            M.riverwall,
            null,
            P.gap(a, b),
            Math.max(a[1], b[1]) - 4.716,
          );
        }
        if (steps) continue;
        const railLine = shorten(line, 1.87, side === 0 ? 1.986 : 0.391);
        m.strip(railLine, 0.19, 0xbab29d, M.stone, 0.132, 0, 0.361);
        handrail(m, railLine, 1.143, greenSteel, 2.4, 3);
        along(railLine, 7.28, (p, yaw) => {
          d.box(p, 0.117, 1.22, 0.117, greenSteel, M.steel, yaw);
          d.box(add(p, up, 1.117), 0.166, 0.14, 0.166, 0xffe6a1, M.beacon, yaw);
          green.fixtures.push([p, 5.4, 55]);
        });
      }
    }
    flank(ramp, 2.071, false);
    flank(stair, 2.707, true);
    const [a, b] = stair,
      yaw = Math.atan2(b[2] - a[2], b[0] - a[0]);
    const { box } = framed(m, frame(a[0], a[2], yaw));
    box(-0.442, 0, 4.73, 2.108, 0.247, 3.228, 0xa7a28c, M.paver);
    box(-0.626, 0, 4.977, 0.473, 0.022, 2.652, 0xe0a64c, M.paver);
    // Cover a short edge of each step in a lighter, non-slip nosing.
    const n = Math.ceil((b[1] - a[1]) / 0.104);
    const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
    for (let i = 1; i < n; i++) {
      const q = (i + 0.5) / n;
      box(
        q * length - length / (2 * n) + 0.017,
        0,
        a[1] + (b[1] - a[1]) * q + 0.112,
        0.046,
        0.026,
        2.54,
        0xcfc7b6,
        M.paint,
      );
    }
  }
  function crossing(g, m, d, green, ids) {
    const parts = ids.map((id) => g.byId.get(id));
    const road = parts.flatMap((path, i) => path.points.slice(i ? 1 : 0)),
      span = H.length(road);
    const width = parts[0].width;
    m.strip(road, width + 0.63, 0x656866, M.stone, 0.113, 0, 0.22);
    const margin = 3.02;
    along(
      road,
      1.085,
      (p, yaw, dist) => {
        if (dist >= span - margin) return;
        d.box(add(p, up, 0.129), 0.493, 0.022, width - 0.129, ivory, M.paint, yaw);
      },
      margin,
    );
    // Tactile strips are on the walking surface. Signals stand outside
    // the path. Keep a clear centre for walkers and wheelchairs.
    for (const reverse of [false, true]) {
      const [a, b] = reverse ? road.slice(-2).reverse() : road;
      const f = frame(a[0], a[2], Math.atan2(b[2] - a[2], b[0] - a[0]));
      const { p, box, rod } = framed(d, f);
      box(1.552, 0, 12.534, 0.624, 0.021, width - 0.11, 0xe0a736, M.paver);
      for (let u = 1.294; u < 1.872; u += 0.144)
        for (let z = -1.743; z < 1.82; z += 0.144) box(u, z, 12.555, 0.052, 0.011, 0.052, 0xe4bc54, M.paint);
      for (const z of [-1.66, 1.66]) {
        rod([1.137, z, 12.479], [1.137, z, 13.389], 0.067, rail);
        rod([1.137, z, 13.24], [1.137, z, 13.325], 0.069, 0xe1bf57, M.beacon);
      }
      const z = 2.39;
      rod([1.976, z, 12.19], [1.976, z, 15.959], 0.099, rail);
      box(2.188, z, 14.277, 0.247, 1.149, 0.513, ink);
      box(2.332, z, 14.817, 0.056, 0.436, 0.437, 0x394646);
      box(2.332, z, 14.361, 0.053, 0.414, 0.411, 0x293b38);
      for (const y of [14.773, 15.23]) box(2.397, z, y, 0.395, 0.037, 0.476, ink);
      // A tiny figure on the crossing lamp.
      const body = 0x48e3aa;
      rod([2.377, z, 14.654], [2.377, z, 14.702], 0.041, body, M.beacon);
      const bar = (z0, y0, z1, y1) => rod([2.377, z + z0, y0], [2.377, z + z1, y1], 0.021, body, M.beacon);
      bar(0, 14.647, 0.018, 14.514);
      for (const s of [-1, 1]) {
        bar(0, 14.591, s * 0.097, 14.522 + 0.041 * s);
        bar(0.014, 14.52, s * 0.09, 14.417);
      }
      green.fixtures.push([p(1.976, z, 12.4), 6.33, 74]);
    }
  }
  function streets(g, m, d, green) {
    crossing(g, m, d, green, [538351845]);
    crossing(g, m, d, green, [1370196397, 537813370, 1370166334, 1370166335, 1370186391]);
    for (const [id, width, ...coords] of g.data.roads) {
      if (!flyover.includes(id)) continue;
      const line = road(
        id,
        P.pairs(coords, 1).map((q) => H.at(q, 10.75)),
      );
      const w = Math.abs(width);
      for (const s of [-1, 1]) {
        m.strip(line, 0.337, 0xb6b6ae, M.concrete, 0.92, s * (w / 2 - 0.145), 0.942);
        m.strip(line, 0.133, 0x566a69, M.steel, -0.99, (s * w) / 2, 1.046);
        m.strip(line, 0.242, 0x405857, M.steel, -1.47, s * w * 0.276, 0.541);
        const below = ribbon(line, 0, s * w * 0.425, -1.824).map((q) => q[0]);
        along(
          below,
          17.55,
          (p, yaw) => {
            m.box(p, 3.28, 0.113, 0.234, 0xffedc2, M.beacon, yaw);
            green.fixtures.push([[p[0], 12.4, p[2]], 15.5, 124]);
          },
          4.34,
        );
      }
      along(line, 6.88, (p, yaw) => d.box(add(p, up, -2.08), 0.35, 0.31, w * 0.71, 0x6d8581, M.steel, yaw));
    }
  }
  function parkBuildings(g, m, d) {
    for (const id of [285364015, 285364016]) {
      const ring = g.way(id),
        large = id === 285364016;
      const f = S.HanDistrict.rectangle(ring);
      const { box } = framed(m, f),
        fine = framed(d, f);
      const h = large ? 3.617 : 5.326;
      m.block(ring, 12.26, h, large ? 0xada895 : 0xc6b498, M.concrete, 0x62716c, M.roof);
      const cap = 12.26 + h;
      m.walls(ring, cap - 0.133, 0.419, 0xd4d1c7, M.stone);
      m.walls(ring, 12.392, 0.57, 0x71695a, M.stone);
      // Recessed horizontal bays break up the long wall beside the pitch.
      if (large) {
        for (const s of [-10.17, 11.04]) {
          const sign = Math.sign(s);
          const z = s + sign * 0.284;
          for (let i = -2; i < 4; i++) {
            const x = 6.98 * i;
            box(x, z, 14.276, 5.432, 0.796, 0.302, 0x3b5252, M.glazing);
            fine.box(x, z, 15.029, 5.63, 0.139, 0.598, 0xd3d3c5);
            for (let j = -3; j <= 3; j++)
              fine.box(x + j * 0.759, z + sign * 0.15, 14.301, 0.047, 0.734, 0.076, ivory);
          }
        }
        box(1, 2, cap, 52, 0.339, 7.68, 0x97988f);
        for (let k = 0; k < 11; k++)
          box(k * 4.7 - 22.6, 2, cap + 0.342, 4.49, 0.159, 7.22, 0x556777, M.glazing);
      } else {
        for (const s of [-1, 1]) {
          for (let i = 0; i < 2; i++) {
            const y = 13.356 + i * 2.286;
            box(1, s * 9.992, y, 15.842, 1.243, 0.37, 0x587678, M.glazing);
            box(1, s * 10.042, y + 1.24, 16.36, 0.213, 0.779, ivory);
            for (let k = -4; k <= 4; k++) fine.box(1 + k * 1.9, s * 10.204, y, 0.064, 1.274, 0.103, ivory);
          }
        }
        box(-1, -3, cap, 8, 0.62, 6.71, 0x978a79);
      }
    }
  }
  // Paljak roof. The short hips end below a pair of vertical gables.
  // Adjacent surfaces share their swept corners. Individual end caps,
  // timber brackets and rafters use the same stations as the tile courses.
  function tiles(m, d, f) {
    const { point: p } = f;
    const trim = 0x4e5558,
      slate = 0x303b42,
      red = 0x803320,
      jade = 0x32634e;
    const split = 5 / 9;
    const span = (t) => 9.82 - 3.04 * Math.min(t, split) + 0.61 * Math.max(0, t - split);
    const depth = (t) => 5.922 * (1 - t);
    const high = (a, t) => 16.79 + 3.276 * t ** 1.729 + 0.834 * Math.abs(a) ** 4 * (1 - 0.704 * t);
    for (const side of [-1, 1]) {
      function skin(face) {
        const across = face === 'long',
          n = across ? 36 : 22,
          last = across ? 9 : 5;
        const station = (r, t) =>
          across
            ? p(span(t) * r, side * depth(t), high(r, t))
            : p(side * span(t), r * depth(t), high(r, t) + 0.419 * t * (1 - r * r));
        for (let i = -n; i < n; i++) {
          const a = i / n,
            b = (i + 1) / n;
          const start = station(a, 0),
            end = station(b, 0);
          for (const [r, h, c] of [
            [-0.177, 0.23, jade],
            [-0.307, 0.111, red],
          ]) {
            m.beam(add(start, up, r), add(end, up, r), 0.222, h, c, M.wood, false);
          }
          // Fired tile ends and painted rafter tips sit one above the other.
          const inward = station(a, 0.224);
          d.rod(add(inward, up, -0.31), add(start, up, -0.348), 0.086, red, M.wood, 6, 0.072, true);
          d.rod(add(inward, up, -0.437), add(start, up, -0.51), 0.068, ivory, M.wood, 6, 0.048, true);
          for (let k = 0; k < last; k++) {
            const t = k / 9,
              v = (k + 1) / 9;
            const x = station(a, t),
              y = station(a, v);
            m.quad(x, station(b, t), station(b, v), y, i % 2 ? slate : 0x374147, M.roof);
            if (across && (i === -n || i === n - 1)) {
              const u = i === -n ? -1 : 1;
              const l = station(u, t),
                r = station(u, v);
              m.beam(l, r, 0.264, 0.292, 0x54595c, M.roof, false);
              m.beam(add(l, up, -0.286), add(r, up, -0.286), 0.215, 0.291, jade, M.wood, false);
            } else {
              d.rod(add(x, up, 0.025), add(y, up, 0.025), 0.067, trim, M.roof, 5, 0.063, k === 0);
            }
          }
        }
      }
      skin('long');
      skin('end');
      const x = side * (span(split) - 0.454);
      // Recess a wooden gable beneath the upper end of the ridge.
      const bottom = high(1, split) - 0.15;
      for (let j = 0; j < 10; j++) {
        const t = split + ((1 - split) * j) / 10,
          r = split + ((1 - split) * (j + 1)) / 10;
        const h = high(1, t) - 0.15,
          k = high(1, r) - 0.15;
        const a = depth(t),
          b = depth(r);
        m.quad(p(x, -a, h), p(x, a, h), p(x, b, k), p(x, -b, k), 0x713b2a, M.wood);
        for (const e of [-1, 1]) m.beam(p(x, e * a, h), p(x, e * b, k), 0.21, 0.246, red, M.wood, false);
      }
      m.beam(p(x, -2.681, bottom), p(x, 2.681, bottom), 0.431, 0.389, red, M.wood);
      m.beam(p(x, 0, bottom), p(x, 0, high(1, 1)), 0.297, 0.33, jade, M.wood);
    }
    const crest = (t) => p(span(1) * t, 0, high(t, 1) + 0.09);
    for (let i = -11; i < 11; i++) {
      const a = crest(i / 11),
        b = crest((i + 1) / 11);
      m.beam(a, b, 0.427, 0.32, 0x555859, M.roof, false);
      m.beam(add(a, up, 0.226), add(b, up, 0.226), 0.245, 0.176, 0x303439, M.roof, false);
    }
  }
  // Crooked trunks divide into broad, irregular fans above the garden wall.
  function pine(m, d, f, x, z, height, angle, next) {
    const wood = 0x744e3a,
      scale = height / 7;
    const [a, y, b] = f.point(x, z, 12.231),
      p = frame(a, b, angle).point;
    const at = (u, v, h) => p(u * scale, v * scale, y + h * scale);
    const trunk = [
      at(0, 0, 0),
      at(-0.388, 0.06, 1.58),
      at(-0.177, -0.18, 2.163),
      at(0.607, -0.11, 3.194),
      at(1.044, 0.079, 4.133),
      at(0.76, 0.46, 5.916),
      at(1.143, 0.35, 6.668),
    ];
    for (let j = 1; j < trunk.length; j++) {
      m.rod(trunk[j - 1], trunk[j], (0.29 - 0.036 * j) * scale, wood, M.bark, 7, (0.244 - 0.034 * j) * scale);
      if (j < 2) continue;
      for (let k = 0; k < 3; k++) {
        const theta = j * 1.729 + (k * tau) / 3 + next() * 0.417;
        const len = (0.74 + next() * 0.36) * (3.81 - 0.41 * j) * scale;
        const tip = frame(trunk[j][0], trunk[j][2], theta).point;
        const base = trunk[j][1];
        const elbow = tip(len * 0.67, -0.336, base + 0.31 * scale);
        const top = tip(len, 0.116, base + 0.868 * scale);
        d.rod(trunk[j], elbow, 0.092 * scale, wood, M.bark, 5, 0.064 * scale);
        d.rod(elbow, top, 0.064 * scale, wood, M.bark, 5, 0.021 * scale);
        for (let w = 0; w < 6; w++) {
          const q = add(top, [
            scale * (next() - 0.5) * 1.61,
            (next() - 0.67) * 0.66 * scale,
            scale * (next() - 0.5) * 1.44,
          ]);
          S.HanGreen.card(
            m,
            q,
            (2.31 + next()) * scale,
            (0.73 + next() * 0.57) * scale,
            theta + w * 1.22,
            w % 2 ? 0x68815e : 0x709260,
            4,
          );
        }
      }
    }
  }
  function gardenCourt(m, d, f, green) {
    const next = random(7414);
    const { p, box } = framed(m, f);
    box(0, -12.82, 12.081, 27.617, 0.217, 8.88, 0xcbc1ad, M.stone);
    box(0, -20.93, 12.055, 12.26, 0.259, 14.13, 0xbfb197, M.paver);
    for (const s of [-1, 1]) {
      box(s * 9.903, -9.422, 12.284, 6.28, 0.197, 5.732, 0x6b7852, M.soil);
      box(s * 9.939, -6.988, 12.27, 6.378, 0.248, 0.17, 0xb0ab99, M.concrete);
      for (let i = 0; i < 24; i++) {
        const x = s * (7.22 + 5.51 * next()),
          z = -7.297 - next() * 4.834;
        const q = p(x, z, 12.47);
        green.cover(
          q,
          0.591 + 0.578 * next(),
          i % 4 ? 4 : 5,
          1.418 + next() * 0.92,
          i % 3 ? 0x91a270 : 0x879259,
        );
      }
      for (let i = 0; i < 9; i++) {
        const x = s * (3.31 + i * 1.219),
          z = -12.64;
        const [a, , b] = p(x, z, 0);
        if (green.clear(a, b, 0.66)) {
          box(x, z, 12.266, 0.128, 0.73, 0.128, 0x54473b, M.wood);
          if (i > 0) box(x - s * 0.61, z, 12.79, 1.25, 0.078, 0.083, 0x715449, M.wood);
        }
      }
      for (let j = 0; j < 6; j++)
        green.tree(
          p(s * (10.5 + next() * 4), 3.1 * j - 3.54, 12.22),
          6.31 + next() * 6.07,
          j % 3 ? 0 : 2,
          0x839c76,
        );
    }
    pine(m, d, f, 9.18, -8.638, 7.483, 0.69, next);
    pine(m, d, f, -10.12, -8.36, 7.9, 3.61, next);
    pine(m, d, f, -7.32, 9.856, 9.15, 0.316, next);
    pine(m, d, f, 7.14, 10.126, 11.87, 2.217, next);
    for (let i = -4; i <= 4; i++)
      green.tree(p(2.946 * i, 13.928 + next() * 1.49, 12.17), 8.28 + next() * 6.1, i % 3 ? 1 : 2, 0x839a78);
  }
  // Six bays across and two deep, with an enclosed centre and shaded
  // outer bays. Preserve the angle and rectangle of OSM way 1037319493.
  function historic(m, d, g, green) {
    const f = S.HanDistrict.rectangle(g.way(1037319493));
    const { p, box, rod } = framed(m, f),
      fine = framed(d, f);
    const red = 0x7b3829,
      jade = 0x286250,
      base = 12.764;
    const step = f.w / 6,
      side = f.d * 0.45;
    box(0, 0, 12.14, 29, 0.19, 21, 0xcdbc9a, M.gravel);
    box(0, 0, 12.28, 19.82, 0.48, 11.45, 0xb5b1a2, M.masonry);
    box(0, 0, 12.74, 16.63, 0.434, 8.57, 0x715339, M.wood);
    for (const s of [-1, 1]) {
      for (let j = 0; j < 3; j++)
        box(-0.456, s * (5.664 + j * 0.435), 12.272, 3.923, 0.479 - j * 0.155, 0.543, 0xc8c1ac, M.stone);
      for (let j = -3; j < 3; j++) {
        const x = (j + 0.5) * step;
        const room = Math.abs(j + 0.5) < 2;
        const z = s * (room ? 2.988 : 2.434);
        box(x, z, 13.126, step, 0.711, 0.19, 0x6e4033, M.wood);
        if (room) {
          box(x, z, 13.821, step, 1.885, 0.133, 0xead7ad, M.panel);
          for (let i = -6; i <= 6; i++)
            fine.box(x + i * 0.205, z, 13.819, i % 3 ? 0.029 : 0.064, 1.913, 0.205, red, M.wood);
          for (let i = 0; i < 7; i++) fine.box(x, z, 13.855 + i * 0.272, step, 0.033, 0.209, red, M.wood);
          box(x, z, 15.723, step, 0.363, 0.186, 0xb39873, M.panel);
        }
        box(x, s * side, 15.765, step, 0.283, 0.248, jade, M.wood);
        box(x, s * side, 16.017, step, 0.16, 0.34, 0xac633d, M.wood);
      }
      for (let j = -3; j <= 3; j++) {
        const x = j * step,
          z = s * side;
        rod([x, z, base], [x, z, 13.144], 0.338, stone, M.stone, 0.273);
        rod([x, z, 13.142], [x, z, 15.89], 0.172, red, M.wood, 0.142);
        for (let i = 0; i < 4; i++)
          fine.box(
            x,
            z,
            15.514 + 0.178 * i,
            0.411 + 0.182 * i,
            0.156,
            0.526 + 0.289 * i,
            i % 2 ? 0x894133 : jade,
            M.wood,
          );
        fine.box(x, z + s * 0.265, 15.633, 0.23, 0.206, 0.192, 0xb89152, M.paint);
        if (s === 1) rod([x, 0, 13.13], [x, 0, 16.51], 0.184, red, M.wood, 0.162);
      }
      box(3 * step * s, 0, 15.823, 0.324, 0.456, 9.02, red, M.wood);
      for (const k of [-1, 1]) {
        const x = 3 * step * s;
        box(x, k * 1.967, 13.733, 0.115, 0.115, 3.8, jade, M.wood);
        for (let j = 0; j < 9; j++)
          fine.box(x, k * (j * 0.4 + 0.308), 13.091, 0.068, 0.681, 0.066, red, M.wood);
      }
      // Short runs of capped garden wall and a pair of small path lights.
      box(s * 11.07, 0, 12.286, 0.52, 1.48, 17.62, 0xa6967c, M.brick);
      box(s * 11.07, 0, 13.74, 0.744, 0.159, 17.8, 0x424849, M.roof);
      box(s * 8.478, 8.619, 12.286, 5.22, 1.48, 0.506, 0xa6967c, M.brick);
      box(s * 8.478, 8.619, 13.74, 5.47, 0.159, 0.74, 0x424849, M.roof);
      box(4.266 * s, -6.811, 12.32, 0.319, 0.48, 0.314, 0x333933);
      box(4.266 * s, -6.811, 12.789, 0.225, 0.087, 0.222, 0xf0c787, M.beacon);
      green.fixtures.push([p(s * 3.7, -3, 13), 14, 144]);
    }
    box(0, 0, 16.153, 16.723, 0.234, 8.698, 0x613927, M.wood);
    box(0, -4.725, 15.029, 3.341, 0.824, 0.166, 0x272929, M.wood);
    sign(d, p(0, -4.83, 15.422), f.yaw + pi, 24, 3.06);
    tiles(m, d, f);
    gardenCourt(m, d, f, green);
  }
  // The entrance point is the open end of the canopy. The service
  // does not simulate platforms, trains below ground or station access.
  const exit = frame(-473.59, 412.11, -0.06139);
  function station(m, d, green) {
    const { box, p, rod } = framed(m, exit),
      fine = framed(d, exit);
    const metal = 0x738180,
      gold = 0xaa8e51;
    const mid = 2.382;
    box(-4.83, mid, 12.039, 22.368, 0.361, 6.58, 0xb9b1a1, M.paver);
    box(-4.813, mid, 12.395, 10.48, 0.028, 4.29, 0x484f54, M.grate);
    for (let j = 0; j < 7; j++) {
      const x = 0.861 - 0.324 * j;
      box(x, mid, 12.408, 0.322, 0.065 - 0.007 * j, 3.916, 0x706f6c, M.grate);
      fine.box(x + 0.136, mid, 12.476 - 0.007 * j, 0.043, 0.024, 3.917, ivory);
    }
    for (let j = 0; j < 2; j++) box(1.32 + j * 0.313, mid, 12.4, 0.307, 0.027, 4.12, 0xdea635, M.paver);
    for (const s of [-1, 1]) {
      const z = mid + s * 2.16;
      box(-4.48, z, 12.32, 11.22, 0.958, 0.382, 0xa1a096, M.stone);
      box(-4.48, z, 13.265, 11.258, 0.081, 0.424, 0xe0d7be);
      box(-4.77, z, 13.355, 10.239, 1.727, 0.114, 0x809b9d, M.glazing);
      box(-4.76, z, 13.943, 10.24, 0.107, 0.144, gold);
      for (let j = 0; j < 6; j++) box(0.327 - j * 2.051, z, 13.17, 0.133, 2.21, 0.191, metal);
      for (const h of [13.041, 13.291])
        fine.rod([-2.8, mid + s * 1.893, h - 0.598], [0.76, mid + s * 1.893, h], 0.046, rail);
      box(-4.817, z, 15.035, 11.222, 0.261, 0.447, rail);
      box(-4.815, z + s * 0.196, 15.068, 11.223, 0.113, 0.072, gold);
      for (let j = 0; j < 3; j++)
        box(-1.68 - j * 3.31, z - s * 0.29, 15.166, 2.62, 0.055, 0.144, 0xffedce, M.beacon);
    }
    box(-9.963, mid, 12.321, 0.108, 3.066, 4.228, 0x343e42, M.panel);
    box(-9.871, mid, 13.401, 0.06, 1.791, 3.996, 0x557077, M.frost);
    for (let j = -2; j <= 2; j++) fine.box(-9.851, mid + j * 0.826, 13.386, 0.081, 1.924, 0.097, metal);
    box(-8.471, mid, 15.329, 1.136, 0.071, 3.498, ivory, M.beacon);
    for (let i = 0; i < 5; i++) {
      const x = -6.687 + i * 1.382;
      fine.box(x, mid, 15.27, 0.116, 0.064, 3.913, 0xfff5d9, M.beacon);
      fine.box(x, mid, 12.339, 0.067, 0.271, 0.069, metal);
    }
    const roof = (x, j) => p(x, mid + 2.529 * j, 15.239 + 0.514 * (1 - j * j));
    for (let j = -6; j < 6; j++) {
      const a = j / 6,
        b = (j + 1) / 6;
      m.quad(roof(-10.361, a), roof(1.181, a), roof(1.181, b), roof(-10.361, b), 0x619291, M.frost);
      for (let i = 0; i < 7; i++) {
        const x = 1.171 - 1.918 * i;
        m.beam(roof(x, a), roof(x, b), 0.117, 0.111, 0x84918e, M.steel, false);
      }
    }
    box(1.076, mid, 14.733, 0.298, 0.681, 4.973, 0x283632, M.panel);
    box(1.115, mid, 14.697, 0.308, 0.091, 4.973, gold);
    sign(d, p(1.235, mid, 15.045), exit.yaw - pi * 0.5, 23, 2.736);
    // Freestanding bronze Line 9 marker beside the entrance.
    const z = 0.406;
    box(2.981, z, 12.3, 1.08, 3.73, 0.437, 0x495252, M.steel);
    box(2.981, z, 14.992, 1.125, 1.16, 0.487, gold);
    box(2.981, z, 15.967, 1.18, 0.156, 0.522, 0xfbeecc, M.beacon);
    for (const s of [-1, 1]) {
      sign(d, p(2.981, z + s * 0.267, 15.576), exit.yaw + (s > 0 ? 0 : pi), 23, 1.067);
      fine.box(2.981, z + s * 0.232, 13.472, 0.872, 1.307, 0.026, 0xcaceb5, M.panel);
      for (let i = 0; i < 4; i++)
        fine.box(2.981, z + s * 0.252, 13.749 + i * 0.115, 0.626, 0.037, 0.017, rail);
      fine.box(2.981, z + s * 0.251, 14.552, 0.759, 0.138, 0.023, 0x506382);
    }
    rod([-0.707, mid, 12.505], [0.754, mid, 13.311], 0.053, metal);
    rod([0.754, mid, 12.415], [0.754, mid, 13.311], 0.049, metal);
    green.fixtures.push([p(1.2, mid, 12.4), 11.2, 108]);
  }
  // Park gateway, water stand and seating. The curbside landings
  // share the sidewalk height, while the lawn is slightly recessed.
  function gateway(g, m, d, green) {
    const entrance = frame(-393.86, 377.93, -0.571);
    const { p, box } = framed(m, entrance),
      fine = framed(d, entrance);
    box(0, 0, 12.337, 9.42, 0.245, 2.682, stone, M.stone);
    box(-0.75, 0.05, 12.617, 6.83, 1.484, 1.241, 0x614a3b, M.wood);
    box(-0.75, 0.15, 12.702, 6.52, 1.249, 1.323, 0x425147, M.steel);
    sign(d, p(-0.75, 0.841, 13.367), entrance.yaw, 22, 5.44);
    for (let j = 0; j < 11; j++) {
      const x = 2.77 + j * 0.152;
      fine.box(x, 0.05, 12.604, 0.109, 2.07 + 0.581 * Math.sin(j * 0.347), 1.071, 0x94663d, M.wood);
    }
    for (const x of [-3, 1]) {
      box(x, 1.019, 12.581, 0.342, 0.171, 0.234, 0x445450);
      box(x, 1.022, 12.753, 0.242, 0.031, 0.117, 0xf9bc72, M.beacon);
    }
    green.fixtures.push([p(0, 1, 12.4), 9.8, 128]);
    // Mapped drinking fountain beside the lawn.
    const tap = frame(-445.42, 328.47, 0.786);
    const op = framed(m, tap),
      fx = framed(d, tap);
    op.box(0, -0.144, 12.35, 3.77, 0.124, 3.789, 0x938a7e, M.gravel);
    op.box(0, 0, 12.475, 1.107, 0.786, 1.81, 0x828c89, M.steel);
    op.box(0, 0, 13.219, 1.26, 0.085, 1.981, 0xaab3aa, M.steel);
    for (const s of [-1, 1]) {
      const z = s * 0.454;
      op.box(0.226, z, 12.86, 0.986, 0.214, 0.749, 0x667474, M.panel);
      fx.box(0.226, z, 13.309, 0.792, 0.017, 0.651, 0x566563, M.grate);
      fx.rod([-0.334, z, 13.306], [-0.334, z, 13.62], 0.041, ivory);
      fx.rod([-0.334, z, 13.629], [0.054, z, 13.613], 0.047, ivory);
      fx.rod([0.034, z, 13.636], [0.034, z, 13.49], 0.031, ivory);
      fx.box(-0.317, z, 13.683, 0.064, 0.035, 0.124, s === 1 ? 0x34659c : 0x359d8b, M.paint);
      fx.box(1.008, z, 12.472, 0.293, 0.023, 0.814, rail, M.grate);
    }
    op.box(-0.487, 0, 13.291, 0.114, 1.16, 0.156, rail);
    op.box(-0.445, 0, 14.048, 0.161, 0.443, 1.42, 0x266058);
    sign(d, op.p(-0.346, 0, 14.278), tap.yaw - pi * 0.5, 26, 1.329);
    for (const z of [-1.83, 1.88]) green.cover(op.p(-2.263, z, 12.331), 0.88, 4, 2.883, 0x969c6b);
    // A small neutral service pavilion at the second mapped amenity.
    const shelter = frame(-432.52, 303.68, 0.334),
      b = framed(m, shelter);
    b.box(0, 0, 12.307, 9.415, 0.194, 6.112, stone, M.paver);
    b.box(0, 0, 12.41, 7.04, 2.757, 4.172, 0x93745c, M.wood);
    b.box(0, 0, 14.884, 7.118, 0.543, 4.308, 0x677777, M.glazing);
    b.box(0, 0, 15.371, 8.6, 0.245, 5.321, 0x495651, M.steel);
    for (const s of [-1, 1]) {
      b.box(2.29 * s, 2.092, 12.513, 1.11, 2.178, 0.091, 0x40514a, M.paint);
      b.box(2.29 * s, 2.124, 14.699, 1.25, 0.051, 0.462, ivory, M.beacon);
      for (let k = 0; k < 6; k++)
        b.box(s * (1.536 + 0.22 * k), 2.904, 12.429, 0.108, 2.022, 0.141, 0xb29776, M.wood);
    }
    green.fixtures.push([shelter.point(0, 2.6, 12.4), 11, 76]);
  }
  const turf = 12.39;
  function pitch(g, m, d, green, net) {
    const fit = S.HanDistrict.rectangle(g.way(278144934));
    const { p, box, rod } = framed(m, fit),
      fine = framed(d, fit);
    const hx = fit.w / 2,
      hz = fit.d / 2,
      x = 37.97,
      z = 25.5;
    const white = 0xf1f1dd;
    // Alternate mowing bands along the mapped long axis. The perimeter
    // and linework scale to this local pitch, including its end runoffs.
    box(0, 0, 12.188, 2 * hx + 0.421, 0.164, 2 * hz + 0.42, 0x927f6b, M.concrete);
    m.quad(
      p(-hx, -hz, turf),
      p(hx, -hz, turf),
      p(hx, hz, turf),
      p(-hx, hz, turf),
      0x4a905e,
      M.turf,
      up,
      2 * hx,
      2 * hz,
      -hx,
      -hz,
    );
    for (const s of [-1, 1]) {
      const half = 3.655,
        top = turf + 2.416;
      const edge = (t, side, h) => p(s * (x + t), side * half, h);
      // Both net panels taper back from the crossbar. The back rope
      // leans away from the goalmouth to give the net real depth.
      for (const k of [-1, 1]) {
        const corner = edge(0, k, top);
        m.rod(edge(0, k, turf), corner, 0.063, white, M.paint, 8);
        d.rod(corner, edge(1.17, k, top), 0.032, white, M.paint, 6);
        d.rod(edge(1.17, k, top), edge(2.28, k, turf), 0.038, white, M.paint, 5);
        d.rod(edge(2.28, k, turf), edge(0, k, turf), 0.032, white, M.paint, 5);
        net.quad(corner, edge(1.17, k, top), edge(2.28, k, turf), edge(0, k, turf), white, M.net);
        const u = x * s,
          v = z * k;
        rod([u, v, turf], [u, v, turf + 1.5], 0.025, ivory, M.paint);
        fine.box(u + s * 0.235, v, turf + 1.172, 0.442, 0.31, 0.031, 0xe67437, M.paint);
      }
      m.rod(edge(0, -1, top), edge(0, 1, top), 0.064, white, M.paint, 8);
      d.rod(edge(1.17, -1, top), edge(1.17, 1, top), 0.034, white, M.paint, 6);
      net.quad(edge(0, 1, top), edge(0, -1, top), edge(1.17, -1, top), edge(1.17, 1, top), white, M.net);
      net.quad(
        edge(1.17, 1, top),
        edge(1.17, -1, top),
        edge(2.28, -1, turf),
        edge(2.28, 1, turf),
        white,
        M.net,
      );
      // Catch nets beyond the goal lines. Keep the side facing the park
      // entrance open at midfield so the players are visible.
      const X = s * (hx + 0.328),
        Z = hz + 0.392;
      for (let i = -6; i <= 6; i++) {
        const v = (i * Z) / 6;
        rod([X, v, 12.283], [X, v, 19.66], 0.065, greenSteel);
        if (i === 6) continue;
        const a = p(X, v, 12.481),
          b = p(X, v + Z / 6, 12.481);
        d.rod(add(a, up, 7), add(b, up, 7), 0.034, rail, M.steel, 5);
        net.quad(a, b, add(b, up, 7), add(a, up, 7), 0x245657, M.net);
      }
      for (let j = -9; j <= 9; j++) {
        const u = (j * (hx + 0.328)) / 9,
          v = s * Z;
        if (!j) continue;
        rod([u, v, 12.299], [u, v, 13.723], 0.052, greenSteel);
        if (j >= 9 || j === -1) continue;
        for (const h of [13.349, 13.642])
          fine.rod([u, v, h], [u + (hx + 0.328) / 9, v, h], 0.036, greenSteel);
      }
      for (const end of [-1, 1]) {
        const u = end * 32.82,
          v = s * 29.17;
        rod([u, v, 12.1], [u, v, 26.11], 0.201, rail, M.steel, 0.111);
        box(u, v, 25.67, 3.28, 0.98, 0.45, rail);
        for (let i = -2; i <= 2; i++)
          box(u + i * 0.643, v - 0.241 * s, 25.75, 0.583, 0.796, 0.121, ivory, M.beacon);
        green.fixtures.push([p(u - 4 * end, 18 * s, turf), 40, 129]);
      }
    }
    for (const j of [-1, 1]) {
      const x = -12.51 * j,
        v = -hz - 0.97;
      bench(d, p(x, v, 12.352), fit.yaw, 5.2);
      for (const i of [-1, 1]) box(x + i * 2.59, v, 12.32, 0.121, 2.22, 0.164, greenSteel);
      box(x, v, 14.515, 5.51, 0.172, 2.27, greenSteel);
      box(x, v + 0.89, 14.44, 5.64, 0.141, 0.437, 0xecc079);
    }
  }
  function planting(g, m, d, green) {
    const next = random(317624);
    const park = g.way(285364014);
    const sites = [278144934, 285364015, 285364016].map((id) => S.HanDistrict.rectangle(g.way(id)));
    const keep = [
      [-393.86, 377.93, 7.33],
      [-432.52, 303.68, 5.897],
      [-445.42, 328.47, 3.065],
      [-473.59, 412.11, 5.437],
    ];
    const lines = [
      [[-380, 383], [-394, 375], 3.124],
      [[-439.7, 325], [-445, 329], 2.91],
      [[-457, 408.676], [-475.32, 411.49], 3.84],
    ];
    function space([x, , z], r) {
      if (!P.inside([x, z], park) || !green.clear(x, z, r * 0.71)) return false;
      for (const f of sites) {
        const [u, v] = f.coord([x, z]);
        if (Math.abs(u) < f.w / 2 + 1.394 + r && Math.abs(v) < f.d / 2 + 1.696 + r) return false;
      }
      if (keep.some(([u, v, w]) => (x - u) ** 2 + (z - v) ** 2 < (r + w) ** 2)) return false;
      if (lines.some(([a, b, w]) => P.edgePoint([x, z], a, b).d < w + r)) return false;
      keep.push([x, z, r]);
      return true;
    }
    function leaf(p, h, kind) {
      const q = [p[0], 12.324, p[2]],
        c = next() > 0.5 ? 0x8ca571 : 0x99a575;
      green.tree(q, h, kind, c, h * (kind === 2 ? 0.42 : 0.751));
      if (next() < 0.43) green.cover(q, 1.14, 4, 3.15, c);
    }
    for (const id of ['naru-lawn', 'naru-field', 946008034]) {
      const track = g.byId.get(id);
      const border = (d) => ribbon(track.points, 0, d, -0.037).map((q) => q[0]);
      const side = id === 946008034 ? -1 : 1;
      const margin = track.width / 2;
      along(
        border(side * (margin + 0.812)),
        24.68,
        (p) => {
          if (!space(p, 0.277)) return;
          lamp(m, p, 4.423, rail);
          green.fixtures.push([p, 13, 161]);
        },
        4.274,
      );
      along(
        border(side * (margin + 1.487)),
        28.24,
        (p, yaw) => {
          if (space(p, 1.272)) bench(d, p, yaw + (side > 0 ? pi : 0), 2.296);
        },
        16.666,
      );
      for (const sign of [1, -1]) {
        along(
          border(sign * (margin + 4.123)),
          10.83,
          (p) => {
            if (!space(p, 2.26)) return;
            leaf(p, 7.64 + 5.62 * next(), next() < 0.38 ? 2 : 1);
          },
          sign > 0 ? 5.052 : 9.271,
        );
        along(
          border(sign * (margin + 1.68)),
          1.013,
          (p, yaw, u) => {
            if (Math.cos(u * 0.361 + id.toString().length * sign) < -0.281 || !space(p, 0.355)) return;
            const k = next() < 0.618 ? 4 : 5;
            green.cover(p, 0.595 + 0.489 * next(), k, k === 4 ? 1.687 : 1.317, k === 4 ? 0x99aa74 : 0xb7b96f);
          },
          2.81,
        );
      }
    }
    const f = sites[0];
    // Windbreaks follow the railings, set back from the catch nets.
    for (const s of [-1, 1])
      for (let i = -5; i <= 5; i++) {
        const point = f.point(s * (f.w / 2 + 12.89), i * 6.51, 12.329);
        if (space(point, 1.88)) leaf(point, 8.912 + 5.61 * next(), 2);
      }
    for (let i = 0; i < 737; i++) {
      const x = -671 + 339 * next(),
        z = 217 + 201 * next(),
        p = [x, 12.319, z];
      if (Math.hypot(x + 434, z - 350) < 19 || Math.hypot(x + 600, z - 372) < 16) continue;
      if (!space(p, 3.188)) continue;
      if (i % 9 === 0) pine(m, d, frame(x, z, 0), 0, 0, 7.41 + next() * 3.427, next() * tau, next);
      else leaf(p, 6.53 + 8.68 * next(), i % 3);
    }
  }
  // The former café on Hangang Bridge. The upper floor projects
  // over a through sidewalk. Its south-west corner faces Yeouido.
  // Neither the lift nor the guest floor is a pedestrian link.
  function suite(g, m, d, green, glass) {
    const data = g.data.city.find(([id]) => id === 1103628060);
    const f = S.HanDistrict.rectangle(P.pairs(data.slice(2), 1));
    const { p, box } = framed(m, f),
      fine = framed(d, f);
    const enamel = 0xe1e2dd,
      pale = 0xbac3c6,
      steel = 0x7a8b93,
      slate = 0x506777;
    // Lift and service core, between grade and the public landing.
    box(-1.414, 0, 4.627, 5.664, 11.467, 6.728, enamel, M.panel);
    box(-1.302, 0, 4.794, 6.136, 0.35, 7.398, stone, M.stone);
    box(-0.657, 0, 11.858, 6.716, 0.627, 7.594, pale, M.panel);
    for (let i = 0; i < 2; i++) {
      const y = [5.141, 12.477][i];
      // The ground level exit faces the towpath. The upper pair
      // faces the bridge. They share a lift, not a through lane.
      const [gx, , gz] = p(-2.828, 0, 0);
      const gate = i ? f : frame(gx, gz, f.yaw + pi);
      const landing = framed(m, gate),
        trim = framed(d, gate);
      landing.box(1.378, 0, y, 0.168, 2.726, 2.21, rail);
      for (const s of [-1, 1]) {
        landing.box(1.49, s * 0.443, y, 0.074, 2.223, 0.863, 0x829091);
        trim.box(1.534, s * 0.443, y + 0.798, 0.041, 1.37, 0.614, 0x34474d, M.glazing);
        landing.box(1.413, s * 2.089, y, 0.113, 2.616, 1.56, slate, M.glazing);
        trim.box(1.51, s * 2.106, y, 0.095, 2.666, 0.133, ivory);
        trim.box(1.537, s * 1.241, y + 1.064, 0.062, 0.391, 0.156, rail);
        trim.box(1.577, s * 1.241, y + 1.212, 0.026, 0.081, 0.077, 0xe6d67b, M.beacon);
      }
      sign(d, landing.p(1.481, 0, y + 2.496), gate.yaw - pi / 2, 20, 0.937);
      green.fixtures.push([landing.p(1.532, 0, y), 10.5, 117]);
    }
    for (const s of [-1, 1]) {
      box(-1.786, s * 3.32, 5.106, 3.327, 10.43, 0.143, slate, M.glazing);
      for (let j = 0; j < 4; j++) box(-3.476 + j * 1.126, s * 3.414, 5.091, 0.109, 10.516, 0.149, ivory);
      for (let j = 0; j < 4; j++) box(-1.8, s * 3.425, 5.184 + j * 2.183, 3.421, 0.136, 0.108, ivory);
    }
    // Reflective glazing, bedroom facing the river, skylight and
    // low parapet. The external louvres turn each corner.
    const a = f.w * 0.5,
      b = f.d * 0.599;
    const ring = [
      [-a, -b],
      [a, -b],
      [a, b],
      [-a, b],
    ].map(([u, v]) => {
      const [x, , z] = p(u, v, 0);
      return [x, z];
    });
    box(0, 0, 15.719, 2 * a + 0.41, 0.694, 2 * b + 0.397, pale, M.panel);
    box(0, 0, 16.411, 2 * a, 0.129, 2 * b, 0xcda280, M.wood);
    box(0, 0, 16.527, 2 * a - 0.024, 3.794, 2 * b - 0.024, 0x568697, M.glazing);
    // Recessed window bays in the metal screen.
    glass.walls(ring, 16.518, 3.943, 0x84b5c3, M.pane);
    box(0, 0, 20.307, 2 * a + 0.393, 0.417, 2 * b + 0.397, enamel, M.panel);
    box(0, 0, 20.725, 2 * a + 0.347, 0.033, 2 * b + 0.311, 0x889e9f, M.roof);
    box(0, 0, 20.742, 6.154, 0.216, 4.129, slate, M.glazing);
    for (let i = -4; i <= 4; i++) fine.box(i * 0.746, 0, 20.927, 0.086, 0.098, 4.199, ivory);
    for (let i = 0; i < 2; i++) {
      const axis = frame(f.x, f.z, f.yaw + (i * pi) / 2),
        side = framed(m, axis),
        detail = framed(d, axis);
      const x = i ? b : a,
        z = i ? a : b;
      for (const s of [-1, 1]) {
        const at = s * (z + 0.091);
        for (let k = -4; k <= 4; k++) side.box((x * k) / 4, at, 16.318, 0.138, 4.092, 0.207, pale);
        const aperture = (i === 0 && s === 1) || (i === 1 && s === 1);
        const slim = aperture ? 0.065 : 0.115;
        // Horizontal sunshade rails, set out from the glass.
        for (let k = 0; k < 24; k++) {
          const y = 15.827 + 0.2039 * k;
          const open = s === -1 && k >= 6 && k <= 18;
          if (open) {
            for (const sign of [-1, 1])
              detail.box(
                sign * (x * 0.621 + 0.119),
                s * (z + 0.256),
                y,
                x * 0.758 + 0.317,
                slim,
                0.277,
                steel,
              );
          } else detail.box(0, s * (z + 0.256), y, 2 * x + 0.796, slim, 0.277, k % 5 ? steel : pale);
        }
        for (let j = -2; j <= 2; j++)
          detail.box((j * x) / 2, s * (z + 0.371), 15.784, 0.071, 4.973, 0.074, pale);
        side.box(0, s * (z + 0.189), 15.714, 2 * x + 0.416, 0.128, 0.237, steel);
        side.box(0, s * (z + 0.213), 20.649, 2 * x + 0.469, 0.124, 0.276, pale);
        side.box(0, s * (z - 0.612), 15.673, 2 * x - 1.414, 0.047, 0.065, 0xffecc6, M.beacon);
      }
    }
    box(-0.238, 0, 15.58, 1.394, 0.171, 7.38, enamel);
    box(1.519, 0, 15.04, 0.051, 0.44, 2.57, 0x45565a);
    sign(d, p(1.558, 0, 15.25), f.yaw - pi / 2, 28, 1.715);
  }
  const views = {
    naru: [-387.59, 386.876, 14.218, -394, 376, 13.127],
    station: [-463.37, 416.67, 14.08, -475.84, 413.93, 14.467],
    water: [-438.6, 334.01, 14.01, -446, 328.48, 13.518],
    southbank: [-318.7, 290.92, 15.453, -347, 273.28, 11.62],
    jeong: [-322.94, 392.7, 14.17, -316.83, 414.2, 16.28],
    suite: [155.83, -533.58, 22.611, 125.37, -524.41, 16.257],
  };
  function lens(id, g) {
    if (id === 'urban' || id === 'gardenview' || id === 'atrium') return S.HanIchon.lens(id, g);
    if (id === 'pitch') {
      const f = S.HanDistrict.rectangle(g.way(278144934));
      return { eye: f.point(17.6, -29, 14.917), target: f.point(14.236, -5, 13.176) };
    }
    if (id === 'practice') {
      const group = S.HanFootball.practice(g)[0];
      const { p, yaw } = group.sample(group.wait).players[0];
      const f = frame(p[0], p[2], yaw);
      return { eye: f.point(1.8, 4.28, 13.417), target: f.point(0.236, 0, 13.176) };
    }
    const v = views[id];
    if (!Array.isArray(v)) return null;
    const [a, b, c, x, z, h] = v;
    return { eye: [a, c, b], target: [x, h, z] };
  }
  function draw(m, d, g, green) {
    if (!g.nodeul) return;
    streets(g, m, d, green);
    abutment(g, m, d, green);
    m.sheet(g.way(285364014), 12.35, 0x8ab074, M.grass);
    parkBuildings(g, m, d);
    historic(m, d, g, green);
    station(m, d, green);
    gateway(g, m, d, green);
    const net = H.writer();
    pitch(g, m, d, green, net);
    suite(g, m, d, green, net);
    S.HanIchon.draw(g, m, d, green, net);
    planting(g, m, d, green);
    S.HanTransit.furnish(g, m, d, green, net);
    return net.finish();
  }
  S.HanNaru = Object.freeze({ draw, lens, lift, reserve, terrace, road, support, turf });
})(globalThis.HWMStudio);
