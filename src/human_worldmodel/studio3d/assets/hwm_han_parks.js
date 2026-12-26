/* Offline Han River walks. X points east, Z south. All route vertices,
 * widths and vertical offsets below are in metres. A bridge crosses a
 * second path without joining it unless their actual 3D nodes agree. */
(function (S) {
  'use strict';
  // Decode the distribution form once. Downstream map, walking and ODbL
  // export code keep the same plain arrays and original integer precision.
  function expand(db) {
    if (db.format !== 'xy1') throw new RangeError('Unknown Han River data');
    function rows(source, header) {
      const bytes = atob(source),
        out = [];
      let pos = 0,
        id = 0;
      function number() {
        // OSM ids can cross the signed 32-bit boundary after zigzag coding.
        let n = 0,
          place = 1;
        for (let i = 0; i < 6 && pos < bytes.length; i++) {
          const b = bytes.charCodeAt(pos++);
          n += place * (b & 127);
          if (b < 128) return n % 2 ? -(n + 1) / 2 : n / 2;
          place *= 128;
        }
        throw new RangeError('Invalid Han River integer');
      }
      while (pos < bytes.length) {
        const count = number(),
          line = [];
        if (count < 1 || count * 2 > bytes.length - pos - header)
          throw new RangeError('Invalid Han River line');
        if (header) {
          id += number();
          line.push(id);
        }
        if (header === 2) line.push(number());
        let x = 0,
          z = 0;
        for (let j = 0; j < count; j++) {
          x += number();
          z += number();
          line.push(x, z);
        }
        out.push(line);
      }
      return out;
    }
    for (const site of [db.nodeul, db.seonyudo]) {
      for (const k of ['banks', 'far', 'islets']) site[k] = rows(site[k], 0);
      for (const k of ['city', 'roads']) site[k] = rows(site[k], 2);
      site.rails = rows(site.rails, 1);
      const dist = site.district;
      dist.jetties = rows(dist.jetties, 1);
      for (const k of ['grounds', 'paths', 'skyline']) dist[k] = rows(dist[k], 2);
    }
    delete db.format;
  }
  if (S.HanData?.format) expand(S.HanData);
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const gap = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  function frame(x, z, yaw) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    return {
      x,
      z,
      yaw,
      point: (u, v, h) => [x + c * u - s * v, h, z + s * u + c * v],
      coord: ([u, v]) => [(u - x) * c + (v - z) * s, (v - z) * c - (u - x) * s],
    };
  }
  const seonyuFrame = Object.freeze(frame(-30, -25, 0.573));
  const filterDeck = Object.freeze({ north: -33.2, south: -13.64, corner: 176.48, h: 9.77 });
  // The Stand faces the open lawn. The route, plan and seat geometry
  // share both aisles and their landings in the Nodeul frame.
  const nodeulStand = Object.freeze({
    front: -51.8,
    back: -30.2,
    rows: 16,
    aisles: [7, 22.1],
    width: 3.4,
    blocks: [
      [-4.65, 5.28],
      [8.72, 20.38],
      [23.82, 33.32],
    ],
  });
  const nodeulFrame = Object.freeze(frame(-148, -146, 0.444));
  function pairs(values, scale = 10) {
    const points = [];
    for (let i = 0; i < values.length; i += 2) points.push([values[i] / scale, values[i + 1] / scale]);
    return points;
  }
  function coordinate(site, p) {
    const { origin, units } = site.data;
    return [origin[0] - p[2] / units[1], origin[1] + p[0] / units[0]];
  }
  function polygon(g) {
    return g.length && gap(g[0], g.at(-1)) < 0.001 ? g.slice(0, -1) : g;
  }
  function inside(point, ring) {
    const [x, y] = point;
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [u, v] = ring[i],
        [a, b] = ring[j];
      if (v > y !== b > y && x < u + ((a - u) * (y - v)) / (b - v)) hit = !hit;
    }
    return hit;
  }
  function edgePoint(p, a, b) {
    let sum = 0,
      d = 0;
    for (let i = 0; i < a.length; i++) {
      const q = b[i] - a[i];
      d += q * q;
      sum += q * (p[i] - a[i]);
    }
    const u = clamp(sum / (d || 1)),
      at = mix(a, b, u);
    return { u, p: at, d: gap(p, at) };
  }
  function frameOn(a, b, q) {
    const {
      p: [x, z],
    } = edgePoint(q, [a[0], a[2]], [b[0], b[2]]);
    return frame(x, z, Math.atan2(b[2] - a[2], b[0] - a[0]));
  }
  function create(key) {
    if (!['nodeul', 'seonyudo'].includes(key)) throw new RangeError('park');
    const data = S.HanData[key],
      nodeul = key === 'nodeul';
    const lines = new Map(),
      knots = [],
      clearances = [],
      lookup = new Map(),
      edges = [],
      tracks = [],
      names = [],
      landmarks = [];
    const ground = nodeul ? 5.2 : 10.1;
    const way = (id) => {
      if (!lines.has(id)) lines.set(id, pairs(data.ways[id]));
      return lines.get(id);
    };
    const outline = polygon(way(data.island));
    const byId = new Map();
    function node(p) {
      const k = p.map((v) => Math.round(1000 * v)).join('/');
      if (!lookup.has(k)) {
        lookup.set(k, knots.length);
        knots.push({ id: knots.length, p, edges: [] });
      }
      return knots[lookup.get(k)];
    }
    function path(id, kind, width, points) {
      const row = { id, kind, width, points, edges: [], nodes: points.map(node), length: 0 };
      for (let i = 1; i < row.nodes.length; i++) {
        const a = row.nodes[i - 1],
          b = row.nodes[i],
          length = gap(a.p, b.p);
        if (length < 0.01) throw new RangeError('empty walkway');
        const edge = { a, b, length, kind, width, way: id, index: edges.length, at: row.length };
        edges.push(edge);
        a.edges.push(edge);
        b.edges.push(edge);
        row.edges.push(edge);
        row.length += length;
      }
      tracks.push(row);
      byId.set(id, row);
      return row;
    }
    function trace(id, kind = 'walk', width = 3.2, height = ground) {
      return path(
        id,
        kind,
        width,
        way(id).map(([x, z], i) => [x, typeof height === 'function' ? height(i) : height, z]),
      );
    }
    // Reserve a level run where a sloping approach meets a second path.
    // It stays on the source chord. Only the height profile changes.
    function flat(a, b, metres, end = true) {
      const n = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const v = mix(a, b, end ? 1 - metres / n : metres / n);
      v[1] = end ? b[1] : a[1];
      return v;
    }
    function position(id, i) {
      return byId.get(id).nodes.at(i).p;
    }
    function title(code, ko, en, id, i, yaw, range, anchor, offset = 0) {
      const track = byId.get(id);
      const edge = track.edges[Math.min(i, track.edges.length - 1)];
      const u = i === track.edges.length ? 1 : offset;
      const p = mix(edge.a.p, edge.b.p, u);
      names.push({ code, ko, en, edge, u, p, anchor: anchor || p, yaw, range });
    }
    function landmark(ko, en, p) {
      landmarks.push({ ko, en, p });
    }
    let tour,
      center,
      view,
      wood,
      lawns,
      structures,
      urban = null,
      shoreTrip = null;
    if (nodeul) {
      // Low embankment loop, west paths and lawn, separate road level,
      // then the pedestrian deck. Traffic lanes are never walkable.
      const ring = 989393042,
        deck = 12.4,
        high = 19.4;
      trace(ring, 'rim', 4.8);
      trace(989393037, 'walk', 4.4);
      for (const i of [989393038, 989393039, 989393040, 989393041]) trace(i, 'walk', 2.6);
      trace(1279933079, 'timber', 2.2);
      trace(989393034, 'walk', 4.8);
      const upRamp = way(1370236428).map(([x, z], i) => [x, [ground, 6.35, 7.5, 9.5, 11.35, deck][i], z]);
      upRamp.splice(5, 0, flat(upRamp[4], upRamp[5], 2.07));
      path(1370236428, 'ramp', 4.2, upRamp);
      const downRamp = way(1370236427).map(([x, z], i) => [x, [deck, 8.4, 6.25, 5.92, ground][i], z]);
      downRamp.splice(1, 0, flat(downRamp[0], downRamp[1], 2.13, false));
      path(1370236427, 'ramp', 4.2, downRamp);
      // Exclude stubs that extend past a sidewalk into the road.
      path(
        989393035,
        'square',
        3.8,
        way(989393035)
          .slice(1)
          .map(([x, z]) => [x, deck, z]),
      );
      // Stop on the raised public forecourt. No route node or edge
      // enters the timber galleries beyond the conservation fence.
      const drive = way(1279933073)
        .slice(1, -1)
        .map(([x, z]) => [x, deck, z]);
      drive.splice(10, 0, mix(drive[9], drive[10], 0.36));
      path(1279933073, 'square', 4.5, drive);
      path('forest-edge', 'square', 2.36, [drive[10], nodeulFrame.point(170.94, 2.53, deck)]);
      trace(946008036, 'sidewalk', 3.2, deck);
      // A spur from the existing sidewalk. Its first point is the
      // perpendicular projection of the east bus stop, still on the
      // original chord. No junction on the carriageway or path below.
      const east = way(946008042).map(([x, z]) => [x, deck, z]);
      const entryFrame = frameOn(east[16], east[17], [168.678, -519.554]);
      const threshold = entryFrame.point(0, 0, deck);
      east.splice(17, 0, threshold);
      path(946008042, 'sidewalk', 3.2, east);
      urban = entryFrame;
      const upper = 16.02;
      const lobby = (x, z) => entryFrame.point(x, z, deck);
      const bar = (x, z) => entryFrame.point(x, z, upper);
      const entrance = path('plant-entrance', 'court', 1.88, [
        threshold,
        lobby(0, 2.02),
        lobby(0, 3.44),
        lobby(1.31, 3.44),
      ]);
      const steps = path('plant-stair', 'interior', 1.92, [lobby(1.31, 3.44), bar(6.91, 3.44)]);
      const gallery = path('plant-gallery', 'court', 1.86, [
        bar(6.91, 3.44),
        bar(8.03, 3.44),
        bar(8.03, 5.92),
        bar(-3.32, 5.92),
        bar(-4.27, 4.91),
        bar(-4.27, 3.41),
      ]);
      for (const row of [entrance, steps, gallery]) {
        for (const e of row.edges) {
          e.maxTrail = 1.96;
          e.ceiling = row === entrance ? 15.54 : 19.38;
        }
      }
      clearances.push({ a: lobby(-4.97, 0), b: lobby(8.89, 0), r: 3.34 });
      // West: the marked crossing under Nodeul-ro reaches the sidewalk on
      // the southern edge of Nodeulnaru. The bicycle lane below does not
      // become a footway where it passes through the bridge footprint.
      const foot = 4.9;
      trace(537813369, 'bank', 2, (i) => [foot, 10.82][i] ?? deck);
      const stepBase = way(630100248)[0],
        lower = [stepBase[0], foot, stepBase[1]],
        head = position(537813369, 2);
      path(630100248, 'stairs', 2.71, [lower, flat(lower, head, 2.42), head]);
      trace(538351845, 'crossing', 3.86, deck);
      const rimWalk = way(946008034).map(([x, z]) => [x, deck, z]);
      // Split the existing chord just beside Exit 2.
      rimWalk.splice(4, 0, mix(rimWalk[3], rimWalk[4], 0.418));
      path(946008034, 'bank', 2, rimWalk);
      const park = (x, z) => [x, deck, z];
      // Paths inside the park are modelled. Both ends meet the mapped
      // sidewalk, avoiding the pitch and former waterworks footprints.
      path('naru-lawn', 'park', 3.6, [
        rimWalk[7],
        park(-397, 365.41),
        park(-418, 352.03),
        park(-434, 343.83),
        park(-441.35, 330.6),
        park(-443.1, 324.8),
        park(-452, 311),
        park(-466, 303),
        park(-475.8, 307.2),
        park(-488, 331),
        park(-482.3, 349),
        park(-466.7, 370.4),
        park(-462.7, 394.26),
        rimWalk[4],
      ]);
      path('naru-field', 'park', 3.1, [
        position('naru-lawn', 7),
        park(-494, 287.6),
        park(-513, 273.54),
        park(-519.4, 265.74),
        park(-548, 255.04),
        park(-569, 247.78),
        park(-578.04, 250.8),
        park(-591.12, 288.52),
        park(-607.8, 332.44),
        park(-603.08, 340.76),
        park(-579, 351.26),
        park(-566.2, 364.77),
        park(-568.55, 385.28),
        park(-579.94, 400.6),
        rimWalk[1],
      ]);
      // East sidewalk, across the median islands to Yongyangbongjeojeong.
      trace(531884543, 'bank', 2.96, deck);
      for (const id of [1370196397, 537813370, 1370166334, 1370166335, 1370186391])
        trace(id, 'crossing', 3.86, deck);
      const pavilion = way(946008045)
        .slice(0, 8)
        .map(([x, z]) => [x, deck, z]);
      path(946008045, 'bank', 2, pavilion);
      trace(816969706, 'deck', 6.2, high);
      trace(816969707, 'deck', 6.2, high);
      trace(1185468008, 'court', 3.5, high);
      const [lo, hi] = way(1185468007).map(([x, z], i) => [x, i ? high : deck, z]);
      path(1185468007, 'stairs', 3.5, [lo, flat(lo, hi, 1.96, false), flat(lo, hi, 2.3), hi]);
      trace(1185468009, 'square', 3.2, deck);
      // Limit the follow radius under a low truss and at the tight
      // corners around the lift. These are camera constraints only.
      const trail = (a, b, r) => clearances.push({ a, b, r });
      trail(position('forest-edge', 0), position('forest-edge', 1), 3.89);
      trail(position(816969707, 2), position(816969707, 2), 3.71);
      trail(position(816969707, 0), position(816969707, 1), 5.67);
      trail(position(816969707, 1), position(816969707, 1), 2.52);
      trail(position(1185468008, 2), position(1185468008, 1), 5.88);
      trail(position(1185468008, 1), position(1185468008, 0), 2.73);
      trail(position(1185468007, 1), position(1185468007, 2), 5.94);
      trail(position(1185468009, 0), position(1185468009, 1), 2.63);
      // Approximate, explicitly marked links fill short gaps between mapped
      // nodes. They are separately identified in route exports.
      path('plaza', 'square', 3.6, [position(1370236428, 6), [-60, deck, -173], position(946008036, 13)]);
      // The square and the sunken courtyard are on different floors.
      // Every named link here is an authored passage, in the local
      // frame shared by the architecture, map and physical path tests.
      const { point: site } = nodeulFrame;
      const plaza = (u, v) => site(u, v, deck);
      const yard = (u, v) => site(u, v, ground);
      const sky = (u, v) => site(u, v, high);
      // Join both mapped endpoints on Forest Rooftop. The upper loop
      // never snaps to the parallel road-level walk under the overhang.
      path('forest-roof', 'court', 2.6, [
        position(816969707, 2),
        sky(159.72, -20.14),
        sky(159.72, -4.1),
        sky(157.36, 0.37),
        sky(147.38, 0.37),
        position(1185468008, 1),
      ]);
      const { front, back, aisles, width } = nodeulStand;
      const [north, south] = aisles;
      // The aisle treads climb the same 7.2 m as the full-width rows.
      // Join the two ends of the mapped lawn path at grade along the
      // apron. There is no diagonal shortcut through the seats.
      path('yard-apron', 'square', 3.2, [
        position(989393034, 0),
        yard(-55.2, 37),
        yard(-55.2, south),
        yard(-55.2, north),
        yard(-55.2, -43),
        position(989393034, -1),
      ]);
      path('terrace-steps', 'stairs', width, [
        yard(-55.2, south),
        yard(front, south),
        plaza(back, south),
        plaza(-26.5, south),
      ]);
      path('stand-steps', 'stairs', width, [
        yard(-55.2, north),
        yard(front, north),
        plaza(back, north),
        plaza(-26.5, north),
      ]);
      path('stand-landing', 'square', 2.9, [plaza(-26.5, north), plaza(-23.7, 7)]);
      path('stand-walk', 'square', 3.3, [plaza(-26.5, south), plaza(-26.5, north)]);
      path('west-arcade', 'square', 3.55, [
        plaza(-26.5, south),
        plaza(-15, south),
        plaza(-15, 7),
        plaza(-15, -6),
      ]);
      path('book-landing', 'stairs', 3.5, [
        plaza(-15, 7),
        plaza(-23.7, 7),
        plaza(-23.7, 3),
        sky(-23.7, -9.8),
        sky(-23.7, -13),
        position(816969706, 0),
      ]);
      path('nodeul-square', 'square', 4, [
        plaza(-15, -6),
        plaza(-7.7, -6),
        plaza(22, -6),
        plaza(51, -6),
        plaza(67, -6),
      ]);
      path('sunken-steps', 'stairs', 3.3, [
        plaza(-7.7, -6),
        plaza(-7.7, -2.5),
        yard(-7.7, 15.8),
        yard(-7.7, 19),
      ]);
      path('courtyard', 'walk', 2.8, [yard(-7.7, 19), yard(7.8, 19), yard(7.8, 9)]);
      path('east-arcade', 'square', 3.7, [
        plaza(67, -6),
        plaza(67, 15),
        plaza(70, 26),
        position(989393035, 0),
      ]);
      path('north-apron', 'square', 3.7, [
        plaza(67, -6),
        plaza(67, -20),
        plaza(67, -42),
        position('plaza', 1),
      ]);
      // Ease the camera into the turn at the lawn, the two landings
      // and the gallery. A long portrait follow radius would otherwise
      // jump across the stair rails and the inside of the sunken court.
      trail(position('yard-apron', 0), position('yard-apron', 3), 5.67);
      trail(position('book-landing', 1), position('book-landing', 3), 5.46);
      trail(position('book-landing', 3), position('book-landing', -1), 5.6);
      trail(position('west-arcade', 1), position('west-arcade', -1), 5.91);
      trail(position('west-arcade', 2), position('west-arcade', 2), 4.42);
      trail(position('nodeul-square', 0), position('nodeul-square', 1), 4.95);
      trail(position('sunken-steps', 1), position('sunken-steps', 2), 3.21);
      trail(position('courtyard', 0), position('courtyard', 1), 3.05);
      title('yard', '잔디마당', 'Nodeul Yard', 989393034, 1, 1.22, 80, [-211, 6, -176]);
      title('terrace', '노들스탠드', 'Nodeul Stand', 'terrace-steps', 3, 1.81, 54, site(-33.4, 15.1, 11.72));
      title('stage', '라이브하우스', 'Live House', 816969706, 0, 1.16, 68, site(12, -30, 18));
      title('cross', '노들스퀘어', 'Nodeul Square', 'nodeul-square', 2, 1.27, 63, site(9, 4, 13));
      title('court', '아래뜰', 'Sunken court', 'courtyard', 2, 0.93, 36, site(1, 9, 7));
      title('skyway', '공중보행교', 'Pedestrian bridge', 816969707, 0, 2.01, 69, [-61, 20, -130], 0.46);
      title('roof', '숲 루프탑', 'Forest Rooftop', 'forest-roof', 2, -1.23, 43, sky(155.13, -7.81));
      title('hall', '다목적홀 숲', 'Forest Hall', 1279933073, 9, -1.33, 26, site(154, -6, 15.4));
      title('wood', '맹꽁이숲 전망', 'Forest edge', 'forest-edge', 1, 2.09, 19, site(173.52, 2.55, 14));
      title('east', '동쪽 수변', 'East waterfront', ring, 19, -0.94, 101);
      title('river', '노들섬 둘레길', 'Riverside walk', ring, 14, -1.14, 95, [-157, 6, -55], 0.45);
      title('sunset', '서쪽 노을길', 'West point', ring, 6, -1.23, 85);
      title('bridge', '한강대교', 'Hangang Bridge', 946008036, 4, 2.65, 116, [-199, 28, 150]);
      title('bus', '노들섬 정류장 · 03340', 'Nodeul Island · 03340', 946008036, 11, 2.066, 29);
      title('northbus', '노들섬 정류장 · 03341', 'Nodeul Island · 03341', 946008042, 6, -0.995, 29);
      title(
        'skybus',
        '스카이스위트 정류장 · 03338',
        'Sky Suite stop · 03338',
        946008036,
        18,
        1.99,
        32,
        null,
        0.013215,
      );
      title('plantbus', '스카이스위트 정류장 · 03339', 'Sky Suite stop · 03339', 946008042, 17, -1.2, 32);
      title(
        'urban',
        '어반플랜트 한강대교점',
        'Urban Plant Hangang Bridge',
        'plant-entrance',
        1,
        -0.42,
        42,
        urban.point(1, 4.22, 17.5),
      );
      title('atrium', '어반플랜트 실내 정원', 'Urban Plant indoor garden', 'plant-gallery', 2, 0, 24);
      title('gardenview', '노들섬 전망 창가', 'Nodeul Island window', 'plant-gallery', 5, 0.43, 29);
      title('ichon', '이촌 방향', 'Ichon approach', 946008042, 12, 0.47, 115);
      title('naru', '노들나루공원', 'Nodeulnaru Park', 946008034, 7, -1.44, 78, [-424, 14.2, 337]);
      title(
        'station',
        '노들역 2번 출구',
        'Nodeul Station · Exit 2',
        946008034,
        4,
        2.92,
        39,
        [-474, 14.1, 408],
      );
      title('pitch', '노들나루 축구장', 'Nodeulnaru pitch', 'naru-field', 7, 1.29, 109, [-555, 13, 304]);
      title(
        'practice',
        '패스 연습 확대',
        'Passing drill · close view',
        'naru-field',
        10,
        -0.84,
        31,
        [-568, 13.2, 305.4],
      );
      title('suite', '스카이 스위트', 'Sky Suite', 946008036, 18, 1.16, 31, [127.5, 15.63, -525]);
      title('water', '공원 음수대', 'Drinking fountain', 'naru-lawn', 4, -0.72, 27, [-445.42, 13.11, 328.47]);
      title('southbank', '노량진 강변계단', 'Noryangjin river steps', 630100248, 0, -1.57, 43);
      title('jeong', '용양봉저정', 'Yongyangbongjeojeong', 946008045, 6, -0.29, 43, [-317.1, 15.64, 414.2]);
      shoreTrip = {
        ko: '노들나루 왕복',
        camera: { center: [-331, 11, 116], yaw: 1.04, pitch: 1.017, distance: 913, zoom: 0.73 },
        en: 'Nodeulnaru round trip',
        tour: [
          'yard',
          'bridge',
          'naru',
          'water',
          'pitch',
          [946008034, 1],
          'station',
          'naru',
          'bridge',
          'yard',
        ],
      };
      tour = ['yard', 'sunset', 'river', 'east', [ring, 37], [ring, 0], 'yard'];
      landmark('한강철교', 'Railway bridge', [-611, 26, -313]);
      landmark('63빌딩', '63 Building', [-1694, 258, -360]);
      landmark('이촌한강공원', 'Ichon Hangang Park', [350, 16, -497]);
      landmark('노량진', 'Noryangjin', [-524, 31, 389]);
      center = [-70, 7, -111];
      view = [1.04, 0.6, 825];
      wood = [989393020, 1279933076, 1279933077, 1279933078];
      lawns = [
        989393021, 989393022, 989393024, 989393025, 989393026, 989393027, 989393028, 989393029, 989393030,
        989393043, 989393044, 989393045, 989393047,
      ];
      structures = [813097034, 813097036, 813097037];
    } else {
      const main = 38611959,
        upper = 270320109;
      // The mapped entry leads to the carriageway centreline. Trim the
      // last chord to the sidewalk, keeping the road out of the walk.
      path(
        main,
        'walk',
        5.6,
        way(main)
          .slice(0, -1)
          .map(([x, z]) => [x, ground, z]),
      );
      // Split only the last, straight waterside chord. Both landings
      // are on this mapped walk, so a through walk keeps its distance.
      const east = way(upper).map(([x, z]) => [x, ground, z]);
      const [startBank, endBank] = east.slice(-2);
      const localZ = ([x, , z]) => seonyuFrame.coord([x, z])[1];
      const landingAt = (v) =>
        mix(startBank, endBank, (v - localZ(startBank)) / (localZ(endBank) - localZ(startBank)));
      const { north, south, corner, h } = filterDeck;
      const entry = landingAt(north),
        exit = landingAt(south);
      east.splice(-1, 0, entry, exit);
      path(upper, 'walk', 4.3, east);
      // A modelled side walk at water level. Service ledges in the
      // other cells have no route edges. Both ends return to the rim.
      const deckAt = (x, z, y = h) => seonyuFrame.point(x, z, y);
      path('reed-deck', 'court', 2.34, [
        entry,
        deckAt(200.48, north, ground),
        deckAt(194.56, north),
        deckAt(187.18, north),
        deckAt(corner, north),
        deckAt(corner, south),
        deckAt(194.56, south),
        deckAt(200.48, south, ground),
        exit,
      ]);
      for (const i of [
        73552127, 304310853, 304310855, 304310856, 304321887, 304321888, 304321889, 304321891, 304321892,
        338579984,
      ])
        trace(i, 'walk', 3);
      // Split the existing chord exactly under the time-garden stop.
      // This leaves the original way, its length and the circuit intact.
      const rim = way(304310854).map(([x, z]) => [x, ground, z]);
      rim.splice(3, 0, mix(rim[2], rim[3], 0.5));
      path(304310854, 'walk', 3, rim);
      for (const i of [304321886, 304321890]) trace(i, 'timber', 2.8);
      const landing = 14;
      // Keep a level junction at both ends. The 51.8% rising run is
      // unchanged as it moves away from the two paths at the foot.
      const [bottom, top] = way(270320115);
      const treads = [bottom, mix(bottom, top, 0.028), mix(bottom, top, 0.546), top];
      path(
        270320115,
        'stairs',
        4.6,
        treads.map(([x, z], i) => [x, i > 1 ? landing : ground, z]),
      );
      trace(270320113, 'lookout', 5.5, landing);
      // The White Bridge has one continuous arched pedestrian span over
      // the channel and approaches on each bank. Sample its vertical arc.
      const [start, end] = way(270322121);
      const count = 72;
      path(
        270322121,
        'arch',
        4.6,
        Array.from({ length: count + 1 }, (_, i) => {
          const t = i / count,
            [x, z] = mix(start, end, t);
          return [x, landing - 3.5 * t + 5.9 * Math.sin(t * Math.PI) ** 2, z];
        }),
      );
      const ramp = way(909082910).map(([x, z], i) => [x, [10.5, 10.5, 9.61, 7.39, 6.15, 5.9][i], z]);
      path(909082910, 'access', 4, ramp);
      const [a, b, c] = way(592121351).map(([x, z], i) => [x, [4.9, 4.9, 10.5][i], z]);
      path(592121351, 'stairs', 3.5, [a, b, flat(b, c, 2.15, false), flat(b, c, 2.56), c]);
      trace(270320112, 'walk', 3.5, 4.9);
      // Mapped public footways in Yanghwa Hangang Park. Never infer a
      // junction from an XY crossing with the raised highway or a cycleway.
      for (const id of [
        64973839, 338588820, 657857580, 592121335, 592121336, 592121341, 592121342, 592121343, 592121344,
        592121345, 592121346, 592121347, 592121348, 592121352, 592121353, 592121354, 592121355,
      ]) {
        const width = id === 64973839 ? 3.9 : id === 592121335 ? 3.44 : id === 592121342 ? 2.28 : 2.77;
        trace(id, 'bank', width, 4.9);
      }
      trace(657857607, 'sidewalk', 3, ground);
      path('entry', 'walk', 4.6, [position(main, 19), position(657857607, 16)]);
      // The restored garden is below the mapped park paths. Keep its
      // illustrative access on a single junction. There is no crossover
      // where a visitor walks past the top of a retaining wall.
      const garden = seonyuFrame.point;
      const lower = (x, z) => garden(x, z, 6.325),
        atRim = (x, z) => garden(x, z, ground);
      // Approximate the route below the old filter galleries, entering
      // by the west stairs. The beams crossing it are not junctions.
      const gardenLevel = (x, y = 6.54) => garden(x, 14.7, y);
      const approach = path('garden-steps', 'stairs', 2.68, [
        position(304310854, 3),
        atRim(-115.58, 14.7),
        gardenLevel(-111.23, 8.32),
        gardenLevel(-109.41, 8.32),
        gardenLevel(-105.06),
        gardenLevel(-101.96),
      ]);
      const aisle = path('garden-walk', 'court', 2.16, [
        gardenLevel(-101.96),
        gardenLevel(-88.02),
        gardenLevel(-73.74),
        gardenLevel(-61.19),
        gardenLevel(-41.73),
      ]);
      // Lowest face of a light attached beneath the filter gallery.
      // Begin lowering the following camera while still on the landing.
      const clearance = 9.114;
      for (const edge of aisle.edges) edge.ceiling = clearance;
      const lowerLanding = approach.edges.at(-1);
      lowerLanding.ceiling = clearance;
      lowerLanding.approach = true;
      // The space between the low crossbeam and the facing stairs
      // determines how far behind the walker a lens may trail.
      for (const edge of [...approach.edges, ...aisle.edges]) edge.maxTrail = 6.1;
      approach.edges[0].enter = true;
      path('ivy-entry', 'walk', 2.28, [position(main, 17), atRim(115, 12), atRim(111.42, 12)]);
      path('ivy-stair', 'stairs', 2.26, [
        atRim(111.42, 12),
        atRim(111.42, 14.35),
        garden(111.42, 19.73, 8.2125),
        garden(111.42, 21.37, 8.2125),
        lower(111.42, 26.75),
        lower(111.42, 31.725),
      ]);
      path('ivy-aisle', 'court', 1.84, [
        lower(111.42, 31.725),
        lower(94.19, 31.725),
        lower(94.19, 37.615),
        lower(102.95, 37.615),
        lower(102.95, 49.395),
        lower(90.1, 49.395),
        lower(90.1, 25.835),
      ]);
      title('white', '선유교', 'Seonyugyo', 270322121, 36, 0.63, 118);
      title('view', '전망대', 'Observatory', 270320113, 1, -0.6, 82);
      title('stage', '원형소극장', 'Amphitheatre', 304321886, 0, 0.04, 59, [-163, 10, -73], 0.14);
      title('time', '시간의 정원', 'Garden of Time', 304310854, 3, 1.52, 82, gardenLevel(-106, 10.9));
      title('bamboo', '대나무길', 'Bamboo walk', 'garden-walk', 2, 2.14, 19, gardenLevel(-73.74, 9.53));
      title('brick', '정원 안쪽', 'Inner garden', 'garden-walk', 4, -1, 14, gardenLevel(-42.16, 8.36));
      title('pond', '수생식물원', 'Aquatic garden', 304310856, 2, -0.99, 68, [-40, 11, -28], 0.58);
      title('lily', '수련 옆', 'Water lilies', 304310856, 2, -0.25, 13, garden(5.27, -5.94, 9.81), 0.174);
      title('gallery', '이야기관', 'Story Hall', main, 15, -0.58, 73, [26, 15, 22]);
      title('shade', '녹색기둥의 정원', 'Colonnade', main, 16, -1.14, 60, [36, 10, 59], 0.54);
      title('ivy', '기둥 사이', 'Ivy walk', 'ivy-aisle', 6, 0.57, 15.6, garden(99, 32.4, 7.8));
      title('pavilion', '선유정', 'Seonyujeong', 338579984, 2, 0.32, 38, [84, 13, -43]);
      title('water', '수질정화원', 'Purification garden', upper, 18, 1.53, 64, garden(185, -25, 10));
      title('filter', '정화원 데크', 'Filter walk', 'reed-deck', 3, 1.945, 21, garden(181, -34, 10.1));
      title('reed', '갈대 수로', 'Reed channel', 'reed-deck', 5, -1.663, 19, garden(174, -18, 9.9));
      title('birch', '자작나무길', 'Birch walk', upper, 19, 0.425, 27, garden(201, -25, 11.8));
      title('gate', '양화대교 입구', 'Main gate', main, 19, -1.03, 17.5);
      title('park', '양화한강공원', 'Yanghwa riverside', 592121351, 0, 0.6, 84);
      title('store', '매점 앞', 'Park store walk', 270320112, 0, -0.85, 31, [-387.03, 7, 81.84], 0.30645);
      title('pier', '양화선착장 전망', 'Yanghwa pier view', 592121347, 15, -2.24, 65);
      title('willow', '선유교 물가', 'Seonyugyo at the water', 592121354, 4, -2.21, 37);
      title('meadow', '양화 잔디길', 'Yanghwa meadow', 64973839, 9, -2.36, 65);
      title('bank', '양화 수변길', 'Yanghwa river walk', 592121344, 11, 1.57, 62);
      title('south', '양화대교 남단', 'Yanghwa south end', 338588820, 1, 0.7, 58);
      title(
        'cafe',
        '전망카페 아래',
        'Below the café',
        592121343,
        0,
        -2.27,
        38,
        [50.14, 12.59, 379.89],
        0.780968,
      );
      // Indoor views have nearby outdoor walking stops. Tea house
      // visitors stay on the lower bank, the coffee stop is on the
      // west sidewalk, and neither adds an elevator shortcut.
      title(
        'tea',
        '동편 티하우스',
        'East tea house',
        592121342,
        12,
        -0.89,
        32,
        [50.14, 11.68, 379.89],
        0.508,
      );
      title(
        'window',
        '티하우스 강변 창가',
        'Tea house window',
        592121342,
        12,
        -0.89,
        29,
        [50.396, 11.54, 386.262],
        0.08,
      );
      title(
        'coffee',
        '서편 커피하우스',
        'West coffee house',
        657857607,
        21,
        -1.078,
        31,
        [9.1744, 11.72, 366.947],
        0.365245,
      );
      title(
        'parkbus',
        '선유도공원 정류장',
        'Seonyudo Park bus stop',
        657857607,
        16,
        2.166,
        31,
        undefined,
        0.1763773492,
      );
      title(
        'bus',
        '양화대교전망카페 정류장',
        'Bridge café bus stop',
        657857607,
        21,
        -1.078,
        31,
        [10.944, 11.63, 373.066],
        0.47142,
      );
      tour = [
        'park',
        'white',
        'view',
        'stage',
        'time',
        'pond',
        'gallery',
        'shade',
        'gate',
        'water',
        'pavilion',
        [upper, 4],
        'view',
        'park',
      ];
      // Via points live on real shared footways. Both circuits begin
      // at the same stair so they can use the same partial walk ledger.
      shoreTrip = {
        ko: '양화 강변길',
        en: 'Yanghwa loop',
        tour: [
          'park',
          'store',
          [592121335, 7],
          'pier',
          'willow',
          'bank',
          [592121344, 0],
          'cafe',
          'south',
          'meadow',
          'park',
        ],
        camera: { center: [-269, 6, 108], yaw: 0.852, pitch: 0.93, distance: 894, zoom: 0.79 },
      };
      landmark('양화대교', 'Yanghwa Bridge', [309, 18, 0]);
      landmark('망원한강공원', 'Mangwon riverbank', [410, 20, -569]);
      center = [-82, 10, -14];
      view = [0.97, 0.65, 850];
      wood = [
        892361574, 892361575, 892361579, 892361580, 892361581, 892361582, 892361583, 892361584, 892361585,
        892361586,
      ];
      lawns = [];
      structures = [304321884, 304321894, 338579979, 468231891, 892361576, 892361587];
    }
    return {
      key,
      nodeul,
      data,
      center,
      view,
      ground,
      way,
      outline,
      edges,
      knots,
      tracks,
      clearances,
      byId,
      names,
      landmarks,
      wood,
      lawns,
      structures,
      tour,
      shoreTrip,
      urban,
      banks: [...data.banks, ...data.islets].map((q) => polygon(pairs(q))),
    };
  }
  S.HanParks = Object.freeze({
    create,
    frame,
    nodeulFrame,
    nodeulStand,
    seonyuFrame,
    filterDeck,
    coordinate,
    polygon,
    pairs,
    inside,
    edgePoint,
    mix,
    gap,
    clamp,
  });
})(globalThis.HWMStudio);
