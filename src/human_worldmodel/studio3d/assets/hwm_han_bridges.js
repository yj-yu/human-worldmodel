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
  function supports(m, pts, width, span, paint = 0x407478, phase = 12) {
    along(
      pts,
      span,
      (p, yaw) => {
        const f = frame(p[0], p[2], yaw);
        const h = p[1];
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
          m.beam(p, q, 1.06, 1.17, 0xb5c6be, M.steel, false);
          const edge = (z) => add(point(z, t), up, 0.61);
          m.beam(edge(u), edge(v), 0.23, 0.19, 0x9eb8b9, M.trail, false);
          if (i % 2) m.beam(line(u, 0.5, t), p, 0.16, 0.16, 0x789087, M.steel, false);
          if (i > 3 && i < 12) m.beam(p, point(v, -t), 0.35, 0.28, 0x9caea5, M.steel, false);
        }
        if (i >= 3 && i <= 13 && i % 2)
          m.beam(point(u, side), point(u, -side), 0.6, 0.67, 0xa1b7b0, M.steel, false);
      }
    }
    supports(m, points, width, span, 0x719190, 0.01);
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
  function highway(g, m, traffic) {
    // The roundabout and long OSM road chords cut across the separately
    // mapped sidewalks. Offset the two carriageways from those sidewalks
    // instead, keeping the barriers on the carriageway side of both paths.
    const width = g.nodeul ? 15 : 12.13;
    const setback = width / 2 + (g.nodeul ? 2.35 : 2.28);
    const sidewalk = g.nodeul ? null : g.way(657857576).map((q) => at(q, 10.1));
    for (const id of g.nodeul ? [880047957, 880047958] : [872068120]) {
      const h = g.nodeul ? 12.4 : 10.1;
      m.block(g.way(id), h - 1.2, 1.12, 0x83928d, M.steel, 0x737570, M.stone);
    }
    for (const west of [true, false]) {
      const margin = g.nodeul
        ? g.byId.get(west ? 946008036 : 946008042).points
        : west
          ? g.byId.get(657857607).points.slice().reverse()
          : sidewalk;
      const p = shift(margin, west ? setback : -setback);
      const stops = S.HanTransit.platform(g, west, margin);
      const shape = S.HanTransit.approach(g, west, p);
      road(m, shape, width, g.nodeul ? 0x6a8980 : 0x348578, west, stops);
      if (g.nodeul) {
        const k = west ? 6 : 5;
        hanging(m, p.slice(0, k + 1), width);
        // Shorter east spans keep the north-bank trail between the piers.
        supports(m, p.slice(k), width, west ? 37.8 : 36.4, 0x73857a, 0);
      } else {
        // The two bridge sidewalks start at different bearings. Let the
        // south columns straddle the riverside walks on each bank path.
        supports(m, p, width, 39.6, 0x407e76, west ? 13.8 : 9.6);
        for (const side of [-1, 1])
          m.strip(p, 1.4, 0x458171, M.steel, -0.59, side * (width / 2 - 0.45), 1.4, 0x388271);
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
            for (const path of spans) rail(m, path, 1.1, 0x526469, 3.6);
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
  function draw(m, g, traffic) {
    highway(g, m, traffic);
    if (!g.nodeul) white(g, m);
  }
  S.HanBridges = Object.freeze({ draw, shift, supports, rails });
})(globalThis.HWMStudio);
