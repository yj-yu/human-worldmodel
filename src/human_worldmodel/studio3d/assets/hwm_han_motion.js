/* Decorative, deterministic traffic and park visitors. The walker uses
 * the same pose, stride and clothing as the apartment. Only the chosen
 * walking distance can change the day. The rest is scene time. */
(function (S) {
  'use strict';
  const H = S.HanGeo,
    { M, pi, tau, up, add, rgb, random, ribbon } = H;
  const P = S.HanParks,
    R = S.HanRoute;
  const { Mat4 } = S.Math;
  const dark = 0x253039,
    glass = 0x485968,
    silver = 0x9aa1a0,
    white = 0xf2f1e8;
  const paint = [
    0xf8f5ec, 0x949da6, 0xcad5e1, 0x444647, 0x273140, 0x584139, 0xe88a38, 0xe9e7e6, 0xf4f0e9, 0x2e4053,
  ];
  function vehicle(kind) {
    const m = H.writer(),
      { box, rod } = m;
    const bus = kind === 'bus',
      train = kind === 'train';
    const l = train ? 18.9 : bus ? 10.78 : 4.44,
      w = train ? 2.95 : bus ? 2.45 : 1.81;
    const r = train ? 0.41 : bus ? 0.475 : 0.312;
    const lamps = (x, h, b, t) => {
      for (const s of [-1, 1]) {
        box([x, h, s * w * 0.36], 0.095, b, t, 0xffe8b4, M.bulb);
        box([-x, h, s * w * 0.36], 0.1, b, t, 0xf0593a, M.glow);
      }
    };
    const axle = train ? l * 0.411 : bus ? l * 0.302 : l * 0.311;
    box([0, 0.12, 0], l * 0.94, 0.16, w * 0.84, 0x252726);
    for (const s of [-1, 1])
      for (const a of [-1, 1]) {
        const x = a * axle;
        rod([x, r, s * w * 0.32], [x, r, s * w * 0.51], r, 0x282630, 0, 9, r, true);
        rod([x, r, s * w * 0.512], [x, r, s * w * 0.519], r * 0.6, 0x98978f, M.steel, 8, r * 0.58, true);
      }
    if (bus || train) {
      const y = train ? 1.93 : 1.32,
        z = train ? 3.52 : 2.79;
      box(
        [0, train ? 0.72 : 0.41, 0],
        l,
        y - (train ? 0.72 : 0.41),
        w,
        train ? 0xaeb4b7 : 0xffffff,
        train ? M.steel : M.paint,
      );
      box([0, y, 0], l - 0.03, z - y, w - 0.018, glass, M.steel);
      box([0, z, 0], l, z * 0.085, w, white, M.steel);
      box([0, z * 1.08, 0], l * 0.49, 0.27, w * 0.71, silver, M.steel);
      if (train) {
        box([0, 1.42, 0], l + 0.03, 0.3, w + 0.04, 0xffffff, M.paint);
        for (const x of [-6, -2, 2, 6]) box([x, 1.23, 0], 1.23, 2.27, w + 0.052, 0x617385, M.glass);
      } else {
        box([l * 0.5, y + 0.9, 0], 0.11, 0.26, w * 0.85, 0x16262b, M.steel);
        box([l * 0.5 + 0.06, y + 0.94, 0], 0.055, 0.16, 0.83, 0xecab46, M.bulb);
        box([-1.07, 0.39, w * 0.5], 1.12, 2.31, 0.06, dark, M.glass);
      }
      for (let x = -l * 0.48; x < l * 0.49; x += 1.5)
        box([x, y, 0], 0.092, z - y, w + 0.015, silver, M.steel);
      lamps(l / 2, 0.76, 0.22, 0.4);
    } else {
      box([0, 0.314, 0], l, 0.5, w, 0xffffff, M.paint);
      box([0.02, 0.801, 0], l * 0.93, 0.135, w * 0.96, 0xffffff, M.paint);
      function top(z, a = 0.903) {
        return [
          [-1.68, a, z],
          [-0.99, 1.43, z * 0.81],
          [0.595, 1.43, z * 0.81],
          [1.26, a, z],
        ];
      }
      const a = top(-w * 0.47),
        b = top(w * 0.47);
      m.quad(...a, glass, M.steel);
      m.quad(...b.reverse(), glass, M.steel);
      b.reverse();
      for (let i = 0; i < 3; i++)
        m.quad(
          a[i],
          b[i],
          b[i + 1],
          a[i + 1],
          i === 1 ? 0xffffff : glass,
          i === 1 ? M.paint : M.steel,
          i === 1 ? up : null,
        );
      for (const q of [a, b]) {
        m.beam(q[0], q[1], 0.084, 0.065, 0xffffff, M.paint, false);
        m.beam(q[2], q[3], 0.083, 0.066, 0xffffff, M.paint, false);
        m.beam(P.mix(q[0], q[3], 0.48), P.mix(q[1], q[2], 0.47), 0.078, 0.081, dark, M.steel, false);
      }
      box([2.212, 0.364, 0], 0.092, 0.21, 0.79, dark, M.steel);
      if (kind !== 'parked') lamps(l * 0.5, 0.575, 0.16, 0.42);
      else
        for (const s of [-1, 1]) {
          box([2.22, 0.57, s * 0.65], 0.08, 0.167, 0.4, 0xd9ddda, M.glass);
          box([-2.22, 0.57, s * 0.65], 0.08, 0.17, 0.46, 0x8b3424, M.steel);
        }
    }
    return m.finish();
  }
  function pedestrian(k) {
    const m = H.writer(),
      skin = 0xd69877,
      shoe = 0x978d84;
    const w = 0.029 * Math.cos(2 * k);
    const waist = 0.92 + w;
    m.rod([0, waist - 0.09, 0], [0.045, 1.422 + w, 0], 0.163, 0xffffff, M.paint, 7, 0.193, true);
    m.rod([0.047, 1.41 + w, 0], [0.081, 1.71 + w, 0], 0.088, skin, 0, 7, 0.112);
    m.rod([0.073, 1.59 + w, 0], [0.064, 1.746 + w, 0], 0.121, 0x43291c, 0, 8, 0.084, true);
    for (const side of [-1, 1]) {
      const t = k + (side === -1 ? pi : 0);
      const co = Math.cos(t),
        si = Math.sin(t);
      const hip = [0, waist, side * 0.09],
        knee = [0.17 * si + 0.095, 0.494 + 0.025 * co, side * 0.104];
      const sole = [0.272 * si, 0.085 + 0.128 * Math.max(co, 0), side * 0.105];
      m.rod(hip, knee, 0.103, dark, 0, 5, 0.076);
      m.rod(knee, sole, 0.077, dark, 0, 5, 0.048);
      m.box([sole[0] + 0.062, sole[1] - 0.076, sole[2]], 0.26, 0.098, 0.135, shoe);
      const elbow = [-0.135 * si - 0.03, 1.105 + w, side * 0.227];
      m.rod([0.036, 1.36 + w, side * 0.162], elbow, 0.078, 0xffffff, M.paint, 5, 0.055);
      m.rod(
        elbow,
        [0.068 - 0.24 * si, 0.874 + w + 0.08 * si * si, side * 0.214],
        0.058,
        skin,
        0,
        5,
        0.045,
        true,
      );
    }
    return m.finish();
  }
  function track(points) {
    const pos = [0];
    for (let j = 1; j < points.length; j++) pos.push(pos.at(-1) + P.gap(points[j - 1], points[j]));
    const length = pos.at(-1);
    return {
      length,
      at(t) {
        let j = 1;
        while (j < pos.length - 1 && pos[j] < t) j++;
        const a = points[j - 1],
          b = points[j],
          p = P.mix(a, b, (t - pos[j - 1]) / (pos[j] - pos[j - 1]));
        return [p, Math.atan2(b[2] - a[2], b[0] - a[0])];
      },
    };
  }
  const wrap = (d, l) => ((d % l) + l) % l;
  function fleet(g, traffic) {
    const rnd = random(g.nodeul ? 199 : 317),
      groups = [];
    for (const { points, kind, width, speed, tint, lanes } of traffic) {
      const rail = kind === 'train';
      const count = rail ? 1 : (lanes ?? (g.nodeul ? 4 : 3));
      for (let i = 0; i < count; i++) {
        const dx = rail ? 1.97 : ((i + 0.5) / count - 0.5) * (width - 1.58);
        const t = track(ribbon(points, 0, dx, rail ? 0.16 : 0.008).map((q) => q[0]));
        const rows = [];
        const step = rail ? 19.54 : 43 + 16 * rnd();
        const n = rail ? 8 : Math.floor(t.length / step);
        const lead = rail ? t.length * 0.61 : step * rnd();
        for (let j = 0; j < n; j++) {
          const bus = !rail && ((i === 0 && speed < 0) || (i === count - 1 && speed > 0)) && j % 5 === 1;
          const color = rail
            ? tint || 0x3289b9
            : bus
              ? j % 2
                ? 0x126ac1
                : 0x55a836
              : paint[Math.floor(rnd() * paint.length)];
          const center = rail ? lead - j * step : lead + j * step + rnd() * 0.46 * step;
          rows.push({ center, kind: rail ? kind : bus ? 'bus' : 'car', color: rgb(color) });
        }
        groups.push({ t, rows, speed: speed * (1 - 0.07 * i), loop: t.length * (rail ? 1.84 : 1) });
      }
    }
    return groups;
  }

  function avatar(phase, walking, coarse) {
    const patches = S.HomeActor.build({
      p: [0, 0],
      heading: 0,
      phase,
      walking,
      yaw: 0,
      plan: true,
      opening: 0,
      coarse,
      detail: false,
    });
    // The home renderer encodes fibre tangents in the hair colour slot.
    // This program expects the source swatch, just like other materials.
    return S.HomeMesh.arrays(
      patches.filter((q) => q.layer === 4).map((q) => (q.m === S.HomeMesh.Mat.hair ? { ...q, layer: 0 } : q)),
    );
  }
  // Visitors and vehicles reuse one mesh per pose. Keep a sphere around
  // the full local mesh so a vehicle can enter the view at either end.
  function movingBatch(mesh, upload) {
    const { vertices: v } = mesh;
    let radius = 0;
    for (let k = 0; k < v.length; k += 12)
      radius = Math.max(radius, v[k] ** 2 + v[k + 1] ** 2 + v[k + 2] ** 2);
    radius = Math.sqrt(radius) + 0.01;
    const batch = upload(mesh, 2),
      items = [];
    let filtered = new Float32Array(0);
    function draw(u, vp) {
      if (!items.length) return;
      if (filtered.length < items.length) filtered = new Float32Array(2 * items.length);
      const norm = (k) => Math.hypot(vp[k], vp[k + 4], vp[k + 8]);
      const fw = radius * norm(3);
      const fx = radius * norm(0) + fw,
        fy = radius * norm(1) + fw,
        fz = radius * norm(2) + fw;
      let count = 0;
      for (let k = 0; k < items.length; k += 7) {
        const x = items[k],
          y = items[k + 1],
          z = items[k + 2];
        const w = x * vp[3] + y * vp[7] + z * vp[11] + vp[15];
        if (
          w < -fw ||
          Math.abs(x * vp[0] + y * vp[4] + z * vp[8] + vp[12]) > w + fx ||
          Math.abs(x * vp[1] + y * vp[5] + z * vp[9] + vp[13]) > w + fy ||
          Math.abs(x * vp[2] + y * vp[6] + z * vp[10] + vp[14]) > w + fz
        )
          continue;
        for (let i = 0; i < 7; i++) filtered[count++] = items[k + i];
      }
      if (!count) return;
      batch.place(filtered.subarray(0, count));
      batch.draw(u);
    }
    return { items, draw };
  }
  function create(g, upload, traffic) {
    const batches = new Map(),
      groups = fleet(g, traffic);
    const walk = R.circuit(g);
    const groupsOnField = S.HanFootball?.practice(g) || [];
    const fieldCenter = g.names.find((p) => p.code === 'pitch')?.anchor;
    const addBatch = (name, mesh) => batches.set(name, movingBatch(mesh, upload));
    for (const name of ['car', 'bus', 'train']) addBatch(name, vehicle(name));
    let atFeet, underBall;
    const parked = [];
    if (g.nodeul) {
      const frame = P.nodeulFrame;
      addBatch('parked', vehicle('parked'));
      for (const [i, b] of S.HanPavilions.eastParking.entries()) {
        if (!b.occupied) continue;
        const backwards = (b.side === 1) !== (i % 3 === 1);
        parked.push(
          ...frame.point(b.x, b.z, 12.43),
          frame.yaw + (backwards ? pi : 0),
          ...rgb(paint[(i * 3) % paint.length]),
        );
      }
    }
    for (let i = 0; i < 8; i++) addBatch(i, pedestrian((i * pi) / 4));
    const actor = upload(null, 1, true);
    let stamp = '',
      model = null;
    const rnd = random(722);
    const colors = [0xf3ecda, 0xc66743, 0x828c91, 0x40674d, 0x465b8b, 0xba9884, 0x37516c, 0x30313b];
    const visitors = Array.from({ length: 46 }, (_, i) => ({
      start: ((i + 0.72 * rnd()) * walk.length) / 46,
      speed: (0.85 + 0.58 * rnd()) * (i % 2 ? 1 : -1),
      tint: rgb(colors[Math.floor(rnd() * colors.length)]),
    }));
    function update(view, { pose, clock = 0, moving, walking = false, people = [], setting = 'park' }) {
      for (const { items } of batches.values()) items.length = 0;
      if (parked.length) batches.get('parked').items.push(...parked);
      for (const { t, rows, speed, loop } of groups) {
        for (const { center, kind, color } of rows) {
          const d = wrap(center + speed * clock, loop);
          if (d >= t.length) continue;
          const [p, heading] = t.at(d);
          batches.get(kind).items.push(...p, heading + (speed > 0 ? 0 : pi), ...color);
        }
      }
      // The main walker, traffic and parked cars are independent of
      // the optional groups. Each spectator pose is uploaded at most once.
      if (people.length && S.HanParks.gap(view.eye, g.center) < 890) {
        for (const { pose, p, color, yaw, phase, animate } of people) {
          const distance = P.gap(view.eye, p);
          if (distance > 251 && (phase * 31) % 1 > 0.2) continue;
          if (distance > 490) continue;
          if (!batches.has(pose)) addBatch(pose, S.HanVisitors.body(pose));
          const facing = animate ? yaw + 0.115 * Math.sin(clock * 1.6 + phase) : yaw;
          batches.get(pose).items.push(...p, facing, ...color);
        }
      }
      if (atFeet) atFeet.items.length = underBall.items.length = 0;
      if (groupsOnField.length && setting !== 'quiet' && P.gap(view.eye, fieldCenter) < 288) {
        if (!atFeet) {
          atFeet = movingBatch(S.HanFootball.shade(false), upload);
          underBall = movingBatch(S.HanFootball.shade(true), upload);
        }
        for (const [i, group] of groupsOnField.entries()) {
          const { players, ball } = group.sample(clock + group.wait + i * 1.47);
          for (const { p, yaw, key, style, tint } of players) {
            const name = 'player/' + style + '/' + key;
            if (!batches.has(name))
              addBatch(name, S.HanVisitors.body('player' + style, S.HanFootball.rig(key, style)));
            batches.get(name).items.push(...p, yaw, ...tint);
            atFeet.items.push(...p, yaw, 1, 1, 1);
          }
          if (!batches.has('ball')) addBatch('ball', S.HanFootball.ball());
          batches.get('ball').items.push(...ball.p, ball.yaw, ball.roll, 0, 0);
          underBall.items.push(...add(ball.p, up, -S.HanFootball.radius), ball.yaw, 1, 1, 1);
        }
      }
      if (setting !== 'quiet')
        for (const { start, speed, tint } of visitors) {
          const u = wrap(start + speed * clock, walk.length);
          const { p, yaw, edge } = R.pose(walk, u, 1.06);
          const direction = yaw + (speed < 0 ? pi : 0);
          const side = Math.min(0.91, edge.width * 0.286);
          const k = Math.floor((((u * 8) / 1.31) * (speed < 0 ? -1 : 1) + 120000) % 8);
          batches
            .get(k)
            .items.push(
              p[0] + side * Math.cos(direction),
              p[1] + 0.13,
              p[2] + side * Math.sin(direction),
              direction - pi * 0.5,
              ...tint,
            );
        }
      model = null;
      if (!pose || !S.HomeActor || P.gap(pose.p, view.eye) > 274) return;
      const coarse = moving || P.gap(pose.p, view.eye) > 38;
      const phase = walking ? Math.round((((pose.at || 0) / S.HomeActor.stride) % 1) * 48) : 0;
      const key = [phase, !!walking, !!coarse].join('/');
      if (stamp !== key) {
        stamp = key;
        actor.update(avatar((phase * tau) / 48, walking, coarse));
      }
      model = Mat4.rotateY(Mat4.fromTranslation(add(pose.p, up, 0.133)), -pose.yaw);
    }
    function draw(u, mirror, vp) {
      for (const [name, batch] of batches) if (!mirror || typeof name === 'string') batch.draw(u, vp);
      if (model && !mirror) actor.draw(u, model);
    }
    function contacts(u, vp) {
      atFeet?.draw(u, vp);
      underBall?.draw(u, vp);
    }
    return { update, draw, contacts };
  }
  S.HanMotion = Object.freeze({ create, track, fleet, vehicle, pedestrian, avatar, movingBatch });
})(globalThis.HWMStudio);
