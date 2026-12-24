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
  function template(key, fn) {
    if (!cache.has(key)) {
      const m = S.HomeMesh.create();
      fn(m);
      cache.set(key, m.patches);
      if (key === 'head' || key.startsWith('eyes')) {
        cache.set(
          'wide' + key,
          m.patches.filter((p) => !p.portrait),
        );
      }
    }
    return cache.get(key);
  }
  function stamp(target, key, fn, distant = false, deform = null) {
    const patches = template(key, fn);
    target.instance(distant ? (cache.get('wide' + key) ?? patches) : patches, false, distant, 1, deform);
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
  // Smooth the grasp in millimetres. A single skin patch continues across
  // all the finger joints. Transport the nail-facing frame back from the
  // last phalanx so an almost vertical knuckle cannot flip the surface.
  function digit(m, path, dorsal, thumb = false, contact = null, compact = false, detail = false) {
    const { Mat, cross, unit, sub, add, scale } = S.HomeMesh;
    const rest = detail === 'rest';
    const steps = compact ? 2 : rest ? 6 : detail ? 7 : 5;
    const last = (path.length - 1) * steps;
    const rows = Array.from({ length: last + 1 }, (_, j) => {
      const t = j / last,
        [x, y, z, r] = sample(path, t);
      const d = unit(sub(sample(path, t + 0.001), sample(path, t - 0.001)).slice(0, 3));
      return { p: [x, y, z], r, d };
    });
    const tip = rows[last];
    let a = unit(cross(dorsal, tip.d));
    let distance = 0;
    for (let j = last; j >= 0; j--) {
      const ring = rows[j];
      if (j < last) distance += Math.hypot(...sub(ring.p, rows[j + 1].p));
      ring.h = -distance;
      ring.b = unit(cross(ring.d, a));
      a = ring.a = cross(ring.b, ring.d);
    }
    // The distal pad rounds off beyond the last joint centre.
    const cap = rest ? 8 : detail ? 9 : 6;
    for (let j = 1; j <= cap; j++) {
      const angle = (j * (Math.PI / 2 - 0.00001)) / cap,
        h = Math.sin(angle) * tip.r;
      rows.push({ ...tip, p: add(tip.p, scale(tip.d, h)), h, r: tip.r * Math.cos(angle) });
    }
    // Round the base into the palm so a tangent view of a knuckle
    // never shows an open cross section.
    const base = rows[0],
      rootRings = 4;
    for (let j = 1; j <= rootRings; j++) {
      const angle = (j * (Math.PI / 2 - 0.00001)) / rootRings;
      const h = -Math.sin(angle) * base.r;
      rows.unshift({ ...base, p: add(base.p, scale(base.d, h)), h: base.h + h, r: base.r * Math.cos(angle) });
    }
    function shell(i, angle, bias = 0) {
      const { p, a, b, r } = rows[i];
      const side = Math.cos(angle),
        back = Math.sin(angle);
      // A shallow dorsal crease between each pair of phalanges.
      const t = i - rootRings;
      const crease = t > 0 && t < last && t % steps === 0 ? Math.max(0, back) * Math.min(0.49, r * 0.05) : 0;
      const width = (r + bias) * side,
        height = (r * (back > 0 ? 0.91 : 1) - crease + bias) * back;
      const q = add(p, add(scale(a, width), scale(b, height)));
      return contact ? contact(q) : q;
    }
    surface(
      m,
      compact ? 12 : rest ? 24 : detail ? (thumb ? 36 : 24) : thumb ? 20 : 16,
      rows.length - 1,
      skin,
      Mat.skin,
      (u, v, i, j) => shell(j, tau * u),
      1,
      true,
    );
    // A curved nail bed and pale distal rim follow the very same sections
    // as the skin. Sink the side walls slightly into the lateral folds.
    const nail = (u, v) => {
      const w = 2 * u - 1,
        h = tip.r * (-1.04 + 1.71 * v + w * w * (0.33 - 0.55 * v)),
        angle = Math.PI * 0.5 + w * (thumb ? 0.79 : 0.73) * (0.96 + 0.05 * Math.sin(v * Math.PI));
      let j = 1;
      while (j < rows.length - 1 && rows[j].h < h) j++;
      const t = clamp((h - rows[j - 1].h) / (rows[j].h - rows[j - 1].h));
      const bias =
        0.27 +
        0.22 * (1 - w * w) -
        (rest ? 0.78 : 0.53) * Math.pow(w, 8) -
        (rest ? 0.78 : 0.45) * Math.pow(1 - v, 10);
      return add(scale(shell(j - 1, angle, bias), 1 - t), scale(shell(j, angle, bias), t));
    };
    if (detail) {
      // Align the two interphalangeal folds to the final three
      // segments. The proximal rows at the palm share the web tint.
      const pad = m.patches.at(-1);
      pad.region = 21;
      pad.weft = rows.map((_, j) => {
        const d = j - rootRings - last;
        if (d >= 0) return 0.76 + (0.24 * d) / cap;
        if (d >= -3 * steps) return 0.76 + (0.2 * d) / steps;
        return (0.16 * j) / (rootRings + last - 3 * steps);
      });
    }
    const nx = compact ? 4 : rest ? 12 : detail ? (thumb ? 20 : 16) : 10;
    surface(m, nx, compact ? 3 : rest ? 10 : detail ? 16 : 9, 0xd99a80, Mat.nail, (u, v) =>
      nail(u, v * 0.916),
    );
    surface(m, nx, compact ? 1 : 2, 0xeac4a9, Mat.nail, (u, v) => nail(u, 0.916 + v * 0.084));
    if (detail) {
      Object.assign(m.patches.at(-2), { region: 22, margin: [0, 0.916] });
      Object.assign(m.patches.at(-1), { region: 22, margin: [0.916, 0.084] });
    }
  }
  function palm(m, path, axis, detail = false) {
    const n = detail ? 40 : 20;
    sweep(m, path, axis, skin, S.HomeMesh.Mat.skin, n, n);
    if (detail) m.patches.at(-1).region = 20;
  }
  // A spoon rests between the index finger and thumb and continues
  // across the web of the hand. The lower fingers curl under the stem.
  function utensil(m) {
    palm(
      m,
      [
        [100, -50, 54, 3, 2],
        [94, -47, 50, 23, 19],
        [84, -43, 46, 30, 27],
        [73, -42, 27, 22.5, 24],
        [65, -38, 4, 27, 18],
        [58, -31, -11, 34, 15],
        [51, -27, -15, 27, 14],
        [49, -20, -17, 11, 6],
        [48, -20, -18, 1, 1],
      ],
      [0, 1, 0],
    );
    digit(
      m,
      [
        [58, -5, -5, 14],
        [48, 7, -12, 12.6],
        [32, 16, -8, 10.7],
        [16, 19, 3, 9.6],
        [7, 18.8, 10, 8.9],
      ],
      [-0.12, 0.92, 0.3],
    );
    for (let j = 0; j < 3; j++) {
      const r = 9.45 - j * 0.5,
        y = -9 - j * 17;
      digit(
        m,
        [
          [56, y - 6, -8, r + 4.1],
          [45, y, -17, r + 2.8],
          [26 + j * 3, y, -15, r + 1.5],
          [16 + j * 4, y, -4, r],
          [19 + j * 4, y - 3, 9, r - 0.25],
          [31 + j * 4, y - 5, 16, r - 0.9],
        ],
        [0.16, 0.48, 1],
      );
    }
    digit(
      m,
      [
        [80, -36, 45, 17],
        [66, -26, 44, 17.5],
        [49, -12, 40, 15],
        [34, -1, 37.6, 12],
        [21, 2, 33.9, 10.5],
      ],
      [-0.12, 0.5, 1],
      true,
    );
  }
  // Bound a solid snack with supporting planes measured on its own mesh.
  // Move a knuckle out until its pad has room. Only fit the hand once per
  // held form. The food, fingers and wrist then turn together.
  function padFit(dish) {
    const model = S.HomeMesh.create();
    S.HomeKitchen.held(model, { ...dish, phase: 0 });
    const planes = [];
    const support = (a, b, c) => {
      let h = -Infinity;
      for (const { points: p } of model.patches)
        for (let j = 0; j < p.length; j += 6) h = Math.max(h, a * p[j] + b * p[j + 1] + c * p[j + 2]);
      planes.push([a, b, c, h * 1000]);
    };
    for (let k = -8; k <= 8; k++) {
      const t = (k * Math.PI) / 18,
        g = Math.cos(t);
      for (let i = 0; i < 32; i++)
        support(g * Math.cos((tau * i) / 32), Math.sin(t), g * Math.sin((tau * i) / 32));
    }
    support(0, 1, 0);
    support(0, -1, 0);
    // Fit joint centres (which have a radius) before sampling the skin.
    // Close only the tip. The final pass keeps the skin just outside the
    // support envelope even where a curved segment cuts a corner.
    return ([x, y, z, r], i, path) => {
      let best = -Infinity,
        normal;
      for (const p of planes) {
        const d = x * p[0] + y * p[1] + z * p[2] - p[3];
        if (d > best) {
          best = d;
          normal = p;
        }
      }
      const end = r != null && i === path.length - 1;
      const f = Math.max(end ? -13 : 0, (r == null ? 0.57 : r + (end ? 0.28 : 0.72)) - best);
      const q = [x + normal[0] * f, y + normal[1] * f, z + normal[2] * f];
      if (r != null) q.push(r);
      return q;
    };
  }
  // Grip the cylinder in its own coordinate frame, so the fingers and
  // nail beds turn with the cup while its liquid stays level in the room.
  function vessel(m, coffee) {
    const pad = ([x, y, z]) => {
      const r = Math.hypot(x, z);
      // The wall tapers from 46 to 48 mm. Allow for the two glazed bands.
      const body = 46 + 0.02 * clamp(y + 41, 0, 100);
      const stripe = 47.6 - Math.min(Math.abs(y + 27), Math.abs(y + 34)) * 0.076;
      const limit = Math.max(body, stripe) + 0.46;
      const f = Math.max(1, limit / r);
      return [f * x, y, f * z];
    };
    if (coffee) {
      palm(
        m,
        [
          [142, -51, 52, 3, 2],
          [138, -48, 49, 24, 20],
          [130, -43, 46, 30, 27],
          [115, -25, 30, 34, 24],
          [108, -12, 21, 38, 20],
          [103, -8, 15, 37, 18],
          [99, -5, 13, 31, 13],
          [96, -5, 12, 12, 6],
          [96, -5, 12, 1, 1],
        ],
        [0, 1, 0],
      );
      // Index and middle fingers pass through the handle from the far side.
      for (let j = 0; j < 4; j++) {
        const y = 10 - 18 * j,
          r = 9 - j * 0.38;
        const wrap = j < 2;
        digit(
          m,
          [
            [114, y - 9, 25, r + 5],
            [104, y, 9, r + 3],
            [99 - j, y + 1, -12, r + 1.7],
            [84, y, -27, r + 1],
            [wrap ? 64 : 73, y, -24, r + 0.3],
            [wrap ? 64.6 : 65, wrap ? y - 1 : y - 4, wrap ? -10 : -19, r],
            [wrap ? 64.6 : 66, wrap ? y - 1 : y - 6, wrap ? 10 : j === 2 ? -14.35 : -11, r * 0.91],
          ],
          wrap ? [-1, 0, 0] : [-0.6, -0.13, -1],
          false,
          pad,
        );
      }
      digit(
        m,
        [
          [119, -12, 34, 17],
          [103, 5, 35, 17.8],
          [90, 19, 31, 15],
          [77, 31, 22, 12],
          [65, 38, 17, 10.6],
        ],
        [0.14, 0.71, 1],
        true,
        pad,
      );
      return;
    }
    palm(
      m,
      [
        [131, -53, 53, 1, 1],
        [124, -49, 51, 25, 24],
        [117, -43, 46, 31, 27],
        [97, -24, 29, 35, 22],
        [82, -10, 20, 38, 20],
        [72, -6, 13, 36, 19],
        [65, -6, 11, 27, 14],
        [62, -5, 10, 3, 3],
      ],
      [0, 1, 0],
    );
    for (let j = 0; j < 4; j++) {
      const y = 20 - 18 * j,
        r = 9.45 - j * 0.43;
      digit(
        m,
        [
          [86, y - 10, 22, r + 5],
          [72, y - 1, 7, r + 3.1],
          [61, y + 1, -11, r + 1.7],
          [51, y + 1, -29, r + 0.9],
          [37 + j * 2, y, -44 + j, r],
          [[18, 12, 17, 27][j], y - 2, [-53, -54, -52, -48][j], r * 0.91],
        ],
        [0.25, -0.02, -1],
        false,
        pad,
      );
    }
    digit(
      m,
      [
        [100, -17, 38, 17],
        [82, 3, 42, 18],
        [63, 16, 45, 15.5],
        [44, 24, 49, 12.6],
        [24, 26, 53, 11],
      ],
      [0.26, 0.61, 1],
      true,
      pad,
    );
  }
  function foodGrip(m, dish) {
    const { width, spoon, drink, id } = dish;
    stamp(m, 'grasp-' + id + '-' + (spoon ? 'spoon' : 'held'), (g) => {
      if (drink) return vessel(g, id === 'coffee');
      if (spoon) return utensil(g);
      const fit = padFit(dish);
      const x = width * 1000;
      const inset = id === 'bread' ? 14 : 0;
      palm(
        g,
        [
          [x + 76, -51, 53, 2, 2],
          [x + 68, -48, 51, 25, 22],
          [x + 63, -43, 46, 31, 28],
          [x + 47, -25, 30, 36, 24],
          [x + 31, -11, 20, 38, 21],
          [x + 23, -6, 17, 36, 19],
          [x + 14, -6, 14, 29, 14],
          [x + 9, -5, 14, 2, 2],
        ],
        [0, 1, 0],
      );
      // Close the four pads against the back of the item. The thumb
      // opposes from the near side and settles on the skin.
      for (let j = 0; j < 4; j++) {
        const y = 19 - 17.5 * j,
          r = 9.2 - j * 0.5;
        digit(
          g,
          [
            [x + 40, y - 12, 25, r + 5],
            [x + 27, y - 3, 11, r + 3],
            [x + 15, y + 1, -6 + inset * 0.31, r + 1.4],
            [x - 1, y - 1, -29 + inset * 0.375, r],
            [x - 19 + j * 2, y - 3, -32 + inset, r * 0.89],
          ].map(fit),
          [0.2, 0.04, -1],
          false,
          fit,
        );
      }
      digit(
        g,
        [
          [x + 48, -19, 37, 16],
          [x + 30, -2, 33, 17.5],
          [x + 13, 14, 39 - inset * 0.53, 13],
          [x - 11, 21, 33 - inset, 10.7],
        ].map(fit),
        [-0.05, 0.58, 1],
        true,
        fit,
      );
    });
  }
  // The first-person camera sees the underside of the wrist when it dips
  // towards the plate. Fold the cuff back inside itself and close it over
  // a skin cap. Only the offscreen continuation stretches with the reach.
  function forearm(m, wrist, elbow, cuffOnly = false) {
    const { Mat, sub } = S.HomeMesh;
    const [x, y, z] = sub(elbow, wrist);
    const len = Math.hypot(x, y, z);
    m.group(
      ...wrist,
      Math.atan2(x, z),
      () => {
        stamp(m, cuffOnly ? 'hem' : 'cuff', (g) => {
          g.ball(0, 0, 0, 0.031, 0.029, 0.021, skin, Mat.skin, 18);
          // Millimetres from the wrist, radius. The rolled edges sit proud
          // of the close ribbing and cast a fine shadow under each fold.
          const cuff = [
            [9, 26],
            [4, 27],
            [0.7, 29],
            [-0.5, 32],
            [-0.3, 35],
            [0.5, 36.7],
            [1.8, 38.2],
            [4, 38.9],
            [6, 38.9],
            [8, 38.4],
            [9, 38.6],
            [18, 39.4],
            [30, 41.9],
            [38, 43.4],
            [43, 44.6],
            [45, 45.1],
            [46, 44.6],
            [47, 45],
            [49.3, 46.7],
            [51, 46.9],
            [53, 46.5],
            [55, 45],
            [58, 42],
          ];
          surface(
            g,
            36,
            cuff.length - 1,
            0x225356,
            Mat.linen,
            (u, v, i, j) => {
              const a = tau * u,
                [h, r] = cuff[j];
              const radius = r + 0.58 * Math.cos(3 * a + 0.3 * v) + 0.35 * Math.cos(8 * a - v);
              return [
                radius * Math.cos(a),
                0.946 * radius * Math.sin(a),
                h + 1.7 * Math.cos(2 * a + 0.49 * v),
              ];
            },
            1,
            true,
          );
          g.patches.at(-1).ribbed = true;
          if (cuffOnly) return;
          // Short diagonal folds widen where the cloth gathers above the hem.
          const gathers = [
            [51, 41, 0],
            [53, 45, 0.1],
            [55, 47.5, 0.14],
            [58, 51, 0.35],
            [62, 54, 0.56],
            [68, 56, 0.75],
            [74, 56.1, 0.83],
            [80, 54, 0.65],
            [84, 52.7, 0.52],
            [89, 55, 0.62],
            [96, 57.1, 0.86],
            [109, 57.9, 1],
            [124, 57, 0.8],
            [148, 58.7, 0.87],
            [160, 60, 1],
            [169, 60.8, 1],
            [180, 59, 0.84],
            [185, 60, 0.74],
            [193, 62.5, 0.8],
            [208, 63, 0.43],
            [219, 63.3, 0.25],
            [230, 64, 0],
          ];
          surface(
            g,
            36,
            gathers.length - 1,
            0x327272,
            Mat.linen,
            (u, v, i, j) => {
              const [h, r, f] = gathers[j],
                a = tau * u;
              const bias = a + 0.26 * Math.sin(0.027 * h) + 0.064 * Math.sin(0.09 * h + a);
              const dr =
                1.94 * Math.sin(5 * bias + 0.5) +
                1.24 * Math.cos(9 * bias - 0.85) +
                0.96 * Math.sin(4 * a - 0.112 * h);
              const dz = 5.6 * Math.sin(2 * a + 0.016 * h) + 2.3 * Math.cos(5 * a + 0.057 * h);
              const radius = r + dr * f;
              return [radius * Math.cos(a), (1 - 0.047 * (1 - v)) * radius * Math.sin(a), h + dz * f];
            },
            1,
            true,
          );
        });
        if (!cuffOnly && len > 0.229)
          m.rod([0, 0, 0.228], [0, 0, len], 0.064, 0x327272, Mat.linen, 20, 0.071);
      },
      0,
      -Math.atan2(y, Math.hypot(x, z)),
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
  // Continue the forearm through the metacarpals for the macro lens.
  // The wrist origin lies 32 mm toward the fingers from the dial centre.
  // Rows every 10 mm give width, depth and displacement of the web.
  function wristPalm(m) {
    const sections = [
      [38, 34, 0, 0],
      [36, 32, 0, 0],
      [34.6, 30, 0, 0],
      [33.2, 28, 0, 0],
      [32.6, 26.2, 0, 0],
      [31.96, 25, 0, 0],
      [32.3, 24.4, 0, 0],
      [32.8, 24, 0, 0],
      [33.5, 23.6, 0, 0],
      [32.6, 22.9, 0, 0],
      [32.9, 22.3, -0.45, -0.2],
      [34.2, 21.8, -0.86, -1],
      [36.5, 21, -1.4, -1.5],
      [38, 20.2, -1.8, -1.34],
      [40.3, 18.8, -1.5, -0.47],
      [41, 17.4, -1, 0],
      [40.7, 16, 0, 0.37],
      [39, 14.2, 0, 0.4],
      [32, 10.3, -0.34, -1.9],
      [18, 0.24, -0.38, -3.3],
    ];
    surface(
      m,
      76,
      89,
      skin,
      S.HomeMesh.Mat.skin,
      (u, v) => {
        const x = 190 * v - 60;
        const [width, depth, offset, rise] = sample(sections, v);
        const c = Math.cos(tau * u),
          s = Math.sin(tau * u);
        const y = width * c + offset;
        const head = 1.68 * g((x - 18) / 8) * g((c - 0.62) / 0.43);
        const tendon =
          (0.55 * Math.cos((y + 1.2) * 0.347) + 0.15 * Math.cos(y * 0.68)) * g((x - 85) / 43) * g(c / 0.91);
        const vein = 0.32 * g((y - 10.3 - 3.7 * Math.sin(0.094 * x + 0.4)) / 1.9) * g((x - 45) / 24);
        const fold = 0.45 * g((x - 32 + 0.004 * y * y) / 1.34) * (s < 0 ? 1 : 0.24);
        return [-(rise + depth * s + (s > 0 ? (head + tendon + vein) * s * s : 0) - s * fold), 32 - x, y];
      },
      1,
      true,
    );
    m.patches.at(-1).region = 23;
  }
  // A relaxed hand. The four MCP heads sit on a shallow arch. Finger
  // bases turn gradually into the palm instead of ending at its edge.
  // Local coordinates in mm: dorsal, down the hand, across the knuckles.
  function relaxed(m, k, reading) {
    const { Mat } = S.HomeMesh;
    const heads = [-29.1, -9.45, 10.1, 28.35];
    const widths = [9.58, 9.78, 9.16, 8.2];
    const roots = [75, 79, 76, 70];
    if (reading) wristPalm(m);
    else {
      const sections = [
        // The round end envelops the sleeve's 30.8 mm opening even
        // as the hand pitches away from the forearm. Extend beneath
        // the knit, then flatten into the metacarpals in one surface.
        [32.4, 0.08, 0.08, 0, 0],
        [30.2, 11.64, 11.64, 0, 0],
        [25.6, 19.86, 19.86, 0, 0],
        [19.1, 26.17, 26.17, 0, 0],
        [11, 30.49, 30.49, 0, 0],
        [2, 32.25, 32.25, 0, 0],
        [-7, 32.7, 31.47, -0.05, 0],
        [-15, 33, 28.87, -0.19, -0.18],
        [-24, 35.3, 23.8, -1, -0.74],
        [-37, 38.6, 19, -1.84, -1.27],
        [-56, 40.7, 16.7, -1, -0.12],
        [-68, 41.1, 14.4, 0, 1.05],
        [-77, 39.8, 12.7, 0.1, 1.74],
        [-85, 35.5, 8.4, -0.17, 0.6],
        [-92, 27.4, 3.8, -1, -0.85],
        [-94, 20.1, 0.1, -0.82, -1],
      ];
      surface(
        m,
        48,
        44,
        skin,
        Mat.skin,
        (u, v) => {
          const [y, width, depth, z0, x0] = sample(sections, v);
          const c = Math.cos(tau * u),
            s = Math.sin(tau * u);
          const z = c * width + z0;
          const flat = s * (1 + 0.19 * c * c * clamp(-y / 35));
          const x = -y;
          let ridge = 0;
          for (const [j, head] of heads.entries()) {
            const dz = z - head * (0.63 + 0.37 * clamp((x + 5) / 80));
            ridge += 0.78 * g(dz / 2.64) * g((x - 47) / 33) + 2.67 * g(dz / 6.22) * g((x - roots[j]) / 8.51);
          }
          // A shallow vein over the extensor tendons, a fold at the
          // ulnar styloid and the raised hypothenar pad on the palm.
          const vein = 0.53 * g((z - 8.1 - 3.8 * Math.sin(0.092 * x + 0.52)) / 1.78) * g((x - 40) / 24);
          const wrist = 1.26 * g((x - 6) / 8) * g((c - 0.72) / 0.37);
          const pad = 2.18 * g((z - 22) / 16) * g((x - 39) / 30) + 1.6 * g((x - 71 - 0.21 * z) / 11);
          const d = x0 + flat * depth + s * s * (s > 0 ? ridge + vein + wrist : -pad);
          return [k * d, y + 5.48 * Math.pow(Math.abs(c), 3) * g((x - 81) / 26), z];
        },
        -k,
        true,
      );
      m.patches.at(-1).region = 20;
    }
    // One continuous thenar mound, opposed thumb and thumbnail.
    digit(
      m,
      [
        [-3 * k, -25, -13, 15.45],
        [-10 * k, -42, -24, 18.58],
        [-13.86 * k, -61, -39, 13.1],
        [-19.3 * k, -78, -48, 10.7],
        [-29.75 * k, -97, -48.7, 9.24],
      ],
      [0.43 * k, 0, -0.91],
      true,
      null,
      false,
      'rest',
    );
    for (let j = 0; j < 4; j++) {
      const r = widths[j],
        z = heads[j],
        h = roots[j];
      const mid = [37, 40, 38, 32][j],
        end = [59, 65, 60, 50][j],
        tip = [75, 81, 76, 62][j];
      const curl = 1 + 0.19 * j;
      const path = [
        [k * 1.4, -h + 21, z * 0.84, r * 1.17],
        [k * [3.9, 5.2, 4.6, 2.2][j], -h, z, r * 1.15],
        [k * (1.03 - 0.65 * j), -h - mid, z * 1.023, r],
        [-k * 5.6 * curl, -h - end, z * 1.047, r * 0.878],
        [-k * 11.76 * curl, -h - tip, z * 1.063, r * 0.794],
      ];
      const start = m.patches.length;
      digit(m, path, [k, 0, 0], false, null, false, 'rest');
      const flex = { j, hinges: path.slice(1, 4).map(([x, y]) => [x * 0.001, y * 0.001]) };
      for (const p of m.patches.slice(start)) p.flex = flex;
    }
  }

  // Secondary finger flexion follows arm swing. Chain the rotations
  // about the MCP, PIP and DIP axes. Blend only in a narrow band of
  // skin over a joint. The curved nail and free edge move as one unit.
  function fingerMotion(k, amount) {
    if (!amount) return null;
    const rig = [];
    return (patch) => {
      const { flex, points } = patch;
      if (!flex) return points;
      const { hinges, j } = flex;
      const target = new Float32Array(points);
      if (!rig[j]) {
        let a = 1,
          b = 0,
          dx = 0,
          dy = 0;
        const bend = k * amount * (0.86 + 0.136 * j);
        rig[j] = hinges.map(([x, y], i) => {
          const t = bend * [0.087, 0.171, 0.112][i];
          const u = Math.cos(t),
            v = Math.sin(t);
          const c = a * u - b * v,
            s = a * v + b * u;
          dx += (a - c) * x + (b - s) * y;
          dy += (a - c) * y - (b - s) * x;
          a = c;
          b = s;
          return [a, b, dx, dy];
        });
      }
      const joints = rig[j];
      for (let i = 0; i < points.length; i += 6) {
        const x = points[i],
          y = points[i + 1];
        const n =
          patch.m === S.HomeMesh.Mat.nail
            ? 2
            : y < hinges[2][1] + 0.005
              ? 2
              : y < hinges[1][1] + 0.006
                ? 1
                : 0;
        const [c, s, tx, ty] = joints[n];
        const [a, b, dx, dy] = n ? joints[n - 1] : [1, 0, 0, 0];
        const t =
          patch.m === S.HomeMesh.Mat.nail
            ? 1
            : clamp(0.5 + (hinges[n][1] - y) / (n === 0 ? 0.017 : n === 1 ? 0.012 : 0.01));
        const w = t * t * (3 - 2 * t),
          cos = a + (c - a) * w,
          sin = b + (s - b) * w;
        target[i] = cos * x + sin * y + dx + (tx - dx) * w;
        target[i + 1] = cos * y - sin * x + dy + (ty - dy) * w;
        const adjust = 1 / Math.hypot(cos, sin);
        target[i + 3] = (cos * points[i + 3] + sin * points[i + 4]) * adjust;
        target[i + 4] = (cos * points[i + 4] - sin * points[i + 3]) * adjust;
      }
      return target;
    };
  }
  // Two per-side entries keep adjacent 3D comparisons independent. Reuse
  // only an identical support surface and identical posed fingertip data.
  const contactCache = [[], []];
  function matchContact(last, parts, origin) {
    if (last.origin.some((v, i) => origin[i] !== v) || last.buffers.length !== parts.length) return false;
    for (let n = 0; n < parts.length; n++) {
      const a = parts[n].points,
        b = last.buffers[n];
      if (a.length !== b.length) return false;
      for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) return false;
    }
    return true;
  }
  function fitAngle(parts, origin, slot) {
    const bank = contactCache[slot];
    const hit = bank.find((row) => matchContact(row, parts, origin));
    if (hit) return hit.angle;
    const angle = projectAngle(parts, ...origin);
    const record = bank.length === 2 ? bank.pop() : { buffers: [] };
    record.origin = origin;
    record.angle = angle;
    record.buffers.length = parts.length;
    for (const [i, { points }] of parts.entries()) {
      if (record.buffers[i]?.length !== points.length) record.buffers[i] = new Float32Array(points.length);
      record.buffers[i].set(points);
    }
    bank.unshift(record);
    return angle;
  }
  function projectAngle([thigh, ...digits], ox, oy, oz, ax, az) {
    // A 40 cm square centred on the wrist. Only upward-facing cloth
    // near the hand can support a fingertip.
    const bins = new Array(256);
    const { points: p, nx, ny } = thigh;
    const ix = (v) => Math.floor(8 + (v - ox) * 40),
      iz = (v) => Math.floor(8 + (v - oz) * 40);
    function index(i, j, k) {
      if (Math.max(p[i + 4], p[j + 4], p[k + 4]) <= 0) return;
      const x = p[i],
        y = p[i + 1],
        z = p[i + 2];
      if (y < oy - 0.2 || y > oy + 0.04) return;
      const bx = p[j] - x,
        bz = p[j + 2] - z,
        cx = p[k] - x,
        cz = p[k + 2] - z;
      const d = bx * cz - bz * cx;
      if (Math.abs(d) < 1e-11) return;
      const left = Math.max(0, ix(Math.min(x, p[j], p[k]))),
        right = Math.min(15, ix(Math.max(x, p[j], p[k])));
      const near = Math.max(0, iz(Math.min(z, p[j + 2], p[k + 2]))),
        far = Math.min(15, iz(Math.max(z, p[j + 2], p[k + 2])));
      if (left > right || near > far) return;
      const tri = {
        x,
        y,
        z,
        a: cz / d,
        b: -cx / d,
        c: -bz / d,
        d: bx / d,
        hy: p[j + 1] - y,
        vy: p[k + 1] - y,
      };
      for (let u = left; u <= right; u++)
        for (let v = near; v <= far; v++) (bins[16 * v + u] ??= []).push(tri);
    }
    const stride = (nx + 1) * 6;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * stride + i * 6;
        index(k, k + 6, k + stride);
        index(k + 6, k + stride + 6, k + stride);
      }
    const clearance = 0.0011;
    let angle = 0;
    // Two local projections suffice at the small angles allowed here.
    // At the wrist the lever is too short to adjust with pitch alone.
    for (let pass = 0; pass < 2; pass++) {
      const c = Math.cos(angle),
        s = Math.sin(angle);
      let required = -Infinity;
      for (const { points: q, nx, ny } of digits) {
        // The 12 x 18 pad samples are shared by both mesh levels. A
        // change of resolution must not shift the hand or its shadow.
        const step = nx === 24 ? 2 : 1;
        for (let row = 0; row <= ny; row += step)
          for (let col = 0; col <= nx; col += step) {
            const i = 6 * (row * (nx + 1) + col);
            if (q[i + 4] > 0.07 || q[i + 1] > oy - 0.015) continue;
            const fwd = (q[i] - ox) * az - (q[i + 2] - oz) * ax;
            const dy = q[i + 1] - oy,
              dist = c * fwd - s * dy;
            if (dist < 0.068) continue;
            const x = q[i] + az * (dist - fwd),
              z = q[i + 2] - ax * (dist - fwd);
            const u = ix(x),
              v = iz(z);
            if (u < 0 || u > 15 || v < 0 || v > 15) continue;
            const cell = bins[16 * v + u];
            if (!cell) continue;
            const y = oy + s * fwd + c * dy;
            for (const face of cell) {
              const a = x - face.x,
                b = z - face.z;
              const h = a * face.a + b * face.b,
                w = a * face.c + b * face.d;
              if (h < 0 || w < 0 || h + w > 1) continue;
              const height = face.y + h * face.hy + w * face.vy;
              required = Math.max(required, (height + clearance - y) / dist);
            }
          }
      }
      if (!Number.isFinite(required)) return 0;
      angle = clamp(angle + required, -0.06, 0.085);
      if (Math.abs(required) < 0.004) break;
    }
    return angle;
  }
  // Fit a relaxed hand to this frame's trousers. Work after posing
  // both surfaces so that folds, rotation and mesh resolution agree.
  // The wrist stays fixed. One small rotation moves every finger, nail
  // and shadow tip rigidly, without stretching the lower arm.
  function supportHand(m, from, thigh, wrist, yaw, fold, shadow, slot) {
    if (!(fold > 0.68)) return;
    const [ox, oy, oz] = m.world(wrist);
    const [x, , z] = m.world([wrist[0] + Math.cos(yaw), wrist[1], wrist[2] - Math.sin(yaw)]);
    const ax = x - ox,
      az = z - oz;
    const hand = m.patches.slice(from);
    const parts = [thigh, ...hand.filter((q) => q.region === 21)];
    const t = clamp((fold - 0.68) / 0.32),
      weight = t * t * (3 - 2 * t);
    const angle = fitAngle(parts, [ox, oy, oz, ax, az], slot) * weight;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const xx = 1 + (c - 1) * az * az,
      yy = c,
      zz = 1 + (c - 1) * ax * ax;
    const xy = -s * az,
      xz = (1 - c) * ax * az,
      yz = -s * ax;
    const tx = ox - xx * ox - xy * oy - xz * oz;
    const ty = oy + xy * ox - yy * oy - yz * oz;
    const tz = oz - xz * ox + yz * oy - zz * oz;
    function pose(q, i) {
      const x = q[i],
        y = q[i + 1],
        z = q[i + 2];
      q[i] = xx * x + xy * y + xz * z + tx;
      q[i + 1] = -xy * x + yy * y + yz * z + ty;
      q[i + 2] = xz * x - yz * y + zz * z + tz;
    }
    for (const { points: q } of hand)
      for (let i = 0; i < q.length; i += 6) {
        pose(q, i);
        const x = q[i + 3],
          y = q[i + 4],
          z = q[i + 5];
        q[i + 3] = xx * x + xy * y + xz * z;
        q[i + 4] = -xy * x + yy * y + yz * z;
        q[i + 5] = xz * x - yz * y + zz * z;
      }
    if (shadow) pose(shadow, 8 * (4 + slot) + 4);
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
  // Opposed thumb and four independently curled fingers around the
  // 28 mm vertical pull. Coordinates here are relative to the cylinder.
  // The wrist is the local origin in the pose returned by HomeReach.
  function powerGrip(m, k, amount) {
    const T = S.HomeMesh.Mat;
    const ease = (a, b) => a + (b - a) * amount;
    const tangent = ([x, y, z]) => {
      const r = Math.hypot(x, z);
      const d = (14.34 + Math.log1p(Math.exp(2 * (r - 14.34))) / 2) / r;
      return [x * d, y, z * d];
    };
    const tube = (curve, n = 12, count = 15) =>
      sweep(
        m,
        curve.map(([x, ...p]) => [k * x, ...p]),
        [0, 1, 0],
        skin,
        T.skin,
        n,
        count,
        tangent,
      );
    const w = S.HomeReach.wrist;
    tube(
      [
        [32, 0, 112, 24, 18],
        [w[0] * 1000, 0, w[2] * 1000, 28, 21],
        [31, 1, 77, 35, 22],
        [31, 2, 52, 41, 20],
        [31, 0, 31, 43, 18],
        [30, -1, 15, 40, 16],
        [28, -2, 5, 34, 13],
        [28, -2, 2, 25, 1],
      ],
      18,
      18,
    );
    tube(
      [
        [30, 11, 77, 17, 14],
        [20, 19, 60, 22, 18],
        [10, 26, 49, 17, 15],
        [ease(6, -4), ease(36, 31), 37, 13.5, 13],
        [ease(5, -17), ease(45, 33), ease(23, 26), 11, 12],
        [ease(9, -24), ease(49, 34), ease(8, 15), 10, 10.5],
        [ease(12, -27), ease(52, 33), ease(1, 7), 8.8, 9.4],
        [ease(14, -28), ease(54, 33), ease(-4, 3), 5, 7],
        [ease(16, -28), ease(55, 33), ease(-6, 1), 0.15, 0.2],
      ],
      14,
      20,
    );
    // Rotate linked phalanges. The little finger closes a little earlier.
    for (let j = 0; j < 4; j++) {
      const size = [1, 1.03, 0.957, 0.864][j];
      const radius = [10.1, 10.25, 9.8, 8.8][j];
      const y = [29, 9, -10, -28][j];
      const spread = (1.5 - j) * (1 - amount) * 1.9;
      const f = amount * (1 + 0.13 * j * (1 - amount));
      let x = 29.8,
        z = 11 + (j === 3 ? 4 : 0);
      const path = [
        [31, y, 25, radius + 1, radius + 3],
        [x, y, z, radius + 1, radius + 2],
      ];
      const link = (distance, a, part, r) => {
        x -= size * distance * Math.sin(a);
        z -= size * distance * Math.cos(a);
        path.push([x, y + part * spread, z, radius * r, radius * (r + 0.04)]);
      };
      const first = 0.089 + 0.143 * f,
        second = first + 0.3 + 0.678 * f,
        tip = second + 0.26 + 0.82 * f;
      link(12, first, 0.15, 1);
      link(14, first, 0.36, 1.04);
      link(4, first, 0.4, 0.977);
      link(4, second, 0.44, 0.95);
      link(13, second, 0.61, 0.896);
      link(5, second, 0.67, 0.93);
      link(5, tip, 0.77, 0.858);
      link(9, tip, 0.95, 0.804);
      link(4, tip, 1, 0.63);
      link(3, tip, 1.04, 0.025);
      tube(path, 12, 23);
      const nailX = x + 8 * size * Math.sin(tip) + radius * 0.806 * Math.cos(tip);
      const nailZ = z + 8 * size * Math.cos(tip) - radius * 0.806 * Math.sin(tip);
      m.group(k * nailX * 0.001, (y + spread) * 0.001, nailZ * 0.001, tip * k, () =>
        m.ball(0, 0, 0, 0.00165, 0.00554 * size, 0.0063 * size, 0xd89472, T.nail, 10),
      );
    }
  }
  function pull(m, k, arm) {
    const index = Math.round(arm.close * 36);
    const [x, y, z] = S.HomeReach.wrist;
    m.group(
      ...arm.wrist,
      arm.turn,
      () => {
        m.group(-x * k, -y, -z, 0, () => stamp(m, 'pull' + k + '/' + index, (s) => powerGrip(s, k, index / 36)));
      },
      0,
      arm.pitch,
    );
  }
  // The same 23.5 mm woven strap, 45.8 mm case and 39 mm dial as the
  // raised watch. This compact version travels with the lower arm. Local
  // +x is towards the fingers, +z follows forearm pronation.
  function dailyWatch(m, small) {
    const { Mat: T, unit, sub } = S.HomeMesh;
    const around = small ? 18 : 36;
    // Continue the skin inside the knit cuff. Keep the millimetre
    // coordinates of the zoomed wrist so its contact shade follows.
    const wrist = [
      [-56, 38.1, 35.4],
      [-32, 35.6, 31.8],
      [-16, 33.2, 26.6],
      [0, 32.2, 25.2],
      [14, 32.2, 24.9],
      [27, 29.1, 25.6],
    ];
    m.patch(around, wrist.length - 1, 204, 83, skin, T.skin, (u, v, i, j) => {
      const [x, w, h] = wrist[j],
        a = tau * u,
        c = Math.cos(a),
        s = Math.sin(a);
      const [dx, dw, dh] = sub(wrist[Math.min(wrist.length - 1, j + 1)], wrist[Math.max(0, j - 1)]);
      return [[x, w * c, h * s], unit([-(dw * c * c + dh * s * s) / dx, c, (w / h) * s])];
    });
    const arm = m.patches.at(-1);
    arm.region = 23;
    arm.weft = wrist.map(([x]) => (x + 60) / 190);
    const edge = [
      [-11, 0.02],
      [-11.72, 2.32],
      [-10.72, 3.45],
      [0, 3.61],
      [10.7, 3.45],
      [11.72, 2.32],
      [11, 0.02],
    ];
    m.patch(around, edge.length - 1, 198, 51, 0x263b40, T.linen, (u, v, i, j) => {
      const [x, r] = edge[j],
        c = Math.cos(u * tau),
        s = Math.sin(u * tau);
      const [dx, dr] = sub(edge[Math.min(j + 1, edge.length - 1)], edge[Math.max(0, j - 1)]);
      return [
        [x, s * (33 - 0.037 * x + r), c * (25.7 - 0.083 * x + r)],
        unit([-dr + 0.055 * dx, 0.8 * dx * s, dx * c]),
      ];
    });
    m.patches.at(-1).region = 12;
    const steps = small ? 24 : 44;
    // Spring bars tuck beneath the woven loop. Keep these small fittings
    // for a static close-up. During a meal the plate hand takes priority.
    if (!small) {
      for (const side of [-1, 1]) {
        m.rod([-12.5, side * 23.2, 22.3], [12.5, side * 23.2, 22.3], 2.16, 0x627378, T.metal, 12);
        for (const k of [-1, 1]) {
          m.rod(
            [k * 12.56, side * 14.6, 31.35],
            [k * 12.56, side * 23.27, 22.2],
            3.21,
            0x535e62,
            T.metal,
            12,
            2.46,
          );
          m.rod([k * 14.85, side * 23.25, 22.2], [k * 15.26, side * 23.25, 22.2], 1.31, 0x16232c, T.metal, 8);
        }
      }
    }
    m.group(
      0,
      0,
      0,
      0,
      () => {
        m.lathe(
          0,
          0,
          0,
          [
            [0, 25],
            [20.6, 25.9],
            [22.5, 28.2],
            [22.7, 34.1],
          ],
          0x242d32,
          T.metal,
          steps,
        );
        m.lathe(
          0,
          0,
          0,
          [
            [22.7, 34.1],
            [22.9, 36.7],
            [22.1, 39.2],
            [21.26, 39.93],
          ],
          0x778389,
          T.metal,
          steps,
        );
        m.lathe(
          0,
          0,
          0,
          [
            [21.26, 39.93],
            [19.5, 39.8],
          ],
          0x121e27,
          T.paint,
          steps,
        );
      },
      0,
      Math.PI / 2,
    );
    m.group(
      0,
      0,
      0,
      0,
      () => {
        m.lathe(
          0,
          0,
          33,
          [
            [3, 21.7],
            [3.36, 23.6],
            [2.85, 24.4],
          ],
          0x606e75,
          T.metal,
          small ? 10 : 18,
        );
        m.lathe(
          0,
          0,
          33,
          [
            [2.85, 24.4],
            [0, 24.4],
          ],
          0xff742d,
          T.paint,
          small ? 10 : 18,
        );
      },
      -Math.PI / 2,
    );
    m.patch(steps, 1, 123, 19.52, 0x10292d, T.display, (u, v) => {
      return [
        [19.52 * v * Math.cos(tau * u), -19.52 * v * Math.sin(tau * u), 39.8],
        [0, 0, 1],
      ];
    });
    m.patches.at(-1).standby = true;
  }
  function wear(m, elbow, wrist, roll, small) {
    const { unit, sub, cross } = S.HomeMesh;
    const lower = unit(sub(wrist, elbow));
    const a = roll * Math.PI * 0.5;
    const y = unit(cross([-Math.cos(a), Math.sin(a), 0], lower));
    const axes = [lower, y, cross(lower, y)];
    const parts = template('dailyWatch' + small, (s) => dailyWatch(s, small));
    m.align(wrist, axes, () => m.group(-0.032, 0, 0, 0, () => m.instance(parts, true, false, 0.001)));
  }
  function hand(m, wrist, k, mode = 'free', swing = 0, distant = false) {
    const bar = mode === 'bar',
      wash = mode === 'wash';
    const place = () => {
      if (bar || wash) return stamp(m, 'hand' + k + mode, (s) => fingers(s, k, bar, wash));
      const amount =
        mode === 'free'
          ? 0.47 + 0.4 * clamp(swing, -1, 1)
          : mode === 'transfer'
            ? 0.47 * (1 - clamp(swing))
            : 0;
      stamp(m, 'relaxed' + k, (s) => relaxed(s, k, false), distant, fingerMotion(k, amount));
    };
    if (mode === 'wrist') return stamp(m, 'watchHand', (s) => relaxed(s, -1, true));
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
      const seated = mode === 'transfer' ? swing : Number(mode === 'seat'),
        desk = mode === 'desk';
      const pitch = desk ? 1.27 : seated ? 0.108 + 1.237 * seated : 0.108 - 0.25 * swing;
      const roll = desk ? 1.448 : 0.033 + 1.504 * seated;
      m.group(...wrist, k * (desk ? 0.305 : 0.393 * seated), () => m.group(0, 0, 0, 0, place, 0, pitch), roll * k);
    }
  }
  const g = (x) => Math.exp(-x * x);
  // Horizontal rings from chin to crown. More sampling near the eyes, nose
  // and lips gives one continuous skin surface even in profile.
  const skull = [
    [-108.8, 0.03, 77.03, -76.97],
    [-106.8, 16, 87.4, -52],
    [-101.8, 28.7, 92.6, -19],
    [-94, 41.9, 94, 13],
    [-83, 54.2, 92.7, 36],
    [-74, 60.9, 92.3, 50],
    [-68, 63, 94.1, 57],
    [-59, 65.5, 96, 67],
    [-48, 68.7, 95, 76],
    [-41, 71, 94.6, 80],
    [-34, 73, 94, 84],
    [-28, 74.6, 93, 87],
    [-22, 75.8, 91.9, 89],
    [-15, 76.8, 91.6, 92],
    [-7, 76.85, 92, 95],
    [1, 76.1, 92.5, 98],
    [12, 75.8, 95, 102],
    [22, 76.4, 96, 103],
    [36, 77.9, 94, 103.5],
    [55, 76, 88.5, 101],
    [76, 69, 76, 91],
    [98, 54, 50, 72],
    [114, 33, 28, 45],
    [122, 1, -5, 7],
  ];
  // All binary searches use the same dyadic samples of the profile.
  // Cache only their heights and evaluate the other coordinates once.
  const ringSteps = 14;
  const ringY = new Float64Array(1 << ringSteps);
  function ringAt(y) {
    let lo = 0,
      hi = 1;
    for (let i = 0; i < ringSteps; i++) {
      const mid = (lo + hi) * 0.5;
      const h = (ringY[mid * ringY.length] ||= sample(skull, mid)[0]);
      if (h < y) lo = mid;
      else hi = mid;
    }
    return sample(skull, (lo + hi) * 0.5);
  }
  // Surface relief in millimetres. Broad planes of the cheek and orbit
  // run under the smaller folds of the lids, alae and corners of the lips.
  function features(signed, y) {
    const x = Math.abs(signed);
    const offset = 0.66 * Math.sin(0.052 * signed);
    // Continuous dorsum, bulb and soft-tissue triangles under the alae.
    const axis = Math.abs(signed - 0.63 * g((y + 27) / 19));
    const bridge =
      (12.71 * g((y + 16.3) / 20.6) + 5.3 * g((y + 23) / 27.2)) * g(axis / (7.99 + 1.35 * g((y - 1) / 10)));
    const tip = 13.49 * g(axis / 10.12) * g((y + 30.9 + 0.9 * offset) / 8.66);
    const wing = 10.07 * g((x - 12.69) / 5.44) * g((y + 33.93 - 0.51 * offset) / 5.47);
    const crease = 2.1 * g((x - 18.6 + 0.24 * (y + 34)) / 2.82) * g((y + 34) / 7.5);
    const nostril = 3.42 * g((x - 9.36) / 3.81) * g((y + 37.75 - 0.27 * (x - 9.36)) / 1.93);
    const septum = 5.04 * g(axis / 3.82) * g((y + 38.3) / 4.97);
    const philtrum = 1.03 * g((x - 4.24 + 0.148 * (y + 47)) / 2.67) * g((y + 47) / 9.31);
    const cheek =
      6.44 * g((x - 43 - 0.22 * (y + 23)) / 24.6) * g((y + 24.7 + offset - 0.22 * (x - 44)) / 18.4);
    const socket = 7.79 * g((x - 29.5) / 20.8) * g((y + 0.88 - offset) / 12.5);
    const brow = 6.09 * g((x - 29) / 24.7) * g((y - 13.5 - offset - 0.14 * (x - 29)) / 8.18);
    // The soft pad below the orbit sits under the lid and the cheek.
    const pad = 2.36 * g((x - 34.7) / 10.62) * g((y + 5.15 - offset) / 7.91);
    const orbit = 1.54 * g((x - 33) / 16.5) * g((y + 10.21 + offset) / 3.61);
    const trough = 1.14 * g((x - 23) / 16.5) * g((y + 13 + 0.32 * (x - 27) - offset) / 3.64);
    const temple = 3.03 * g((x - 64) / 10.4) * g((y - 3.1) / 20);
    const chin = 3.17 * g(x / 24.6) * g((y + 89) / 13.3);
    const jaw = 4.55 * g((x - 40.4) / 18.2) * g((y + 60.7) / 17.5);
    const masseter = 2.75 * g((x - 57) / 13.8) * g((y + 65) / 18);
    const line = 22.6 - 0.32 * (y + 50) - 0.005 * (y + 50) ** 2 + offset;
    const smile = 1.21 * g((x - line) / 3.29) * g((y + 48) / 13.9);
    const muzzle = 2.91 * g((x - 8) / 15.3) * g((y + 55) / 15.6);
    const lip = 1.96 * g(x / 18.1) * g((y + 69) / 5.31);
    const corner = 1.38 * g((x - 25) / 4.3) * g((y + 61.4 - offset) / 4.53);
    const chinFold = 1.16 * g(x / 16) * g((y + 77.2) / 4.77);
    return (
      bridge +
      tip +
      wing +
      septum -
      nostril -
      crease +
      philtrum +
      cheek -
      socket +
      brow +
      pad +
      orbit -
      trough -
      temple +
      chin -
      jaw +
      masseter -
      smile +
      muzzle +
      lip -
      corner -
      chinFold
    );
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
    const detail = 4;
    const profile = Array.from({ length: rows * detail + 1 }, (_, j) => sample(skull, j / (rows * detail)));
    surface(
      m,
      120,
      rows * detail,
      skin,
      S.HomeMesh.Mat.face,
      (u, v, i, j) => {
        const t = (u - 0.5) * tau,
          theta = t - 0.681 * Math.sin(t);
        const r = profile[j];
        // A small recess under the concha keeps the temple behind
        // the canal even while the helix and the cheek meet at the root.
        const recess = 5.74 * g((r[0] + 12.3) / 14.6) * g((Math.cos(theta) - 0.018) / 0.129);
        const x = (r[1] - recess) * Math.sin(theta);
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
  // The eyelid wraps the globe. A blink moves the upper margin farther
  // than the lower one. Keep the iris chart tied to the open eye.
  function eye(m, k, close, down) {
    const asleep = close === 1;
    const T = S.HomeMesh.Mat;
    const taper = (u) => Math.sqrt(0.0006 + 4 * u * (1 - u));
    const shape = (u) => Math.pow(Math.max(0.001, Math.sin(u * Math.PI)), 0.73);
    const lid = (u, v) => {
      const arch = shape(u);
      const y =
        -2.35 +
        u * 1.69 +
        0.26 * k +
        arch *
          ((1 - close) * (v * 8.45 - 3.76 - down * (1.19 + 2.89 * v)) - close * 1.55 + 1.61 * (0.41 - u));
      // The face recedes towards the temple. Solve depth in the head
      // frame so each margin tracks the same convex globe during a blink.
      const x = (u - 0.5) * 27.84;
      const h = y + 1.505 - 0.26 * k;
      const r2 = x * x + h * h;
      const globe = 75.91 + Math.sqrt(Math.max(9, 149 - r2)) + 0.97 * g(r2 / 33.8);
      const delta = globe + frontZ(k * (31.3 + x), y);
      const fade = clamp((1 - u) * 5);
      const blend = fade * fade * (3 - 2 * fade) * Math.min(1, 13 * u);
      const surface = 0.15 + 0.17 * taper(u) + 0.5 * blend * (delta + Math.sqrt(delta * delta + 0.42));
      return [17.38 + 27.84 * u, y, surface];
    };
    if (!asleep) {
      ribbon(m, k, 27, 9, 0x808080, lid, T.iris);
      const globe = m.patches.at(-1);
      globe.eye = k;
      if (close || down) {
        // Keep the iris diameter constant as the upper lid follows a
        // downward glance. The lower margin moves a smaller distance.
        globe.margin = [
          (2.21 * close - 1.19 * down * (1 - close)) / 8.45,
          (1 - close) * (1 - (2.89 * down) / 8.45),
        ];
      }
    }
    // Roll the upper lid over the top of the globe and into the brow.
    ribbon(m, k, 36, 13, skin, (u, v) => {
      const [x, y, d] = lid(u, 1);
      return [
        x + v * v * (u - 0.5) * 6.7,
        y + v * (0.19 + 3.16 * taper(u) + (4.98 + 4.85 * close + 3.73 * down * (1 - close)) * shape(u)),
        d * (1 - v) ** 2 * (1 + 2 * v) +
          0.24 * (1 - v) * taper(u) -
          0.061 * v +
          shape(u) * 2.22 * Math.sin(v * Math.PI) * (1 - v),
      ];
    });
    m.patches.at(-1).region = 4;
    // Keep the lower lid in place when the lashes meet.
    ribbon(m, k, 36, 12, skin, (u, v) => {
      const [x, y, d] = lid(u, 0);
      return [
        x + (1 - v) ** 2 * (u - 0.5) * 9,
        y - (1 - v) * (0.19 + 3.17 * taper(u) + 5.28 * shape(u)),
        -0.042 * (1 - v) +
          (d + 0.19 * taper(u)) * v ** 3 * (4 - 3 * v) +
          1.44 * v * v * Math.sin(v * Math.PI) * shape(u),
      ];
    });
    m.patches.at(-1).region = 5;
    if (!asleep) {
      // The moist line just inside the lower eyelid.
      ribbon(m, k, 24, 2, 0xb26d56, (u, v) => {
        const [x, y, d] = lid(u, 0);
        return [x, y + (v - 0.33) * (0.08 + 0.31 * shape(u)), d + 0.42 * taper(u)];
      });
      m.patches.at(-1).region = 9;
      // Lacrimal caruncle, confined to the medial canthus.
      ribbon(m, k, 11, 5, 0xb76d62, (u, v) => {
        const a = Math.sqrt(Math.max(0.001, 1 - (2 * u - 1) ** 2));
        const [x, y, d] = lid(0.011 + 0.092 * u, 0.454 + (v - 0.5) * a * 0.698);
        return [x, y, d + 0.128 + 0.376 * a * Math.sin(v * Math.PI)];
      });
    }
    ribbon(m, k, 36, 3, 0x64352c, (u, v) => {
      const [x, y, d] = lid(u, 1);
      return [x, y + (v - 0.32) * (0.16 + (0.41 + 0.86 * u) * shape(u)), d + 0.63 * taper(u)];
    });
    // Follow the arch of the lashes through the blink. On the way
    // down they rotate with the lid, approaching the finer lower row.
    for (const upper of [true, false]) {
      const count = upper ? 48 : 24;
      for (let i = 0; i < count; i++) {
        const a = 0.119 + (0.849 * (i + 0.16)) / count + 0.008 * Math.sin(i * 4.38 + k);
        const root = lid(a, upper ? 1 : 0);
        const length = (0.73 + 0.43 * a + 0.268 * Math.sin(i * 1.82 + k)) * (0.53 + 0.47 * shape(a));
        const lean = 0.38 + 2.28 * (a - 0.32) + 0.42 * Math.sin(i * 5.26);
        const roll = upper ? 1 - close * 0.87 - 0.27 * down * (1 - close) : 1;
        const thickness = upper ? 0.213 : 0.128;
        ribbon(m, k, 1, 4, upper ? 0x48271e : 0x784135, (u, v) => {
          const [x, y, d] = root;
          const drag = v * length;
          const f = thickness * (u - 0.5) * (1 - 0.935 * v);
          const curl = upper ? (2.13 * v - 0.35) * roll - 1.67 * (1 - roll) : -0.88 - 0.87 * v;
          return [
            x + drag * lean + f,
            y + (upper ? 0.247 : -0.317) + curl * drag - f * lean,
            d + (upper ? 0.61 : 0.315) + drag * (upper ? 3.46 : 2.07),
          ];
        });
        m.patches.at(-1).region = upper ? 10 : 11;
        m.patches.at(-1).portrait = !upper || i % 4 !== 0;
      }
    }
  }
  function mouth(m, parted) {
    const lip = (u) => {
      const a = 2 * u - 1,
        env = 1 - a * a;
      return [25.8 * a, -60.75 - 0.61 * a * a - 0.81 * g(a / 0.22) - 0.42 * Math.sin(4.9 * a + 0.6), env];
    };
    for (const k of [-1, 1]) {
      ribbon(m, 1, 40, 8, k < 0 ? 0xc67a65 : 0xb56858, (u, v) => {
        const [x, y, e] = lip(u);
        const height = k < 0 ? 8.49 : 5.83 + 1.77 * g((Math.abs(x) - 5.21) / 3.48);
        const t = k < 0 ? 1 - v : v;
        return [
          x,
          y + k * e * (t * height + parted * (k < 0 ? 7.9 : 3.25)),
          0.61 + e * ((1 - t) * 3.22 + (k < 0 ? 2.88 : 2.37) * Math.sin(t * Math.PI)) - 0.38 * t,
        ];
      });
      m.patches.at(-1).region = k < 0 ? 2 : 3;
    }
    ribbon(m, 1, 40, 6, parted ? 0x4b211b : 0x663529, (u, v) => {
      const [x, y, e] = lip(u);
      return [
        x,
        y + ((1.03 + 11.77 * parted) * (v - 0.5) - 2.35 * parted) * Math.max(0.001, e),
        0.99 + (3.2 - 2.6 * parted) * e,
      ];
    });
    m.patches.at(-1).region = 7;
  }
  // Elliptical sections close behind the pinna. Model the helix, branched
  // antihelix, tragus, antitragus and concha on a single continuous sheet.
  // Z points toward the back of the head. The auricle flares posteriorly.
  function ear(m, k) {
    surface(
      m,
      72,
      52,
      0xc8805f,
      S.HomeMesh.Mat.skin,
      (u, v) => {
        const angle = u * tau;
        const phi = (v - 0.5) * (Math.PI - 0.003);
        const lateral = Math.sin(phi);
        const r = Math.cos(phi);
        const h = r * Math.sin(angle),
          a = r * Math.cos(angle);
        const bump = (z, y, w, b) => g((a - z) / w) * g((h - y) / b);
        const lobe = bump(-0.16, -0.757, 0.591, 0.29);
        const attach = clamp(0.86 - 1.35 * h) * clamp(0.19 - 2.05 * a);
        // Roll the rim inward at the root, then separate it from the
        // inner fold with the scapha, a long shallow trough.
        const rim = 6.01 * g((r - 0.854) / 0.116) * (1 - 0.81 * attach) * (1 - 0.65 * lobe);
        const hollow = 1.93 * g((r - 0.674) / 0.105) * (1 - attach);
        const ridge = 4.72 * bump(0.347 + 0.39 * h - 0.87 * h * h, 0.091, 0.156, 0.568);
        const fork = 3.71 * bump(0.256 - 1.54 * (h - 0.108), 0.358, 0.193, 0.242);
        const crus = 4.28 * bump(-0.369, 0.187 - 0.251 * (a + 0.44), 0.366, 0.074);
        const bowl = 3.88 * bump(-0.021, 0.019, 0.418, 0.427) + 2.61 * bump(-0.266, -0.061, 0.17, 0.144);
        const tragus = 7.06 * bump(-0.538, -0.059, 0.192, 0.145);
        const anti = 4.25 * bump(0.059, -0.347, 0.167, 0.108);
        const roll = clamp(lateral * 4.1);
        const relief = rim - hollow + ridge + fork + crus - bowl + tragus + anti;
        const y = -9.47 + h * (30.7 + 0.42 * k) + 0.51 * k - 0.81 * a;
        const z = 3.84 + (15.42 + 3.07 * h) * a + 6.68 * h - 2.86 * lobe;
        const x =
          78.26 +
          a * 7.38 -
          3.08 * h * h +
          lateral * (4.32 + 2.97 * lobe) +
          2.32 * lobe +
          roll * relief -
          2.34 * attach;
        return [k * x, y, z];
      },
      -k,
      true,
    );
    m.patches.at(-1).region = 8;
    m.patches.at(-1).sampleStep = 3;
  }
  function scalp(m) {
    // Hairline samples every five degrees from the centre of the forehead.
    // The short sideburn ends anterior to the root of the helix. The hair
    // then arcs above the auricle and descends along the mastoid process.
    const boundary = [
      58, 58, 57, 55, 54, 54, 55, 56, 54, 51, 47, 42, 35, 22, -4, -3, 17, 22, 23, 23, 19, 8, -13, -28, -39,
      -44, -48, -51, -56, -57, -58, -59, -61, -62, -62, -63, -63,
    ].map((x) => [x]);
    const M = S.HomeMesh.Mat;
    const polar = (t) => Math.atan2(Math.sin(t), Math.cos(t));
    const mixRange = (x, a, b) => {
      const w = clamp((x - a) / (b - a));
      return w * w * (3 - 2 * w);
    };
    // The lower contour tracks the skull. Comb the longer upper fibres
    // obliquely, keeping short hair upright around both ears.
    function strand(theta, v, extra = 0) {
      const t = theta === Math.PI ? -Math.PI : polar(theta);
      const forehead = g((t + 0.08) / 0.94);
      const q = Math.abs(t);
      const low =
        sample(boundary, q / Math.PI)[0] +
        forehead *
          (3.17 * Math.sin(3 * t + 0.2) + 1.52 * Math.sin(t * 17 + 0.6) - 4.53 * g((t + 0.31) / 0.29)) +
        (1 - forehead) * (0.67 * Math.sin(19 * t) + 0.41 * Math.sin(37 * t + 0.8));
      const s = Math.sin(v * Math.PI * 0.5),
        c = Math.cos(v * Math.PI * 0.5);
      const [y, w, f, b] = ringAt(low + (121.97 - low) * s);
      const crest = mixRange(y, 24, 100);
      const part = g((t - 0.67 + 0.06 * Math.sin(4 * v)) / 0.119);
      const turn = mixRange(y, 32, 98) * (0.1 + 0.195 * forehead - 0.19 * g((t - 0.91) / 0.33));
      const a = t - turn + 0.079 * part * crest + 0.012 * Math.sin(6 * t + 5 * v) * crest;
      const wave = forehead * (0.87 + 0.18 * Math.sin(4 * t + 2.29));
      const bend = t + 0.061 * Math.sin(4 * t + 3 * v) + v * 0.21;
      const tuft =
        Math.sin(15 * bend - 0.7 * Math.cos(t * 3)) +
        0.51 * Math.sin(t * 29 + 6 * v) +
        0.31 * Math.sin(t * 57 - 4 * v);
      const cut = (1 - forehead) * (0.52 + 0.37 * g((q - 1.61) / 0.44));
      const fade = mixRange(v, -0.01, 0.19);
      const base = 0.89 - 1.04 * cut + (2.8 + 1.2 * (1 - cut)) * fade + 3.78 * crest;
      const comb =
        wave * 7.91 * g((v - 0.253) / 0.323) * mixRange(v, 0, 0.126) - part * 4.63 * g((v - 0.272) / 0.244);
      const relief = (0.31 + 1.17 * crest + 0.78 * wave) * tuft;
      const push = c * ((v < 0 ? 0.8 + 14.3 * v : base + comb + relief * fade) + extra);
      const x = (w + push) * Math.sin(a) - 6.45 * s * s;
      const z = faceZ([y, w, f, b], x, Math.cos(a)) - push * Math.cos(a) - 2.5 * s * s;
      const lift = 11.49 * s + Math.sin(Math.PI * clamp(v)) * (6.42 * wave + 1.7 * tuft * crest);
      return [x, y + lift + s * extra, z];
    }
    surface(m, 172, 38, hair, M.hair, (u, v) => strand(tau * (u - 0.5), v), -1, true);
    // The broad hair cap can skip more samples in motion than the
    // small ribbons. Keep the ends and the closed seam.
    m.patches.at(-1).sampleStep = 3;
    // A swept lock has a broad root, a raised ridge and a narrow tip.
    // Extended tips break the outline while fine strands remain near it.
    function lock(t, start, end, sweep, width, rise, seed, grade, portrait = true) {
      const lean = Math.sin(seed * 5.2 + 0.85);
      const tint = [0x39281f, 0x30221c, 0x3e2b21, 0x382922, 0x342521][seed % 5];
      const fine = grade === 1;
      surface(
        m,
        fine ? 2 : portrait ? 6 : 4,
        fine ? 9 : portrait ? 16 : 12,
        tint,
        M.hair,
        (u, v) => {
          const fan = Math.sin(v * Math.PI);
          const prox = (1 - v) * (1 - v);
          const spread =
            (fine ? 0.16 : 0.037) +
            Math.pow(fan, fine ? 0.48 : 0.96) * (1.05 + 0.147 * Math.cos(v * Math.PI));
          const wave = lean * fan * (0.32 + 0.47 * v);
          const a = t + sweep * (prox + 0.32 * wave) + (u - 0.5) * width * spread;
          const h = start + (end - start) * v;
          const lift = 0.69 + 0.31 * Math.sin(Math.PI * u);
          const swell = rise * Math.pow(fan, 0.816) * lift * (1.18 - 0.63 * v);
          const gap = (fine ? 0.72 : 0.364) * rise * prox;
          const arc = (grade === 2 ? 0.057 : 0.041) * lean * (1 - v) * Math.sin(4.2 * v);
          return strand(a + arc, h, swell + gap - 0.32 + lean * 0.31);
        },
        -1,
      );
      const p = m.patches.at(-1);
      p.region = grade;
      p.portrait = portrait;
    }
    for (let j = 0; j < 68; j++) {
      const t = tau * ((j + 0.268 * Math.cos(5.82 * j)) / 68 - 0.5);
      const front = g(t / 1.04);
      const seed = 1 + Math.sin(j * 3.816);
      const low = 0.25 + 0.103 * seed - 0.063 * front;
      lock(
        t,
        low,
        0.89 + 0.044 * Math.cos(j * 2.94),
        0.066 + 0.067 * seed + 0.262 * front,
        0.083 + 0.021 * seed,
        2.25 + 1.57 * seed + 1.26 * front,
        j,
        3,
        j % 3 !== 0,
      );
    }
    for (let j = 0; j < 54; j++) {
      const t = -1.123 + (2.143 * (j + 0.283 * Math.cos(3.1 * j))) / 54;
      const front = g((t + 0.38) / 0.86);
      const seed = 1 + Math.cos(5.168 * j);
      const drop =
        -0.008 -
        0.021 * front -
        0.024 * front * seed +
        0.016 * Math.sin(j * 2.72) -
        0.045 * g((t - 0.09) / 0.31) +
        0.015 * Math.cos(9 * t);
      lock(
        t,
        drop,
        0.308 + 0.157 * seed,
        0.05 + 0.198 * front + 0.051 * Math.cos(4.86 * j) - 0.157 * g((t - 0.86) / 0.28),
        0.026 + 0.037 * front + 0.009 * seed,
        1.88 + 2.11 * front + 1.238 * seed,
        j,
        2,
        j % 3 !== 0,
      );
    }
    for (let j = 0; j < 488; j++) {
      const fringe = j < 337;
      const t = fringe
        ? -1.139 + (2.19 * (j + 0.39 * Math.cos(2.07 * j))) / 336
        : tau * ((j - 337) / 151 - 0.5);
      const front = g((t + 0.25) / 0.924);
      const seed = 1 + Math.cos(j * 5.78);
      const drop = fringe
        ? -0.006 -
          front * (0.024 + 0.027 * seed) +
          0.025 * Math.sin(1.85 * j) +
          0.03 * Math.sin(14.92 * t + 0.7) -
          0.089 * g((t + 0.023) / 0.286) +
          0.019 * Math.cos(9 * t)
        : 0.184 + 0.26 * seed;
      const reach = fringe ? 0.278 + 0.096 * seed : 0.293 + 0.071 * Math.sin(1.42 * j);
      lock(
        t,
        drop,
        Math.min(0.926, drop + reach),
        0.051 + 0.211 * front + 0.029 * Math.cos(j * 4.32) - 0.23 * g((t - 0.86) / 0.28),
        0.0013 + 0.00197 * seed,
        1.17 + seed * 1.27 + 2.61 * front,
        j,
        1,
      );
    }
  }

  // Collar to mastoid. Paired oblique relief follows the sides of
  // the neck, leaving a softer transition under the mandible.
  function neck(m, distant = false) {
    stamp(
      m,
      'neck',
      (s) => {
        const sizes = [
          [492, 79, 66, 3],
          [526, 68, 59, 4],
          [548, 58, 54, 4],
          [573, 50, 53, 1],
          [594, 49, 56, -1],
          [614, 53, 61, -5],
          [642, 52, 64, -8],
          [659, 40, 51, -7],
        ];
        surface(
          s,
          82,
          32,
          0xc4835f,
          S.HomeMesh.Mat.skin,
          (u, v) => {
            const [y, w, d, z] = sample(sizes, v);
            const a = (u - 0.5) * tau;
            const band = 0.1 + v * 1.52;
            const muscle = 5.32 * g((Math.abs(a) - band) / 0.198) * g((v - 0.5) / 0.392);
            const throat =
              6.56 * g(a / 0.25) * g((v - 0.54) / 0.071) + 2.04 * g(a / 0.19) * g((v - 0.486) / 0.21);
            // The submental triangle slopes from the throat toward the
            // mandible. Round the trapezius into the nape on the other side.
            const shelf = 23.5 * g(a / 0.93) * g((v - 0.678) / 0.151);
            // The long paired extensors stand out on either side of
            // the nuchal groove. Fall away below the occipital bone
            // instead of meeting the back of the skull as a cylinder.
            const back = Math.PI - Math.abs(a);
            const nape =
              g(back / 1.061) * (6.58 * g((v - 0.34) / 0.33) - 8.47 * g((v - 0.607) / 0.206)) +
              2.32 * g((back - 0.388) / 0.24) * g((v - 0.499) / 0.29) -
              1.73 * g(back / 0.175) * g((v - 0.437) / 0.286);
            const hollow = 1.74 * g((Math.abs(a) - band - 0.27) / 0.16) * g((v - 0.52) / 0.26);
            return [
              (w + muscle - hollow) * Math.sin(a),
              y,
              z - (d + muscle + throat + shelf + nape - hollow) * Math.cos(a),
            ];
          },
          -1,
          true,
        );
        s.patches.at(-1).region = 6;
      },
      distant,
    );
  }

  // Drop the centre front of the neck more than the nape.
  const scoop = (c) => 5.9 + 13.7 * Math.max(0, c) ** 1.7;
  // A folded crew neck follows the slope of the upper chest. The
  // first ring turns down inside the shirt. The last tucks under it.
  function collar(m) {
    stamp(m, 'collar', (g) => {
      // Height, lateral radius, front and back depth, all in mm.
      const rows = [
        [551, 53, 47, 56],
        [560, 54, 49, 58],
        [563, 56, 51, 59],
        [564, 59, 54, 61],
        [563.5, 63, 58, 64],
        [561, 67, 62, 66],
        [556, 78, 72, 75],
        [550, 94, 84, 86],
        [549.2, 98, 86, 88],
        [547.9, 102, 89, 90],
        [545, 104, 90, 91],
        [540, 103, 86, 88],
      ];
      surface(
        g,
        48,
        rows.length - 1,
        0x265858,
        S.HomeMesh.Mat.linen,
        (u, v, i, j) => {
          const [y, w, front, back] = rows[j];
          const a = u === 1 ? 0 : u * tau;
          const c = Math.cos(a),
            s = Math.sin(a);
          const crease = 0.53 * Math.cos(6 * a - 0.3 * v) + 0.27 * Math.sin(9 * a + v);
          return [
            (w + crease) * s,
            y + 1.05 * Math.sin(2 * a - 0.1 * v) - scoop(c),
            (back - front) * 0.5 - c * ((front + back) * 0.5 + crease),
          ];
        },
        1,
        true,
      );
      g.patches.at(-1).region = 2;
    });
  }
  // Shirt rings at 42 mm intervals, starting inside the ribbed hem.
  // Each row gives half width, front and back depth in millimetres.
  // The hem, collar and y coordinates stay fixed during a breath.
  const rings = [
    [184, 131, 133],
    [194, 143, 141],
    [190, 144, 139],
    [184, 145, 131],
    [180, 144, 123],
    [179, 138, 125],
    [183, 139, 127],
    [192, 142, 134],
    [198, 147, 141],
    [204, 151, 146],
    [208, 154, 151],
    [207, 151, 153],
    [198, 142, 147],
    [165, 117, 114],
    [58, 50, 52],
  ];
  const shirts = new Map();
  function garment(coarse) {
    const nx = coarse ? 22 : 48,
      ny = coarse ? 28 : 56;
    const columns = nx + 1,
      n = columns * (ny + 1);
    const base = new Float64Array(n * 3),
      move = new Float64Array(n * 3);
    const points = new Float32Array(n * 6);
    const patches = [{ nx, ny, w: 1, h: 1, m: S.HomeMesh.Mat.knit, color: 0x327272, points }];
    const bell = (x) => Math.exp(-x * x);
    for (let j = 0; j <= ny; j++) {
      const v = j / ny,
        y = -28 + 588 * v;
      const [w, front, back] = sample(rings, v);
      const flex = j === 0 || j === ny ? 0 : Math.sin(v * Math.PI) ** 1.48 * (0.84 + 0.34 * bell((y - 365) / 112));
      for (let i = 0; i <= nx; i++) {
        const u = ((i % nx) / nx) * tau,
          x = Math.sin(u),
          z = -Math.cos(u);
        const local = y + 19 * x - 17 * Math.cos(3 * u - 0.5);
        const fold =
          19 * bell((local - 56) / 23) -
          9 * bell((local - 92) / 17) +
          5 * bell((local - 136) / 28) -
          3 * bell((local - 169) / 18);
        const knit =
          bell((y - 146) / 145) * (3.6 * Math.sin(11 * u + 0.008 * y) + 2 * Math.cos(17 * u - 0.005 * y));
        const pit = (5 * Math.cos(0.042 * local - 2 * Math.sin(u * 4)) - 4) * x ** 4 * bell((y - 405) / 93);
        const shoulder = 18.8 * bell((y - 495) / 50) * x ** 4;
        const cut = clamp((y - 447) / 89);
        const bias = y + 96 * Math.abs(x) - 12 * x;
        const ripple =
          bell((y - 337) / 78) * x * x * (4.1 * Math.sin(0.114 * bias) + 2.3 * Math.sin(0.152 * bias + 0.46));
        const drape =
          (fold * (0.22 + 0.46 * x * x) + knit + pit + ripple) * Math.min(1, Math.sin(Math.PI * v) * 5);
        const k = 3 * (j * columns + i);
        base[k] = x * (w + drape + shoulder);
        base[k + 1] = y - scoop(-z) * cut * cut * (3 - 2 * cut);
        base[k + 2] = 0.5 * (back - front) + z * (0.5 * (back + front) + drape);
        move[k] = flex * x * 0.385;
        move[k + 2] = flex * (0.64 * z - 0.36);
      }
    }
    // Integrate x times the outward normal's x component. Fixed end
    // caps cancel. Because only horizontal coordinates change,
    // enclosed volume is a quadratic in the displacement. Solve it once
    // per tessellation, then invert for arbitrary expansion in mL.
    function ml(h) {
      const x = (i) => base[i] + h * move[i],
        y = (i) => base[i + 1],
        z = (i) => base[i + 2] + h * move[i + 2];
      // Project both triangles of each panel onto YZ. The neckline
      // curves downward so the samples in a row can differ in height.
      const integral = (a, b, c) =>
        (x(a) + x(b) + x(c)) * ((y(c) - y(a)) * (z(b) - z(a)) - (y(b) - y(a)) * (z(c) - z(a)));
      let sum = 0;
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const a = 3 * (j * columns + i),
            b = a + 3,
            c = a + 3 * columns,
            d = c + 3;
          sum += integral(a, b, c) + integral(c, b, d);
        }
      return sum / 6000;
    }
    const v0 = ml(0),
      plus = ml(20),
      minus = ml(-20);
    const linear = (plus - minus) / 40,
      quadratic = (plus + minus - 2 * v0) / 800;
    function height(ventilation) {
      const v = clamp(ventilation, 0, S.Lung?.LIMIT ?? 3000);
      return (2 * v) / (linear + Math.sqrt(linear * linear + 4 * quadratic * v));
    }
    function pose(m, volume) {
      const h = height(volume);
      for (let i = 0; i < base.length; i += 3) {
        const k = 2 * i;
        points[k] = (base[i] + h * move[i]) * 0.001;
        points[k + 1] = base[i + 1] * 0.001;
        points[k + 2] = (base[i + 2] + h * move[i + 2]) * 0.001;
      }
      const stride = columns * 6;
      for (let j = 0; j <= ny; j++)
        for (let i = 0; i <= nx; i++) {
          const k = (j * columns + i) * 6;
          const l = i ? k - 6 : k + stride - 12,
            r = i < nx ? k + 6 : k - stride + 12;
          const lo = j ? k - stride : k,
            hi = j < ny ? k + stride : k;
          const dx = points[r] - points[l],
            dz = points[r + 2] - points[l + 2];
          const dy = points[hi + 1] - points[lo + 1];
          const drop = points[r + 1] - points[l + 1];
          const a = dy * dz - drop * (points[hi + 2] - points[lo + 2]),
            b = (points[hi + 2] - points[lo + 2]) * dx - (points[hi] - points[lo]) * dz,
            c = drop * (points[hi] - points[lo]) - dy * dx;
          const s = 1 / Math.sqrt(a * a + b * b + c * c);
          points[k + 3] = a * s;
          points[k + 4] = b * s;
          points[k + 5] = c * s;
        }
      // instance copies the coordinates into the current rigid frame.
      m.instance(patches, true);
    }
    return { height, pose };
  }
  function shirt(coarse = false) {
    if (!shirts.has(coarse)) shirts.set(coarse, garment(coarse));
    return shirts.get(coarse);
  }
  // Project each eye independently toward one target in the head frame.
  // The two sampled offsets are packed into the otherwise unused iris
  // colour bytes, at 1/16 mm. The eyelid UVs can then remain unchanged.
  function fixation(k, target) {
    const dx = target[0] - k * 0.0313;
    const dy = target[1] + 0.0015;
    // Stop following the fingertip before it reaches the nose.
    const forward = Math.max(0.17, -0.083 - target[2]);
    const yaw = clamp(Math.atan2(dx, forward), -0.343, 0.343);
    const pitch = clamp(Math.atan2(dy, Math.hypot(dx, forward)), -0.287, 0.19);
    const r = 11.8;
    return [k * r * Math.sin(yaw) * Math.cos(pitch), r * Math.sin(pitch)];
  }
  function head(m, asleep, parted = 0, close = 0, target = [0, -0.061, -2.6], distant = false, jaw = null) {
    const deform = jaw ? S.HomeJaw.skin(jaw) : null;
    // Reserve the fine samples for the action, anatomy and face cameras.
    // Five rested lip poses follow the curved profile. Blend in the
    // local frame before applying the jaw, keeping a bounded cache even
    // when the scrubber visits thousands of different apertures.
    const lips = (i) => template('lips' + i, (s) => mouth(s, i / 4));
    const u = 4 * clamp(parted);
    const i = Math.floor(u);
    if (u === i) m.instance(lips(i), false, distant, 1, deform);
    else m.blend(lips(i), lips(i + 1), u - i, distant, deform);
    stamp(
      m,
      'head',
      (s) => {
        face(s);
        for (const k of [-1, 1]) ear(s, k);
        scalp(s);
      },
      distant,
      deform,
    );
    const first = m.patches.length;
    const shutter = asleep ? 12 : Math.round(12 * clamp(close));
    const left = fixation(-1, target),
      right = fixation(1, target);
    const down = shutter === 12 ? 0 : Math.round(4 * clamp((-0.5 * (left[1] + right[1]) - 0.4) / 2.88));
    stamp(
      m,
      'eyes' + shutter + '/' + down,
      (s) => {
        for (const k of [-1, 1]) eye(s, k, shutter / 12, down / 4);
      },
      distant,
    );
    for (let i = first; i < m.patches.length; i++) {
      const patch = m.patches[i];
      const k = patch.eye;
      if (!k) continue;
      const [x, y] = k < 0 ? left : right;
      patch.color = (Math.round(128 + x * 16) << 16) | (Math.round(128 + y * 16) << 8) | (k < 0 ? 0 : 255);
    }
  }

  const sleeves = new Map(),
    legs = new Map();
  function sleeveProfile(coarse) {
    const arc = coarse ? 3 : 6;
    // Segment (upper, round, lower), fraction of length, radius, gathering.
    const rows = [
      [0, -0.241, 1, 0],
      [0, -0.222, 34, 0],
      [0, -0.178, 53, 0],
      [0, -0.098, 68, 0.4],
      [0, 0, 75, 0.8],
      [0, 0.13, 75, 1],
      [0, 0.28, 76, 1],
      [0, 0.45, 72, 0.84],
      [0, 0.6, 72, 0.9],
      [0, 0.69, 69, 1],
      [0, 0.762, 66, 1],
      [0, 0.82, 69, 1],
      [0, 0.868, 63, 1],
      [0, 0.93, 65, 0.85],
      ...Array.from({ length: arc + 1 }, (_, i) => [1, i / arc, 64, 0.55]),
      [2, 0.085, 62, 0.7],
      [2, 0.152, 66, 0.95],
      [2, 0.204, 62, 1],
      [2, 0.27, 65, 1],
      [2, 0.36, 64, 1],
      [2, 0.49, 62, 0.9],
      [2, 0.582, 60, 1],
      [2, 0.665, 57, 1],
      [2, 0.711, 59, 0.87],
      [2, 0.758, 57, 0.3],
      [2, 0.777, 54, 0.1],
      // The ribbing turns over the wrist in one continuous surface.
      // The fifth coordinate is the fraction along the folded band.
      [2, 0.789, 49, 0, 0],
      [2, 0.796, 49.9, 0, 0.04],
      [2, 0.806, 50.2, 0, 0.09],
      [2, 0.815, 49.8, 0, 0.135],
      [2, 0.875, 46.6, 0, 0.39],
      [2, 0.938, 43.6, 0, 0.68],
      [2, 0.962, 43.4, 0, 0.79],
      [2, 0.978, 42.7, 0, 0.85],
      [2, 0.988, 41.3, 0, 0.9],
      [2, 0.994, 38.6, 0, 0.94],
      [2, 0.997, 35, 0, 0.98],
      [2, 1, 30.8, 0, 1],
    ].filter(
      ([kind, u]) =>
        !coarse ||
        kind === 1 ||
        [
          0, -0.241, -0.178, 0.28, 0.6, 0.762, 0.868, 0.152, 0.36, 0.582, 0.711, 0.777, 0.789, 0.806, 0.938,
          0.978, 0.994, 1,
        ].includes(u),
    );
    const sleeve = profile(rows, coarse, S.HomeMesh.Mat.sleeve, 0x327272, 0.064, 0.789);
    // Follow arc length on each link. The same material points mark the
    // elbow and cuff even when the moving canvas skips intermediate rows.
    sleeve.patch[0].weft = Float32Array.from(rows, ([kind, f, , , band]) =>
      band != null
        ? 0.88 + 0.12 * band
        : kind === 0
          ? (0.45 * (f + 0.241)) / 1.241
          : kind === 1
            ? 0.45 + 0.12 * f
            : 0.57 + (0.31 * f) / 0.789,
    );
    return sleeve;
  }
  // A tapered leg with gathers over the knee and calf. The final
  // three rows disappear into the rolled hem. Dimensions in mm.
  function trouserProfile(coarse) {
    const arc = coarse ? 3 : 6;
    const rows = [
      [0, -0.16, 43, 0],
      [0, -0.09, 76, 0],
      [0, 0, 89, 0.4],
      [0, 0.09, 92, 0.55],
      [0, 0.18, 92, 0.7],
      [0, 0.3, 90, 1],
      [0, 0.41, 87, 0.8],
      [0, 0.53, 84, 0.65],
      [0, 0.638, 81, 0.85],
      [0, 0.705, 78, 0.87],
      [0, 0.772, 81, 1],
      [0, 0.817, 75, 0.95],
      [0, 0.851, 79, 1],
      [0, 0.9, 74, 0.88],
      [0, 0.956, 73, 0.7],
      ...Array.from({ length: arc + 1 }, (_, i) => [1, i / arc, 72, 0.48]),
      [2, 0.061, 70, 0.85],
      [2, 0.103, 74, 1],
      [2, 0.158, 68, 0.98],
      [2, 0.223, 70, 0.9],
      [2, 0.302, 72, 0.85],
      [2, 0.407, 69, 0.82],
      [2, 0.53, 65, 0.79],
      [2, 0.641, 62, 0.94],
      [2, 0.69, 59, 1],
      [2, 0.725, 64, 1],
      [2, 0.768, 58, 0.84],
      [2, 0.81, 60, 0.83],
      [2, 0.844, 55, 0],
      [2, 0.899, 51, 0],
    ].filter(
      ([kind, u]) =>
        !coarse ||
        kind === 1 ||
        [-0.16, 0, 0.18, 0.41, 0.638, 0.817, 0.9, 0.103, 0.223, 0.407, 0.641, 0.725, 0.81, 0.899].includes(u),
    );
    return profile(rows, coarse, S.HomeMesh.Mat.denim, 0x374761, 0.072, 0.899);
  }

  function profile(rows, coarse, m, color, jointRadius, hem) {
    const nx = coarse ? 12 : 24;
    const columns = nx + 1,
      ny = rows.length - 1;
    const points = new Float32Array(columns * (ny + 1) * 6);
    const patch = [{ nx, ny, w: 1, h: 1, m, color, points }];
    const around = Array.from({ length: columns }, (_, i) => {
      const t = (tau * (i % nx)) / nx;
      return [Math.cos(t), Math.sin(t), Math.sin(3 * t - 0.7), Math.cos(t + 0.42), Math.cos(5 * t + 1.41)];
    });
    return { rows, nx, ny, columns, points, patch, around, jointRadius, hem };
  }
  function sleeve(m, shoulder, elbow, wrist, coarse) {
    if (!sleeves.has(coarse)) sleeves.set(coarse, sleeveProfile(coarse));
    garmentLink(m, shoulder, elbow, wrist, sleeves.get(coarse));
  }
  function trousers(m, hip, knee, ankle, coarse, fit) {
    if (!legs.has(coarse)) legs.set(coarse, trouserProfile(coarse));
    garmentLink(m, hip, knee, ankle, legs.get(coarse), fit);
  }
  // Constrain the waistband inside the shirt in the local frame of
  // the ribbing. The legs and the chest turn in opposite directions.
  function waist({ points, rows, columns }, { torso, axes, cushion, seatHeight }) {
    const [a, b, c] = axes;
    for (let i = 0; i < points.length; i += 6) {
      let tuck = 1;
      if (cushion || seatHeight) {
        // The waist follows the shirt but a folded thigh must leave it.
        const [kind, f] = rows[Math.floor(i / (6 * columns))];
        if (kind !== 0) continue;
        const alpha = clamp((0.52 - f) / 0.27);
        tuck = alpha * alpha * (3 - 2 * alpha);
        const minimum = seatHeight
          ? seatHeight(points[i], points[i + 2])
          : S.HomeChair.seatTop(cushion + points[i + 2]);
        if (minimum > 0) points[i + 1] = Math.max(minimum, points[i + 1]);
        if (!tuck) continue;
      }
      const x = points[i] - torso[0],
        y = points[i + 1] - torso[1],
        z = points[i + 2] - torso[2];
      const h = x * b[0] + y * b[1] + z * b[2];
      if (h < -0.151) continue;
      const u = x * a[0] + y * a[1] + z * a[2],
        v = x * c[0] + y * c[1] + z * c[2];
      const d = (u / 0.179) ** 2 + (v / 0.131) ** 2;
      if (d <= 1) continue;
      const t = clamp((h + 0.151) / 0.09);
      const k = tuck * t * t * (3 - 2 * t) * (1 / Math.sqrt(d) - 1);
      for (let j = 0; j < 3; j++) points[i + j] += k * (a[j] * u + c[j] * v);
    }
  }
  // Wrap a continuous garment around two rigid links. The convex side
  // rolls around the joint. The inner edge meets at the crease. Compress
  // the inside seam at tight angles so it stays near the joint.
  function garmentLink(m, start, joint, end, template, fit) {
    const { rows, nx, ny, columns, points, patch, around, jointRadius, hem } = template;
    const { unit, sub, cross, add, scale } = S.HomeMesh;
    const a = unit(sub(joint, start)),
      b = unit(sub(end, joint));
    let axis = cross(a, b);
    if (Math.hypot(...axis) < 1e-6) axis = cross(a, Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]);
    const n = unit(axis),
      out = cross(a, n),
      aft = cross(b, n);
    const theta = Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1));
    const side = unit(add(out, aft));
    const bend = 1 / Math.max(0.43, Math.cos(theta * 0.5));
    const crease = scale(side, jointRadius * bend);
    for (let j = 0; j <= ny; j++) {
      const [kind, f, r, shake] = rows[j];
      const corner = kind === 1,
        upper = kind === 0;
      const turn = corner ? theta * f : 0;
      const radial = corner ? add(scale(out, Math.cos(turn)), scale(a, Math.sin(turn))) : upper ? out : aft;
      const center = corner
        ? joint
        : upper
          ? add(start, scale(sub(joint, start), f))
          : add(joint, scale(sub(end, joint), f));
      const gather = Math.sin(f * (upper ? 14 : 19) + 0.57) * 0.0022;
      const join = corner ? 1 : upper ? clamp(f) ** 1.3 : clamp(1 - f / hem) ** 1.24;
      const along = upper ? a : b;
      // At the shoulder cap the wrapped rings shrink to a pole. A
      // cylindrical reference normal can point into the torso there.
      const cap = upper && f < 0 && template.patch[0].m === S.HomeMesh.Mat.sleeve ? f / -rows[0][1] : 0;
      const radialScale = Math.sqrt(Math.max(0, 1 - cap * cap));
      for (let i = 0; i <= nx; i++) {
        const [x, y, tuck, width, fold] = around[i];
        const k = 6 * (j * columns + i);
        const inside = x < 0 ? join : 0;
        const radius = 0.001 * r + shake * (0.0024 * tuck + gather * width + 0.0018 * fold);
        const slack = corner ? 0 : shake * (0.005 * width + 0.0025 * tuck) * (1 - inside);
        // The final circular cross sections meet the cuff without folds.
        for (let p = 0; p < 3; p++) {
          points[k + p] =
            center[p] +
            slack * along[p] +
            y * radius * n[p] +
            x * ((1 - inside) * radius * radial[p] + inside * crease[p]);
          points[k + p + 3] =
            cap * a[p] + radialScale * (y * n[p] + x * ((1 - inside) * radial[p] + inside * side[p]));
        }
      }
    }
    if (fit) waist(template, fit);
    const stride = 6 * columns;
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const k = 6 * (j * columns + i),
          l = i ? k - 6 : k + stride - 12,
          r = i < nx ? k + 6 : k - stride + 12;
        const lo = j ? k - stride : k,
          hi = j < ny ? k + stride : k;
        const u = points[r] - points[l],
          v = points[r + 1] - points[l + 1],
          w = points[r + 2] - points[l + 2];
        const x = points[hi] - points[lo],
          y = points[hi + 1] - points[lo + 1],
          z = points[hi + 2] - points[lo + 2];
        let p = v * z - w * y,
          q = w * x - u * z,
          s = u * y - v * x;
        const norm = Math.sqrt(p * p + q * q + s * s);
        const dot = p * points[k + 3] + q * points[k + 4] + s * points[k + 5];
        if ((j === 0 && patch[0].m === S.HomeMesh.Mat.sleeve) || norm < 1e-8 || Math.abs(dot) < norm * 0.18) {
          p = points[k + 3];
          q = points[k + 4];
          s = points[k + 5];
        } else {
          const mul = (dot < 0 ? -1 : 1) / norm;
          p = p * mul + 0.28 * points[k + 3];
          q = q * mul + 0.28 * points[k + 4];
          s = s * mul + 0.28 * points[k + 5];
        }
        const scale = 1 / Math.sqrt(p * p + q * q + s * s);
        points[k + 3] = p * scale;
        points[k + 4] = q * scale;
        points[k + 5] = s * scale;
      }
    m.instance(patch, true);
  }
  S.HomeAvatar = Object.freeze({
    hand,
    supportHand,
    wear,
    handle,
    head,
    fixation,
    // Contact at the seam between the lips, in the head frame (metres).
    lipTarget: Object.freeze([0, -0.062, -0.10265]),
    neck,
    shirt,
    collar,
    sleeve,
    trousers,
    pull,
    palm,
    digit,
    foodGrip,
    forearm,
  });
})(globalThis);
