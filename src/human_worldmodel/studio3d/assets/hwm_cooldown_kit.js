/* Independent footwear, outsole contact and draped running shorts.
 * Approximate garment patterns in bind millimetres. Ankle and toe
 * transforms follow the shared atlas. No footwear effect is fed back
 * into the heart model, cadence or programmed treadmill workload. */
(function (S) {
  'use strict';
  const { first, blend, dot, point, qmul, turn, add, mul, smooth } = S.GaitRig.skeleton;
  const { cos, sin, abs, sqrt, max, min, PI } = Math;
  const tau = 2 * PI,
    lerp = (a, b, t) => a + (b - a) * t;
  const navy = 0x1b3047,
    marine = 0x264567,
    shadow = 0x0a192c,
    deep = 0x14243a,
    carbon = 0x142331,
    black = 0x091421,
    sea = 0x13898c,
    aqua = 0x61ead7,
    cloud = 0xe0f1ec,
    pale = 0xb1ced0,
    stone = 0x809ba3,
    orange = 0xf79f4a;
  const origin = -85,
    length = 280;
  // Rear and forefoot sections run along the measured toe-roll normal.
  // Each row is [station, lateral centre, half width, height of the upper].
  const template = [
    [-85, 10, 0.35, 44],
    [-80, 10, 21, 72],
    [-75, 10, 29, 90],
    [-70, 10, 33, 102],
    [-60, 10, 37, 107],
    [-50, 10, 40, 105],
    [-30, 8, 44, 101],
    [-10, 7, 47, 100],
    [12, 8, 49, 111],
    [37, 8, 52, 124],
    [55, 8, 54, 110],
    [84, 7, 56, 86],
    [105, 6, 57, 69],
    [120, 4, 56, 57],
    [135, 2, 55, 48],
    [150, 1, 52, 43],
    [165, -3, 46, 41],
    [175, -8, 39, 40],
    [185, -12, 27, 39],
    [190, -14, 19, 37],
    [195, -15, 0.35, 33],
  ];
  function profile(t) {
    t = max(origin, min(origin + length, t));
    let j = 1;
    while (j + 1 < template.length && template[j][0] < t) j++;
    const p = template[max(0, j - 2)],
      a = template[j - 1],
      b = template[j],
      q = template[min(template.length - 1, j + 1)];
    const span = b[0] - a[0],
      v = (t - a[0]) / span;
    function at(k) {
      const up = (b[k] - p[k]) / (b[0] - p[0]),
        down = (q[k] - a[k]) / (q[0] - a[0]);
      return a[k] + (3 - 2 * v) * v * v * (b[k] - a[k]) + v * (1 - v) * span * (up * (1 - v) - down * v);
    }
    return [at(1), at(2), at(3)];
  }
  function shoe(side, t, x, y) {
    return [side * (71 + 0.422 * t + 0.907 * x), y, -15 + 0.907 * t - 0.422 * x];
  }
  function rocker(t) {
    return (
      -8.8 +
      16 * smooth(144, 206, t) +
      12 * (1 - smooth(-89, -51, t)) +
      2.5 * (1 - smooth(0, 47, abs(t - 26)))
    );
  }
  const station = (u) => origin + length * u;
  const ankle = (t) => sqrt(max(0, 1 - ((t + 13) / 53) ** 2));
  function wallHeight(t) {
    return 17 + 12 * (1 - smooth(-52, 75, t)) + 3 * smooth(162, 193, t);
  }
  function upper(s, d, t, v, r = 0) {
    const [mid, w, h] = profile(t);
    const f = (v * PI) / 2;
    const hole = 38 * ankle(t);
    const y = lerp(wallHeight(t), h, sin(f));
    const x = mid + d * lerp(hole, w - 2, cos(f));
    return shoe(
      s,
      t,
      x + d * r * cos(f) - v * 5 * smooth(15, 62, t) * (1 - smooth(85, 145, t)),
      y + r * sin(f),
    );
  }
  function outsole(s, t, v, z = 0) {
    const [mid, w] = profile(t);
    return shoe(s, t, mid + v * max(0.05, w - 3), rocker(t) + z);
  }
  function buildShoe(s, { bind, wire, surface, detail, grip, soleOnly = false }) {
    const leg = first(s),
      n = detail || grip ? 56 : 28;
    bind(
      (p) => {
        const [x, y, z] = p;
        const t = 1 - smooth(0.046, 0.118, y) * (1 - smooth(0.018, 0.055, z));
        const toe = smooth(-0.019, 0.021, 0.422 * (abs(x) - 0.118) + 0.907 * (z - 0.082));
        // Same rounding convention as GaitRig.bind for the flex crease.
        const a = Math.round(255 * t * (1 - toe)),
          b = min(255 - a, Math.round(255 * t * toe));
        return [leg + 1, leg + 2, leg + 3, (255 - a - b) / 255, a / 255];
      },
      () => {
        surface(leg, n, 1, (u, v) => outsole(s, station(u), 1 - 2 * v), carbon, 15);
        for (const d of [-1, 1]) {
          // Layered heel bevel, rubber outsole, foam core, and elastic rand.
          const rows = [
            [0, -3],
            [0.103, -1, black],
            [0.19, 0.4, carbon],
            [0.23, 1.1, sea],
            [0.41, 1.7, pale],
            [0.84, 1, cloud],
            [0.94, 0, stone],
            [1, -1.3, carbon],
          ];
          for (let j = 1; j < rows.length; j++) {
            const [a, b] = rows[j - 1],
              [h, l, c] = rows[j];
            surface(
              leg,
              n,
              1,
              (u, v) => {
                const t = station(u),
                  [mid, w] = profile(t);
                return shoe(
                  s,
                  t,
                  mid + d * max(0.04, w + lerp(b, l, v)),
                  lerp(rocker(t), wallHeight(t), lerp(a, h, v)),
                );
              },
              c,
              15,
            );
          }
          if (soleOnly) continue;
          surface(leg, n, detail ? 14 : 7, (u, v) => upper(s, d, station(u), v), 0x1f5061, 15);
          const panel = (a, b, f, g, r, c, m = 6) => {
            surface(
              leg,
              detail ? m : Math.max(2, m >> 1),
              detail ? 6 : 3,
              (u, v) => {
                const t = lerp(a(v), b(v), u);
                return upper(s, d, t, lerp(f(t), g(t), v), r);
              },
              c,
              15,
            );
          };
          const fixed = (x) => () => x;
          panel(fixed(-84), (v) => -26 - v * 19, fixed(0.01), fixed(0.95), 1.24, navy, 15);
          panel(
            (v) => -28 - v * 19,
            (v) => -22 - v * 19,
            fixed(0.015),
            fixed(0.96),
            1.8,
            orange,
            3,
          );
          panel(fixed(119), fixed(193), fixed(0), (t) => 0.085 + 0.91 * smooth(136, 180, t), 1.2, marine, 16);
          for (let k = 0; k < 3; k++)
            panel(
              (v) => k * 28 - 14 + v * 42,
              (v) => k * 28 - 3 + v * 41,
              fixed(0),
              fixed(0.64 - 0.072 * k),
              2,
              k === 0 ? sea : k === 1 ? aqua : cloud,
              4,
            );
          panel(fixed(39), fixed(122), fixed(0.56), fixed(0.717), 1.98, navy, 18);
          if (detail || grip) {
            for (let k = 0; k < 16; k++) {
              const t = -66 + 15 * k;
              wire(
                leg,
                (v) => outsole(s, t + v * 3, d * (0.44 + 0.52 * v), -0.45),
                1.12,
                black,
                2,
                [0, 1, 0],
                15,
                5,
              );
            }
          }
          if (detail) {
            for (let k = 0; k < 24; k++) {
              const t = 109 + (k % 8) * 6;
              const f = 0.38 + Math.floor(k / 8) * 0.17;
              surface(leg, 2, 1, (u, v) => upper(s, d, t + u * 2.4, f + v * 0.047, 1.78), carbon, 15);
            }
          }
        }
        // The dissection retains the support height of the fitted
        // outsole, with an open upper so the foot bones remain visible.
        if (soleOnly) {
          surface(
            leg,
            n,
            5,
            (u, v) => {
              const t = station(u),
                [mid, w] = profile(t);
              return shoe(s, t, mid + (2 * v - 1) * max(0.04, w - 1.3), wallHeight(t));
            },
            0x346675,
            15,
          );
          return;
        }
        // Soft opening with a dark inward return around the sock.
        const collar = (u, r, drop) => {
          const t = -13 + 53 * cos(tau * u);
          const [mid, , h] = profile(t);
          return shoe(s, t, mid + (38 + r) * sin(tau * u), h - drop);
        };
        surface(leg, detail ? 52 : 26, 3, (u, v) => collar(u, -12 * v, v * 28), shadow, 15);
        wire(leg, (v) => collar(v, 0, 0.5), 4.1, carbon, 52, [0, 1, 0]);
        wire(leg, (v) => collar(v, -1, -2.2), 1.21, sea, 52, [0, 1, 0]);
        for (let i = 0; i < 6; i++) {
          const t = 48 + 12 * i;
          const lace = (v, dir) => {
            const a = abs(v * 2 - 1);
            return upper(
              s,
              v < 0.5 ? -1 : 1,
              t + dir * 4 * (v - 0.5),
              1 - 0.41 * a,
              3.8 + 2.2 * (1 - a * a) + (dir > 0 ? 0.6 : 0),
            );
          };
          wire(leg, (v) => lace(v, 1), 1.69, cloud, 16, [0, 0, 1]);
          if (detail) {
            wire(leg, (v) => lace(v, -1), 1.44, pale, 16, [0, 0, 1]);
            for (const d of [-1, 1]) {
              const a = upper(s, d, t, 0.58, 3.36);
              wire(
                leg,
                (v) => add(a, [s * 3.4 * cos(v * tau), 2.85 * sin(v * tau), 2.44 * sin(v * tau)]),
                0.92,
                stone,
                10,
                [0, 0, 1],
                14,
                5,
              );
            }
          }
        }
      },
    );
  }

  // Keep the two medial seams together until the fabric divides into
  // two leg openings. Above the saddle each half ends at the midline.
  function drape(s, u, y, r = 0) {
    const lower = 1 - smooth(693, 777, y);
    const inseam = smooth(601, 708, y);
    const hip = smooth(867, 990, y);
    const angle = tau * u;
    const mid = 85.5 + 6 * inseam;
    const legX = mid - (mid - 1 + 1 * inseam) * cos(angle);
    const legZ = (90 + 7.5 * inseam) * sin(angle);
    const a = PI * u;
    const width = 184 - 18 * hip;
    const front = 129 - 8 * smooth(802, 903, y);
    // The posterior waistband needs clearance for the outer gluteal
    // surface, especially near y=947 where the folds turn inward.
    const ease = 11.5 * smooth(863, 927, y) * (1 - smooth(955, 1006, y));
    const back = 118 + 29 * smooth(758, 882, y) - 36 * hip + ease;
    const fold = (cos(13 * angle + 0.004 * y) + 0.43 * sin(21 * angle + 0.0062 * y)) * (2.26 - 1.29 * hip);
    const twist = 3.1 * sin(y * 0.06 + 5 * sin(a * 3)) * smooth(626, 744, y) * (1 - smooth(784, 897, y));
    const x = lerp(width * Math.pow(max(0, sin(a)), 0.89), legX, lower);
    const z = lerp((u < 0.5 ? front : back) * Math.sign(cos(a)) * abs(cos(a)) ** 0.91, legZ, lower);
    const q = r + fold + twist;
    return [
      s * x * (1 + q / 132),
      y + (1 - smooth(602, 670, y)) * (6.2 * cos(angle) + 2 * sin(4 * angle) + s * 2.1 * sin(angle)),
      z * (1 + q / 109),
    ];
  }
  function shorts(s, { bind, wire, surface, detail }) {
    const leg = first(s),
      n = detail ? 64 : 32;
    bind(
      ([x, y]) => {
        const seam = max(0, 1 - abs(x) / 0.118);
        const thigh = 1 - smooth(0.74 - 0.123 * seam, 0.952 - 0.196 * seam, y);
        const trunk = smooth(0.953, 1.269, y);
        return [0, leg, 1, 1 - thigh - trunk, thigh];
      },
      () => {
        const row = (lo, hi, c, k = 1, r = 0) =>
          surface(leg, n, k, (u, v) => drape(s, u, lerp(lo, hi, v), r), c, 15);
        row(593, 601, shadow);
        row(601, 605, aqua);
        row(605, 621, navy, 2);
        row(621, 939, deep, detail ? 35 : 20);
        row(939, 947, shadow);
        row(947, 954, sea);
        row(954, 957, aqua);
        row(957, 983, navy, 2);
        row(983, 987, shadow);
        surface(leg, n, 2, (u, v) => drape(s, u, 593 + 17 * v, -29 * v), shadow, 15);
        surface(leg, n, 1, (u, v) => drape(s, u, 987 - 4 * v, -21 * v), shadow, 15);
        const stripe = (u, v) => 0.49 - 0.044 * sin(PI * v) + u;
        function patch(lo, hi, r, c) {
          surface(
            leg,
            detail ? 8 : 4,
            detail ? 35 : 20,
            (u, v) => drape(s, stripe(lerp(lo, hi, u), v), 621 + 318 * v, r),
            c,
            15,
          );
        }
        patch(-0.052, 0.09, 1.47, navy);
        patch(-0.057, -0.048, 2.81, aqua);
        patch(-0.046, -0.038, 2.81, sea);
        const pocket = (v) => drape(s, 0.372 + 0.069 * v, 913 - 115 * v, 3.1);
        wire(leg, pocket, 4.1, shadow, 16, [1, 0, 0]);
        wire(leg, (v) => drape(s, 0.372 + 0.069 * v, 913 - 115 * v, 6.7), 1.12, marine, 16, [1, 0, 0]);
        wire(leg, (v) => drape(s, 0.376 + 0.008 * v, 908 - 11 * v, 6.7), 2.21, orange, 4, [1, 0, 0], 14);
        if (detail)
          for (let i = 0; i < 3; i++) {
            surface(
              leg,
              5,
              1,
              (u, v) => drape(s, 0.245 + 0.054 * u + 0.014 * v, 668 - i * 12 + v * 6, 4.42),
              [stone, aqua, cloud][i],
              15,
            );
          }
      },
    );
  }
  function append(gear) {
    for (const s of [-1, 1]) {
      shorts(s, gear);
      buildShoe(s, gear);
    }
  }
  // One identical contact calculation for both LODs and all camera
  // angles. Never use the playback rate or camera to advance a foot.
  function support(s) {
    const samples = [];
    for (let j = 0; j <= 56; j++)
      for (const edge of [-1, 1]) {
        const p = mul(outsole(s, station(j / 56), edge), 0.001);
        const [x, , z] = p;
        const toe = smooth(-0.019, 0.021, 0.422 * (abs(x) - 0.118) + 0.907 * (z - 0.082));
        samples.push({ p, toe: 1 - Math.round((1 - toe) * 255) / 255 });
      }
    return samples;
  }
  const soles = [-1, 1].map((s) => ({ joint: (first(s) + 2) * 8, points: support(s) }));
  function clearance(bones, up) {
    let y = Infinity;
    for (const { joint, points } of soles) {
      const q = bones.subarray(joint, joint + 8),
        next = bones.subarray(joint + 8, joint + 16);
      for (const { p, toe } of points) {
        const t = toe === 0 ? q : toe === 1 ? next : blend(q, next, toe);
        y = min(y, dot(point(t, p), up));
      }
    }
    return y;
  }
  // Cache the skinning groups of the physical outsole and tread lugs.
  // Quick and detailed versions use the same tread. A flat deck only
  // needs the lowest transformed vertex, even on the rounded bevel.
  let underside, supportHulls;
  function outsoleHulls() {
    underside ??= treadGroups();
    return supportHulls;
  }
  function treadGroups() {
    const mesh = { ...S.CooldownHardware.builder(true), grip: true };
    for (const side of [-1, 1]) buildShoe(side, mesh);
    const { vertices: v, weights: w } = mesh.finish();
    // The walking solver can roll about exactly the same underside that
    // the rendering pass uses for its final plane clearance.
    supportHulls = Object.fromEntries([-1, 1].map((s) => [s, S.GaitRig.soleHull(s, v, w, true)]));
    const sets = new Map();
    for (let i = 0, k = 0; i < v.length; i += 12, k += 8) {
      if (v[i + 1] > 0.045 || w[k + 4] !== 0) continue;
      const joint = w[k + 1] * 8;
      const key = joint * 256 + w[k + 6];
      if (!sets.has(key)) sets.set(key, { joint, toe: w[k + 6] / 255, xyz: [] });
      sets.get(key).xyz.push(v[i], v[i + 1], v[i + 2]);
    }
    return Array.from(sets.values(), (g) => ({ ...g, xyz: Float32Array.from(g.xyz) }));
  }
  function heightOfTread(bones, up) {
    let low = Infinity;
    for (const { joint: j, toe, xyz: v } of (underside ??= treadGroups())) {
      const t = blend(bones.subarray(j, j + 8), bones.subarray(j + 8, j + 16), toe);
      const [a, b, c] = turn([-t[0], -t[1], -t[2], t[3]], up);
      const h = dot(point(t, [0, 0, 0]), up);
      for (let k = 0; k < v.length; k += 3) low = min(low, h + a * v[k] + b * v[k + 1] + c * v[k + 2]);
    }
    return low;
  }
  function fit(bones, rot, height) {
    const up = turn(rot, [0, 1, 0]);
    const shift = height === undefined ? -0.0016 - clearance(bones, up) : height - heightOfTread(bones, up);
    const delta = mul(up, shift);
    const q = [...mul(delta, 0.5), 0];
    for (let i = 0; i < S.ReachRig.joints * 8; i += 8) {
      const move = qmul(q, bones.subarray(i, i + 4));
      for (let j = 0; j < 4; j++) bones[i + 4 + j] += move[j];
    }
    return delta;
  }
  function contacts(bones, inverse) {
    const points = [];
    for (const side of [-1, 1]) {
      const j = 8 * (first(side) + 2);
      const foot = bones.subarray(j, j + 8),
        next = bones.subarray(j + 8, j + 16);
      for (const station of [-48, 104, 161]) {
        const p = mul(outsole(side, station, 0), 0.001);
        const t = smooth(-0.019, 0.021, 0.422 * (abs(p[0]) - 0.118) + 0.907 * (p[2] - 0.082));
        points.push(...turn(inverse, point(blend(foot, next, t), p)));
      }
    }
    return new Float32Array(points);
  }
  S.CooldownKit = Object.freeze({ append, buildShoe, support, outsoleHulls, fit, clearance, heightOfTread, contacts, shortsPoint: drape });
})(globalThis.HWMStudio);
