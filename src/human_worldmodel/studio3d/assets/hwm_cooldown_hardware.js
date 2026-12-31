/* Articulated treadmill, four wired surface contacts and bilateral cuff.
 * Original display hardware. Positions use the bind anatomy in mm before
 * conversion to metres. These are not CAD files for a clinical device. */
(function (S) {
  'use strict';
  const G = S.GaitRig;
  const { add, sub, mul, unit, cross, smooth, turn, point, qx, qmul, transform } = G.skeleton;
  const { PI, cos, sin } = Math,
    tau = 2 * PI;
  const zero = [0, 0, 0],
    mm = (v) => mul(v, 0.001);
  const deck = S.ReachRig.joints,
    belt = deck + 1,
    roller = belt + 1,
    feet = roller + 2;
  const sectors = 16,
    cells = feet + 2,
    count = cells + sectors;
  const on = (pose, j, p) => point(pose.bones.subarray(8 * j, 8 * j + 8), p);
  // Inside the running lane the highest surface is the transverse stripe.
  const stripe = -0.0016;
  const pitch = 0.115,
    radius = 0.046,
    depth = 0.82;
  const navy = 0x20374e,
    graphite = 0x1c2938,
    ink = 0x09131f,
    rubber = 0x14202a,
    edge = 0x678195,
    silver = 0x9fb1bb,
    metal = 0x506574,
    aqua = 0x5fe8ce,
    teal = 0x12958e,
    blue = 0x2d647f,
    ice = 0xd3e9ed,
    snow = 0xf6f6ed,
    gold = 0xfbb258,
    tomato = 0xdf4e38;
  const circle = (u, r) => [r * cos(tau * u), r * sin(tau * u)];
  const lerp = (a, b, t) => a + (b - a) * t;
  function rounded(w, h, r, t) {
    const a = t - Math.floor(t),
      sector = Math.floor(a * 4);
    const u = (a * 4 - sector) * 2,
      x = w / 2 - r,
      y = h / 2 - r;
    const angle = (PI / 2) * (sector + Math.min(1, u));
    const xi = [x, -x, -x, x, x],
      yi = [y, y, -y, -y, y];
    const f = Math.max(0, u - 1);
    return [
      lerp(xi[sector], xi[sector + 1], f) + r * cos(angle),
      lerp(yi[sector], yi[sector + 1], f) + r * sin(angle),
    ];
  }
  // The same patches, material IDs and quantized weights drive WebGL and Canvas.
  function builder(detail) {
    const { patch, count: size, pack } = S.ReachProps.surface();
    const bands = [];
    let trackShadow;
    function shadowed(draw) {
      const first = size();
      draw();
      trackShadow = [first, size()];
    }
    function surface(j, m, n, at, c, mat = 11, ao = 0.97) {
      patch(zero, j, m, n, (u, v) => mm(at(u, v)), c, mat, ao);
    }
    function wire(j, path, r, c, n = 12, axis = [0, 0, 1], mat = 15, k = 8) {
      surface(
        j,
        detail ? k : 5,
        detail ? n : Math.max(2, Math.ceil(n / 2)),
        (u, v) => {
          const tangent = unit(sub(path(v + 0.0008), path(v - 0.0008)));
          const normal = unit(cross(tangent, axis)),
            side = cross(tangent, normal);
          const radial = typeof r === 'function' ? r(v) : r;
          return add(path(v), add(mul(normal, radial * cos(tau * u)), mul(side, radial * sin(tau * u))));
        },
        c,
        mat,
      );
    }
    // Rounded rectangle or circular profile in an arbitrary oriented frame.
    function shell(j, map, curve, profile, n, mat) {
      for (let i = 1; i < profile.length; i++) {
        const [r0, h0] = profile[i - 1],
          [r, h, c, m = mat, a = 0.97] = profile[i];
        surface(
          j,
          n,
          1,
          (u, v) => {
            const [x, y] = curve(u, Math.max(0.00001, lerp(r0, r, v)));
            return map(x, y, lerp(h0, h, v));
          },
          c,
          m,
          a,
        );
      }
    }
    function block(j, map, w, h, r, z, t, c, side = c, mat = 11, fine = detail) {
      r = Math.min(w / 2, h / 2, r);
      const lip = Math.min(0.33 * t, r * 0.47, Math.max(0.45, r * 0.24));
      const k = 1 - (lip / Math.min(w, h)) * 2;
      const curve = (u, v) => rounded(w * v, h * v, r * v, u);
      const profile = fine
        ? [
            [0, z],
            [k, z, side],
            [1, z + lip, side],
            [1, z + t - lip, side],
            [k, z + t, c],
            [0, z + t, c],
          ]
        : [
            [0, z],
            [1, z, side],
            [1, z + t, side],
            [0, z + t, c],
          ];
      shell(j, map, curve, profile, fine ? 32 : 8, mat);
    }
    function radial(j, map, profile, m = detail ? 48 : 18, mat = 11) {
      shell(j, map, circle, profile, m, mat);
    }
    // Write skinning influences once after packing, not per animation frame.
    function bind(fn, draw) {
      const a = size();
      draw();
      bands.push([a, size(), fn]);
    }
    function finish() {
      const mesh = pack();
      mesh.trackShadow = trackShadow;
      const { vertices: v, weights: w } = mesh;
      for (const [start, end, fn] of bands)
        for (let i = start; i < end; i++) {
          const [a, b, c, ab, bc] = fn(v.subarray(12 * i, 12 * i + 3));
          const x = Math.round(255 * ab),
            y = Math.min(255 - x, Math.round(255 * bc));
          w.set([a, b, c, 0, x, y, 255 - x - y, 0], 8 * i);
        }
      return mesh;
    }
    return { surface, wire, block, radial, bind, detail, finish, size, shadowed };
  }
  const top = (x, y, z) => (a, b, h) => [x + a, y + h, z - b];
  const face = (x, y, z) => (a, b, h) => [x + a, y + b, z + h];
  const flank = (x, y, z, s) => (a, b, h) => [x + s * h, y + b, z - s * a];
  const bottomOffset = (i) => (i === 0 ? -0.707 : 0.707);
  function treadmill({ surface, block, radial, bind, detail, shadowed }) {
    // Crown at y=0 in the walking frame. Three textured fields and seam
    // landmarks move against the feet. Covers hide the two return seams.
    block(deck, top(0, -127, 0), 638, 1740, 37, 0, 63, graphite, edge, 14);
    block(deck, top(0, -122, 0), 579, 1646, 16, 0, 115, ink, graphite, 15);
    shadowed(() =>
      surface(
        deck,
        detail ? 46 : 25,
        detail ? 121 : 68,
        (u, v) => [(u - 0.5) * 556, -1.8, (0.5 - v) * 1640],
        0x2a3a47,
        15,
      ),
    );
    for (let i = -6; i <= 7; i++) {
      const z = i * pitch * 1000;
      surface(belt, 1, 1, (u, v) => [(u - 0.5) * 549, stripe * 1000, z - 2 * v], 0x131e29, 15);
      for (const s of [-1, 1]) {
        surface(belt, 1, 1, (u, v) => [s * (238 + u * 35), -0.89, z - 5 * v - 27 * (1 - u)], 0x568087, 15);
        if (detail)
          for (let k = 1; k < 4; k++)
            surface(belt, 1, 1, (u, v) => [s * (201 + u * 13), -1.1, z - 24 * k - 4 * v], 0x54666e, 15);
      }
    }
    for (const [index, s] of [-1, 1].entries()) {
      const r = radius * 1000,
        z = depth * 1000 * s;
      radial(
        roller + index,
        flank(0, -48, z, 1),
        [
          [0, -366],
          [18, -366, edge],
          [22, -362, silver],
          [23, -351, graphite],
          [23, -326, navy],
          [38, -326, metal],
          [42, -306, edge],
          [r, -280, rubber],
          [r, 280, rubber],
          [42, 306, edge],
          [38, 326, metal],
          [23, 326, graphite],
          [23, 351, graphite],
          [22, 362, silver],
          [18, 366, metal],
          [0, 366, ink],
        ],
        detail ? 48 : 16,
        14,
      );
      const height = index ? 42 : 20;
      block(deck, top(0, -87, s * 863), 690, 192, 35, 0, 87 + height, navy, metal, 14);
      block(deck, top(0, height - 0.6, s * 868), 542, 133, 18, 0, 2.6, graphite, ink, 15);
      if (detail)
        for (let k = -9; k <= 9; k++)
          block(deck, top(22 * k, height + 1, s * 873), 9, 79, 4, 0, 1.9, ink, edge, 15, false);
      for (const dir of [-1, 1]) {
        const x = dir * 356;
        radial(
          deck,
          flank(x, -48, z, dir),
          [
            [24, -11],
            [32, -11, graphite],
            [31, -3, metal],
            [24, -3, edge],
            [24, -11, ink],
          ],
          detail ? 32 : 12,
          14,
        );
        for (let k = 0; k < 3; k++) {
          const phi = (k * tau) / 3;
          surface(
            roller + index,
            2,
            1,
            (u, v) => {
              const [a, b] = circle(phi / tau + 0.029 * u, 8 + 7 * v);
              return [dir * 366.5, -48 + b, z + a];
            },
            k === 0 ? gold : silver,
          );
        }
        const foot = feet + index;
        block(
          foot,
          top(dir * 290, -215, bottomOffset(index) * 1000),
          107,
          126,
          18,
          0,
          54,
          metal,
          graphite,
          14,
        );
        block(foot, top(dir * 290, -223, bottomOffset(index) * 1000), 115, 139, 21, 0, 11, ink, rubber, 15);
        // Two ends of a sliding lift column, anchored to base and deck.
        bind(
          (p) => [foot, deck, 0, p[1] < -0.137 ? 1 : 0, p[1] < -0.137 ? 0 : 1],
          () => {
            radial(
              deck,
              (a, b, h) => [dir * 290 + a, h, b + 1000 * bottomOffset(index)],
              [
                [27, -161],
                [27, -158, graphite],
                [24, -158, edge],
                [24, -112, silver],
                [28, -110, metal],
                [28, -90, ink],
              ],
              20,
              14,
            );
          },
        );
      }
      block(deck, top(s * 317, -105, 0), 77, 1840, 29, 0, 120, edge, graphite, 14);
      block(deck, top(s * 319, 12, 0), 68, 1664, 10, 0, 9, rubber, edge, 15);
      block(deck, top(s * 285, 13, 0), 5, 1588, 2, 0, 5, aqua, teal, 11, false);
      for (let i = 0; i < 3; i++) {
        const x = s * (305 + i * 14);
        block(deck, top(x, 20, -7), 6, 1562, 3, 0, 4, metal, graphite, 15, false);
      }
      for (let j = -4; j <= 4; j++) {
        const z = j * 187;
        block(deck, flank(s * 356, -51, z, s), 130, 16, 8, -3, 6, ink, metal, 15, false);
        if (detail)
          block(deck, flank(s * 360, -51, z, s), 90, 4, 2, -2, 3, j < 3 ? teal : gold, edge, 14, false);
      }
      if (detail) {
        for (const z of [-777, -461, 0, 475, 777])
          for (const y of [-84, -17])
            radial(
              deck,
              flank(s * 354, y, z, s),
              [
                [10, -2],
                [10, 3, ink],
                [7, 4, edge],
                [4, 4, silver],
                [4, 3, graphite],
                [0, 3, ink],
              ],
              12,
              14,
            );
      }
    }
  }

  const hub = [0, 1150, 148];
  const pads = [
    [-92, 1363, snow],
    [92, 1363, graphite],
    [-91, 1055, 0x2abb91],
    [91, 1055, tomato],
  ];
  let torso;
  function contacts({ detail, bind, surface, wire, radial, block }) {
    const at = (torso ??= S.ExerciseStepMask.envelope(0.98, 154, 1.445));
    const n = detail ? 48 : 18;
    // Match the torso's pelvis/thorax blend. The slack leads and strain
    // reliefs are attached to the same two bones as the adjacent skin.
    bind(
      (p) => {
        const q = smooth(0.953, 1.269, p[1]);
        return [0, 1, 0, 1 - q, q];
      },
      () => {
        for (const [x, y, tint] of pads) {
          const s = Math.sign(x),
            t = y > 1200 ? 1 : -1;
          const inner = at(x, y);
          const normal = unit([at(x - 2, y) - at(x + 2, y), at(x, y - 2) - at(x, y + 2), 4]);
          const tangent = unit(cross([0, 1, 0], normal)),
            across = cross(normal, tangent);
          const origin = [x, y, inner];
          const flat = (a, b, d) => add(origin, add(mul(normal, d), add(mul(tangent, a), mul(across, b))));
          const pad = (a, b, d) => {
            const [px, py] = flat(a, b, 0);
            const p = [px, py, at(px, py)];
            return add(p, mul(normal, d));
          };
          radial(
            0,
            pad,
            [
              [19, -1],
              [19, 2, edge],
              [18.55, 2.7, ice],
              [12.5, 2.9, snow],
              [11.8, 2.9, silver],
              [8, 3.1, ice],
              [0.1, 3.2, ice],
            ],
            n,
            15,
          );
          radial(
            0,
            flat,
            [
              [7, 1.3],
              [7, 4.8, metal],
              [6.2, 5.6, silver],
              [4.3, 6.1, edge],
              [4.3, 8.2, ink],
              [9, 8.3, graphite],
              [9, 11.3, graphite],
              [8, 12.8, tint],
              [4.6, 13.9, tint],
              [3.5, 14.1, silver],
              [0, 14.3, navy],
            ],
            n,
          );
          if (detail) {
            for (let k = 0; k < 15; k++)
              surface(
                0,
                3,
                1,
                (u, v) => {
                  const [a, b] = circle((k + v * 0.28) / 15, 13.5 + 2.6 * u);
                  return pad(a, b, 3.25);
                },
                k % 5 === 0 ? teal : silver,
                15,
              );
          }
          const a = flat(0, 0, 10),
            b = add(hub, [s * (t > 0 ? 13 : 19), t * 17, 4]);
          function path(v) {
            const p = a.map((q, i) => lerp(q, b[i], v));
            const slack = sin(v * PI);
            p[0] -= s * slack * (t > 0 ? 13 : 8);
            p[1] -= slack * 24;
            p[2] += slack * (t > 0 ? 20 : 17);
            p[2] = Math.max(p[2], at(p[0], p[1]) + 5);
            return p;
          }
          wire(0, path, 1.62, t > 0 ? graphite : edge, 26);
          for (const end of [false, true]) {
            const u = (end ? Math.abs(y - 1150) - 18 : 7) / Math.abs(y - 1150);
            const tail = (v) => path(u + (end ? -1 : 1) * v * (t > 0 ? 0.05 : 0.094));
            wire(0, tail, (t2) => lerp(3.12, 2.27, t2), end ? navy : tint, 4);
          }
        }
        // A small wearable junction keeps all four illustrative leads local.
        const panel = face(...hub);
        block(0, panel, 55, 44, 12, -9, 13, graphite, ink, 15);
        block(0, panel, 51, 40, 10, 3, 5, navy, edge, 14);
        block(0, panel, 43, 31, 8, 7, 3, ink, metal);
        const wave = [
          [-17, 0],
          [-12, 0],
          [-10, 2],
          [-8, 0],
          [-5, 0],
          [-3, -4],
          [0, 9],
          [2, -7],
          [4, 0],
          [8, 0],
          [11, 3],
          [14, 0],
          [17, 0],
        ];
        for (let i = 1; i < wave.length; i++) {
          const [x, y] = wave[i - 1],
            [x1, y1] = wave[i];
          wire(0, (v) => panel(lerp(x, x1, v), lerp(y, y1, v), 10.6), 0.8, aqua, 1);
        }
        for (const x of [-16, -12, -8])
          radial(
            0,
            (a, b, h) => panel(x + a, 10 + b, h),
            [
              [1.1, 9.4],
              [1.1, 10.6, x === -8 ? gold : edge],
              [0, 10.6, x === -8 ? gold : edge],
            ],
            8,
          );
      },
    );
  }
  // Sixteen radial translations, blended continuously around the arm,
  // taper to the two seams and to zero on the inner contact surface.
  function cell(arm, p) {
    const [x, h, z] = arm.local(p);
    const u = (Math.atan2(z + 9, -6 - x) / tau + 1) * sectors;
    const a = Math.floor(u),
      k = a % sectors,
      alpha = u - a;
    const base = arm.wrap(u / sectors, h);
    const r = Math.hypot(x + 6, z + 9) - Math.hypot(base[0] + 6, base[2] + 9);
    const amount = smooth(1.25, 6.8, r) * smooth(38, 69, h) * (1 - smooth(130, 159, h));
    return [cells + k, cells + ((k + 1) % sectors), arm.pivot, amount * (1 - alpha), amount * alpha];
  }
  const dialU = 0.086;
  function band(arm, { detail, bind, surface, radial, block, wire }) {
    const j = arm.pivot,
      n = detail ? 112 : 48,
      sleeve = (u, h, r) => arm.wrap(u, h, r);
    const at = (u, h, r) => mul(arm.world(...sleeve(u, h, r)), 1000);
    const screen = (x, y, d) => at(dialU + x / 350, 102 + y, d);
    const rows = [
      [38, 2.1],
      [160, 2.1, ink],
      [161, 4.7, rubber],
      [160, 6.4, edge],
      [157.4, 7, navy],
      [155, 7.2, aqua],
      [151.5, 7.3, graphite],
      [46, 7.3, 0x21475f],
      [43, 7, blue],
      [40, 7.1, aqua],
      [37, 6, navy],
      [37, 4.2, edge],
      [38, 2.1, rubber],
    ];
    bind(
      (p) => cell(arm, p),
      () => {
        for (let k = 1; k < rows.length; k++) {
          const [y, r, c] = rows[k],
            [h, l] = rows[k - 1];
          const wide = Math.abs(y - h) > 50;
          surface(j, n, wide ? (detail ? 24 : 11) : 1, (u, v) => at(u, lerp(h, y, v), lerp(l, r, v)), c, 15);
        }
        for (const y of [47.8, 150.1]) {
          wire(j, (v) => at(v, y, 7.66), 0.64, rubber, 112, [0, 1, 0]);
          if (detail)
            for (let k = 0; k < 86; k++)
              surface(j, 2, 1, (u, v) => at((k + 0.57 * u) / 86, y + 1.4 + v * 0.83, 7.96), silver, 15);
        }
        // Overlap, binder, woven strap and printed index marks.
        for (const [a, b, h, t, r, c] of [
          [-0.193, 0.248, 53, 146, 8, navy],
          [-0.18, 0.233, 55, 144, 8.43, 0x2c536d],
          [0.212, 0.234, 55, 144, 8.8, ink],
          [0.212, 0.221, 55, 144, 9.1, teal],
          [-0.162, -0.041, 62, 133, 9.0, rubber],
          [-0.153, -0.05, 64, 131, 9.6, graphite],
        ])
          surface(
            j,
            detail ? 46 : 21,
            detail ? 21 : 11,
            (u, v) => at(lerp(a, b, u), lerp(h, t, v), r),
            c,
            15,
          );
        if (detail)
          for (let k = 0; k < 11; k++) {
            const h = 68 + k * 5.9;
            surface(
              j,
              10,
              2,
              (u, v) => at(-0.146 + u * (k % 5 === 0 ? 0.082 : 0.046), h + 1.31 * v, 10.4),
              k % 5 === 0 ? gold : edge,
              11,
            );
          }
        block(j, screen, 48, 74, 10, 7.9, 6.7, metal, ink, 15);
        block(j, screen, 45, 71, 9, 13.1, 5.4, navy, edge, 14);
        block(j, screen, 39, 65, 6, 17.8, 2.5, ink, blue);
        radial(
          j,
          (x, y, r) => screen(x, y + 5, r),
          [
            [17, 19],
            [17, 21, edge],
            [16, 21.4, ice],
            [14.8, 21.4, metal],
            [14.4, 22.1, navy],
            [0, 22.3, graphite],
          ],
          detail ? 72 : 32,
        );
        for (let i = 0; i < 32; i++) {
          const l = i % 4 === 0 ? 4 : 2;
          surface(
            j,
            1,
            1,
            (u, v) => {
              const [x, y] = circle((i + 0.62 * v) / 32, 13.8 - u * l);
              return screen(x, y + 5, 22.9);
            },
            i < 22 ? aqua : i < 27 ? gold : edge,
          );
        }
        radial(
          j,
          (x, y, r) => screen(x, y + 5, r),
          [
            [4.3, 21],
            [4.3, 23.7, edge],
            [3, 24, ice],
            [0, 24, teal],
          ],
          detail ? 24 : 12,
        );
        for (let i = 0; i < 3; i++) {
          const x = (i - 1) * 8;
          radial(
            j,
            (a, b, r) => screen(x + a, -20 + b, r),
            [
              [2.2, 20],
              [2.3, 21.7, metal],
              [1.6, 22, ink],
              [0, 22.3, [gold, aqua, teal][i]],
            ],
            detail ? 16 : 8,
          );
        }
        if (detail) {
          for (const x of [-18, 18])
            for (const y of [-29, 29]) {
              radial(
                j,
                (a, b, r) => screen(x + a, y + b, r),
                [
                  [1.55, 18.7],
                  [1.6, 21.9, silver],
                  [0.87, 22, edge],
                  [0, 22, ink],
                ],
                10,
                14,
              );
            }
          for (let i = 0; i < 5; i++) {
            surface(j, 4, 1, (u, v) => screen(-9 + i * 4 + 2.8 * u, 27 + 1.7 * v, 21.2), teal, 15);
          }
        }
        for (const h of [54, 74]) {
          const axis = arm.pickup(h);
          radial(
            j,
            (a, b, r) => at(axis + a / 333, h + b, r),
            [
              [8, 1.6],
              [8, 8.5, metal],
              [6.69, 8.97, gold],
              [6.2, 8.97, edge],
              [4.9, 9.9, navy],
              [0, 10, rubber],
            ],
            detail ? 32 : 16,
          );
          wire(
            j,
            (v) =>
              at(lerp(axis, 0.146, v), h + (94 - h) * v - 12 * sin(PI * v), 10.5 + 4 * sin(PI * v) + 5 * v),
            1.5,
            graphite,
            31,
            [0, 1, 0],
          );
        }
      },
    );
  }

  // Medical equipment attached to the front of the thorax must move
  // with each breath *before* the walk transform. Leave all ID 4095 props
  // outside that span alone. In particular the deck is not living tissue.
  function registration(item, first, end) {
    const { vertices: v } = item;
    const offsets = new Float32Array(6 * item.count);
    const skin = S.Body.anatomy().byId[1781];
    for (let j = first; j < end; j++) {
      const i = j * 12;
      S.Thorax.field(skin, v[i], v[i + 1], v[i + 2], offsets, j * 6);
    }
    let output;
    function project(source, chest) {
      if (!chest) return source;
      output ??= { ...source, vertices: v.slice() };
      // Only update the registered span on a breath.
      for (let i = first * 12, k = first * 6; i < end * 12; i += 12, k += 6) {
        for (let j = 0; j < 3; j++)
          output.vertices[i + j] = v[i + j] + offsets[k + j] + offsets[k + 3 + j] * chest.t;
      }
      return output;
    }
    return { offsets, project, first, end };
  }
  const meshes = new Map();
  function mesh(side = -1, detail = false, mode = 'body') {
    const arm = S.CooldownArm.forSide(side);
    const k = [mode === 'deck' ? 0 : side, detail, mode === 'pads' ? 'cuff' : mode].join('/');
    if (meshes.has(k)) return meshes.get(k);
    const gear = builder(detail);
    let first = 0,
      end = 0;
    const track = mode === 'training' || mode === 'shoes' || mode === 'soles';
    if (track) gear.grip = true;
    if (mode === 'body' || mode === 'deck' || track) treadmill(gear);
    if (mode === 'body' || mode === 'training') S.CooldownKit.append(gear);
    if (mode === 'shoes' || mode === 'soles') {
      gear.soleOnly = mode === 'soles';
      for (const s of [-1, 1]) S.CooldownKit.buildShoe(s, gear);
    }
    if (mode !== 'deck' && !track) {
      if (!['body', 'cuff', 'pads'].includes(mode)) throw new RangeError('view');
      first = gear.size();
      contacts(gear);
      end = gear.size();
      band(arm, gear);
    }
    const item = gear.finish();
    if (end > first) item.vent = registration(item, first, end);
    meshes.set(k, item);
    return item;
  }
  function wear(kin, fill, side = -1, detail = false, mode = 'body') {
    const { pose, angle, travel } = kin,
      arm = S.CooldownArm.forSide(side);
    if (!Number.isFinite(fill) || fill < 0 || fill > 1 || !Number.isFinite(travel) || !Number.isFinite(angle))
      throw new RangeError('motion');
    const rot = qx((-angle * PI) / 180);
    const bones = new Float32Array(count * 8);
    bones.set(pose.bones);
    const track = mode === 'training' || mode === 'shoes' || mode === 'soles';
    // Preserve the flight height of the two bare feet in the running rig.
    // A walking-only contact constraint would pin one shoe to the belt.
    if (track && !(Number.isFinite(kin.clearance) && kin.clearance >= 0)) throw new RangeError('clearance');
    const height = track ? kin.clearance + stripe + 0.00005 : undefined;
    const offset = mode === 'deck' ? zero : S.CooldownKit.fit(bones, rot, height);
    bones.set(transform(rot, zero, zero), 8 * deck);
    const shift = travel % pitch;
    bones.set(transform(rot, zero, turn(rot, [0, 0, -(shift < 0 ? shift + pitch : shift)])), 8 * belt);
    // A descending deck pivots about the front support. Keep all four
    // pads on a common horizontal plane, below both ends of the belt.
    const ground = turn(rot, [0, -0.161, bottomOffset(angle < 0 ? 1 : 0)])[1] - 0.062;
    for (let i = 0; i < 2; i++) {
      const pivot = [0, -0.048, (2 * i - 1) * depth];
      bones.set(transform(qmul(rot, qx(-travel / radius)), pivot, turn(rot, pivot)), (roller + i) * 8);
      const foot = [0, -0.161, bottomOffset(i)];
      const target = turn(rot, foot);
      target[1] = ground + 0.062;
      bones.set(transform([0, 0, 0, 1], foot, target), 8 * (feet + i));
    }
    const anchor = bones.subarray(8 * arm.pivot, 8 * arm.pivot + 8);
    for (let i = 0; i < sectors; i++) {
      const phi = (i * tau) / sectors;
      const normal = add(mul(arm.outward, cos(phi)), mul(arm.front, sin(phi)));
      const moved = point(anchor, mul(normal, 0.0048 * fill));
      bones.set(transform([...anchor.slice(0, 4)], zero, moved), 8 * (cells + i));
    }
    const props = mesh(side, detail, mode);
    const contacts = props.trackShadow ? S.CooldownKit.contacts(bones, qx((angle * PI) / 180)) : null;
    const markers = pose.markers.map((row) =>
      Object.fromEntries(
        Object.entries(row).map(([k, p]) => [k, typeof p === 'boolean' ? p : add(p, offset)]),
      ),
    );
    return {
      ...pose,
      bones,
      props,
      markers,
      contacts,
      coordinates: G.skeleton.coordinates(bones),
      offset,
      ground,
      fill,
      side,
      closeMask: mode !== 'deck' && mode !== 'shoes' && mode !== 'soles',
      plainKit: track,
    };
  }
  function leads(pose, c) {
    const pos = mm(hub),
      b = pose.bones;
    // Use the same quantized trunk weight as the central cable junction.
    const w = Math.round(255 * smooth(0.953, 1.269, pos[1])) / 255;
    const q = G.skeleton.blend(b.subarray(0, 8), b.subarray(8, 16), w);
    if (!c) return point(q, pos);
    const delta = [];
    S.Thorax.field(S.Body.anatomy().byId[1781], ...pos, delta);
    return point(
      q,
      pos.map((x, j) => x + delta[j] + delta[3 + j] * c.t),
    );
  }
  function anchors(pose, h = 64, c = null) {
    const arm = S.CooldownArm.forSide(pose.side);
    const p = arm.section(h).metrics.center;
    return {
      cuff: arm.attach(pose, arm.world(-6, 100, -9)),
      dial: arm.attach(pose, arm.sleeve(dialU, 107, 24 + pose.fill * 4.8)),
      artery: arm.attach(pose, p),
      hub: leads(pose, c),
      heart: on(pose, 1, [0.037, 1.236, 0.025]),
      pads: on(pose, 1, [0, 1.21, 0.122]),
      toe: on(pose, deck, [0, 0, 0.53]),
      belt: on(pose, belt, [0.25, 0, 0.36]),
      tip: on(pose, deck, [0, 0.04, 0.937]),
    };
  }
  S.CooldownHardware = Object.freeze({
    builder,
    registration,
    wear,
    anchors,
    mesh,
    deck,
    belt,
    roller,
    feet,
    cells,
    count,
    pitch,
    stripe,
    radius,
    depth,
    sectors,
    pads,
  });
})(globalThis.HWMStudio);
