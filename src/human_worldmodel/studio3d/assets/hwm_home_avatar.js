/* Original parametric details for the clothed apartment character.
 * Profiles in this file are in millimetres. The mesh and walking map use metres.
 * Cache local surfaces, then rigidly attach them to the current pose. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const tau = 2 * Math.PI;
  const skin = 0xc98760,
    hair = 0x362820;
  const cache = new Map();
  const toWorld = (v) => v.map((x) => x * 0.001);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  function stamp(target, key, fn) {
    if (!cache.has(key)) {
      const m = S.HomeMesh.create();
      fn(m);
      cache.set(key, m.patches);
    }
    target.instance(cache.get(key));
  }
  // Interpolate a centreline and its radii with matched endpoint tangents.
  function sample(points, t) {
    const k = clamp(t) * (points.length - 1),
      i = Math.min(Math.floor(k), points.length - 2),
      u = k - i;
    const a = points[Math.max(0, i - 1)],
      b = points[i],
      c = points[i + 1],
      d = points[Math.min(points.length - 1, i + 2)];
    return b.map(
      (v, j) =>
        v +
        0.5 * u * (c[j] - a[j] + u * (2 * a[j] - 5 * v + 4 * c[j] - d[j] + u * (-a[j] + 3 * v - 3 * c[j] + d[j]))),
    );
  }
  // Generate smooth normals from the posed surface. Explicit wrap along a
  // closed seam keeps the two sides of a finger identically lit.
  function surface(m, nx, ny, colour, mat, point, sign = 1, wrap = false) {
    const { cross, sub, unit, scale } = S.HomeMesh;
    const rows = Array.from({ length: ny + 1 }, (_, j) =>
      Array.from({ length: nx + 1 }, (_, i) => point(i / nx, j / ny, i, j)),
    );
    m.patch(nx, ny, 1, 1, colour, mat, (u, v, i, j) => {
      const row = rows[j];
      const dx = sub(row[i === nx ? (wrap ? 1 : nx) : i + 1], row[i === 0 ? (wrap ? nx - 1 : 0) : i - 1]);
      const dy = sub(rows[Math.min(ny, j + 1)][i], rows[Math.max(0, j - 1)][i]);
      const n = unit(cross(dx, dy));
      return [toWorld(row[i]), scale(n, sign)];
    });
  }
  // Sweep an elliptical section. First axis follows the supplied width hint.
  function sweep(m, path, axis, colour = skin, mat = S.HomeMesh.Mat.skin, n = 10, k = 12, conform = null) {
    const { cross, sub, add, unit, scale } = S.HomeMesh;
    const rows = Array.from({ length: k + 1 }, (_, j) => {
      const v = j / k,
        [x, y, z, rx, rz] = sample(path, v);
      const d = unit(sub(sample(path, v + 0.001), sample(path, v - 0.001)).slice(0, 3));
      const up = unit(cross(d, axis)),
        side = cross(up, d);
      return { p: [x, y, z], a: scale(side, Math.max(0.08, rx)), b: scale(up, Math.max(0.08, rz ?? rx)) };
    });
    surface(
      m,
      n,
      k,
      colour,
      mat,
      (u, v, i, j) => {
        const { p, a, b } = rows[j];
        const q = add(add(p, scale(a, Math.cos(u * tau))), scale(b, Math.sin(u * tau)));
        return conform ? conform(q) : q;
      },
      1,
      true,
    );
  }
  const localBar = [0.25, 1.2255, -0.662],
    barSlope = Math.atan2(0.059, 0.23);
  const rootOfHand = [-15, 41, 75];
  // The real centreline of each grip runs from z=2.661 to z=2.431.
  function handle(k) {
    const [x, y, z] = rootOfHand;
    const c = Math.cos(barSlope),
      s = Math.sin(barSlope);
    return [
      (localBar[0] + x / 1000) * k,
      localBar[1] + (c * y - s * z) / 1000,
      localBar[2] + (s * y + c * z) / 1000,
    ];
  }
  // Compress the finger pads against the cylinder before taking surface
  // normals. Only the inner few millimetres need to conform to the rubber.
  function pad([x, y, z]) {
    const r = Math.hypot(x, y);
    const s = (28 + Math.log1p(Math.exp(2 * (r - 28))) / 2) / r;
    return [s * x, s * y, z];
  }
  function fingers(m, k, cycle, wash) {
    const T = S.HomeMesh.Mat;
    const tube = (points, n = 10, l = 13) =>
      sweep(
        m,
        // Fold the thumb against the side of the index finger for palm contact.
        points.map(([x, ...p]) => [(wash ? Math.max(x, -9) : x) * k, ...p]),
        [0, 0, 1],
        skin,
        T.skin,
        n,
        l,
        cycle ? pad : null,
      );
    if (cycle) {
      tube(
        [
          [-17, 41, 91, 26, 18],
          rootOfHand.concat(30, 21),
          [-9, 42, 38, 41, 20],
          [-5, 45, 12, 41, 18],
          [6, 44, -8, 38, 17],
          [19, 39, -12, 35, 16],
          [26, 32, -10, 31, 12],
          [27, 29, -9, 20, 1],
        ],
        16,
        18,
      );
      // Thenar eminence and thumb on the inner side.
      tube([
        [-2, 46, 22, 24, 17],
        [-20, 37, 6, 19, 18],
        [-32, 22, -7, 14, 15],
        [-38, 3, -18, 11, 11],
        [-34, -15, -27, 9.8, 10],
        [-24, -28, -33, 9, 9],
        [-17, -32, -35, 6.9, 6],
        [-14, -33, -36, 0.35, 0.35],
      ]);
    } else {
      tube(
        [
          [0, 15, 0, 29, 23],
          [0, -4, 0, 30, 21],
          [-2, -29, -2, 37, 21],
          [0, -56, -1, 41, 17],
          [1, -75, 0, 40, 15],
          [-1, -87, 0, 33, 10],
          [-2, -92, 0, 22, 0.2],
        ],
        16,
        17,
      );
      tube([
        [-2, -20, -13, 16, 16],
        [-11, -40, -26, 19, 16],
        [-12, -60, -40, 14, 13],
        [-17, -75, -49, 12, 11],
        [-26, -93, -51, 10, 10],
        [-31, -102, -50, 8, 8],
        [-34, -105, -49, 0.3, 0.3],
      ]);
    }
    for (let j = 0; j < 4; j++) {
      const f = 1 - j * 0.039,
        r = 10.25 * f;
      const z = (j - 1.5) * 19;
      if (cycle) {
        // Follow the outside of the bar (28 mm radius).
        const arc = (a, radius, width) => [radius * Math.cos(a), radius * Math.sin(a), z - 8, width, width * 1.02];
        const tip = -1.33 + j * 0.072;
        tube(
          [
            [3, 45, z - 8, r + 1, r + 3],
            arc(0.98, 43, r + 2),
            arc(0.66, 40, r + 1),
            arc(0.1, 38, r),
            arc(-0.29, 37.5, r * 0.91),
            arc(-0.566, 38.1, r * 0.96),
            arc(tip + 0.27, 37.2, r * 0.88),
            arc(tip, 37.4, r * 0.8),
            arc(tip - 0.14, 37.3, r * 0.58),
            arc(tip - 0.216, 37, 0.23),
          ],
          11,
          17,
        );
      } else {
        const len = [79, 85, 80, 65][j],
          base = [-78, -82, -80, -75][j];
        const curve = wash ? 0.681 : 1 + j * 0.22;
        const joint = (part, x, size) => [
          x * curve,
          base - len * part,
          z * (1 + part * 0.066),
          size * r,
          size * (r + 0.3),
        ];
        tube(
          [
            joint(-0.17, 2, 1.18),
            joint(0.025, 2, 1.1),
            joint(0.26, 2, 1),
            joint(0.428, 0.8, 1.015),
            joint(0.53, -1, 0.93),
            joint(0.715, -4, 0.92),
            joint(0.793, -6, 0.87),
            joint(0.927, -10, 0.82),
            joint(0.986, -12, 0.58),
            joint(1.023, -13, 0.024),
          ],
          10,
          16,
        );
        // Shallow nail with an inset edge, aligned to the distal segment.
        m.group(
          (1.3 - curve * 8) * k * 0.001,
          (base - len * 0.877) * 0.001,
          z * 1.059 * 0.001,
          0,
          () => m.ball(k * 0.0061, 0, 0, 0.00165, 0.0068, 0.0058, 0xd89472, T.nail, 8),
          -k * 0.363 * curve,
        );
      }
    }
  }
  function hand(m, wrist, k, mode = 'free', swing = 0) {
    const bar = mode === 'bar',
      wash = mode === 'wash';
    const place = () => stamp(m, 'hand' + k + (bar || wash ? mode : 'free'), (s) => fingers(s, k, bar, wash));
    if (wash) return m.group(...wrist, 0, place, 0, swing);
    if (mode === 'bar')
      m.group(
        ...wrist,
        0,
        () => {
          const [x, y, z] = rootOfHand;
          m.group((-k * x) / 1000, -y / 1000, -z / 1000, 0, place);
        },
        0,
        barSlope,
      );
    else {
      const rest = mode === 'seat',
        desk = mode === 'desk';
      const pitch = desk ? 1.27 : rest ? 1.345 : 0.108 - 0.25 * swing;
      const roll = desk ? 1.448 : rest ? 1.537 : 0.033;
      m.group(
        ...wrist,
        k * (rest ? 0.393 : desk ? 0.305 : 0),
        () => m.group(0, 0, 0, 0, place, 0, pitch),
        roll * k,
      );
    }
  }
  const g = (x) => Math.exp(-x * x);
  // Horizontal rings from chin to crown. More sampling near the eyes, nose
  // and lips gives one continuous skin surface even in profile.
  const skull = [
    [-120, 1, 72, -70],
    [-117, 22, 86, -39],
    [-105, 40, 94, -1],
    [-92, 54, 92, 22],
    [-79, 62, 90, 43],
    [-69, 67, 94, 58],
    [-59, 71, 96, 67],
    [-47, 74, 94, 76],
    [-40, 76, 94, 81],
    [-34, 77, 94, 84],
    [-28, 78, 94, 86],
    [-22, 79, 94, 89],
    [-15, 80, 95, 92],
    [-7, 81, 96, 95],
    [2, 81, 97, 98],
    [14, 82, 99, 102],
    [33, 82, 99, 104],
    [55, 79, 94, 102],
    [79, 70, 79, 91],
    [102, 52, 51, 73],
    [115, 32, 29, 43],
    [122, 1, -5, 7],
  ];
  function ringAt(y) {
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) * 0.5;
      if (sample(skull, mid)[0] < y) lo = mid;
      else hi = mid;
    }
    return sample(skull, (lo + hi) * 0.5);
  }
  function features(x, y) {
    x = Math.abs(x);
    const bridge = 12 * g(x / 8.9) * g((y + 15) / 26);
    const tip = 17.4 * g(x / 10.3) * g((y + 28) / 10);
    const wing = 9 * g((x - 11) / 5.5) * g((y + 33) / 6.3);
    const philtrum = 1.7 * g((x - 4) / 3) * g((y + 47) / 9);
    const cheek = 5.8 * g((x - 43) / 22) * g((y + 27) / 16);
    const socket = 8.4 * g((x - 31) / 17) * g((y + 5) / 10);
    const brow = 4 * g((x - 31) / 23) * g((y - 11) / 8.8);
    const chin = 3 * g(x / 22) * g((y + 95) / 12);
    const jaw = 3.7 * g((x - 37) / 16) * g((y + 58) / 18);
    return bridge + tip + wing + philtrum + cheek - socket + brow + chin - jaw;
  }
  function faceZ([y, , f, b], x, c) {
    const mid = 0.5 * (b - f);
    const z = mid - (f + mid) * c * (1 + 0.18 * (1 - c * c));
    return c > 0 ? z - features(x, y) * clamp(c * 2) : z;
  }
  function frontZ(x, y) {
    const r = ringAt(y);
    return faceZ(r, x, Math.sqrt(Math.max(0, 1 - (x / r[1]) ** 2)));
  }
  function face(m) {
    const rows = skull.length - 1;
    const profile = Array.from({ length: rows * 2 + 1 }, (_, j) => sample(skull, j / (rows * 2)));
    surface(
      m,
      76,
      rows * 2,
      skin,
      S.HomeMesh.Mat.face,
      (u, v, i, j) => {
        const t = (u - 0.5) * tau,
          theta = t - 0.681 * Math.sin(t);
        const r = profile[j],
          x = r[1] * Math.sin(theta);
        return [x, r[0], faceZ(r, x, Math.cos(theta))];
      },
      -1,
      true,
    );
  }
  // Ribbons sit on the same curved surface as the cheek. Distances are
  // expressed along the forward axis of the character.
  function ribbon(m, k, n, h, tint, fn, mat = S.HomeMesh.Mat.skin) {
    surface(
      m,
      n,
      h,
      tint,
      mat,
      (u, v) => {
        const [x, y, d] = fn(u, v);
        return [k * x, y, frontZ(k * x, y) - d];
      },
      -k,
    );
  }
  function eye(m, k, asleep) {
    const T = S.HomeMesh.Mat;
    const shape = (u) => Math.pow(Math.max(0.0006, Math.sin(u * tau * 0.5)), 0.75);
    const lid = (u, v) => {
      const arch = shape(u);
      const y = -7.6 + u * 2.6 + arch * (asleep ? -1.55 : v * 9.6 - 4.2);
      return [16.5 + 29.25 * u, y, 1.15 + arch * (3.55 + 2.22 * v * (1 - v) * 4)];
    };
    if (!asleep) ribbon(m, k, 18, 6, 0xffeee0, lid, T.iris);
    // Curved upper lash line and the roll above it. The eyes close when asleep.
    ribbon(m, k, 22, 3, 0x4a251d, (u, v) => {
      const [x, y, d] = lid(u, 1);
      return [x, y + (v - 0.35) * (0.25 + 1.48 * shape(u)), d + 1.2];
    });
    ribbon(m, k, 22, 5, 0xc5825d, (u, v) => {
      const [x, y, d] = lid(u, 1);
      return [
        x,
        y + 0.56 + v * (2.75 + (asleep ? 7 : 4) * shape(u)),
        d * (1 - v) + 0.7 + 1.5 * shape(u) * Math.sin(v * Math.PI),
      ];
    });
    if (!asleep)
      ribbon(m, k, 22, 4, 0xc9855f, (u, v) => {
        const [x, y, d] = lid(u, 0);
        return [x, y - (1 - v) * (2.05 + 2 * shape(u)), 0.45 + d * v];
      });
    ribbon(m, k, 22, 4, 0x39251e, (u, v) => {
      const x = 14.2 + 41 * u;
      const s = 0.16 + 0.84 * Math.pow(shape(u), 0.61);
      return [
        x,
        8.7 + 4.85 * Math.sin(2.9 * u) - 0.6 * u + (v - 0.5) * s * (9 - 6 * u),
        2.5 + 1.4 * s * Math.sin(v * Math.PI),
      ];
    });
  }
  function mouth(m, parted) {
    const lip = (u) => {
      const a = 2 * u - 1,
        env = 1 - a * a;
      return [a * 24, -61 + 2.1 * a * a - 0.86 * g(a / 0.24), env];
    };
    for (const k of [-1, 1])
      ribbon(m, 1, 30, 6, k < 0 ? 0xc56e5a : 0xa95a48, (u, v) => {
        const [x, y, e] = lip(u);
        const height = k < 0 ? 6.6 : 4.3 + 1.66 * g((Math.abs(x) - 5) / 3.5);
        const t = k < 0 ? 1 - v : v;
        return [
          x,
          y + k * e * (t * height + parted * 5.5),
          1 + e * ((1 - t) * 4.1 + 2.95 * Math.sin(t * Math.PI)) - 0.4 * t,
        ];
      });
    ribbon(m, 1, 30, 5, parted ? 0x491c16 : 0x753727, (u, v) => {
      const [x, y, e] = lip(u);
      return [x, y + (1.17 + 11 * parted) * (v - 0.52) * Math.max(0.002, e), 1.35 + (4 - 1.8 * parted) * e];
    });
    for (const k of [-1, 1])
      ribbon(m, k, 12, 4, 0x703726, (u, v) => {
        const a = 2 * u - 1;
        return [8.8 + 3.85 * a, -36.6 + 0.54 * a + (v - 0.5) * 2.45 * Math.max(0.002, 1 - a * a), 1.2];
      });
  }
  function ear(m, k) {
    const T = S.HomeMesh.Mat;
    m.group(k * 0.08, -0.014, 0.004, -k * 0.25, () => {
      m.ball(0.004 * k, 0, 0, 0.011, 0.029, 0.016, skin, T.skin, 15);
      m.ball(0.009 * k, 0.002, -0.005, 0.006, 0.018, 0.01, 0xa86148, T.skin, 11);
      const arc = [
        [6, -22, -5, 1],
        [11, -15, -8, 3],
        [14, -6, -3, 3.7],
        [15, 5, -2, 3.2],
        [13, 16, -5, 3.7],
        [7, 25, -7, 4.2],
        [3, 26, -8, 3.6],
        [1, 18, -10, 3],
        [0, 8, -9, 1],
      ];
      sweep(
        m,
        arc.map(([x, ...a]) => [k * x, ...a]),
        [0, 0, 1],
        skin,
        T.skin,
        8,
        17,
      );
    });
  }
  function scalp(m) {
    // Hairline around the temples and nape. Each increasing row rises
    // towards the crown and turns gently to follow the sweep of the cut.
    const boundary = [
      [50],
      [49],
      [53],
      [54],
      [52],
      [42],
      [38],
      [21],
      [-12],
      [1],
      [4],
      [-16],
      [-46],
      [-61],
      [-70],
      [-74],
      [-76],
      [-77],
      [-77],
    ];
    surface(
      m,
      104,
      26,
      hair,
      S.HomeMesh.Mat.hair,
      (u, v) => {
        const t = tau * (u - 0.5),
          front = g(t / 1.04);
        const low =
          sample(boundary, Math.abs(t) / Math.PI)[0] + (9 * Math.sin(3.25 * t) + 1.65 * Math.cos(13 * t)) * front;
        const s = Math.sin(0.5 * Math.PI * v),
          c = Math.cos(0.5 * Math.PI * v);
        const [y, w, f, b] = ringAt(low + (121.8 - low) * s);
        const drift = 0.31 * Math.sin(v * Math.PI);
        const a = t - drift * (1 + 0.63 * Math.cos(t));
        const wave = front * (0.62 + 0.38 * Math.sin(2 * t + 1.4));
        const bulk = 2.7 + 6.8 * (1 - g(v / 0.11)) + wave * 14 * g((v - 0.24) / 0.29) * (1 - g(v / 0.095));
        const curl = Math.sin(t * 23 - 3 * v + 0.6 * Math.sin(t * 7 + 3 * v)) + 0.56 * Math.sin(t * 42 + v);
        const push = c * (bulk + curl * (0.45 + 0.68 * wave));
        const x = (w + push) * Math.sin(a) + 4 * s;
        const z = faceZ([y, w, f, b], x, Math.cos(a)) - push * Math.cos(a);
        return [x, y + 16 * s + 8 * wave * Math.sin(v * Math.PI) + 1.9 * curl * front * g(v / 0.286), z];
      },
      -1,
      true,
    );
  }
  function head(m, asleep, parted = 0) {
    stamp(m, 'lips' + parted, (s) => mouth(s, parted));
    stamp(m, asleep ? 'rest' : 'head', (s) => {
      face(s);
      for (const k of [-1, 1]) {
        eye(s, k, asleep);
        ear(s, k);
      }
      scalp(s);
    });
  }
  S.HomeAvatar = Object.freeze({ hand, handle, head });
})(globalThis);
