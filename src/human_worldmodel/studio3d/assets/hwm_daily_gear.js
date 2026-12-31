/* Two 3-axis recorders. +X is anatomical left in the bind pose.
 * Electromechanical housings illustrate the attachment sites. Millimetres
 * in the builder, metres in the posed skeleton and picking routines. */
(function (S) {
  'use strict';
  const H = S.CooldownGear,
    K = S.CooldownKit,
    G = S.GaitRig.skeleton;
  const { point, blend, first, smooth } = G,
    deck = H.deck;
  const dyes = [0x55e7cf, 0xffb25e],
    onyx = 0x122137,
    steel = 0x6c8795,
    ice = 0xd0e9e9;
  const centers = [
    [0, 1079, -1],
    [-88, 668, 1],
  ];
  const layouts = new Map(),
    adapted = new WeakMap();
  // Invert the front of the right short leg. The separate fabric,
  // leg trim and thigh surface are not coincident in bind space.
  function cloth(x, y) {
    let a = 0.113,
      b = 0.38;
    for (let i = 0; i < 13; i++) {
      const u = (a + b) * 0.5;
      if (K.shortsPoint(-1, u, y)[0] > x) a = u;
      else b = u;
    }
    return K.shortsPoint(-1, (a + b) * 0.5, y)[2];
  }
  const surfaces = [];
  function attach(gear, site, tailored) {
    const idx = site === 1 && tailored ? 2 : site;
    const [cx, cy, sign] = centers[site];
    const { detail, radial, block, bind } = gear;
    const joint = site === 0 ? 0 : first(-1);
    // The triangle index selects faces by their first vertex. Include
    // long torso faces that start well outside the recording patch.
    if (!surfaces[idx]) {
      const probe = S.ExerciseStepMask.envelope((cy - 170) * 0.001, 185, (cy + 170) * 0.001, -85);
      const skin = (x, y) => {
        const bare = probe(cx + sign * x, cy + y, site === 0 ? Math.PI : 0);
        return idx === 2 ? Math.max(bare, cloth(cx + x, cy + y) + 0.45) : bare;
      };
      let base = 0;
      for (let i = -24; i <= 24; i += 2) for (let j = -22; j <= 22; j += 2) base = Math.max(base, skin(i, j));
      surfaces[idx] = { skin, base: base + (idx === 2 ? 4.95 : 1.6) };
    }
    const { skin, base } = surfaces[idx];
    const depth = (x, y, z) => [cx + sign * x, cy + y, sign * z];
    const tangent = (x, y, z) => depth(x, y, base + z);
    const pad = (x, y, z) => {
      const foot = skin(x, y) + 0.36;
      return depth(x, y, foot + (Math.max(1.1, base - foot) * z) / 3);
    };
    const place = (dx, dy) => (x, y, z) => tangent(x + dx, y + dy, z);
    const reg =
      site === 0
        ? ([, y]) => {
            const t = smooth(0.953, 1.269, y);
            return [0, 1, 0, 1 - t, t];
          }
        : () => [joint, 0, 0, 1, 0];
    const tint = dyes[site];
    bind(reg, () => {
      block(joint, pad, 48, 42, 9, 0, 3, 0x506677, 0x314453, 15);
      block(joint, tangent, 38, 31, 7, -0.15, 1.45, tint, onyx, 15);
      block(joint, tangent, 34, 26, 5, 1, 5.9, ice, steel);
      block(joint, tangent, 31.5, 23, 4.2, 6.7, 1.28, onyx, 0x96a9a9, 15);
      block(joint, place(0, 7.5), 20, 1.1, 0.54, 7.93, 0.23, tint, tint, 15);
      for (let i = 0; i < 4; i++) {
        const size = [4, 9, 6, 3][i];
        block(joint, place(-7 + i * 2.65, -1.7), 1.6, size, 0.75, 7.98, 0.34, tint, tint, 15);
      }
      radial(
        joint,
        place(8, -1.6),
        [
          [0, 7.91],
          [2.65, 7.91, steel],
          [2.15, 8.14, steel],
          [1.52, 8.27, onyx],
          [0, 8.37, tint],
        ],
        detail ? 20 : 9,
        15,
      );
      if (detail)
        for (const side of [-1, 1]) {
          radial(
            joint,
            place(side * 13.2, -8),
            [
              [0, 7.93],
              [0.76, 7.93, 0x43596a],
              [0.63, 8.1, ice],
              [0, 8.1, steel],
            ],
            10,
            15,
          );
          for (let i = -4; i <= 4; i++) {
            block(joint, place(side * 19.95, i * 2.25), 2.3, 0.47, 0.22, 0.08, 0.39, 0x829fa4, steel, 15);
          }
        }
    });
    const xyz = tangent(0, 0, 8.5).map((v) => v * 0.001);
    return { xyz, joint, t: reg(xyz)[4] };
  }
  const top = (x, y, z) => (u, v, h) => [x + u, y + h, z - v];
  const face = (x, y, z) => (u, v, h) => [x + u, y + v, z + h];
  function platform(g) {
    const { radial, detail, block, surface } = g;
    const rim = detail ? 128 : 60;
    radial(
      deck,
      top(0, 0, 0),
      [
        [0, -47],
        [687, -47, onyx],
        [703, -42, steel],
        [705, -36, onyx],
        [705, -21, 0x2e4555],
        [704, -18, 0x6ed4c8],
        [704, -15, 0x6ed4c8],
        [704, -9, onyx],
        [699, -4, steel],
        [688, -2, 0x617781],
        [685, -1.6, 0x4d646f],
        [0, -1.6, 0x223b48],
      ],
      rim,
      15,
    );
    // Sample the disc interior so the live foot and torso shadows have
    // vertices to fall on. The edge markings are registered in the scene.
    surface(
      deck,
      detail ? 128 : 64,
      detail ? 42 : 21,
      (u, v) => {
        const r = 686 * (1 - 0.99999 * v),
          a = u * Math.PI * 2;
        return [r * Math.cos(a), -0.6, -r * Math.sin(a)];
      },
      0x314959,
      41,
    );
    for (let j = 0; j < (detail ? 72 : 24); j++) {
      const t = ((detail ? 5 : 15) * j * Math.PI) / 180;
      const major = j % (detail ? 6 : 2) === 0;
      const map = (u, v, z) => [
        (648 + v) * Math.cos(t) + u * Math.sin(t),
        z,
        -(648 + v) * Math.sin(t) + u * Math.cos(t),
      ];
      block(
        deck,
        map,
        major ? 4 : 2,
        major ? 33 : 13,
        1,
        -0.41,
        0.62,
        major ? 0x9bcecb : 0x5c717f,
        0x4c6575,
        15,
        false,
      );
    }
  }

  function chair({ block, radial, wire, detail }) {
    const seat = top(0, 0, -383);
    const good = detail ? 54 : 26;
    radial(
      deck,
      seat,
      [
        [0, 0],
        [178, 0, onyx],
        [199, 5, 0x183045],
        [199, 15, steel],
        [192, 18, 0x355361],
        [165, 24, onyx],
        [45, 40, steel],
        [29, 48, 0x8095a6],
        [29, 228, 0x61788f],
        [33, 230, onyx],
        [33, 348, 0x243646],
        [100, 368, steel],
        [0, 368, onyx],
      ],
      good,
    );
    block(deck, seat, 446, 380, 38, 358, 25, 0x425362, onyx);
    block(deck, seat, 456, 388, 40, 383, 46, 0x316176, 0x244054);
    block(deck, seat, 442, 374, 34, 416, 19, 0x476e7a, 0x3c6975);
    for (const s of [-1, 1]) {
      wire(deck, (t) => [s * 189, 361 + 380 * t, -516 - 81 * t], 12, 0x637e8b, 12, [0, 0, 1], 11, 10);
    }
    block(deck, face(0, 711, -637), 460, 194, 55, -14, 47, 0x2d5165, 0x1a3449);
    block(deck, face(0, 714, -601), 423, 170, 47, 0, 15, 0x3d6572, 0x3b5361);
    block(deck, face(0, 648, -575), 284, 4, 2, -12, 2, 0x66c2bf, steel);
  }
  function couch({ block, radial }) {
    block(deck, top(0, 0, 0), 734, 1800, 92, 0, 42, 0x254257, onyx);
    for (const s of [-1, 1]) {
      radial(
        deck,
        top(0, 0, 0.54 * s * 1000),
        [
          [0, 40],
          [97, 40, onyx],
          [69, 61, steel],
          [48, 85, 0x365167],
          [48, 252, 0x3d6274],
          [117, 308, steel],
          [0, 311, onyx],
        ],
        22,
      );
    }
    block(deck, top(0, 0, 0), 822, 1980, 68, 301, 33, steel, onyx);
    block(deck, top(0, 0, 0), 842, 1990, 64, 334, 77, 0x607e8c, 0x3c6272);
    block(deck, top(0, 0, -701), 483, 448, 96, 410, 35, 0xabc6cc, 0x7798a2);
    for (const s of [-1, 1]) block(deck, top(s * 420, 357, 0), 7, 1710, 3, 0, 7, 0x5ce4d0, dyes[0]);
  }
  function base(type, kit, detail) {
    const key = [type, kit, detail].join('/');
    if (layouts.has(key)) return layouts.get(key);
    const g = H.builder(detail);
    const add = type !== 'stairs' && type !== 'cycle';
    if (add && type !== 'open') {
      if (type === 'lie') couch(g);
      else {
        platform(g);
        if (type === 'sit') chair(g);
      }
    }
    const start = g.size();
    const lumbar = attach(g, 0, false);
    const end = g.size();
    const leg = attach(g, 1, kit && type !== 'cycle');
    const shoe = g.size();
    if (add && kit) {
      if (type === 'lie') K.append({ ...g, grip: false });
      else K.append({ ...g, grip: true });
    }
    const mesh = g.finish(),
      v = mesh.vertices;
    const ground = [];
    for (let j = 0; j < start; j++) {
      const k = j * 12;
      if (v[k + 10] >> 12 === 41) {
        v[k + 6] = v[k + 2];
        v[k + 7] = v[k + 1];
        ground.push(k);
      }
    }
    if (ground.length) mesh.treads = Uint32Array.from(ground);
    mesh.shoe = shoe;
    mesh.sites = [lumbar, leg];
    mesh.triangles = mesh.indices.length / 3;
    mesh.vent = H.registration(mesh, start, end);
    const val = { mesh, start, end };
    layouts.set(key, val);
    return val;
  }
  const concat = (a, b) => {
    const v = new a.constructor(a.length + b.length);
    v.set(a);
    v.set(b, a.length);
    return v;
  };
  function outfit(type, kit, detail, other = null) {
    const { mesh, start, end } = base(type, kit, detail);
    if (!other) return mesh;
    let instances = adapted.get(other);
    if (!instances) {
      instances = new Map();
      adapted.set(other, instances);
    }
    if (!instances.has(detail)) {
      const { count } = other;
      const combined = {
        ...other,
        count: count + mesh.count,
        sites: mesh.sites,
        vertices: concat(other.vertices, mesh.vertices),
        weights: concat(other.weights, mesh.weights),
        indices: concat(
          other.indices,
          mesh.indices.map((i) => i + count),
        ),
      };
      combined.vent = H.registration(combined, count + start, count + end);
      combined.triangles = combined.indices.length / 3;
      instances.set(detail, combined);
    }
    return instances.get(detail);
  }
  function markers(pose, chest) {
    const bone = (j) => pose.bones.subarray(j * 8, j * 8 + 8);
    return pose.props.sites.map(({ xyz, joint, t }, i) => {
      if (i === 1) return point(bone(joint), xyz);
      const dx = [];
      S.Thorax.field(S.Body.anatomy().byId[1781], ...xyz, dx);
      const pos = xyz.map((x, j) => x + dx[j] + chest.t * dx[j + 3]);
      return point(blend(bone(0), bone(1), t), pos);
    });
  }
  S.DailyGear = Object.freeze({ outfit, markers });
})(globalThis.HWMStudio);
