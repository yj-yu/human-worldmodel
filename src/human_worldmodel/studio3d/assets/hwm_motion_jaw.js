/* Lower teeth, gingiva and mandible share one rigid transform. The two
 * condyles and the lower incisors are in atlas coordinates (metres).
 * The condylar slide, lip blend and tongue coupling are visual assumptions. */
(function (S) {
  'use strict';
  const { add, point, qmul, qx, smooth, transform, turn } = S.GaitRig.skeleton;
  const hinge = [-0.00066, 1.581, 0.0065];
  const incisor = [-0.0006, 1.53165, 0.0871];
  const head = 2,
    jaw = 57;
  const lower = (id) => id === 1827 || id === 801 || (id >= 1782 && id <= 1788) || (id >= 1796 && id <= 1802);
  const upper = (id) => id === 800 || (id >= 1789 && id <= 1795) || (id >= 1803 && id <= 1809);
  function bind(weights, j, id, x, y, z) {
    if (lower(id)) {
      weights[j] = jaw;
      weights[j + 1] = weights[j + 2] = weights[j + 5] = weights[j + 6] = 0;
      weights[j + 4] = 255;
      return;
    }
    // Do not move the upper teeth or bones of the orbit. Feather the
    // lower face into both the resting cervical blend and the upper lip.
    if (id !== 1781 && id !== 877 && id !== 872 && id !== 873 && id !== 875 && id !== 1883 && id !== 1885)
      return;
    const width = Math.abs(x + 0.00066);
    const lips = smooth(0.058, 0.094, z) * (1 - smooth(0.017, 0.035, width));
    const opening = 1 - smooth(1.524 + lips * 0.008, 1.559 - lips * 0.019, y);
    const visible =
      opening * smooth(1.457, 1.503, y) * smooth(-0.005, 0.046, z) * (1 - smooth(0.044, 0.071, width));
    const a =
      id === 872
        ? 0.27 + 0.47 * smooth(0.02, 0.084, z)
        : id === 1883 || id === 1885
          ? 1 - smooth(1.54, 1.56, y)
          : visible;
    const w = Math.round(255 * a);
    if (!w) return;
    // Preserve exactly 255 across the three packed influences.
    weights[j + 2] = jaw;
    weights[j + 6] = w;
    weights[j + 5] = Math.round(weights[j + 5] * (1 - w / 255));
    weights[j + 4] = 255 - w - weights[j + 5];
  }
  function geometry(gap, lateral = 0) {
    if (!(gap >= 0 && gap <= 28 && Math.abs(lateral) <= 12)) throw new RangeError('jaw excursion');
    const g = gap * 0.001;
    const dy = incisor[1] - hinge[1],
      dz = incisor[2] - hinge[2];
    const shift = [lateral * 0.001, -0.15 * g, 0.32 * g];
    // Solve for displacement of the incisal edge relative to closure.
    // The condyle moves forward and down as the jaw opens.
    let lo = 0,
      hi = 0.48;
    for (let k = 0; k < 32; k++) {
      const t = (lo + hi) * 0.5;
      if (dy * (1 - Math.cos(t)) + dz * Math.sin(t) - shift[1] < g) lo = t;
      else hi = t;
    }
    const angle = g ? (lo + hi) * 0.5 : 0;
    const r = qx(angle);
    return { angle, shift, local: transform(r, hinge, add(hinge, shift)) };
  }
  function pose(bones, frame) {
    const parent = bones.subarray(head * 8, head * 8 + 8);
    const { angle, shift } = geometry(frame.gap, frame.lateral);
    const q = qmul(parent, qx(angle));
    const center = add(point(parent, hinge), turn(parent, shift));
    bones.set(transform(q, hinge, center), jaw * 8);
  }
  S.MotionJaw = Object.freeze({ jaw, head, hinge, incisor, lower, upper, bind, geometry, pose });
})(globalThis.HWMStudio);
