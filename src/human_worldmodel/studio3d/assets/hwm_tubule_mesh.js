/* Proximal tubule cutaway. The micron geometry is illustrative apart
 * from the three outer diameters. Quantities belong to the bilateral
 * ledger, not one tubule, cell or protein. See TUBULE_GEOMETRY.md. */
(function (S) {
  'use strict';
  const E = S.Epithelium,
    { mat, random } = E;
  const { builder, identity, line, ball, samples } = S.MicroMesh;
  const { Vec3: V, clamp, lerp } = S.Math;
  const { PI, sin, cos, abs, floor, min } = Math;
  const tau = 2 * PI,
    wrap = (t) => t - floor(t);
  const diameters = Object.freeze([54.2, 58.1, 56.6]);
  const radii = diameters.map((v) => v / 2);
  const A = [1, 0, 0],
    Y = [0, 1, 0],
    Z = [0, 0, 1];
  const extent = 46;
  function blood(x, cell, d = 0) {
    if (cell) return [x, -12.65 + 0.26 * sin(0.33 * x), -2.7 + 0.44 * cos(0.31 * x)];
    const c = axis(x),
      angle = -1.29 + 0.16 * sin(x * 0.077);
    return [x, c[1] + (radii[d] + 6.4) * sin(angle), c[2] + (radii[d] + 6.4) * cos(angle)];
  }
  function red(low) {
    const mesh = S.GasMesh.erythrocyte(low);
    for (let i = 0; i < mesh.values.length; i += 3) mesh.values[i] = mat.blood;
    return mesh;
  }
  // Half-open peritubular vessel, with a double wall and sealed cut lips.
  function channel(cell, d, low) {
    const b = builder(),
      length = cell ? 42 : 2 * extent + 23;
    const n = low ? 27 : 68;
    function surface(u, v, r) {
      const x = length * (u - 0.5),
        q = blood(x, cell, d),
        a = PI * (0.47 + 1.06 * v);
      return [x, q[1] + r * sin(a), q[2] + r * cos(a)];
    }
    for (const [r, kind] of [
      [4.96, mat.vessel],
      [4.48, mat.wall],
    ]) {
      b.patch(n, low ? 10 : 28, (u, v) => [surface(u, v, r), kind, u, v], false, 0, kind === mat.wall);
    }
    for (const side of [0, 1]) {
      b.patch(n, 3, (u, v) => [surface(u, side, 4.48 + v * 0.48), mat.cap, v, u]);
      line(
        b,
        mat.cap,
        Array.from({ length: n + 1 }, (_, i) => surface(i / n, side, 4.72)),
        0.248,
        low ? 5 : 9,
      );
    }
    return b.finish();
  }
  function cells(draws, mesh, cell, d, phase) {
    const spacing = 10.28;
    for (let j = -6; j <= 6; j++) {
      const x = (j - wrap(phase * 2)) * spacing;
      if (abs(x) > (cell ? 18 : extent + 6.9)) continue;
      const center = blood(x, cell, d),
        axis = V.normalize(V.sub(blood(x + 0.01, cell, d), blood(x - 0.01, cell, d)));
      const up = V.normalize(V.cross(Z, axis));
      const a = 0.5 + 0.35 * sin(x * 0.38);
      const right = V.add(V.scale(axis, cos(a)), V.scale(V.cross(axis, up), sin(a)));
      draws.push({ mesh, pose: { ...identity, center, right, up, front: V.cross(right, up) } });
    }
  }
  function signal(kind, low) {
    const b = builder();
    ball(b, kind, [0, 0, 0], 1, low ? 7 : 15, low ? 5 : 11);
    return b.finish();
  }
  function carrier(b, x, y, kind) {
    for (let i = 0; i < 7; i++) {
      const a = (i * tau) / 7,
        c = cos(a),
        s = sin(a),
        q = 0.14 + 0.03 * c;
      const p = [x + 0.25 * c, y, 0.31 + 0.205 * s];
      const f = { right: [1, 0, 0], up: [0, 0, -1], front: Y };
      ball(b, kind, p, [q, q, 0.385 + 0.109 * s], 9, 6, 1, f);
    }
  }
  const gate = [-2.13, 7.06, 0.44],
    outlet = [2.14, -7.2, 0.43];
  const route = [
    [-2.31, 10.18, 0.17],
    [-2.21, 9.3, 0.4],
    gate,
    [-2, 5.77, 0.36],
    [-3.64, 4.4, 0.4],
    [-4.1, 2.84, 0.56],
    [-4.05, 0.12, 0.68],
    [-3.73, -2.45, 0.74],
    [-2.56, -4.46, 0.64],
    [-0.1, -5.1, 0.43],
    [1.62, -5.64, 0.47],
    outlet,
    [2.4, -7.76, -0.4],
    [2.31, -8.32, -1.39],
    [2.29, -8.72, -0.58],
  ];
  function interpolate(points, t) {
    const i = clamp(t, 0, 1) * (points.length - 1),
      j = min(points.length - 2, floor(i));
    return V.lerp(points[j], points[j + 1], i - j);
  }
  function pathMesh(low, vessels) {
    const b = builder();
    carrier(b, gate[0], gate[1], mat.channel);
    carrier(b, outlet[0], outlet[1], mat.glut);
    carrier(b, -3.01, -7.19, mat.pump);
    // A fine schematic lane, drawn just in front of the cut.
    line(b, mat.route, samples(vessels ? route : route.slice(0, 12), low ? 3 : 8), 0.023, 5);
    return b.finish();
  }
  function layers(cache, view, clock, low) {
    const cell = view.mode === 'epithelium',
      d = clock.depth ?? 0;
    const phase = wrap(clock.phase ?? 0);
    const key = (cell ? 'epithelium' : 'tubule' + d) + (low ? 'L' : 'H');
    const s = (cache[key] ??= { main: cell ? E.cell(low) : tube(d, low), blood: channel(cell, d, low) });
    const particles = (cache['particles' + low] ??= {
      red: red(low),
      sugar: signal(mat.sugar, low),
      trace: signal(mat.trace, low),
      spill: signal(mat.spill, low),
      na: signal(mat.sodium, low),
    });
    const draws = [{ mesh: s.main, pose: identity }];
    if (clock.vessels !== false) {
      draws.push({ mesh: s.blood, pose: identity });
      if (!cell) draws.push({ mesh: (s.network ??= network(d, low)), pose: identity });
      cells(draws, particles.red, cell, d, phase);
    }
    if (clock.markers !== false) {
      if (cell) {
        const path = (s['path' + (clock.vessels !== false)] ??= pathMesh(low, clock.vessels !== false));
        s.route ??= samples(route, low ? 3 : 8);
        draws.push({ mesh: path, pose: identity });
        if (clock.returned !== false)
          for (let i = 0; i < 6; i++) {
            const f = wrap(phase + i / 6);
            if (f > 11 / 14 && clock.vessels === false) continue;
            const center = interpolate(s.route, f);
            draws.push({
              mesh: particles.sugar,
              pose: { ...identity, center, scale: 0.26 * clamp((1 - f) * 9, 0.12, 1) },
            });
            if (f < 0.247) {
              const shift = V.add(center, [0.39 - 0.6 * f, 0.09, 0.046]);
              draws.push({ mesh: particles.na, pose: { ...identity, center: shift, scale: 0.149 } });
            }
          }
      } else routeTubule(draws, particles, clock, d, s, low);
    }
    return draws;
  }
  const columns = 7,
    lanes = 12,
    segment = tau / lanes,
    length = (extent * 2) / columns;
  function axis(x) {
    return [x, 3.05 * sin(x * 0.059 + 0.4) - 0.024 * x, 2.28 * cos(0.052 * x + 0.29)];
  }
  function polar(x, a, r, z = 0) {
    const c = axis(x);
    return [x, c[1] + r * sin(a), c[2] + r * cos(a) + z];
  }
  // One shared chart, in longitudinal cell widths, azimuthal indices
  // and fractional wall depth. Neighbors agree at every face. The basal
  // envelope remains exactly the selected reference diameter.
  function chart(s, h, w, d) {
    const q = h * segment,
      t = (s * PI) / columns;
    const x =
      -extent +
      length * s +
      sin(t) * (1.27 * sin(q * 3 + s * 1.37) + 0.53 * cos(q * 7 - 3.25 * s) + 0.32 * sin(w * 6 + s * 3));
    const a = q + 0.037 * sin(1.34 * s + q * 4) + 0.042 * cos(3.24 * s - 2 * q) + 0.014 * sin(5 * w + 2 * q);
    const r =
      radii[d] -
      (1 - w) * (13.67 + 0.42 * sin(3 * q + s * 1.4) + 0.26 * cos(8 * q + 3 * s) + 0.32 * sin(s * 6.3));
    return { p: polar(x, a, r), a, r };
  }
  const pos = (s, h, w, d) => chart(s, h, w, d).p;
  const along = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));
  function tube(d, low) {
    if (!Number.isInteger(d) || d < 0 || d >= diameters.length) throw RangeError('Cortical depth');
    const b = builder(),
      rnd = random(13),
      n = low ? 5 : 10;
    for (let i = 0; i < columns; i++)
      for (let j = 0; j < lanes; j++) {
        const rim = i === columns - 1;
        if (!rim && (j < 2 || j > 9)) continue;
        const p = (u, v, w) => pos(i + u, j + v, w, d);
        const face = (fn, k, a = n, c = n) => b.patch(a, c, (u, v) => [fn(u, v), k, u, v]);
        const seam = (fn, r, k = mat.membrane) => line(b, k, along(n, fn), r, low ? 4 : 7);
        // Luminal and basement surfaces.
        face((u, v) => p(u, v, 0), mat.cortex);
        face((u, v) => p(u, v, 1), mat.cortex);
        seam((v) => p(0, v, 1), 0.174);
        seam((u) => p(u, 0, 1), 0.197);
        // Cross sections at both open ends. The full ring at the near
        // end gives the viewer an uncut outer diameter on the same scale.
        for (const side of [0, 1]) {
          if ((side === 1 && !rim) || (side === 0 && i !== 0 && !(rim && (j < 2 || j > 9)))) continue;
          const cut = (a, h, z) => {
            const v = (a + 1) / 2,
              w = (1 - h) / 2;
            return V.add(p(side, v, w), [side ? z : -z, 0, 0]);
          };
          face((v, w) => p(side, v, w), mat.cytosol);
          E.organelles(b, cut, 19 * i + j, false, low || !side);
          seam((v) => p(side, v, 0), 0.234, mat.coat);
          seam((w) => p(side, 0, w), 0.196);
          seam((v) => p(side, v, 1), 0.234, mat.base);
        }
        if (!rim && (j === 2 || j === 9)) {
          const k = j === 9 ? 1 : 0;
          const cut = (a, h, z) => {
            const c = chart(i + (a + 1) * 0.5, j + k, (1 - h) * 0.5, d);
            const side = k ? 1 : -1;
            return V.add(c.p, [0, side * z * cos(c.a), -side * z * sin(c.a)]);
          };
          face((u, w) => p(u, k, w), mat.cytosol);
          E.organelles(b, cut, j * 53 + i, false, low);
          seam((w) => p(0, k, w), 0.193);
          seam((u) => p(u, k, 0), 0.209, mat.coat);
          seam((u) => p(u, k, 1), 0.263, mat.base);
          if (i === columns - 2) seam((w) => p(1, k, w), 0.22);
        }
        // Only a sparse selection of brush tips is shown at this zoom.
        const nx = low ? 6 : 13,
          nz = low ? 4 : 7;
        for (let m = 0; m < nx; m++)
          for (let l = 0; l < nz; l++) {
            const c = chart(i + (m + 0.25 + 0.49 * rnd()) / nx, j + (l + 0.28 + 0.39 * rnd()) / nz, 0, d);
            const tangent = { up: [0, -sin(c.a), -cos(c.a)], right: A, front: [0, -cos(c.a), sin(c.a)] };
            E.brush(
              b,
              c.p,
              tangent,
              1.4 + 0.96 * rnd(),
              (low ? 0.478 : 0.253) * (0.91 + 0.21 * rnd()),
              rnd() * tau,
              false,
            );
          }
      }
    return b.finish();
  }
  function network(d, low) {
    const b = builder(),
      r = radii[d];
    const vein = (fn, rad, n = 72) =>
      line(b, mat.vessel, along(low ? floor(n * 0.55) : n, fn), rad, low ? 7 : 12);
    const around = (x, t) => polar(x, 1.76 + 0.25 * sin(0.062 * x + t), r + 2.04);
    vein((t) => around((2 * t - 1) * (extent + 9), 0), 1.71);
    for (let i = 0; i < 6; i++) {
      const x0 = -extent + 4 + i * length * 1.23;
      vein(
        (t) => {
          const x = x0 + 3.4 * sin(t * tau + 0.7 * i);
          const a = -1.29 + 0.16 * sin(x * 0.077) + tau;
          const radius = r + lerp(1.92, 6.4, t ** 6) + 0.72 * sin(PI * t);
          return polar(x, lerp(1.76 + 0.25 * sin(0.062 * x), a, t), radius);
        },
        (t) => 1.05 + 0.27 * cos(t * 5),
        54,
      );
    }
    for (let j = 0; j < 2; j++)
      vein((t) => {
        const x = (2 * t - 1) * extent;
        return polar(x, 2.64 + 0.93 * j + 0.27 * sin(0.17 * x + 2 * j), r + 2.9);
      }, 1.4);
    return b.finish();
  }
  function returnPath(i, d) {
    const v = (u, r, z) => {
      const x = chart(i + u, 10, r, d);
      return [x.p[0], x.p[1] + z * cos(x.a), x.p[2] - z * sin(x.a)];
    };
    const x = pos(i + 0.68, 10, 1, d)[0],
      cap = blood(x, false, d);
    const fore = pos(i + 0.32, 10, 0, d),
      cx = axis(fore[0]);
    return [
      [fore[0] - 11.5, cx[1] + 0.6, cx[2] + 1],
      [fore[0] - 6, cx[1] - 2, cx[2] + 3],
      [fore[0] - 2, cx[1] - 6.53, cx[2] + 4],
      v(0.3, -0.078, 1.23),
      v(0.36, 0.121, 0.84),
      v(0.24, 0.4, 0.76),
      v(0.25, 0.693, 0.8),
      v(0.55, 0.78, 0.83),
      v(0.68, 1, 0.81),
      [x, cap[1] + 5.6, cap[2] + 1.5],
      [x, cap[1] + 3.68, cap[2] + 2.12],
    ];
  }
  function tubesPath(s, d, low, vessels) {
    const b = builder();
    s.paths = [1, 3, 5].map((i) => samples(returnPath(i, d), low ? 4 : 7));
    for (const path of s.paths)
      line(b, mat.route, vessels ? path : path.slice(0, (low ? 4 : 7) * 8 + 1), 0.102, low ? 4 : 6);
    return b.finish();
  }
  function routeTubule(draws, particles, clock, d, s, low) {
    const phase = wrap(clock.phase ?? 0);
    if (clock.returned !== false) {
      const lines = (s['routes' + (clock.vessels !== false)] ??= tubesPath(
        s,
        d,
        low,
        clock.vessels !== false,
      ));
      draws.push({ mesh: lines, pose: identity });
      for (const [i, path] of s.paths.entries())
        for (let j = 0; j < 4; j++) {
          const f = wrap(phase + i * 0.19 + j * 0.25);
          if (f > 0.8 && clock.vessels === false) continue;
          const center = interpolate(path, f);
          draws.push({
            mesh: particles.sugar,
            pose: { ...identity, center, scale: 0.768 * clamp((1 - f) * 7, 0.12, 1) },
          });
        }
    }
    for (const tag of ['trace', 'spill']) {
      if (!clock[tag]) continue;
      for (let i = 0; i < 8; i++) {
        const f = wrap(phase + i / 8 + (tag === 'trace' ? 0 : 0.034)),
          x = (2 * f - 1) * (extent - 1.15);
        const a = (tag === 'trace' ? 1.18 : -0.31) + 0.37 * sin(8 * f + phase * tau);
        const center = polar(x, a, 4.3 + 0.83 * cos(11 * f));
        draws.push({ mesh: particles[tag], pose: { ...identity, center, scale: 0.756 } });
      }
    }
  }
  S.TubuleMesh = Object.freeze({
    diameters,
    layers,
    blood,
    gate,
    outlet,
    route,
    chart,
    axis,
    columns,
    lanes,
    extent,
    tube,
    returnPath,
  });
})(globalThis.HWMStudio);
