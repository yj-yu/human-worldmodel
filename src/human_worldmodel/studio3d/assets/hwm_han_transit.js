/* Shared linear references for the two local bridges. The paths for
 * cars are separate from HanRoute. Nothing in this module advances a day. */
(function (S) {
  'use strict';
  const H = S.HanGeo,
    P = S.HanParks;
  const { mix, gap, edgePoint, clamp, frame } = P;
  const flat = ([x, , z]) => [x, z];
  const wrap = (s, n) => ((s % n) + n) % n;
  const ease = (x) => {
    const u = clamp(x, 0, 1);
    return u * u * (3 - 2 * u);
  };
  function track(points) {
    const pos = [0];
    for (let j = 1; j < points.length; j++) pos.push(pos.at(-1) + gap(points[j - 1], points[j]));
    const length = pos.at(-1);
    function at(t) {
      let j = 1;
      while (j < pos.length - 1 && pos[j] < t) j++;
      const a = points[j - 1],
        b = points[j];
      return [mix(a, b, (t - pos[j - 1]) / (pos[j] - pos[j - 1])), Math.atan2(b[2] - a[2], b[0] - a[0])];
    }
    function station(q) {
      let nearest = Infinity,
        result = 0;
      for (let i = 1; i < points.length; i++) {
        const { d, u } = edgePoint(q, flat(points[i - 1]), flat(points[i]));
        if (d < nearest) {
          nearest = d;
          result = pos[i - 1] + (pos[i] - pos[i - 1]) * u;
        }
      }
      return result;
    }
    function section(start, end) {
      const line = [at(start)[0]];
      for (let i = 1; i < pos.length - 1; i++)
        if (pos[i] > start + 0.01 && pos[i] < end - 0.01) line.push(points[i]);
      line.push(at(end)[0]);
      return line;
    }
    return { length, at, station, section, pos };
  }
  // OSM bus_stop nodes in the same local projection as HanData. A
  // stop_position can be in the roadway. Transfer its station to the walk,
  // keeping the transverse position and height of the modelled pavement.
  const stops = {
    nodeul: [
      [5549259936, -68.258, -114.561, '03340'],
      [5549718800, -31.198, -86.171, '03341'],
      [9796331098, 125.192, -525.048, '03338'],
      [9796362773, 168.678, -519.554, '03339'],
    ],
    seonyudo: [
      [3408347393, 19.142, 377.481, 'cafe'],
      [11715052048, 38.973, 385.35, 'cafe'],
      [357915387, 170.563, 132.076, 'gate'],
      [357915294, 192.294, 143.774, 'gate'],
    ],
  };
  function platform(g, west, margin) {
    const t = track(margin),
      sign = west ? -1 : 1;
    return stops[g.key]
      .filter((_, i) => west === (i % 2 === 0))
      .map(([id, x, z, name]) => {
        // The mapped west pole is at a bend under the Sky Suite.
        // Move the boarding point 2 m north along that same sidewalk,
        // placing both doors beside the straight section of the kerb.
        const distance = t.station([x, z]) + (name === '03338' ? 2 : 0);
        const [p, yaw] = t.at(distance);
        const f = frame(p[0], p[2], yaw + (west ? Math.PI : 0));
        const code = g.nodeul
          ? { '03340': 'bus', '03341': 'northbus', '03338': 'skybus', '03339': 'plantbus' }[name]
          : west
            ? name === 'gate'
              ? 'parkbus'
              : 'bus'
            : null;
        return { id, name, p, west, sign, distance, f, code };
      });
  }
  // Cut the kerb and any railing at boarding points. Positive X follows
  // bus travel, with boarding on its right (+Z) in platform coordinates.
  function split(points, stops, start = -10, end = 5) {
    if (!stops.length) return [points];
    const t = track(points),
      cuts = stops
        .map(({ p, f }) => {
          const d = t.station(flat(p));
          const same = Math.cos(t.at(d)[1] - f.yaw) > 0;
          return same ? [d + start, d + end] : [d - end, d - start];
        })
        .sort((a, b) => a[0] - b[0]);
    const spans = [];
    let s = 0;
    for (const [a, b] of cuts) {
      if (a > s + 0.01) spans.push(t.section(s, Math.min(a, t.length)));
      s = Math.max(s, b);
    }
    if (s < t.length - 0.01) spans.push(t.section(s, t.length));
    return spans;
  }

  // Continue along the mapped approach roads. Each list starts near
  // the abutment and moves away from it. Signed IDs reverse the way.
  const links = {
    nodeul: [
      [
        [37403230, 470199126, 219105929, 219105925],
        [-1507882817, -1507882818, -948426676],
      ],
      [
        [-521226875, -219105928, -521226887],
        [921131033, 619137645, 1507882819, 1507882815],
      ],
    ],
    seonyudo: [
      [
        [270338459, 538875750, 1323627525, 1422402078],
        [-270329956, -270338440, -486372223],
      ],
      [
        [-270344239, -1323627524, -1422402079],
        [270329954, 333681727],
      ],
    ],
  };
  const paved = Object.fromEntries(
    Object.entries(links).map(([key, ids]) => [key, new Set(ids.flat(2).map(Math.abs))]),
  );
  const replaces = (g, id) => paved[g.key].has(id);
  function approach(g, west, deck) {
    const [south, north] = links[g.key][west ? 0 : 1];
    // At the Mangwon side the sidewalk turns onto the two ramps.
    // The through lanes continue on Yanghwa-ro.
    const core = g.nodeul ? deck : deck.slice(0, -2);
    const join = (ids, end, direction) => {
      const rows = [];
      for (const id of ids) {
        const [, , ...coords] = g.data.roads.find((r) => r[0] === Math.abs(id));
        const pts = P.pairs(coords, 1);
        if (id < 0) pts.reverse();
        for (const q of pts) {
          if ((q[1] - end[2]) * direction < 5) continue;
          if (rows.length && gap(q, rows.at(-1)) < 1) continue;
          rows.push(q);
        }
      }
      const stations = [flat(end), ...rows];
      const result = [];
      for (let j = 1; j < stations.length; j++) {
        const a = stations[j - 1],
          b = stations[j],
          n = Math.ceil(gap(a, b) / 16);
        for (let i = 1; i <= n; i++) {
          const [x, z] = mix(a, b, i / n);
          let h = end[1];
          if (g.nodeul) {
            if (direction > 0) h = S.HanDistrict.bank + 0.19 + S.HanNaru.lift(x, z);
            else h -= 1.65 * ease((-z - 600) / 85) + 5.71 * ease((-z - 713) / 155);
          } else if (direction > 0) h += 0.65 * ease((z - 404) / 37) - 5.71 * ease((z - 607) / 157);
          else h += 0.65 * ease((-z - 385) / 43) - 5.71 * ease((-z - 470) / 113);
          result.push([x, h, z]);
        }
      }
      return result;
    };
    const start = join(south, core[0], 1).reverse(),
      end = join(north, core.at(-1), -1);
    return { start, end, core, points: [...start, ...core, ...end] };
  }

  // Local lane centre lines. The outer lane eases in beside the
  // platform two transitions before returning to the cruising offset.
  function lane(road, i, count) {
    const { points, speed, width, stops } = road;
    const bias = ((i + 0.5) / count - 0.5) * (width - 1.58);
    const line = H.ribbon(points, 0, bias, 0.008).map((pair) => pair[0]);
    const hasStops = stops?.length && i === (speed < 0 ? 0 : count - 1);
    if (!hasStops) return track(line);
    const base = track(line);
    const stopsAt = stops.map(({ p }) => base.station(flat(p)));
    // The bay follows the same mitres as the adjacent kerb. Evaluating
    // one infinite tangent here would clip the pavement beyond a bend.
    const side = Math.sign(speed) * (width / 2 - 0.875);
    const dock = H.ribbon(points, 0, side, 0.008).map((pair) => pair[0]);
    const samples = [...base.pos];
    for (const d of stopsAt) for (let x = -40; x <= 40; x += 2) samples.push(d + x);
    samples.sort((a, b) => a - b);
    const result = [];
    let j = 1;
    for (const s of samples) {
      if (s < 0 || s > base.length) continue;
      while (j < base.pos.length - 1 && base.pos[j] < s) j++;
      const u = (s - base.pos[j - 1]) / (base.pos[j] - base.pos[j - 1]);
      const a = mix(line[j - 1], line[j], u),
        b = mix(dock[j - 1], dock[j], u);
      const w = Math.max(...stopsAt.map((d) => ease((40 - Math.abs(s - d)) / 31)));
      const p = mix(a, b, w);
      if (!result.length || gap(result.at(-1), p) > 0.05) result.push(p);
    }
    return track(result);
  }
  // An illustrative service, with one stream per direction. Time is
  // analytic and repeatable on seek. Integrate half-cosine speed ramps
  // on each side of the dwell, yielding zero acceleration at all joins.
  function service(t, stops, speed) {
    const sign = Math.sign(speed),
      v = Math.abs(speed),
      n = 5;
    const brake = 6.75,
      accel = 7.35,
      wait = 7.3,
      loss = (brake + accel) * 0.5 + wait;
    const bays = stops
      .map(({ id, p, code }) => {
        const s = t.station(flat(p));
        return { id, code, s: (sign > 0 ? s : t.length - s) - 2.42 };
      })
      .sort((a, b) => a.s - b.s);
    let delay = 0;
    for (const bay of bays) {
      bay.entry = bay.s / v + delay + brake * 0.5;
      delay += loss;
    }
    const loop = t.length / v + delay;
    const interval = loop / n;
    const zero = bays.find((b) => b.id === 3408347393) || bays[0];
    const start = zero.entry + wait * 0.5 + (sign > 0 ? 1.43 : -0.6);
    function distance(sec, duration) {
      return v * 0.5 * (sec - (duration / Math.PI) * Math.sin((Math.PI * sec) / duration));
    }
    function sample(clock, index = 0, rank = 0) {
      const time = wrap(clock + start - index * interval - rank * 1.39, loop);
      let pass = 0,
        speed = v,
        s,
        door = 0,
        stop = null;
      for (const bay of bays) {
        const a = time - bay.entry;
        if (a < -brake) break;
        if (a < 0) {
          s = bay.s - distance(-a, brake);
          speed = v * 0.5 * (1 - Math.cos((Math.PI * a) / brake));
        } else if (a < wait) {
          s = bay.s;
          stop = bay.id;
          door = rank === 0 ? ease((Math.min(a, wait - a) - 0.34) / 0.92) : 0;
          speed = 0;
        } else if (a < wait + accel) {
          s = bay.s + distance(a - wait, accel);
          speed = v * 0.5 * (1 - Math.cos((Math.PI * (a - wait)) / accel));
        } else {
          pass += loss;
          continue;
        }
        break;
      }
      if (s === undefined) s = (time - pass) * v;
      // Following cars repeat the leader's speed history with a lag and
      // keep a finite bumper clearance even at zero velocity.
      const offset = rank ? 10.97 + (rank - 1) * 7.91 : 0;
      const travel = wrap(s - offset, t.length);
      return { d: sign > 0 ? travel : t.length - travel, travel, door, stop, speed };
    }
    function preview(code, phase) {
      const bay = bays.find((b) => b.code === code);
      if (!bay) return null;
      const offset = phase === 'approach' ? -3.95 : phase === 'leaving' ? wait + 3.16 : wait * 0.5;
      return bay.entry + offset - start;
    }
    return { bays, loop, interval, n, sample, preview };
  }

  // The view and the road both use the boarding side's local frame.
  // The east Yanghwa pavement is scenery only. No cross-deck walk is added.
  function platforms(g) {
    const west = g.nodeul ? g.byId.get(946008036).points : g.byId.get(657857607).points.slice().reverse();
    const east = g.nodeul ? g.byId.get(946008042).points : g.way(657857576).map((q) => H.at(q, 10.1));
    return [...platform(g, true, west), ...platform(g, false, east)];
  }
  const isStop = (code) => ['bus', 'northbus', 'parkbus', 'skybus', 'plantbus'].includes(code);
  function place(g, code) {
    if (!isStop(code)) return null;
    return platforms(g).find((stop) => stop.code === code);
  }
  function lens(g, code) {
    const stop = place(g, code);
    if (!stop) return null;
    const { f, p } = stop;
    const eye = f.point(8.637, 1.011, p[1] + 1.784);
    const portrait = {
      eye: f.point(14.42, 0.715, p[1] + 1.935),
      target: f.point(1.131, -3.311, p[1] + 1.724),
    };
    return { eye, target: f.point(0.253, -2.366, p[1] + 1.568), portrait };
  }
  function furnish(g, m, d, green, glass) {
    const { M, framed, add, up } = H;
    const slate = 0x253842,
      silver = 0xb9c4c0,
      trim = 0x445153,
      sea = 0x146464;
    for (const { f, p: q, name, west } of platforms(g)) {
      const { p, box, rod } = framed(m, f),
        fine = framed(d, f),
        floor = q[1] + 0.12;
      const sign = (x, z, h, yaw, id, w, c = 0xf2ebda, hgt) =>
        S.HanSigns.sign(d, p(x, z, floor + h), f.yaw + yaw, id, w, c, hgt);
      const edge = g.nodeul ? -1.596 : -1.493;
      box(-2.42, edge + 0.02, floor - 0.103, 12.9, 0.117, 0.188, 0xbbbbb0, M.stone);
      for (const x of [1.745, -2.94]) {
        for (let j = 0; j < 4; j++) {
          const u = x + 0.299 * (j - 1.5),
            z = edge + 0.295;
          box(u, z, floor + 0.008, 0.291, 0.024, 0.299, 0xd69d37, M.paver);
          for (let a = -1; a <= 1; a++)
            for (let b = -1; b <= 1; b++)
              fine.box(u + a * 0.088, z + b * 0.088, floor + 0.032, 0.034, 0.009, 0.034, 0xfbd059, M.paint);
        }
      }
      if (name === 'cafe') continue;
      const ichon = name === '03338' || name === '03339';
      if (name === 'gate' || ichon) {
        // A small paired stop at the park entrance. The opposite pole is
        // visible across the median but does not enable crossing it.
        const z = -1.14;
        box(0, z, floor, 0.202, 0.213, 0.241, slate);
        rod([0, z, floor], [0, z, floor + 3.304], 0.054, slate);
        for (const dir of [-1, 1]) {
          box(0, z, floor + 0.82, 0.112, 1.806, 0.721, slate);
          fine.box(dir * 0.071, z, floor + 1.03, 0.029, 1.213, 0.674, 0xcddcd5);
          for (let i = 0; i < 5; i++) {
            const h = floor + 1.165 + i * 0.189;
            fine.box(dir * 0.097, z, h, 0.024, 0.026, 0.521, trim);
            fine.box(dir * 0.097, z - 0.214, h + 0.066, 0.027, 0.075, 0.105, i % 2 ? sea : 0x3674a0);
          }
          box(0, z, floor + 2.29, 0.119, 0.61, 1.01, sea);
          sign(dir * 0.087, z, 2.592, -dir * Math.PI * 0.5, ichon ? (west ? 34 : 35) : 4, 1.003);
        }
        green.fixtures.push([q, 6.6, 79]);
        continue;
      }
      // 03340 and 03341 each have a shelter, seating and tactile paving.
      // A transparent wind screen sits behind the timber seat, leaving
      // the main width free to walk to the stairs and the sky bridge.
      const start = -6.928,
        end = 1.18,
        mid = (start + end) / 2,
        span = end - start;
      const id = west ? 32 : 33;
      box(mid, 1.684, floor - 0.193, span + 0.319, 0.201, 1.269, 0xb5b0a5, M.paver);
      box(mid, 1.902, floor + 0.028, span, 0.136, 0.103, trim);
      const forward = [Math.sin(f.yaw), 0, -Math.cos(f.yaw)];
      const post = (x, z, y, h, w) => box(x, z, y + floor, w, h, w, trim);
      for (let j = 0; j <= 6; j++) {
        const x = start + (span * j) / 6;
        post(x, 1.907, 0, 2.678, 0.094);
        fine.box(x, 1.842, floor, 0.226, 0.063, 0.269, slate);
        if (j === 6) continue;
        const b = x + span / 6,
          z = 1.897;
        glass.quad(
          p(x, z, floor + 0.127),
          p(b, z, floor + 0.127),
          p(b, z, floor + 2.456),
          p(x, z, floor + 2.456),
          0x577d7a,
          M.pane,
          forward,
        );
        fine.box((x + b) / 2, z, floor + 0.984, b - x, 0.056, 0.026, 0x7cb0bb);
        for (let k = -2; k <= 2; k++)
          fine.box((x + b) * 0.5 + k * 0.21, z - 0.014, floor + 1.08, 0.057, 0.082, 0.015, silver);
        if (j === 1 || j === 3 || j === 5) continue;
        const y = floor + 2.47;
        box(x, 1.827, y - 0.704, 0.094, 0.808, 0.196, slate);
        fine.bar([x, 1.78, y - 0.427], [x, 0.842, y], 0.096, 0.14, slate);
        box(x, 0.692, y, 0.136, 0.137, 2.61, silver);
      }
      box(mid, 0.675, floor + 2.628, span + 0.63, 0.164, 2.968, 0xb4bbbc, M.steel);
      box(mid, 0.699, floor + 2.793, span + 0.57, 0.028, 2.852, 0x919d9b, M.steel);
      for (let i = 0; i < 13; i++)
        fine.box(mid, -0.551 + 0.214 * i, floor + 2.582, span + 0.193, 0.048, 0.121, 0xac825d, M.wood);
      for (const z of [-0.656, 0.51])
        box(mid, z, floor + 2.542, span - 0.042, 0.048, 0.084, 0xffebbf, M.beacon);
      box(mid, -0.838, floor + 2.34, span + 0.591, 0.418, 0.147, slate);
      box(mid, -0.918, floor + 2.338, span + 0.597, 0.046, 0.057, sea);
      for (const dir of [-1, 1]) {
        const x = mid + dir * (span / 2 + 0.282);
        box(x, 0.626, floor + 2.287, 0.089, 0.473, 3.013, slate);
        sign(x + 0.06 * dir, 0.603, 2.531, -Math.PI * 0.5 * dir, id, 1.725);
        sign(mid + dir * 2.42, -0.937, 2.551, Math.PI, id, 1.567);
      }
      for (const x of [start + 1.57, start + 4.092]) {
        S.HanSigns.bench(d, p(x, 1.283, floor + 0.011), f.yaw + Math.PI, 2.391, true);
        for (const dir of [-1, 1]) {
          fine.box(x + dir * 0.453, 1.271, floor + 0.457, 0.049, 0.182, 0.064, trim);
          fine.box(x + dir * 0.453, 1.234, floor + 0.633, 0.063, 0.047, 0.441, trim);
        }
      }
      // A diagram of the two directions. No route numbers or arrival
      // predictions are inferred from a static bus_stop node.
      const x = 0.48,
        y = floor + 0.521;
      box(x, 1.601, y - 0.432, 1.135, 2.194, 0.346, slate);
      fine.box(x, 1.414, y + 0.067, 0.989, 1.301, 0.043, 0xd4dfd9);
      sign(x, 1.366, 2.068, Math.PI, id, 1.083);
      for (const k of [-1, 1]) {
        const route = x + k * 0.218,
          c = k === 1 ? 0x4981c1 : 0x4b946f;
        fine.box(route, 1.366, y + 0.228, 0.037, 1.014, 0.023, c);
        for (let j = 0; j < 6; j++) {
          const h = y + 0.24 + 0.185 * j;
          fine.box(route, 1.333, h, 0.092, 0.083, 0.037, c);
          fine.box(route + 0.112 * k, 1.351, h + 0.013, 0.143, 0.02, 0.027, trim);
        }
      }
      for (const x of [start + 2.07, end - 1.103]) green.fixtures.push([p(x, 0.154, floor), 8.63, 118]);
    }
  }

  S.HanTransit = Object.freeze({
    track,
    platform,
    split,
    approach,
    replaces,
    lane,
    service,
    platforms,
    place,
    isStop,
    lens,
    furnish,
  });
})(globalThis.HWMStudio);
