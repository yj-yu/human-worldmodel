/* Riverbanks, the surrounding streets and the distant surface of Seoul.
 * Only the distant relief uses the regional, downsampled DSM. */
(function (S) {
  'use strict';
  const H = S.HanGeo,
    { M, add, up, at, random, unit, cross, sub, frame, along, ribbon } = H;
  const { clamp, inside, pairs, polygon } = S.HanParks;
  const bank = S.HanDistrict.bank;
  function relief(g) {
    const { points: p, w, h } = S.HanMetro.surface(g);
    const m = H.writer();
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i;
        const dx = sub(p[k + (i < w - 1 ? 1 : 0)], p[k - (i ? 1 : 0)]);
        const dz = sub(p[k + (j < h - 1 ? w : 0)], p[k - (j ? w : 0)]);
        const n = unit(cross(dz, dx)),
          tone = clamp((p[k][1] - 54) / 85);
        const c = [0.408 - 0.23 * tone, 0.47 - 0.19 * tone, 0.444 - 0.259 * tone];
        m.vertex(p[k], n, c, M.ridge);
        if (i && j) {
          m.tri(k - w - 1, k - 1, k);
          m.tri(k, k - w, k - w - 1);
        }
      }
    return m.finish();
  }
  function tower(m, g) {
    const [lat, lon] = g.data.origin,
      [east, south] = g.data.units;
    // N Seoul Tower, approximate skyline proxy on Namsan.
    const x = (126.98823 - lon) * east,
      z = (lat - 37.55117) * south;
    m.rod([x, 116, z], [x, 377, z], 12.7, 0xdacbc1, 0, 10, 6);
    m.rod([x, 365, z], [x, 385, z], 17, 0x77858c, M.glass, 14, 19, true);
    m.rod([x, 385, z], [x, 397, z], 17, 0xe2dbcf, 0, 12);
    m.rod([x, 397, z], [x, 464, z], 4, 0xa74938, 0, 8, 1.8);
    m.rod([x, 464, z], [x, 469, z], 2.2, 0xff6640, M.bulb, 6);
    if (!g.nodeul) return;
    const plot = frame(-1693, -361, -0.67);
    const p = plot.point;
    // The landmark's broad gold curtain wall tapers above the podium.
    m.block(g.way(64989671), bank, 17, 0x9b8566, M.city);
    let before;
    for (let i = 0; i <= 16; i++) {
      const a = i / 16,
        y = bank + 17 + a * 232;
      const u = 30 - 4 * a,
        v = 12 + 13 * (1 - a) ** 3;
      const next = [p(-u, -v, y), p(u, -v, y), p(u, v, y), p(-u, v, y)];
      if (i)
        for (let k = 0; k < 4; k++) {
          const j = (k + 1) % 4;
          m.quad(
            before[j],
            before[k],
            next[k],
            next[j],
            k % 2 ? 0xc19552 : 0xe3b965,
            M.spire,
            null,
            8,
            4,
            0,
            i * 4,
          );
        }
      before = next;
    }
    m.box(p(0, 0, bank + 249), 51, 2, 24, 0xcaae72, M.roof, -0.67);
  }
  function context(g) {
    const m = H.writer(),
      rnd = random(g.nodeul ? 421 : 715);

    const { banks, far } = S.HanHorizon.land(g);
    for (const ring of far) m.sheet(ring, bank - 0.27, 0x8f9886, M.urban);
    S.HanHorizon.wetlands(m, g);
    for (const ring of banks) {
      m.sheet(ring, bank, 0x99a48a, M.urban);
      m.walls(ring, -0.7, bank + 0.7, 0xa39a83, M.riverwall);
      const edge = ring.concat([ring[0]]).map((q) => at(q, bank));
      m.strip(edge, 1.5, 0xc7bca5, M.stone, 0.055, -0.68);
    }
    const naru = g.nodeul ? S.HanNaru : null;
    naru?.terrace(m);
    S.HanDistrict.ground(m, g);
    for (const [, ...coords] of g.data.rails) {
      const q = pairs(coords, 1).map((p) => at(p, bank + 0.203));
      m.strip(q, 3.2, 0x7d746e, M.track);
    }
    for (const [id, w, ...coords] of g.data.roads) {
      if (S.HanHorizon.replaced(g, id) || S.HanTransit.replaces(g, id)) continue;
      // The marked crossing at the north end of Yanghwa Bridge is at
      // sidewalk grade, on the same layer as the ref. 77 on-ramp.
      const height = w > 0 ? bank + 0.19 : id === 1029208354 ? 10.1 : 10.75;
      const line = pairs(coords, 1).map((p) => at(p, height));
      const q = naru ? naru.road(id, line) : line;
      const width = Math.abs(w);
      if (w > 0) m.strip(q, width + (width < 8 ? 2.46 : 4), 0xabaa9f, M.stone, -0.026);
      m.strip(q, width, width < 8 ? 0x818181 : 0x6c7071, width < 8 ? M.stone : M.road, 0, 0, w < 0 ? 1.7 : 0);
      if (w < 0)
        along(
          q,
          34,
          (p, yaw) => {
            if (naru) naru.support(id, p, yaw, width, m);
            else m.box([p[0], -0.3, p[2]], 2.4, 9.6, width * 0.45, 0xb8b5a8, 0, yaw);
          },
          15,
        );
    }
    const palette = [0xbfc4c6, 0xc5c1b4, 0xe2dac9, 0xd7d1ca, 0xd3c8b5, 0xe0ddd7, 0xc3c7bd, 0xd4cabd];
    for (const [id, value, ...coords] of g.data.city) {
      const pts = pairs(coords, 1);
      // The three-storey former café straddles the upper sidewalk
      // beside the lift. Its lower storeys cannot fill that footway.
      if (g.nodeul && id === 1103628060) continue;
      const base = bank + (naru?.lift(...pts[0]) || 0);
      const area = Math.abs(H.area(pts));
      const height = value
        ? Math.abs(value)
        : area < 143
          ? 5 + (id % 3) * 3
          : area > 510
            ? 11 + (id % 4) * 3
            : 8 + (id % 4) * 3;
      const tone = palette[Math.floor(rnd() * palette.length)];
      const modern = height >= 120 && id % 3 !== 0,
        brick = height < 19 && id % 4 === 2;
      const h = modern ? 0x9eafba : brick ? 0xbb8469 : tone;
      const mat = modern ? M.glass : height >= 27 ? M.city : M.masonry;
      m.block(
        pts,
        base,
        height,
        h,
        mat,
        rnd() > 0.7 ? 0x71a59a : id % 3 ? 0xaaa9a0 : 0x858787,
        M.roof,
        id % 127,
      );
      if (height > 48 && id % 4 === 2) {
        m.walls(pts, base + height, 0.86, 0xe1dfd7, M.stone);
      }
      if (height > 22) {
        const [a, b, c, d] = H.bounds(pts);
        m.box(
          [(a + c) / 2, height + base, (b + d) / 2],
          Math.min(9, (c - a) * 0.37),
          3.1,
          Math.min(8, (d - b) * 0.33),
          0xb0aba0,
          0,
          0,
          0x96948c,
        );
      }
    }
    tower(m, g);
    S.HanDistrict.skyline(m, g);
    return m.finish();
  }
  // Model the raised edge behind the rehearsal hall. Use the same
  // height for the mesh, trunks and the non-navigable timber boards.
  const eastPlaza = [
    [-74, -61],
    [-8, -168],
    [23, -153],
    [34, -132],
    [34, -116],
    [-6, -33],
    [-42, -17],
    [-63, -26],
  ];
  const grade = (t) => {
    t = clamp(t);
    return t * t * (3 - 2 * t);
  };
  function forestLevel(u, v) {
    const west = grade((u - 153) / 22);
    // The south bank narrows towards the helipad. End the slope
    // several metres inland of the waterside loop along that reach.
    const bank = 75 - Math.max(0, u - 190) * 0.126;
    const edge = grade((bank - Math.abs(v)) / 31);
    const east = grade((325 - u) / 122);
    const rough = grade((u - 190) / 59);
    const dip = 0.33 * Math.sin(0.13 * u + 0.09 * v) + 0.41 * Math.cos(0.17 * v - 0.031 * u);
    return 5.223 + west * edge * east * (6.99 + rough * dip);
  }
  function woodland(m) {
    const p = S.HanParks.nodeulFrame.point;
    const at = (u, v) => p(u, v, forestLevel(u, v));
    for (let u = 153; u < 325; u += 2.5)
      for (let v = -75; v < 75; v += 2.5) {
        const a = at(u, v),
          b = at(u, v + 2.5),
          c = at(u + 2.5, v + 2.5),
          d = at(u + 2.5, v);
        if (Math.max(a[1], b[1], c[1], d[1]) < 5.23) continue;
        m.quad(a, b, c, d, 0x737c46, M.grass);
      }
  }
  // A shallow riprap toe and a separate coping cap preserve the mapped
  // outline. For surface heights use the authored park level, never the DSM.
  function soil(g) {
    return g.ground - (g.nodeul ? 0 : 0.21);
  }
  function terrain(m, g) {
    const { outline } = g,
      y = soil(g);
    const coast = H.area(outline) > 0 ? outline : outline.slice().reverse();
    const loop = [...coast, coast[0]].map((q) => at(q, y));
    const sheet = g.nodeul ? m.sheet : (...args) => S.HanGarden.surface(m, ...args);
    sheet(coast, y, g.nodeul ? 0x9ca95e : 0x8ba05a, M.grass);
    m.walls(coast, -0.35, y + 0.35, 0x83786c, M.riverwall);
    S.HanShore.bank(m, g);
    m.strip(loop, 1.2, 0xbbb3a1, M.stone, 0.06, 0.26, 0.45);
    const fill = (ids, c, mat, height) => {
      for (const id of ids) sheet(g.way(id), y + height, c, mat);
    };
    // Canopy shade comes from the tree-light map. Keep its planting
    // boundary close to the lawn colour at eye height.
    fill(g.wood, g.nodeul ? 0x97a55a : 0x879d58, M.grass, 0.023);
    fill(g.lawns, 0xa8ba61, M.grass, 0.03);
    if (g.nodeul) {
      fill([1279933075], 0xa6a29b, M.road, 0.042);
      woodland(m);
      m.block(eastPlaza, y, 12.398 - y, 0x997e64, M.brick, 0xb6ab98, M.walk);
      // The eastern car park belongs on the road-level terrace.
      fill([1279933074], 0x837f76, M.road, 12.423 - y);
      fill([989393033], 0xa5a68c, M.stone, 0.04);
      const a = [197, y + 0.075, 14];
      m.disk(a, 11, 0x878b79, M.stone, 32);
      for (const x of [-3, 3]) m.box(add(a, [x, 0.04, 0]), 1.7, 0.05, 10, 0xe4ded1, M.paint);
      m.box(add(a, up, 0.04), 7, 0.06, 1.6, 0xede1b2, M.paint);
    } else {
      fill([892361577, 892361578], 0x89817a, M.road, 0.042);
      const wharf = polygon(g.way(892591669));
      m.block(wharf, 0.7, 1.2, 0x8b999b, 0, 0xb5a994, M.wood);
      m.block(g.way(892361588), 1.9, 4.1, 0x708390, M.glass, 0xc7beb3);
    }
  }
  function rail(m, points, h = 1.04, shade = 0x6d655b, step = 2.85, rails = 2) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i];
      for (let j = 1; j <= rails; j++) {
        const high = (h * j) / rails;
        m.beam(
          add(a, up, high),
          add(b, up, high),
          j === rails ? 0.092 : 0.045,
          j === rails ? 0.071 : 0.048,
          shade,
          M.steel,
          false,
        );
      }
    }
    along(points, step, (p) => m.box(p, 0.074, h, 0.074, shade, M.steel), 0);
  }
  // Keep handrails outside of junctions even at right-angle turns.
  function shorten(points, start = 0, end = 0) {
    const arr = points.slice();
    function trim(d) {
      while (d > 0 && arr.length > 1) {
        const len = S.HanParks.gap(arr[0], arr[1]);
        if (d < len) {
          arr[0] = S.HanParks.mix(arr[0], arr[1], d / len);
          return;
        }
        d -= len;
        arr.shift();
      }
    }
    trim(start);
    arr.reverse();
    trim(end);
    return arr.reverse();
  }
  // The light edge on the lower side of each tread is flush with the
  // walking surface. Keep the same surface at all levels of detail.
  function treads(m, points, width, wood = false, landingWidth = width - 0.056) {
    for (let j = 1; j < points.length; j++) {
      const a = points[j - 1],
        b = points[j];
      const flight = S.HanSteps.flight(a, b, wood ? 0.12 : undefined);
      if (!flight) {
        const span = Math.hypot(b[0] - a[0], b[2] - a[2]);
        if (!wood && span > 0.06) {
          const centre = S.HanParks.mix(a, b, 0.5);
          centre[1] += 0.081;
          m.box(
            centre,
            span - 0.002,
            0.042,
            landingWidth,
            0xcabfae,
            M.stone,
            Math.atan2(b[2] - a[2], b[0] - a[0]),
          );
        }
        continue;
      }
      const { n, depth, centre, top, unit } = flight;
      const angle = Math.atan2(unit[2], unit[0]);
      for (let i = 0; i < n; i++) {
        const p = centre(i),
          y = top(i);
        p[1] = y - 0.219;
        const c = wood ? 0x9c7754 : i % 6 === 0 ? 0xc6bdad : 0xd6cbbb;
        m.box(
          p,
          depth + 0.001,
          0.219,
          width - 0.056,
          wood ? 0x735337 : 0x958d7e,
          wood ? M.millwork : M.stone,
          angle,
          c,
        );
        if (wood) continue;
        // Twin anti-slip strips stop short of the kerbs.
        for (const d of [0.024, 0.047]) {
          const s = add(p, unit, d - depth / 2);
          s[1] = y + 0.0006;
          m.box(
            s,
            0.011,
            0.0014,
            width - 0.174,
            i === 0 || i === n - 1 ? 0xdcb360 : 0x877e73,
            M.steel,
            angle,
          );
        }
      }
    }
  }
  function paths(m, g) {
    const colors = {
      park: 0xcdad87,
      bank: 0xcab69a,
      rim: 0xc6bbab,
      square: 0xc6bda7,
      ramp: 0xb6ab9b,
      walk: g.nodeul ? 0xddcfb5 : 0xc8ab8b,
    };
    for (const t of g.tracks) {
      const { kind, width: w } = t;
      // The last chord continues at grade across Forest Rooftop.
      const p = t.id === 816969707 ? t.points.slice(0, 2) : t.points;
      // A court uses a continuous floor across both sides of its path.
      if (['arch', 'lookout', 'access', 'sidewalk', 'court', 'crossing', 'interior'].includes(kind)) continue;
      const steps = kind === 'stairs',
        tree = kind === 'deck' || kind === 'timber',
        high = tree || kind === 'ramp';
      const y = steps ? 0.081 : 0.125;
      // At the Noryangjin junction the rising path reaches the side
      // of the top landing. Leave its outer bevel flush with the ramp.
      if (steps) treads(m, p, w, false, t.id === 630100248 ? 1.96 : undefined);
      const r = m.strip(
        p,
        w,
        tree ? 0xa57850 : colors[kind] || 0xc9b69f,
        tree ? M.deck : steps ? M.stone : M.walk,
        y,
        0,
        high || steps ? 0.41 : ['bank', 'park'].includes(kind) ? 0.359 : g.nodeul ? 0.13 : 0.35,
        0xa39a8b,
      );
      if (p[0] !== p.at(-1))
        for (const i of [0, p.length - 1])
          m.disk(
            add(p[i], up, y - 0.005),
            w * 0.5,
            tree ? 0xa57850 : colors[kind] || 0xc9b69f,
            tree ? M.wood : M.walk,
            12,
          );
      for (const j of [0, 1]) {
        const side = r.map((s) => s[j]);
        if (high || steps) {
          const margin = t.id === 1279933079 ? 3.47 : t.id === 1185468007 ? 2.4 : 3.37;
          // Set back the upper walkway rail to the inner stair jamb.
          const start = t.id === 816969706 && j === 1 ? 5.26 : margin;
          // Keep the cross aisle open on the book landing. Only the
          // flight up from the plaza needs a rail at the T junction.
          const span =
            t.id === 'book-landing' ? shorten(side.slice(2), 0, 8.01) : shorten(side, start, margin);
          if (span.length > 1) rail(m, span, 1.08, 0x655445, 3.15, 3);
          if (kind === 'ramp')
            along(
              side,
              7,
              (p) =>
                m.box([p[0], g.ground, p[2]], 0.44, Math.max(0.02, p[1] - g.ground - 0.24), 0.44, 0xa49480),
              2,
            );
        } else m.strip(side, 0.15, 0xafa294, M.stone, 0.02);
      }
    }
  }
  function shoreTrees(g, emit, urban) {
    const random = H.random(173),
      clear = S.HanDistrict.planting(g, emit);
    if (urban) S.HanMetro.greenery(g, clear, urban);
    for (const ring of S.HanHorizon.land(g).banks) {
      if (ring.length < 16) continue;
      const edge = ring.concat([ring[0]]).map((q) => at(q, bank));
      for (let row = 0; row < 4; row++) {
        const line = ribbon(edge, 0, -14 - 14 * row).map((s) => s[0]);
        along(
          line,
          10.1 + row,
          (p) => {
            if (Math.abs(p[0]) > 2190 || Math.abs(p[2]) > 1715 || random() < 0.18) return;
            const x = p[0] + (random() - 0.5) * 8,
              z = p[2] + (random() - 0.5) * 8;
            if (inside([x, z], ring) && clear([x, z])) emit(x, bank, z, 6.4 + 10 * random());
          },
          row * 2,
        );
      }
    }
  }
  S.HanCity = Object.freeze({
    eastPlaza,
    forestLevel,
    soil,
    relief,
    context,
    terrain,
    rail,
    shorten,
    paths,
    treads,
    shoreTrees,
  });
})(globalThis.HWMStudio);
