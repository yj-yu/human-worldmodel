/* Locomotion and picking. Only traversed metres cross into the body clock. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    M = S.HomeMap;
  const clamp = (v, l, h) => Math.min(h, Math.max(l, v));
  // Keep the up vector defined even when looking straight down at a step.
  const lookDown = -1.46;
  function initial() {
    return {
      p: [...M.spawn],
      yaw: -0.212,
      heading: -0.212,
      pitch: -0.192,
      phase: 0,
      bob: 0,
      walking: false,
      path: [],
      stepAngle: null,
      direction: null,
      guide: null,
      pivot: null,
      plan: false,
      follow: false,
      target: null,
    };
  }
  function stop(s) {
    s.pivot = null;
    s.guide = null;
    s.stepAngle = null;
    s.direction = null;
    s.path = [];
    s.target = null;
    s.walking = false;
    s.bob = 0;
  }
  function aim(s, id) {
    const [x, y, z] = M.station(id)[1],
      dx = x - s.p[0],
      dz = z - s.p[1];
    return [Math.atan2(dx, -dz), Math.atan2(y - 1.54, Math.hypot(dx, dz)) * 0.82];
  }
  function go(s, id, point, approach = null, opening = 0) {
    if (approach && !M.reachable(approach, id)) return false;
    // A timed walk supplies a checked leg of an existing route.
    // Keep its target until the last foot settles, without aiming at
    // a station or consuming the planner's copy of the waypoints.
    const stroll = id === 'walk';
    const to = approach || (!stroll && id ? M.station(id)[0] : point);
    const path = stroll ? point?.slice() : to && M.route(s.p, to, opening);
    if (!path) return false;
    s.pivot = null;
    s.direction = null;
    s.guide = S.HomeFootsteps.prepare(s.p, path, s.phase);
    s.path = path;
    s.target = id;
    return true;
  }
  const angle = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
  function turn(s, dx, dy) {
    stop(s);
    s.yaw += dx;
    s.pitch = clamp(s.pitch - dy, lookDown, 0.97);
    if (!s.follow || s.plan) s.heading = s.yaw;
  }
  // A route can safely catch up after a late draw. For live movement
  // keys keep the short limit, so a dropped frame cannot cause a lunge.
  function stepWindow(target, dt, speed) {
    const guided = target && target !== 'walk';
    const seconds = Math.min(guided ? 2.5 : 0.3, Math.max(0, dt)) * speed;
    const count = speed === 1 && seconds <= 0.3 ? 1 : Math.max(1, Math.ceil(seconds / 0.1));
    return { count, seconds: seconds / count };
  }
  function step(
    s,
    seconds,
    { right = 0, forward = 0, spin = 0, tilt = 0 } = {},
    plan = false,
    reduced = false,
    opening = 0,
  ) {
    if (right || forward || spin || tilt) turn(s, spin * seconds * 1.87, tilt * seconds * 1.42);
    const dt = clamp(seconds, 0, 0.3),
      pace = S.HomeDay.speed;
    s.direction = null;
    const outdoor = [];
    let m = 0,
      arrived = null;
    function move(dx, dz) {
      const pos = M.move(s.p, dx, dz, opening);
      const d = M.dist(s.p, pos);
      M.outdoorSegment(outdoor, s.p, pos, m, d);
      m += d;
      if (d > 1e-6) s.heading = Math.atan2(pos[0] - s.p[0], s.p[1] - pos[1]);
      s.p = pos;
      return d;
    }
    if (s.path.length) {
      if (s.guide && !s.guide.d) {
        const to = S.HomeFootsteps.course(s.guide, 0);
        if (S.HomeFootsteps.face(s, to, dt, plan || reduced)) {
          s.walking = false;
          s.bob = 0;
          s.yaw += angle(s.yaw, s.heading) * (1 - Math.exp(-9 * dt));
          return { m: 0, arrived: null };
        }
      }
      let travel = S.HomeFootsteps.advance(s.guide, pace * dt);
      // A near-finished stride can leave one tiny chord before the next
      // beat. Consume it on that beat. Dropping such chords across turns
      // can strand the clock just below a complete 75 m walking minute.
      const reached = 1e-12;
      while (s.path.length && travel > reached) {
        const q = s.path[0],
          d = M.dist(s.p, q);
        if (d <= reached) {
          s.path.shift();
          continue;
        }
        const x = q[0] - s.p[0],
          z = q[1] - s.p[1];
        const k = Math.min(1, travel / d);
        const actual = move(x * k, z * k);
        if (actual < reached) {
          stop(s);
          break;
        }
        travel -= k * d;
        if (M.dist(s.p, q) <= reached) s.path.shift();
      }
      if (s.guide && m) {
        s.guide.d += m;
        s.heading = S.HomeFootsteps.course(s.guide, s.guide.d);
      }
      const left = s.path.length;
      const close =
        s.target && s.target !== 'walk' && (!left || (left === 1 && M.dist(s.p, s.path[0]) < 0.65));
      const [yaw, pitch] = close ? aim(s, s.target) : [s.heading, -0.18];
      const k = 1 - Math.exp(-5 * dt);
      s.yaw += angle(s.yaw, yaw) * k;
      s.pitch += (pitch - s.pitch) * k;
    }
    if (!s.path.length && s.target === 'walk') {
      arrived = s.target;
      s.target = null;
    } else if (!s.path.length && s.target) {
      const [yaw, pitch] = aim(s, s.target);
      const diff = angle(s.yaw, yaw),
        k = reduced ? 1 : 1 - Math.exp(-9 * dt);
      s.yaw += diff * k;
      s.pitch += (pitch - s.pitch) * k;
      const turning = S.HomeFootsteps.face(s, yaw, m ? 0 : dt, plan || reduced);
      if (!turning && (Math.abs(diff) + Math.abs(pitch - s.pitch) < 0.06 || plan || reduced)) {
        s.yaw = s.heading = yaw;
        s.pitch = pitch;
        arrived = s.target;
        s.target = null;
      }
    } else if (right || forward) {
      const yaw = plan ? 0 : s.yaw,
        c = Math.cos(yaw),
        t = Math.sin(yaw),
        first = !plan && !s.follow,
        requested = first ? S.HomeGait.direction(right, forward) : null,
        speed = requested ? Math.min(pace, 1.21 * requested.length) : pace,
        a = (speed * dt) / Math.max(1, Math.hypot(right, forward));
      const [x, z] = s.p;
      move(...M.approachDoor(s.p, (right * c + forward * t) * a, (right * t - forward * c) * a, opening));
      if (first) {
        // Slide along the actual wall or cabinet, not the requested line.
        const dx = s.p[0] - x,
          dz = s.p[1] - z;
        s.direction = S.HomeGait.direction(dx * c + dz * t, dx * t - dz * c);
        s.heading = s.yaw;
      }
    }
    s.walking = m > 1e-6 && (!s.guide || s.path.length > 0);
    s.phase =
      m && s.guide
        ? S.HomeFootsteps.phase(s.guide)
        : (s.phase + (m * 2 * Math.PI) / (s.direction?.length ?? S.HomeActor.stride)) % (2 * Math.PI);
    s.stepAngle = m && s.guide ? s.guide.change : null;
    if (!s.path.length && !s.target) s.guide = null;
    s.bob = s.walking && !reduced ? S.HomeGait.bob(s.phase) * (s.guide?.strength ?? 1) : 0;
    return { m, arrived, ...(outdoor.length ? { outdoor } : {}) };
  }
  // Intersect a screen ray with the plane through the brass pull. Work
  // in metres, so an oblique view, page zoom and DPI need no tuning.
  function onRail(view, x, y) {
    const { origin: o, direction: d } = view.ray(x, y);
    if (d[2] >= -0.001) return null;
    const t = (M.sash.track + M.sash.pull - o[2]) / d[2];
    if (t <= 0) return null;
    return [o[0] + t * d[0], o[1] + t * d[1]];
  }
  // The louvres and illuminated ring form one dial. Map input to its
  // actual plane in metres. Leave a 40 degree stop at the front.
  function cleanerHit(view, x, y, shot) {
    const ray = view.ray(x, y);
    const { origin: o, direction: d } = ray,
      f = M.cleaner;
    if (shot !== 'top' && d[0] < -0.001) {
      const t = (f.x + f.face - o[0]) / d[0];
      const z = o[2] + t * d[2],
        h = o[1] + t * d[1];
      if (t > 0 && Math.abs(z - f.z) < f.width * 0.62 && Math.abs(h - f.level) < f.height * 0.67)
        return shot === 'full' ? 'face' : 'power';
    }
    if (shot === 'face' || d[1] >= -0.001) return null;
    const t = (f.h - o[1]) / d[1];
    if (t <= 0) return null;
    const dx = o[0] + t * d[0] - f.x,
      dy = o[2] + t * d[2] - f.z;
    const radius = Math.hypot(dx, dy);
    if (radius > f.r) return null;
    if (shot === 'full') return 'top';
    if (radius < 0.041) return 'power';
    const circle = 2 * Math.PI;
    let angle = (Math.atan2(dx, -dy) - f.start + circle) % circle;
    if (angle > (circle + f.span) / 2) angle = 0;
    return Math.round(Math.min(1, angle / f.span) * 600);
  }
  function grip(view, x, y, value, touch = false) {
    const q = onRail(view, x, y);
    const { origin, travel, y: level } = M.sash;
    const left = origin + (value * travel) / 100;
    const radius = touch ? 0.115 : 0.046;
    if (!q || Math.abs(q[0] - left) > radius || Math.abs(q[1] - level) > 0.157 + radius) return null;
    return { start: q[0] - left, value };
  }
  function pull(view, x, y, handle) {
    const q = onRail(view, x, y);
    if (!q) return handle.value;
    const percent = (100 * (q[0] - handle.start - M.sash.origin)) / M.sash.travel;
    return percent <= 2 ? 0 : percent >= 98 ? 100 : Math.round(percent);
  }
  const targets = {
    purifier: [M.furniture.purifier, M.cleaner.h],
    window: [[-3.88, -3.81, 0.99, -3.62], 2.43, 0.13],
    sofa: [M.furniture.sofa, 1.08],
    table: [M.furniture.table, 1.05],
    fridge: [M.furniture.fridge, 2.1],
    hob: [[-3.42, 3.107, -2.53, 3.67], 1.11],
    coffee: [[-4.79, 1.34, -4.07, 2.25], 1.48],
    sink: [[-4.79, -0.35, -4.07, 1.14], 1.25],
    bike: [M.furniture.bike, 1.37],
    bed: [M.furniture.bed, 0.91],
    desk: [M.furniture.work, 1.42],
    toilet: [M.furniture.toilet, 0.93],
    basin: [M.furniture.basin, 1.29],
  };
  function floorPick(point, opening = 0) {
    if (!point) return null;
    const [x, z] = point;
    for (const [id, [[left, top, right, bottom]]] of Object.entries(targets)) {
      if (x >= left - 0.012 && x <= right + 0.012 && z >= top - 0.012 && z <= bottom) return { id };
    }
    return M.free(point, M.radius, opening) ? { point, id: null } : null;
  }
  function pick(view, x, y, plan, opening = 0) {
    const ray = view.ray(x, y);
    const box = ([x1, z1, x2, z2], h, y0 = 0) => S.Math.Ray.rayAABBIntersect(ray, [x1, y0, z1], [x2, h, z2]);
    const near = plan ? Infinity : Math.min(...M.walls.map((w) => box(w, 2.72) ?? Infinity));
    const objects = { ...targets };
    if (!plan) {
      // A control can be above the counters, so test only its mounted
      // height. The cutaway omits this wall and its controls.
      for (const [k, { z, y, d, w, h }] of Object.entries(M.cooling)) {
        const x = M.extent[0],
          pad = k === 'unit' ? 0.015 : 0.026;
        objects[k] = [[x, z - w / 2 - pad, x + d + pad, z + w / 2 + pad], y + h / 2 + pad, y - h / 2 - pad];
      }
    }
    const hit = Object.entries(objects)
      .map(([id, b]) => [id, box(...b)])
      .filter(([, d]) => d !== null && d < near)
      .sort((a, b) => a[1] - b[1])[0];
    if (hit) return { id: Object.hasOwn(M.cooling, hit[0]) ? 'climate' : hit[0] };
    const point = view.ground(x, y);
    if (!point || !M.free(point, M.radius, opening) || (!plan && near < -ray.origin[1] / ray.direction[1]))
      return null;
    return { id: null, point };
  }
  S.HomePlayer = Object.freeze({
    initial,
    lookDown,
    stop,
    aim,
    turn,
    step,
    stepWindow,
    pick,
    floorPick,
    go,
    grip,
    pull,
    cleanerHit,
  });
})(globalThis);
