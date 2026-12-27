/* Bridge decks and circulation are drawn at their own elevations.
 * Traffic is decorative. Only HanParks's pedestrian graph is routable. */
(function (S) {
  'use strict';
  const { M, up, at, add, along, ribbon, frame, length, unit, sub, cross } = S.HanGeo;
  const { mix, gap } = S.HanParks;
  const rail = S.HanCity.rail;
  function shift(points, d, height = 0) {
    return ribbon(points, 0, d, height).map((s) => s[0]);
  }
  // At Yanghwa the two carriageways have different approaches.
  // Count the aligned pier stations from each approach's own phase.
  const gate = Object.freeze({ first: 15, last: 18, step: 39.6, foot: 6.8 });
  const phaseAt = (west) => (west ? 13.8 : 9.6);
  function highwayPier(m, f, h, width, paint, gateEnd, green) {
    const p = f.point;
    const cap = gateEnd ? 5.41 : 3.94;
    const foot = gateEnd ? gate.foot : 6.23;
    const pale = gateEnd ? 0xb6b2a8 : green ? 0xc4c0b5 : 0xbbb5a8;
    const box = (y, w, height, d, c, mat = M.pier, z = 0, x = 0) =>
      m.box(p(x, z, y), w, height, d, c, mat, f.yaw, c, true);
    box(-0.63, foot, 1.51, width * 0.7, 0x93938c);
    box(0.854, foot + 0.084, 0.21, width * 0.707, 0xb6b1a1);
    // Octagonal shafts flare into a transverse cap. Coloured bearing
    // shoes sit between the cap and the underside of the steel girders.
    for (const s of [-1, 1]) {
      const z = width * 0.232 * s;
      const half = gateEnd ? 1.81 : 1.27;
      const d = gateEnd ? 1.74 : 1.408;
      const corners = (scale, y) => {
        const bevel = 0.31;
        return [
          [-half + bevel, -d],
          [half - bevel, -d],
          [half, -d + bevel],
          [half, d - bevel],
          [half - bevel, d],
          [-half + bevel, d],
          [-half, d - bevel],
          [-half, -d + bevel],
        ].map(([x, b]) => p(x * scale, b * scale + z, y));
      };
      const bottom = corners(gateEnd ? 0.84 : 1, 0.976);
      const head = corners(1, h - 4.211);
      const neck = corners(1.376, h - 3.334);
      for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8;
        m.quad(bottom[i], head[i], head[j], bottom[j], pale, M.pier);
        m.quad(head[i], neck[i], neck[j], head[j], 0xbdb8ac, M.pier);
      }
      box(1.04, 2 * half + 0.11, 0.337, 2 * d + 0.11, 0xb0a797, M.pier, z);
      for (const b of [-1, 1]) {
        const at = z + 0.114 * width * b;
        box(h - 2.428, 1.79, 0.218, 1.356, 0x46544c, M.steel, at);
        box(h - 2.226, 1.31, 0.676, 0.831, paint, M.steel, at);
        box(h - 1.771, 1.956, 0.213, 1.423, 0x37493d, M.steel, at);
      }
    }
    box(h - 3.511, cap, 1.134, width * 0.886, pale);
    box(h - 2.54, cap + 0.111, 0.166, width * 0.91, 0x909189);
    for (const side of [-1, 1]) {
      box(h - 2.598, cap + 0.192, 0.113, 0.146, 0xddcd99, M.bulb, width * 0.442 * side);
      if (gateEnd) {
        for (const s of [-1, 1]) {
          const x = s * (cap * 0.5 + 0.067);
          box(h - 3.221, 0.115, 0.61, 0.664, 0x293d3b, M.steel, side * width * 0.368, x);
          box(h - 3.137, 0.159, 0.393, 0.412, 0xffb863, M.beacon, side * width * 0.368, x + 0.059 * s);
        }
      }
    }
  }
  // Longitudinal plate girders and the smaller floor beams below the
  // two traffic decks. Keep their bottom faces above the cruise envelope.
  function underframe(m, points, width, green) {
    const steel = green ? 0x679043 : 0x628578;
    const dark = green ? 0x45653f : 0x3c5955;
    const track = S.HanTransit.track(points);
    const rib = (p, q, w, h, c, mat = M.steel) => m.beam(p, q, w, h, c, mat, false);
    for (const sign of [-1, 1]) {
      for (const side of [0.425, 0.161]) {
        const z = width * sign * side;
        const web = shift(points, z, -1.539);
        for (let i = 1; i < web.length; i++) {
          const a = web[i - 1],
            b = web[i];
          rib(a, b, 0.23, 0.721, steel);
          rib(add(a, up, -0.356), add(b, up, -0.356), 0.59, 0.079, dark);
        }
      }
      const border = shift(points, sign * (width * 0.5 + 0.184), -0.81);
      for (let i = 1; i < border.length; i++) {
        const a = border[i - 1],
          b = border[i];
        rib(a, b, 0.277, 1.455, steel);
        rib(add(a, up, -0.688), add(b, up, -0.688), 0.558, 0.144, dark);
      }
    }
    along(
      points,
      5.418,
      (p, yaw, s) => {
        const at = frame(p[0], p[2], yaw).point;
        const y = p[1] - 1.705;
        rib(at(0, -width * 0.433, y), at(0, width * 0.433, y), 0.17, 0.304, dark);
        if (Math.round(s / 5.418) % 2) return;
        for (const sign of [-1, 1]) {
          const z = width * sign;
          rib(at(0, z * 0.443, y - 0.049), at(0, z * 0.568, y + 1.079), 0.213, 0.212, steel);
          const [q, b] = track.at(Math.min(track.length, s + 5.395));
          const finish = frame(q[0], q[2], b).point;
          rib(at(0, z * 0.429, y - 0.078), finish(0, z * 0.154, q[1] - 1.78), 0.152, 0.173, dark);
        }
      },
      2.115,
    );
  }
  // The surveyed footprint strays several metres outside the two mapped
  // footways at bends. Fit the cantilevers and fascia to the actual paths
  // and preserve the daylight gap between the independent decks.
  function fascia(m, margin, west, green) {
    const side = west ? -1 : 1,
      out = green ? (west ? 1.5 : 1.625) : 1.6;
    const deck = green ? 0xa39e91 : 0x9b9b95;
    const web = green ? 0x78974a : 0x729288;
    const flange = green ? 0xe5bd4e : 0x455e5a;
    const post = green ? 0x547636 : 0x45675f;
    const bias = side * (out - 0.19);
    m.strip(margin, 4.309, deck, M.concrete, -0.079, side * (out - 2.009), 0.331, deck);
    m.strip(margin, 0.21, web, M.steel, -0.391, bias, 1.444, web);
    m.strip(margin, 0.46, flange, M.steel, -1.769, bias, 0.117, flange);
    m.strip(margin, 0.177, post, M.steel, -0.421, side * (out + 0.026), 0.099, post);
    const edge = shift(margin, bias);
    along(
      edge,
      5.418,
      ([x, y, z], yaw) => {
        const at = frame(x, z, yaw).point;
        const top = at(0, 0.241 * side, y - 0.418);
        const bottom = at(0, 0.097 * side, y - 1.762);
        m.beam(bottom, top, 0.144, 0.27, post, M.steel, false);
        m.beam(add(bottom, up, 0.23), at(0, -side * 3.758, y - 1.69), 0.118, 0.323, post, M.steel, false);
        m.beam(
          at(0, -side * 0.178, y - 1.473),
          at(0, -side * 1.784, y - 0.391),
          0.123,
          0.118,
          post,
          M.steel,
          false,
        );
      },
      2.276,
    );
  }
  // The white tied arches over the north channel at Yanghwa stand on
  // the piers three bays apart. A pair of outer girders and a closely
  // spaced centre pair follow their own mapped carriageways.
  function yanghwaArch(m, points, width, west) {
    const span = gate.step * (gate.last - gate.first);
    const origin = phaseAt(west) + gate.step * gate.first;
    const track = S.HanTransit.track(points);
    const edge = width * 0.5 - 0.049;
    const white = 0xe7e6dd,
      offwhite = 0xbfc6c6;
    function base(x, side, h) {
      const [p, b] = track.at(origin + span * x);
      return frame(p[0], p[2], b).point(0, edge * side, p[1] + h);
    }
    function arc(x, side, rise = 0) {
      const curve = 4 * x * (1 - x);
      return base(x, side, 1.205 + 17.336 * curve + rise);
    }
    for (const side of [-1, 1]) {
      for (const x of [0, 1]) {
        const step = x === 0 ? 1 : -1;
        const root = base(x, side, 0.732);
        const toe = base(x + step * 0.027, side, 0.776);
        m.beam(root, toe, 1.057, 1.72, offwhite, M.plate);
        m.beam(base(x - step * 0.036, side, 0.523), add(root, up, 1.345), 1.132, 0.435, white);
      }
      for (let i = 0; i < 40; i++) {
        const x = i / 40,
          y = (i + 1) / 40;
        const girder = (h, w, d, c, mat = M.steel) =>
          m.beam(arc(x, side, h), arc(y, side, h), w, d, c, mat, false);
        m.beam(base(x, side, 0.813), base(y, side, 0.813), 0.379, 0.478, 0x909b9b, M.steel, false);
        girder(0, 0.965, 1.98, white, M.plate);
        girder(1.007, 1.161, 0.143, white);
        girder(-1.011, 1.136, 0.126, offwhite);
        girder(1.098, 0.161, 0.067, 0xb2c1c7, M.trail);
        if (i % 4 === 1 || i % 4 === 2) continue;
        for (const q of [-1, 1]) {
          const foot = base(x, side, 0.51),
            end = arc(x + q * 0.016, side, -0.718);
          if (x < 0.111 || x > 0.889) continue;
          m.rod(foot, end, 0.068, 0xa4abac, M.steel, 5, 0.074);
          m.rod(foot, add(mix(foot, end, 0.126), up, 0.337), 0.139, 0x8a9597, M.steel, 6, 0.117);
        }
      }
    }
    for (let i = 0; i < 12; i++) {
      const x = (8 + 2 * i) / 40,
        y = x + 0.05;
      const p = arc(x, 1),
        q = arc(x, -1);
      m.beam(p, q, 0.481, 0.495, white, M.steel, false);
      for (const side of [-1, 1])
        m.beam(arc(x, side, -0.073), arc(y, -side, -0.073), 0.282, 0.284, 0xc8ceca, M.steel, false);
    }
    // Rectangular bridge name panels face upriver and downriver.
    const [p, yaw] = track.at(origin + span * 0.5);
    const outside = west ? -1 : 1;
    const f = frame(p[0], p[2], yaw);
    const turn = yaw + (west ? Math.PI : 0);
    for (const [x, c] of [
      [0, 0x255845],
      [0.187, 0x205d64],
    ]) {
      const z = outside * (edge + 4.23 + x);
      m.box(f.point(0, z, p[1] - 1.268), 5.74, 1.344, 0.196, c, M.steel, turn);
    }
    S.HanSigns.sign(m, f.point(0, outside * (edge + 4.529), p[1] - 0.615), turn, 39, 4.749);
    for (const side of [-1, 1]) {
      m.beam(
        f.point(2.55 * side, outside * (edge + 2.78), p[1] - 0.676),
        f.point(2.55 * side, outside * (edge + 4.398), p[1] - 0.676),
        0.151,
        0.168,
        offwhite,
      );
    }
  }

  // Granite entrance posts face the south approach to Hangang Bridge.
  function plaque(m, margin, west) {
    const [p, axis] = S.HanTransit.track(margin).at(0.5);
    const f = frame(p[0], p[2], axis);
    const y = p[1] + 0.102,
      outer = (west ? -1 : 1) * 1.956;
    const theta = axis + Math.PI / 2;
    const center = f.point(0, outer, y);
    const face = frame(center[0], center[2], theta).point;
    const stone = 0xb9b9b4;
    function block(w, h, d, e, c = stone) {
      m.box(face(0, 0, y + e), w, h, d, c, M.granite, theta, 0xcacac1, true);
    }
    block(1.015, 0.362, 0.959, -0.305);
    block(0.813, 0.766, 0.708, 0);
    block(0.79, 0.047, 0.675, 0.746, 0x696760);
    block(0.808, 1.091, 0.702, 0.779, 0xceccc4);
    block(0.741, 0.04, 0.636, 1.853, 0x716e69);
    block(0.764, 0.379, 0.649, 1.882);
    block(0.596, 0.141, 0.606, 2.261, 0xafb1aa);
    block(0.552, 0.057, 0.541, 2.401, 0xb8b9b3);
    m.box(face(0, 0.353, y + 1.757), 0.348, 0.441, 0.059, 0x807e7a, M.granite, theta);
    m.box(face(0, 0.366, y + 1.777), 0.309, 0.406, 0.079, 0xb3b3af, M.granite, theta);
    m.box(face(0, 0.359, y + 0.593), 0.332, 0.906, 0.05, 0x80684e, M.steel, theta);
    m.box(face(0, 0.39, y + 0.616), 0.285, 0.854, 0.031, 0x27272b, M.steel, theta);
    S.HanSigns.sign(m, face(0, 0.411, y + 1.038), theta, 38, 0.266, 0xdcd2aa, 0.862);
    // Short return of the stone balustrade and low planting beside the
    // portal. Keep the sloping paths and the stair landing clear.
    const side = west ? -1 : 1;
    const box = (x, z, h, w, d, r, c, mat = M.granite) =>
      m.box(f.point(x, z * side, y + h), w, r, d, c, mat, axis);
    const n = west ? 16 : 21,
      step = 0.364,
      extent = n * step;
    box(0.132, 2.24 + extent * 0.5, -0.196, 0.371, extent + 0.288, 0.31, 0xaaa192);
    box(0.132, 2.24 + extent * 0.5, 0.783, 0.244, extent + 0.31, 0.199, stone);
    for (let i = 1; i <= n; i++) {
      const z = 2.21 + i * step;
      const thick = i % 6 === 0 || i === n;
      box(
        0.132,
        z,
        0.104,
        thick ? 0.259 : 0.157,
        thick ? 0.301 : 0.152,
        thick ? 0.926 : 0.682,
        thick ? 0xa7a598 : stone,
      );
    }
    box(-0.97, 2.36 + extent * 0.5, -0.107, 1.571, extent - 0.143, 0.182, 0x675740, M.soil);
    box(-1.69, 2.36 + extent * 0.5, -0.108, 0.158, extent - 0.036, 0.246, 0x9f9c93);
    const rand = S.HanGeo.random(west ? 340 : 151);
    for (let i = 0; i < n * 2; i++) {
      const p = f.point(-0.537 - rand() * 0.79, side * (2.53 + step * 0.48 * i), y + 0.077);
      const h = 0.308 + rand() * 0.327;
      for (let j = 0; j < 3; j++)
        S.HanGreen.card(m, p, 0.869, h, axis + j * 1.063, 0xcbce98, j === 0 ? 3 : 4);
    }
    return center;
  }
  function supports(m, pts, width, span, paint = 0x407478, phase = 12, kind = '') {
    along(
      pts,
      span,
      (p, yaw, s) => {
        const f = frame(p[0], p[2], yaw);
        const h = p[1];
        if (kind) {
          const index = Math.round((s - phase) / span);
          const arch = kind === 'yanghwa';
          if (arch && index > gate.first && index < gate.last) return;
          const gateEnd = arch && (index === gate.first || index === gate.last);
          return highwayPier(m, f, h, width, paint, gateEnd, arch);
        }
        m.box(f.point(0, 0, -0.6), 6.9, 2.35, width * 0.7, 0xa7a69b, 0, yaw);
        for (const j of [-1, 1])
          m.box(f.point(0, width * 0.23 * j, 1.6), 3.3, h - 4.45, 3.4, 0xbdb7aa, 0, yaw);
        m.box(f.point(0, 0, h - 3.15), 4.25, 1.3, width * 0.84, 0xb2a997, 0, yaw);
        m.box(f.point(0, 0, h - 1.9), 3.5, 0.57, width * 0.76, paint, M.steel, yaw);
      },
      phase,
    );
  }
  function road(m, { points, start, end, core }, width, dark, west, stops) {
    const median = west ? 1 : -1;
    m.strip(points, width, 0x53575b, width > 14 ? M.express4 : M.express3, 0, 0, 1.46, dark);
    // Only the lengths of viaduct beyond the original abutments
    // need new piers. Do not shift the spans over the towpaths.
    for (const run of [start, end]) {
      if (run === start && width > 14) continue;
      along(
        run,
        34,
        ([x, y, z], yaw) => {
          if (y < 7.03) return;
          m.box([x, -0.3, z], 2.4, y - 1.28, width * 0.44, 0xb8b5a8, M.stone, yaw);
          m.box([x, y - 2.39, z], 3.2, 0.97, width * 0.76, 0xafb1a6, M.concrete, yaw);
        },
        17,
      );
    }
    for (const j of [-1, 1]) {
      const curb = j !== median;
      // Extend asphalt into the boarding bay and leave a taper on each
      // end. The outer wheels take this line before the doors arrive.
      if (curb) m.strip(core, 0.86, 0x55595e, M.stone, -0.011, j * (width / 2 + 0.385), 0.18);
      const segments = curb ? S.HanTransit.split(core, stops, -35, 35) : [core];
      for (const path of segments) {
        m.strip(path, 0.39, 0xb2ada3, M.stone, 0.63, j * (width / 2 - 0.21), 0.63);
        m.strip(path, 0.143, curb ? 0xeee9dc : 0xf0bc4a, M.paint, 0.017, j * (width / 2 - 0.79));
      }
    }
    along(
      shift(core, median * (width * 0.5 - 0.22)),
      38,
      (p, yaw) => {
        const f = frame(p[0], p[2], yaw);
        const base = p[1];
        m.rod(p, f.point(0, 0, base + 8.4), 0.168, 0x6c7373, M.steel, 6, 0.097);
        m.beam(f.point(0, 0, base + 8.4), f.point(0, median * -2.7, base + 9.1), 0.115, 0.13, 0x777c7b);
        m.box(f.point(0, median * -2.9, base + 8.91), 0.59, 0.21, 1.25, 0xffdf9e, M.bulb, yaw);
      },
      4,
    );
  }
  // Project the two ends of each carriageway onto the mapped abutments.
  // Using the nearest path vertex alone desynchronises the arch bays by
  // almost a whole span as the decks approach Nodeul.
  function hangangSpan(g, points, west) {
    const boundary = g.way(880047957);
    const axis = S.HanTransit.track(points);
    const start = axis.station(boundary[west ? 1 : 0]);
    const end = axis.station(boundary[west ? 2 : 3]);
    return { line: axis.section(start, end), start, end };
  }
  function hanging(m, points, width) {
    // Six arch bays on the Noryangjin side of Hangang Bridge.
    const span = length(points) / 6;
    const border = shift(points, width * 0.5 - 0.46);
    const opposite = shift(points, -(width * 0.5 - 0.46));
    const side = width * 0.5 - 0.46;
    for (let k = 0; k < 6; k++) {
      const line = (x, h, z) => {
        const path = z > 0 ? border : opposite;
        let s = span * (k + x);
        for (let i = 1; i < path.length; i++) {
          const d = gap(points[i - 1], points[i]);
          if (s <= d || i === path.length - 1) return add(mix(path[i - 1], path[i], s / d), up, h);
          s -= d;
        }
      };
      const point = (x, z) => line(x, 0.2 + 11.4 * 4 * x * (1 - x), z);
      for (let i = 0; i < 16; i++) {
        const u = i / 16,
          v = (i + 1) / 16;
        for (const t of [-side, side]) {
          const p = point(u, t),
            q = point(v, t);
          // Flanges, rivet seams and stiffeners on the silver arch plate.
          const edge = (z, h) => add(point(z, t), up, h);
          m.beam(p, q, 0.998, 1.176, 0xd1d0c8, M.plate, false);
          m.beam(edge(u, 0.609), edge(v, 0.609), 1.121, 0.095, 0xbabebd, M.steel, false);
          m.beam(edge(u, -0.575), edge(v, -0.575), 1.078, 0.104, 0xadada9, M.steel, false);
          m.beam(edge(u, 0.675), edge(v, 0.675), 0.184, 0.083, 0xaab6b6, M.trail, false);
          m.beam(edge(u, -0.581), edge(u, 0.638), 1.088, 0.088, 0xa4a4a2, M.steel, false);
          if (i > 1 && i < 15) {
            m.beam(line(u, 0.58, t), p, 0.253, 0.306, 0xb2b7b5, M.plate, false);
            for (const delta of [-1, 1])
              m.beam(edge(u, -0.958), edge(u + delta * 0.018, -0.337), 0.19, 0.163, 0xa1a8a5, M.steel, false);
          }
          if (i > 3 && i < 12) m.beam(p, point(v, -t), 0.35, 0.28, 0x9caea5, M.steel, false);
        }
        if (i >= 3 && i <= 13 && i % 2)
          m.beam(point(u, side), point(u, -side), 0.6, 0.67, 0xa1b7b0, M.steel, false);
      }
    }
    supports(m, points, width, span, 0x719190, 0.01, 'hangang');
  }
  function rails() {
    return [
      [
        [-1023, 27],
        [-276, -798],
      ],
      [
        [-997, 48],
        [-264, -788],
      ],
      [
        [-979, 72],
        [-253, -777],
      ],
      [
        [-952, 85],
        [-599, -327],
        [-533, -413],
        [-404, -590],
      ],
    ];
  }
  function railway(m, traffic) {
    for (const [r, line] of rails().entries()) {
      const p = line.map((xz) => at(xz, 12.9));
      const w = r === 3 ? 7.9 : 10;
      const hue = [0xc6cfcb, 0x387866, 0x278475, 0x3f776c][r];
      const n = Math.round(length(p) / 62),
        span = length(p) / n;
      m.strip(p, w, 0x767675, M.track, 0, 0, 1.68, hue);
      supports(m, p, w, span, hue, 1);
      for (const j of [-1, 1]) {
        const s = shift(p, j * w * 0.46);
        const top = shift(p, j * w * 0.37, 7.65);
        for (let i = 1; i < s.length; i++) {
          const a = s[i - 1],
            b = s[i],
            u = top[i - 1],
            v = top[i];
          const count = Math.max(1, Math.round(gap(a, b) / span));
          for (let c = 0; c < count; c++) {
            const unit = c / count,
              end = (c + 1) / count,
              t = 1 / (5 * count);
            const upper = (x, delta = j) => add(mix(u, v, x), crossOf(a, b), (delta - j) * w * 0.37);
            m.beam(mix(a, b, unit), upper(unit + t), 0.46, 0.55, hue, M.steel, false);
            m.beam(upper(end - t), mix(a, b, end), 0.46, 0.55, hue, M.steel, false);
            m.beam(upper(unit + t), upper(end - t), 0.51, 0.58, hue, M.steel, false);
            for (let q = 1; q < 5; q++) {
              const x = unit + q * t;
              m.beam(mix(a, b, x), upper(x), 0.4, 0.41, hue, M.steel, false);
              if (q < 4) {
                m.beam(upper(x), upper(x + t, -j), 0.35, 0.32, hue, M.steel, false);
                m.beam(
                  q % 2 ? upper(x) : mix(a, b, x),
                  q % 2 ? mix(a, b, x + t) : upper(x + t),
                  0.42,
                  0.47,
                  hue,
                  M.steel,
                  false,
                );
              }
            }
          }
        }
        for (const s of [-0.82, 0.82]) m.strip(p, 0.13, 0x534d4b, M.steel, 0.13, j * 2 + s);
      }
      if (r === 1 || r === 3) traffic.push({ points: p, kind: 'train', speed: r === 1 ? 14 : -17 });
    }
  }
  function crossOf(a, b) {
    return cross(unit(sub(b, a)), up);
  }
  function carriageways(g) {
    // The roundabout and long OSM road chords cut across the separately
    // mapped sidewalks. Offset the two carriageways from those sidewalks
    // instead, keeping the barriers on the carriageway side of both paths.
    const width = g.nodeul ? 15 : 12.13;
    const setback = width / 2 + (g.nodeul ? 2.35 : 2.28);
    const sidewalk = g.nodeul ? null : g.way(657857576).map((q) => at(q, 10.1));
    return [true, false].map((west) => {
      const margin = g.nodeul
        ? g.byId.get(west ? 946008036 : 946008042).points
        : west
          ? g.byId.get(657857607).points.slice().reverse()
          : sidewalk;
      const p = shift(margin, west ? setback : -setback);
      return { west, margin, p, width };
    });
  }
  function highway(g, m, traffic) {
    const lanes = carriageways(g);
    for (const { west, margin, p, width } of lanes) {
      const stops = S.HanTransit.platform(g, west, margin);
      const shape = S.HanTransit.approach(g, west, p);
      road(m, shape, width, g.nodeul ? 0x6a8980 : 0x659245, west, stops);
      underframe(m, p, width, !g.nodeul);
      fascia(m, margin, west, !g.nodeul);
      if (g.nodeul) {
        const k = west ? 6 : 5;
        const south = hangangSpan(g, p, west);
        hanging(m, south.line, width);
        plaque(m, margin, west);
        // Shorter east spans keep the north-bank trail between the piers.
        const step = west ? 37.8 : 36.4;
        const anchor = length(p.slice(0, k + 1));
        const first = step * Math.ceil((south.end + 13 - anchor) / step);
        const [tip, angle] = S.HanTransit.track(p).at(south.end);
        highwayPier(m, frame(tip[0], tip[2], angle), tip[1], width, 0x719190, false, false);
        supports(m, p.slice(k), width, step, 0x73857a, first, 'hangang');
      } else {
        // The two bridge sidewalks start at different bearings. Let the
        // south columns straddle the riverside walks on each bank path.
        supports(m, p, width, gate.step, 0x446746, phaseAt(west), 'yanghwa');
        yanghwaArch(m, p, width, west);
      }
      traffic.push({
        points: shape.points,
        core: shape.core,
        kind: 'road',
        speed: west ? -12.4 : 13.4,
        width,
        stops,
      });
    }
    if (g.nodeul) railway(m, traffic);
    else {
      const sidewalk = lanes[1].margin;
      for (const edge of S.HanYanghwa.frontage(shift(sidewalk, 1.5), false)) rail(m, edge, 1, 0x788880, 4);
      m.strip(sidewalk, 3.25, 0xa49289, M.walk, 0.12, 0, 0.79);
    }
    for (const row of g.tracks.filter((t) => t.kind === 'sidewalk')) {
      const p = row.points;
      const sides = m.strip(p, row.width, 0xbfa697, M.walk, 0.12, 0, 0.98, 0x798578);
      for (const j of [0, 1]) {
        let path = sides.map((q) => q[j]);
        if (g.nodeul) path = path.filter((q) => q[2] > -42 || q[2] < -164);
        const pieces = g.nodeul
          ? [path.filter((q) => q[2] > -42), path.filter((q) => q[2] < -164)]
          : [path.slice(0, 16), path.slice(17)];
        if (row.id === 657857607 && j === 1) pieces.push(...S.HanYanghwa.frontage(pieces.pop(), true));
        // The west bridge railing returns against the lift enclosure.
        // Keep the surface through the Sky Suite lobby entrance open.
        if (row.id === 946008036 && j === 0) {
          const span = pieces.pop(),
            index = span.length - 2;
          pieces.push(
            S.HanCity.shorten(span.slice(0, index + 1), 0, 3.478),
            S.HanCity.shorten(span.slice(index), 3.478, 0),
          );
        }
        for (const run of pieces)
          if (run.length > 1) {
            const west = row.id === 946008036;
            const board = g.nodeul ? (west ? j === 1 : j === 0) : row.id === 657857607 && j === 0;
            const landing = g.nodeul && !west && j === 1;
            const stops = traffic[g.nodeul && !west ? 1 : 0].stops;
            const bays = g.nodeul ? stops.filter((q) => q.p[2] < -164 && run[0][2] < -164) : stops;
            const spans = board
              ? S.HanTransit.split(run, bays, -11, 10)
              : landing
                ? S.HanTransit.split(
                    run,
                    bays.filter((q) => q.code === 'plantbus'),
                    -2.63,
                    9.25,
                  )
                : [run];
            // Do not bury the first vertical bar in the granite portal.
            for (const path of spans) {
              const besidePost = g.nodeul && !board && path[0][2] > 290;
              rail(m, besidePost ? S.HanCity.shorten(path, 1.039, 0) : path, 1.1, 0x526469, 3.6);
            }
          }
      }
    }
  }
  function white(g, m) {
    const arch = g.byId.get(270322121),
      access = g.byId.get(909082910);
    const paint = 0xf4f3e9,
      steel = 0xb1c2ca;
    for (const row of [arch, access, g.byId.get(270320113)]) {
      const p = row.points;
      const sides = m.strip(
        p,
        row.width,
        row === arch ? 0xc3bdac : 0xad8963,
        row === arch ? M.walk : M.deck,
        0.12,
        0,
        0.66,
        paint,
      );
      for (const j of [0, 1]) {
        const edge = sides.map((q) => q[j]);
        for (const part of row.kind === 'lookout' ? [] : [S.HanCity.shorten(edge, 2.37, 2.37)]) {
          if (part.length > 1) rail(m, part, 1.24, 0x8f8175, 1.8, 3);
        }
        if (row === arch)
          for (let i = 1; i < p.length; i++) {
            if (i > 1 && i < p.length - 1)
              m.beam(
                add(edge[i - 1], up, 0.13),
                add(edge[i], up, 0.13),
                0.22,
                0.18,
                0xded6c3,
                M.trail,
                false,
              );
            m.beam(add(edge[i - 1], up, -0.25), add(edge[i], up, -0.25), 0.42, 0.64, paint, M.steel, false);
          }
      }
      if (row !== arch) supports(m, p, row.width, 22, steel, 6);
    }
    const n = arch.points.length - 1;
    for (let side of [-1, 1]) {
      const outer = shift(arch.points, side * 1.72, -0.55);
      // One white arch with sloping ribs beneath the walkway. The long
      // approaches rest on the banks outside the main clear span.
      const i0 = 12,
        i1 = n - 13;
      const rib = (i) => {
        const x = (i - i0) / (i1 - i0);
        return add(outer[i], up, -0.6 - 12.4 * (1 - 2 * x) ** 2);
      };
      for (let i = i0; i < i1; i++) {
        m.beam(rib(i), rib(i + 1), 0.97, 1.18, paint, M.steel, false);
        if (i % 2 === 0) m.rod(rib(i), outer[i], 0.19, paint, M.steel, 7);
      }
      for (const i of [i0, i1]) {
        const [x, y, z] = rib(i);
        m.rod([x, -0.62, z], [x, Math.max(y + 0.28, 0.76), z], 1.95, 0xb1aca2, M.stone, 10, 1.36, true);
      }
      for (const i of [0, 6, 12, i1, 65, 71]) {
        const [x, , z] = outer[i];
        m.rod([x, -0.64, z], [x, 1.08, z], 1.04, 0x908b81, M.riverwall, 10, 0.85, true);
        m.rod([x, 0.94, z], outer[i], 0.68, paint, M.steel, 8, 0.53);
      }
    }
  }
  function vistas(g) {
    const views = g.nodeul
      ? [
          [
            'arch',
            '한강대교 여섯 아치',
            'Six arches of Hangang',
            '노량진에서 노들섬까지 · 여의도 배경',
            'Noryangjin to Nodeul · Yeouido skyline',
            [133, 6.16, 315],
            [-183, 18.27, 139],
            [55, 6.8, 265],
            [-214, 20.5, 154],
          ],
          [
            'stone',
            '한강대교 표석',
            'Granite gatepost',
            '노량진 북쪽 끝 · 한강대교 서쪽 보도',
            'Noryangjin · West sidewalk',
            [-306, 14.03, 299.01],
            [-302.89, 13.96, 295.27],
            [-306.48, 14.12, 300.93],
            [-302.842, 13.91, 295.24],
          ],
          [
            'pier',
            '한강대교 교각 아래',
            'Below Hangang Bridge',
            '수면 가까이에서 보는 아치와 바닥보',
            'Steel arches and floor beams at water level',
            [-226, 3.48, 47],
            [-163, 9.7, 98],
            [-238.4, 4.02, 44],
            [-178, 10.46, 76.4],
          ],
        ]
      : [
          [
            'arch',
            '양화대교 흰 아치',
            'White arches of Yanghwa',
            '북쪽 물길 너머 성산대교와 망원',
            'North channel · Seongsan and Mangwon',
            [553.6, 13.34, 23.8],
            [417, 13.191, -103.54],
            [576.46, 10.64, 58.09],
            [418.62, 13.94, -124.62],
          ],
          [
            'girder',
            '양화대교 강철보',
            'Yanghwa girders',
            '초록색 주형과 수면에 비친 교량',
            'Green girders and river reflections',
            [455.04, 4.5, -94.81],
            [433.81, 9.38, -110.95],
            [454, 4.06, -93],
            [433.77, 9.57, -110.95],
          ],
          [
            'lane',
            '합정 방향 보도',
            'Facing Hapjeong',
            '선유도에서 합정으로 이어지는 다리',
            'At the edge of the arch · Toward Hapjeong',
            [374, 13.1, -48.44],
            [431.281, 14.83, -126.93],
            [367.56, 13.88, -40.7],
            [421, 15.2, -129.3],
          ],
        ];
    return views.map(([key, ko, en, note, detail, eye, target, phone, aim]) => ({
      key,
      ko,
      en,
      note,
      detail,
      bridge: true,
      anchor: target,
      ...S.HanCamera.viewpoint(eye, target, { eye: phone, target: aim }),
    }));
  }
  function draw(m, g, traffic) {
    highway(g, m, traffic);
    if (!g.nodeul) white(g, m);
  }
  S.HanBridges = Object.freeze({ draw, shift, supports, rails, vistas, carriageways, hangangSpan });
})(globalThis.HWMStudio);
