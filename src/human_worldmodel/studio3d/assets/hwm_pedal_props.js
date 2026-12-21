/* Original indoor ergometer. Dimensions in metres. Static chassis,
 * a rotating spindle and two independently tilting pedal platforms. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    P = S.PedalModel;
  const { still, held } = S.ReachProps;
  const { add, sub, mul, unit, cross, turn, first } = S.GaitRig.skeleton;
  const steel = 0x9cb5c6,
    edge = 0xd0e2e8,
    shell = 0x436176,
    ink = 0x182f42,
    carbon = 0x172633,
    black = 0x0c1c2a,
    teal = 0x38dec0,
    mint = 0x95fff0,
    gold = 0xfabc66;
  const tau = 2 * Math.PI;
  let cached;
  function build() {
    const { patch, pack } = S.ReachProps.surface();
    function tube(p, q, r, c = steel, j = still, n = 14, kind = 14, tip = r) {
      const d = sub(q, p),
        u = unit(d);
      const x = unit(cross(u, Math.abs(u[0]) < 0.8 ? [1, 0, 0] : [0, 0, 1])),
        z = cross(x, u);
      patch(
        p,
        j,
        n,
        1,
        (a, b) => {
          const w = r + (tip - r) * b,
            t = tau * a;
          return add(mul(d, b), add(mul(x, w * Math.sin(t)), mul(z, w * Math.cos(t))));
        },
        c,
        kind,
      );
    }
    function across(y, z, x1, x2, r, c, j = still, n = 24, kind = 14) {
      tube([x1, y, z], [x2, y, z], r, c, j, n, kind);
    }
    // Cross-sections of turned parts, from one axle end to the other.
    function hub(y, z, rings, j = still, n = 42) {
      for (let k = 1; k < rings.length; k++) {
        const [x0, r0] = rings[k - 1],
          [x1, r1, c, ao] = rings[k];
        patch(
          [0, y, z],
          j,
          n,
          1,
          (u, v) => {
            const r = Math.max(0.00001, r0 + (r1 - r0) * v);
            return [x0 + (x1 - x0) * v, r * Math.sin(tau * u), r * Math.cos(tau * u)];
          },
          c,
          14,
          ao,
        );
      }
    }
    function cushion(p, size, c, j = still, kind = 15, transform = (v) => v, n = 22, rows = 12, power = 1) {
      const w = (x) => Math.sign(x) * Math.abs(x) ** power;
      patch(
        p,
        j,
        n,
        rows,
        (u, v) => {
          const t = tau * u,
            a = (v - 0.5) * Math.PI,
            r = w(Math.cos(a));
          return transform([size[0] * w(Math.sin(t)) * r, size[1] * w(Math.sin(a)), size[2] * w(Math.cos(t)) * r]);
        },
        c,
        kind,
      );
    }
    // Low stabilizers and split rubber feet.
    for (const z of [-0.415, 0.46]) {
      across(0.041, z, -0.257, 0.257, 0.024, shell);
      for (const s of [-1, 1]) {
        across(0.041, z, s * 0.174, s * 0.188, 0.0255, teal);
        across(0.041, z, s * 0.188, s * 0.27, 0.031, carbon, still, 18, 15);
        cushion([s * 0.226, 0.019, z], [0.046, 0.017, 0.039], black, still, 15, (v) => v, 12, 8, 0.35);
        cushion([s * 0.27, 0.041, z], [0.004, 0.031, 0.031], ink);
      }
      cushion([0, 0.045, z], [0.048, 0.029, 0.055], ink, still, 14, (v) => v, 14, 8, 0.52);
    }
    const rear = [0, 0.051, -0.415],
      fork = [0, 0.056, 0.46],
      bridge = [0, 0.192, 0.125],
      pivot = P.shaft;
    tube(rear, bridge, 0.038, shell, still, 24, 14, 0.046);
    tube(bridge, fork, 0.044, ink, still, 24, 14, 0.031);
    tube([0, 0.188, 0.104], pivot, 0.047, ink, still, 24);
    tube(rear, [0, 0.524, -0.121], 0.026, ink);
    tube(pivot, [0, 0.621, -0.143], 0.042, shell, still, 32, 14, 0.032);
    tube([0, 0.601, -0.136], [0, 0.642, -0.151], 0.036, carbon);
    tube([0, 0.624, -0.145], [0, 0.637, -0.15], 0.037, teal);
    tube([0, 0.64, -0.15], [0, 0.819, -0.217], 0.021, steel);
    tube([0, 0.818, -0.217], [0, 0.825, -0.217], 0.033, ink);
    for (const s of [-1, 1]) {
      tube([s * 0.019, 0.809, -0.217], [s * 0.038, 0.844, -0.314], 0.005, steel);
      tube([s * 0.019, 0.811, -0.217], [s * 0.018, 0.847, -0.142], 0.005, steel);
    }
    // The nose narrows between the proximal thighs.
    const taper = ([x, y, z]) => [x * (0.68 - 0.31 * Math.tanh(z * 23)), y + z * z * 1.22, z];
    cushion([0, 0.844, -0.212], [0.086, 0.017, 0.139], teal, still, 14, taper, 32, 14, 0.65);
    cushion([0, 0.86, -0.212], [0.087, 0.024, 0.141], carbon, still, 15, taper, 36, 16, 0.62);
    // Enclosed flywheel. Raised rings, inset drum, a stripe and bolts.
    const wheelZ = 0.407,
      wheelY = 0.289;
    hub(
      wheelY,
      wheelZ,
      [
        [-0.035, 0],
        [-0.035, 0.06, ink],
        [-0.03, 0.068, shell],
        [-0.028, 0.144, ink],
        [-0.032, 0.151, black],
        [-0.032, 0.158, teal],
        [-0.032, 0.183, shell],
        [-0.027, 0.196, steel],
        [-0.02, 0.2, edge],
        [0.02, 0.2, shell],
        [0.027, 0.196, edge],
        [0.032, 0.183, steel],
        [0.032, 0.158, shell],
        [0.032, 0.151, teal],
        [0.028, 0.144, black],
        [0.03, 0.068, ink],
        [0.035, 0.06, shell],
        [0.035, 0, ink],
      ],
      still,
      80,
    );
    for (const s of [-1, 1]) {
      hub(
        wheelY,
        wheelZ,
        [
          [s * 0.037, 0],
          [s * 0.037, 0.041, black],
          [s * 0.037, 0.048, gold],
          [s * 0.031, 0.05, shell],
        ],
        still,
        40,
      );
      for (let k = 0; k < 16; k++) {
        const t = (k * tau) / 16,
          c = Math.cos(t),
          d = Math.sin(t);
        tube(
          [s * 0.03, wheelY + c * 0.113, wheelZ + d * 0.113],
          [s * 0.03, wheelY + c * 0.136, wheelZ + d * 0.136],
          0.0027,
          k % 4 === 0 ? teal : shell,
          still,
          7,
        );
      }
      const center = [s * 0.052, wheelY, wheelZ],
        top = [s * 0.047, 0.544, 0.378];
      tube([s * 0.045, 0.048, 0.46], center, 0.016, ink);
      tube(center, top, 0.017, shell);
      tube(top, [0, 0.608, 0.37], 0.021, shell);
      cushion(center, [0.019, 0.027, 0.027], steel, still, 14);
      across(wheelY, wheelZ, s * 0.062, s * 0.076, 0.013, ink, still, 6);
      cushion([s * 0.076, wheelY, wheelZ], [0.003, 0.01, 0.01], steel, still, 14, (v) => v, 10, 6);
    }
    tube(pivot, [0, 0.602, 0.37], 0.032, ink, still, 24);
    tube([0, 0.553, 0.378], [0, 0.862, 0.338], 0.037, shell, still, 28);
    tube([0, 0.814, 0.344], [0, 0.852, 0.339], 0.04, ink);
    tube([0, 0.826, 0.342], [0, 0.84, 0.34], 0.041, teal);
    tube([0, 0.852, 0.339], [0, 1.126, 0.373], 0.023, steel);
    // Handlebar, foam sleeves and polished caps.
    const [, gy, gz] = P.grip;
    tube([0, 1.091, 0.369], [0, gy, gz], 0.029, shell);
    across(gy, gz, -0.286, 0.286, 0.014, steel);
    for (const s of [-1, 1]) {
      across(gy, gz, s * 0.145, s * 0.282, 0.018, carbon, still, 24, 15);
      for (const x of [0.14, 0.281]) across(gy, gz, s * x, s * (x + 0.008), 0.0188, teal);
      for (let i = 0; i < 6; i++) across(gy, gz, s * (0.15 + i * 0.023), s * (0.152 + i * 0.023), 0.0184, ink);
      cushion([s * 0.289, gy, gz], [0.004, 0.0185, 0.0185], shell, still, 14);
    }
    // Console leans toward the rider.
    const tilt = ([x, y, z]) => [x, 0.53 * y + 0.848 * z, -0.848 * y + 0.53 * z];
    cushion([0, gy + 0.041, gz + 0.008], [0.08, 0.018, 0.058], carbon, still, 15, tilt, 20, 12, 0.33);
    cushion([0, gy + 0.052, gz - 0.009], [0.068, 0.003, 0.048], 0x255568, still, 14, tilt, 18, 10, 0.28);
    for (const x of [-0.046, -0.03, -0.014, 0.014, 0.03, 0.046])
      tube(
        [x, gy + 0.042, gz - 0.018],
        [x, gy + 0.047 + 0.016 * Math.cos(x * 37) ** 2, gz - 0.015 + 0.01 * Math.cos(x * 37) ** 2],
        0.0038,
        mint,
      );
    // A single crank transform drives both arms. The pedal bodies use
    // the foot transforms to retain a common axle without rolling over.
    hub(pivot[1], pivot[2], [
      [-0.044, 0],
      [-0.044, 0.088, ink],
      [-0.04, 0.096, steel],
      [0.04, 0.096, shell],
      [0.044, 0.088, steel],
      [0.044, 0, ink],
    ]);
    for (const s of [-1, 1]) {
      hub(
        0,
        0,
        [
          [s * 0.045, 0],
          [s * 0.045, 0.068, ink],
          [s * 0.046, 0.074, teal],
          [s * 0.041, 0.078, ink],
        ],
        held,
      );
      const y = s * P.length;
      tube([s * 0.054, 0, 0], [s * 0.054, y, 0], 0.014, edge, held, 16, 14, 0.011);
      tube([s * 0.062, 0, 0], [s * 0.062, y, 0], 0.008, shell, held);
      for (const at of [0, y]) {
        cushion([s * 0.054, at, 0], [0.015, 0.022, 0.022], steel, held, 14);
        cushion([s * 0.068, at, 0], [0.004, 0.012, 0.012], gold, held, 14, (v) => v, 12, 6);
      }
      across(y, 0, s * 0.055, s * 0.162, 0.007, steel, held);
      const { base, rotate } = S.PedalRig.cleat(s),
        id = first(s) + 2;
      const level = (v) => turn([-rotate[0], -rotate[1], -rotate[2], rotate[3]], v);
      cushion(base, [0.049, 0.012, 0.06], carbon, id, 15, level, 16, 10, 0.26);
      for (const z of [-0.041, -0.014, 0.014, 0.041]) {
        tube(add(base, level([-0.044, 0.012, z])), add(base, level([0.044, 0.012, z])), 0.005, ink, id, 9, 15);
      }
      for (const z of [-0.059, 0.059])
        tube(add(base, level([-0.04, 0, z])), add(base, level([0.04, 0, z])), 0.006, teal, id);
    }
    return pack();
  }
  S.PedalProps = Object.freeze({ mesh: () => (cached ||= build()) });
})(globalThis);
