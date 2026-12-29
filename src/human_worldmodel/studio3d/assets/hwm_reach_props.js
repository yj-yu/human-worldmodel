/* Local, procedural scene objects in metres. Scene meshes use the same
 * camera, depth, lighting and rigid transforms as the articulated atlas.
 * All drinks and foods here are illustrations, not dose measurements. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    cache = new Map();
  const { add, unit, sub, cross } = S.GaitRig.skeleton;
  const TAU = 2 * Math.PI,
    still = 25,
    held = 26;
  const dayBase = Object.freeze([0, -0.025, -0.139]);
  const seat = 0.385,
    top = 0.682,
    shift = [0, -0.392, -0.135];
  const vessel = Object.freeze({
    glass: { r: 0.033, h: 0.062 },
    cup: { r: 0.038, h: 0.043 },
    apple: { r: 0.037, h: 0.037 },
    food: { r: 0.035, h: 0.023 },
  });
  function surface() {
    const vertex = [],
      index = [],
      weights = [];
    function patch(center, joint, slices, rows, position, color, material = 11, ao = 0.97) {
      const start = vertex.length / 12,
        eps = 0.0001;
      for (let i = 0; i <= rows; i++) {
        for (let j = 0; j <= slices; j++) {
          const u = j / slices,
            v = i / rows;
          const p = position(u, v),
            x = sub(position(u + eps, v), position(u - eps, v)),
            y = sub(position(u, v + eps), position(u, v - eps));
          const n = unit(cross(x, y)),
            rgb = typeof color === 'function' ? color(u, v) : color;
          vertex.push(...add(center, p), ...n, 0, 1, 0, rgb, material * 4096 + 4095, ao);
          weights.push(joint, 0, 0, 0, 255, 0, 0, 0);
          if (i && j) {
            const a = start + i * (slices + 1) + j,
              b = a - slices - 1;
            index.push(b - 1, b, a, a, a - 1, b - 1);
          }
        }
      }
    }
    function pack(liquid = 0) {
      return {
        vertices: new Float32Array(vertex),
        indices: new Uint32Array(index),
        count: vertex.length / 12,
        weights: new Uint8Array(weights),
        liquid,
      };
    }
    return { patch, pack, count: () => vertex.length / 12 };
  }
  function build(shape, room) {
    if (shape !== 'empty' && !Object.hasOwn(vessel, shape)) throw new RangeError('prop');
    const { patch, pack, count } = surface();
    let liquid = 0;
    // Piecewise profile, individual material bands at the lip and foot.
    function lathe(center, segments, joint = held, n = 64, material = 11) {
      for (let i = 1; i < segments.length; i++) {
        const [r0, h0] = segments[i - 1],
          [r1, h1, c, ambient] = segments[i];
        patch(
          center,
          joint,
          n,
          1,
          (u, v) => {
            const r = Math.max(1e-6, r0 + v * (r1 - r0)),
              y = h0 + v * (h1 - h0);
            return [r * Math.sin(u * TAU), y, r * Math.cos(u * TAU)];
          },
          c,
          material,
          ambient,
        );
      }
    }
    function disc(center, r, y0, y1, color, edge, support = still) {
      lathe(
        center,
        [
          [0, y0],
          [r - 0.003, y0, color, 0.68],
          [r, y0 + 0.002, edge],
          [r, y1 - 0.002, color],
          [r - 0.002, y1, edge],
          [0, y1, color],
        ],
        support,
        48,
      );
    }
    const origin = [0, 0, 0],
      edge = 0x879bab,
      bronze = 0xe9bc73,
      sea = 0x1a928f,
      ink = 0x283f54;
    if (room === 'tray' || room === 'stool') {
      // The day rig moves the tray frame relative to the original dining
      // table. Its planted soles put the floor at -25 mm. The cushion's
      // upper surface meets the loaded skin at 364 mm above that floor.
      const base = dayBase;
      disc(base, 0.174, 0, 0.015, 0x1f3346, 0x475f72);
      disc(base, 0.112, 0.015, 0.022, 0x31475b, 0x566d7c);
      disc(base, 0.034, 0.02, 0.16, 0x365266, 0x639693);
      disc(base, 0.026, 0.158, 0.3, 0x668595, 0x9aabb2);
      disc(base, 0.068, 0.286, 0.315, ink, edge);
      lathe(
        base,
        [
          [0, 0.307],
          [0.157, 0.309, ink, 0.69],
          [0.181, 0.315, 0x334c5e],
          [0.186, 0.319, 0x64bfb5],
          [0.187, 0.325, 0x508689],
          [0.191, 0.336, 0x294356],
          [0.19, 0.348, 0x38576a],
          [0.181, 0.36, 0x38576a],
          [0.166, 0.364, 0x3b5969, 0.84],
          [0, 0.364, 0x2b4253, 0.72],
        ],
        still,
        48,
      );
    }
    if (room === 'tray') {
      // A small side table beside the lower day chair. The glass bottom
      // rests on the coaster and the offset support clears both knees.
      const table = [-0.128, top, 0.359];
      disc(table, 0.118, -0.023, -0.005, 0x31495d, edge);
      disc(table, 0.119, -0.018, -0.012, 0x63baae, 0x386870);
      disc([-0.101, top, 0.31], 0.054, -0.005, 0, 0x1f3347, 0x6589a6);
      disc([-0.229, 0, 0.367], 0.015, -0.009, top - 0.023, 0x5d738b, edge);
      disc([-0.312, 0, 0.367], 0.108, -0.025, -0.007, 0x253746, edge);
    } else if (room && room !== 'stool') {
      // The table has a narrow offset column to leave the knees clear.
      const table = [-0.109, top, 0.236];
      disc(table, 0.238, -0.022, 0, 0x345266, edge);
      disc(table, 0.239, -0.015, -0.009, 0x63baae, 0x386870);
      disc([-0.299, 0, 0.245], 0.018, 0.019, top - 0.02, ink, edge);
      disc([-0.299, 0, 0.245], 0.103, 0.001, 0.022, 0x243a4b, edge);
      disc([0, 0, -0.137], 0.17, 0.001, 0.023, ink, edge);
      disc([0, 0, -0.137], 0.032, 0.02, seat - 0.035, 0x557084, edge);
      disc([0, 0, -0.137], 0.078, seat - 0.055, seat - 0.036, 0x273b4e, edge);
      lathe(
        [0, seat, -0.137],
        [
          [0, -0.04],
          [0.168, -0.04, ink],
          [0.185, -0.035, edge],
          [0.187, -0.031, 0x51a5a1],
          [0.19, -0.019, ink],
          [0.186, -0.009, ink],
          [0.168, 0, 0x354960],
          [0, 0, 0x3c5568],
        ],
        still,
      );
    }
    if (shape === 'empty') return pack();
    const { r, h } = vessel[shape];
    if (shape === 'glass' || shape === 'cup') {
      const cup = shape === 'cup',
        outside = cup ? 0xf4e1b1 : sea,
        trim = cup ? bronze : 0xb1d5df,
        inner = cup ? 0xf6edd7 : 0xaccad4;
      lathe(origin, [
        [0, -h],
        [r - 0.005, -h, ink],
        [r - 0.002, -h + 0.001, trim],
        [r, -h + 0.005, trim],
        [r, -h + 0.011, outside],
        [r, -h + 0.013, trim],
        [r, h - 0.014, outside],
        [r, h - 0.011, trim],
        [r, h - 0.005, outside],
        [r, h - 0.002, trim],
        [r - 0.001, h, 0xf2ede0],
        [r - 0.003, h, 0xf9f8e7],
        [r - 0.0035, h - 0.002, inner],
        [r - 0.0035, -h + 0.006, inner, 0.79],
        [0, -h + 0.006, inner, 0.62],
      ]);
      if (cup)
        patch(
          origin,
          held,
          34,
          12,
          (u, v) => {
            const theta = (u - 0.5) * Math.PI,
              a = TAU * v,
              radius = 0.0055;
            const dc = 0.028 + radius * Math.cos(a);
            return [-0.035 - dc * Math.cos(theta), dc * Math.sin(theta), radius * Math.sin(a)];
          },
          0xf1d9a6,
        );
      // Disk height is set by the rigid cup angle, with a level free
      // surface throughout the lift. No flow rate is inferred from it.
      liquid = count();
      patch(
        origin,
        held,
        64,
        1,
        (u, v) => [v * (r - 0.0033) * Math.sin(TAU * u), 0, v * (r - 0.0033) * Math.cos(TAU * u)],
        cup ? 0x633522 : 0x61d8ec,
        13,
      );
    } else if (shape === 'apple') {
      patch(
        origin,
        held,
        54,
        36,
        (u, v) => {
          const a = TAU * u,
            b = Math.PI * (v - 0.5),
            lobe = Math.cos(a * 5 + 0.5);
          const rad = r * Math.cos(b) * (1 + 0.084 * Math.sin(b) + 0.013 * lobe);
          const y =
            (h + 0.002) * Math.sin(b) -
            0.009 * Math.max(0, Math.sin(b)) ** 22 +
            0.005 * Math.max(0, -Math.sin(b)) ** 24;
          return [Math.sin(a) * rad, y, Math.cos(a) * rad];
        },
        (u, v) => {
          const y = 0.5 + 0.5 * Math.cos((u + 0.01) * TAU + v * 0.8),
            fleck = Math.exp(-4 * (1 - y)) * Math.sin(v * Math.PI) ** 2;
          return (
            (Math.round(185 + 34 * y) << 16) | (Math.round(31 + 78 * fleck) << 8) | Math.round(28 + 6 * fleck)
          );
        },
        12,
      );
      lathe(
        origin,
        [
          [0.002, 0.029],
          [0.0015, 0.045, 0x805230],
          [0, 0.045, 0x92723c],
        ],
        held,
        10,
      );
      patch(
        [0, 0.041, 0],
        held,
        12,
        5,
        (u, v) => [
          0.026 * u,
          0.008 * Math.sin(u * 2.3) + 0.003 * (v - 0.5) ** 2,
          (v - 0.5) * 0.014 * Math.sin(Math.PI * u),
        ],
        0x52823d,
        12,
      );
    } else {
      lathe(
        origin,
        [
          [0, -h],
          [0.029, -h, 0x7b452a],
          [r, -h + 0.005, 0x56321e],
          [r, -0.006, 0x72402b],
          [r - 0.002, -0.005, 0xae754c],
          [r - 0.002, 0.005, 0xf1d9b6],
          [r, 0.006, 0xa86e45],
          [r, h - 0.007, 0x68341d],
          [r - 0.004, h - 0.003, 0x643120],
          [0.02, h, 0x6b3828],
          [0, h, 0x744028],
        ],
        held,
        56,
        12,
      );
    }
    return pack(liquid);
  }
  function mesh(shape, room = true) {
    const k = shape + (room === 'tray' || room === 'stool' ? room : room ? 'table' : 'hand');
    if (!cache.has(k)) cache.set(k, build(shape, room));
    return cache.get(k);
  }
  S.ReachProps = Object.freeze({ mesh, surface, vessel, dayBase, seat, top, shift, still, held });
})(globalThis);
