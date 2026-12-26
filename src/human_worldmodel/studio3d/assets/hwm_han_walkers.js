/* Sidewalk visitors. Keep a local +X heading to match the park.
 * Retarget the apartment's marker-based gait from -Z, with the hip,
 * knee, shoe roll and arm swing sharing the same distance phase.
 * These motions are decorative and never update a day. */
(function (S) {
  'use strict';
  const H = S.HanGeo,
    { add, sub, unit, up, cross, rgb, tau, M } = H;
  const { mix, gap } = S.HanParks;
  const samples = 24;
  const local = ([x, y, z]) => [-z, y, x];
  // A consistent lateral axis is important for interpolation. Switching
  // the reference axis as the knee bends would twist a shin at mid-swing.
  function segment(m, a, b, r, c, s = r, k = 0, n = 7) {
    const f = unit(sub(b, a));
    const u = unit(cross(f, Math.abs(f[2]) > 0.94 ? [0, 1, 0] : [0, 0, 1]));
    const v = cross(f, u);
    const color = rgb(c),
      start = m.count();
    for (let j = 0; j < n; j++) {
      const t = (tau * j) / n;
      const normal = add([Math.cos(t) * u[0], Math.cos(t) * u[1], Math.cos(t) * u[2]], v, Math.sin(t));
      m.vertex(add(a, normal, r), normal, color, k, j / n, 0);
      m.vertex(add(b, normal, s), normal, color, k, j / n, 1);
      const i = start + 2 * j,
        next = start + 2 * ((j + 1) % n);
      m.tri(i, next, i + 1);
      m.tri(next, next + 1, i + 1);
      if (j > 0 && j < n - 1) {
        m.tri(start, next, i);
        m.tri(start + 1, i + 1, next + 1);
      }
    }
  }
  // Rotate pelvis and upper body around different axes, with the same
  // torso transform for both the shoulder pivots and jacket mesh.
  function rig(phase, frame = S.HomeGait.frame(phase)) {
    const { root, y, feet } = frame;
    const chest = (h) => Math.min(1, Math.max(0, (h - y) / 0.425));
    function tilt([x, h, z], t) {
      const a = -root.yaw * (1 - t) - root.chest * t;
      const b = root.roll * (1 - t) + root.bend * t;
      const i = z * Math.cos(b) - h * Math.sin(b);
      return [
        x * Math.cos(a) - i * Math.sin(a),
        h * Math.cos(b) + z * Math.sin(b),
        x * Math.sin(a) + i * Math.cos(a),
      ];
    }
    function point(q) {
      const t = chest(q[1]);
      const [x, h, z] = tilt([q[0], q[1] - y, q[2]], t);
      return [x, h + y, z + root.x];
    }
    function fit(mesh, end) {
      const v = mesh.vertices;
      for (let i = 0; i < end * 12; i += 12) {
        const t = chest(v[i + 1]);
        v.set(point(v.subarray(i, i + 3)), i);
        v.set(tilt(v.subarray(i + 3, i + 6), t), i + 3);
      }
    }
    const step = (side) => feet[side > 0 ? 1 : 0];
    function arm(shoulder, side) {
      const { arm, elbow: angle } = step(side);
      const joint = add(shoulder, [0.283 * Math.sin(arm), -0.283 * Math.cos(arm), 0.044 * side]);
      const hand = add(joint, [0.247 * Math.sin(arm + angle), -0.247 * Math.cos(arm + angle), -0.009 * side]);
      return [joint, hand];
    }
    return { frame, point, fit, step, arm, segment };
  }

  // Use the same heel, metatarsal bend and toe landmarks as HomeGait.shoe.
  // Tread heights are relative to the ankle, in metres.
  const tread = [
    [-0.052, -0.097, 0.033, 0.015],
    [-0.036, -0.097, 0.044, 0.028],
    [0, -0.097, 0.048, 0.032],
    [0.04, -0.097, 0.047, 0.023],
    [0.07, -0.097, 0.043, 0.013],
    [0.092, -0.097, 0.049, 0.001],
    [0.12, -0.097, 0.053, -0.017],
    [0.163, -0.097, 0.051, -0.031],
    [0.171, -0.097, 0.046, -0.033],
    [0.184, -0.093, 0.043, -0.037],
    [0.195, -0.086, 0.034, -0.043],
    [0.201, -0.075, 0.014, -0.055],
  ];
  function shoePoint(foot, u, h, w = 0) {
    const [x, y, z] = foot.ankle;
    const [dy, dz] = foot.boot.below(u, h);
    const c = Math.cos(foot.toeOut),
      s = Math.sin(foot.toeOut);
    return [-z - dz * c + w * s, y + dy, x + dz * s + w * c];
  }
  function trainer(m, foot, shade) {
    const f = (u, h, w) => shoePoint(foot, u, h, w);
    const mesh = m.count(),
      sole = rgb(0x393532),
      mid = rgb(0xf9f8ed),
      upper = rgb(shade);
    const bottom = tread.map(([u, h, w, top]) => [
      f(u, h, -w * 0.82),
      f(u, h, w * 0.82),
      f(u, h + 0.011, w),
      f(u, h + 0.021, w),
      f(u, top - 0.009, w * 0.76),
      f(u, top, 0),
      f(u, top - 0.009, -w * 0.76),
      f(u, h + 0.021, -w),
      f(u, h + 0.011, -w),
    ]);
    const colors = [sole, sole, mid, upper, upper, upper, upper, mid, sole];
    for (let j = 0; j < bottom.length; j++) {
      const a = bottom[Math.max(0, j - 1)],
        b = bottom[j],
        d = bottom[Math.min(bottom.length - 1, j + 1)];
      for (let i = 0; i < b.length; i++) {
        const next = (i + 1) % b.length;
        const n = unit(cross(sub(d[i], a[i]), sub(b[next], b[i])));
        const k = m.count();
        m.vertex(b[i], n, colors[i], 0, i, j);
        m.vertex(b[next], n, colors[i], 0, i, j);
        if (j) {
          const l = k - 2 * b.length;
          m.tri(l, k, l + 1);
          m.tri(l + 1, k, k + 1);
        }
      }
    }
    const end = m.count() - 2 * colors.length;
    for (let i = 1; i < colors.length - 1; i++) {
      m.tri(mesh, mesh + 2 * i, mesh + 2 * i + 2);
      m.tri(end, end + 2 * i + 2, end + 2 * i);
    }
    for (const u of [0.049, 0.072, 0.095]) {
      const h = 0.043 - 0.44 * u;
      segment(m, f(u, h - 0.006, -0.031), f(u, h + 0.001, 0), 0.0036, 0xf4ede3, 0.0036, 0, 4);
      segment(m, f(u, h + 0.001, 0), f(u, h - 0.006, 0.031), 0.0036, 0xf4ede3, 0.0036, 0, 4);
    }
  }

  function leg(m, foot, denim, shoe, thin, shape) {
    const hip = local(foot.hip),
      knee = local(foot.knee),
      ankle = local(foot.ankle);
    segment(m, hip, knee, 0.09 * thin, denim, 0.069 * thin);
    const [x, h, z] = knee;
    shape(
      [
        [x, h - 0.069, z, 0.026, 0.028],
        [x, h - 0.02, z, 0.071 * thin, 0.067 * thin],
        [x, h + 0.021, z, 0.073 * thin, 0.069 * thin],
        [x, h + 0.07, z, 0.027, 0.028],
      ],
      denim,
      0,
      7,
    );
    const calf = mix(knee, ankle, 0.32);
    segment(m, knee, calf, 0.066 * thin, denim, 0.074 * thin);
    segment(m, calf, mix(knee, ankle, 0.92), 0.074 * thin, denim, 0.052 * thin);
    segment(
      m,
      mix(knee, ankle, 0.91),
      mix(knee, ankle, 0.97),
      0.056 * thin,
      H.mult(denim, 1.29),
      0.054 * thin,
    );
    segment(m, mix(knee, ankle, 0.84), ankle, 0.043 * thin, 0xfff6e8, 0.037 * thin);
    trainer(m, foot, shoe);
  }

  // Round the shoulder and elbow, cover skin under the cuff, and
  // carry the hand in the wrist frame as the arm swings through.
  function sleeve(m, shoulder, elbow, wrist, side, style, skin, thin, shape) {
    const long = style === 0 || style === 3;
    const cloth = 0xffffff,
      trim = 0xdfdcd6;
    function joint([x, h, z], r, c, k) {
      shape(
        [
          [x, h - r, z, 0.37 * r, 0.37 * r],
          [x, h - r * 0.48, z, 0.91 * r, 0.91 * r],
          [x, h, z, r, r],
          [x, h + 0.52 * r, z, 0.88 * r, 0.88 * r],
          [x, h + r, z, 0.33 * r, 0.33 * r],
        ],
        c,
        k,
        8,
      );
    }
    joint(shoulder, 0.073 * thin, cloth, M.paint);
    const hem = long ? 1 : 0.61;
    segment(m, shoulder, mix(shoulder, elbow, hem), 0.074 * thin, cloth, 0.059 * thin, M.paint, 8);
    if (!long) {
      segment(
        m,
        mix(shoulder, elbow, 0.584),
        mix(shoulder, elbow, 0.671),
        0.061 * thin,
        trim,
        0.062 * thin,
        M.paint,
        8,
      );
      segment(m, mix(shoulder, elbow, 0.659), elbow, 0.052 * thin, skin, 0.046 * thin);
    }
    joint(elbow, (long ? 0.059 : 0.046) * thin, long ? cloth : skin, long ? M.paint : 0);
    const t = long ? (style === 3 ? 0.719 : 0.941) : 1;
    segment(
      m,
      elbow,
      mix(elbow, wrist, t),
      (long ? 0.06 : 0.046) * thin,
      long ? cloth : skin,
      (long ? 0.044 : 0.026) * thin,
      long ? M.paint : 0,
      8,
    );
    if (long) {
      segment(
        m,
        mix(elbow, wrist, t - 0.029),
        mix(elbow, wrist, t + 0.045),
        0.047 * thin,
        trim,
        0.042 * thin,
        M.paint,
        8,
      );
      segment(m, mix(elbow, wrist, t), wrist, 0.034 * thin, skin, 0.026 * thin);
    }
    if (side < 0 && (style === 1 || style === 3)) {
      segment(
        m,
        mix(elbow, wrist, 0.824),
        mix(elbow, wrist, 0.923),
        0.036 * thin,
        0x2c3033,
        0.034 * thin,
        0,
        9,
      );
      const face = mix(elbow, wrist, 0.873);
      face[2] -= 0.031 * thin;
      joint(face, 0.017, 0x455662, 0);
    }
    const down = unit(sub(wrist, elbow));
    const forward = unit(cross([0, 0, 1], down));
    function p(len, x = 0, w = 0) {
      return add(add(add(wrist, down, len * thin), forward, x * thin), [0, 0, side], w * thin);
    }
    segment(m, p(-0.008), p(0.036), 0.026 * thin, skin, 0.034 * thin);
    segment(m, p(0.021, 0.008), p(0.071, 0.006, -0.003), 0.03 * thin, skin, 0.027 * thin);
    segment(m, p(0.012, 0.021), p(0.063, 0.042, -0.014), 0.014 * thin, skin, 0.01 * thin, 0, 5);
    for (let i = 0; i < 4; i++) {
      const x = 0.027 - 0.016 * i;
      const len = [0.122, 0.131, 0.121, 0.105][i];
      const knuckle = p(0.087, x, -0.012);
      segment(m, p(0.04, x * 0.79), knuckle, 0.011 * thin, skin, 0.009 * thin, 0, 5);
      segment(m, knuckle, p(len, x - 0.002, -0.031), 0.0097 * thin, skin, 0.0075 * thin, 0, 5);
    }
  }

  function face(m, cx, cy, style, skin, hair, shape) {
    // Place lids and brows on the tapered cheek contour. The rims on
    // the cap wearer's glasses and their temples follow the same head.
    const at = (x, h, z = 0) => [cx + x, cy + h, z];
    const line = (a, b, r, c, t = r) => segment(m, a, b, r, c, t, 0, 6);
    for (const s of [-1, 1]) {
      line(at(-0.006, -0.027, 0.076 * s), at(-0.01, 0.009, 0.077 * s), 0.0135, skin, 0.017);
      line(at(-0.006, -0.018, 0.088 * s), at(-0.009, 0.005, 0.091 * s), 0.004, H.mult(skin, 0.74));
      line(at(0.096, 0.001, 0.024 * s), at(0.085, 0.002, 0.044 * s), 0.0041, 0xffe6d6, 0.0028);
      line(at(0.095, 0.003, 0.022 * s), at(0.084, 0.004, 0.046 * s), 0.0022, hair, 0.0014);
      line(at(0.092, -0.004, 0.032 * s), at(0.092, 0.004, 0.032 * s), 0.0041, 0x2a2021);
      line(at(0.096, 0.016, 0.018 * s), at(0.087, 0.019, 0.042 * s), 0.0034, hair, 0.004);
      line(at(0.087, 0.019, 0.042 * s), at(0.078, 0.016, 0.055 * s), 0.004, hair, 0.0015);
      line(at(0.106, -0.047, 0), at(0.1, -0.045, 0.018 * s), 0.0029, 0x944f47, 0.001);
      if (style === 2) {
        line(at(0.111, 0.003, 0.014 * s), at(0.096, 0.003, 0.062 * s), 0.022, 0x232c33, 0.019);
        line(at(0.096, 0.011, 0.062 * s), at(-0.008, 0.008, 0.087 * s), 0.004, 0x39322f);
      }
    }
    if (style === 2) line(at(0.11, 0.008, -0.02), at(0.11, 0.008, 0.02), 0.004, 0x332b26);
    shape(
      [
        [cx + 0.102, cy - 0.029, 0, 0.009, 0.013],
        [cx + 0.107, cy - 0.022, 0, 0.012, 0.014],
        [cx + 0.101, cy - 0.005, 0, 0.009, 0.009],
        [cx + 0.095, cy + 0.02, 0, 0.009, 0.007],
      ],
      skin,
      0,
      7,
    );
  }
  // A cheaper silhouette uses the same feet, arm angles and hip height
  // beyond the distance at which shoes are only a few pixels long.
  function pedestrian(phase) {
    const m = H.writer(),
      step = rig(phase);
    const { y } = step.frame;
    const coat = 0xffffff,
      skin = 0xd69877,
      denim = 0x283540;
    const point = (x, h, z = 0) => step.point([x, y + h, z]);
    segment(m, point(0, -0.068), point(0.021, 0.456), 0.142, coat, 0.175, M.paint, 7);
    segment(m, point(0.041, 0.435), point(0.062, 0.684), 0.077, skin, 0.1);
    segment(m, point(0.036, 0.623), point(0.032, 0.784), 0.113, 0x332621, 0.079);
    for (const side of [-1, 1]) {
      const foot = step.step(side);
      const a = local(foot.hip),
        b = local(foot.knee),
        c = local(foot.ankle);
      segment(m, a, b, 0.097, denim, 0.069, 0, 5);
      segment(m, b, c, 0.074, denim, 0.045, 0, 5);
      segment(m, shoePoint(foot, -0.03, -0.05), shoePoint(foot, 0.162, -0.05), 0.047, 0xc7b9a2, 0.046, 0, 5);
      const shoulder = point(0.023, 0.428, side * 0.172);
      const [elbow, hand] = step.arm(shoulder, side);
      segment(m, shoulder, elbow, 0.072, coat, 0.059, M.paint, 5);
      segment(m, elbow, mix(elbow, hand, 1.2), 0.057, skin, 0.039, 0, 5);
    }
    return m.finish();
  }

  // Two adjacent poses, with positions and normals for the second only.
  // Combine them per instance so playback never requantizes the stride.
  function pair(i, style) {
    const pose = (k) => {
      const a = (tau * k) / samples;
      return style < 0 ? pedestrian(a) : S.HanVisitors.body('walk' + style, null, rig(a));
    };
    const mesh = pose(i),
      other = pose((i + 1) % samples).vertices;
    const next = new Float32Array(other.length / 2);
    for (let k = 0; k < other.length; k += 12) next.set(other.subarray(k, k + 6), k / 2);
    return { ...mesh, next };
  }

  // An instanced penumbra under each foot. The support anchor holds
  // still while the heel rolls and rises with the midsole in swing.
  function contact() {
    const m = H.writer();
    const at = (i, j) => [0.254 * i, 0.001, 0.129 * j];
    m.quad(at(-1, -1), at(-1, 1), at(1, 1), at(1, -1), [0.62, 0, 0], M.contact, up, 1, 1);
    return m.finish();
  }
  function shades(items, p, yaw, grade, i, blend, support = null) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    for (const {
      anchor: [right, z, h],
      floor,
    } of (support ?? S.HomeGait.frame(((i + blend) * tau) / samples)).feet) {
      const x = -z;
      items.push(
        p[0] + c * x - s * right,
        p[1] + x * grade + (support ? floor : 0),
        p[2] + s * x + c * right,
        yaw,
        0.12 + 0.88 * Math.exp(-34 * h),
        0,
        0,
        Math.atan(grade),
        0,
        0,
        0,
      );
    }
  }
  function phaseAt(distance) {
    const turns = distance / S.HomeGait.stride;
    const phase = (turns - Math.floor(turns)) * samples;
    const i = Math.floor(phase);
    return { i: i % samples, blend: phase - i };
  }

  // Offset the closed centreline to the right of travel. At out-and-back
  // ends follow a half-circle, including the seam at the first landmark.
  // Re-measure the result. Inside and outside bends have different lengths.
  function lane(walk, reverse = false) {
    const spans = reverse ? [...walk.spans].reverse() : walk.spans;
    const path = spans.map(({ edge, from, to }) => {
      const a = S.HanRoute.point(edge, reverse ? to : from).p;
      const b = S.HanRoute.point(edge, reverse ? from : to).p;
      const dir = unit([b[0] - a[0], 0, b[2] - a[2]]);
      return { a, dir, right: cross(dir, up) };
    });
    const side = 0.67;
    const knots = [];
    for (const [i, { a, right }] of path.entries()) {
      const prev = path.at(i - 1);
      const normals = add(right, prev.right);
      if (Math.hypot(...normals) < 0.05) {
        const pivot = add(a, prev.dir, -0.81);
        for (let j = 0; j <= 16; j++) {
          const theta = (Math.PI * j) / 16;
          knots.push({
            p: add(add(pivot, prev.right, side * Math.cos(theta)), prev.dir, side * Math.sin(theta)),
            round: false,
          });
        }
      } else {
        const length = Math.min(1.23, (2 * side) / Math.hypot(...normals));
        knots.push({ p: add(a, unit(normals), length), round: true });
      }
    }
    const points = [];
    for (const [i, { p, round }] of knots.entries()) {
      if (!round) {
        points.push(p);
        continue;
      }
      const a = knots.at(i - 1).p,
        b = knots[(i + 1) % knots.length].p;
      const d = Math.min(1.2, 0.43 * gap(a, p), 0.43 * gap(p, b));
      const x = mix(p, a, d / gap(p, a)),
        z = mix(p, b, d / gap(p, b));
      // On grades keep the mapped height change local to the flight.
      if (Math.abs(a[1] - p[1]) > 0.02 || Math.abs(b[1] - p[1]) > 0.02 || gap(x, z) > d * 1.999) {
        points.push(p);
        continue;
      }
      for (let j = 0; j <= 8; j++) {
        const t = j / 8;
        points.push(mix(mix(x, p, t), mix(p, z, t), t));
      }
    }
    points.push(points[0]);
    const track = S.HanTransit.track(points);
    const { length } = track;
    const point = (d) => track.at(((d % length) + length) % length)[0];
    function at(d) {
      const p = point(d),
        [x, y, z] = sub(point(d + 0.27), point(d - 0.27));
      return { p: add(p, up, 0.13), yaw: Math.atan2(z, x), grade: y / Math.hypot(x, z) };
    }
    return { length, at, ...S.HanSteps.timing(points, track.pos) };
  }
  function walker(path, start, speed, tint, style) {
    function at(clock) {
      const distance = path.travel(start, speed * clock);
      return { ...path.at(distance), ...phaseAt(distance), style, tint };
    }
    return { at, start, speed, path };
  }
  function walkers(walk) {
    const tracks = [lane(walk), lane(walk, true)],
      rnd = H.random(722);
    const colors = [0xf3ecda, 0xc66743, 0x828c91, 0x40674d, 0x465b8b, 0xba9884, 0x37516c, 0x30313b];
    return Array.from({ length: 46 }, (_, i) => {
      const path = tracks[i % 2],
        start = ((i + 0.72 * rnd()) * path.length) / 46;
      const speed = 0.85 + 0.58 * rnd();
      const tint = rgb(colors[Math.floor(rnd() * colors.length)]);
      return walker(path, start, speed, tint, i % 4);
    });
  }

  // The camera and the decorative passers-by use the very same tracks.
  // A view stores an entry point, never a local time or the user's path.
  const cache = new WeakMap();
  function visitors(g) {
    let list = cache.get(g);
    if (!list) {
      list = walkers(S.HanRoute.circuit(g));
      if (g.nodeul) {
        // The river circuit passes below the stand. A second closed
        // lane crosses the terrace and returns along the other stair.
        const stops = [
          ['terrace-steps', 0],
          'terrace',
          ['stand-steps', 2, 1],
          ['stand-steps', 0],
          ['terrace-steps', 0],
        ];
        const path = lane(S.HanRoute.circuit(g, null, stops));
        list.push(walker(path, 16.39, 1.04, rgb(0xb84f38), 2), walker(path, 63.18, 1.04, rgb(0x405991), 0));
      }
      cache.set(g, list);
    }
    return list;
  }
  function strolls(g) {
    const choices = g.nodeul
      ? [
          [
            'stroll',
            2,
            '잔디마당 옆길',
            'Along Nodeul Yard',
            2.56,
            '잔디와 나무 사이로 이어지는 길',
            'A path between lawn and trees',
          ],
          [
            'stroll-west',
            4,
            '섬 서쪽 물가',
            'West waterfront',
            -2.76,
            '한강과 건너편 아파트',
            'Across the river to the skyline',
          ],
          [
            'stroll-north',
            5,
            '북쪽 산책길',
            'North river path',
            2.34,
            '둘레길 벤치와 안내판',
            'Riverside benches and signs',
          ],
          [
            'stroll-rise',
            46,
            '노들스탠드 오르기',
            'Up Nodeul Stand',
            2.59,
            '잔디마당에서 테라스까지',
            'From the lawn to the terrace',
          ],
          [
            'stroll-down',
            47,
            '잔디마당 내려가기',
            'Down to the lawn',
            0.52,
            '관람석 너머 한강과 여의도',
            'Past the seating towards the river',
          ],
          [
            'stroll-east',
            19,
            '동쪽 수변길',
            'East waterfront',
            -2.76,
            '한강대교 아래로 이어지는 길',
            'Along the bank towards Hangang Bridge',
          ],
        ]
      : [
          [
            'stroll',
            3,
            '선유교 위',
            'On Seonyugyo',
            2.52,
            '양화한강공원과 강 건너 풍경',
            'Yanghwa Park and the opposite bank',
          ],
          [
            'stroll-deck',
            6,
            '전망대 가는 길',
            'To the lookout',
            -2.56,
            '선유교 너머 양화 쪽 전망',
            'Looking back along the footbridge',
          ],
          [
            'stroll-garden',
            16,
            '수생식물원 옆',
            'Aquatic garden',
            2.38,
            '수련과 갈대 옆 나무 데크',
            'Boardwalk beside lilies and reeds',
          ],
          [
            'stroll-rise',
            0,
            '선유교 오르기',
            'Up to Seonyugyo',
            2.54,
            '양화한강공원 쪽 계단',
            'From Yanghwa Hangang Park',
          ],
          [
            'stroll-down',
            8,
            '섬 쪽 계단',
            'Down to the island',
            0.47,
            '전망대를 지나 공원으로',
            'Past the lookout into the park',
          ],
          [
            'stroll-park',
            21,
            '정화원 옆길',
            'Purification garden',
            -2.51,
            '자작나무 그늘이 드리운 산책로',
            'Path in the shade of the birches',
          ],
        ];
    return choices.map(([key, i, place, name, yaw, note, detail]) => {
      const visitor = visitors(g)[i],
        anchor = visitor.at(0).p;
      return {
        key,
        visitor,
        anchor,
        center: anchor,
        ko: place,
        en: name,
        note,
        detail,
        distance: 3.07,
        pitch: 0.157,
        yaw,
      };
    });
  }

  // Choose between the space below the title and the wider vertical
  // opening to its right. Keep a shoulder margin at both sides.
  function composition(w, h, left, right, top, header, bottom) {
    const gap = 0.151 * h;
    const overlap = left > w * 0.5 - gap;
    const beside = overlap && right - left > 2 * gap;
    const x = beside ? Math.max(w / 2, left + gap) : w / 2;
    return { w, h, x, top: Math.max(top, overlap && !beside ? header : 0) + 9, bottom: bottom - 9 };
  }
  function follow(g, visitor, time, camera, w, h, shift, sight, bounds = null) {
    const { p, grade, yaw } = visitor.at(time);
    // Lower the aim a little to keep both trainers in frame. Follow
    // already checks rails, walls and arcades before accepting a lens.
    const subject = { p: add(p, up, -0.158), yaw: yaw + Math.PI * 0.5, incline: Math.atan(grade) };
    if (bounds) {
      const { top, bottom } = bounds;
      shift = [bounds.x / w - 0.5, (top + bottom) / (2 * h) - 0.5];
      // Leave enough vertical space at the default distance even
      // if an obstacle has shortened the arm. Keep manual zoom.
      subject.room = Math.max(0.19, (bottom - top) / h) * Math.max(1, 3.07 / camera.distance);
    }
    const rig = { ...camera, mode: 'follow', turn: camera.yaw, lift: camera.pitch, follow: camera.distance };
    return S.HanCamera.optic(g, rig, subject, w, h, false, shift, sight);
  }

  S.HanWalkers = Object.freeze({
    visitors,
    strolls,
    follow,
    composition,
    rig,
    samples,
    pair,
    phaseAt,
    contact,
    shades,
    leg,
    sleeve,
    face,
    pedestrian,
    walkers,
    lane,
    shoePoint,
  });
})(globalThis.HWMStudio);
