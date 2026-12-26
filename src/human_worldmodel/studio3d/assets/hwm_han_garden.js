/* Adaptive reuse of Seonyudo's waterworks. The planting, railings,
 * building heights and below-grade sections are illustrative.
 * Coordinates are local to the filtration basins. */
(function (S) {
  'use strict';
  const H = S.HanGeo,
    { M, up, pi, tau, add, random } = H;
  const { rail } = S.HanCity;
  const { marker, bench, lamp } = S.HanSigns;
  const { polygon } = S.HanParks;
  const frame = S.HanParks.seonyuFrame;
  const angle = frame.yaw,
    origin = [frame.x, frame.z, angle];
  const bedrock = 0x998e79,
    stone = 0xbcb5a6,
    brick = 0x965335,
    bronze = 0x554839,
    iron = 0x4d5757;
  const pond = [-31, -16, 13, 24],
    water = [161, -47, 200, 2],
    court = [88, 14, 113, 56];
  const gardens = [
    [-116, 3, -37, 26],
    [-85, -16, -37, -4],
  ];
  const pits = [pond, water, court, ...gardens, [-150.4, 18.9, -126, 43.3], [-151, 48.6, -127.4, 72.2]];
  // Split a convex polygon against four half-planes. Keep the outside
  // fragments at each step and only continue clipping the inside piece.
  function cut(pts, rect, rest) {
    let [x, z, a, b] = H.bounds(pts);
    if (a <= rect[0] || x >= rect[2] || b <= rect[1] || z >= rect[3]) {
      rest.push(pts);
      return;
    }
    for (let k = 0; k < 4 && pts.length > 2; k++) {
      const inside = [],
        outside = [],
        axis = k % 2;
      let p = pts.at(-1);
      const dist = (q) => (q[axis] - rect[k]) * (k < 2 ? 1 : -1);
      for (const q of pts) {
        const a = dist(p),
          b = dist(q);
        if (a * b < 0) {
          const hit = S.HanParks.mix(p, q, a / (a - b));
          inside.push(hit);
          outside.push(hit);
        }
        if (b >= 0) inside.push(q);
        if (b <= 0) outside.push(q);
        p = q;
      }
      if (outside.length >= 3) rest.push(outside);
      pts = inside;
    }
  }
  function surface(m, ring, height, color, material) {
    const local = polygon(ring).map(frame.coord);
    const order = H.ears(local);
    let fragments = [];
    for (let i = 0; i < order.length; i += 3) fragments.push(order.slice(i, i + 3).map((j) => local[j]));
    for (const hole of pits) {
      const rest = [];
      for (const piece of fragments) cut(piece, hole, rest);
      fragments = rest;
    }
    const c = H.rgb(color);
    for (const piece of fragments) {
      const first = m.count();
      for (const [u, v] of piece) {
        const p = frame.point(u, v, height);
        m.vertex(p, up, c, material, p[0], p[2]);
      }
      for (let i = 2; i < piece.length; i++) m.tri(first, first + i - 1, first + i);
    }
  }
  function walls(op, rect, y, top, mat = M.stone) {
    const [x, z, a, b] = rect,
      { box } = op;
    for (const u of [x, a]) box(u, (z + b) * 0.5, y, 0.48, top - y, b - z + 0.48, bedrock, mat, stone);
    for (const v of [z, b]) box((x + a) * 0.5, v, y, a - x, top - y, 0.48, bedrock, mat, stone);
  }
  function tanks(m, d, op, green, rnd) {
    const { p, box, slab } = op;
    for (const wet of [false, true]) {
      const rect = wet ? water : pond,
        [x, z, a, b] = rect;
      const y = wet ? 9.26 : 9.42;
      // Submerged remnants of the concrete filtration cells.
      walls(op, rect, y - 0.09, wet ? 10.37 : 10.25);
      slab(...rect, y, wet ? 0x547e67 : 0x50867e, M.pond);
      const pattern = wet
        ? [
            [-37, 0],
            [-28, 1],
            [-18, 0],
            [-8, 1],
          ]
        : [
            [-11, 1],
            [8, 0],
            [17, 1],
          ];
      for (const [v, gap] of pattern) {
        box((x + a) / 2 + (gap ? 2 : -2), v, y - 0.02, a - x - 4, 0.5, 0.39, bedrock, M.stone, stone);
        const from = x + (gap ? 4 : 0);
        for (let i = from; i < a - (gap ? 0 : 4); i += 2.8) {
          if (rnd() > 0.22) green.cover(p(i, v + 0.54, y - 0.04), 0.72 + rnd(), 5, 2.5);
        }
      }
      for (const u of wet ? [168, 181, 193] : [-26, -17, -4, 8])
        box(u, (z + b) / 2, y - 0.13, 0.34, 0.55, b - z, bedrock);
      const end = wet ? 9 : 4;
      for (let i = 0; i < end; i++) {
        const v = z + 1.4 + i * 4.8;
        for (let j = 0; j < 14; j++)
          green.cover(
            p((i % 2 ? x + 2 : a - 2) + (rnd() - 0.5) * 2, v + rnd() * 2, y - 0.07),
            0.55 + 0.95 * rnd(),
            5,
            1.23,
          );
      }
      for (let i = 0; i < (wet ? 23 : 34); i++) {
        const u = x + 2 + (a - x - 4) * rnd(),
          v = z + 2 + (b - z - 4) * rnd();
        if (!wet && Math.abs(v + 1) < 2.9) continue;
        for (let j = 0; j < 18; j++) {
          const c = p(u + (rnd() - 0.5) * 2.6, v + (rnd() - 0.5) * 2.6, y + 0.03 + rnd() * 0.057);
          const r = 0.12 + 0.21 * rnd();
          d.disk(c, r, j % 3 === 0 ? 0x86a34a : j % 3 === 1 ? 0x689146 : 0x557c42, M.grass, 9);
          if (j === 0) {
            d.rod(c, add(c, up, 0.19), 0.043, 0xf4e2d1, M.stone, 7, 0.16, true);
            d.disk(add(c, up, 0.21), 0.07, 0xf9be52, M.stone, 6);
          }
        }
      }
      if (wet) {
        for (const u of [161, 200]) rail(m, [p(u, z, 10.31), p(u, b, 10.31)], 0.97, bronze, 2.5);
        rail(m, [p(x, b, 10.31), p(a, b, 10.31)], 0.97, bronze);
        for (let k = 0; k <= 5; k++) {
          const v = z + 1.12 + k * 9;
          box(180, v, y + 0.05, 38, 0.69, 1.26, 0x927d60, M.wood);
        }
        marker(m, p(194, 4.4, 9.9), angle, 15);
      } else {
        // Raise a plank walkway just above the path at the original crossing.
        box(-9, -1, 9.73, 45.62, 0.539, 3.8, 0x9e7555, M.wood);
        for (const v of [-2.89, 0.89]) rail(m, [p(-31, v, 10.27), p(13, v, 10.27)], 1.07, bronze, 2.52, 3);
        for (const u of [-31, 13])
          for (const [lo, hi] of [
            [-16, -3.23],
            [1.33, 24],
          ])
            rail(m, [p(u, lo, 10.33), p(u, hi, 10.33)], 0.88, iron, 2.52);
        marker(m, p(15, 1.84, 9.91), angle - pi / 2, 14);
      }
    }
  }

  function time(m, op, green, rnd) {
    const { p, box, slab } = op;
    for (const rect of gardens) {
      const [x, z, a, b] = rect,
        base = 7.4,
        depth = b - z;
      walls(op, rect, base, 10.41);
      slab(...rect, base, 0x957c59, M.soil);
      for (let u = x + 3; u < a - 2; u += 7.3) {
        box(u, (z + b) / 2, base, 0.47, 2.52, depth, bedrock, M.stone);
        for (let i = 0; i < 6; i++) {
          const dx = u + 1.44 + rnd() * 3.1;
          if (dx > a - 0.75) continue;
          const v = z + 1.5 + rnd() * (depth - 3);
          if (i < 2) green.tree(p(dx, v, base), 4.89 + 5.5 * rnd(), i);
          green.cover(p(dx, v, base), 2.7 + rnd(), 4, 4.5);
        }
        for (let v = z + 1.1; v < b; v += 1.85) {
          green.cover(p(u - 0.08, v, 8.9), 1.66, 4, 2.4, 0xaaba75);
          green.cover(p(u + 0.87, v, 9.6), 1.5, 6, 1.73, 0xe3e3dc);
        }
      }
      for (const v of [z, b]) {
        rail(m, [p(x, v, 10.31), p(a, v, 10.31)], 1, bronze, 2.2);
        box((x + a) * 0.5, v, 11.23, a - x, 0.17, 0.19, 0x975632, M.wood);
      }
      for (const u of [x, a]) rail(m, [p(u, z, 10.33), p(u, b, 10.33)], 1, bronze, 2.2);
      // Concrete frames and internal path above the planted cells.
      const centre = (z + b) / 2;
      box((x + a) * 0.5, centre, 9.94, a - x, 0.42, 2.2, 0x916a45, M.deck);
      for (let u = x + 4.28; u < a; u += 7.3) {
        for (const side of [-1, 1]) box(u, centre + 1.6 * side, base, 0.28, 5.44, 0.31, 0x928875);
        box(u, centre, 12.72, 0.26, 0.26, 4.48, 0x847965);
      }
    }
    marker(m, p(-116, 27.58, 9.92), angle + pi / 2, 12);
  }
  // Cast-iron pipes emerge through the former pumping station wall.
  // Each flange has a ring of bolts. The return bends meet the grates.
  function pipes(d, op, v, y) {
    const { p } = op;
    const end = p(89.04, v, y + 0.56);
    const run = (a, b, r, c = 0x34332e, n = 14, cap = true) => d.rod(a, b, r, c, M.steel, n, r, cap);
    run(p(88, v, y + 0.56), end, 0.328);
    for (const u of [88.28, 88.65]) {
      run(p(u, v, y + 0.56), p(u + 0.12, v, y + 0.56), 0.413, 0x493d32, 18);
      for (let i = 0; i < 10; i++) {
        const t = (i * tau) / 10,
          dz = 0.373 * Math.sin(t),
          dh = 0.56 + 0.373 * Math.cos(t);
        run(p(u + 0.093, v + dz, y + dh), p(u + 0.166, v + dz, y + dh), 0.03, 0x75675a, 6);
      }
    }
    const elbow = (t) => p(89.04 + 0.348 * Math.sin(t), v, y + 0.212 + 0.348 * Math.cos(t));
    for (let j = 0; j < 5; j++) run(elbow((j * pi) / 10), elbow(((j + 1) * pi) / 10), 0.333);
    run(elbow(pi / 2), p(89.388, v, y), 0.33);
  }
  function pumpingWall(m, d, op, y) {
    const { box, slab, p, text } = op;
    // Pale paving ends at the gravel. A narrow sill runs under the
    // gallery windows. The main park walk is on top of this basement.
    slab(88, 14.17, 91.12, 55.77, y + 0.013, 0xd8ceba, M.panel);
    box(88.05, 25, y, 0.45, 3.74, 21.91, brick, M.brick);
    box(88.21, 24.89, y + 1.14, 0.21, 2.41, 20.48, 0x466174, M.glazing);
    for (let i = 0; i < 11; i++) {
      const v = 14.68 + 2.04 * i;
      box(88.34, v, y + 1.1, 0.112, 2.46, 0.059, iron, M.steel);
    }
    for (const v of [18.62, 23.65, 28.68]) {
      box(89, v, y + 0.024, 1.6, 0.018, 1.54, iron, M.steel);
      for (let i = -7; i <= 7; i++) box(89, v + 0.091 * i, y + 0.041, 1.61, 0.022, 0.039, 0x726e62, M.steel);
      pipes(d, op, v, y + 0.036);
    }
    box(88.39, 25, 10.04, 0.63, 0.29, 22.57, 0x776b5b, M.concrete, stone);
    box(88.31, 32.73, y + 0.048, 0.31, 2.57, 2.37, 0x48504e, M.glazing);
    box(88.46, 32.73, y + 2.51, 0.28, 0.69, 2.92, 0x453d33, M.steel);
    text(88.61, 32.73, y + 2.858, 5, 2.67, -pi / 2);
    for (const side of [-1, 1])
      box(88.5, 32.73 + 0.105 * side, y + 0.71, 0.06, 0.79, 0.052, 0xcdbeaa, M.steel);
    // Footing of the old filter and a pair of low concrete benches.
    box(89.76, 54.47, y, 3.14, 0.94, 2.94, bedrock, M.concrete, stone);
    for (let i = 0; i < 2; i++) {
      const u = 88.91 + i * 1.65;
      m.disk(p(u, 54.44, y + 0.96), 0.61, 0x525552, M.steel, 22);
      m.disk(p(u, 54.44, y + 0.97), 0.53, 0x80684f, M.steel, 22);
      box(u, 52.44, y, 1.51, 0.37, 0.56, 0x696253, M.concrete, stone);
      box(u, 52.44, y + 0.36, 1.57, 0.11, 0.6, stone);
    }
    for (const v of [25.83, 43.49]) {
      const u = v < 35 ? 100.61 : 96.38;
      box(u, v, y, 5.38, 0.39, 0.43, 0x8a806e, M.concrete);
      for (const i of [-1, 0, 1]) box(u, v + i * 0.18, y + 0.386, 5.48, 0.064, 0.17, 0x62452e, M.deck);
    }
  }
  function creeper(m, d, op, green, rnd, u, v, y, h) {
    const { box, p } = op;
    const c = H.mult(0x68803c, 0.84 + 0.33 * rnd());
    // The load-bearing concrete core is visible through the vines.
    box(u, v, y, 0.73, h, 0.73, 0xa69c88, M.concrete);
    box(u, v, y + h, 0.87, 0.097, 0.87, stone, M.concrete);
    const base = p(u, v, y);
    m.disk(add(base, up, 0.006), 0.69, 0x6c5435, M.soil, 12);
    const phase = tau * rnd();
    const tip = (a, r, t) => p(u + Math.cos(a) * r, v + Math.sin(a) * r, y + h * t);
    for (let i = 0; i < 6; i++) {
      let a = phase + (i * tau) / 6,
        b = tip(a, 0.34, 0);
      for (let j = 1; j <= 5; j++) {
        const t = j * 0.2;
        a += rnd() * 0.88 - 0.38;
        const e = tip(a, 0.46 + 0.072 * rnd(), t);
        d.rod(b, e, 0.055 - 0.023 * t, 0x523925, M.bark, 4, 0.049 - 0.024 * t);
        b = e;
      }
    }
    // Vary both the height and width of every segment so sunlight
    // reaches the surface in patches. Use the same shell for shadows.
    let previous;
    for (let j = 0; j <= 5; j++) {
      const t = j * 0.2,
        ring = [];
      for (let i = 0; i < 9; i++) {
        const a = (i * tau) / 9 + phase;
        const pt = tip(a, 0.408 + 0.156 * rnd() + 0.079 * t, t + 0.049 * rnd());
        ring.push(pt);
        if (j < 5 && rnd() < 0.7)
          green.cover(add(pt, up, -0.13), 0.26 + 0.37 * rnd(), 4, 0.37 + 0.33 * rnd(), 0x9eb969);
      }
      if (previous)
        for (let i = 0; i < 9; i++) {
          const k = (i + 1) % 9;
          m.quad(
            previous[k],
            previous[i],
            ring[i],
            ring[k],
            c,
            M.ivy,
            null,
            0.41,
            0.71,
            i * 0.41 + phase,
            j * 0.71 + phase,
          );
        }
      previous = ring;
    }
    for (let j = 0; j < 5; j++)
      green.cover(tip(j * 1.26, 0.373, 0.889), 0.46 + 0.39 * rnd(), 4, 0.67 + rnd() * 0.254, 0xaac66e);
    m.disk(add(base, up, h + 0.11), 0.612, c, M.ivy, 10);
    // A recessed uplight sits on the loose stone outside the root disk.
    m.disk(p(u + 0.68, v + 0.58, y + 0.01), 0.143, iron, M.steel, 8);
    m.disk(p(u + 0.68, v + 0.58, y + 0.018), 0.081, 0xe2cb99, M.bulb, 8);
  }
  // Repeat a tile without a seam by painting every object that crosses
  // an edge on the opposite edge as well. Browser mipmaps keep the
  // leaves and small stones quiet at grazing angles and in panoramas.
  let cached;
  function finishes() {
    if (cached) return cached;
    const n = 512,
      rnd = random(59314);
    function tile(background, count, margin, make) {
      const el = document.createElement('canvas');
      el.width = el.height = n;
      const ctx = el.getContext('2d', { alpha: false });
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, n, n);
      for (let i = 0; i < count; i++) {
        const x = rnd() * n,
          v = rnd() * n,
          paint = make(ctx, i / count);
        const wrap = (a) => (a < margin ? [a, a + n] : a > n - margin ? [a, a - n] : [a]);
        for (const u of wrap(x))
          for (const z of wrap(v)) {
            ctx.save();
            ctx.translate(u, z);
            paint();
            ctx.restore();
          }
      }
      return el;
    }
    const blade = new Path2D(
      'M0 -12 Q-7 -21 -16 -14 L-12 -9 L-23 -6 L-18 -2 L-19 3 L-10 1 L-15 16 L-5 10 L-2 21 L0 26 L4 13 L6 10 L15 14 L10 1 L18 3 L18 -3 L22 -7 L12 -9 L15 -14 Q6 -20 0 -12 Z',
    );
    const veins = new Path2D(
      'M0 -13 L0 22 M0 5 L-4 9 M0 11 L3 14 M0 -6 L-13 13 M0 -6 L12 11 M0 -7 L-18 -5 M0 -7 L16 -4 M0 -9 L12 -14 M0 -9 L-11 -14',
    );
    const ivy = tile('#263522', 890, 48, (c, t) => {
      const a = (rnd() - 0.5) * 2.47,
        r = 0.32 + 0.84 * Math.sqrt(rnd()),
        w = 0.81 + 0.35 * rnd();
      const hue = 76 + 37 * rnd(),
        light = 15 + 11 * t + 15 * rnd(),
        sat = 30 + 32 * rnd();
      const leaf = (l) => 'hsl(' + hue + ',' + sat + '%,' + l + '%)';
      return () => {
        c.rotate(a);
        c.scale(r * w, r);
        c.save();
        c.translate(0.5, 3.7);
        c.fillStyle = 'rgba(15,19,12,.62)';
        c.fill(blade);
        c.restore();
        const g = c.createLinearGradient(-17, -4, 16, 7);
        g.addColorStop(0, leaf(light + 6));
        g.addColorStop(0.47, leaf(light - 3));
        g.addColorStop(0.5, leaf(light + 2));
        g.addColorStop(1, leaf(light - 7));
        c.fillStyle = g;
        c.fill(blade);
        c.strokeStyle = 'rgba(191,202,115,.42)';
        c.lineWidth = 0.62;
        c.stroke(veins);
      };
    });
    const stones = tile('#85786a', 6400, 15, (c, t) => {
      const w = 1.7 + 4.7 * rnd() * (1.31 - 0.43 * t),
        h = w * (0.42 + 0.5 * rnd()),
        a = rnd() * pi;
      const hue = 13 + rnd() * 29,
        sat = 3 + 27 * rnd(),
        l = 44 + rnd() * 38;
      const paint = (x) => 'hsl(' + hue + ',' + sat + '%,' + x + '%)';
      const edge = new Path2D();
      for (let i = 0; i < 10; i++) {
        const phi = (i * tau) / 10,
          k = 0.82 + 0.28 * rnd();
        edge.lineTo(k * w * Math.cos(phi), k * h * Math.sin(phi));
      }
      edge.closePath();
      return () => {
        c.rotate(a);
        c.lineWidth = 1.23;
        c.strokeStyle = 'rgba(76,64,51,.62)';
        c.stroke(edge);
        const g = c.createRadialGradient(0, 0, 0.24, 0, 0, w);
        g.addColorStop(0, paint(l + 6));
        g.addColorStop(0.78, paint(l - 4));
        g.addColorStop(1, paint(l - 14));
        c.fillStyle = g;
        c.fill(edge);
      };
    });
    cached = { ivy, stones };
    return cached;
  }
  const columnsAt = Array.from({ length: 35 }, (_, i) => [
    92 + 4.38 * Math.floor(i / 7),
    17 + 5.89 * (i % 7),
  ]);
  function columns(m, d, op, green) {
    const { p, box, slab } = op;
    const [x, z, a, b] = court;
    const y = 6.45,
      rnd = random(352);
    // Leave the stair throat open on the side along the entrance walk.
    for (const [u, v, w, h] of [
      [x, 35, 0.48, 42.48],
      [a, 35, 0.48, 42.48],
      [99, z, 22, 0.48],
      [100.5, b, 25, 0.48],
    ]) {
      box(u, v, y, w, 3.79, h, bedrock, M.concrete);
      box(u, v, 10.19, w + 0.064, 0.125, h + 0.064, stone, M.concrete);
    }
    for (const u of [x, a]) rail(m, [p(u, z, 10.3), p(u, b, 10.3)], 1.02, iron, 2.36, 3);
    for (const v of [z, b]) rail(m, [p(x, v, 10.3), p(v === z ? 110.23 : a, v, 10.3)], 1.02, iron, 2.34, 3);
    // The entire court is one level, so the walker can use gravel and
    // paving without needing a ribbon of asphalt through the columns.
    slab(...court, y, 0xb8a68c, M.pebbles);
    pumpingWall(m, d, op, y);
    for (const [u, v] of columnsAt) creeper(m, d, op, green, rnd, u, v, y, 2.95 + 0.53 * rnd());
    for (const v of [14.33, 55.67]) box(100.48, v, y, 24.42, 0.014, 0.22, 0x9e5940, M.brick);
    box(112.63, 35, y, 0.21, 0.012, 41.45, 0x935a45, M.brick);
    marker(m, p(88.23, 12.91, 9.96), angle + pi, 13);
    marker(m, p(109.35, 12.91, 9.92), angle + pi, 13);
  }
  // Two cylindrical tanks with retained concrete walls, a depressed
  // stage and a second, planted play court. The walk spans both tanks.
  function round(m, op, green) {
    const { p, slab } = op;
    for (const i of [5, 6]) {
      const [x, z, a, b] = pits[i],
        u = (x + a) / 2,
        v = (z + b) / 2,
        r = (a - x) / 2;
      const base = i === 5 ? 7.25 : 8.1;
      slab(x, z, a, b, base, 0xa99174, i === 5 ? M.wood : M.gravel);
      const pt = (theta, t, y) => p(u + t * Math.cos(theta), v + t * Math.sin(theta), y);
      for (let k = 0; k < 56; k++) {
        const t = (k * tau) / 56,
          end = ((k + 1) * tau) / 56;
        const count = i === 5 ? 7 : 3;
        const ptSquare = (t) => pt(t, r / Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t))), 9.94);
        m.quad(ptSquare(t), ptSquare(end), pt(end, r, 9.94), pt(t, r, 9.94), 0x84954a, M.grass, up);
        m.quad(pt(t, r, base), pt(end, r, base), pt(end, r, 10.25), pt(t, r, 10.25), bedrock);
        for (let j = 0; j < count; j++) {
          const y = base + ((j + 1) * (9.94 - base)) / count;
          const rad = r - (count - j) * (i === 5 ? 0.88 : 0.9);
          m.quad(
            pt(t, rad, y),
            pt(end, rad, y),
            pt(end, rad + 0.92, y),
            pt(t, rad + 0.92, y),
            j % 2 ? 0xa88b62 : stone,
            j % 2 ? M.wood : M.stone,
            up,
          );
          m.quad(pt(t, rad, y - 1), pt(end, rad, y - 1), pt(end, rad, y), pt(t, rad, y), bedrock);
        }
      }
      if (i === 5) {
        m.disk(p(u, v, base + 0.12), 5.49, 0xab865c, M.wood, 32);
        for (const side of [-1, 1])
          for (let j = -2; j <= 2; j++)
            m.box(p(u + side * 4, v + j * 1.73, base), 0.23, 1.12, 0.25, 0xc8894a, M.bulb);
      } else {
        for (let j = 0; j < 16; j++) {
          const t = j * 2.38;
          const q = pt(t, 5.1 + (j % 3), base);
          green.cover(q, 1.78 + (j % 3) * 0.31);
          if (j % 3 === 0 && green.clear(q[0], q[2], 0.35)) green.tree(q, 6, j % 2);
        }
        m.disk(p(u, v, base + 0.1), 3.61, 0x7d9353, M.grass, 22);
      }
    }
  }

  // Seonyujeong. A hipped tile roof with swept corners and ridge caps,
  // over red columns and painted crossbeams.
  function pavilion(m, d, op) {
    const { p, box, text } = op;
    const x = 85.9,
      z = -77.2,
      y = 10.61;
    const red = 0x904834,
      teal = 0x426858,
      tile = 0x384249;
    box(x, z, 9.83, 10.3, 0.83, 8.42, 0xad9c82, M.stone, stone);
    box(x, z, 10.61, 8.76, 0.43, 6.86, 0x905433, M.wood);
    for (let i = 0; i < 4; i++) box(84.83, z + 3.98 + i * 0.49, 9.93, 2.74, 1 - 0.22 * i, 0.59, 0xb19d81);
    for (const s of [-1, 1]) {
      for (let i = -1; i <= 1; i++) {
        const u = x + i * 3.85,
          v = z + s * 2.93;
        m.rod(p(u, v, y), p(u, v, y + 0.77), 0.39, 0xb4a999, 0, 10, 0.31, true);
        m.rod(p(u, v, y + 0.77), p(u, v, y + 3.52), 0.247, red, M.wood, 10, 0.213);
        for (let k = 0; k < 3; k++)
          box(
            u,
            v,
            y + 3 + k * 0.18,
            0.84 + k * 0.28,
            0.21,
            0.69 + k * 0.34,
            k % 2 ? 0xaa7144 : teal,
            M.wood,
          );
      }
      box(x, z + s * 2.93, y + 3.59, 9.45, 0.36, 0.38, teal, M.wood);
      box(x + s * 3.85, z, y + 3.65, 0.4, 0.45, 7.43, red, M.wood);
      box(x + s * 3.86, z, y + 1.37, 0.13, 0.12, 5.88, red, M.wood);
      for (let j = 0; j <= 11; j++)
        box(x + s * 3.86, z - 2.88 + j * 0.52, y + 0.32, 0.076, 1.11, 0.076, red, M.wood);
    }
    box(x, z + 3.22, y + 3, 2.37, 0.71, 0.32, 0x332e28, M.wood);
    text(x, z + 3.41, y + 3.39, 7, 2.22);
    const roof = (u, v, t) => {
      const h =
        y + 4.12 + 2.44 * t ** 1.58 + Math.max(Math.abs(u), Math.abs(v)) ** 4 * 0.78 * (1 - t) ** 1.32;
      return p(x + (1 - t) * u * 6.07 + t * Math.sign(u) * 2.06, z + (1 - t) * v * 5.27, h);
    };
    for (const side of [-1, 1])
      for (const across of [true, false]) {
        const grid = (f, t) => {
          const q = across ? roof(f, side, t) : roof(side, f, t);
          if (across) {
            q[0] += (f - Math.sign(f)) * 2.06 * t * Math.cos(angle);
            q[2] += (f - Math.sign(f)) * 2.06 * t * Math.sin(angle);
          }
          return q;
        };
        for (let i = -20; i < 20; i++) {
          const a = i / 20,
            b = (i + 1) / 20;
          m.beam(add(grid(a, 0), up, -0.13), add(grid(b, 0), up, -0.13), 0.38, 0.26, teal, M.wood, false);
          for (let j = 0; j < 6; j++) {
            const t = j / 6,
              r = (j + 1) / 6;
            const q = grid(a, t),
              n = grid(a, r);
            m.quad(q, grid(b, t), grid(b, r), n, i % 2 ? tile : 0x454f56, M.roof);
            if (i === -20 || i === 19) m.beam(q, n, 0.23, 0.28, 0x596264, M.steel, false);
            else d.beam(q, n, 0.067, 0.132, 0x515c60, M.roof, false);
          }
        }
      }
    box(x, z, y + 6.5, 4.79, 0.36, 0.45, tile);
  }
  function halls(m, d, g, op, green, rnd) {
    const { p, box, text, slab } = op;
    // Former pumping station. Glazed gallery on one side of the court.
    m.block(g.way(304321894), 9.75, 10.91, brick, M.brick, 0xc4b4a2);
    box(78.84, -1.6, 10.21, 1.18, 9.62, 45.1, 0x55666c, M.glass);
    box(70, -1.7, 10.18, 1, 8.22, 34.26, 0x576b6c, M.glass);
    for (let j = -24; j <= 21; j += 3.08) {
      box(79.58, j, 9.94, 0.38, 10.02, 0.24, iron, M.steel);
      box(69.37, j, 9.94, 0.45, 9.17, 0.39, bronze, M.steel);
    }
    box(78, -1.5, 19.72, 4.41, 1.09, 49.54, brick, M.brick);
    box(74.55, -1, 20.56, 9.82, 0.52, 52.88, stone, M.steel, bedrock);
    box(75, 24.72, 15.1, 7.82, 2.82, 0.84, 0x5a402e, M.steel);
    text(75, 25.21, 16.52, 5, 7.19);
    for (let u = 27; u < 64; u += 5.8)
      for (const v of [4.7, 22.8]) {
        green.tree(p(u, v, 9.84), 7.25 + 5 * rnd(), rnd() < 0.27 ? 0 : 1);
        green.cover(p(u, v, 9.92), 1.18, 6, 4.96);
      }
    // A red brick entry, the long conservatory and the riverside café.
    m.block(g.way(892361576), 9.83, 5.7, brick, M.brick, 0x7e7771);
    box(182, 12.78, 10, 12, 3.37, 0.81, 0x516364, M.glass);
    box(182, 12.06, 13.18, 13.92, 0.26, 2.32, iron, M.steel);
    m.block(g.way(304321884), 9.74, 6.89, 0x657372, M.glass, 0x87796b);
    box(-115, -48, 16.45, 21.72, 0.4, 17.16, 0xbcb4a4, M.steel, 0x80664c, -0.25);
    for (let i = 0; i < 4; i++) {
      box(-120 + i * 3, -36.45, 9.89, 0.15, 2.52, 0.15, iron, M.steel);
      box(-120 + i * 3, -36.45, 12.35, 2.66, 0.2, 2.66, 0xe9d0ad, M.steel);
    }
    box(55.5, -46.55, 9.87, 22.85, 4.3, 13.08, 0x7c9594, M.glass);
    for (let i = 0; i < 3; i++)
      for (const s of [-1, 1]) {
        const u = 47.84 + i * 7.63;
        m.quad(
          p(u, -53, 16.28),
          p(u + 3.83 * s, -53, 14.13),
          p(u + 3.83 * s, -40, 14.13),
          p(u, -40, 16.28),
          0xb2c5bf,
          M.glass,
        );
        for (let j = 0; j < 8; j++)
          m.beam(
            p(u, -53 + j * 1.86, 16.3),
            p(u + 3.83 * s, -53 + j * 1.86, 14.17),
            0.089,
            0.115,
            stone,
            M.steel,
          );
        for (const v of [-40, -53]) box(u + s * 3.73, v, 9.83, 0.17, 4.5, 0.17, stone, M.steel);
      }
    // Keep the posts beyond the T-junction with the perimeter path.
    // Follow the angle of the entrance rather than the filter basins.
    slab(194, 2.9, 227, 21, 9.976, 0xb99b79, M.walk);
    // The gates stand open beside the straight, tree-lined service road.
    // Pale caps mark each bollard and a clipped hedge edges the sign.
    const [gx, , gz] = p(206.63, 9.66, 10.1);
    const gate = S.HanPavilions.operations(m, gx, gz, angle + 0.117);
    gate.box(-0.47, 11.74, 9.82, 0.57, 3.48, 13.58, 0xc2bdb1, M.panel);
    gate.box(-0.47, 11.74, 13.26, 0.61, 0.123, 13.66, 0xb8b6ae, M.stone);
    gate.text(-0.162, 8.87, 11.98, 4, 6.14, -pi / 2, 0x4a2c20);
    gate.box(-0.135, 13.93, 11.2, 0.077, 1.63, 2.69, 0x72837c, M.steel);
    for (let i = 0; i < 3; i++) {
      const k = 13.06 + i * 0.87;
      gate.box(-0.079, k, 11.29, 0.031, 1.43, 0.795, [0xb3cddb, 0xe4c66b, 0x74a7a4][i], M.paint);
      for (let j = 0; j <= i + 1; j++)
        gate.box(-0.048, k, 11.51 + 0.138 * j, 0.038, 0.061, 0.51, 0x646459, M.paint);
    }
    const stonePost = (u, v) => {
      const a = gate.p(u, v, 9.97);
      m.rod(a, add(a, up, 0.51), 0.253, 0xbebfba, M.stone, 10, 0.18, true);
    };
    for (let i = 0; i < 4; i++) stonePost(3.09, 5.4 + 2.51 * i);
    for (const s of [-1, 1]) {
      const v = 3.65 * s;
      gate.box(0, v, 9.92, 0.32, 2.74, 0.29, iron, M.steel);
      gate.box(0, v, 12.65, 0.38, 0.103, 0.36, bronze, M.steel);
      for (let i = 1; i < 18; i++)
        gate.box(-0.051, v + i * 0.165 * s, 10.08, 0.084, 2.33, 0.071, 0x3a4748, M.steel);
      for (const h of [10.21, 11.39, 12.31])
        gate.box(0.015, v + 1.41 * s, h, 0.105, 0.095, 2.87, 0x283534, M.steel);
      for (let i = 0; i < 2; i++) {
        const z = v - s * (1.09 + 1.55 * i);
        gate.box(0.29, z, 9.99, 0.19, 1.18, 0.18, 0x90948f, M.steel);
        gate.box(0.29, z, 11.13, 0.21, 0.133, 0.194, 0xffefce, M.bulb);
      }
    }
    for (let v = 5.38; v < 18.32; v += 0.69) {
      green.cover(gate.p(0.184, v, 9.9), 1.134, 4, 1.63, 0x9dba68);
      green.cover(gate.p(0.636, v, 9.93), 0.79, 4, 1.38, 0x78944a);
    }
    // The small notice board stands opposite the monument.
    gate.box(0.18, -5.43, 10.13, 0.137, 1.9, 1.49, 0x425448, M.steel);
    gate.box(0.25, -5.43, 11.7, 0.141, 0.088, 1.16, 0xc6c7b7, M.steel);
    for (const v of [-5.78, -5.09]) {
      for (const c of [0x994030, 0xefeee3]) {
        const a = gate.p(c === 0x994030 ? 0.24 : 0.27, v, 11.19);
        d.rod(
          a,
          gate.p(c === 0x994030 ? 0.276 : 0.285, v, 11.19),
          c === 0x994030 ? 0.246 : 0.188,
          c,
          M.paint,
          12,
          undefined,
          true,
        );
      }
      d.beam(gate.p(0.295, v - 0.149, 11.04), gate.p(0.295, v + 0.149, 11.34), 0.05, 0.04, 0x994030, M.paint);
      gate.box(0.29, v, 10.78, 0.037, 0.046, 0.4, 0xe1dfd4, M.paint);
    }
    for (const v of [7.8, 12.31, 17.35]) {
      green.tree(gate.p(-2.64, v, 9.89), 11.13 + v * 0.117, 1, 0x708b48, 7.62);
    }
    for (let u = 89; u <= 200; u += 5.24) {
      for (const v of [4.98, 13.48]) {
        if (u > 160 && u < 191 && v > 8) continue;
        const a = p(u, v, 9.85);
        if (!green.clear(a[0], a[2], 0.15)) continue;
        green.tree(a, 11.85 + 4.21 * rnd(), 2, 0x9ba87c, 4.41 + rnd());
      }
    }
    for (let u = 96; u < 202; u += 14.6) {
      bench(d, p(u, 5.53, 9.93), angle, 3.56);
      lamp(m, p(u - 2.92, 5.52, 9.93));
    }
  }

  function platform(m, d, g, op, green) {
    const { p, box } = op;
    const ring = g.way(304321897);
    m.block(ring, 12.39, 1.69, 0x8f785e, M.wood, 0x9f805c, M.wood);
    for (const [a, b] of [
      [-22, 23],
      [36, 89],
    ]) {
      for (const u of [-1, 1]) {
        const place = (v) => p(-238.35 - (v + 22) * 0.0417 + 6.57 * u, v, 14.11);
        rail(m, [place(a), place(b)], 1.28, iron, 1.86, 3);
      }
    }
    for (const v of [-22, 89]) {
      const u = -238.35 - (v + 22) * 0.0417;
      if (v < 0) rail(m, [p(u - 6.43, v, 14.11), p(u + 6.43, v, 14.11)], 1.25, iron, 1.97, 3);
    }
    for (const v of [1, 16, 44, 60, 76]) {
      const u = -235.3 - (v + 22) * 0.0417;
      bench(d, p(u, v, 14.1), angle + pi * 0.5, 4.75);
      for (const s of [-1, 1])
        for (const t of [-1, 1]) {
          box(u + s * 1.97, v + t * 3.6, 14.06, 0.22, 3.3, 0.24, bronze, M.wood);
          box(u + s * 1.97, v, 17.14, 0.24, 0.19, 7.92, bronze, M.wood);
          box(u + s * 1.97, v + t * 3.6, 10, 1.1, 2.55, 0.95, bedrock);
        }
      for (let j = -9; j <= 9; j++) box(u, v + j * 0.43, 17.27, 5.67, 0.22, 0.24, 0x815b37, M.wood);
      for (let j = 0; j < 5; j++) green.cover(p(u + 1.41, v + j - 2, 17.23), 0.78, 4, 2.56);
    }
    for (const v of [23.6, 35.16]) {
      box(-228.22, v, 9.84, 11.05, 3.83, 4.31, brick, M.brick);
      box(-228.22, v, 13.61, 11.63, 0.47, 4.84, stone);
    }
    marker(m, p(-240.63, 36, 14.1), angle + pi, 6);
  }
  function draw(m, d, g, green) {
    if (g.nodeul) return;
    const op = S.HanPavilions.operations(m, ...origin);
    const rnd = random(786);
    const { p, coord } = op;
    green.avoid((x, z) => {
      const [u, v] = coord([x, z]);
      return (
        pits.some(([a, b, c, e]) => u > a - 1 && v > b - 1 && u < c + 1 && v < e + 1) ||
        (u >= -252 && u <= -221 && v >= -24 && v <= 91) ||
        (u >= 66 && u <= 94 && v >= -84 && v <= 26) ||
        (u >= 162 && u <= 229 && v >= 8 && v <= 45)
      );
    });
    tanks(m, d, op, green, rnd);
    time(m, op, green, rnd);
    columns(m, d, op, green);
    round(m, op, green);
    platform(m, d, g, op, green);
    pavilion(m, d, op);
    halls(m, d, g, op, green, rnd);
    for (let u = -116; u < 71; u += 4.3) {
      for (const v of [27.64, 35.46]) {
        const q = p(u, v, 9.85);
        if (!green.clear(q[0], q[2], 0.25)) continue;
        green.tree(q, 8.74 + rnd() * 4.8, 1, 0xacba86, 4.11 + rnd());
      }
      if (u < 15) {
        green.cover(p(u, 33.55, 9.9), 1.18, 6, 4.94, 0xd9e3d7);
        if (rnd() > 0.72) bench(d, p(u, 28.43, 9.9), angle, 3.61);
      }
    }
  }
  S.HanGarden = Object.freeze({ surface, draw, origin, pits, columnsAt, finishes });
})(globalThis.HWMStudio);
