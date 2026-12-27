/* A virtual sightseeing loop on the main channel beside each island.
 * Coordinates are local scene metres. No service timetable or GPS feed. */
(function (S) {
  'use strict';
  const H = S.HanGeo,
    P = S.HanParks;
  const { pi, tau, M, up, add } = H;
  const wrap = (a, b) => a - b * Math.floor(a / b);
  const routes = new WeakMap();
  function course(g) {
    if (routes.has(g)) return routes.get(g);
    const [slope, near, far, west, east, start] = g.nodeul
      ? [0.47, -264, -387, -290, 645, -126]
      : [0.78, -201, -501, -480, 504, 48];
    const yaw = Math.atan(slope);
    const root = P.frame(west, west * slope + (near + far) * 0.5, yaw);
    const length = (east - west) * Math.hypot(1, slope);
    const radius = ((near - far) * 0.5) / Math.hypot(1, slope);
    const half = length + pi * radius;
    const reach = half * 2;
    const origin = (start - west - Math.sin(yaw) * -radius) * Math.hypot(1, slope);
    function point(d) {
      const r = wrap(d, reach),
        sign = r < half ? 1 : -1;
      const i = sign > 0 ? r : r - half;
      const theta = Math.max(0, i - length) / radius;
      const x = (sign > 0 ? 0 : length) + sign * (Math.min(i, length) + radius * Math.sin(theta));
      const z = sign * radius * Math.cos(theta);
      const angle = yaw - theta - (sign < 0 ? pi : 0);
      const p = root.point(x, z, 0);
      return { p, yaw: angle };
    }
    const path = { radius, length, half, reach, origin, point };
    routes.set(g, path);
    return path;
  }

  // Use one clock for the bridge view, water, map and deck cameras.
  // Roll is small on the river. Hull pitch follows the longer swell.
  const speed = 4.83;
  function sample(g, t) {
    const line = course(g);
    const d = line.origin + speed * t;
    const { p, yaw } = line.point(d);
    p[1] = 0.037 * Math.sin(1.41 * t) + 0.019 * Math.sin(2.61 * t + 0.29);
    const pitch = 0.0027 * Math.sin(0.78 * t) + 0.0011 * Math.cos(1.83 * t);
    return { p, yaw, pitch, d };
  }
  function wake(g, d) {
    const { point } = course(g);
    // Centreline samples from the bow to the fading foam beyond the stern.
    const path = new Float32Array(12);
    for (let i = 0; i < 6; i++) {
      const { p } = point(d + 17 - 18 * i);
      path[2 * i] = p[0];
      path[2 * i + 1] = p[2];
    }
    return path;
  }

  function ship(fine = true) {
    const m = H.writer();
    const side = [
      [-16.65, 2.82],
      [-15.61, 3.57],
      [-13.94, 3.78],
      [8.5, 3.78],
      [11.74, 3.43],
      [14.8, 2.38],
      [16.76, 1.27],
      [18.07, 0.14],
    ];
    const outline = side.map(([x, z]) => [x, -z]).concat([...side].reverse());
    const white = 0xf1efe5,
      ocean = 0x224965,
      navy = 0x172e41,
      cream = 0xd9d9cd,
      orange = 0xe45825;
    const silver = 0xa1abb1,
      rope = 0x8f836c,
      teak = 0xb28d63;
    const { box, beam, rod, quad } = m;
    const rail = (a, b, r = 0.033, c = silver) => rod(a, b, r, c, M.steel, 5);
    const lamp = (x, y, z, c = 0xffe49a) => box([x, y, z], 0.244, 0.087, 0.102, c, M.headlamp);
    // Flared bow, three rubbing strakes, broad deck and a raised coaming.
    const rings = [
      [-0.18, 0.797, navy],
      [0.27, 0.897, ocean],
      [0.63, 0.945, 0x2e8390],
      [0.76, 0.952, white],
      [0.931, 0.973, navy],
      [1.058, 1, white],
      [1.315, 1, 0xb8aa91],
    ];
    const corner = ([x, z], h, r) => [x * (x > 0 ? 0.735 + 0.265 * r : r), h, r * z];
    for (let j = 1; j < rings.length; j++) {
      const [y, w, c] = rings[j - 1],
        [h, r] = rings[j];
      for (let i = 0; i < outline.length; i++) {
        const a = outline[i],
          b = outline.at(i - 1);
        quad(corner(a, y, w), corner(b, y, w), corner(b, h, r), corner(a, h, r), c, M.steel);
      }
    }
    m.sheet(outline, 1.316, teak, M.deck);
    m.walls(outline, 1.286, 0.184, white, M.steel);
    function barrier(line, y) {
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1],
          b = line[i];
        const n = fine ? Math.ceil(P.gap(a, b) / 1.37) : 1;
        for (let j = 0; j < n; j++) {
          const p = P.mix(a, b, j / n);
          rail(H.at(p, y), H.at(p, y + 1.051), 0.035, white);
        }
        for (const level of fine ? [0.21, 0.451, 0.697, 1.047] : [1.047])
          rail(H.at(a, y + level), H.at(b, y + level), level > 1 ? 0.053 : 0.016, level > 1 ? teak : silver);
      }
    }
    barrier([...outline, outline[0]], 1.34);
    // The lower saloon, upper deck and the forward wheelhouse.
    box([-1.68, 1.311, 0], 25.61, 2.246, 5.687, white, M.steel);
    box([-1.72, 3.541, 0], 26.39, 0.182, 6.674, white, M.steel, 0, teak, true);
    box([7.826, 3.705, 0], 5.159, 1.845, 4.136, white, M.steel);
    box([7.799, 5.55, 0], 5.735, 0.167, 4.631, ocean, M.steel, 0, cream, true);
    const deck = [
      [-14.76, -3.24],
      [10.95, -3.24],
      [10.95, 3.24],
      [-14.76, 3.24],
      [-14.76, -3.24],
    ];
    barrier(deck, 3.723);
    for (const s of [-1, 1]) {
      box([-1.77, 1.639, 2.861 * s], 25.398, 0.284, 0.048, ocean, M.steel);
      box([-1.66, 1.981, 2.856 * s], 25.512, 1.334, 0.037, navy, M.steel);
      box([-1.714, 3.497, 3.356 * s], 26.31, 0.121, 0.067, 0x2f818f, M.steel);
      box([7.82, 4.269, 2.082 * s], 5.07, 1.076, 0.04, navy, M.steel);
      for (let i = 0, n = fine ? 16 : 1; i < n; i++) {
        const w = 25.317 / n;
        const x = -14.347 + w * (i + 0.5);
        box([x, 2.05, 2.89 * s], w - 0.109, 1.18, 0.035, 0x7e9eaa, M.salon);
        if (fine && i % 3 === 1) box([x, 3.425, 3.12 * s], 0.692, 0.071, 0.087, 0xffe3aa, M.headlamp);
      }
      for (let i = 0; i < 3; i++)
        box([6.224 + 1.607 * i, 4.34, 2.109 * s], 1.512, 0.938, 0.038, 0x76a0ae, M.salon);
      box([s > 0 ? 11.146 : -14.516, 2.031, 0], 0.042, 1.224, 5.561, 0x6690a6, M.salon);
      box([10.452, 4.36, s * 1.01], 0.116, 0.999, 1.91, 0x6f94a5, M.salon);
      lamp(9.844, 5.61, 2.36 * s, s < 0 ? 0xff5042 : 0x4ddc91);
      for (const x of [-12.82, -7.44, -0.46, 5.71, 10.42]) {
        const z = s * (x > 9 ? 3.68 : 3.83);
        rail([x, 2.35, z - 0.079 * s], [x + 0.24, 0.91, z], 0.028, rope);
        rod([x + 0.293, 0.354, z], [x + 0.212, 1.32, z], 0.16, navy, M.steel, 7, 0.163, true);
        rail([x + 0.236, 1.06, z], [x + 0.23, 1.12, z], 0.171, 0xca9e63);
      }
    }
    // Mast and radar fit below both modelled bridges.
    rail([7.36, 5.69, 0], [7.36, 6.717, 0], 0.083, white);
    box([7.36, 6.382, 0], 0.216, 0.12, 1.583, cream, M.steel);
    lamp(7.36, 6.717, 0);
    for (const s of [-1, 1]) {
      rail([16.25, 1.34, 0.914 * s], [16.25, 1.76, 0.914 * s], 0.099, navy);
      rail([15.99, 1.749, 0.914 * s], [16.51, 1.749, 0.914 * s], 0.072, navy);
      box([-12.4, 3.71, s * 1.496], 2.14, 0.702, 1.05, white, M.steel);
      lamp(-14.88, 3.58, s * 3.1);
    }

    // Open observation deck. Rows face forward, with a centre aisle.
    const shades = [0xc95a38, 0xe4d4bd, 0x529797, 0x3e5a71, 0xe6b14b, 0xb2c6d3];
    for (const side of [-1, 1]) {
      const z = 1.613 * side;
      for (let j = 0; j < 8; j++) {
        const x = -8.393 + j * 1.488;
        box([x, 4.071, z], 0.544, 0.099, 1.756, teak, M.wood);
        box([x - 0.286, 4.13, z], 0.083, 0.472, 1.756, teak, M.wood);
        if (!fine) continue;
        for (const v of [-0.733, 0.733]) {
          rail([x, 3.714, z + v], [x, 4.111, z + v], 0.044, navy);
          rail([x - 0.224, 4.132, z + v], [x - 0.282, 4.593, z + v], 0.034, navy);
        }
        for (let i = 0; i < 2; i++) {
          const n = 2 * j + i + (side + 1) * 3;
          if ((n * 31) % 11 < 7) continue;
          const u = z + (i - 0.5) * 0.739;
          const a = 4.629 + 0.115 * Math.cos(n * 61);
          const skin = n % 3 === 0 ? 0xb47c5c : 0xcfa68d;
          for (const q of [-1, 1]) {
            const k = u + q * 0.108;
            rod([x, 4.194, k], [x + 0.413, 4.165, k], 0.096, navy, 0, 6, 0.08);
            rod([x + 0.42, 4.166, k], [x + 0.469, 3.751, k], 0.081, navy, 0, 6, 0.06);
            rod(
              [x, a - 0.011, u + q * 0.205],
              [x + 0.121, 4.276, u + q * 0.215],
              0.07,
              skin,
              0,
              6,
              0.051,
              true,
            );
          }
          rod([x, 4.153, u], [x, a, u], 0.184, shades[n % shades.length], 0, 7, 0.212, true);
          rod([x + 0.034, a, u], [x + 0.061, a + 0.228, u], 0.101, skin, 0, 7, 0.109, true);
          rod([x + 0.03, a + 0.139, u], [x + 0.03, a + 0.268, u], 0.119, 0x392e28, 0, 7, 0.089, true);
        }
      }
      if (fine) {
        for (let j = 0; j < 7; j++)
          box([-12.4, 3.798 + 0.077 * j, 2.036 * side], 1.86, 0.037, 0.019, navy, M.steel);
        for (const [x, y, z] of [
          [12.5, 2.01, 3.148],
          [-12.6, 4.273, 3.285],
          [-1.6, 2.084, 3.809],
        ]) {
          const p = (a) => [x + 0.369 * Math.cos(a), y + 0.369 * Math.sin(a), z * side];
          for (let j = 0; j < 20; j++)
            rail(p((tau * j) / 20), p((tau * (j + 1)) / 20), 0.082, j % 5 === 1 ? white : orange);
        }
      }
    }
    const canvas = 0xf1ecdd;
    for (const x of [-9.396, -5.57, -1.744]) {
      for (const s of [-1, 1]) rail([x, 3.72, 2.659 * s], [x, 5.814, 2.659 * s], 0.059, white);
      beam([x, 5.8, -2.814], [x, 5.8, 2.814], 0.127, 0.077, ocean);
    }
    for (const s of [-1, 1]) {
      const a = [-9.774, 5.846, 2.911 * s],
        b = [-1.259, 5.846, 2.911 * s];
      quad(a, b, [-1.259, 6.206, 0], [-9.774, 6.206, 0], canvas, M.steel, H.unit([0, 1, s * 0.125]));
      beam(a, b, 0.079, 0.133, 0x2b6072);
    }
    // A recessed companionway with handrails at the stern.
    for (let i = 0; i < 9; i++)
      box([-16.4 + 0.233 * i, 1.47 + i * 0.247, 0], 0.238, 0.145, 1.672, teak, M.wood);
    for (const s of [-1, 1]) {
      beam([-16.44, 1.46, 0.862 * s], [-14.502, 3.687, 0.862 * s], 0.132, 0.212, navy);
      rail([-16.44, 2.421, 0.862 * s], [-14.502, 4.636, 0.862 * s], 0.052, white);
    }
    return m.finish();
  }

  // The bridge corridors have narrow openings for an orbiting camera.
  // Ease onto the vessel axis and lower the lens before the road deck.
  function crossing(g, p) {
    let gap = Infinity;
    const [x, , z] = p;
    for (const id of g.nodeul ? [946008036, 946008042] : [657857607, 657857576]) {
      const line = g.byId.get(id)?.points ?? g.way(id).map((xz) => H.at(xz, 10.1));
      for (let i = 1; i < line.length; i++) {
        const [a, , b] = line[i - 1],
          [c, , d] = line[i];
        gap = Math.min(gap, P.edgePoint([x, z], [a, b], [c, d]).d);
      }
    }
    return gap;
  }
  function follow(g, subject, time, camera, w, h, shift, sight, bounds = null) {
    // Short portrait screens have two controls above the boat. Frame the
    // wheelhouse inside the unobstructed height, even under the bridge.
    const room = bounds && w < h ? bounds : null;
    if (room) shift = [0, (room.top + room.bottom) / (2 * h) - 0.5];
    const tight = room ? P.clamp(1 - ((room.bottom - room.top) * 1.57) / h) : 0;
    const { p, yaw, pitch } = subject.at(time);
    const C = S.HanCamera;
    const rig = { ...camera, mode: 'orbit' };
    const facing = yaw + pi * 0.5;
    if (subject.vessel === 'cruise') {
      const gain = P.clamp((1.39 * h) / w, 0.78, 2.28);
      const range = P.clamp(camera.distance * gain, 26, 114);
      const a = P.clamp((range + 106 - crossing(g, p)) / 71);
      const t = a * a * (3 - 2 * a);
      const toward = Math.cos(camera.yaw) > 0 ? 0 : pi;
      const turnDelta = t * Math.atan2(Math.sin(toward - camera.yaw), Math.cos(toward - camera.yaw));
      rig.yaw = facing + camera.yaw + turnDelta;
      rig.center = add(p, up, 2.45);
      rig.indoor = 1;
      rig.pitch = (1 - t) * camera.pitch + 0.069 * t;
      rig.distance = (1 - t) * range + 41 * t;
    } else {
      const stern = subject.vessel === 'wake';
      const x = stern ? -13.754 + 2.34 * tight : 12.22;
      const look = camera.yaw;
      rig.pitch =
        P.clamp(camera.pitch - (stern ? 0.251 : 0.071) * tight, -0.69, 0.84) -
        pitch * Math.cos(look) * (stern ? -1 : 1);
      rig.yaw = facing + (stern ? pi : 0) + look;
      const origin = P.frame(p[0], p[2], yaw).point(x, 0, p[1] + (stern ? 5.397 : 3.025) + x * pitch);
      const forward = [
        Math.sin(rig.yaw) * Math.cos(rig.pitch),
        -Math.sin(rig.pitch),
        -Math.cos(rig.yaw) * Math.cos(rig.pitch),
      ];
      rig.distance = 13;
      rig.indoor = 1;
      rig.center = add(origin, forward, rig.distance);
      rig.aperture = P.clamp(camera.distance, 0.54, 1.39);
    }
    return C.optic(g, rig, {}, w, h, false, shift);
  }
  function vistas(g) {
    const rows = [
      [
        'cruise',
        '강 위 유람선',
        'River cruise',
        2.28,
        0.236,
        43,
        g.nodeul ? '노들섬과 한강대교' : '선유도와 양화대교',
        g.nodeul ? 'Nodeul and Hangang Bridge' : 'Seonyudo and Yanghwa Bridge',
      ],
      [
        'bow',
        '뱃머리',
        'At the bow',
        0,
        0.076,
        1.032,
        '앞 갑판에서 보는 다리',
        'Looking ahead from the foredeck',
      ],
      [
        'wake',
        '뒤쪽 전망석',
        'Stern deck',
        0.08,
        0.242,
        1.056,
        '배 뒤로 퍼지는 물살',
        'Looking back at the wake',
      ],
    ];
    const line = course(g);
    const channel = Array.from({ length: 216 }, (_, i) => line.point((line.reach * i) / 216).p);
    return rows.map(([key, ko, en, yaw, pitch, distance, note, detail]) => {
      const visitor = { channel, vessel: key, at: (t) => sample(g, t) };
      const anchor = visitor.at(0).p;
      return { key, ko, en, note, detail, yaw, pitch, distance, visitor, anchor, center: anchor };
    });
  }

  S.HanCruise = Object.freeze({ course, sample, ship, wake, speed, vistas, follow });
})(globalThis.HWMStudio);
