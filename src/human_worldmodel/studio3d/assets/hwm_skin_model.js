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
      '#eab787',
      'tissue',
      'The outer layer of the skin renews itself as cells move toward its surface. It contains no blood vessels.',
    ],
    [
      'dermis',
      'Dermis',
      '진피',
      '#bd6653',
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
      '#543329',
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
      '#b7d2c2',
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

  function buildSkinModel(startId, coarse = false) {
    const { sin, cos, PI, sqrt, max, abs } = Math,
      turn = 2 * PI;
    const byKey = new Map();
    let seed = 31810,
      pts,
      faces,
      shades,
      detailCount,
      solids;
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
      const sections = solids.map(({ first, last, start, m }) => ({
        id,
        key,
        start,
        m,
        bounds: MathLib.computeBounds(vertices.subarray(first, last)),
      }));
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
        bounds: MathLib.computeBounds(vertices),
        detailBounds: detailCount ? MathLib.computeBounds(vertices.subarray(0, detailCount)) : null,
        geometry,
      });
    }
    function vertex(p, light = 1) {
      pts.push(...p);
      shades.push(light);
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
    function ellipsoid(center, radii, taper = 0, glow = 1, n = 12, m = 9) {
      const finish = solid();
      if (coarse) {
        n = max(6, n >> 1);
        m = max(4, m >> 1);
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
            (0.74 + 0.26 * max(0, p[2]) + 0.04 * p[1]) * glow,
          );
        },
        false,
        true,
      );
      finish();
    }
    function tube(curve, radius, n = 32, m = 10, cap = true) {
      const finish = solid();
      const first = pts.length / 3;
      if (coarse) {
        n = max(9, Math.ceil(n * 0.48));
        m = max(5, m >> 1);
      }
      const rows = Array.from({ length: n + 1 }, (_, i) => curve(i / n));
      let axis = [0, 0, 1];
      const frame = rows.map((p, i) => {
        const left = rows[max(0, i - 1)],
          right = rows[Math.min(i + 1, n)];
        const tangent = unit(right.map((x, k) => x - left[k]));
        if (abs(dot(tangent, axis)) > 0.975) axis = abs(tangent[0]) < 0.7 ? [1, 0, 0] : [0, 1, 0];
        const edge = unit(cross(tangent, axis));
        axis = unit(cross(edge, tangent));
        return [axis, edge];
      });
      strip(
        m,
        n,
        (u, t, i, j) => {
          const [s, b] = frame[j];
          const r = typeof radius === 'function' ? radius(t) : radius;
          const d = s.map((x, k) => x * cos(turn * u) + b[k] * sin(turn * u));
          vertex(
            rows[j].map((x, k) => x + r * d[k]),
            0.85 + 0.15 * d[2],
          );
        },
        false,
        true,
      );
      if (cap) {
        for (const j of [0, n]) {
          const mid = pts.length / 3;
          vertex(rows[j]);
          const k = first + j * m;
          for (let i = 0; i < m; i++) {
            const pair = [k + i, k + ((i + 1) % m)];
            if (j === 0) pair.reverse();
            faces.push(mid, ...pair);
          }
        }
        finish();
      }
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
    const top = (x, z) =>
      1.27 +
      0.031 * sin(4 * x + z * 2.4) +
      0.02 * cos(8 * z - x * 1.3) +
      0.01 * sin(16 * x + 10 * z) -
      0.068 * Math.exp(-92 * ((x + 1.2) ** 2 + (z - 0.39) ** 2)) -
      0.021 * Math.exp(-160 * ((x - 0.48) ** 2 + (z - 0.38) ** 2));
    const seam = (x, z) =>
      top(x, z) -
      0.166 +
      0.035 * sin(x * 29 + sin(z * 5) + 1.1 * sin(7 * x + 4 * z)) +
      0.021 * sin(48 * x - 3 * z) +
      0.02 * cos(21 * x + z * 5) -
      0.009 * cos(10 * x + 3 * z);
    const lower = (x, z) => -0.54 + 0.025 * cos(6 * x + 2 * z) + 0.068 * sin(3.1 * x + 2.2 * z);
    const floor = (x, z) => -1.45 + 0.007 * cos(4 * x - 6 * z);
    const front = 0.4,
      rear = -1.38,
      w = 2.44;
    function slab(high, low, back, face, nu, nv) {
      const finish = solid();
      if (coarse) {
        nu = nu >> 1;
        nv = max(6, nv >> 1);
      }
      const sx = (u) => (2 * u - 1) * w,
        sz = (v) => face + (back - face) * v;
      function side(x, z, v, h = 1) {
        vertex([x, low(x, z) + (high(x, z) - low(x, z)) * v, z], h);
      }
      strip(nu, nv, (u, v) => side(sx(u), sz(v), 1));
      strip(nu, nv, (u, v) => side(sx(u), sz(v), 0, 0.74), true);
      strip(nu, 8, (u, v) => side(sx(u), face, v, 0.85 + 0.15 * sin(v * PI)));
      strip(nu, 5, (u, v) => side(sx(u), back, v, 0.84), true);
      for (const dir of [-1, 1]) strip(nv, 6, (u, v) => side(dir * w, sz(u), v, 0.9), dir < 0);
      finish();
    }
    begin();
    slab(top, seam, rear, front, 191, 44);
    end('epidermis');
    begin();
    slab(seam, lower, rear, front - 0.008, 191, 28);
    end('dermis');
    begin();
    slab(lower, floor, rear, front - 0.125, 82, 11);
    for (let row = 0; row < 4; row++)
      for (let i = 0; i < 23; i++) {
        const r = 0.097 + rnd() * 0.06,
          x = -2.36 + (i + 0.33 * (row % 2)) * 0.21 + 0.067 * (rnd() - 0.5);
        const y = -1.36 + 0.218 * row + 0.078 * rnd() + 0.046 * cos(x * 5 + row);
        ellipsoid(
          [x, y, 0.312 + 0.082 * rnd()],
          [r, r * (0.82 + rnd() * 0.35), r * 0.94],
          0.093,
          0.78 + 0.28 * rnd(),
        );
      }
    for (let i = 0; i < 35; i++) {
      const x = rnd() * 4.7 - 2.35,
        y = lower(x, 0.4) - rnd() * 0.17;
      ellipsoid([x, y - 0.04, 0.33], [0.093, 0.099, 0.096], 0.04, 0.91, 11, 8);
    }
    for (let j = 0; j < 110; j++) {
      const r = rnd() * 0.05 + 0.021;
      ellipsoid([rnd() * 4.7 - 2.35, -1.33 + rnd() * 0.76, 0.395], [r * 0.92, r, r], 0.05, 0.98, 9, 6);
    }
    // Show fat lobules on the reverse and both side faces as well. The
    // continuous central slab has its own texture in true cross-sections.
    for (let row = 0; row < 4; row++) {
      function lobule(x, z) {
        const r = 0.109 + 0.042 * rnd(),
          y = -1.34 + 0.207 * row + 0.055 * rnd() + 0.042 * sin(x * 5 + z * 3);
        ellipsoid([x, y, z], [r * 0.96, r * (0.85 + 0.35 * rnd()), r], 0.1, 0.94 + 0.13 * rnd(), 10, 7);
      }
      for (let i = 0; i < 22; i++) lobule(-2.32 + (i + 0.27 * (row % 2)) * 0.218, rear - 0.016 + 0.071 * rnd());
      for (const side of [-1, 1])
        for (let i = 0; i < 7; i++) lobule(side * (w - 0.064 + 0.052 * rnd()), -1.15 + 0.212 * i);
    }
    end('subcutis');
    const shaftX = (t) => -0.63 - 0.35 * t - 0.215 * t * t + 0.02 * sin(PI * t);
    const root = (t) => [shaftX(t), -0.83 + t * 2.1, 0.414 + 0.026 * cos(t * 5)];
    // Each additional hair follows one path through bulb, root sheath and
    // shaft. Dimensions here are illustrative millimeters, not measurements.
    const units = [
      { x: 1.54, z: -0.88, base: -0.66, lean: -0.66, reach: 0.25, diam: 0.104 },
      { x: -0.22, z: -1.21, base: -0.38, lean: -0.56, reach: 0.18, diam: 0.085 },
    ];
    function hairCenter(h, t) {
      const r = 1 - t;
      const y = top(h.x, h.z);
      return [h.x - h.lean * r + 0.082 * r * r, y + (h.base - y) * r, h.z - 0.055 * r + 0.016 * sin(PI * r)];
    }
    begin();
    strip(coarse ? 14 : 30, coarse ? 34 : 77, (u, t) => {
      const opening = 0.73 + 0.16 * sin(t * PI);
      const a = Math.PI * 0.5 + opening + (turn - 2 * opening) * u;
      const r =
        0.128 +
        0.075 * Math.exp(-(((t - 0.04) / 0.086) ** 2)) +
        0.016 * Math.exp(-(((t - 0.77) / 0.18) ** 2)) -
        0.029 * t ** 10;
      const p = root(t);
      vertex(
        [p[0] + r * cos(a), p[1] + 0.32 * r * cos(a), p[2] + 0.062 + r * sin(a)],
        0.84 + 0.12 * sin(a) + 0.035 * sin(t * 29),
      );
    });
    tube(
      (t) => {
        const p = root(t);
        p[2] += 0.046;
        return p;
      },
      (t) => 0.089 + 0.031 * sin(PI * t),
      64,
      22,
    );
    for (const dir of [-1, 1])
      tube(
        (t) => {
          const p = root(t);
          return [p[0] + dir * 0.105, p[1] + dir * 0.034, p[2] + 0.124];
        },
        0.022,
        62,
        9,
      );
    ellipsoid([-0.626, -0.786, 0.439], [0.187, 0.234, 0.175], 0.028, 1, 28, 19);
    ellipsoid([-0.631, -0.836, 0.595], [0.08, 0.103, 0.036], 0.018, 0.85, 19, 14);
    primaryDetail();
    for (const h of units) {
      const center = (t) => hairCenter(h, t);
      const r = h.diam;
      tube(center, (t) => r * (0.88 + 0.4 * Math.exp(-(((t - 0.07) / 0.085) ** 2)) - 0.27 * t ** 8), 44, 14, true);
      ellipsoid(center(0.01), [1.3 * r, 1.65 * r, 1.35 * r], 0.06, 1, 16, 12);
      ellipsoid(center(-0.034), [0.53 * r, 0.62 * r, 0.57 * r], 0.04, 0.78);
    }
    end('follicle');
    begin();
    tube(
      (t) => {
        const k = 1.47 * t;
        return [
          shaftX(k),
          -0.74 + 2.07 * k,
          0.529 + 0.017 * cos(k * 4) + 0.038 * Math.sin(Math.min(k, 1) * PI) - 0.065 * max(0, k - 0.95),
        ];
      },
      (t) => (0.033 + 0.028 * (1 - t)) * Math.min(1, (1 - t) * 24 + 0.13),
      88,
      15,
    );
    primaryDetail();
    for (const h of units) {
      tube(
        (t) => hairCenter(h, 0.024 + t * (0.976 + h.reach)),
        (t) => h.diam * (0.43 - 0.1 * t) * (1 - 0.94 * t ** 15),
        48,
        12,
        true,
      );
    }
    end('shaft');
    begin();
    for (let j = 0; j < 13; j++) {
      const q = j * 2.4,
        r = 0.136 * sqrt(j / 13);
      ellipsoid(
        [-0.793 + r * cos(q), 0.773 + 1.18 * r * sin(q), 0.535 + 0.065 * cos(j)],
        [0.082, 0.099, 0.073],
        0.08,
        0.86 + 0.14 * rnd(),
      );
    }
    tube(
      spline([
        [-0.81, 0.79, 0.499],
        [-0.94, 0.82, 0.505],
        [-1.08, 0.91, 0.48],
      ]),
      0.043,
    );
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
          10,
          7,
        );
      }
      tube(
        spline([[x + dir * 0.2, y, z], [x + dir * 0.112, y + 0.1, z], hairCenter(h, 0.795)]),
        0.034,
        18,
        8,
        true,
      );
    }
    end('sebaceous');
    begin();
    for (let j = 0; j < 6; j++) {
      const q = j / 6;
      tube(
        spline([
          [-0.857, -0.075, 0.415],
          [-1.18, 0.294 + 0.119 * q, 0.444],
          [-1.59, 0.842 + 0.123 * q, 0.433],
          [-1.84, 1.061, 0.421],
        ]),
        (t) => 0.014 + 0.009 * sin(t * PI),
        28,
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
        true,
      );
    }
    end('pili');
    begin();
    const sweat = (t) => {
      const p = turn * t,
        m = 3 * p + 0.1 * cos(5 * p),
        q = 8 * p,
        mr = 0.157 + 0.078 * cos(q);
      return [
        0.976 + mr * cos(m),
        -0.104 + 0.93 * mr * sin(m) + 0.049 * cos(5 * p),
        0.514 + 0.083 * sin(q) + 0.029 * cos(4 * p),
      ];
    };
    tube(sweat, 0.029, 234, 12);
    const duct = spline([
      sweat(1),
      [1.14, 0.12, 0.472],
      [0.859, 0.184, 0.438],
      [0.773, 0.443, 0.468],
      [0.61, 0.59, 0.431],
      [0.615, 0.895, 0.456],
      [0.486, 1.054, 0.434],
      [0.48, 1.262, 0.397],
    ]);
    tube(
      (t) => {
        const p = duct(t);
        const u = max(0, t - 0.79);
        p[0] += 0.026 * sin(10 * PI * t) + 0.022 * cos(68 * u);
        p[2] += 0.011 * cos(13 * PI * t) + 0.023 * sin(68 * u);
        return p;
      },
      0.025,
      145,
      10,
    );
    primaryDetail();
    const deepSweat = (t) => {
      const p = t * turn,
        r = 0.146 + 0.057 * cos(9 * p);
      return [
        -1.528 + r * cos(3 * p),
        -0.19 + 0.92 * r * sin(3 * p) + 0.037 * cos(5 * p),
        -0.82 + 0.078 * sin(9 * p),
      ];
    };
    tube(deepSweat, 0.028, 185, 10, true);
    const deepDuct = spline([
      deepSweat(1),
      [-1.64, 0.036, -0.84],
      [-1.64, 0.39, -0.73],
      [-1.86, 0.635, -0.82],
      [-1.77, 0.89, -0.83],
      [-1.96, 1.067, -0.87],
      [-1.96, top(-1.96, -0.87) + 0.008, -0.87],
    ]);
    tube(
      (t) => {
        const p = deepDuct(t);
        p[0] += 0.026 * cos(15 * PI * t);
        p[2] += 0.025 * sin(15 * PI * t);
        return p;
      },
      0.024,
      93,
      9,
    );
    end('sweat');

    function plexus(blue) {
      const offset = blue ? 0.079 : 0;
      const base = (x) => [
        x,
        -0.303 -
          (blue ? 0.126 : 0) +
          0.052 * cos(x * 4 + 0.35 * blue) +
          0.061 * sin(x * 1.88) +
          0.017 * sin(8 * x),
        0.435 + 0.038 * cos(x * 9 + 0.63 * blue),
      ];
      tube(
        (t) => base((2 * t - 1) * w),
        (t) => 0.047 + 0.007 * cos(t * turn * 3.5) + 0.006 * (1 - t),
        115,
        13,
      );
      const centers = [-2.155, -1.44, -0.188, 0.367, 1.482, 2.073];
      for (let j = 0; j < centers.length; j++) {
        const x = centers[j] + offset - 0.031,
          sway = 0.128 * cos(j * 2.61);
        const high = [x + 0.031, 0.623 + 0.078 * cos(j * 3), 0.43];
        const start = base(x + 0.164 * sin(j * 2.4));
        tube(
          spline([
            start,
            [x + sway, 0.054, 0.44],
            [x - 0.082, 0.243, 0.419],
            [x - sway * 0.75, 0.427, 0.43],
            high,
          ]),
          (t) => 0.024 * (1 - t) + 0.011,
          39,
          10,
        );
        const loopGap = j === 1 ? 0.139 : 0.183;
        for (let s = -1; s <= 1; s++) {
          const xc = centers[j] + loopGap * s + 0.025 * cos(j * 23 + s);
          const dy = 0.035 * cos(j + 1.5 * s);
          const endpoint = [xc, 0.999 + dy, 0.425];
          const d = blue ? 1 : -1;
          tube(
            spline([
              high,
              [x + 0.035 + 0.091 * s, 0.727 + 0.021 * s, 0.427],
              [xc + 0.046 * d + 0.02 * cos(s + j), 0.822 + dy, 0.422],
              [xc + 0.036 * d, 0.932 + dy, 0.428],
              [xc + 0.023 * d, 0.993 + dy, 0.425],
              endpoint,
            ]),
            (t) => 0.013 - 0.007 * t,
            31,
            8,
          );
        }
        if (!blue && j !== 1)
          tube(
            spline([high, [x + 0.063, 0.533, 0.428], [x + 0.182, 0.49, 0.417], [x + 0.239, 0.514, 0.406]]),
            (t) => 0.013 - 0.007 * t,
            16,
            7,
          );
      }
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
      [-2.44, -0.98, 0.485],
      [-1.78, -0.72, 0.485],
      [-0.73, -0.73, 0.482],
      [0.28, -0.59, 0.505],
      [1.39, -0.82, 0.486],
      [1.88, -0.91, 0.43],
    ]);
    tube(nerve, 0.029, 68, 10);
    for (const [i, x] of [-1.65, -0.5, 0.04, 1.524, 2.114].entries()) {
      const upper = [x + 0.125 * sin(i * 1.8), 0.31 + 0.087 * cos(i * 3), 0.466];
      tube(
        spline([
          nerve([0.18, 0.404, 0.514, 0.78, 0.898][i]),
          [x + 0.17 * sin(i * 2 + 1), -0.342, 0.479],
          [x - 0.068, -0.087, 0.474],
          upper,
        ]),
        (t) => 0.02 - 0.01 * t,
      );
      for (let s = -1; s <= 1; s++) {
        tube(
          spline([
            upper,
            [x + 0.015, 0.518, 0.474],
            [x + 0.086 * s, 0.61 + 0.1 * s, 0.45],
            [x + 0.16 * s, 0.84 + 0.062 * cos(i * s), 0.433],
            [x + 0.174 * s, 0.947 + 0.059 * cos(i + s), 0.434],
          ]),
          (t) => 0.009 - 0.004 * t,
          23,
          7,
        );
      }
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
    for (let i = 0; i < 8; i++) {
      const r = 1 - i * 0.108;
      const arc = (t) => [
        1.91 + 0.176 * r * cos(turn * t) - 0.093 * r * sin(turn * t),
        -0.866 + 0.302 * r * sin(turn * t),
        0.472 + i * 0.011,
      ];
      tube(arc, 0.015, 48, 8);
    }
    ellipsoid([1.91, -0.856, 0.553], [0.051, 0.134, 0.032]);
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
