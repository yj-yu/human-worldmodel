/* Open cabinet at the same location as HomeRoom.kitchen. Shelf props and
 * labels are food choices, not a measured inventory or portion sizes. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const center = -1.073;
  const bright = 0xf4f6f6,
    metal = 0x7b9096,
    liner = 0xd7dfe1,
    sea = 0x428983,
    ink = 0x30404b;
  const shelves = [
    ['milk', 'juice', 'cola', 'water'],
    ['apple', 'orange', 'banana', 'egg'],
    ['gimbap', 'potato', 'bread', 'pie'],
    ['rice', 'bibimbap', 'ramyeon'],
  ];
  const top = 1.67,
    spacing = 0.288;
  const items = shelves.flatMap((ids, row) =>
    ids.map((id, i) => ({
      id,
      x: center + (0.742 / ids.length) * ((ids.length - 1) / 2 - i),
      y: top - row * spacing,
      z: 3.154,
      span: 0.742 / ids.length,
    })),
  );
  function lens(aspect) {
    const h = 1.347,
      z = 1.727;
    const height = Math.max(1.285, 0.968 / aspect);
    return { eye: [center, h, z], target: [center, h, 3.1], fov: 2 * Math.atan((height * 0.5) / (3.018 - z)) };
  }
  function bottle(m, id) {
    const { lathe, box, post, arc } = m;
    if (id === 'milk') {
      box(0, 0.086, 0, 0.097, 0.172, 0.093, bright, 0, 0.004);
      for (const side of [-1, 1])
        m.group(
          0,
          0.192,
          0.023 * side,
          0,
          () => box(0, 0, 0, 0.097, 0.066, 0.006, 0x50839c, 0, 0.002),
          0,
          -0.79 * side,
        );
      box(0, 0.222, 0, 0.098, 0.018, 0.009, 0x417187, 0, 0.003);
      box(0, 0.051, -0.047, 0.095, 0.064, 0.002, 0x548aa1);
      for (const y of [0.038, 0.055, 0.087]) box(0.009, y, -0.049, 0.05, 0.006, 0.002, bright);
      m.ball(-0.009, 0.134, -0.048, 0.018, 0.022, 0.002, 0x94bcc2, 0, 10);
    } else if (id === 'cola') {
      lathe(
        0,
        0,
        0,
        [
          [0, 0.002],
          [0.033, 0.001],
          [0.039, 0.016],
          [0.039, 0.146],
          [0.033, 0.161],
          [0, 0.161],
        ],
        0xab4033,
        6,
        22,
      );
      for (const y of [0.006, 0.158]) arc(0, y, 0, 0.035, 0.035, 0.0028, metal, 7, 0, Math.PI * 2, 22);
      for (let j = 0; j < 3; j++)
        m.group(
          0,
          0.068 + 0.016 * j,
          0,
          0,
          () => arc(0, 0, 0, 0.039, 0.039, 0.003, bright, 0, 0, Math.PI * 2, 22),
          0.22,
        );
      post(0, 0.162, 0, 0.032, 0.002, 0xbac3c6, 7, 18);
      arc(0, 0.165, 0.001, 0.007, 0.015, 0.002, ink, 7, 0, Math.PI * 2, 16);
    } else {
      const water = id === 'water',
        body = water ? 0xa4cedd : 0xe09526,
        cap = water ? 0x337da5 : 0xd76831;
      lathe(
        0,
        0,
        0,
        [
          [0, 0.003],
          [0.037, 0],
          [0.045, 0.011],
          [0.046, 0.142],
          [0.043, 0.16],
          [0.027, 0.18],
          [0.019, 0.192],
          [0.018, 0.208],
          [0, 0.207],
        ],
        body,
        16,
        22,
      );
      post(0, 0.197, 0, 0.022, 0.024, cap, 0, 20);
      post(0, 0.046, 0, 0.0468, 0.078, water ? 0x5297b2 : 0xffdea4, 0, 24);
      for (const y of [0.026, 0.035, 0.142]) arc(0, y, 0, 0.046, 0.046, 0.0018, body, 16, 0, Math.PI * 2, 22);
      m.ball(0, 0.086, -0.046, 0.021, 0.022, 0.003, water ? 0xd2f1ed : 0xed9923, 0, 14);
      if (!water) m.ball(0.008, 0.109, -0.046, 0.013, 0.006, 0.004, 0x599451, 0, 9);
    }
  }
  function serving(m, id, shared = false) {
    if (['milk', 'juice', 'water', 'cola'].includes(id)) return bottle(m, id);
    // Display bowl dishes in their bowls, not as a single spoonful.
    const dish = S.HomeKitchen.describe({ kind: 'meal', food: id, id: 'fridge', phase: 0.105 });
    const offset =
      {
        potato: 0.034,
        bread: 0.056,
        banana: 0.065,
        egg: 0.026,
        gimbap: 0.023,
        pie: 0.022,
        apple: 0.041,
        orange: 0.038,
      }[id] ?? 0.055;
    if (!dish.bowl) {
      m.lathe(
        0,
        0,
        0,
        [
          [0, 0.002],
          [0.047, 0.002],
          [0.071, 0.013],
          [0.072, 0.017],
          [0.059, 0.015],
          [0.046, 0.008],
          [0, 0.008],
        ],
        0xe7e4d8,
        16,
        24,
      );
      m.arc(0, 0.016, 0, 0.071, 0.071, 0.00145, sea, 0, 0, Math.PI * 2, 24);
    }
    const n = { pie: 3, gimbap: 4, egg: 2, bread: 2 }[id] || 1;
    for (let j = 0; j < n; j++) {
      const spread = id === 'gimbap' || id === 'egg';
      const x = spread ? (j % 2 ? 0.029 : -0.029) : id === 'potato' ? 0.009 : 0;
      const z =
        shared && id === 'egg' ? 0 : spread ? (j < 2 ? -0.022 : 0.026) : id === 'bread' ? j * 0.024 - 0.013 : 0;
      const y = (dish.bowl ? 0 : 0.008) + offset + (id === 'pie' ? 0.042 * j : j >= 2 && !shared ? 0.012 : 0);
      const reverse = shared && (id === 'egg' ? j === 1 : j >= 2);
      // Face the cut edge of eggs and rolls towards the viewer.
      const yaw = spread
        ? (reverse ? 0 : Math.PI) + (j % 2 ? -0.17 : 0.17)
        : id === 'bread'
          ? 3.37
          : id === 'potato'
            ? -0.65
            : 0.157 * (j + 0.33);
      const tilt = id === 'potato' ? 1.53 : id === 'banana' ? -0.128 : 0;
      m.group(
        x,
        y,
        z,
        yaw,
        () => S.HomeKitchen.held(m, dish),
        tilt,
        spread ? (shared ? 0.15 : j < 2 ? 0.4 : 0.13) : 0,
      );
    }
  }
  function cabinet() {
    const m = S.HomeMesh.create();
    const { box: B, rod } = m;
    m.part(6, () => {
      B(center, 0.37, 3.343, 0.868, 0.713, 0.801, 0x636b6d, 7, 0.028);
      B(center, 0.367, 2.951, 0.835, 0.651, 0.118, 0xd9d6cc, 7, 0.033);
      B(center, 0.661, 2.89, 0.74, 0.022, 0.013, ink, 7, 0.004);
      B(center, 1.358, 3.68, 0.856, 1.297, 0.108, liner, 0, 0.039);
      B(center, 1.371, 3.502, 0.774, 1.201, 0.042, 0xa4b4bd, 7, 0.011);
      B(center, 1.96, 3.363, 0.868, 0.064, 0.731, metal, 7, 0.02);
      B(center, 0.743, 3.363, 0.868, 0.066, 0.731, liner, 0, 0.012);
      for (const k of [-1, 1]) {
        B(center + 0.411 * k, 1.36, 3.36, 0.054, 1.307, 0.74, liner, 0, 0.017);
        B(center + 0.418 * k, 1.35, 2.996, 0.022, 1.249, 0.013, 0xa5afb2, 7, 0.006);
        B(center + 0.382 * k, 1.34, 3.079, 0.016, 1.142, 0.021, 0xe1feff, 8, 0.007);
        for (let i = 0; i < 13; i++)
          B(center + 0.23 * k, 1.81 - i * 0.0135, 3.476, 0.177, 0.006, 0.015, metal, 7, 0.0015, 1);
      }
      B(center, 1.921, 3.158, 0.698, 0.019, 0.067, 0xd6ffff, 8, 0.009);
      B(center, 1.866, 3.469, 0.119, 0.061, 0.024, ink, 7, 0.005);
      B(center, 1.867, 3.453, 0.058, 0.006, 0.003, 0x99dedb, 8);
      for (let i = 0; i < shelves.length; i++) {
        const y = top - i * spacing;
        B(center, y - 0.012, 3.278, 0.767, 0.024, 0.49, 0xb4ced0, 16, 0.007);
        B(center, y - 0.02, 3.034, 0.766, 0.039, 0.016, bright, 0, 0.005);
        B(center, y - 0.039, 3.039, 0.758, 0.004, 0.011, metal, 7, 0.0015);
        for (const k of [-1, 1])
          rod(
            [center + k * 0.354, y - 0.047, 3.057],
            [center + k * 0.354, y - 0.047, 3.45],
            0.012,
            0x80989a,
            7,
            12,
          );
      }
      for (const { id, x, y, z } of items) {
        m.group(x, y, z, 0, () => serving(m, id));
      }
    });
    return m.patches;
  }
  function doors(amount) {
    const m = S.HomeMesh.create();
    const smooth = amount * amount * (3 - 2 * amount);
    const { box: B, group, ball } = m;
    m.part(6, () => {
      for (const side of [-1, 1])
        group(center + 0.424 * side, 1.37, 2.959, -side * smooth * 2.07, () => {
          const middle = -0.212 * side;
          B(middle, 0, 0, 0.416, 1.296, 0.115, 0xd9d6cc, 7, 0.026);
          B(middle, 0, 0.063, 0.39, 1.266, 0.025, 0xa3a58f, 7, 0.012);
          B(middle, 0, 0.075, 0.38, 1.25, 0.024, bright, 0, 0.01);
          for (const y of [-0.53, -0.185, 0.142, 0.46]) {
            B(middle, y, 0.114, 0.353, 0.032, 0.087, 0x9caaad, 7, 0.009);
            B(middle, y + 0.055, 0.149, 0.353, 0.083, 0.018, liner, 16, 0.009);
            for (const k of [-1, 1]) B(middle + 0.17 * k, y + 0.04, 0.119, 0.013, 0.108, 0.077, bright, 0, 0.006);
          }
          if (side > 0) {
            B(-0.161, 0.22, -0.059, 0.142, 0.063, 0.011, ink, 7, 0.005);
            B(-0.161, 0.22, -0.066, 0.087, 0.006, 0.005, bright, 8);
          } else {
            for (const [x, y] of [
              [0.177, 0.15],
              [0.286, -0.075],
            ])
              group(
                x,
                y,
                -0.062,
                0,
                () => {
                  B(0, 0, 0, 0.13, 0.148, 0.006, y > 0 ? 0xf9e09b : bright);
                  for (let i = 0; i < 4; i++)
                    B(0, -0.009 - i * 0.013, -0.004, 0.081 - i * 0.01, 0.003, 0.002, 0x966240);
                  ball(0, 0.06, -0.012, 0.017, 0.017, 0.008, 0xb85a32, 16, 12);
                },
                -0.14,
              );
          }
        });
    });
    return m.patches;
  }
  // Project all hit targets with the same camera as the mesh. The lower
  // edge rests on the shelf trim, leaving the food itself visible.
  function targets(view) {
    return items.map(({ id, x, y, z, span }) => {
      const [cx] = view.project([x, y, z]);
      const [, base] = view.project([x - span * 0.5, y - 0.04, 3.034]);
      const [x0] = view.project([x - span * 0.5, y, z]);
      const [, head] = view.project([x, y + spacing - 0.045, 3.034]);
      const half = x0 - cx;
      return { id, x: cx - half, y: head, width: 2 * half, height: base - head };
    });
  }
  // One draft per visit. Re-selecting a food focuses its portion without
  // stacking copies. Keep invalid edits visible, never submit stale amounts.
  function createPlate(first = '') {
    const parts = new Map();
    let active = '';
    const valid = (n) => Number.isFinite(n) && n >= 0.1 && n <= 20 && Number.isInteger(n * 10);
    function select(id, replace = false) {
      if (id) {
        S.Foods.record(id);
        if (!parts.has(id)) {
          if (replace && active) {
            const previous = [...parts];
            parts.clear();
            for (const [food, n] of previous) parts.set(food === active ? id : food, food === active ? 1 : n);
          } else {
            if (parts.size >= S.Foods.limit) throw new RangeError('plateLimit');
            parts.set(id, 1);
          }
        }
      }
      active = id;
    }
    function drop(id) {
      parts.delete(id);
      if (active === id) active = [...parts.keys()].at(-1) || '';
    }
    function amount(n) {
      if (active) parts.set(active, n);
    }
    function entries() {
      if (!parts.size) throw new RangeError('plateEmpty');
      return [...parts].map(([id, count]) => {
        if (!valid(count)) throw new RangeError('platePortion');
        return S.Foods.entry(id, count);
      });
    }
    select(first);
    return {
      select,
      drop,
      amount,
      entries,
      get active() {
        return active;
      },
      get count() {
        return parts.get(active);
      },
      get size() {
        return parts.size;
      },
      get rows() {
        return Array.from(parts, ([id, count]) => ({ id, count, valid: valid(count) }));
      },
    };
  }
  S.HomePantry = Object.freeze({ items, cabinet, doors, lens, targets, createPlate, serving });
})(globalThis);
