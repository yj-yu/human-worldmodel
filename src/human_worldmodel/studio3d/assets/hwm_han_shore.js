/* The mapped line is the crest of the bank. Cross sections below
 * that line are illustrative and never change walkable geometry.
 * All shoreline lighting uses the same intersection with y = 0. */
(function (S) {
  'use strict';
  const P = S.HanParks,
    H = S.HanGeo;
  const { gap, mix, clamp } = P;
  const { at, add, sub, unit, up, tau, M, rgb, random, mult } = H;
  const cache = new WeakMap();
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  function profile(g) {
    if (cache.has(g)) return cache.get(g);
    const node = g.nodeul,
      y = g.ground - (node ? 0 : 0.21);
    const ring = H.area(g.outline) > 0 ? g.outline : g.outline.slice().reverse();
    const points = [],
      chain = [];
    let length = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length];
      const d = gap(a, b),
        n = Math.ceil(d / 4.5);
      for (let j = 0; j < n; j++) {
        points.push(at(mix(a, b, j / n), y));
        chain.push(length + (j * d) / n);
      }
      length += d;
    }
    // Average the water-facing normal across short steps in the old
    // quay. Preserve each original vertex along the top walking edge.
    function along(d) {
      const u = (d + length) % length;
      let i = 0,
        j = chain.length;
      while (j - i > 1) {
        const k = (i + j) >> 1;
        if (chain[k] > u) j = k;
        else i = k;
      }
      return mix(points[i], points[j] || points[0], (u - chain[i]) / ((chain[j] ?? length) - chain[i]));
    }
    const sections = points.map((p, i) => {
      const [x, , z] = p,
        s = chain[i];
      const delta = sub(along(s + 10), along(s - 10));
      const out = unit([delta[2], 0, -delta[0]]);
      // Broken rock on the upstream face at Seonyudo, longer sloping
      // stone around Nodeul's meadow, a damp strip at the foot of both.
      const rock = node ? 0 : smooth(0.06, 0.72, -out[2]) * smooth(-265, -145, x) * (1 - smooth(85, 173, x));
      const trees = node ? smooth(-195, 29, x) : 0.35 + 0.65 * smooth(-270, -363, x);
      const wet = clamp(
        0.31 + 0.31 * trees + 0.29 * Math.cos(s * 0.031) + 0.16 * Math.sin(s * 0.127) - 0.36 * rock,
      );
      const rough = 0.5 + 0.27 * Math.sin(s * 0.194) + 0.18 * Math.cos(s * 0.381);
      const toe = 1.23 + 0.21 * Math.sin(s * 0.035) - rock * 0.41;
      const run = (node ? 6.48 - 1.2 * trees : 5.43) + rock * (0.85 + rough * 2.1);
      const coord = (r, h) => [x + out[0] * r, h, z + out[2] * r];
      const top = coord(0.02, y - 0.08);
      const sill = coord(0.24 + rock * 0.86, y - (node ? 0.75 : 2.76) - rock * rough);
      const slope = coord(run - 0.83 - rock * 0.55, toe + 0.11);
      const lip = coord(run, toe);
      const base = coord(run + 1.14 + 0.86 * rough, -0.62);
      const water = mix(lip, base, toe / (toe + 0.62));
      return { p, s, out, top, sill, slope, lip, base, water, rock, wet, trees };
    });
    const value = { sections, length };
    cache.set(g, value);
    return value;
  }
  // Broken, tilted surfaces with both rings sunk into the slope.
  // Vary footprint, dip and strike apart from the height of each rock.
  function stone(m, p, r, height, tint, rnd) {
    const a = tau * rnd(),
      cs = Math.cos(a),
      sn = Math.sin(a);
    const h = height * (0.52 + 0.59 * rnd()),
      skew = (rnd() - 0.5) * 0.82,
      lean = (rnd() - 0.5) * 0.53;
    const depth = 0.48 + 0.51 * rnd(),
      head = 0.51 + 0.36 * rnd();
    const v = m.vertex(
      add(p, [r * lean * cs, h * 0.88, -r * lean * sn]),
      up,
      rgb(tint, 1.05),
      M.rock,
      p[0],
      p[2],
    );
    for (let j = 0; j < 5; j++) {
      const w = ((j + 0.34 * rnd()) * tau) / 5;
      const u = Math.cos(w),
        s = Math.sin(w);
      const dx = u * cs + s * sn * depth,
        dz = -u * sn + s * cs * depth;
      const scale = r * (0.79 + 0.36 * rnd());
      const top = scale * head * (0.78 + 0.42 * rnd());
      const rise = h * (0.585 + 0.235 * rnd() + skew * u);
      const x = p[0] + dx * scale,
        z = p[2] + dz * scale;
      // Extend down through the incline even for a wide, flat slab.
      const bottom = p[1] - Math.max(0.84 * h, Math.min(p[1] + 0.53, 1.34 * r));
      m.vertex([x, bottom, z], [dx, 0.13, dz], rgb(tint, 0.59), M.rock, x, z);
      m.vertex(
        [p[0] + dx * top + cs * r * lean, p[1] + rise, p[2] + dz * top - sn * r * lean],
        [dx, 0.45 + rnd() * 0.64, dz],
        rgb(tint, 0.82 + 0.2 * rnd()),
        M.rock,
        x,
        z,
      );
    }
    for (let j = 0; j < 5; j++) {
      const left = v + 2 * j + 1,
        right = v + 2 * ((j + 1) % 5) + 1;
      m.tri(v, right + 1, left + 1);
      m.tri(left, left + 1, right);
      m.tri(left + 1, right + 1, right);
    }
  }
  function bank(m, g) {
    const { sections: cols, length } = profile(g);
    const rnd = random(g.nodeul ? 6457 : 12784);
    const stoneColors = [0x827e71, 0x97948a, 0x6b675e, 0x928576, 0x76796e, 0x847b73];
    function grain() {
      return stoneColors[Math.floor(rnd() * stoneColors.length)];
    }
    function tuft(p, angle, k, w, h, c) {
      for (let i = 0; i < 2; i++) S.HanGreen.card(m, p, w, h, angle + 1.45 * i, c, k);
    }
    for (let i = 0; i < cols.length; i++) {
      const a = cols[i],
        b = cols[(i + 1) % cols.length];
      const span = (b.s || length) - a.s;
      const cliff = a.rock + b.rock > 0.83;
      const face = cliff ? M.shale : M.riverwall;
      function panel(from, to, color, mat) {
        const A = a[from],
          B = b[from],
          D = a[to];
        const rise = gap(A, D);
        m.quad(A, B, b[to], D, color, mat, null, span, rise, a.s, g.ground - A[1]);
      }
      panel('top', 'sill', cliff ? 0x847765 : g.nodeul ? 0xb7afa1 : 0xa09b8a, face);
      panel('sill', 'slope', cliff ? 0x796e62 : g.nodeul ? 0x9f9985 : 0x928877, face);
      panel('slope', 'lip', 0x8d8875, M.gravel);
      panel('lip', 'base', 0x786e5c, M.shale);
      const n = Math.max(1, Math.ceil(span / (cliff ? 0.72 : 1.22)));
      for (let j = 0; j < n; j++) {
        const u = (j + 0.17 + 0.65 * rnd()) / n;
        const foot = mix(a.water, b.water, u);
        const out = unit(mix(a.out, b.out, u));
        const base = add(foot, out, -0.12 + rnd() * 1.14);
        const r = 0.42 + 0.66 * rnd() + 0.19 * a.rock;
        const color = grain();
        stone(m, base, r, 0.18 + rnd() * 0.76, color, rnd);
        if (rnd() < 0.47)
          stone(
            m,
            add(foot, out, 0.89 + rnd() * 0.65),
            r * 0.68,
            0.13 + rnd() * 0.37,
            mult(grain(), 0.8),
            rnd,
          );
        if ((cliff && rnd() < 0.82) || rnd() < 0.135) {
          const toe = mix(a.slope, b.slope, u);
          const high = mix(a.sill, b.sill, u);
          const p = cliff ? mix(toe, high, rnd() * 0.81) : toe;
          const size = cliff ? 1.13 + 2.05 * rnd() : 0.63;
          stone(m, p, r * size, cliff ? size * (0.38 + 0.41 * rnd()) : 0.43, grain(), rnd);
          if (cliff && rnd() < 0.75) {
            const q = mix(toe, high, 0.08 + 0.74 * rnd());
            tuft(add(q, up, -0.16), rnd() * tau, 4, 1.15 + 2.3 * rnd(), 0.96 + 1.62 * rnd(), 0x769367);
          }
        }
        if (rnd() < a.wet) {
          const h = 0.72 + rnd() * 1.42;
          const q = mix(mix(a.lip, b.lip, u), foot, 0.63 + 0.19 * rnd());
          tuft(add(q, up, -0.08), rnd() * tau, 5, h * 1.41, h, rnd() > 0.42 ? 0xa8b778 : 0xbca56c);
          if (rnd() < 0.69) tuft(mix(q, foot, 0.66), rnd() * tau, 5, h * 0.89, h * 0.69, 0x91ac6a);
        }
        if (rnd() < 0.075 + a.trees * 0.24) {
          const anchor = mix(a.p, b.p, u);
          const h = 0.41 + rnd() * 1.25;
          tuft(add(anchor, out, -1.1 - rnd() * 0.58), rnd() * tau, 4, 1.15 + h, h, 0x90a174);
        }
      }
    }
  }
  S.HanShore = Object.freeze({ profile, bank });
})(globalThis.HWMStudio);
