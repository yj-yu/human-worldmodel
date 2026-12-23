/* A bowl at the south seat. Only the food ledger sets what was eaten.
 * Remaining mass controls the relative filled volume of the lathed bowl.
 * One gesture illustrates a share of the complete dish, broth included. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    G = S.HomeMesh,
    T = G.Mat;
  const pi = Math.PI,
    tau = 2 * pi;
  const unit = (x) => Math.max(0, Math.min(1, x));
  function ease(a, b, x) {
    const t = unit((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  }
  const mix = (a, b, f) => a + f * (b - a);
  const along = (a, b, f) => a.map((x, k) => mix(x, b[k], f));
  const center = [-2.51, 0.867, -0.748];
  // Interior vertices shared with HomeKitchen.bowl. The level stays
  // below the rim. Work in relative volumes, not inferred mL of water.
  const inside = [
    [0, -0.036],
    [0.055, -0.026],
    [0.078, 0.012],
    [0.086, 0.042],
  ];
  function capacity(y) {
    let v = 0,
      r = 0;
    for (let i = 1; i < inside.length; i++) {
      const [a, u] = inside[i - 1],
        [b, w] = inside[i];
      const h = Math.min(w, y) - u;
      if (h <= 0) break;
      r = mix(a, b, h / (w - u));
      v += (h * (a * a + a * r + r * r) * pi) / 3;
      if (y < w) break;
    }
    return { y, r, v };
  }
  const full = capacity(0.033);
  function level(left) {
    const target = unit(left) * full.v;
    let lo = inside[0][1],
      hi = full.y;
    if (!target) return capacity(lo);
    for (let i = 0; i < 26; i++) {
      const y = (hi + lo) / 2;
      if (capacity(y).v < target) lo = y;
      else hi = y;
    }
    return capacity(hi);
  }
  function stock(p, clock = 0) {
    const left = (1 - p.offset) * (1 - clock);
    return { left, ...level(left) };
  }
  // The local x axis points from the wet ends towards the hand.
  const tip = [-0.116, -0.003, 0.014];
  const wrist = [0.084, -0.043, 0.046];
  function dish(plate, phase) {
    const state = S.HomeServing.state(plate, phase);
    const { i, t, part, clock } = state;
    const fill = stock(plate, clock);
    const heat = plate.heat;
    const thermal =
      heat && S.HomeHob.advanceBowl(heat.start, heat, clock * (heat.start.duration - heat.start.eaten), true);
    const up = ease(0.087, 0.372, t),
      down = ease(0.614, 0.97, t);
    const reach = up - down;
    const grip = ease(0.014, 0.1, t) - ease(0.55, 0.633, t);
    const lift = 4 * reach * (1 - reach);
    const turn = -0.2 + 0.4 * reach + 0.065 * Math.cos(i * 2.4) * lift;
    const roll = 1.198 - 1.16 * reach - 0.064 * part * reach;
    const tilt = -0.18 + 0.19 * reach;
    const axes = G.basis(turn, roll, tilt);
    const gap = 0.015 - 0.009 * grip;
    // Re-open the sticks as the last strands slip free. Translate the
    // wrist away from the face, leaving the strand end at the lips.
    const release = ease(0.384, 0.635, t);
    const leave = [0.01 + 0.046 * release, -0.008 - 0.073 * release, -0.009 - 0.048 * release];
    // Move to the next spot over the broth without popping at a boundary.
    const pick = (k) => [Math.sin(2.4 * k) * 0.015, Math.cos(2.4 * k) * 0.012];
    const [x, z] = along(pick(i), pick(i + 1), down);
    const pickup = [center[0] + x, center[1] + Math.max(-0.023, fill.y - 0.009), center[2] + z];
    return {
      id: 'ramyeon',
      spoon: true,
      bowl: true,
      sticks: true,
      width: 0.021,
      served: true,
      plate,
      phase,
      reach,
      turn,
      roll,
      tilt,
      axes,
      wrist,
      tip: G.apply(tip, axes),
      lift,
      leave,
      pickup,
      gap,
      fill,
      state,
      thermal,
    };
  }
  // The lip endpoint in eye view lies under the near edge of the lens.
  const firstLips = Object.freeze([0, -0.075, 0.002]);
  function pose(d, height, lips) {
    const [x, z] = S.HomeActor.seat('table').p;
    const from = G.sub(d.pickup, [x, height, z]);
    const eye = lips === firstLips;
    // In eye view keep the hand in the lower visual field as the
    // noodles span the gap to the lips, below the camera's near plane.
    const to = G.add(lips, eye ? G.add(d.leave, [0.006, -0.011, -0.092]) : d.leave);
    const bite = along(from, to, d.reach);
    // Clear the porcelain vertically before drawing the hand across it.
    bite[1] += 0.101 * d.lift;
    const toward = eye ? 0.425 : 0.26;
    bite[2] = mix(from[2], to[2], ease(toward, 1, d.reach)) - 0.012 * d.lift;
    const grip = G.sub(bite, d.tip);
    const bowl = G.sub(G.sub(center, [x, height, z]), grip);
    return { grip, tip: bite, lips, bowl, worldY: height + grip[1], mouth: G.sub(lips, grip) };
  }
  function sticks(m, d) {
    const dark = 0x733921,
      light = 0xcc8643;
    for (const side of [-1, 1]) {
      // The lower stick is braced against the hand. Rotate the upper
      // about its pad rather than changing the length of either stick.
      const a = [tip[0], side === 1 ? -0.006 + d.gap : -0.006, tip[2] + side * 0.0016];
      const pad = [0.033, side === 1 ? 0.00587 : -0.00245, side === 1 ? 0.012 : 0.02075];
      const axis = G.unit(G.sub(pad, a));
      const at = (u) => G.add(a, G.scale(axis, u));
      const width = (x) => 0.00182 + x * 0.0092;
      function span(u, v, color, mat = T.veneer) {
        m.rod(at(u), at(v), width(u), color, mat, 12, width(v));
      }
      span(0, 0.036, 0x9d5229);
      span(0.036, 0.135, light);
      span(0.135, 0.201, dark);
      span(0.201, 0.205, 0xd89d54, T.brass);
      span(0.205, 0.211, dark);
      span(0.211, 0.213, 0xf6c77b, T.brass);
      span(0.213, 0.228, dark);
      m.ball(...a, width(0), width(0), width(0), 0xad682e, 0, 10);
    }
  }
  const palette = [0xffd469, 0xffdf94, 0xf5bd4e, 0xffdc83, 0xfaba57];
  // Sweep a round noodle through parallel transported frames. Resolve
  // the actual arc length, so feeding one end into the mouth shortens
  // the free end by the same length even while the wrist moves away.
  function sweep(m, path, r, color, coarse) {
    const last = path.length - 1;
    if (last < 1) return;
    let across = [1, 0, 0];
    const sections = path.map(({ p }, j) => {
      const axis = G.unit(G.sub(path[Math.min(last, j + 1)].p, path[Math.max(0, j - 1)].p));
      let y = G.cross(across, axis);
      if (Math.hypot(...y) < 0.001) y = G.cross([0, 0, 1], axis);
      y = G.unit(y);
      across = G.cross(axis, y);
      return [across, y];
    });
    m.patch(last, coarse ? 4 : 7, path[last].s, tau * r, color, T.ceramic, (u, v, i) => {
      const [a, b] = sections[i];
      const n = G.add(G.scale(a, Math.cos(v * tau)), G.scale(b, Math.sin(v * tau)));
      const edge = i === 0 || i === last ? 0.42 : 1;
      return [G.add(path[i].p, G.scale(n, r * edge)), n];
    });
  }
  function strand(d, anchor, j, coarse = false) {
    const { t, part, i } = d.state;
    const hold = ease(0.065, 0.115, t);
    if (!hold || t >= 0.602) return [];
    const length = (0.182 + 0.077 * Math.cos(1.72 * j + i * 1.1)) * (1 - part);
    if (length < 0.0006) return [];
    const alpha = j * 2.4 + 0.52 * i;
    const root = G.apply([tip[0] + 0.0019 * j, tip[1], tip[2] + 0.0029 * Math.cos(alpha)], d.axes);
    const max = length * hold;
    let s = 0;
    const path = [];
    function push(p) {
      if (!path.length) {
        path.push({ p, s });
        return true;
      }
      const q = path.at(-1).p;
      const ds = Math.hypot(...G.sub(p, q));
      if (ds < 1e-7) return true;
      if (s + ds >= max) {
        if (max > s + 1e-6) path.push({ p: along(q, p, (max - s) / ds), s: max });
        return false;
      }
      s += ds;
      path.push({ p, s });
      return true;
    }
    const join = ease(0.305, 0.372, t);
    const lip = G.add(anchor.mouth, [0.0013 * (j - 4), 0.0017 * Math.cos(alpha), 0.0012]);
    const from = along(root, lip, join);
    const distance = Math.hypot(...G.sub(from, root));
    const count = coarse ? 8 : 18;
    for (let k = 0; k <= count; k++) {
      const v = k / count,
        point = along(from, root, v);
      point[1] -= Math.sin(v * pi) * (0.13 * distance + 0.0012 * join);
      const wave = Math.sin(pi * v) * join * Math.min(0.0025, distance * 0.046);
      const twist = v * tau * 3 + alpha + 3.2 * part;
      point[0] += wave * Math.sin(twist);
      point[1] += wave * Math.cos(twist);
      if (!push(point)) return path;
    }
    // Keep the submerged end near the pickup point until it clears the
    // liquid. It then hangs from the moving tip with a small lateral lag.
    const drop = anchor.worldY + root[1] - center[1] - d.fill.y;
    const depth = Math.min(max, Math.max(0, drop + 0.004));
    const back = G.sub(anchor.bowl, root);
    const submerged = 1 - ease(0.6 * length, length, drop);
    const turns = coarse ? 26 : 59;
    const curl = 0.0019 + 0.00074 * Math.cos(alpha);
    for (let k = 1; k <= turns; k++) {
      const h = (depth * k) / turns;
      const wave = 258 * h + alpha + 5.7 * t;
      const bend = submerged * ease(0, 1, k / turns);
      const spread = ease(0, 0.046, h);
      const x = back[0] * bend + 0.009 * Math.cos(alpha) * spread;
      const z = back[2] * bend + (0.016 * Math.sin(alpha) - 0.019 * Math.sin(5 * t)) * spread;
      const sample = G.add(root, [
        x + curl * (Math.sin(wave) - Math.sin(alpha + 5.7 * t)),
        -h,
        z + curl * (Math.cos(wave) - Math.cos(alpha + 5.7 * t)),
      ]);
      // Guide the trailing end along the interior before it clears
      // the rim. Reserve the tube radius, including the coarser mesh.
      // Relax the constraint above the lip rather than snapping free.
      const delta = G.sub(sample, anchor.bowl);
      if (delta[1] < 0.105) {
        const limit = Math.max(0.001, capacity(delta[1] - 0.003).r - 0.0045);
        const radial = Math.hypot(delta[0], delta[2]);
        if (radial > limit) {
          const trim = (1 - limit / radial) * (1 - ease(0.05, 0.105, delta[1]));
          sample[0] -= trim * delta[0];
          sample[2] -= trim * delta[2];
        }
      }
      if (!push(sample)) break;
    }
    return path;
  }
  function lifted(m, d, anchor, coarse) {
    for (let j = 0; j < 9; j += coarse ? 2 : 1) {
      const path = strand(d, anchor, j, coarse);
      sweep(m, path, coarse ? 0.0022 : 0.00168, palette[j % palette.length], coarse);
    }
  }
  function surface(m, fill, phase) {
    const { r, y, left } = fill;
    if (r < 0.001) return;
    // A slight moving meniscus inside the interpolated inner wall.
    const w = r * 1.009;
    m.patch(48, 8, tau * w, w, 0xe65c1f, T.water, (u, v) => {
      const a = tau * u,
        theta = 18 * v - 9 * phase;
      const h = 0.00057 * Math.cos(theta) * v * (1 - v) + 0.00052 * v ** 10;
      const slope =
        (0.00057 * (Math.cos(theta) * (1 - 2 * v) - 18 * Math.sin(theta) * v * (1 - v)) + 0.0052 * v ** 9) /
        w;
      const x = Math.cos(a),
        z = Math.sin(a);
      return [[w * v * x, y + h, w * v * z], G.unit([-slope * x, 1, -slope * z])];
    });
    if (left < 1e-5) return;
    const scale = Math.min(r / full.r, Math.pow(left, 0.34));
    m.group(0, y + 0.001 - 0.002 * (1 - left), 0, 0.08 * Math.sin(phase * tau), () =>
      S.HomeHobRender.noodles(m, scale),
    );
    // Dispersed chili oil and minute bubbles at the edge of the stock.
    for (let i = 0; i < 27; i++) {
      const a = i * 2.4 + phase * 0.12;
      const q = w * (0.63 + 0.29 * (Math.sin(i * 1.796) + 1) * 0.5);
      const size = 0.00056 * (1.1 + (i % 4)) * Math.min(1, scale * 2);
      m.ball(
        q * Math.cos(a),
        y + 0.00023,
        q * Math.sin(a),
        size,
        size * 0.29,
        size,
        i % 3 ? 0xf98d21 : 0xffdb8d,
        T.water,
        7,
      );
    }
  }
  // Optical proxy only. No extra mass is removed from either ledger.
  function mist(d) {
    const heat = d.thermal;
    if (!heat) return { strength: 0, time: 0 };
    const lift = unit((heat.temp - Math.max(32, d.plate.heat.temperature + 8)) / 34);
    return {
      strength: 0.93 * lift ** 1.5 * Math.sqrt(d.fill.left),
      time: d.phase * S.HomeServing.seconds(d.plate),
    };
  }
  S.HomeNoodles = Object.freeze({
    firstLips,
    mist,
    center,
    inside,
    capacity,
    level,
    stock,
    dish,
    pose,
    sticks,
    lifted,
    strand,
    surface,
  });
})(globalThis);
