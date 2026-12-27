/* Decorative, deterministic traffic and park visitors. The walker uses
 * the same pose, stride and clothing as the apartment. Only the chosen
 * walking distance can change the day. The rest is scene time. */
(function (S) {
  'use strict';
  const H = S.HanGeo,
    { M, pi, tau, up, add, rgb, random, ribbon } = H;
  const P = S.HanParks;
  const { Mat4 } = S.Math;
  const dark = 0x253039,
    glass = 0x485968,
    silver = 0x9aa1a0,
    white = 0xf2f1e8;
  const paint = [
    0xf8f5ec, 0x949da6, 0xcad5e1, 0x444647, 0x273140, 0x584139, 0xe88a38, 0xe9e7e6, 0xf4f0e9, 0x2e4053,
  ];
  function vehicle(kind) {
    if (kind !== 'train') return S.HanVehicles.build(kind, false, false).body;
    const m = H.writer(),
      { box, rod } = m;
    const l = 18.9,
      w = 2.95,
      r = 0.41;
    box([0, 0.12, 0], l * 0.94, 0.16, w * 0.84, 0x252726);
    for (const s of [-1, 1]) {
      for (const a of [-1, 1]) {
        const x = a * l * 0.411;
        rod([x, r, s * w * 0.32], [x, r, s * w * 0.51], r, 0x282630, 0, 9, r, true);
        rod([x, r, s * w * 0.512], [x, r, s * w * 0.519], r * 0.6, 0x98978f, M.steel, 8, r * 0.58, true);
      }
      box([l / 2, 0.76, s * w * 0.36], 0.095, 0.22, 0.4, 0xffe8b4, M.bulb);
      box([-l / 2, 0.76, s * w * 0.36], 0.1, 0.22, 0.4, 0xf0593a, M.glow);
    }
    box([0, 0.72, 0], l, 1.21, w, 0xaeb4b7, M.steel);
    box([0, 1.93, 0], l - 0.03, 1.59, w - 0.018, glass, M.steel);
    box([0, 3.52, 0], l, 0.3, w, white, M.steel);
    box([0, 3.8, 0], l * 0.49, 0.27, w * 0.71, silver, M.steel);
    box([0, 1.42, 0], l + 0.03, 0.3, w + 0.04, 0xffffff, M.paint);
    for (const x of [-6, -2, 2, 6]) box([x, 1.23, 0], 1.23, 2.27, w + 0.052, 0x617385, M.glass);
    for (let x = -l * 0.48; x < l * 0.49; x += 1.5)
      box([x, 1.93, 0], 0.092, 1.59, w + 0.015, silver, M.steel);
    return m.finish();
  }
  const { pedestrian } = S.HanWalkers;
  const { track } = S.HanTransit;
  const wrap = (d, l) => ((d % l) + l) % l;
  function fleet(g, traffic) {
    const rnd = random(g.nodeul ? 199 : 317),
      groups = [];
    const passenger = () => ({
      kind: rnd() < 0.29 ? 'suv' : 'car',
      color: rgb(paint[Math.floor(rnd() * paint.length)]),
    });
    const cityBus = (j) => ({ kind: 'bus', color: rgb(j % 2 ? 0x4eac42 : 0x0f68bc) });
    for (const road of traffic) {
      const { points, kind, speed, tint, lanes, stops } = road;
      const rail = kind === 'train';
      const count = rail ? 1 : (lanes ?? (g.nodeul ? 4 : 3));
      for (let i = 0; i < count; i++) {
        const t = rail
          ? track(ribbon(points, 0, 1.97, 0.16).map((q) => q[0]))
          : S.HanTransit.lane(road, i, count);
        const outer = !rail && i === (speed < 0 ? 0 : count - 1);
        const rows = [],
          rate = speed * (1 - 0.07 * i);
        if (stops && outer) {
          const schedule = S.HanTransit.service(t, stops, rate);
          for (let j = 0; j < schedule.n; j++)
            for (let k = 0; k < 6; k++)
              rows.push({
                ...(k ? passenger() : cityBus(j)),
                center: schedule.sample(0, j, k).d,
                index: j,
                rank: k,
              });
          groups.push({ t, rows, speed: rate, loop: t.length, schedule });
          continue;
        }
        const step = rail ? 19.54 : 43 + 16 * rnd();
        const n = rail ? 8 : Math.floor(t.length / step);
        const lead = rail ? t.length * 0.61 : step * rnd();
        for (let j = 0; j < n; j++) {
          const unit = rail
            ? { kind, color: rgb(tint || 0x3289b9) }
            : outer && !stops && j % 5 === 1
              ? cityBus(j)
              : passenger();
          const center = rail ? lead - j * step : lead + j * step + rnd() * 0.46 * step;
          rows.push({ ...unit, center });
        }
        groups.push({ t, rows, speed: rate, loop: t.length * (rail ? 1.84 : 1) });
      }
    }
    return groups;
  }
  // Average the heading and pitch over the two axle contacts rather
  // than snapping the entire body to the chord under its midpoint.
  function placement(t, d, direction, half) {
    const a = t.at(d - direction * half)[0],
      b = t.at(d + direction * half)[0];
    const delta = H.sub(b, a);
    return {
      p: P.mix(a, b, 0.5),
      yaw: Math.atan2(delta[2], delta[0]),
      pitch: Math.atan2(delta[1], Math.hypot(delta[0], delta[2])),
    };
  }
  function avatar(phase, walking, coarse, support = null) {
    const patches = S.HomeActor.build({
      p: [0, 0],
      heading: 0,
      phase,
      walking,
      support,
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
  function movingBatch(mesh, upload, motor = false, articulated = false) {
    const { vertices: v } = mesh;
    let radius = 0;
    for (let k = 0; k < v.length; k += 12)
      radius = Math.max(radius, v[k] ** 2 + v[k + 1] ** 2 + v[k + 2] ** 2);
    if (mesh.next) {
      const n = mesh.next;
      for (let k = 0; k < n.length; k += 6)
        radius = Math.max(radius, n[k] ** 2 + n[k + 1] ** 2 + n[k + 2] ** 2);
    }
    radius = articulated ? 2.5 : Math.sqrt(radius) + (mesh.next ? 0.21 : 0.01);
    const stride = motor || mesh.next ? 11 : 7;
    const batch = upload(mesh, articulated ? 7 : motor ? 5 : mesh.next ? 6 : 2, articulated),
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
      for (let k = 0; k < items.length; k += stride) {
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
        for (let i = 0; i < stride; i++) filtered[count++] = items[k + i];
      }
      if (!count) return;
      batch.place(filtered.subarray(0, count));
      batch.draw(u);
    }
    return { items, draw, update: batch.update };
  }
  function create(g, upload, traffic) {
    const batches = new Map(),
      groups = fleet(g, traffic);
    const groupsOnField = S.HanFootball?.practice(g) || [];
    const fieldCenter = g.names.find((p) => p.code === 'pitch')?.anchor;
    const addBatch = (name, mesh) => batches.set(name, movingBatch(mesh, upload));
    const V = S.HanVehicles;
    const trim = new Map();
    function motor(kind, far) {
      const key = kind + (far ? '/far' : '');
      if (!batches.has(key)) {
        const { body, glass } = V.build(kind, g.nodeul, far);
        batches.set(key, movingBatch(body, upload, true));
        if (glass) trim.set(key, movingBatch(glass, upload, true));
      }
      return batches.get(key).items;
    }
    addBatch('train', vehicle('train'));
    let atFeet, underBall;
    const steps = movingBatch(S.HanWalkers.contact(), upload, true);
    const parked = [];
    if (g.nodeul) {
      const frame = P.nodeulFrame;
      motor('parked', false);
      for (const [i, b] of S.HanPavilions.eastParking.entries()) {
        if (!b.occupied) continue;
        const backwards = (b.side === 1) !== (i % 3 === 1);
        parked.push(
          ...frame.point(b.x, b.z, 12.43),
          frame.yaw + (backwards ? pi : 0),
          ...rgb(paint[(i * 3) % paint.length]),
          0,
          i * 0.71,
          0,
          0,
        );
      }
    }
    const actor = upload(null, 1, true);
    const boats = [];
    let vessel = null;
    let stamp = '',
      model = null;
    const visitors = S.HanWalkers.visitors(g);
    const flight = S.HanSteps.visible(g),
      fitted = [];
    function cue(code, phase) {
      for (const { schedule } of groups)
        if (schedule) {
          const t = schedule.preview(code, phase);
          if (t !== null) return t;
        }
      return 0;
    }
    function update(
      view,
      {
        pose,
        clock = 0,
        trafficTime = clock,
        visitorTime = clock,
        vesselTime = clock,
        moving,
        walking = false,
        people = [],
        setting = 'park',
      },
    ) {
      for (const { items } of batches.values()) items.length = 0;
      const { p: mooring, yaw: course, pitch, d: station } = S.HanCruise.sample(g, vesselTime);
      const gap = P.gap(mooring, view.eye);
      vessel = null;
      if (gap < 2250) {
        const coarse = gap > 318;
        if (!boats[+coarse]) boats[+coarse] = movingBatch(S.HanCruise.ship(!coarse), upload, true);
        const mesh = boats[+coarse];
        mesh.items.length = 0;
        mesh.items.push(...mooring, course, 1, 1, 1, pitch, 0, 0, 0);
        vessel = { mesh, p: mooring, path: S.HanCruise.wake(g, station), time: vesselTime };
      }
      if (parked.length) batches.get('parked').items.push(...parked);
      for (const group of groups) {
        const { t, rows, speed, loop, schedule } = group;
        const sign = speed > 0 ? 1 : -1;
        for (const { center, kind, color, index, rank } of rows) {
          const visit = schedule?.sample(trafficTime, index, rank);
          const d = visit ? visit.d : wrap(center + speed * trafficTime, loop);
          if (d >= t.length) continue;
          if (kind === 'train') {
            const [p, yaw] = t.at(d);
            batches.get(kind).items.push(...p, yaw + (sign < 0 ? pi : 0), ...color);
            continue;
          }
          const { half, r } = V.spec[kind];
          const { p, yaw, pitch } = placement(t, d, sign, half);
          const far = P.gap(p, view.eye) > (kind === 'bus' ? 154 : 103);
          const distance = visit ? visit.travel : d * sign;
          const brake = visit ? Math.min(1, 2 * (1 - visit.speed / Math.abs(speed))) : 0;
          motor(kind, far).push(...p, yaw, ...color, pitch, -(distance / r) % tau, visit?.door || 0, brake);
        }
      }
      for (const [name, batch] of trim) {
        batch.items.length = 0;
        batch.items.push(...batches.get(name).items);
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
      let active = 0;
      steps.items.length = 0;
      if (setting !== 'quiet')
        for (const visitor of visitors) {
          const { p, yaw, tint, style, i, blend, grade } = visitor.at(visitorTime);
          const distance = P.gap(view.eye, p);
          if (distance > 610) continue;
          const kind = distance < 52 ? style : -1;
          // Only nearby climbers need a unique pose. Keep buffers for the
          // peak simultaneous count, independent of elapsed time or steps.
          const support = kind >= 0 && flight(p, yaw);
          if (support) {
            const { p: point, yaw: heading, gait } = support;
            const body = S.HanVisitors.body('walk' + style, null, S.HanWalkers.rig(0, gait));
            let batch = fitted[active];
            if (!batch) {
              batch = movingBatch(body, upload, false, true);
              fitted.push(batch);
              batches.set('walk/stairs/' + active, batch);
            } else batch.update(body);
            active++;
            batch.items.push(...point, heading, ...tint);
            S.HanWalkers.shades(steps.items, point, heading, 0, 0, 0, gait);
            continue;
          }
          if (kind >= 0) S.HanWalkers.shades(steps.items, p, yaw, grade, i, blend);
          const name = 'walk/' + kind + '/' + i;
          if (!batches.has(name)) addBatch(name, S.HanWalkers.pair(i, kind));
          batches.get(name).items.push(...p, yaw, ...tint, blend, grade, 0, 0);
        }
      model = null;
      if (!pose || !S.HomeActor || P.gap(pose.p, view.eye) > 274) return;
      const coarse = moving || P.gap(pose.p, view.eye) > 38;
      const phase = walking ? Math.round((((pose.at || 0) / S.HomeActor.stride) % 1) * 48) : 0;
      const climb = S.HanSteps.placement(pose, walking);
      const key = [
        phase,
        !!walking,
        !!coarse,
        climb ? pose.edge.index + '/' + climb.q + '/' + climb.ascending : '',
      ].join('/');
      if (stamp !== key) {
        stamp = key;
        actor.update(avatar((phase * tau) / 48, walking, coarse, climb?.gait));
      }
      model = Mat4.rotateY(Mat4.fromTranslation(add(pose.p, up, 0.133)), -(climb?.yaw ?? pose.yaw));
    }
    function draw(u, mirror, vp) {
      for (const [name, batch] of batches) if (!mirror || !name.startsWith('walk/')) batch.draw(u, vp);
      if (!mirror) vessel?.mesh.draw(u, vp);
      if (model && !mirror) actor.draw(u, model);
    }
    function contacts(u, vp) {
      for (const batch of trim.values()) batch.draw(u, vp);
      steps.draw(u, vp);
      atFeet?.draw(u, vp);
      underBall?.draw(u, vp);
    }
    return { update, draw, contacts, cue, boat: () => vessel };
  }
  S.HanMotion = Object.freeze({ create, track, fleet, placement, vehicle, pedestrian, avatar, movingBatch });
})(globalThis.HWMStudio);
