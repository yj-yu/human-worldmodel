/* Seonyudo: reuse of a water treatment plant. The two OSM garden
 * outlines constrain the footprint. Insets, levels, the secondary walk,
 * planting and individual fixtures interpret public landscape photos. */
(function (S) {
  'use strict';
  const H = S.HanGeo;
  const { M, up, pi, tau, add, random, rgb } = H;
  const { seonyuFrame: frame, filterDeck, mix, gap } = S.HanParks;
  const p = frame.point;
  const pond = [-31, -16, 13, 24],
    water = [161, -47, 200, 2];
  const pondY = 9.42,
    waterY = 9.26;
  const bronze = 0x5a3f33,
    steel = 0x928e80;
  const { north, south, corner } = filterDeck;
  // Heavy wood handholds, stainless cable and sloping braces. Each
  // post lands on the *edge* of the same mitred walk as the walker.
  function balustrade(m, d, path, level) {
    const width = level ? 3.61 : 2.2;
    const sides = H.ribbon(path, width, 0, level ? 0.169 : 0.139);
    for (const side of [0, 1]) {
      const sign = side ? 1 : -1;
      for (let j = 1; j < sides.length; j++) {
        const a = sides[j - 1][side],
          b = sides[j][side];
        const n = Math.max(1, Math.round(gap(a, b) / 2.09));
        const normal = H.unit(H.cross(H.sub(b, a), up));
        const post = add(a, up, 1.077),
          end = add(b, up, 1.077);
        m.beam(post, end, 0.104, 0.063, 0x836345, M.wood);
        m.beam(a, b, 0.084, 0.09, 0x645548, M.steel);
        for (let k = 1; k <= 5; k++) {
          const h = 0.153 * k + 0.103;
          d.beam(add(a, up, h), add(b, up, h), 0.014, 0.014, 0xb0af9e, M.steel, false);
        }
        for (let i = j === 1 ? 0 : 1; i <= n; i++) {
          const c = mix(a, b, i / n),
            high = add(c, up, 1.06);
          m.beam(c, high, 0.052, 0.051, steel, M.steel);
          d.beam(add(c, normal, sign * 0.29), add(c, up, 0.77), 0.046, 0.043, 0x98917b, M.steel);
          d.box(add(c, up, -0.04), 0.138, 0.106, 0.135, 0x4c534f, M.steel, frame.yaw);
          m.beam(add(c, up, -0.118), add(c, normal, sign * 0.34), 0.076, 0.076, 0x5b5145, M.steel);
        }
      }
    }
  }
  function walks(m, d, g, op) {
    const { box } = op;
    const walk = g.byId.get('reed-deck').points;
    m.strip(walk, 2.37, 0x936f57, M.deck, 0.139, 0, 0.174, 0x554437);
    balustrade(m, d, walk.slice(1, -1), false);
    const dy = filterDeck.h - 0.035;
    // Narrow former service planks remain apart from the public deck.
    for (const x of [165.06, 188.32]) {
      for (const [a, b] of [
        [-46.76, north - 1.2],
        [north + 1.2, south - 1.2],
        [south + 1.2, 1.76],
      ]) {
        const len = b - a;
        for (const side of [-1, 1]) {
          box(x + side * 0.202, (a + b) / 2, dy - 0.16, 0.37, 0.133, len, bronze, M.wood, 0x73563e);
        }
        for (let v = a + 0.46; v < b; v += 2.23) {
          box(x, v, waterY - 0.02, 0.58, dy - waterY - 0.1, 0.49, 0x6e6c5b, M.concrete);
        }
      }
    }
    for (const [a, b] of [
      [161, corner - 1.2],
      [corner + 1.2, 199.73],
    ]) {
      for (const z of [-23.38 - 0.19, -23.38 + 0.19])
        box((a + b) / 2, z, dy - 0.18, b - a, 0.137, 0.35, bronze, M.deck, 0x876648);
    }
    H.along(
      walk.slice(2, -2),
      3.07,
      (q) => {
        const [u, v] = frame.coord([q[0], q[2]]);
        box(u, v, waterY - 0.06, 0.57, dy - waterY + 0.06, 0.57, 0x6d6a58, M.concrete);
      },
      0.71,
    );
    // The other crossing is an original, slightly skewed mapped way.
    const [a, b] = g.byId.get(304310856).points.slice(2, 4);
    const path = [p(13.53, -1.068, 10.1), a, b, p(-31.77, -0.921, 10.1)];
    m.strip(path, 3.82, 0x9d7556, M.deck, 0.169, 0, 0.331, 0x5a463a);
    balustrade(m, d, [path[0], path.at(-1)], true);
    for (let u = -29; u < 13; u += 3.4) {
      box(u, -1, pondY - 0.058, 0.46, 0.586, 3.34, 0x7c755e, M.concrete);
    }
  }

  function boundary(m, d, op, rect, y) {
    const { box } = op,
      [x, z, a, b] = rect;
    const side = (u, v, U, V, rail = true) => {
      const w = Math.abs(U - u),
        l = Math.abs(V - v);
      box(
        (u + U) / 2,
        (v + V) / 2,
        y - 0.081,
        w || 0.421,
        10.251 - y,
        l || 0.421,
        0x8a8370,
        M.concrete,
        0xbdb8ac,
      );
      if (!rail) return;
      const start = p(u, v, 10.168),
        end = p(U, V, 10.168);
      const n = Math.ceil(gap(start, end) / 2.61);
      for (let i = 0; i <= n; i++) {
        const q = mix(start, end, i / n);
        m.box(q, 0.144, 1.034, 0.144, bronze, M.steel, frame.yaw);
        d.rod(add(q, up, 1.011), add(q, up, 1.095), 0.129, 0x9e6248, M.steel, 4, 0.061, true);
      }
      for (const h of [0.31, 0.624, 0.942]) {
        const s = h > 0.9 ? 0.109 : 0.061;
        m.beam(add(start, up, h), add(end, up, h), s, s, 0x593e30, M.wood, false);
      }
    };
    for (const u of [x, a]) {
      if (rect === pond) {
        side(u, z, u, -3.104);
        side(u, 1.103, u, b);
      } else if (u === a) {
        side(u, z, u, north - 1.284);
        side(u, north + 1.284, u, south - 1.284);
        side(u, south + 1.284, u, b);
      } else side(u, z, u, b);
    }
    for (const v of [z, b]) side(x, v, a, v);
  }

  // Open rectangular wells, not a solid slab. Rims project out over a
  // dark water-line plinth to give each head a readable shadow.
  function well(op, x, z, y, side) {
    const { box } = op;
    const t = 0.105,
      r = (side - t) / 2;
    for (const s of [-1, 1]) {
      box(x, z + s * r, y - 0.052, side, 0.409, t, 0x8d8978, M.concrete, 0xc4b9a5);
      box(x + s * r, z, y - 0.052, t, 0.409, side - 2 * t, 0x8f8b7b, M.concrete, 0xbfb8a8);
    }
    box(x, z, y - 0.015, side + 0.022, 0.121, side + 0.022, 0x445244, M.concrete, 0x2f3c31);
  }
  // A single plan for the 3D structure and the close map.
  function cells(rect) {
    const walls =
      rect === pond
        ? [-26.4, -23.55, -14.86, -4.19, 4.15, 9.84]
        : [162.98, 166.89, 172.8, 181.11, 186.66, 193.72, 197.69];
    const [x, z, a, b] = rect;
    const ribs = walls.map((u) => [u, (z + b) / 2, 0.352, b - z - 0.42]);
    const cross = rect === pond ? [-10.4, 10.7, 19.42] : [-42.62, -23.37, -5.48];
    cross.forEach((v, j) => ribs.push([(x + a) / 2 + (j % 2 ? 1.4 : -1.4), v, a - x - 3.28, 0.312]));
    const boxes = [];
    if (rect === pond) {
      for (const z of [-13.8, -11.85, -7.9, -5.78, 2.97, 5.46, 8.07, 12.06, 15.07, 18.1, 21.67]) {
        boxes.push([-24.91, z, 1.036]);
        if (z > 2) boxes.push([-27.74, z, 1.166]);
      }
    } else {
      for (const z of [
        -44.48, -41.11, -38.91, -36.55, -30.05, -27.92, -25.61, -21.68, -19.34, -17.15, -10.78, -8.21, -3.76,
        -1.29, 0.62,
      ]) {
        boxes.push([196.43, z, 1.192], [194.96, z, 1.103]);
        if (z > -27) boxes.push([192.52, z, 1.087]);
      }
    }
    return { ribs, boxes };
  }
  function remnants(op, rect, y) {
    const { box } = op;
    const { ribs, boxes } = cells(rect);
    for (const [u, v, w, l] of ribs) {
      box(u, v, y - 0.067, w, 0.347, l, 0x89826c, M.concrete, 0xbdab8e);
      box(u, v, y - 0.036, w + 0.012, 0.157, l + 0.012, 0x485442, M.concrete, 0x756f50);
      if (l > w)
        for (let z = v - l * 0.5 + 0.118; z < v + l * 0.5 - 0.62; z += 2.48) {
          box(u, z, y + 0.264, w + 0.006, 0.029, 0.16, 0x8f846f, M.stone);
        }
    }
    for (const [x, z, side] of boxes) well(op, x, z, y, side);
  }
  // The radial notch and curled edge distinguish floating pads from
  // round decals. A slight vertical offset prevents coincident sheets.
  function pad(m, q, angle, r, shade) {
    const color = rgb(shade),
      f = H.transform(q, angle);
    const center = m.vertex(q, up, rgb(shade, 0.67), M.pad, 0.5, 0.5);
    const n = r > 0.19 ? 23 : 14;
    let k;
    for (let i = 0; i <= n; i++) {
      const a = 0.25 + ((tau - 0.5) * i) / n;
      const x = Math.cos(a),
        z = Math.sin(a);
      const curl = 0.055 + 0.047 * Math.cos(a * 3);
      const pt = f((x - 0.095) * r, r * curl, z * r * 0.94);
      const j = m.vertex(pt, H.unit([-0.092 * x, 1, -0.092 * z]), color, M.pad, 0.5 + 0.5 * x, 0.5 + 0.5 * z);
      if (i) m.tri(center, j, k);
      k = j;
    }
  }
  // A short stem supports two staggered whorls of bent petals.
  function bloom(m, q, r, tint, spin) {
    const root = add(q, up, -0.209);
    m.rod(root, q, 0.009, 0x719450, M.blade, 4, 0.016);
    for (let j = 0; j < 2; j++) {
      const n = j ? 7 : 10;
      const scale = r * (j ? 0.64 : 1);
      for (let i = 0; i < n; i++) {
        const a = (i * tau) / n + spin + j * 0.44;
        const f = H.transform(q, a);
        const h = r * (j ? 0.81 : 0.38 + 0.116 * Math.sin(2.3 * i));
        // Build a curved blade around the midrib. The pointed outer
        // tip rolls out while the inner whorl cups the stamens.
        const k = m.count();
        const edge = rgb(tint, 0.99),
          spine = rgb(j ? 0xffe2cf : tint, 0.89);
        const normal = (t) => H.unit([-Math.cos(a) * t, 1, -Math.sin(a) * t]);
        m.vertex(f(0.018 * r, 0, 0), up, rgb(0xee9f42), M.petal, 0, 0.5);
        for (const [i, t, w, y] of [
          [0, 0.43, 0.22, 0.17],
          [1, 0.764, 0.176, 0.56],
        ]) {
          const n = normal((j ? 1.61 : 0.79) * t);
          for (const side of [-1, 0, 1]) {
            const c = side === 0 ? spine : i === 1 ? rgb(0xffe8ea) : edge;
            m.vertex(
              f(t * scale, (y + (side ? 0.111 : 0)) * h, side * w * scale),
              n,
              c,
              M.petal,
              t,
              0.5 + 0.5 * side,
            );
          }
        }
        m.vertex(f(scale, h, 0), normal(j ? 1.74 : 0.44), rgb(0xfff5ee), M.petal, 1, 0.5);
        for (let i = 1; i <= 2; i++) {
          m.tri(k, k + i + 1, k + i);
          m.tri(k + i, k + i + 1, k + i + 3);
          m.tri(k + i + 3, k + i + 1, k + i + 4);
          m.tri(k + i + 3, k + i + 4, k + 7);
        }
      }
    }
    m.rod(q, add(q, up, 0.295 * r), r * 0.088, 0xd78928, M.paint, 8, r * 0.159, true);
    m.disk(add(q, up, 0.296 * r), 0.148 * r, 0xffc32d, M.paint, 9);
    for (let i = 0; i < 11; i++) {
      const f = H.transform(q, spin + (i * tau) / 11);
      m.rod(
        f(0.116 * r, 0.192 * r, 0),
        f(0.201 * r, (0.39 + 0.059 * Math.sin(3 * i)) * r, 0),
        r * 0.021,
        0xe88a21,
        M.paint,
        4,
        r * 0.037,
        true,
      );
    }
  }

  function stems(m, x, z, y, h, rnd) {
    for (let j = 0; j < 14; j++) {
      const stem = p(x + 0.61 * (rnd() - 0.5), z + 0.61 * (rnd() - 0.5), y - 0.073);
      const a = tau * rnd(),
        f = H.transform(stem, a);
      const top = h * (0.63 + rnd() * 0.51),
        w = 0.014 + 0.033 * rnd();
      const r = 0.08 + rnd() * 0.52;
      const color = [0x638335, 0x849345, 0x506f31, 0xb3af69][j % 4];
      const n = H.unit([-0.94 * Math.cos(a), 0.36, -0.94 * Math.sin(a)]);
      const k = m.vertex(f(0, 0, -w), n, rgb(color, 0.55), M.blade, 0, 0);
      m.vertex(f(0, 0, w), n, rgb(color, 0.48), M.blade, 1, 0);
      m.vertex(f(0.21 * r, 0.69 * top, -0.81 * w), n, rgb(color), M.blade, 0, 0.65);
      m.vertex(f(0.21 * r, 0.69 * top, 0.81 * w), n, rgb(color, 1.08), M.blade, 1, 0.65);
      m.vertex(f(r, top - 0.37 * r, 0), H.unit([n[0], 1, n[2]]), rgb(color, 1.16), M.blade, 0.5, 1);
      m.tri(k, k + 1, k + 2);
      m.tri(k + 1, k + 3, k + 2);
      m.tri(k + 2, k + 3, k + 4);
      if (j % 6 === 0) {
        const c = f(0.22 * r, top + 0.087, 0);
        m.beam(stem, c, 0.015, 0.015, 0x7e853b, M.blade, false);
        m.rod(c, f(0.26 * r, top + 0.268, 0), 0.029, 0x6c4023, M.stone, 6, 0.017, true);
      }
    }
  }
  function planting(m, d, green, rect, y) {
    const wet = rect === water,
      rnd = random(wet ? 37025 : 32280);
    const [x, z, a, b] = rect;
    const { ribs } = cells(rect);
    const lilies = [];
    // Reject plant centres on the crossing, service planks and wells.
    const open = (u, v, r) => {
      if (u < x + r + 0.3 || v < z + r + 0.3 || u > a - r - 0.3 || v > b - r - 0.3) return false;
      if (
        ribs.some(
          ([cx, cz, w, h]) => Math.abs(cx - u) < w / 2 + r * 0.57 && Math.abs(cz - v) < h / 2 + r * 0.57,
        )
      )
        return false;
      if (!wet) return Math.abs(v + 1) > 2.03 + r && u > -23.15 + r;
      if (u >= 192 - r || Math.abs(v - north) < 1.49 + r || Math.abs(v - south) < 1.49 + r) return false;
      if (v > north && v < south && Math.abs(u - corner) < 1.64 + r) return false;
      return (
        Math.abs(v + 23.38) > 0.52 + r && Math.min(Math.abs(u - 165.06), Math.abs(u - 188.32)) > 0.49 + r
      );
    };
    const beds = wet
      ? [163.5, 167.92, 171.38, 174.04, 179.16, 185.66, 189.43]
      : [-21.68, -16.26, -5.23, 8.96, 11.62];
    for (const u of beds)
      for (let v = z + 1.24; v < b - 1; v += 0.81 + rnd() * 0.48) {
        if (!open(u, v, 0.465) || rnd() < 0.16) continue;
        const h = (wet ? 1.08 : 0.83) * (0.68 + 0.83 * rnd());
        green.cover(p(u, v, y - 0.059), h * 1.184, 5, 1.61, rnd() < 0.44 ? 0xc2d08e : 0x97bb77);
        if (rnd() < 0.52) stems(d, u, v, y, h, rnd);
      }
    function raft(u, v, r, num) {
      for (let j = 0; j < num; j++) {
        const t = rnd() * tau,
          dist = r * Math.sqrt(rnd());
        const l = u + Math.cos(t) * dist,
          z = v + Math.sin(t) * dist * 0.818;
        const radius = 0.103 + 0.169 * rnd();
        if (
          !open(l, z, radius) ||
          lilies.some(([a, b, s]) => (a - l) ** 2 + (b - z) ** 2 < (0.84 * (s + radius)) ** 2)
        )
          continue;
        lilies.push([l, z, radius]);
        const q = p(l, z, y + 0.006 + rnd() * 0.016);
        const c = [0x608832, 0x87a94d, 0x42834a, 0x789247, 0x43815b][j % 5];
        pad(m, q, t + j, radius, c);
        if (j % 9 === 1 && (wet || l < 4.4 || l > 7.64 || z < -6.61 || z > -3.78))
          bloom(
            d,
            add(q, up, 0.091 + rnd() * 0.064),
            0.125 + rnd() * 0.045,
            j === 1 ? 0xf8acc1 : 0xfaf2e9,
            t,
          );
      }
    }
    for (let i = 0; i < 44; i++) {
      const u = x + rnd() * (a - x),
        v = z + rnd() * (b - z);
      if (open(u, v, 0.28)) raft(u, v, 0.84 + 1.94 * rnd(), 26);
    }
    if (wet) {
      for (const [u, v] of [
        [182.91, -29.5],
        [179.5, -17.45],
        [173.26, -14.32],
        [184.1, -9.9],
        [191.47, -39.52],
      ])
        raft(u, v, 1.9, 26);
      for (const v of [-29.34, -27.33, -25.84, -21.7, -18.25, -16.31, -8.82])
        stems(m, 174.23, v, waterY, 1.34, rnd);
    } else {
      for (const [u, v] of [
        [2.54, -4.3],
        [5.98, -4.72],
        [7.81, -4.76],
        [2.22, -7.28],
        [-7.53, 3.3],
        [-12.21, 3.92],
        [-17.18, 4.14],
      ])
        raft(u, v, 1.72, 32);
      for (const [u, v] of [
        [7.12, -4.81],
        [6.43, -5.99],
        [5.27, -4.64],
        [5.84, -4.21],
        [5.46, -3.76],
      ])
        bloom(m, p(u, v, y + 0.124), 0.161, 0xff9cae, v);
    }
  }
  function verge(m, d, green) {
    const rnd = random(3314);
    // A narrow row of pale-barked trees between the tank wall and
    // the gravel path. The two breakouts remain completely open.
    for (const z of [-45.28, -40.79, -36.47, -29.12, -24.25, -19.49, -9.68, -5.24, -0.93]) {
      const q = p(200.695, z, 9.92);
      const h = 8.48 + 2.65 * rnd();
      green.tree(q, h, 1, 0x95a864, 4.28 + rnd(), 0xe7e3d9);
      const foot = p(200.695, z, 9.958);
      d.disk(foot, 0.398, 0x5c4731, M.soil, 12);
      green.cover(foot, 0.493, 6, 1.021);
      for (let i = 0; i < 5; i++) {
        const a = rnd() * tau;
        const f = H.transform(q, a);
        const a0 = f(0, 2.64 + 2.01 * rnd(), 0),
          b = f(0.655 + 1.11 * rnd(), 5.64 + rnd(), 0.19);
        m.rod(a0, b, 0.067, 0xcfcfc3, M.bark, 6, 0.016);
      }
    }
    for (const v of [-44.36, -27.16, -18.16, -8.47]) {
      const a = p(200.997, v, 9.96);
      S.HanSigns.bench(d, a, frame.yaw + pi * 0.5, 2.54);
    }
    for (let i = 0; i < 11; i++) {
      green.tree(p(207.93 + 1.69 * rnd(), -46.23 + 4.17 * i, 9.86), 10.68 + 3.88 * rnd(), 2, 0x8fa675, 4.496);
    }
    // A long seat facing the pedestrian lane, as in the city photographs.
    for (const [x, z] of [
      [-21.21, -16.866],
      [-14.74, -16.866],
      [-8.27, -16.866],
      [-1.8, -16.866],
      [4.67, -16.866],
    ]) {
      S.HanSigns.bench(d, p(x, z, 9.968), frame.yaw, 5.952);
      green.tree(p(x - 3.24, z + 0.427, 9.91), 10.52 + 1.78 * rnd(), 1, 0xadb676, 5.44, 0xe2e1d1);
    }
  }

  // A separate level for each inland pool. Reject whole quads in clip
  // space, including views just outside the pool looking the other way.
  // A screen-space corner test alone would drop a close view whose
  // shoreline lies entirely outside the frame.
  const pools = [
    [pond, pondY, 0x477d70, 'pond'],
    [water, waterY, 0x4f7860, 'water'],
  ].map(([rect, y, color, id]) => {
    const [l, t, r, b] = rect;
    const corners = [p(l, t, y), p(r, t, y), p(r, b, y), p(l, b, y)];
    return { rect, y, color, id, corners, center: p((l + r) * 0.5, (t + b) * 0.5, y) };
  });
  function sheet(pool) {
    const m = H.writer();
    const {
      corners,
      color,
      rect: [x, z, a, b],
    } = pool;
    m.quad(...corners, color, M.pond, up, a - x, b - z);
    return m.finish();
  }
  function visible(pool, vp) {
    let outside = 63;
    for (const [x, y, z] of pool.corners) {
      const at = (i) => vp[i] * x + vp[i + 4] * y + vp[i + 8] * z + vp[i + 12];
      const u = at(0),
        v = at(1),
        d = at(2),
        w = at(3);
      outside &=
        (u < -w ? 1 : 0) |
        (u > w ? 2 : 0) |
        (v < -w ? 4 : 0) |
        (v > w ? 8 : 0) |
        (d < -w ? 16 : 0) |
        (d > w ? 32 : 0);
      if (!outside) return true;
    }
    return false;
  }
  function nearby(view) {
    const [x, h, z] = view.eye,
      [u, v] = frame.coord([x, z]);
    for (const pool of pools) {
      if (h - pool.y < 0.02) continue;
      const [l, t, r, b] = pool.rect;
      const distance = Math.hypot(Math.max(l - u, 0, u - r), Math.max(t - v, 0, v - b), h - pool.y);
      if (distance >= 41 || !visible(pool, view.vp)) continue;
      return { pool, gain: Math.min(1, (41 - distance) / 17) };
    }
    return null;
  }
  function draw(m, d, op, g, green) {
    for (const { rect, y, color } of pools) {
      op.slab(...rect, y, color, M.pond);
      boundary(m, d, op, rect, y);
      remnants(op, rect, y);
      planting(m, d, green, rect, y);
    }
    walks(m, d, g, op);
    verge(m, d, green);
    S.HanSigns.marker(m, p(15, 1.84, 9.91), frame.yaw - pi / 2, 14);
    S.HanSigns.marker(m, p(194, 4.4, 9.9), frame.yaw, 15);
  }
  const frames = {
    water: [199.18, -44.16, 12.17, 183.24, -24.64, 9.41],
    filter: [195.42, -33.27, 11.48, 175.31, -32.67, 10.51],
    reed: [175.73, -13.93, 11.63, 172.39, -22.42, 10.04],
    birch: [203.97, -14.96, 11.64, 199.82, -31.89, 11.34],
    pond: [8.73, 1.94, 13.16, -10.23, -4.62, 10.29],
    lily: [5.49, -3.04, 10.196, 5.942, -5.617, 9.584],
  };
  function lens(code) {
    const pair = frames[code];
    if (!Array.isArray(pair)) return null;
    const shot = { eye: p(...pair.slice(0, 3)), target: p(...pair.slice(3)) };
    if (code === 'lily') shot.portrait = { eye: p(5.616, -3.062, 10.217), target: p(5.864, -4.522, 9.618) };
    return shot;
  }
  S.HanWetland = Object.freeze({ pond, water, pondY, waterY, cells, sheet, nearby, draw, lens });
})(globalThis.HWMStudio);
