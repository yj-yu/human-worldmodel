/* Local jaw coordinates in millimetres. The reference is a right gum
 * chew from Table 4, NORM, doi:10.3390/dj12060161. The table describes
 * aggregate dimensions, not a measured trajectory or a food model.
 * Posing never writes to the intake clock. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const reference = Object.freeze({
    seconds: 0.8,
    gap: 15.6,
    width: 2.6,
    slice: 2,
    opening: 99.1,
    closing: 99.8,
  });
  const chewStart = 0.728;
  const clip = (x) => Math.min(1, Math.max(0, x));
  const smooth = (u) => u * u * (3 - 2 * u);
  const ease = (a, b, x) => smooth(clip((x - a) / (b - a)));
  // Minimum-jerk rise and fall. The peak slope of the quintic is 15/8.
  // Use both peak speeds to set the time moving. Hold the remainder closed.
  const ramp = (x) => x * x * x * (10 + x * (-15 + 6 * x));
  const speed = (x) => 30 * x * x * (1 - x) * (1 - x);
  const up = (1.875 * reference.gap) / reference.opening;
  const down = (1.875 * reference.gap) / reference.closing;
  const wait = reference.seconds - up - down;
  function cycle(u, side = 1) {
    const t = clip(u) * reference.seconds;
    const a = clip((t - 0.24 * wait) / up),
      b = clip((t - 0.24 * wait - up) / down);
    const gap = reference.gap * clip(ramp(a) - ramp(b));
    const velocity = reference.gap * (speed(a) / up - speed(b) / down);
    // Match the two branches at the reported 2 mm frontal slice.
    // The split between the branches and their curvature are illustrative.
    const { slice, width, gap: max } = reference;
    const curve = (gap / slice) * ((max - gap) / (max - slice)) ** 2;
    const lateral = side * width * (b > 0 ? 0.84 : -0.16) * curve;
    return { gap, lateral, velocity, stage: gap <= 0 ? 'closed' : a < 1 ? 'open' : 'return' };
  }
  // Piece, chopstick bundle and spoon each allocate one illustrative
  // chewing loop after releasing a mouthful. Drinks only part the lips.
  function pose(dish) {
    const state = dish.frame || dish.state || dish;
    const t = state.t ?? dish.phase;
    const side = state.i % 2 ? -1 : 1;
    const open = ease(0.742, 0.951, dish.reach);
    const scale = dish.drink ? 0.294 : dish.sticks ? 0.69 : dish.spoon ? 0.84 : 1;
    const seal = dish.drink ? 1 : 1 - ease(0.624, 0.737, t);
    const part = open * scale * seal;
    const contact = part * 13.3;
    const chew = clip((t - chewStart) / (1 - chewStart));
    const active = !dish.drink && chew > 0;
    const sample = active ? cycle(chew, side) : null;
    return {
      gap: contact + (sample?.gap ?? 0),
      lateral: sample?.lateral ?? 0,
      parted: part,
      side,
      chew,
      stage: sample?.stage ?? (part > 0 ? 'bite' : 'closed'),
    };
  }
  // Hinge under the ear at [0, -11, -4]. A lower incisor in the closed
  // jaw is 51 mm below it and 91 mm forward. Solve the rotation to match
  // the vertical separation exactly. Small anterior glide is an assumption.
  function joint({ gap, lateral }) {
    const drop = 51,
      arm = 91;
    const angle = Math.asin((drop + gap) / Math.hypot(drop, arm)) - Math.atan2(drop, arm);
    return {
      s: Math.sin(angle),
      c: Math.cos(angle) - 1,
      x: lateral,
      glide: 3.05 * (gap / reference.gap) ** 2,
    };
  }
  // Share the weights of each cached patch over all poses. The lower
  // face follows the jaw, easing into the cheeks. Leave the nose, upper
  // face, back of the neck and cranium at rest. The lips use the same
  // field as the surrounding skin, including the sealed part of a chew.
  const fields = new WeakMap();
  function weights(patch) {
    if (fields.has(patch)) return fields.get(patch);
    const points = patch.points;
    const field = new Float32Array(points.length / 6);
    for (let i = 0; i < points.length; i += 6) {
      const x = Math.abs(points[i] * 1000),
        y = -points[i + 1] * 1000,
        z = -points[i + 2] * 1000;
      const cheek = ease(21, 56, x);
      const row = ease(47 - cheek * 20, 90 - cheek * 5, y);
      field[i / 6] = row * ease(-29, 60, z);
    }
    fields.set(patch, field);
    return field;
  }
  // Recompute tangent normals on the moving rings. Preserve the winding
  // of the rest surface and the matching samples on the sagittal seam.
  function normals(patch, p, w) {
    const { points: src, nx, ny } = patch;
    const stride = nx + 1;
    const seam = patch.m === S.HomeMesh.Mat.face;
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const k = j * stride + i;
        if (!w[k]) continue;
        const l = 6 * (k + (i ? -1 : seam ? nx - 1 : 0));
        const r = 6 * (k + (i < nx ? 1 : seam ? 1 - nx : 0));
        const a = 6 * (j ? k - stride : k),
          b = 6 * (j < ny ? k + stride : k);
        const ux = p[r] - p[l],
          uy = p[r + 1] - p[l + 1],
          uz = p[r + 2] - p[l + 2];
        const vx = p[b] - p[a],
          vy = p[b + 1] - p[a + 1],
          vz = p[b + 2] - p[a + 2];
        const x = uy * vz - uz * vy,
          y = uz * vx - ux * vz,
          z = ux * vy - uy * vx;
        const len = Math.sqrt(x * x + y * y + z * z);
        if (len < 1e-12) continue;
        const n = 6 * k + 3;
        const f = (x * src[n] + y * src[n + 1] + z * src[n + 2] < 0 ? -1 : 1) / len;
        p[n] = x * f;
        p[n + 1] = y * f;
        p[n + 2] = z * f;
      }
  }
  function skin(pose) {
    if (!pose || pose.gap < 0.00001) return null;
    const { s, c, x, glide } = joint(pose);
    const M = S.HomeMesh.Mat;
    return (patch) => {
      if (patch.m !== M.face && !(patch.m === M.skin && [2, 3, 7].includes(patch.region))) return null;
      const w = weights(patch),
        src = patch.points;
      const p = src.slice();
      for (let j = 0; j < w.length; j++) {
        const t = w[j];
        if (!t) continue;
        const i = 6 * j;
        const y = src[i + 1] + 0.011,
          z = src[i + 2] + 0.004;
        p[i] += t * x * 0.001;
        p[i + 1] += t * (c * y + s * z);
        p[i + 2] += t * (c * z - s * y - glide * 0.001);
      }
      normals(patch, p, w);
      return p;
    };
  }
  S.HomeJaw = Object.freeze({ reference, chewStart, cycle, pose, joint, skin });
})(globalThis);
