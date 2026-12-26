/* The far bank uses separate roads and landmarks from the routing graph.
 * All coordinates in this layer are local metres, including the secondary
 * crossings and the filtered silhouettes outside the local city rectangle. */
(function (S) {
  'use strict';
  const H = S.HanGeo,
    P = S.HanParks;
  const { frame, along, at, add, up, random, M, bounds, ribbon, pi } = H;
  const { pairs, inside, gap } = P;
  const bank = 4.85;
  const decoded = new WeakMap();
  function data(g) {
    if (decoded.has(g)) return decoded.get(g);
    const district = g.data.district;
    const shapes = (rows) => rows.map(([id, code, ...rest]) => ({ id, code, line: pairs(rest, 1) }));
    const fields = shapes(district.grounds),
      ways = shapes(district.paths);
    if (!g.nodeul) fields.push({ id: 299177417, code: 1, line: g.way(299177417) });
    const towers = shapes(district.skyline),
      docks = district.jetties.map(([, ...points]) => pairs(points, 1));
    const crossing = (id) => pairs(district.crossings[id], 1);
    const subway = g.nodeul ? crossing(65370644) : [...crossing(261477607), ...crossing(183520272).slice(1)];
    const result = { fields, ways, docks, towers, subway, crossing };
    decoded.set(g, result);
    return result;
  }
  const sport = [0, 0x8dad6f, 0x9aba67, 0x66814c, 0xad8067, 0x5e9656, 0x448986, 0xc27958, 0x729257, 0x71c7cd];
  function rectangle(points) {
    // Project the field into a frame fixed to its longest side.
    let yaw = 0,
      len = 0;
    for (let i = 0; i < points.length; i++) {
      const a = points[i],
        b = points[(i + 1) % points.length],
        d = gap(a, b);
      if (d > len) {
        len = d;
        yaw = Math.atan2(b[1] - a[1], b[0] - a[0]);
      }
    }
    const axis = frame(0, 0, yaw);
    const [u, v, a, b] = bounds(points.map(axis.coord));
    const [x, , z] = axis.point((a + u) * 0.5, (b + v) * 0.5, 0);
    const c = a - u < b - v;
    const angle = yaw + (c ? pi * 0.5 : 0);
    return { ...frame(x, z, angle), yaw: angle, x, z, w: Math.max(a - u, b - v), d: Math.min(a - u, b - v) };
  }
  function pitch(m, pts, code, h) {
    const { w, d, point: p, yaw } = rectangle(pts);
    if (w < 9 || w > 119 || d < 5 || Math.abs(H.area(pts)) < w * d * 0.89) return;
    const x = w * 0.452,
      z = d * 0.427;
    const paint = 0xf1ebd5;
    const mark = (a, b, c, f) => m.strip([p(a, b, h), p(c, f, h)], 0.205, paint, M.paint);
    const box = (x, z, w, d) => m.box(p(x, z, h), w, 0.04, d, paint, M.paint, yaw);
    const rect = (x, z) => {
      for (const j of [-1, 1]) {
        box(0, z * j, 2 * x, 0.175);
        box(x * j, 0, 0.175, 2 * z);
      }
    };
    if (code === 9) {
      for (let j = -2; j < 3; j++) mark(-x, (j * z) / 3, x, (j * z) / 3);
      return;
    }
    rect(x, z);
    mark(0, -z, 0, z);
    if (code === 6) {
      for (const j of [-1, 1]) {
        mark(j * x * 0.66, -z * 0.72, j * x * 0.66, z * 0.72);
        mark(-x, j * z * 0.72, x, j * z * 0.72);
      }
      mark(-x * 0.66, 0, x * 0.66, 0);
      m.box(p(0, 0, h), 0.12, 0.92, 1.73 * z, 0x45584f, M.steel, yaw, paint);
      return;
    }
    if (code !== 5 && code !== 7) return;
    const ring = Array.from({ length: 21 }, (_, k) =>
      p(Math.cos((k * pi) / 10) * x * 0.154, Math.sin((k * pi) / 10) * x * 0.154, h),
    );
    m.strip(ring, 0.21, paint, M.paint);
    for (const j of [-1, 1]) {
      const a = x * j,
        b = a * 0.73,
        u = z * 0.534;
      mark(a, u, b, u);
      mark(a, -u, b, -u);
      mark(b, u, b, -u);
      if (code === 5) {
        const r = Math.min(3.6, z * 0.3),
          ht = Math.min(2.44, r * 0.94);
        for (const s of [-1, 1]) m.box(p(a, r * s, h), 0.17, ht, 0.17, paint, M.paint, yaw);
        m.box(p(a, 0, h + ht), 0.16, 0.16, r * 2 + 0.2, paint, M.paint, yaw);
      } else {
        m.box(p(a, 0, h), 0.15, 3.1, 0.15, 0x535d5a, M.steel, yaw);
        m.box(p(a, 0, h + 2.93), 0.19, 1.1, 1.8, paint, M.paint, yaw);
      }
    }
  }
  function ground(m, g) {
    const { fields, ways, docks } = data(g);
    for (const { code, line } of fields) {
      const y = bank + (code === 1 ? 0.022 : code < 4 ? 0.045 : 0.074);
      m.sheet(line, y, sport[code], code < 4 || code === 5 || code === 8 ? M.grass : M.paint);
      if (code >= 5) pitch(m, line, code, y + 0.037);
    }
    for (const { line, code, id } of ways) {
      const cycle = code < 0;
      const flat = line.map((q) => at(q, bank + 0.131));
      const points = g.nodeul && S.HanNaru ? S.HanNaru.road(id, flat) : flat;
      m.strip(
        points,
        Math.abs(code),
        cycle ? 0xa76955 : 0xc8bdab,
        cycle ? M.paint : M.walk,
        cycle ? 0.012 : 0,
      );
      if (cycle && H.length(points) > 42) m.strip(points, 0.128, 0xfaf1d9, M.paint, 0.029);
    }
    for (const pts of docks) {
      m.block(pts, 0.23, 1.24, 0x54646a, M.steel, 0xab977e, M.wood);
      const { point: p, w, d, yaw } = rectangle(pts);
      if (w > 23 && d > 7 && Math.abs(H.area(pts)) > w * d * 0.66) {
        m.box(p(0, 0, 1.48), w * 0.57, 3.8, d * 0.59, 0x677f88, M.glass, yaw);
        m.box(p(0, 0, 5.28), w * 0.61, 0.45, d * 0.66, 0xe4e6df, M.roof, yaw);
      }
    }
  }
  // Keep trees away from mapped pitches, waterfront trails and pier heads.
  // Index short segments in park coordinates instead of scanning every way.
  function planting(g, emit) {
    const { fields, ways, docks } = data(g);
    const cache = new Map();
    function index(points, reach, fn) {
      const [x, z, a, b] = bounds(points);
      for (let i = Math.floor((x - reach) / 32); i <= Math.floor((a + reach) / 32); i++)
        for (let j = Math.floor((z - reach) / 32); j <= Math.floor((b + reach) / 32); j++) {
          const id = i * 1024 + j;
          if (!cache.has(id)) cache.set(id, []);
          cache.get(id).push(fn);
        }
    }
    const clear = ([x, z]) =>
      !(cache.get(Math.floor(x / 32) * 1024 + Math.floor(z / 32)) || []).some((fn) => fn([x, z]));
    function avoid(pts, w) {
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1],
          b = pts[i];
        index([a, b], w, (p) => P.edgePoint(p, a, b).d < w);
      }
    }
    for (const { kind, points, width } of g.tracks)
      if (kind === 'bank')
        avoid(
          points.map(([x, , z]) => [x, z]),
          width * 0.5 + 2,
        );
    for (const { line, code } of ways) avoid(line, Math.abs(code) * 0.5 + 1.8);
    for (const [, w, ...points] of g.data.roads) avoid(pairs(points, 1), Math.abs(w) * 0.5 + 2.8);
    for (const { line, code } of fields) if (code >= 4) index(line, 0, (p) => inside(p, line));
    for (const pts of docks) index(pts, 0, (p) => inside(p, pts));
    for (const [, ...coords] of g.data.rails) avoid(pairs(coords, 1), 3.92);
    for (const [, , ...coords] of g.data.city) {
      const pts = pairs(coords, 1);
      index(pts, 0, (p) => inside(p, pts));
    }
    for (const { line } of data(g).towers) index(line, 0, (p) => inside(p, line));
    const blocks = S.HanMetro.placements(g);
    for (let k = 0; k < blocks.length; k += 7) {
      const x = blocks[k],
        z = blocks[k + 2],
        a = blocks[k + 3],
        w = blocks[k + 4] * 0.5 + 1.52,
        d = blocks[k + 6] * 0.5 + 1.52;
      const u = Math.cos(a),
        v = Math.sin(a);
      index(
        [[x, z]],
        Math.hypot(w, d),
        ([i, j]) => Math.abs((i - x) * u + (j - z) * v) < w && Math.abs((j - z) * u - (i - x) * v) < d,
      );
    }
    const r = random(g.nodeul ? 3872 : 4077);
    for (const { line, code } of fields) {
      if (code > 3) continue;
      const [x, z, a, b] = bounds(line);
      const spacing = code === 3 ? 9 : code === 1 ? 24 : 29;
      for (let i = x; i < a; i += spacing)
        for (let j = z; j < b; j += spacing) {
          const u = i + r() * spacing,
            v = j + r() * spacing;
          if (inside([u, v], line) && clear([u, v])) emit(u, bank, v, 6 + r() * 8);
        }
    }
    return clear;
  }

  // Towers outside the inner frame, including the two red Parc1 frames.
  // A part with a reported floor count retains that uncertainty in the data.
  function skyline(m, g) {
    const colors = [0x9bafba, 0xc9c8bd, 0xc6bfb2, 0xaebac0, 0xb8b2ad];
    for (const { id, code, line } of data(g).towers) {
      const h = Math.abs(code);
      const parc = id === 874639189 || id === 874639190;
      const gold = id === 64989671;
      const glazing = h >= 152;
      const tint = gold ? 0xd9ac69 : glazing ? 0x7493a6 : colors[id % colors.length];
      const mat = gold ? M.spire : glazing ? M.glass : M.city;
      m.block(line, bank, h, tint, mat, 0x879597, M.roof, id % 79);
      if (h < 158) continue;
      const { point: p, yaw, w, d } = rectangle(line);
      m.box(p(0, 0, bank + h), w * 0.38, 4, d * 0.44, 0x939797, M.roof, yaw);
      if (parc) {
        const red = 0xb23629;
        for (const i of [-1, 1])
          for (const j of [-1, 1])
            m.box(p(i * w * 0.472, j * d * 0.47, bank), 5.43, h + 3.6, 4.81, red, M.steel, yaw);
        for (const z of [0.32, 0.65, 0.966]) {
          for (const dir of [-1, 1]) {
            m.box(p(0, dir * d * 0.496, bank + h * z), w, 4.8, 1.8, red, M.steel, yaw);
            m.box(p(dir * w * 0.496, 0, bank + h * z), 1.8, 4.8, d, red, M.steel, yaw);
          }
        }
      }
      if (id === 621752528 || parc) {
        for (const i of [-1, 1]) {
          m.box(p(i * w * 0.41, 0, bank + h), 1.3, 0.96, d * 0.85, 0xf5eecf, M.glow, yaw);
          m.box(p(i * w * 0.45, 0, bank + h), 1.86, 1.36, 2, 0xe65740, M.bulb, yaw);
        }
      }
    }
  }
  // Two subway structures on the edges of the view. The winding track,
  // beams and animation share one centre line, offset from the mapped track.
  function track(g) {
    const { subway } = data(g);
    const line = subway.map((q) => at(q, g.nodeul ? 14.2 : 16.8));
    return ribbon(line, 0, g.nodeul ? 1.83 : -1.95).map((q) => q[0]);
  }
  // Position the end frames by distance along the survey line. Rounded
  // offsets along a bend are stable under changes to line simplification.
  function span(line, start, end, shift = 0) {
    const pair = [];
    for (const d of [start, end]) along(line, Infinity, (p) => pair.push(p), d);
    return ribbon(pair, 0, shift).map((q) => q[0]);
  }
  function frameSpans(m, [a, b], spans, width, dy, color, arch, spacing = 10) {
    const h = dy,
      scale = gap(a, b) / spans;
    const { point: p } = frame(a[0], a[2], Math.atan2(b[2] - a[2], b[0] - a[0]));
    for (let j = 0; j < spans; j++) {
      const step = (i, side, high = 0) => p((j + i / spacing) * scale, width * 0.5 * side, h + high);
      for (const side of [-1, 1]) {
        for (let k = 1; k <= spacing; k++) {
          const high = (q) => 1.43 + arch * Math.sin((q * pi) / spacing);
          const v = step(k - 1, side, high(k - 1)),
            w = step(k, side, high(k));
          m.beam(v, w, 0.96, 1.35, color, M.steel, false);
          m.beam(v, step(k - 1, side), 0.48, 0.52, color, M.steel, false);
          if (arch < 13) m.beam(v, step(k, side), 0.51, 0.54, color, M.steel, false);
        }
      }
    }
  }
  function structures(m, g, traffic) {
    const { crossing } = data(g);
    const deck = track(g),
      shade = g.nodeul ? 0x3c7696 : 0x388077;
    m.strip(deck, 11.6, 0x56595a, M.track, 0, 0, 2.15, shade);
    for (const i of [-1, 1]) {
      m.strip(deck, 0.48, 0xc8bfb5, M.steel, 0.32, i * 5.4, 0.61, shade);
      for (const side of [-1, 1]) m.strip(deck, 0.21, 0xcececb, M.steel, 0.12, i * 2.02 + 0.77 * side, 0.145);
    }
    along(
      deck,
      g.nodeul ? 65 : 51,
      (p, yaw) => {
        m.box([p[0], -0.4, p[2]], 3.6, p[1] - 2.62, 6.6, 0xadaca1, M.stone, yaw);
        m.box(add(p, up, -3.45), 5.5, 1.5, 10.5, 0x8e9388, M.stone, yaw);
      },
      12,
    );
    traffic.push({ points: deck, kind: 'train', speed: 16.2, tint: g.nodeul ? 0x3d8bba : 0x2c925c });
    if (g.nodeul) {
      frameSpans(m, span(deck, 240, 1219), 6, 13, 14, shade, 15.8);
      const won = crossing(204683967).map((q) => at(q, 10.72));
      for (const i of [-1, 1]) m.strip(won, 0.32, 0xe7dbb6, M.steel, 0.63, 5.66 * i, 0.68, 0xb59d80);
    }
    S.HanHorizon.draw(m, g, traffic);
  }
  // A camera stop is deliberately not a destination in the walking graph.
  // Each entry fixes a sight line and a named anchor on the map.
  function vistas(g) {
    const items = g.nodeul
      ? [
          [
            'yeouido',
            '여의도',
            'Yeouido',
            '한강철교 · 63빌딩 · 파크원',
            'Rail bridge · 63 Building · Parc1',
            [-1693, 253, -361],
            [-968, 107, -395],
            -1.27,
            0.076,
            812,
          ],
          [
            'rail',
            '한강철교',
            'Hangang rail bridge',
            '한강대교 서쪽의 열차 선로',
            'Train tracks west of Hangang Bridge',
            [-611, 26, -313],
            [-619, 17, -322],
            -1.45,
            0.18,
            417,
          ],
          [
            'ichon',
            '이촌한강공원',
            'Ichon Hangang Park',
            '강변 산책로 · 운동장',
            'Riverside walks · Sports grounds',
            [469, 6, -373],
            [403, 8, -472],
            0.45,
            0.325,
            643,
          ],
          [
            'yongsan',
            '용산',
            'Yongsan',
            '철길과 역 주변 시가지',
            'Rail yards and city blocks',
            [240, 14, -1322],
            [195, 73, -964],
            0.275,
            0.223,
            907,
          ],
          [
            'dongjak',
            '동작대교',
            'Dongjak Bridge',
            '4호선 · 푸른 아치',
            'Line 4 · Blue arches',
            [1980, 20, 702],
            [1805, 39, 624],
            1.92,
            0.098,
            874,
          ],
          [
            'naroo',
            '노들나루공원',
            'Nodeul Naru Park',
            '한강대교 남단 · 노량진',
            'South of Hangang Bridge · Noryangjin',
            [-520, 7, 324],
            [-496, 17, 288],
            -2.56,
            0.234,
            547,
          ],
          [
            'banpo',
            '반포대교',
            'Banpo Bridge',
            '잠수교가 지나가는 복층 교량',
            'The lower Jamsu crossing under Banpo',
            [3233, 16, 104],
            [3230, 21, 109],
            1.78,
            0.097,
            462,
          ],
          [
            'seogang',
            '서강대교',
            'Seogang Bridge',
            '밤섬 · 여의도에서 신정동까지',
            'Bamseom from the east',
            [-2876, 43, -2580],
            [-2876, 31, -2580],
            -1.087,
            0.135,
            364,
          ],
        ]
      : [
          [
            'white',
            '선유교',
            'Seonyugyo',
            '흰 아치와 정수장 · 여의도',
            'The arch, former waterworks and Yeouido',
            [-361, 18, 16],
            [-364, 17, 31],
            1.78,
            0.11,
            187,
          ],
          [
            'yanghwa',
            '양화한강공원',
            'Yanghwa Hangang Park',
            '선유교 남단 · 한강 자전거길',
            'South end of Seonyugyo · Cycle route',
            [-469, 6, 186],
            [-452, 6, 178],
            2.52,
            0.345,
            535,
          ],
          [
            'yeouido',
            '여의도',
            'Yeouido',
            '당산철교 · 밤섬 · 파크원',
            'Dangsan Bridge · Bamseom · Parc1',
            [2354, 321, 1844],
            [855, 108, 565],
            2.22,
            0.067,
            998,
          ],
          [
            'dangsan',
            '당산철교',
            'Dangsan rail bridge',
            '2호선 · 합정과 당산 사이',
            'Line 2 · Hapjeong to Dangsan',
            [665, 19, 231],
            [684, 28, 249],
            2.15,
            0.172,
            495,
          ],
          [
            'mangwon',
            '망원한강공원',
            'Mangwon Hangang Park',
            '북쪽 강변의 산책로와 운동장',
            'Trails and courts on the north bank',
            [23, 6, -854],
            [4, 17, -886],
            0.076,
            0.254,
            649,
          ],
          [
            'seongsan',
            '성산대교',
            'Seongsan Bridge',
            '한강 하류 · 붉은 트러스',
            'Downstream · Red trusses',
            [-841, 19, -960],
            [-837, 26, -967],
            -1.045,
            0.102,
            498,
          ],
          [
            'worldcup',
            '월드컵대교',
            'World Cup Bridge',
            '남쪽으로 기운 주탑과 케이블',
            'South-leaning pylon and stays',
            [-1403, 38, -1316],
            [-1385, 42, -1343],
            -1.072,
            0.083,
            406,
          ],
          [
            'seogang',
            '서강대교',
            'Seogang Bridge',
            '밤섬 위로 교차하는 붉은 아치',
            'Tied arches over Bamseom',
            [2322, 43, 383],
            [2322, 31, 383],
            1.957,
            0.157,
            318,
          ],
        ];
    return items.map(([key, ko, en, note, detail, anchor, center, yaw, pitch, distance]) => ({
      key,
      ko,
      en,
      note,
      detail,
      anchor,
      center,
      yaw,
      pitch,
      distance,
    }));
  }
  S.HanDistrict = Object.freeze({
    vistas,
    ground,
    data,
    rectangle,
    skyline,
    planting,
    structures,
    track,
    bank,
  });
})(globalThis.HWMStudio);
