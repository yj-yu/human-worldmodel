/* Pose and read a 46 mm wristwatch in the existing apartment. The moving
 * hand, screen, camera and touch target use the same orthonormal basis.
 * No motion in this inspection advances the day or changes physiology. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    M = S.HomeMesh,
    { Mat: T, sub, add, scale, unit, cross, apply, basis } = M;
  const pi = Math.PI,
    tau = 2 * pi;
  const mix = (a, b, t) => add(scale(a, 1 - t), scale(b, t));
  const limit = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  function smooth(p) {
    const k = limit(p, 0, 1);
    return k * k * (3 - 2 * k);
  }
  // Two links of fixed length, 280 and 261 mm. Start from the same
  // shoulder and arm swing as the standing pose. Rotate the radius over
  // the ulna as the forearm lifts, leaving a relaxed curl in the fingers.
  function pose(s, progress, wave = 0) {
    const { center, angle, gait } = S.HomeActor.floorPose(s);
    const { core, torso, lean, bend, turn } = S.HomeActor.trunk(s, { gait });
    const shoulder = core
      ? add(torso, apply([-0.168, 0.45, 0], basis(turn, bend, -lean)))
      : [-0.168, torso[1] + 0.45 * Math.cos(lean), -0.49 * Math.sin(lean)];
    const t = smooth(progress),
      u = smooth(progress * 1.18);
    const step = gait?.feet[0],
      a = step ? -step.arm : 0.15,
      b = step ? -step.elbow : -0.449;
    const dx = (step ? torso[0] - 0.231 : -0.213) - shoulder[0],
      l = Math.sqrt(0.28 ** 2 - dx ** 2);
    const upper = unit(
      mix([dx / 0.28, (-l * Math.cos(a)) / 0.28, (l * Math.sin(a)) / 0.28], [-0.31, -0.502, -0.807], u),
    );
    // A forward arc clears the torso. Leading with the thumb keeps the
    // dorsal reference away from the forearm axis throughout pronation.
    const sweep = 4 * t * (1 - t);
    const lower = unit(
      add(
        [0, 0, -0.59 * sweep],
        mix(
          [0, -Math.cos(b), Math.sin(b)],
          [0.976, 0.15 + 0.035 * wave, -0.156],
          smooth((progress - 0.06) / 0.94),
        ),
      ),
    );
    const elbow = add(shoulder, scale(upper, 0.28)),
      wrist = add(elbow, scale(lower, 0.261));
    const normal = add([0, 0.44 * sweep, 0], mix([-1, 0, 0], [0.06, 0.812, 0.58 + 0.07 * wave], t));
    const y = unit(cross(normal, lower)),
      z = cross(lower, y);
    const axes = [lower, y, z],
      world = basis(-angle, 0, 0);
    const point = (p) => add([center[0], 0, center[1]], apply(p, world));
    const display = point(add(wrist, apply([-0.032, 0, 0.0398], axes)));
    return { shoulder, elbow, wrist, axes, display, world: axes.map((v) => apply(v, world)), t };
  }
  function camera(s, aspect, h) {
    const { limb } = s.wrist,
      { frame, azimuth, tilt, zoom } = s.portrait;
    const { top, bottom, left, right } = frame;
    const w = aspect * h;
    const high = Math.max(0.15 * h, h - top - bottom),
      wide = Math.max(0.15 * w, w - left - right);
    const pivot = limb.display;
    // Put the entrance pupil ahead of the face. A short lens-to-wrist
    // distance keeps the forehead and the room outside the optical path.
    const x = limit(azimuth, -1.16, 1.16) - 0.074,
      y = limit(tilt, -0.88, 0.86) + 0.065;
    const normal = [Math.cos(y) * Math.sin(x), Math.sin(y), Math.cos(y) * Math.cos(x)];
    const distance = 0.164 + 0.064 * (1 - limb.t);
    const eye = add(pivot, scale(apply(normal, limb.world), distance));
    const up = unit(add(limb.world[1], scale(limb.world[0], -0.095)));
    const span = (0.079 + 0.147 * (1 - limb.t)) / zoom;
    const extent = h * Math.max(span / high, (1.12 * span) / wide);
    return {
      eye,
      target: pivot,
      pivot,
      distance,
      up,
      shift: [(right - left) / w, (top - bottom) / h],
      body: true,
      detail: true,
      settling: false,
      fov: 2 * Math.atan(extent / (2 * distance)),
    };
  }
  function hit(view, x, y) {
    if (!view?.pivot) return false;
    // Use the same perspective ray as the apartment picker.
    const d = sub(view.target ?? view.pivot, view.eye);
    const p = view.project(view.pivot);
    if (!p) return false;
    const edge = view.project(add(view.pivot, scale(unit(cross(d, view.up)), 0.028)));
    return (
      !!edge && Math.hypot(x - p[0], y - p[1]) <= Math.max(22, Math.hypot(edge[0] - p[0], edge[1] - p[1]))
    );
  }
  // Use the posed case, including torso sway. With the arm alongside
  // the body the dial is often edge-on. The visible strap is tappable
  // too, but the watch on the far side must not steal a torso click.
  function standbyHit(view, face, x, y) {
    if (!face) return false;
    const q = face.points;
    const point = Array.from(q.subarray(0, 3)),
      normal = Array.from(q.subarray(3, 6));
    // Looking down from the wearer's eyes exposes the underside of
    // the strap. Aim at the centre of that band instead of the dial.
    const centre = add(point, scale(normal, view.ownBody ? -0.0398 : -0.019));
    const toEye = unit(sub(view.eye, centre));
    const cos = normal.reduce((sum, v, i) => sum + v * toEye[i], 0);
    if (!view.ownBody && cos < -0.31) return false;
    const p = view.project(centre);
    if (!p) return false;
    const edge = view.project(add(centre, scale(unit(cross(toEye, view.up ?? [0, 1, 0])), 0.037)));
    return (
      !!edge && Math.hypot(x - p[0], y - p[1]) <= Math.max(17, Math.hypot(edge[0] - p[0], edge[1] - p[1]))
    );
  }
  const cache = new Map();
  // Local case coordinates are millimetres. X runs toward the knuckles.
  function surface(detail) {
    if (cache.has(detail)) return cache.get(detail);
    const m = M.create(),
      { box, rod, ball, arc, lathe, patch, group } = m;
    const steps = detail ? 112 : 52;
    const steel = 0xacb5b4,
      carbon = 0x222c32,
      ink = 0x132126,
      trim = 0x59656b,
      orange = 0xff742d;
    // The cross-section turns continuously over both woven selvages.
    // An angled shoulder on the strap meets the lugs without a flat cap.
    const band = [
      [-11, 0],
      [-11.7, 0.55],
      [-11.74, 2.05],
      [-11.45, 2.91],
      [-10.66, 3.35],
      [-9, 3.48],
      [-7, 3.55],
      [0, 3.61],
      [7, 3.55],
      [9, 3.48],
      [10.66, 3.35],
      [11.45, 2.91],
      [11.74, 2.05],
      [11.7, 0.55],
      [11, 0],
      [-11, 0],
    ];
    const fit = (a, x, r) => [x, Math.sin(a) * (33 - 0.037 * x + r), Math.cos(a) * (25.7 - 0.083 * x + r)];
    patch(steps, band.length - 1, 198, 51, 0x263b40, T.linen, (u, v, i, j) => {
      const [x, r] = band[j],
        a = u * tau;
      const [dx, dr] = sub(band[Math.min(j + 1, band.length - 1)], band[Math.max(0, j - 1)]);
      return [fit(a, x, r), unit([-dr + 0.055 * dx, 0.8 * dx * Math.sin(a), dx * Math.cos(a)])];
    });
    m.patches.at(-1).region = 12;
    for (const side of [-1, 1]) {
      group(
        0,
        0,
        0,
        0,
        () => {
          // Spring bar, brushed shoulder and recessed pin head.
          rod([-12.3, 23, 23.5], [12.3, 23, 23.5], 2.2, steel, T.metal, 16);
          for (const k of [-1, 1]) {
            rod([12.6 * k, 14.2, 31.4], [12.6 * k, 23.4, 23.5], 3.34, trim, T.metal, 14, 2.72);
            box(k * 13, 19.8, 28.6, 4.33, 7.5, 5.65, trim, T.metal, 1.1, 2);
            rod([k * 15.15, 23.4, 23.5], [k * 15.5, 23.4, 23.5], 1.49, ink, T.metal, 16);
            rod([k * 15.51, 23.4, 23.5], [k * 15.6, 23.4, 23.5], 0.93, steel, T.metal, 12);
          }
        },
        side > 0 ? 0 : pi,
      );
      if (detail) {
        for (let i = 0; i < 47; i++) {
          const a = 0.74 + 0.103 * i;
          rod(
            fit(a, side * 9.6, 3.32),
            fit(a + 0.064, side * 9.6, 3.32),
            0.28,
            0xc49962,
            T.linen,
            5,
            0.27,
            false,
          );
        }
      }
    }
    box(0, -1, -30.2, 27, 14, 3.5, carbon, T.metal, 1.5);
    for (const k of [-1, 1]) box(12 * k, -1, -28.6, 2.6, 16, 5.5, trim, T.metal, 0.85);
    const face = (fn) => group(0, 0, 0, 0, fn, 0, pi / 2);
    face(() => {
      lathe(
        0,
        0,
        0,
        [
          [0, 25],
          [17.4, 25],
          [20.6, 25.9],
          [21.9, 27.15],
          [22.4, 29.05],
          [22.4, 33.2],
          [22.2, 34],
          [19, 34.6],
          [0, 34.6],
        ],
        carbon,
        T.metal,
        steps,
      );
      lathe(
        0,
        0,
        0,
        [
          [19, 31.9],
          [22.52, 32.24],
          [22.88, 32.94],
          [22.88, 35.4],
          [22.53, 35.71],
          [20, 35.71],
        ],
        0x839095,
        T.metal,
        steps,
      );
      arc(0, 32.17, 0, 22.36, 22.36, 0.32, steel, T.chrome, 0, tau, steps);
      arc(0, 35.49, 0, 22.57, 22.57, 0.33, steel, T.chrome, 0, tau, steps);
      lathe(
        0,
        0,
        0,
        [
          [20, 35.46],
          [22.43, 35.7],
          [22.91, 36],
          [23, 37.2],
          [22.57, 38.56],
          [21.78, 39.67],
          [21.5, 39.84],
          [19.9, 39.84],
          [19.43, 39.33],
          [19.43, 37.7],
          [0, 37.7],
        ],
        0x172328,
        T.metal,
        steps,
      );
      arc(0, 39.72, 0, 21.72, 21.72, 0.185, steel, T.chrome, 0, tau, steps);
      arc(0, 39.8, 0, 19.59, 19.59, 0.16, 0x62717a, T.metal, 0, tau, steps);
    });
    for (let j = 0; j < 60; j++) {
      if (!detail && j % 5) continue;
      group(
        0,
        0,
        0,
        0,
        () => {
          const major = j % 5 === 0;
          box(
            0,
            major ? 20.64 : 20.52,
            39.87,
            major ? 0.43 : 0.21,
            major ? 1.13 : 0.56,
            0.09,
            j ? (major ? 0xe4ebe6 : 0x80939a) : orange,
            T.paint,
          );
        },
        (j * tau) / 60,
      );
    }
    // Recessed side key and a knurled crown, with an enamel witness ring.
    const pin = (a, b, r, c, k = T.metal) => rod([a, 0, 33], [b, 0, 33], r, c, k, detail ? 44 : 20);
    pin(21, 23.36, 3.41, trim);
    pin(23, 24.46, 2.61, ink);
    pin(24.06, 26.81, 3.37, carbon);
    pin(26.62, 27.03, 3.12, orange);
    pin(26.91, 27.21, 2.45, steel);
    pin(27.18, 27.27, 1.77, trim);
    if (detail)
      for (let i = 0; i < 30; i++) {
        const y = 3.38 * Math.cos((i * tau) / 30),
          z = 33 + 3.38 * Math.sin((i * tau) / 30);
        rod([24.21, y, z], [26.49, y, z], 0.18, steel, T.metal, 5, 0.18, false);
      }
    group(
      0,
      0,
      0,
      0,
      () => {
        box(22.77, 0, 32.6, 2.65, 8.42, 4.25, ink, T.metal, 1.2, 3);
        box(24, 0, 32.6, 0.64, 6.87, 2.63, orange, T.paint, 0.3);
      },
      -0.575,
    );
    for (let j = -1; j <= 1; j++) ball(-22.9, j * 1.68, 33.6, 0.17, 0.56, 0.59, ink, T.paint, 8);
    // The vertex packer converts the fan to Cartesian UVs. The display
    // shares the wall atlas but follows the wrist, even in reflections.
    patch(steps, 1, 123, 19.52, 0x10292d, T.display, (u, v) => {
      const a = -tau * u;
      return [
        [19.52 * v * Math.cos(a), 19.52 * v * Math.sin(a), 39.8],
        [0, 0, 1],
      ];
    });
    cache.set(detail, m.patches);
    return m.patches;
  }
  function draw(m, limb, coarse) {
    const [x, y, z] = limb.axes;
    m.align(limb.wrist, limb.axes, () =>
      m.group(-0.032, 0, 0, 0, () => m.instance(surface(!coarse), true, false, 0.001)),
    );
    m.align(limb.wrist, [scale(z, -1), scale(x, -1), y], () => S.HomeAvatar.hand(m, [0, 0, 0], -1, 'wrist'));
  }
  S.HomeWatchRig = Object.freeze({ pose, camera, hit, draw, standbyHit });
})(globalThis);
