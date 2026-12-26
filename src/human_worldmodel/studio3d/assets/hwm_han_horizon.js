/* Bridges visible from the two islands. The plan, inclined stays, lamps
 * and moving vehicles all use stations along one curved deck per crossing.
 * The local walkable bridges retain their separate level-aware geometry. */
(function (S) {
  'use strict';
  const H = S.HanGeo,
    P = S.HanParks;
  const { frame, at, pi, along, M, ribbon } = H;
  const cache = new WeakMap();
  const sides = [-1, 1];
  const nearby = new Set(['worldcup', 'seongsan', 'seogang', 'banpo']);
  const concrete = 0xb0aea2,
    pale = 0xebe4d0;
  // Height over the river, edge girder colour, typical pier spacing and
  // optional deck width. Low water and railway envelopes need special widths.
  const decks = {
    gayang: [14, 0x9cadb6, 76],
    worldcup: [15.7, 0xadb2b4, 53],
    seongsan: [18.8, 0xae3926, 43],
    yanghwa: [10.1, 0x338678, 62],
    dangsan: [16.8, 0x328175, 51],
    seogang: [16.2, 0x728c7d, 60],
    mapo: [13.7, 0x698892, 59],
    wonhyo: [10.72, 0xc4b192, 80],
    rail: [12.9, 0x2e766d, 62],
    hangang: [12.4, 0x5a8b7e, 62, 39],
    banpo: [15.6, 0x879ea6, 31, 25],
    jamsu: [4.7, 0x887f71, 31, 16],
    hannam: [14.2, 0x89a18d, 57],
    dongho: [15.2, 0x6197ac, 61],
  };
  // Do not draw the clipped city carriageways a second time through a
  // finished deck. Ramps and approaches outside the crossings remain.
  const parts = new Set([
    333733073, 979458274, 37928544, 37928547, 867638577, 153042830, 918089256, 910747602, 910747603,
  ]);
  function replaced(g, id) {
    return !g.nodeul && parts.has(id);
  }
  const landscape = new WeakMap();
  function convert(g, [x, z]) {
    const {
      origin: [lat, lon],
      units: [u, v],
    } = S.HanSpans;
    const { origin, units } = g.data;
    return [(lon - origin[1] + x / u) * units[0], (origin[0] - lat + z / v) * units[1]];
  }

  function land(g) {
    if (landscape.has(g)) return landscape.get(g);
    const islands = Object.values(S.HanSpans.bamseom).map((row) =>
      P.polygon(P.pairs(row)).map((q) => convert(g, q)),
    );
    // The legacy extract stores islets in either the city window or
    // the simplified far layer. Match all four bounds within its 6 m tolerance.
    const boxes = islands.map(H.bounds);
    function keep(line) {
      const bounds = H.bounds(line);
      return !boxes.some((box) => box.every((v, i) => Math.abs(v - bounds[i]) < 7));
    }
    const banks = g.banks.filter(keep);
    const far = g.data.far.map((row) => P.pairs(row, 1)).filter(keep);
    const result = { islands, banks, far };
    landscape.set(g, result);
    return result;
  }
  const isletY = 2.37;
  function wetlands(m, g) {
    for (const ring of land(g).islands) {
      m.sheet(ring, isletY, 0x748052, M.grass);
      const edge = ring.concat([ring[0]]).map((q) => at(q, isletY));
      const sign = H.area(ring) > 0 ? -1 : 1;
      const lip = ribbon(edge, 0, sign * 3.3, -1.74).map((a) => a[0]);
      const toe = ribbon(edge, 0, sign * 5.4, -2.67).map((a) => a[0]);
      for (let i = 1; i < edge.length; i++) {
        const j = i - 1;
        m.quad(edge[i], edge[j], lip[j], lip[i], 0x959357, M.grass, H.up);
        m.quad(lip[i], lip[j], toe[j], toe[i], 0xcbb585, M.gravel, H.up);
      }
    }
  }
  function groves(g, emit) {
    const rng = H.random(6861);
    const bridge = data(g).get('seogang');
    const a = bridge.p(720),
      b = bridge.p(1140);
    const start = [a[0], a[2]],
      end = [b[0], b[2]];
    // Draw both sites from the same metric grid. Willow-height canopy
    // gives way to low scrub under the deck and near the outer mudflats.
    for (const row of Object.values(S.HanSpans.bamseom)) {
      const pts = P.polygon(P.pairs(row));
      const [x, z, right, bottom] = H.bounds(pts);
      for (let i = x; i < right; i += 8.6)
        for (let j = z; j < bottom; j += 8.6) {
          const q = [i + 8.6 * rng(), j + 8.6 * rng()];
          if (!P.inside(q, pts)) continue;
          const [u, v] = convert(g, q);
          const under = P.edgePoint([u, v], start, end).d < bridge.w / 2 + 4;
          let dist = 24;
          for (let k = 0, l = pts.length - 1; k < pts.length; l = k++) {
            const [x, z] = pts[k],
              [y, w] = pts[l];
            if (
              q[0] < Math.min(x, y) - dist ||
              q[0] > Math.max(x, y) + dist ||
              q[1] < Math.min(z, w) - dist ||
              q[1] > Math.max(z, w) + dist
            )
              continue;
            dist = Math.min(dist, P.edgePoint(q, pts[k], pts[l]).d);
          }
          const shade = 0.91 + 0.095 * Math.sin(i * 0.042) + 0.087 * Math.cos(j * 0.052);
          const tall = dist > 7 && !under;
          const h = (tall ? 7.7 + rng() * 9.2 : 1.8 + 3.1 * rng()) * shade;
          const tint = H.mult(
            tall ? (rng() > 0.46 ? 0x7d934f : 0x557e57) : 0xb3aa67,
            shade * (0.84 + 0.3 * rng()),
          );
          emit(u, isletY, v, Math.max(7.9, h * 1.35), h, tint, rng() > 0.5 ? 3 : 0);
        }
    }
  }
  function data(g) {
    if (cache.has(g)) return cache.get(g);
    const { bridges } = S.HanSpans;
    const keys = g.nodeul
      ? ['seongsan', 'yanghwa', 'dangsan', 'seogang', 'mapo', 'banpo', 'jamsu', 'hannam', 'dongho']
      : ['gayang', 'worldcup', 'seongsan', 'seogang', 'mapo', 'wonhyo', 'rail', 'hangang'];
    const rows = new Map();
    for (const key of keys) {
      const {
        id,
        axis,
        channel: [start, end],
        width,
      } = bridges[key];
      const [h, color, pitch, w = width] = decks[key];
      const points = P.pairs(axis).map((q) => at(convert(g, q), h));
      const len = H.length(points);
      const sample = (d) => {
        let s = d;
        for (let j = 1; j < points.length; j++) {
          const a = points[j - 1],
            b = points[j],
            l = P.gap(a, b);
          if (s <= l || j === points.length - 1) {
            const [x, , z] = P.mix(a, b, s / l);
            return frame(x, z, Math.atan2(b[2] - a[2], b[0] - a[0]));
          }
          s -= l;
        }
      };
      const p = (d, z = 0, y = h) => sample(d).point(0, z, y);
      const detail = nearby.has(key) && (g.nodeul ? key === 'banpo' || key === 'seogang' : true);
      rows.set(key, { key, id, points, h, w, pitch, color, start, end, len, p, sample, detail });
    }
    cache.set(g, rows);
    return rows;
  }

  // Square shaft, flared capital and cap beam. Short spans in the haze
  // use one pier across both lanes. Banpo straddles a lower roadway.
  function pier(m, b, d, wide = false, red = false) {
    const { key, h, w, detail } = b;
    const { point: p, yaw } = b.sample(d);
    const half = key === 'banpo';
    const top = red ? h - 10.25 : h - 1.78;
    const depth = wide ? 12.5 : red ? 8.4 : half ? 2.46 : 4.5;
    const width = wide ? 19 : half ? 2.6 : w * (red ? 0.78 : 0.68);
    for (const i of half ? sides : [0]) {
      const bias = i * w * 0.406;
      m.box(p(0, bias, -0.51), depth, top + 0.64, width, concrete, detail ? M.flood : M.stone, yaw);
      if (!detail) continue;
      m.box(p(0, bias, -0.19), depth + 2.3, 1.54, width + 1.64, 0x9a8c76, M.stone, yaw);
      m.box(p(0, bias, top - 1.6), depth + 1, 1.66, width + 1.7, 0x97978f, M.flood, yaw);
    }
    if (!detail) return;
    m.box(p(0, 0, top - 1.06), depth + 2.15, 1.18, w * 0.966, 0xb6b4aa, M.flood, yaw);
    if (half && d > 190 && d < 1143) {
      // Tie the two columns together directly under the low road deck.
      m.box(p(0, 0, 2.18), 3.89, 1.34, 22.6, 0xbcae94, M.flood, yaw);
    }
    if (wide) {
      for (const i of sides) {
        m.rod(p(0, i * 7, -0.35), p(0, i * 7, 2.2), 9.5, 0x9b8976, M.stone, 12, 9.5, true);
        m.beam(p(0, i * 7, top - 7.2), p(0, i * 13, top - 0.92), 9, 2.35, 0xc4c4c1);
      }
    }
  }

  function approach(m, b, from, to, spacing = b.pitch) {
    const count = Math.max(1, Math.round((to - from) / spacing));
    for (let i = 1; i < count; i++) pier(m, b, from + ((to - from) * i) / count);
  }

  function lamps(m, b) {
    const { p, h, w } = b;
    for (let d = 13; d < b.len - 6; d += 38) {
      const z = (w / 2 - 1.2) * (b.key === 'banpo' ? -1 : 1);
      const tint = 0x787e7d;
      m.beam(p(d, z), p(d, z, h + 8.1), 0.175, 0.175, tint, M.steel, false);
      m.beam(p(d, z, h + 8), p(d, z * 0.84, h + 8.71), 0.17, 0.15, tint, M.steel, false);
      m.box(p(d, z * 0.84, h + 8.52), 0.64, 0.33, 1.38, 0xffdc96, M.bulb, b.sample(d).yaw);
    }
  }
  function seongsan(m, b) {
    const { start, end, p, w, h, detail } = b;
    const red = 0xc44930,
      shadow = 0x962e22;
    const n = 10,
      a = start - 20,
      step = (end - start + 40) / n,
      last = a + n * step;
    approach(m, b, 0, a);
    approach(m, b, last, b.len);
    for (let i = 0; i <= n; i++) pier(m, b, a + i * step, false, true);
    // The crescent falls *below* the roadway near the piers. A thin
    // second arch stands proud of the inner railing on the other side.
    const count = detail ? 20 : 10;
    for (let i = 0; i < n; i++)
      for (const side of sides) {
        const z = (w / 2 + 0.48) * side;
        const d = (j) => a + step * (i + j / count);
        const arch = (j, inner = false) => {
          const t = (2 * j) / count - 1;
          const y = h + (inner ? 3.6 : 1.35) - (inner ? 6.5 : 11.1) * t * t;
          return p(d(j), z - (inner ? 2.7 * side : 0), y);
        };
        const deck = (j) => p(d(j), z, h - 0.49);
        for (let k = 1; k <= count; k++) {
          const l = arch(k - 1),
            r = arch(k);
          m.beam(l, r, 1.18, 2.35, red, M.flood, false);
          if (!detail) continue;
          const a = arch(k - 1, true),
            c = arch(k, true);
          m.beam(a, c, 0.93, 1.15, 0xa6aaa4, M.steel, false);
          if (k > 2 && k <= count - 2)
            m.beam(c, p(d(k), z - 2.7 * side, h - 0.1), 0.25, 0.26, 0x797d79, M.steel, false);
          if (Math.abs(l[1] - h + 0.49) > 1.3) {
            m.beam(l, deck(k - 1), 0.42, 0.49, shadow, M.steel, false);
            m.beam(k % 2 ? deck(k - 1) : l, k % 2 ? r : deck(k), 0.43, 0.5, red, M.steel, false);
          }
        }
        m.beam(deck(0), deck(count), 1, 1.11, red, M.flood);
        m.beam(p(d(0), 0, h - 9.62), arch(0), 1.32, 1.54, shadow, M.steel, false);
      }
  }

  function tower(b) {
    const d = b.start + 0.418 * (b.end - b.start);
    const top = 100,
      tilt = 1 / Math.tan((78 * pi) / 180);
    const axis = (y) => d - (y - b.h) * tilt;
    const stays = [];
    for (const side of sides)
      for (let k = 0; k < 11; k++) {
        const y = 48.2 + 4.76 * k;
        const span = side < 0 ? 50 + 9.25 * k : 45 + 16.85 * k;
        stays.push([b.p(axis(y) + side * 2.45, 0, y), b.p(d + side * span, 0, b.h + 0.68)]);
      }
    return { d, axis, top, stays };
  }

  function worldcup(m, b) {
    const { p, h } = b;
    const { d, axis, top, stays } = tower(b);
    const south = d - 151,
      north = d + 225;
    pier(m, b, d, true);
    for (const a of [south, north]) pier(m, b, a);
    approach(m, b, 0, south);
    approach(m, b, north, b.len);
    // Chamfered, tapered single mast leaning south. Stays are fixed
    // to the median along the curve, not to the ends of a straight chord.
    const face = (y, w, z) => {
      const f = b.sample(axis(y));
      return [
        [-1, -0.6],
        [-0.68, -1],
        [0.68, -1],
        [1, -0.6],
        [1, 0.6],
        [0.68, 1],
        [-0.68, 1],
        [-1, 0.6],
      ].map(([u, v]) => f.point(u * w, v * z, y));
    };
    const foot = face(h - 1.1, 5.78, 2.83),
      neck = face(47, 4.33, 1.8),
      head = face(top, 3.41, 1.36);
    for (const [lo, hi] of [
      [foot, neck],
      [neck, head],
    ]) {
      for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8;
        m.quad(
          lo[i],
          hi[i],
          hi[j],
          lo[j],
          i % 4 === 3 ? 0x8e9aa5 : i % 4 === 1 ? 0xe5ded1 : 0xcac9c5,
          M.flood,
        );
      }
    }
    m.box(p(axis(top), 0, top - 0.16), 6.65, 0.28, 2.45, 0xd6c9b4, M.steel, b.sample(d).yaw);
    for (const [a, c] of stays) {
      m.rod(a, c, 0.226, 0xdadaa8, M.flood, 5);
      m.beam(c, P.mix(c, a, 0.037), 0.66, 0.6, 0xd5d5c9, M.steel);
    }
    for (const side of sides) {
      const peak = p(axis(top) + side * 2.72, 0, top);
      m.box(peak, 0.61, 0.88, 0.55, 0xff4c33, M.bulb);
      m.beam(
        p(axis(top) + side * 3.16, 0, top - 0.1),
        p(d + side * 5.51, 0, h),
        0.36,
        0.37,
        0xffc784,
        M.glow,
      );
    }
  }

  function seogang(m, b) {
    const { p, w, h } = b;
    const left = 840,
      right = left + 150;
    approach(m, b, 0, left);
    approach(m, b, right, b.len);
    const rib = (k, side) => {
      const t = k / 24,
        y = 31.5 * 4 * t * (1 - t);
      return p(left + 150 * t, side * (w * 0.49 - y * 0.348), h + y);
    };
    const red = 0xcf4927;
    for (const s of [left, right]) pier(m, b, s);
    for (let i = 1; i <= 24; i++) {
      for (const s of sides) {
        const q = rib(i, s);
        m.beam(rib(i - 1, s), q, 1.52, 1.81, red, M.flood, false);
        if (i > 1 && i < 23)
          for (const dir of sides)
            m.rod(q, p(left + 6.25 * (i + dir * 1.9), s * w * 0.476, h), 0.159, 0xa9abb0, M.steel, 4);
      }
      if (i > 3 && i < 21 && i % 2 === 0) m.beam(rib(i, -1), rib(i, 1), 1.11, 1.4, red, M.steel);
    }
  }
  function deck(m, b, traffic) {
    const { key, points, h, w, color, detail } = b;
    const rail = key === 'rail' || key === 'dangsan';
    const low = key === 'jamsu';
    if (key === 'rail') {
      for (const s of [-0.43, -0.06, 0.22, 0.43]) {
        const x = w * s;
        m.strip(points, 10, 0x606769, M.track, 0, x, 1.89, color);
        for (const v of [-4.35, 4.35]) m.strip(points, 0.69, 0x95b3ad, M.steel, 6.8, x + v, 0.91, color);
        along(points, 15, (p, yaw) => {
          const f = frame(p[0], p[2], yaw);
          for (const z of [-4.35, 4.35]) m.box(f.point(0, x + z, h), 0.68, 6.72, 0.75, color, M.steel, yaw);
        });
      }
    } else {
      m.strip(points, w, rail ? 0x66696a : 0x696d70, rail ? M.track : M.road, 0, 0, low ? 1.25 : 1.83, color);
    }
    if (!rail) {
      for (const i of sides) {
        const bias = (w / 2 - 0.26) * i;
        m.strip(points, 0.49, 0xe3dfd2, M.steel, 0.81, bias, 0.82, 0xa6a59a);
        if (!detail) continue;
        m.strip(points, 0.205, pale, M.paint, 0.055, bias - 1.45 * i);
        if (key !== 'seongsan') {
          const edge = ribbon(points, 0, bias + 0.37 * i, -0.52).map((q) => q[0]);
          const tint = key === 'banpo' ? 0x83b4cd : 0xe3cc9c;
          for (let j = 1; j < edge.length; j++)
            m.beam(edge[j - 1], edge[j], 0.28, 0.69, tint, M.flood, false);
        }
      }
      if (!low) m.strip(points, 0.69, 0xd5d1c3, M.stone, 0.93, 0, 0.99);
    }
    if (detail) {
      lamps(m, b);
      for (const i of sides) {
        const lane = ribbon(points, 0, i * w * 0.245).map((a) => a[0]);
        traffic.push({
          points: lane,
          kind: 'road',
          speed: i * (key === 'seogang' ? 12.4 : 16.9),
          width: w * 0.415,
          lanes: 2,
        });
      }
    }
  }

  function draw(m, g, traffic) {
    for (const b of data(g).values()) {
      deck(m, b, traffic);
      if (b.key === 'worldcup') worldcup(m, b);
      else if (b.key === 'seongsan') seongsan(m, b);
      else if (b.key === 'seogang') seogang(m, b);
      else if (b.key !== 'jamsu') approach(m, b, 0, b.len);
      if (b.key !== 'jamsu') for (const d of [1.6, b.len - 1.6]) pier(m, b, d);
    }
  }
  S.HanHorizon = Object.freeze({ data, replaced, draw, tower, land, wetlands, groves });
})(globalThis.HWMStudio);
