(function (root) {
  'use strict';
  const studio = (root.HWMStudio = root.HWMStudio || {});

  const MathLib = studio.Math;
  const { SKIN_LIGHTING } = studio.AtlasData;
  // A separate teaching model. The drawings below are procedural cross-sections,
  // never measurements, atlas records, or reconstructions of a particular person.
  const skinEntries = [
    [
      'epidermis',
      'Epidermis',
      '표피',
      '#e6a477',
      'tissue',
      'The outer layer of the skin renews itself as cells move toward its surface. It contains no blood vessels.',
    ],
    [
      'dermis',
      'Dermis',
      '진피',
      '#c77865',
      'tissue',
      'Collagen and elastic fibers provide strength and flexibility. Small vessels, nerve endings and glands occupy this layer.',
    ],
    [
      'subcutis',
      'Subcutaneous tissue',
      '피하조직',
      '#e9ae4e',
      'tissue',
      'Beneath the skin, fat lobules cushion deeper tissue and help insulate the body.',
    ],
    [
      'follicle',
      'Hair follicle',
      '모낭',
      '#f0ad91',
      'adnexa',
      'The follicle anchors the hair. Cells near the bulb at its base produce the hair shaft.',
    ],
    [
      'shaft',
      'Hair shaft',
      '모간 · 모발',
      '#482216',
      'adnexa',
      'The exposed part of a hair consists of tightly packed keratinized cells.',
    ],
    [
      'sebaceous',
      'Sebaceous gland',
      '피지샘',
      '#e4c075',
      'adnexa',
      'Clusters of secretory cells release sebum into the follicle, helping lubricate skin and hair.',
    ],
    [
      'pili',
      'Arrector pili',
      '입모근',
      '#973630',
      'adnexa',
      'A small smooth muscle connects the follicle to the superficial dermis. Contraction can raise the hair.',
    ],
    [
      'sweat',
      'Eccrine sweat gland',
      '에크린 땀샘',
      '#9bcac6',
      'adnexa',
      'A coiled gland sends sweat through a duct to a pore. Evaporation at the skin surface dissipates heat.',
    ],
    [
      'arteriole',
      'Dermal arteriole',
      '진피 세동맥',
      '#d9362a',
      'blood',
      'Small arteries supply the skin. Fine vessels reach into dermal papillae below the epidermis.',
    ],
    [
      'venule',
      'Dermal venule',
      '진피 세정맥',
      '#447cb7',
      'blood',
      'Venules collect blood from capillaries within the dermis and return it to larger veins.',
    ],
    [
      'ending',
      'Sensory nerve',
      '감각 신경',
      '#f8d37a',
      'nerve',
      'Sensory fibers carry information about touch, temperature and other stimuli.',
    ],
    [
      'receptor',
      'Lamellar corpuscle',
      '층판소체 · 파치니소체',
      '#d7b78b',
      'nerve',
      'An onion-like capsule surrounding a sensory ending responds to rapid changes in pressure and vibration.',
    ],
  ].map(([slug, name, ko, color, layer, about]) => ({ key: 'skin-' + slug, name, ko, color, layer, about }));
  const tissueByKey = new Map(skinEntries.map((e) => [e.key, e]));
  // Teaching offsets only. Keep the adnexa, vessels and sensory endings
  // together in their native frame when the tissue planes separate.
  const layerOffsets = {
    epidermis: [0, 0.00074, -0.00029],
    dermis: [0, 0, -0.0001],
    subcutis: [0, -0.00073, 0.000088],
  };

  function buildSkinModel(startId, coarse = false) {
    const { sin, cos, PI, sqrt, max, abs } = Math,
      turn = 2 * PI;
    const byKey = new Map();
    let seed = 31810,
      pts,
      faces,
      shades,
      detailCount,
      solids,
      coords;
    function rnd() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    function dot(a, b) {
      return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    }
    function cross(a, b) {
      return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    }
    function unit(a) {
      const m = Math.hypot(...a) || 1;
      return a.map((t) => t / m);
    }
    function begin() {
      pts = [];
      faces = [];
      shades = [];
      coords = [];
      detailCount = 0;
      solids = [];
    }
    // Intersect independently built volumes separately. An overlap between
    // two lobules is still tissue, not a hole through the entire layer.
    function solid() {
      const start = faces.length,
        first = pts.length;
      return () => solids.push({ first, last: pts.length, start, m: (faces.length - start) / 3 });
    }
    function primaryDetail() {
      detailCount = pts.length;
    }
    function end(slug) {
      const key = 'skin-' + slug,
        id = startId + byKey.size;
      const data = tissueByKey.get(key);
      const vertices = new Float32Array(pts.map((x) => x * 0.001));
      const idx = new Uint32Array(faces);
      const uvs = new Float32Array(2 * shades.length);
      shades.forEach((shade, i) => {
        uvs[2 * i] = id;
        uvs[2 * i + 1] = Math.min(1, shade);
      });
      const geometry = {
        positions: vertices,
        indices: idx,
        uvs,
        normals: MathLib.computeSmoothNormals(vertices, idx),
      };
      // Keep the material tied to local features while rotating or peeling
      // the model. Each shape stores four coordinates per detailed vertex.
      if (!coarse) geometry.fibers = new Float32Array(coords);
      const sections = solids.map(({ first, last, start, m }) => ({
        id,
        key,
        start,
        m,
        bounds: MathLib.computeBounds(vertices.subarray(first, last)),
      }));
      const offset = layerOffsets[slug] || [0, 0, 0];
      const bounds = MathLib.computeBounds(vertices);
      const corners = [...bounds.min, ...bounds.max].map((v, i) => v + offset[i % 3]);
      const splitBounds = MathLib.computeBounds(corners);
      byKey.set(key, {
        ...data,
        id,
        group: key,
        skinStudy: true,
        n: shades.length,
        m: idx.length / 3,
        vertex: 0,
        start: 0,
        sections,
        bounds,
        offset,
        splitBounds,
        detailBounds: detailCount ? MathLib.computeBounds(vertices.subarray(0, detailCount)) : null,
        geometry,
      });
    }
    function vertex(p, light = 1, a = 0, b = 0, c = 0, d = 0) {
      pts.push(...p);
      shades.push(light);
      if (!coarse) coords.push(a, b, c, d);
    }
    function strip(n, m, fn, flip = false, wrap = false) {
      const index = pts.length / 3,
        cols = wrap ? n : n + 1;
      for (let j = 0; j <= m; j++) for (let i = 0; i < cols; i++) fn(i / n, j / m, i, j);
      for (let j = 0; j < m; j++)
        for (let i = 0; i < n; i++) {
          const a = index + j * cols + i,
            b = index + j * cols + ((i + 1) % cols);
          if (flip) faces.push(a, a + cols, b, b, a + cols, b + cols);
          else faces.push(a, b, a + cols, b, b + cols, a + cols);
        }
    }
    function ellipsoid(center, radii, taper = 0, glow = 1, n = 12, m = 9, tag = 0) {
      const finish = solid();
      if (coarse) {
        n = max(5, Math.round(n * 0.412));
        m = max(4, Math.round(m * 0.401));
      }
      strip(
        n,
        m,
        (u, v) => {
          const a = u * turn,
            b = v * PI;
          const d = 1 + taper * (sin(a * 3.0 + 2 * b) + sin(5 * b + 4 * a) * 0.45) * sin(b);
          const p = [sin(b) * cos(a), cos(b), sin(b) * sin(a)];
          vertex(
            p.map((t, i) => center[i] + t * radii[i] * d),
            (0.84 + 0.16 * max(0, p[2]) + 0.04 * p[1]) * glow,
            p[0],
            p[1],
            p[2],
            tag,
          );
        },
        false,
        true,
      );
      finish();
    }
    function tube(curve, radius, n = 32, m = 10, tag = 0) {
      const finish = solid();
      const first = pts.length / 3;
      if (coarse) {
        n = max(7, Math.ceil(n * 0.389));
        m = max(4, Math.round(m * 0.41));
      }
      const rows = Array.from({ length: n + 1 }, (_, i) => curve(i / n));
      let axis = [0, 0, 1],
        length = 0;
      const frame = rows.map((p, i) => {
        const left = rows[max(0, i - 1)],
          right = rows[Math.min(i + 1, n)];
        const tangent = unit(right.map((x, k) => x - left[k]));
        if (abs(dot(tangent, axis)) > 0.975) axis = abs(tangent[0]) < 0.7 ? [1, 0, 0] : [0, 1, 0];
        const edge = unit(cross(tangent, axis));
        axis = unit(cross(edge, tangent));
        if (i) length += Math.hypot(p[0] - left[0], p[1] - left[1], p[2] - left[2]);
        return [axis, edge, length];
      });
      strip(
        m,
        n,
        (u, t, i, j) => {
          const [s, b, arc] = frame[j];
          const r = typeof radius === 'function' ? radius(t) : radius;
          const d = s.map((x, k) => x * cos(turn * u) + b[k] * sin(turn * u));
          vertex(
            rows[j].map((x, k) => x + r * d[k]),
            0.88 + 0.12 * d[2],
            cos(turn * u),
            sin(turn * u),
            arc,
            tag,
          );
        },
        false,
        true,
      );
      for (const j of [0, n]) {
        const mid = pts.length / 3;
        vertex(rows[j], 0.91, 0, 0, frame[j][2], tag);
        const k = first + j * m;
        for (let i = 0; i < m; i++) {
          const pair = [k + i, k + ((i + 1) % m)];
          if (j === 0) pair.reverse();
          faces.push(mid, ...pair);
        }
      }
      finish();
    }
    function spline(control) {
      return (k) => {
        const r = k * (control.length - 1),
          i = Math.min(control.length - 2, r | 0),
          t = r - i;
        const a = control[max(i - 1, 0)],
          b = control[i],
          c = control[i + 1],
          d = control[Math.min(i + 2, control.length - 1)];
        return b.map(
          (x, j) =>
            x +
            0.5 *
              t *
              (c[j] - a[j] + t * (2 * a[j] - 5 * x + 4 * c[j] - d[j] + t * (3 * (x - c[j]) + d[j] - a[j]))),
        );
      };
    }
    // Coordinates in this separate illustration are in millimeters. Use
    // the same undulating boundary for both sides of each interface.
    const front = 0.4,
      rear = -1.38,
      w = 2.44;
    const pit = (x, z, rx, rz) => Math.exp(-((x / rx) ** 2 + (z / rz) ** 2));
    const pores = [
      [-1.19, 0.416, 0.091, 0.066],
      [1.54, -0.88, 0.084, 0.047],
      [-0.22, -1.21, 0.073, 0.039],
      [0.47, 0.375, 0.054, 0.031],
      [-1.96, -0.87, 0.049, 0.028],
    ];
    function top(x, z) {
      let h =
        1.274 +
        0.026 * sin(4 * x + z * 2.4) +
        0.018 * cos(8 * z - x * 1.3) +
        0.009 * sin(16 * x + 10 * z) +
        0.0035 * cos(29 * x - 12 * z) +
        0.0037 * sin(37 * z + 4 * x);
      for (const [a, b, r, d] of pores) {
        if (abs(a - x) < 3 * r && abs(b - z) < 3 * r) h -= d * pit(x - a, z - b, r, r);
      }
      return h;
    }
    const ridge = (x, z) => x * 34.1 + z * 5.7 + 0.73 * sin(7.4 * x - 7 * z) + 0.39 * cos(13 * x + 9 * z);
    const seam = (x, z) =>
      top(x, z) -
      0.193 +
      0.05 * cos(ridge(x, z)) +
      0.012 * sin(51 * x - 8 * z) +
      0.018 * cos(21 * x + z * 5) -
      0.007 * cos(10 * x + 3 * z);
    const lower = (x, z) =>
      -0.54 + 0.029 * cos(6 * x + 2 * z) + 0.068 * sin(3.1 * x + 2.2 * z) + 0.032 * sin(15 * x - 3 * z);
    const floor = (x, z) => -1.45 + 0.012 * cos(4 * x - 6 * z);
    function slab(high, low, face, nu, nv) {
      const finish = solid();
      if (coarse) {
        nu = Math.min(112, Math.round(nu * 0.43));
        nv = max(6, Math.round(nv * 0.36));
      }
      const sx = (u) => (2 * u - 1) * w,
        sz = (v) => face + (rear - face) * v;
      function side(x, z, v, h = 1, wall = 0) {
        const bottom = low(x, z),
          length = high(x, z) - bottom;
        vertex([x, bottom + length * v, z], h, v, (1 - v) * length, v * length, wall);
      }
      strip(nu, nv, (u, v) => side(sx(u), sz(v), 1, 1, 1));
      strip(nu, nv, (u, v) => side(sx(u), sz(v), 0, 0.74, -1), true);
      const levels = coarse ? 3 : 10;
      strip(nu, levels, (u, v) => side(sx(u), face, v, 0.89 + 0.11 * sin(v * PI)));
      strip(nu, levels, (u, v) => side(sx(u), rear, v, 0.91), true);
      for (const dir of [-1, 1]) strip(nv, levels, (u, v) => side(dir * w, sz(u), v, 0.94), dir < 0);
      finish();
      return { cols: nu + 1, rows: nv + 1 };
    }
    begin();
    const sheet = slab(top, seam, front, 412, 52);
    end('epidermis');
    byKey.get('skin-epidermis').sheet = sheet;
    begin();
    slab(seam, lower, front, 412, 52);
    end('dermis');
    begin();
    slab(lower, floor, front - 0.117, 116, 24);
    // Vary the spacing as well as the size. Fine connective strands fill
    // the gaps between clusters on the anterior cut face.
    for (let row = 0; row < 4; row++) {
      let x = -2.34;
      while (x < 2.39) {
        const r = 0.098 + rnd() * 0.066;
        const y = -1.35 + 0.211 * row + 0.082 * (rnd() - 0.5) + 0.066 * cos(x * 4.7 + row * 0.8);
        ellipsoid(
          [x, y, 0.327 + 0.072 * rnd()],
          [r, r * (0.88 + rnd() * 0.43), r * 0.94],
          0.078,
          0.82 + 0.2 * rnd(),
          15,
          11,
          3,
        );
        x += r + 0.065 + 0.045 * rnd();
      }
    }
    for (let i = 0; i < 69; i++) {
      const x = rnd() * 4.7 - 2.35,
        y = lower(x, 0.4) - rnd() * 0.159;
      const r = 0.055 + 0.054 * rnd();
      ellipsoid([x, y - 0.034, 0.361], [r, r * 1.09, r * 0.87], 0.06, 0.97, 12, 9, 3);
    }
    for (let j = 0; j < 109; j++) {
      const r = rnd() * 0.054 + 0.025;
      ellipsoid([rnd() * 4.7 - 2.35, -1.33 + rnd() * 0.76, 0.407], [r * 0.92, r, r], 0.05, 0.98, 11, 7, 3);
    }
    // The reverse faces have their own lobules. The central slab continues
    // this pattern for interactive cuts through the deeper tissue.
    for (let row = 0; row < 4; row++) {
      function lobule(x, z) {
        const r = 0.109 + 0.042 * rnd(),
          y = -1.34 + 0.207 * row + 0.055 * rnd() + 0.042 * sin(x * 5 + z * 3);
        ellipsoid([x, y, z], [r * 0.96, r * (0.85 + 0.35 * rnd()), r], 0.1, 0.88 + 0.15 * rnd(), 11, 8, 3);
      }
      for (let i = 0; i < 22; i++) lobule(-2.32 + (i + 0.27 * (row % 2)) * 0.218, rear - 0.016 + 0.071 * rnd());
      for (const side of [-1, 1])
        for (let i = 0; i < 7; i++) lobule(side * (w - 0.064 + 0.052 * rnd()), -1.15 + 0.212 * i);
    }
    for (let j = 0; j < 11; j++) {
      const x = -2.15 + j * 0.414 + 0.061 * sin(7 * j);
      tube(
        (t) => [
          x + 0.071 * sin(PI * t * 2 + j) + 0.018 * cos(19 * t),
          lower(x, front) - 0.847 * t,
          0.428 + 0.034 * sin(14 * t + j),
        ],
        (t) => 0.01 + 0.005 * cos(12 * t + j),
        26,
        7,
        4,
      );
    }
    end('subcutis');
    // The cut sheath, bulb and exposed shaft all follow one curved axis.
    // Parameter 1 is the opening at the skin surface.
    const rootTop = top(-1.19, 0.416);
    const root = (t) => [
      -0.633 - 0.323 * t - 0.234 * t * t + 0.014 * sin(2 * PI * t),
      -0.869 + (rootTop + 0.869) * t,
      0.416 + 0.049 * cos(0.5 * PI * t) + 0.015 * sin(2 * PI * t),
    ];
    const units = [
      { x: 1.54, z: -0.88, base: -0.66, lean: -0.66, reach: 0.29, diam: 0.101 },
      { x: -0.22, z: -1.21, base: -0.38, lean: -0.56, reach: 0.22, diam: 0.083 },
    ];
    const fineHairs = [
      [-2.016, -0.228, -0.245, 0.572, 0.21],
      [-1.347, -1.21, -0.183, 0.687, 0.163],
      [0.232, -0.168, -0.197, 0.762, 0.24],
      [0.728, -0.893, -0.201, 0.61, 0.29],
      [2.067, -0.246, -0.152, 0.725, 0.202],
    ].map(([x, z, lean, base, reach]) => ({ x, z, lean, base, reach, diam: 0.027 }));
    function hairCenter(h, t) {
      const r = 1 - t;
      const y = top(h.x, h.z);
      return [h.x - h.lean * r + 0.082 * r * r, y + (h.base - y) * r, h.z - 0.055 * r + 0.016 * sin(PI * r)];
    }
    begin();
    function sheath(inner, outer, tag) {
      // A swept annular sector leaves the inside visible at the cut face.
      // Close its two rims and both ends so a moving section stays solid.
      const finish = solid(),
        first = pts.length / 3,
        n = coarse ? 14 : 38,
        m = coarse ? 33 : 96;
      const edge = 2 * (n + 1);
      strip(
        edge,
        m,
        (_, t, i) => {
          const p = root(t);
          const a0 = 0.95 + 0.125 * sin(PI * t) - 0.195 * t ** 12;
          const u = i <= n ? i / n : (edge - i - 1) / n;
          const a = a0 + (turn - 2 * a0) * u;
          const r =
            (i <= n ? outer : inner) *
            (1 +
              0.44 * Math.exp(-(((t - 0.049) / 0.082) ** 2)) +
              0.153 * Math.exp(-(((t - 0.78) / 0.125) ** 2)) -
              0.26 * t ** 10);
          const dx = r * sin(a),
            slope = (0.323 + 0.468 * t - 0.028 * PI * cos(2 * PI * t)) / (rootTop + 0.869);
          vertex([p[0] + dx, p[1] + slope * dx, p[2] + r * cos(a)], 0.86 + 0.12 * cos(a), sin(a), cos(a), t, tag);
        },
        false,
        true,
      );
      for (const row of [0, m]) {
        const start = first + row * edge;
        for (let k = 0; k < n; k++) {
          const a = start + k,
            b = start + edge - k - 1;
          const rim = [a, a + 1, b, b, a + 1, b - 1];
          faces.push(...(row === 0 ? rim.reverse() : rim));
        }
      }
      finish();
    }
    sheath(0.083, 0.142, 1);
    sheath(0.05, 0.084, 2);
    const bulb = root(0.033);
    ellipsoid([bulb[0], bulb[1] - 0.024, bulb[2] - 0.029], [0.192, 0.211, 0.151], 0.033, 0.94, 36, 25, 3);
    ellipsoid([-0.628, -0.925, 0.553], [0.08, 0.123, 0.055], 0.032, 1, 28, 19, 4);
    primaryDetail();
    for (const h of units) {
      const center = (t) => hairCenter(h, t);
      const r = h.diam;
      tube(center, (t) => r * (0.88 + 0.4 * Math.exp(-(((t - 0.07) / 0.085) ** 2)) - 0.27 * t ** 8), 44, 14, 1);
      ellipsoid(center(0.01), [1.3 * r, 1.65 * r, 1.35 * r], 0.06, 1, 16, 12, 3);
      ellipsoid(center(-0.034), [0.53 * r, 0.62 * r, 0.57 * r], 0.04, 0.97, 15, 11, 4);
    }
    for (const h of fineHairs) {
      const center = (t) => hairCenter(h, t);
      tube(
        center,
        (t) => h.diam * (0.93 + 0.43 * Math.exp(-(((t - 0.067) / 0.107) ** 2)) - 0.26 * t ** 7),
        28,
        9,
        1,
      );
      ellipsoid(center(0.008), [0.035, 0.06, 0.036], 0.05, 1, 12, 9, 3);
    }
    end('follicle');
    begin();
    tube(
      (t) => root(0.037 + 1.424 * t),
      (t) => (0.044 + 0.012 * (1 - t) + 0.018 * Math.exp(-((t / 0.041) ** 2))) * (0.995 - 0.951 * t ** 12),
      112,
      24,
    );
    primaryDetail();
    for (const h of units) {
      tube(
        (t) => hairCenter(h, 0.024 + t * (0.976 + h.reach)),
        (t) => h.diam * (0.43 - 0.092 * t) * (1 - 0.94 * t ** 11),
        54,
        16,
      );
    }
    for (const h of fineHairs) {
      tube(
        (t) => hairCenter(h, 0.045 + t * (0.955 + h.reach)),
        (t) => 0.011 * (1 - 0.94 * t ** 7),
        32,
        9,
        1,
      );
    }
    end('shaft');
    begin();
    // Lobules empty through short channels into a common follicular duct.
    const mouth = root(0.843);
    const branchPoint = [-0.879, 0.787, 0.426];
    tube(spline([mouth, [-0.952, 0.861, 0.413], branchPoint]), (t) => 0.031 + 0.016 * t, 24, 12, 1);
    for (const [i, center] of [
      [-0.802, 0.735, 0.516],
      [-0.887, 0.651, 0.486],
      [-0.727, 0.85, 0.495],
    ].entries()) {
      tube(spline([branchPoint, [center[0] - 0.019, center[1] + 0.018, 0.481], center]), 0.023, 15, 8, 1);
      for (let j = 0; j < 10; j++) {
        const q = j * 2.4 + i * 1.25,
          r = 0.089 * sqrt(j / 10);
        const s = 0.053 + 0.023 * rnd();
        ellipsoid(
          [center[0] + r * cos(q), center[1] + 1.15 * r * sin(q), center[2] + 0.048 * cos(j)],
          [s, s * 1.16, s * 1.03],
          0.08,
          0.86 + 0.14 * rnd(),
          15,
          11,
          2,
        );
      }
    }
    primaryDetail();
    for (const h of units) {
      const [x, y, z] = hairCenter(h, 0.74);
      const dir = h.x > 0 ? -1 : 1;
      for (let i = 0; i < 8; i++) {
        const r = 0.108 * sqrt(i / 8);
        ellipsoid(
          [x + dir * 0.204 + r * cos(i * 2.4), y + r * sin(i * 2.4), z + 0.048 * cos(i * 4.8)],
          [0.074, 0.087, 0.061],
          0.06,
          0.96,
          11,
          9,
          2,
        );
      }
      tube(spline([[x + dir * 0.2, y, z], [x + dir * 0.112, y + 0.1, z], hairCenter(h, 0.795)]), 0.034, 18, 8, 1);
    }
    end('sebaceous');
    begin();
    const insertion = root(0.415);
    for (let j = 0; j < 8; j++) {
      const q = j / 7;
      tube(
        spline([
          insertion,
          [-1.134, 0.258 + 0.131 * q, 0.451],
          [-1.54, 0.798 + 0.121 * q, 0.448],
          [-1.811 + 0.102 * q, 1.045 + 0.009 * sin(PI * q), 0.424],
        ]),
        (t) => 0.009 + 0.011 * sin(t * PI),
        36,
        8,
      );
    }
    primaryDetail();
    for (const h of units) {
      const [x, y, z] = hairCenter(h, 0.35);
      tube(
        spline([
          [x, y, z],
          [x - 0.35, y + 0.34, z + 0.02],
          [x - 0.68, 0.725, z + 0.06],
          [x - 0.78, 1.03, z + 0.1],
        ]),
        (t) => 0.016 + 0.03 * sin(PI * t),
        28,
        10,
      );
    }
    end('pili');
    begin();
    const sweat = (t) => {
      const p = turn * t,
        m = 4.31 * p + 0.173 * cos(5 * p),
        q = 11 * p,
        mr = 0.16 + 0.081 * cos(q);
      return [
        0.976 + mr * cos(m),
        -0.107 + 1.03 * mr * sin(m) + 0.041 * cos(5 * p),
        0.548 + 0.095 * sin(q) + 0.027 * cos(4 * p),
      ];
    };
    tube(sweat, (t) => 0.031 + 0.004 * sin(29 * t) + 0.003 * cos(42 * t), 384, 14, 1);
    ellipsoid(sweat(0), [0.029, 0.031, 0.03], 0, 1, 12, 8, 1);
    // The distal duct coils tightly in the epidermis and ends at a pore.
    const opening = top(0.47, 0.375) + 0.012;
    const duct = spline([
      sweat(1),
      [0.947, 0.197, 0.491],
      [0.853, 0.242, 0.458],
      [0.756, 0.438, 0.462],
      [0.609, 0.62, 0.453],
      [0.622, 0.845, 0.453],
      [0.498, 1.018, 0.433],
      [0.47, opening, 0.375],
    ]);
    tube(
      (t) => {
        const p = duct(t),
          u = max(0, t - 0.793);
        const a = 0.026 * (1 - t ** 14);
        p[0] += a * sin(12 * PI * t + 51 * u);
        p[2] += a * sin(13 * PI * t + 51 * u);
        return p;
      },
      (t) => 0.022 + 0.008 * t ** 9,
      158,
      12,
      2,
    );
    primaryDetail();
    const deepSweat = (t) => {
      const p = t * turn,
        r = 0.146 + 0.057 * cos(9 * p);
      return [
        -1.528 + r * cos(3.21 * p),
        -0.19 + 0.92 * r * sin(3.21 * p) + 0.037 * cos(5 * p),
        -0.82 + 0.078 * sin(9 * p),
      ];
    };
    tube(deepSweat, 0.028, 202, 10, 1);
    const deepDuct = spline([
      deepSweat(1),
      [-1.64, 0.036, -0.84],
      [-1.64, 0.39, -0.73],
      [-1.86, 0.635, -0.82],
      [-1.77, 0.89, -0.83],
      [-1.96, 1.067, -0.87],
      [-1.96, top(-1.96, -0.87) + 0.012, -0.87],
    ]);
    tube(
      (t) => {
        const p = deepDuct(t),
          a = 0.026 * (1 - t ** 16);
        p[0] += a * sin(15 * PI * t);
        p[2] += a * sin(16 * PI * t);
        return p;
      },
      0.024,
      112,
      9,
      2,
    );
    end('sweat');

    // The epidermis is avascular. Find real local crests of the dermis
    // before routing paired ascending and descending capillary limbs.
    const papillae = [];
    for (let i = 1; i < 250; i++) {
      const x = w * ((2 * i) / 250 - 1),
        h = seam(x, front);
      if (h <= seam(x - 0.0195, front) || h <= seam(x + 0.0195, front)) continue;
      if (abs(x + 1.11) < 0.136 || abs(x - 0.48) < 0.062) continue;
      if (papillae.length && x - papillae.at(-1)[0] < 0.091) continue;
      papillae.push([x, h - 0.033 - 0.018 * (0.5 + 0.5 * sin(i * 6.4)), 0.426 + 0.005 * cos(i)]);
    }
    function plexus(blue) {
      const side = blue ? 1 : -1,
        offset = blue ? 0.093 : 0;
      const base = (x) => [
        x,
        -0.33 - (blue ? 0.119 : 0) + 0.041 * cos(x * 4 + 0.45 * blue) + 0.067 * sin(x * 1.88) + 0.018 * sin(8 * x),
        0.434 + 0.022 * cos(x * 9 + 0.83 * blue),
      ];
      tube(
        (t) => base((2 * t - 1) * w),
        (t) => 0.038 + 0.005 * cos(t * turn * 3.5) + 0.007 * (1 - t) + (blue ? 0.006 : 0),
        121,
        16,
      );
      const centers = [-2.14, -1.52, -0.311, 0.294, 1.305, 2.063];
      const branches = [];
      for (let j = 0; j < centers.length; j++) {
        const x = centers[j] + side * 0.038,
          sway = 0.102 * cos(j * 2.61);
        const high = [x + 0.049 * sin(j * 3), 0.662 + 0.079 * cos(j * 2.8) + side * 0.018, 0.448 + 0.009 * sin(j)];
        const start = base(x + 0.149 * sin(j * 2.11));
        const stem = spline([
          start,
          [x + sway, -0.034, 0.447],
          [x - 0.082, 0.221, 0.431],
          [x - sway * 0.68, 0.393, 0.455],
          high,
        ]);
        tube(
          (t) => {
            const p = stem(t);
            p[0] += 0.022 * sin(t * PI * 7.0 + j) * sin(t * PI);
            p[2] += 0.014 * side * sin(t * PI * 4);
            return p;
          },
          (t) => (0.025 - 0.013 * t) * (1 + 0.054 * sin(t * 22 + j)) * (blue ? 1.09 : 1),
          59,
          12,
        );
        branches.push(high);
      }
      // Horizontal superficial plexus, above the deeper feeding vessels.
      const arcade = [[-w, 0.683 + 0.014 * side, 0.424], ...branches, [w, 0.666 + 0.021 * side, 0.425]];
      for (let i = 0; i < arcade.length - 1; i++) {
        const a = arcade[i],
          b = arcade[i + 1];
        const curve = spline([
          a,
          [a[0] * 0.7 + b[0] * 0.3, a[1] + 0.049 * cos(i * 2.1) + 0.048 * side, 0.427],
          [a[0] * 0.4 + b[0] * 0.6, b[1] + 0.044 * sin(i * 5) + 0.033 * side, 0.415],
          b,
        ]);
        tube(curve, (t) => 0.01 + 0.002 * cos(PI * t * 3), 28, 9);
        const targets = papillae.filter((p) => a[0] <= p[0] && p[0] < b[0]);
        for (const [k, tip] of targets.entries()) {
          const [xc, y, z] = tip,
            j = xc * 8.971;
          const start = curve((k + 0.46 + 0.19 * sin(j)) / targets.length);
          const h = 0.813 + 0.052 * sin(j),
            r = 0.019 + 0.006 * cos(2 * j);
          const approach = spline([
            start,
            [(xc + start[0]) * 0.5 + 0.034 * side, h - 0.028, 0.43],
            [xc + 0.048 * sin(j) + side * 0.035, h + 0.055, 0.43],
            [xc - 0.018 * cos(j) + side * r, y - 0.065, z],
            [xc + side * r, y - 0.023, z],
            [xc + side * r * 0.71, y - 0.005, z],
            tip,
          ]);
          tube(approach, (t) => (0.009 - 0.0042 * t) * (blue ? 1.07 : 1), 27, 8, 1);
        }
      }
      // Supply the perifollicular network and the coil of the sweat gland.
      const bulbPath = spline([
        base(-0.12 + offset),
        [-0.241, -0.506, 0.463],
        [-0.407, -0.663, 0.506],
        [-0.47, -0.879, 0.51],
        [-0.525, -0.98, 0.511],
        [-0.638, -1.02, 0.54],
      ]);
      tube(
        (t) => {
          const p = bulbPath(t);
          p[0] += 0.038 * side * sin(PI * t);
          p[2] += 0.023 * side * sin(turn * t);
          return p;
        },
        (t) => 0.019 - 0.012 * t,
        48,
        9,
      );
      tube(
        spline([
          bulbPath(1),
          [-0.765, -0.944 + 0.039 * side, 0.545],
          [-0.838 - 0.01 * side, -0.817, 0.511],
          [-0.821 + 0.025 * side, -0.638, 0.468],
          [-0.871, -0.548, 0.463],
        ]),
        (t) => 0.008 - 0.003 * t,
        33,
        7,
        1,
      );
      tube(
        spline([
          base(0.765 + offset),
          [0.789 + offset, -0.218, 0.475],
          [0.882, -0.105 + 0.074 * side, 0.463],
          [0.951, 0.029 + 0.043 * side, 0.491],
          [1.14, -0.04, 0.466],
        ]),
        (t) => 0.014 - 0.008 * t,
        40,
        8,
        1,
      );
      // A deeper vascular plexus branches from the visible cut face and
      // feeds paired capillary loops below the epidermal boundary.
      primaryDetail();
      function deep(x) {
        const [a, y] = base(x);
        return [a, y - 0.023 * cos(7 * x), -1.13 + 0.073 * sin(x * 3) + offset * 0.5];
      }
      tube((t) => deep((2 * t - 1) * w), 0.045, 90, 11);
      for (const x of [-1.97, -0.13, 1.25]) {
        const k = x + offset;
        const a = base(k),
          b = deep(k + 0.14);
        tube(spline([a, [k + 0.165, a[1] - 0.05, 0.015], [k - 0.052, b[1] + 0.03, -0.503], b]), 0.034, 32, 9);
      }
      for (const x of [-2.19, -1.17, 0.54, 1.354, 2.064]) {
        const k = x + offset;
        const a = deep(k);
        const branch = [k - 0.052, 0.462, -1.19];
        tube(
          spline([a, [k + 0.05, -0.072, -1.26], [k - 0.089, 0.208, -1.09], branch]),
          (t) => 0.03 - 0.018 * t,
          25,
          8,
        );
        for (const dir of [-1, 1]) {
          const c = x + 0.196 * dir,
            side = blue ? 1 : -1;
          const z = -1.178 + 0.054 * sin(c * 6);
          const summit = Math.min(1.008, seam(c, z) - 0.046);
          tube(
            spline([
              branch,
              [k + 0.096 * dir, 0.6, z + 0.03],
              [c + 0.055 * side, 0.776, z],
              [c + 0.031 * side, summit - 0.044, z],
              [c, summit, z],
            ]),
            (t) => 0.012 - 0.006 * t,
            24,
            7,
          );
        }
      }
    }
    begin();
    plexus(false);
    end('arteriole');
    begin();
    plexus(true);
    end('venule');
    begin();
    const nerve = spline([
      [-2.44, -0.98, 0.491],
      [-1.78, -0.72, 0.505],
      [-0.73, -0.73, 0.495],
      [0.28, -0.59, 0.511],
      [1.39, -0.82, 0.498],
      [1.789, -1.096, 0.504],
      [2.005, -1.099, 0.54],
    ]);
    tube(nerve, (t) => 0.027 - 0.009 * t, 105, 12);
    for (const [i, x] of [-1.88, -1.438, -0.478, 0.059, 1.466, 2.183].entries()) {
      const upper = [x + 0.125 * sin(i * 1.8), 0.31 + 0.087 * cos(i * 3), 0.464];
      tube(
        spline([
          nerve([0.148, 0.219, 0.377, 0.465, 0.652, 0.882][i]),
          [x + 0.163 * sin(i * 2 + 1), -0.342, 0.478],
          [x - 0.066, -0.087, 0.473],
          [x + 0.054 * cos(i), 0.16, 0.452],
          upper,
        ]),
        (t) => 0.015 - 0.007 * t,
        39,
        9,
      );
      for (let s = -1; s <= 1; s++) {
        const endX = x + 0.161 * s + 0.039 * sin(i + s);
        const endY = seam(endX, front) + 0.022 + 0.022 * cos(i + 2 * s);
        const branch = spline([
          upper,
          [x + 0.015, 0.518, 0.464],
          [x + 0.09 * s, 0.671 + 0.046 * s, 0.447],
          [endX - 0.047 * s, 0.848 + 0.028 * cos(i * s), 0.433],
          [endX, endY, 0.417],
        ]);
        tube(
          (t) => {
            const p = branch(t);
            p[0] += 0.013 * sin(19 * t + i) * sin(PI * t);
            p[2] += 0.011 * sin(24 * t + 2 * s) * sin(PI * t);
            return p;
          },
          (t) => 0.008 - 0.004 * t,
          38,
          7,
          1,
        );
        ellipsoid(branch(1), [0.007, 0.013, 0.007], 0, 1, 9, 6, 1);
      }
    }
    const collar = root(0.246);
    tube(
      spline([
        nerve(0.333),
        [-0.886, -0.548, 0.497],
        [-0.915, -0.401, 0.49],
        [collar[0] - 0.13, collar[1], collar[2] + 0.025],
      ]),
      0.013,
      24,
      8,
    );
    for (const sign of [-1, 1]) {
      tube(
        (t) => {
          const p = root(0.246 + sign * 0.119 * t),
            a = PI - t * 3.67 * PI + 0.362 * sin(PI * t * 3);
          return [p[0] + 0.147 * cos(a), p[1] + 0.024 * cos(a) + 0.015 * sin(18 * t), p[2] + 0.137 * sin(a)];
        },
        (t) => 0.008 - 0.004 * t,
        66,
        7,
        1,
      );
    }
    primaryDetail();
    const deepNerve = spline([
      [-0.73, -0.73, 0.482],
      [-0.85, -0.82, -0.12],
      [-0.54, -0.898, -0.76],
      [0.46, -0.86, -1.216],
      [1.36, -1.1, -1.18],
      [2.44, -0.83, -0.944],
    ]);
    tube(deepNerve, 0.024, 62, 9);
    for (const [i, h] of units.entries()) {
      const root = hairCenter(h, 0.14);
      const from = deepNerve(i === 0 ? 0.92 : 0.51);
      tube(spline([from, [from[0] + 0.042, -0.58, from[2]], root]), 0.013, 27, 8);
      tube(
        (t) => {
          const pt = hairCenter(h, 0.14 + 0.19 * t);
          return [pt[0] + h.diam * cos(5 * PI * t), pt[1], pt[2] + h.diam * sin(5 * PI * t)];
        },
        0.009,
        56,
        7,
      );
    }
    end('ending');
    begin();
    // Build the capsule, lamellae and central nerve ending in one tilted
    // local frame. The exposed face is gently domed for oblique inspection.
    const center = [1.91, -0.871, 0.501];
    function capsule(x, y, z) {
      return [center[0] + x - 0.36 * y, center[1] + y, center[2] + z];
    }
    const finish = solid();
    strip(
      coarse ? 16 : 42,
      coarse ? 9 : 26,
      (u, v) => {
        const a = u * turn,
          h = cos(PI * v),
          r = sin(PI * v);
        const x = r * cos(a),
          y = r * sin(a);
        vertex(capsule(0.185 * x, 0.317 * y, h * (h > 0 ? 0.085 : 0.147)), 0.96, x, y, h, 1);
      },
      true,
      true,
    );
    finish();
    for (let i = 0; i < 10; i++) {
      const r = 1 - i * 0.093,
        h = 0.085 * sqrt(1 - r * r);
      const arc = (t) => capsule(0.185 * r * cos(turn * t), 0.317 * r * sin(turn * t), h + 0.004);
      tube(arc, (t) => 0.008 + 0.002 * sin(turn * t), 61, 8, 2);
    }
    tube(
      (t) => capsule(0, -0.245 + 0.354 * t, 0.018 + 0.071 * sin(t * PI * 0.62)),
      (t) => 0.013 + 0.011 * sin(PI * t),
      32,
      10,
      3,
    );
    ellipsoid(capsule(-0.002, 0.073, 0.089), [0.018, 0.045, 0.016], 0.018, 1, 14, 9, 3);
    end('receptor');
    if (!coarse && typeof SKIN_LIGHTING !== 'undefined') {
      const light = atob(SKIN_LIGHTING);
      let off = 0;
      for (const part of byKey.values()) {
        const uv = part.geometry.uvs;
        for (let i = 1; i < uv.length; i += 2)
          uv[i] = Math.min(1, 0.2 * uv[i] + (0.8 * light.charCodeAt(off++)) / 255);
      }
      if (off !== light.length) throw Error('Skin illustration lighting data mismatch');
    }
    return byKey;
  }

  studio.Skin = Object.freeze({ buildSkinModel });
})(typeof window !== 'undefined' ? window : globalThis);
