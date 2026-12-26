/* Temporary, silent park installations. Real park geometry and public
 * paths stay in place when changing the activity or the time of day. */
(function (S) {
  'use strict';
  const H = S.HanGeo,
    V = S.HanVisitors,
    P = S.HanParks;
  const { M, pi, up, unit, sub, cross, add } = H;
  const shell = 0xe4e3d8,
    metal = 0x717c83,
    iron = 0x383c48,
    dark = 0x202329,
    blue = 0x67bdee,
    linen = 0xffd093;
  function fittings(frame, m, light) {
    const { point: p, yaw } = frame;
    const box = (x, z, y, w, h, d, c, mat = M.steel) => m.box(p(x, z, y), w, h, d, c, mat, yaw, c, true);
    const rod = (a, b, r = 0.036, c = metal) => m.rod(p(...a), p(...b), r, c, M.steel, 6);
    // The soft edges are drawn additively, depth tested against the stage.
    function halo(x, z, y, size, col) {
      light.quad(
        p(x, z - size, y - size),
        p(x, z + size, y - size),
        p(x, z + size, y + size),
        p(x, z - size, y + size),
        col,
        M.flare,
        null,
        1,
        1,
      );
    }
    function shaft(origin, end, col, radius) {
      const a = p(...origin),
        b = p(...end);
      const dir = unit(sub(b, a)),
        side = unit(cross(dir, up));
      for (const axis of [side, unit(cross(dir, side))]) {
        light.quad(
          add(a, axis, -0.067),
          add(a, axis, 0.067),
          add(b, axis, radius),
          add(b, axis, -radius),
          col,
          M.beam,
          null,
          1,
          1,
        );
      }
    }
    function can(x, z, h, c, size = 1, glow = 1.18) {
      const a = p(x, z, h),
        b = p(x + 0.36 * size, z, h - 0.185 * size);
      m.rod(a, b, 0.161 * size, dark, M.steel, 9, 0.198 * size, true);
      m.rod(b, p(x + 0.379 * size, z, h - 0.194 * size), 0.153 * size, c, M.beacon, 10, 0.159 * size, true);
      halo(x + 0.481 * size, z, h - 0.205 * size, glow, c);
    }
    function speaker(x, z, h, k) {
      for (let j = 0; j < k; j++) {
        const base = h + j * 0.352;
        box(x, z, base, 0.641, 0.333, 0.88, dark);
        box(x + 0.321, z, base + 0.016, 0.018, 0.29, 0.796, 0x11141a, M.grate);
        for (const s of [-1, 1]) box(x + 0.331, z + s * 0.387, base + 0.039, 0.016, 0.202, 0.028, iron);
      }
    }
    function screen(x, z, h, w, r, shift = 0) {
      box(x - 0.124, z, h - 0.12, 0.217, r + 0.238, w + 0.224, dark);
      m.quad(
        p(x, z - w / 2, h),
        p(x, z + w / 2, h),
        p(x, z + w / 2, h + r),
        p(x, z - w / 2, h + r),
        0xffffff,
        M.display,
        [Math.cos(yaw), 0, Math.sin(yaw)],
        1,
        1,
        shift,
        0,
      );
    }
    function desk(x, z, y, w) {
      box(x, z, y, 0.714, 0.847, w, dark);
      box(x, z, y + 0.836, 0.852, 0.132, w + 0.128, iron);
      box(x + 0.375, z, y + 0.68, 0.027, 0.046, w - 0.12, blue, M.beacon);
      for (const side of [-1, 1]) {
        const v = z + side * 0.282 * w;
        m.rod(p(x, v, y + 0.969), p(x, v, y + 1.01), 0.237, metal, M.steel, 16, 0.237, true);
        m.rod(p(x, v, y + 1.01), p(x, v, y + 1.013), 0.162, dark, 0, 13, 0.162, true);
      }
      for (let i = 0; i < 7; i++) {
        box(x + 0.12, (i - 3) * 0.074 + z, y + 0.959, 0.289, 0.024, 0.033, 0x9a9e9d);
        box(
          x + 0.024 * Math.cos(3 * i),
          (i - 3) * 0.074 + z,
          y + 0.977,
          0.067,
          0.053,
          0.046,
          i % 3 ? blue : linen,
          M.beacon,
        );
      }
    }
    return { p, box, rod, halo, shaft, can, speaker, screen, desk };
  }
  const festivalOrigin = () => {
    const f = P.nodeulFrame;
    const [x, , z] = f.point(-93.3, -6.6, 5.2);
    return H.frame(x, z, f.yaw);
  };
  function yard(m, lamp, people) {
    const f = festivalOrigin();
    const { p, box, rod, can, speaker, screen, desk, shaft } = fittings(f, m, lamp);
    const floor = 6.49;
    box(0.18, 0, 5.226, 10.51, 1.264, 23.6, dark);
    box(0.18, 0, floor - 0.136, 10.58, 0.136, 23.68, iron, M.panel);
    for (let k = -9; k <= 9; k++) {
      box(5.498, 1.21 * k, 5.44, 0.06, 0.813, 1.187, iron);
      box(5.534, 1.21 * k, 6.309, 0.052, 0.049, 1.15, k % 4 === 0 ? linen : blue, M.beacon);
    }
    // A ribbed textile canopy with two open ends and three triangulated ribs.
    const arc = (x, k, inside = 0) => {
      const a = (pi * k) / 32;
      return [x, (12.23 - inside) * Math.cos(a), floor + 2.16 + (7.12 - inside) * Math.sin(a)];
    };
    for (let i = 0; i < 32; i++) {
      const canvas = (x, k) => p(...arc(x, k, 0.13));
      m.quad(
        canvas(-4.83, i),
        canvas(4.81, i),
        canvas(4.81, i + 1),
        canvas(-4.83, i + 1),
        i % 2 ? shell : 0xd6dbe1,
        M.panel,
      );
      for (const x of [-4.83, 0.16, 4.81]) {
        rod(arc(x, i), arc(x, i + 1), 0.067, shell);
        rod(arc(x, i, 0.61), arc(x, i + 1, 0.61), 0.069, metal);
        rod(arc(x, i, i % 2 ? 0.61 : 0), arc(x, i + 1, i % 2 ? 0 : 0.61), 0.045, shell);
        rod(arc(x, i), arc(x, i, 0.61));
      }
      if (i % 2 === 0) rod(arc(-4.85, i, 0.35), arc(4.82, i, 0.35), 0.091, metal);
    }
    for (const side of [-1, 1]) {
      for (const x of [-4.82, 0.16, 4.81]) {
        for (const v of [11.62, 12.23]) rod([x, side * v, 5.24], [x, side * v, 8.72], 0.113);
        for (let j = 0; j < 5; j++)
          rod(
            [x, side * (j % 2 ? 11.62 : 12.23), 5.23 + j * 0.68],
            [x, side * (j % 2 ? 12.23 : 11.62), 5.91 + j * 0.68],
          );
      }
      box(0, 11.81 * side, floor, 9.55, 2.14, 0.153, 0x30343f);
      box(-4.83, 9.1 * side, floor, 0.353, 4.84, 4.85, iron);
      box(0.42, 9.67 * side, floor, 0.39, 5.36, 3.29, iron);
      screen(0.72, 9.67 * side, floor + 0.22, 2.86, 4.93, side * 1.26);
      speaker(4.18, side * 8.2, 8.646, 8);
      speaker(4.81, side * 10.19, floor, 3);
      for (const z of [7.99, 8.39]) rod([4.18, side * z, 11.4], [4.18, side * z, 13.48], 0.043);
      for (const z of [3.7, 6.44]) {
        const v = side * z;
        box(4.61, v, floor, 0.503, 0.263, 0.69, iron);
        can(4.78, v, floor + 0.239, blue, 0.79);
        shaft([5.11, v, 6.61], [12.7, v * 1.53, 15.7], blue, 0.74);
      }
      for (let j = 0; j < 5; j++) {
        const x = 3.47 + j * 0.28;
        box(x, side * 11.36, floor - 0.22 * (j + 1), 0.306, 0.187, 1.48, metal);
      }
    }
    screen(-4.51, 0, floor + 0.37, 14.76, 6.36);
    for (const x of [1.14, 4.11]) {
      for (const h of [13.91, 14.28]) rod([x, -5.94, h], [x, 5.94, h], 0.086, iron);
      for (let j = -10; j <= 10; j++) {
        const v = j * 0.559;
        rod([x, v, 13.91], [x, v + 0.278, 14.28], 0.041);
        rod([x, v, 14.28], [x, v + 0.278, 13.91], 0.044);
        if (j % 2 === 0) {
          const c = (j % 4 === 0) === x > 3 ? linen : blue;
          can(x, v, 13.68, c, 0.97);
          if (x > 3 && Math.abs(j) % 4 === 2) shaft([x + 0.3, v, 13.5], [2.3, v * 0.34, floor], c, 1.56);
        }
      }
      for (const v of [-5.58, 0, 5.58]) rod([x, v, 14.2], [x, v, v ? 14.56 : 15.41], 0.069);
    }
    desk(0.16, 0, floor, 4.65);
    people.add('mixer', p(-0.49, 0.24, floor), f.yaw, 0x92bcca);
    people.add('lead', p(3.54, -1.79, floor), f.yaw + 0.13, 0xf3eedd);
    // Only a small pool of light is added to the surrounding lawn.
    const [x, , z] = p(3.22, 0, 7.15);
    return [x, 7.15, z, 1 / 18];
  }

  // Intimate setup on one side of the restored tank. The spanning timber
  // walkway remains at its normal height, separate from the performers.
  function theatre(m, lamp, g, people) {
    const f = V.tank(g),
      { p, box, rod, can, speaker, desk, shaft, halo } = fittings(f, m, lamp);
    const y = 7.37;
    desk(2.47, -0.31, y, 1.88);
    people.add('mixer', p(1.83, -0.19, y), f.yaw, 0xb4a785);
    people.add('lead', p(3.32, 1.088, y), f.yaw + 0.12, 0xbd6153);
    for (const side of [-1, 1]) {
      speaker(2.87, side * 3.65, y, 2);
      for (const x of [2.16, 4.21]) {
        const z = side * (x > 4 ? 2.67 : 3.36);
        rod([x, z, y], [x, z, 10.34], 0.045, iron);
        box(x, z, y, 0.336, 0.11, 0.32, iron);
        can(x, z, 10.27, x > 4 ? linen : blue, 0.612, 0.64);
        shaft([x, z, 10.14], [3.01, z * 0.27, y], x > 4 ? linen : blue, 0.75);
      }
    }
    // Festoon strings and lanterns drape between the two rear masts.
    const sample = (t) => [2.16, 3.36 * t, 9.974 + 0.381 * t * t];
    for (let i = -8; i < 8; i++) {
      const a = sample(i / 8),
        b = sample((i + 1) / 8);
      rod(a, b, 0.014, iron);
      if (i % 2 === 0) {
        const [x, z, h] = a;
        m.rod(p(x, z, h - 0.188), p(x, z, h), 0.085, linen, M.beacon, 9, 0.086, true);
        halo(x + 0.112, z, h - 0.08, 0.435, linen);
      }
    }
    const [x, , z] = p(3.7, 0, 7.9);
    return [x, 7.9, z, 1 / 7.8];
  }
  // Plan extents in the same local coordinates as the deck and masts.
  function footprint(g) {
    const p = (g.nodeul ? festivalOrigin() : V.tank(g)).point;
    const [a, b, width] = g.nodeul ? [-5.11, 5.47, 11.84] : [1.71, 4.49, 3.91];
    return [
      [a, -width],
      [b, -width],
      [b, width],
      [a, width],
    ].map(([u, v]) => {
      const [x, , z] = p(u, v, 0);
      return [x, z];
    });
  }
  function lens(g, show) {
    if (g.nodeul) {
      const p = festivalOrigin().point;
      return { eye: p(32.5, 4.36, 8.02), target: p(2, 0, 10.38) };
    }
    const p = V.tank(g).point;
    return show
      ? { eye: p(11.91, 2.77, 11.22), target: p(3.15, 0.24, 8.48) }
      : { eye: p(18.1, 7.89, 16.51), target: p(0.7, 0, 8.44) };
  }
  // Small analytic contact shadows survive at dusk when the direct sun
  // map is off. Keep each ellipse on its own tread or patch of grass.
  function contacts(m, people) {
    function shade(point, yaw, a, b, gain, x = 0, z = 0) {
      const f = H.transform(point, yaw);
      const corner = (u, v) => f(x + a * u, 0.006, z + b * v);
      m.quad(corner(-1, -1), corner(-1, 1), corner(1, 1), corner(1, -1), [gain, 0, 0], M.contact, up, 1, 1);
    }
    for (const { pose, p, yaw } of people) {
      if (pose.startsWith('seat')) shade(p, yaw, 0.233, 0.416, 0.78);
      else if (pose.startsWith('mat')) shade(p, yaw, 0.477, 0.582, 0.69, 0.13);
      else {
        shade(p, yaw, 0.527, 0.53, 0.49, 0.01);
        for (const side of [-1, 1]) shade(p, yaw, 0.25, 0.147, 0.71, 0.066 - 0.081 * side, 0.139 * side);
      }
    }
  }
  function create(g, setting) {
    const m = H.writer(),
      lamp = H.writer();
    const people = V.population(g, setting);
    let anchor = [0, 0, 0, 0];
    if (setting === 'festival') {
      anchor = g.nodeul ? yard(m, lamp, people) : theatre(m, lamp, g, people);
    } else if (g.nodeul && setting !== 'quiet') V.picnic(m, people.add, g.ground);
    contacts(lamp, people.persons);
    return { mesh: m.finish(), light: lamp.finish(), anchor, people: people.persons };
  }
  S.HanStage = Object.freeze({ lens, create, footprint });
})(globalThis.HWMStudio);
