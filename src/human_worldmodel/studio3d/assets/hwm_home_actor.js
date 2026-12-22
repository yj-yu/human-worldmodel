/* Articulated, clothed figure for the apartment cutaway. The pose describes
 * visible activity only. Physiology is advanced solely by HomeDay. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    T = S.HomeMesh.Mat;
  const pi = Math.PI,
    skin = 0xc98760,
    hair = 0x362820,
    shoe = 0xe2d5bf,
    shirt = 0x327272,
    trim = 0x194a4d,
    denim = 0x374761;
  function seat(id) {
    return {
      bed: { p: [3.51, -1.6], height: 1.386, yaw: pi, pitch: -0.22 },
      desk: { p: [4.15, -0.32], height: 1.22, yaw: pi / 2, pitch: -0.174 },
      sofa: { p: [1.125, -1.726], height: 1.148, yaw: -pi / 2, pitch: -0.298 },
      bike: { p: [0.421, 3.084], height: 1.695, yaw: 0, pitch: -0.752 },
    }[id];
  }
  // The foot and crank share a contact point. Cadence drives the short
  // animation in real seconds, not the accelerated simulation clock.
  function pedal(action, side) {
    const q = action?.kind === 'ergometer' ? ((action.rpm ?? 70) * action.phase * 2.8 * pi) / 30 : 0;
    return [0.421 + 0.136 * side, 0.376 + 0.166 * side * Math.sin(q), 3.033 + 0.166 * side * Math.cos(q)];
  }
  function crank(action) {
    const m = S.HomeMesh.create();
    m.part(4, () => {
      for (const side of [-1, 1]) {
        const [x, y, z] = pedal(action, side);
        const dx = 0.421 + 0.081 * side;
        m.rod([dx, 0.376, 3.033], [dx, y, z], 0.021, 0x988873, T.metal, 12);
        m.box(x, y, z, 0.137, 0.049, 0.091, 0x363332, T.metal, 0.016);
      }
      m.rod([0.318, 0.376, 3.033], [0.524, 0.376, 3.033], 0.052, 0x423d3b, T.metal);
    });
    return m.patches;
  }
  function build({ p, heading, phase, walking, plan, action, height = 1.54, yaw, pitch }) {
    const m = S.HomeMesh.create();
    const { group, part, rod, ball, post, lathe, arc } = m;
    const kind = action?.kind;
    const t = action?.phase || 0;
    const reach = Math.sin(t * pi);
    const food = kind === 'meal',
      sip = kind === 'water' || kind === 'coffee';
    function hand(x, y, z, r) {
      ball(x, y, z, 0.036 * r, 0.055 * r, 0.027 * r, skin, 0, 10);
      ball(x - 0.021 * r, y + 0.014 * r, z - 0.019 * r, 0.018 * r, 0.032 * r, 0.017 * r, skin, 0, 8);
    }
    function limbs(a, b, r, r2, c) {
      rod(a, b, r, c, T.linen, 10, r2, false);
      ball(...b, r2, r2, r2, c, T.linen, 10);
    }
    function figure() {
      const active = walking ? 1 : 0;
      const cycling = kind === 'ergometer';
      const couch = action?.id === 'sofa',
        bed = action?.id === 'bed',
        desk = action?.id === 'desk';
      const sits = couch || bed || desk;
      const x = cycling ? 0.421 : couch ? 1.142 : bed ? 3.51 : desk ? 4.21 : p[0];
      const z = cycling ? 3.208 : couch ? -1.726 : bed ? -1.6 : desk ? -0.324 : p[1];
      const theta = cycling ? 0 : couch ? pi / 2 : bed ? pi : desk ? -pi / 2 : -heading;
      group(x, 0, z, theta, () => {
        const hips = cycling ? 1.135 : sits ? (bed ? 0.784 : 0.596) : 0.932 + 0.018 * active * Math.cos(phase * 2);
        const lean = cycling ? 0.324 : sits ? 0.081 : 0.035;
        ball(0, hips, 0, 0.169, 0.12, 0.139, denim, T.linen, 16);
        group(
          0,
          hips,
          0,
          0,
          () => {
            lathe(
              0,
              0,
              0,
              [
                [0, -0.02],
                [0.177, -0.02],
                [0.181, 0.054],
                [0.173, 0.173],
                [0.204, 0.362],
                [0.202, 0.454],
                [0.17, 0.516],
                [0.083, 0.554],
                [0, 0.551],
              ],
              shirt,
              T.linen,
              18,
              0.696,
            );
            lathe(
              0,
              0,
              0,
              [
                [0.177, -0.011],
                [0.179, 0.026],
              ],
              trim,
              T.linen,
              18,
              0.712,
            );
            post(0, 0.499, 0, 0.065, 0.135, skin);
            arc(0, 0.546, 0, 0.089, 0.073, 0.014, trim, T.linen, 0, 2 * pi, 14);
            group(
              0,
              0.684,
              -0.022,
              0,
              () => {
                ball(0, 0, 0, 0.092, 0.126, 0.1, skin, 0, 16);
                ball(0, 0.053, 0.005, 0.103, 0.094, 0.114, hair, T.linen, 16);
                ball(0.023, 0.093, -0.041, 0.085, 0.055, 0.082, hair, T.linen, 12);
                ball(0, 0.027, 0.067, 0.086, 0.105, 0.058, hair, T.linen, 12);
                for (const side of [-1, 1]) {
                  ball(side * 0.09, -0.011, 0.003, 0.015, 0.031, 0.021, skin, 0, 8);
                  ball(side * 0.034, 0.002, -0.094, 0.009, 0.0052, 0.006, hair, 0, 8);
                  rod([side * 0.022, 0.018, -0.098], [side * 0.05, 0.019, -0.088], 0.0035, hair, 0, 8, 0.002);
                }
                ball(0, -0.021, -0.096, 0.014, 0.018, 0.02, skin, 0, 10);
                for (const k of [-1, 1])
                  rod([0, -0.05, -0.093], [0.022 * k, -0.047, -0.087], 0.003, 0x804431, 0, 8, 0.002);
              },
              0,
              -lean * 0.54,
            );
          },
          0,
          -lean,
        );
        for (const side of [-1, 1]) {
          const swing = active * side * Math.sin(phase),
            lift = active * Math.max(0, side * Math.cos(phase));
          const dx = 0.091 * side;
          const hip = [dx, hips, 0],
            foot = cycling && pedal(action, side);
          const ankle = cycling
            ? [foot[0] - x, foot[1] + 0.121, foot[2] - z + 0.034]
            : sits
              ? [dx, 0.122, -0.441]
              : [dx, 0.097 + 0.108 * lift, -0.293 * swing];
          // Two-link knee bend in the sagittal plane.
          const y = ankle[1] - hips,
            zz = ankle[2],
            d = Math.hypot(y, zz);
          const h = Math.sqrt(Math.max(0.002, 0.446 ** 2 - d * d * 0.25));
          const knee = [dx, hips + y / 2 - (h * zz) / d, zz / 2 + (h * y) / d];
          if (sits) {
            knee[1] = hips - 0.035;
            knee[2] = -0.397;
          }
          limbs(hip, knee, 0.091, 0.078, denim);
          limbs(knee, ankle, 0.072, 0.052, denim);
          ball(ankle[0], ankle[1] - 0.041, ankle[2] - 0.043, 0.067, 0.057, 0.14, shoe, T.linen, 12);
          const arm = 0.213 * side,
            sz = -0.49 * Math.sin(lean),
            sy = hips + 0.45 * Math.cos(lean);
          const shoulder = [0.168 * side, sy, sz],
            elbow = [arm, sy - 0.272, sz + 0.04 + 0.13 * swing];
          const wrist = [arm, sy - 0.506, sz - 0.072 + 0.239 * swing];
          if (cycling || desk) {
            elbow[2] = -0.32;
            wrist[1] = cycling ? 1.267 : 0.857;
            wrist[2] = cycling ? -0.582 : -0.31;
          } else if (sits) {
            wrist[1] = hips + 0.12;
            wrist[2] = -0.259;
            elbow[1] = hips + 0.203;
          } else if ((sip || food) && side > 0) {
            elbow[2] = -0.197;
            wrist[2] = -0.221;
            wrist[1] = hips + 0.392 + 0.223 * reach;
            wrist[0] = 0.069;
          }
          ball(...shoulder, 0.084, 0.083, 0.078, shirt, T.linen, 10);
          limbs(shoulder, elbow, 0.075, 0.062, shirt);
          limbs(elbow, wrist, 0.062, 0.045, shirt);
          hand(wrist[0], wrist[1] - 0.028, wrist[2], 1);
          if (side > 0 && (sip || food)) group(wrist[0] - 0.054, wrist[1], wrist[2], 0, prop);
        }
      });
    }
    function prop() {
      if (sip) {
        const c = kind === 'coffee' ? 0xefe3cb : 0x63828c;
        lathe(
          0,
          0,
          0,
          [
            [0, -0.067],
            [0.041, -0.067],
            [0.051, 0.062],
            [0.05, 0.067],
            [0.046, 0.067],
            [0.043, -0.057],
            [0, -0.059],
          ],
          c,
          T.ceramic,
        );
        post(0, 0.04 - 0.063 * t, 0, 0.044, 0.001, kind === 'coffee' ? 0x311c16 : 0x9fc6cc, T.water);
        group(0.054, 0, 0, 0, () => arc(0, 0, 0, 0.026, 0.036, 0.006, c, T.ceramic, -2, 2, 16), 0, pi / 2);
      } else if (action.food === 'pie') {
        for (const d of [-1, 1]) ball(0, 0.009 * d, 0, 0.044, 0.011, 0.044, 0x512d1b, T.ceramic, 18);
        post(0, -0.004, 0, 0.042, 0.008, 0xefe2ce);
      } else {
        lathe(
          0,
          -0.056,
          0,
          [
            [0, 0],
            [0.047, 0],
            [0.084, 0.04],
            [0.096, 0.092],
            [0.088, 0.092],
            [0.055, 0.018],
            [0, 0.014],
          ],
          0xe6d6b8,
          T.ceramic,
        );
        ball(0, 0.03, 0, 0.083, 0.027, 0.082, 0xdbc592, T.linen, 14);
        for (let i = 0; i < 19; i++) {
          const a = i * 2.4,
            r = 0.016 + (0.052 * ((i * 19) % 7)) / 7;
          ball(
            Math.sin(a) * r,
            0.056 - r * 0.15,
            Math.cos(a) * r,
            0.018,
            0.008,
            0.016,
            [0x6b9344, 0xd08932, 0xeee3d2, 0xbd5535][i % 4],
            0,
            8,
          );
        }
      }
    }
    function hold() {
      // The cup follows the camera. Its approach and return are bounded
      // by a single activity interval, even when a user skips the animation.
      const move = Math.sin(t * pi);
      group(
        p[0],
        height,
        p[1],
        -yaw,
        () => {
          group(0.14 - 0.096 * move, -0.34 + 0.298 * move, -0.448 + 0.231 * move, 0, () => {
            group(0, 0, 0, 0, prop, 0, pitch * 0.55 + (sip ? 0.41 * move : 0));
            const x = food ? (action.food === 'pie' ? 0.052 : 0.108) : 0.073;
            const a = [x + 0.066, -0.05, 0.052],
              b = [x + 0.26, -0.252, 0.246];
            rod(a, b, 0.051, shirt, T.linen, 16, 0.076);
            rod([x + 0.059, -0.043, 0.044], [x + 0.09, -0.064, 0.074], 0.056, trim, T.linen, 16);
            ball(x + 0.022, -0.019, 0.018, 0.061, 0.046, 0.038, skin, 0, 16);
            for (let j = 0; j < 4; j++) {
              const y = 0.025 - 0.016 * j;
              rod([x + 0.009, y, 0.017], [x - 0.022, y, -0.019], 0.011, skin, 0, 10, 0.0095);
              ball(x - 0.022, y, -0.019, 0.01, 0.01, 0.01, skin, 0, 10);
            }
            rod([x + 0.035, 0.003, 0.036], [x - 0.009, 0.029, 0.038], 0.014, skin, 0, 10, 0.011);
            ball(x - 0.009, 0.029, 0.038, 0.011, 0.011, 0.011, skin, 0, 8);
          });
        },
        0,
        pitch,
      );
    }
    part(4, () => {
      if (plan) figure();
      else if (food || sip) hold();
      else if (kind === 'ergometer' && t > 0.15 && t < 0.85) {
        for (const k of [-1, 1]) {
          const [x, y, z] = pedal(action, k);
          const knee = [0.421 + k * 0.15, 0.948 + 0.82 * (y - 0.376), 2.83];
          limbs([x, 1.101, 3.21], knee, 0.091, 0.078, denim);
          limbs(knee, [x, y + 0.121, z + 0.034], 0.072, 0.052, denim);
          ball(x, y + 0.08, z, 0.067, 0.057, 0.14, shoe, T.linen, 12);
          const handX = 0.421 + k * 0.248;
          rod([0.421 + k * 0.31, 1.286, 3.126], [handX, 1.236, 2.684], 0.065, shirt, T.linen, 14, 0.045);
          hand(handX, 1.22, 2.638, 1.12);
        }
      }
    });
    return m.patches;
  }
  S.HomeActor = Object.freeze({ build, crank, seat, pedal });
})(globalThis);
