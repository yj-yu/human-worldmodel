/* Gravity-level liquid in the moving mug. Lengths are metres and volumes
 * are mL. Everything here is a pure function of the playback cursor.
 * HomeDay owns the dose and clock. Meshes never change either of them. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    T = S.HomeMesh.Mat;
  const pi = Math.PI,
    r = 0.043,
    bottom = -0.052,
    rim = 0.062,
    depth = rim - bottom;
  const mlPerCube = 1e6; // mL per cubic metre
  const area = pi * r * r;
  const sink = Object.freeze({
    // West worktop, HomeRoom.kitchen and its swan-neck tap.
    spout: Object.freeze([-4.54, 1.155, 0.36]),
    // Clear the worktop with both the little finger and the rolled cuff.
    cupY: 1.054,
    feet: Object.freeze([-3.946, 0.421]),
    eye: Object.freeze([-4.043, 0.421]),
  });
  const maxFill = 445;
  const cycles = (action) => (action.kind === 'water' ? Math.ceil((action.water || 300) / maxFill) : 1);
  const ease = (a, b, t) => {
    const x = Math.max(0, Math.min(1, (t - a) / (b - a)));
    return x * x * (3 - 2 * x);
  };
  // Measure the column over each point of the disk in cup coordinates.
  // H(z) = center + slope*z. When a part of the bottom dries, integrate
  // the height over the remaining circular segment (area and 1st moment).
  function volume(center, slope) {
    const spread = r * slope;
    if (center >= spread) return area * center * mlPerCube;
    if (center <= -spread) return 0;
    const k = -center / spread;
    const c = Math.sqrt(Math.max(0, 1 - k * k));
    return r * r * mlPerCube * (center * (Math.acos(k) - k * c) + spread * (2 / 3) * c * c * c);
  }
  function rootOf(lo, hi, below) {
    for (let i = 0; i < 34; i++) {
      const x = (lo + hi) / 2;
      if (below(x)) lo = x;
      else hi = x;
    }
    return (lo + hi) / 2;
  }
  // At drinking contact the high edge of the liquid in mug coordinates
  // meets the low edge of the tilted rim in world coordinates.
  function angle(ml) {
    if (ml < 0.00001) return pi / 2;
    const full = ml / (area * mlPerCube);
    if (full >= depth / 2) return Math.atan((depth - full) / r);
    return rootOf(Math.atan(depth / (2 * r)), pi / 2, (x) => {
      const slope = Math.tan(x);
      return volume(depth - r * slope, slope) > ml;
    });
  }
  function surface(ml, tilt) {
    if (ml < 0.00001) return { slope: 0, level: bottom, cut: r, empty: true };
    const slope = Math.tan(tilt),
      spread = r * slope;
    const flat = ml / (area * mlPerCube);
    const height =
      flat >= spread ? flat : rootOf(-spread, Math.min(spread, depth - spread), (h) => volume(h, slope) < ml);
    const cut = spread > height ? Math.min(r, -height / slope) : -r;
    return { slope, level: bottom + height, cut, empty: false };
  }
  function span(filling) {
    return filling ? [0.485, 0.71] : [0.365, 0.635];
  }
  // Playback is in arm phase. The timeline is in model minutes. Link
  // the two at each full minute and each refill, retaining the whole
  // lift and return arcs for seeking in either direction. Only the
  // minute clock is passed to HomeDay.until.
  function timeline(action) {
    const n = cycles(action),
      minutes = action.minutes || 1;
    const [a, b] = span(action.id === 'sink');
    const marks = new Set();
    // Use integer units of 1 / (minutes*n) to deduplicate exact ties.
    for (let i = 0; i <= minutes; i++) marks.add(i * n);
    for (let i = 0; i <= n; i++) marks.add(i * minutes);
    const knots = Array.from(marks)
      .sort((x, y) => x - y)
      .map((i) => {
        const clock = i / (minutes * n);
        if (i % minutes === 0) return [clock, clock];
        const cup = Math.floor(i / minutes),
          sip = (i % minutes) / minutes;
        const f = rootOf(a, b, (x) => ease(a, b, x) < sip);
        return [clock, (cup + f) / n];
      });
    function interpolate(value, from) {
      const to = 1 - from;
      const i = knots.findIndex((k) => k[from] >= value);
      if (i < 0) return 1;
      const e = knots[i];
      if (i === 0 || e[from] === value) return e[to];
      const s = knots[i - 1];
      return s[to] + ((e[to] - s[to]) * (value - s[from])) / (e[from] - s[from]);
    }
    // A partial replay ends at the exact old pose. Re-dividing the
    // remaining minutes into smaller cups would change earlier frames.
    const share = (action.kept ?? minutes) / minutes;
    const seek = (clock) => interpolate(clock * share, 0);
    return { read: (phase) => Math.min(1, interpolate(phase, 1) / share), seek, end: seek(1) };
  }
  // A pour ends before the arm clears the tap. Only the sealed part
  // of the arc removes liquid. One mug can be reused for larger actions.
  function serving(action, index, phase) {
    const filling = action.kind === 'water' && action.id === 'sink';
    const count = cycles(action);
    // Coffee dose is mg of caffeine, not mL. Food drinks and coffee are
    // schematic servings and are never converted into water in the solver.
    const amount = action.kind === 'water' ? (action.water || 300) / count : 360;
    const u = filling ? Math.max(0, Math.min(1, (phase - 0.006) / 0.179)) : 1;
    const charge = u * u * (3 - 2 * u);
    const depart = filling ? ease(0.189, 0.309, phase) - ease(0.881, 1, phase) : 1;
    const [begin, end] = span(filling);
    const reach = ease(filling ? 0.282 : 0, begin, phase) - ease(end, filling ? 0.906 : 1, phase);
    const consumed = ease(begin, end, phase);
    const ml = amount * (charge - consumed);
    const tilt = angle(consumed === 1 ? 0 : amount * (1 - consumed)) * reach;
    // Jet area follows the derivative of the fill curve. Compress
    // real time for the animation and share the cutoff with its sound.
    const flow = (4 * u * (1 - u) * amount) / maxFill;
    const tap = flow < 0.003 ? 0 : flow;
    return { index, phase, reach, tilt, filling, depart, tap, ml, consumed, amount, ...surface(ml, tilt) };
  }
  // A fan covers the wet segment. In partial fills its origin lies on
  // the cut chord, so no triangle can emerge below the mug's floor.
  function liquid(m, d, color) {
    const { tilt, cut, slope, level, id, empty } = d;
    const beta = Math.acos(cut / r);
    const start = cut === -r ? 0 : cut;
    const up = [0, Math.cos(tilt), -Math.sin(tilt)];
    m.patch(32, 1, 2 * pi * r, r, color, T.water, (u, v) => {
      if (empty) return [[0, bottom, 0], up];
      const a = (u * 2 - 1) * beta;
      const z = start + v * (r * Math.cos(a) - start);
      return [[v * r * Math.sin(a), level + z * slope, z], up];
    });
    if (empty) return;
    if (id === 'cola' || id === 'coffee') {
      for (let j = 0; j < 21; j++) {
        const a = 2.37 * j,
          rho = 0.039 - 0.003 * (j % 4),
          z = Math.sin(a) * rho;
        const size = 0.0014 + 0.00065 * (j % 3),
          y = level + z * slope;
        if (z < cut + size || y < bottom + size || y > rim - size) continue;
        m.ball(
          rho * Math.cos(a),
          y + 0.0002,
          z,
          size,
          size * 0.6,
          size,
          id === 'cola' ? 0xab784f : 0xc38a4f,
          T.water,
          6,
        );
      }
    }
  }
  // Local position of the cup at the spout. The body and eye views
  // share world coordinates until the mug is free of the faucet.
  function start(d, p, height, target) {
    if (!d.filling) return target;
    const [x, , z] = sink.spout;
    const base = [p[1] - z, sink.cupY - height, x - p[0]];
    // Withdraw horizontally before lifting. The highest point must
    // stay below the outlet until the entire rim clears its projection.
    const free = [p[1] - sink.feet[1] + 0.127, 1.242 - height, sink.feet[0] - p[0] - 0.365];
    return base.map((v, i) => v + (free[i] - v) * (i === 1 ? ease(0.351, 1, d.depart) : d.depart));
  }
  function pour(m, d) {
    if (!d?.tap) return;
    const [x, y, z] = sink.spout;
    const base = sink.cupY + d.level;
    const t = d.phase * 4.6;
    m.group(x, 0, z, 0, () => {
      m.stream(y, 0, base, d.tap, t);
      for (let i = 0; i < 3; i++) {
        const age = (t * 4.67 + i / 3) % 1;
        const width = 0.006 + 0.033 * age;
        const h = 0.002 * (1 - age) * d.tap;
        m.patch(24, 2, pi * 2 * width, 0.003, 0x95c4cb, T.water, (u, v) => {
          const a = pi * 2 * u;
          const x = Math.cos(a),
            z = Math.sin(a);
          const reach = width + 0.003 * v;
          return [
            [x * reach, base + 0.0003 + h * Math.sin(pi * v), z * reach],
            [x * (0.5 - v), 0.89, z * (0.5 - v)],
          ];
        });
      }
    });
  }
  S.HomeCup = Object.freeze({ pour, cycles, timeline, volume, angle, surface, serving, liquid, start, sink });
})(globalThis);
