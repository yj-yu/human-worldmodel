/* Dinner service. Everything here is visual. The existing walking path
 * records distance and a single meal starts only on reaching the table. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const approach = Object.freeze([-1.979, -0.114]);
  const cache = new Map();
  function fixed(m, key, build) {
    if (!cache.has(key)) {
      const local = S.HomeMesh.create();
      build(local);
      cache.set(key, local.patches);
    }
    m.instance(cache.get(key));
  }
  // A nearly level board, supported at its sides. The wrists, visible
  // fingers, tray and contact shadows all follow the same walking phase.
  function pose(phase, walking) {
    const swing = walking ? Math.sin(phase) : 0;
    const lift = walking ? Math.cos(2 * phase) : 0;
    const base = [0.008 * swing, 1.125 + 0.007 * lift, -0.363 + 0.003 * lift];
    const wrist = (k) => S.HomeMesh.add(base, [k * 0.281, -0.021, 0.051]);
    const finger = (k) => S.HomeMesh.add(base, [k * 0.166, -0.009, 0.004]);
    return { base, wrist, finger };
  }
  function palm(m, k) {
    fixed(m, 'grip' + k, (g) => {
      const { skin, nail } = S.HomeMesh.Mat;
      const skinTone = 0xc98760;
      const p = (x, y, z) => [k * x, y, z];
      const join = (a, b, r, t) => {
        g.rod(a, b, r, skinTone, skin, 11, t, false);
        g.ball(...b, t, t, t, skinTone, skin, 10);
      };
      const start = p(0.281, -0.021, 0.051);
      join(start, p(0.258, -0.014, 0.006), 0.032, 0.023);
      g.ball(...p(0.25, -0.018, 0), 0.032, 0.018, 0.042, skinTone, skin, 16);
      for (let j = 0; j < 4; j++) {
        const z = 0.026 - j * 0.017,
          r = 0.0093 - j * 0.00054;
        const base = p(0.257, -0.016, z + 0.004);
        const a = p(0.22 + j * 0.002, -0.017, z);
        const b = p(0.189 + j * 0.003, -0.009, z - 0.002);
        const end = p([0.162, 0.159, 0.167, 0.182][j], -0.008, z - 0.001);
        join(base, a, r + 0.004, r + 0.001);
        join(a, b, r + 0.001, r);
        join(b, end, r, r * 0.87);
        g.ball(
          ...p(Math.abs(end[0]) + 0.001, -0.008 - r * 0.75, z - 0.001),
          0.006,
          0.0016,
          0.005,
          0xe0ac86,
          nail,
          10,
        );
      }
      const root = p(0.259, -0.006, 0.024);
      const b = p(0.257, 0.019, 0.019);
      const a = p(0.237, 0.042, 0.006);
      const end = p(0.211, 0.04, -0.009);
      join(root, b, 0.023, 0.018);
      join(b, a, 0.018, 0.014);
      join(a, end, 0.014, 0.012);
      g.ball(...p(0.212, 0.05, -0.009), 0.008, 0.0028, 0.007, 0xe1ad87, nail, 12);
    });
  }
  function board(m) {
    const T = S.HomeMesh.Mat;
    const edge = 0x94502d,
      wood = 0xb67844;
    m.box(0, 0.008, 0, 0.476, 0.016, 0.32, wood, T.oak, 0.006, 2);
    m.box(0, 0.016, 0, 0.441, 0.002, 0.289, 0xc69262, T.veneer, 0.001);
    m.box(0, 0.017, 0, 0.411, 0.002, 0.263, 0x516d69, T.linen, 0.001);
    for (const k of [-1, 1]) {
      m.box(0.231 * k, 0.023, 0, 0.014, 0.016, 0.317, edge, T.oak, 0.005, 2);
      m.box(0, 0.022, 0.153 * k, 0.465, 0.015, 0.014, wood, T.oak, 0.005, 2);
      m.box(0, 0.03, 0.153 * k, 0.438, 0.001, 0.009, 0xcd9360, T.oak);
    }
  }
  function layout(foods) {
    const n = foods.length,
      rows = n <= 3 ? 1 : 2,
      cols = Math.ceil(n / rows);
    const dx = 0.426 / cols,
      dz = 0.267 / rows;
    return foods.map((id, i) => {
      const count = i < cols ? cols : n - cols;
      const d = S.HomeKitchen.describe({ kind: 'meal', food: id, phase: 0 });
      const diameter = d.bowl ? 0.185 : d.drink ? 0.098 : id === 'bread' ? 0.165 : 0.144;
      const scale = Math.min(1, (Math.min(dx, dz) - 0.006) / diameter);
      return {
        id,
        x: ((i % cols) - (count - 1) / 2) * dx,
        z: (Math.floor(i / cols) - (rows - 1) / 2) * dz,
        scale,
        diameter,
      };
    });
  }
  function serving(m, slot) {
    const { id, scale } = slot;
    const d = S.HomeKitchen.describe({ kind: 'meal', food: id, phase: 0.01 });
    if (d.drink) {
      // On the way to the table, beverages are in the same cups used
      // when drinking. Keep the liquid and rim parallel to the tray.
      m.group(0, 0.067, 0, 0, () => S.HomeKitchen.held(m, { ...d, tilt: 0 }));
    } else {
      m.group(0, 0, 0, Math.PI, () => S.HomePantry.serving(m, id, true));
    }
    if (scale < 1) {
      // Uniform scale in local space leaves unit normals intact.
      for (const g of m.patches) {
        const a = g.points;
        for (let i = 0; i < a.length; i += 6) for (let k = 0; k < 3; k++) a[i + k] *= scale;
      }
    }
  }
  function service(m, foods, first = 0, shades = null, plate = null) {
    fixed(m, 'board', board);
    if (plate?.bites) return S.HomeServing.onTray(m, plate, shades);
    for (const [i, slot] of layout(foods).entries()) {
      if (i < first) continue;
      const { id, x, z, scale } = slot;
      if (shades) shades.set([...m.world([x, 0.018, z]), scale * slot.diameter * 0.5], (i - first) * 4);
      m.group(x, 0.018, z, 0, () => fixed(m, id + '/' + scale, (g) => serving(g, slot)));
    }
  }
  function carry(m, foods, frame, firstPerson = false, shades = null, plate = null) {
    m.group(...frame.base, 0, () => {
      service(m, foods, 0, shades, plate);
      for (const k of [-1, 1]) palm(m, k);
    });
    if (firstPerson) {
      for (const k of [-1, 1]) {
        const wrist = frame.wrist(k);
        const cuff = S.HomeMesh.add(wrist, [0.019 * k, -0.017, 0.059]);
        const elbow = S.HomeMesh.add(wrist, [0.058 * k, -0.061, 0.232]);
        m.rod(wrist, cuff, 0.039, 0x194a4d, S.HomeMesh.Mat.linen, 14, 0.048);
        m.rod(cuff, elbow, 0.05, 0x327272, S.HomeMesh.Mat.linen, 14, 0.065);
      }
    }
  }
  // The active dish is at the place setting or in hand. Later dishes
  // stay on the board between the fixed clay vase and the blue mug.
  function table(m, action, shades = null) {
    const { foods, phase } = action;
    const first = Math.min(foods.length, Math.floor(phase * foods.length) + 1);
    m.group(-2.498, 0.793, -1.081, 0, () => service(m, foods, first, shades));
    if (shades && S.HomeKitchen.describe(action).spoon)
      shades.set([-2.51, 0.811, -0.748, 0.086], 4 * (foods.length - first));
  }
  function waiting(m, { foods, plate }, shades) {
    if (plate.bites) return S.HomeServing.setDown(m, plate, shades);
    m.group(-2.498, 0.793, -1.081, 0, () => service(m, foods, 0, shades));
  }
  S.HomeTray = Object.freeze({ approach, pose, layout, carry, table, waiting });
})(globalThis);
