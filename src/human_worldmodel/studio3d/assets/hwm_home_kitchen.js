/* The actions and food identifiers are shared with the body. Each object
 * represents a bite or a serving, never a scale reading or nutritional dose.
 * Dimensions are in metres. These moving surfaces do not enter the bake. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    T = S.HomeMesh.Mat,
    pi = Math.PI;
  const vessels = {
    water: [0x6598a5, 0x92c7d0],
    coffee: [0xe9d6b3, 0x462014],
    juice: [0xe2b054, 0xff9d08],
    milk: [0x57819a, 0xfffae7],
    cola: [0xb45842, 0x381a0e],
  };
  const grip = {
    pie: 0.048,
    rice: 0.094,
    bibimbap: 0.094,
    ramyeon: 0.094,
    gimbap: 0.03,
    egg: 0.026,
    apple: 0.046,
    orange: 0.042,
    potato: 0.037,
    bread: 0.06,
    banana: 0.042,
  };
  // Local point to present to the lips (millimetres) and pitch at
  // contact (radians). Present an edge of the fruit clear of the nose
  // and a corner of small pieces clear of the thumb. A cut pie or
  // chopsticks supply a moving target instead.
  const delivery = {
    pie: [-5, 4, 45, 0.03],
    apple: [-18, 21, 37, 0.15],
    orange: [-19, 15, 33, 0.2],
    bread: [-21, 68, 3, 0.61],
    banana: [-24, 105, 0, 0.61],
    gimbap: [-23, 16, 16, 0.29],
    egg: [-21, 20, 14, 0.55],
    potato: [-9, 49, 11, 0.26],
  };
  // A mix is shown one item at a time. Switch at the bottom of the arc.
  // Portion counts never multiply the number of generated objects.
  function describe(action) {
    if (!action || !['meal', 'water', 'coffee'].includes(action.kind)) return null;
    if (action.plate?.portions) return S.HomeNoodles.dish(action.plate, action.phase);
    if (action.plate?.bites) return S.HomeServing.dish(action.plate, action.phase, action.served);
    const list = action.foods,
      n = list?.length || S.HomeCup.cycles(action);
    const index = Math.min(n - 1, Math.floor(n * action.phase));
    const phase = n * action.phase - index;
    const id = action.kind === 'meal' ? list?.[index] || action.food || 'mixed' : action.kind;
    const drink = Object.hasOwn(vessels, id);
    const bowl = ['rice', 'bibimbap', 'ramyeon', 'mixed'].includes(id);
    const spoon = bowl && action.id === 'table';
    const reach = Math.sin(Math.min(0.5, Math.min(phase, 1 - phase) / 0.9) * pi) ** 1.65;
    const width = spoon ? 0.021 : drink ? (id === 'coffee' ? 0.067 : 0.054) : grip[id] || 0.094;
    if (drink) return { id, drink, bowl, spoon, width, ...S.HomeCup.serving(action, index, phase) };
    const tilt = spoon ? 0.22 * reach : bowl ? 0.065 : 0.22 + ((delivery[id]?.[3] ?? 0.22) - 0.22) * reach;
    return { id, drink, bowl, spoon, phase, reach, width, tilt };
  }
  function beverage(m, d) {
    const { id } = d;
    const [body, liquid] = vessels[id];
    const { lathe, arc, group } = m;
    lathe(
      0,
      0,
      0,
      [
        [0, -0.067],
        [0.033, -0.067],
        [0.041, -0.063],
        [0.046, -0.041],
        [0.048, 0.059],
        [0.047, 0.065],
        [0.044, 0.065],
        [0.043, 0.062],
        [0.043, -0.052],
        [0, -0.053],
      ],
      body,
      T.ceramic,
      28,
    );
    for (const y of [-0.034, -0.027]) arc(0, y, 0, 0.046, 0.046, 0.00145, 0xf6e8ca, T.ceramic, 0, 2 * pi, 26);
    if (id === 'coffee')
      group(0.056, 0, 0, 0, () => arc(0, 0, 0, 0.025, 0.036, 0.006, body, T.ceramic, -2.2, 2.2, 18), 0, pi / 2);
    S.HomeCup.liquid(m, d, liquid);
  }
  function bowl(m, { id, phase, fill }) {
    const { lathe, ball, arc, post, group, rod } = m;
    const soup = id === 'ramyeon',
      plain = id === 'rice';
    lathe(
      0,
      0,
      0,
      [
        [0, -0.055],
        [0.043, -0.055],
        [0.045, -0.051],
        [0.045, -0.045],
        [0.072, -0.026],
        [0.089, 0.014],
        [0.092, 0.039],
        [0.091, 0.042],
        ...(fill
          ? S.HomeNoodles.inside.slice().reverse()
          : [
              [0.086, 0.042],
              [0.078, 0.012],
              [0.055, -0.026],
              [0, -0.036],
            ]),
      ],
      soup ? 0x3f5e63 : 0xe6d7c2,
      T.ceramic,
      24,
    );
    arc(0, 0.039, 0, 0.09, 0.09, 0.0023, plain ? 0x729098 : 0xbb7946, T.brass, 0, 2 * pi, 24);
    const h = 0.033 - 0.008 * phase;
    const white = 0xf4e9d4;
    if (fill) return S.HomeNoodles.surface(m, fill, phase);
    if (soup) {
      post(0, h - 0.004, 0, 0.084, 0.004, 0xdb5019, T.water, 36);
      if (S.HomeHobRender) {
        group(0, h + 0.001, 0, 0, () => S.HomeHobRender.noodles(m));
        return;
      }
      for (let j = 0; j < 10; j++) {
        const a = 2.39 * j,
          x = 0.034 * Math.sin(a),
          z = 0.03 * Math.cos(a);
        group(
          x,
          h + 0.002,
          z,
          a,
          () => arc(0, 0, 0, 0.016 + j * 0.0019, 0.026, 0.0025, 0xf4c361, 0, -0.3, pi * 1.65, 13),
          0.21,
        );
      }
    } else ball(0, h - 0.012, 0, 0.085, 0.03, 0.085, white, 0, 20);
    if (plain) {
      for (let j = 0; j < 78; j++) {
        const r = 0.0089 * Math.sqrt(j),
          a = j * 2.4;
        const x = r * Math.sin(a),
          z = r * Math.cos(a),
          y = h - 0.012 + 0.03 * Math.sqrt(1 - (r / 0.085) ** 2);
        group(x, y, z, 2.77 * j, () => ball(0, 0, 0, 0.0058, 0.0037, 0.0035, j % 4 ? white : 0xe7d7ba, 0, 6));
      }
    } else {
      for (let i = 0; i < (soup ? 13 : 33); i++) {
        const a = i * 2.4,
          r = 0.033 + (0.037 * ((i * 5) % 11)) / 11;
        const y = soup ? h + 0.002 : h + 0.022 - 0.17 * r;
        const color = [0x458342, 0xcf4731, 0xef9635, 0x87512d, 0x95ac52][Math.floor((a % (2 * pi)) * 0.79)];
        group(
          Math.sin(a) * r,
          y,
          Math.cos(a) * r,
          a,
          () => rod([-0.014, 0, 0.003], [0.016, 0.002, 0], 0.0044, color, 0, 7),
          0.087 * (i % 3),
        );
      }
      if (soup || id === 'bibimbap') {
        const x = soup ? 0.033 : 0.003,
          z = soup ? -0.018 : 0,
          y = h + (soup ? 0.006 : 0.021);
        ball(x, y, z, 0.032, 0.007, 0.028, 0xffefd4, 0, 15);
        ball(x + 0.004, y + 0.007, z, 0.016, 0.011, 0.015, 0xf99715, T.ceramic, 14);
      }
    }
  }
  function bite(m, { id }) {
    const { lathe, post, arc, rod, ball, box, group } = m;
    if (id === 'pie') {
      for (const d of [-1, 1]) {
        post(0, 0.01 * d - 0.006, 0, 0.042, 0.012, 0x85512e, 0, 32);
        ball(0, 0.011 * d, 0, 0.045, 0.011, 0.045, 0x572e1b, T.ceramic, 26);
      }
      post(0, -0.004, 0, 0.043, 0.008, 0xffeace, 0, 30);
      for (let j = 0; j < 3; j++)
        arc(0, 0.022 - j * 0.0007, 0, 0.006 + j * 0.006, 0.005 + j * 0.006, 0.0009, 0x714227, 0, -2.7, 2.18, 24);
    } else if (id === 'apple' || id === 'orange') {
      const apple = id === 'apple';
      if (apple) {
        lathe(
          0,
          0,
          0,
          [
            [0, -0.033],
            [0.012, -0.041],
            [0.026, -0.037],
            [0.036, -0.022],
            [0.043, 0.004],
            [0.043, 0.022],
            [0.034, 0.036],
            [0.019, 0.04],
            [0.007, 0.033],
            [0, 0.026],
          ],
          0xcb3526,
          T.ceramic,
          26,
          0.94,
        );
        rod([0, 0.023, 0], [-0.009, 0.056, -0.004], 0.0029, 0x684128, 0, 8, 0.002);
        group(
          -0.018,
          0.048,
          -0.003,
          -0.23,
          () => ball(0, 0, 0, 0.019, 0.0028, 0.009, 0x517f39, T.leaf, 10),
          -0.31,
        );
      } else {
        ball(0, 0, 0, 0.04, 0.038, 0.04, 0xed8317, 0, 24);
        for (let i = 0; i < 6; i++)
          group(0, 0.0374, 0, (i * pi) / 3, () => ball(0.005, 0.0002, 0, 0.005, 0.0014, 0.002, 0x688341, 0, 8));
      }
      for (let i = 0; i < 83; i++) {
        const y = Math.sin(i * 12.157) * 0.017,
          a = i * 2.399;
        const r = apple ? 0.0426 + Math.min(0, 0.269 * (y - 0.004)) : 0.04 * Math.sqrt(1 - (y / 0.038) ** 2);
        ball(
          Math.sin(a) * r,
          y,
          Math.cos(a) * r * (apple ? 0.94 : 1),
          0.00083,
          0.00087,
          0.00081,
          apple ? 0xee9558 : 0xcc5b0e,
          0,
          5,
        );
      }
    } else if (id === 'egg' || id === 'gimbap') {
      const egg = id === 'egg';
      group(
        0,
        0.008,
        0,
        0,
        () => {
          if (egg) ball(0, -0.003, 0, 0.024, 0.015, 0.031, 0xf7f0dd, 0, 18);
          else post(0, -0.015, 0, 0.026, 0.028, 0x24332b, T.ceramic, 26);
          post(0, 0.011, 0, egg ? 0.02 : 0.024, 0.003, 0xffedcf, 0, 24);
          if (egg) ball(0, 0.014, 0.004, 0.013, 0.003, 0.012, 0xf1ab28, 0, 14);
          else
            for (let i = 0; i < 6; i++) {
              const a = 2.4 * i,
                r = 0.005 * Math.sqrt(i);
              group(Math.sin(a) * r, 0.015, Math.cos(a) * r, a, () =>
                box(
                  0,
                  0,
                  0,
                  0.01,
                  0.004,
                  0.009,
                  [0xd38541, 0x718537, 0xaf4e3a, 0xf5cf52, 0x784632, 0x318453][i],
                  0,
                  0.001,
                  1,
                ),
              );
            }
        },
        -0.18,
        0.86,
      );
    } else if (id === 'bread') {
      for (const [w, h, d, c] of [
        [0.108, 0.113, 0.015, 0xae632e],
        [0.098, 0.105, 0.016, 0xf6d7a7],
      ]) {
        box(0, 0, 0, w, h, d, c, 0, 0.007, 3);
        for (let s of [-1, 1]) ball(0.024 * s, 0.047, 0, w * 0.301, 0.024, d * 0.53, c, 0, 16);
      }
      for (let i = 0; i < 37; i++) {
        const r = 0.007 * Math.sqrt(i),
          a = i * 2.4;
        ball(Math.sin(a) * r, Math.cos(a) * r, 0.008, 0.0015, 0.002, 0.0004, 0xe3bd8b, 0, 6);
      }
    } else if (id === 'banana') {
      // Share the boundary ring at the peel, including the bend.
      const radius = (t) => 0.021 * Math.pow(Math.max(0, Math.sin(pi * t)), 0.23) * (1 - 0.38 * t ** 4);
      for (const side of [0, 1]) {
        m.patch(18, 14, 0.132, 0.098, side ? 0xffe5af : 0xebb338, 0, (u, v) => {
          const t = side ? 0.55 + 0.45 * v : 0.55 * v,
            a = 2 * pi * u;
          const c = Math.cos(a),
            s = Math.sin(a),
            r = radius(t);
          const dx = 0.1176 * Math.cos(t * 2.8);
          const dr = (radius(t + 0.001) - radius(t - 0.001)) / 0.002;
          return [
            [0.042 * Math.sin(t * 2.8) - 0.038 + r * c, 0.172 * t - 0.065, r * s],
            S.HomeMesh.unit([c, -(dx * c + dr) / 0.172, s]),
          ];
        });
      }
      for (const d of [-1, 1]) {
        const tip = [0.033 * d, 0.013, 0.021];
        rod([0, 0.026, 0.013], tip, 0.009, 0xf0c049, 0, 9, 0.01);
        ball(...tip, 0.01, 0.01, 0.01, 0xf0c049, 0, 10);
        rod(tip, [0.039 * d, -0.023, 0.013], 0.01, 0xe4a825, 0, 9, 0.004);
      }
    } else if (id === 'potato') {
      lathe(
        0,
        0,
        0,
        [
          [0, -0.072],
          [0.021, -0.052],
          [0.033, -0.016],
          [0.029, 0.025],
          [0.026, 0.04],
          [0.023, 0.041],
          [0, 0.041],
        ],
        0x96403d,
        0,
        21,
        0.84,
      );
      ball(0, 0.041, 0, 0.024, 0.013, 0.019, 0xf6c059, 0, 18);
      for (let i = 0; i < 4; i++)
        arc(0, -0.025 + 0.015 * i, 0, 0.031, 0.025, 0.0008, 0x753434, 0, i - 0.7, i + 0.4, 10);
    }
  }
  function held(m, d) {
    if (d.sticks) return S.HomeNoodles.sticks(m, d);
    if (d.frame) return S.HomeServing.held(m, d);
    if (d.drink) beverage(m, d);
    else if (d.spoon) {
      const { ball, rod } = m;
      // Polished spoon with a small mouthful, above the bowl at the south seat.
      rod([-0.033, 0.012, 0.012], [0.091, -0.01, 0.024], 0.0048, 0xa6a49b, T.metal, 9, 0.007);
      ball(-0.04, 0.012, 0.012, 0.029, 0.004, 0.019, 0xd9d9d3, T.metal, 14);
      ball(-0.043, 0.017, 0.012, 0.021, 0.008, 0.014, d.id === 'ramyeon' ? 0xd86820 : 0xefdfc3, 0, 13);
      if (d.id === 'bibimbap') ball(-0.039, 0.022, 0.019, 0.008, 0.006, 0.006, 0x558541, 0, 9);
    } else if (d.bowl) bowl(m, d);
    else bite(m, d);
  }
  function setting(m, d) {
    if (!d?.spoon) return;
    // Seat and plate are in the same coordinates as HomeRoom.dining.
    m.group(...(d.sticks ? S.HomeNoodles.center : [-2.51, 0.867, -0.748]), 0, () => bowl(m, d));
  }
  // Point on the rim, utensil or exposed part of the food in its own local
  // frame. Use this to solve the wrist position at the top of each arc.
  function contact({ id, drink, spoon, tilt, tip: active }) {
    if (active) return active;
    const [x, y, z] = drink
      ? [-6, 65, 45]
      : spoon
        ? id === 'bibimbap'
          ? [-37, 17, 27]
          : [-38, 18, 25]
        : delivery[id] || [-1, 41, 90];
    const c = Math.cos(tilt),
      s = Math.sin(tilt);
    return [x / 1000, (y * c - z * s) / 1000, (y * s + z * c) / 1000];
  }
  S.HomeKitchen = Object.freeze({ describe, held, setting, contact });
})(globalThis);
