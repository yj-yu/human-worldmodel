/* Four accelerometer sites, represented as illustrative inertial
 * recorders. Contact patches sample the surface of this atlas. */
(function (S) {
  'use strict';
  const H = S.CooldownHardware,
    G = S.GaitRig;
  const { first, point, blend, smooth } = G.skeleton;
  const center = [
    [0, 1053],
    [0, 1297],
    [79, 159],
    [-79, 159],
  ];
  const positions = new Map(),
    mounted = new WeakMap();
  const ink = 0x102334,
    edge = 0x3b5567,
    resin = 0xe0efeb,
    metal = 0x8aabb6;
  const accents = [0xfdac69, 0x58e1d0, 0x78bcff, 0x78bcff];
  function create(detail) {
    const gear = H.builder(detail);
    const { bind, block, wire, radial } = gear;
    const trunk = S.ExerciseStepMask.envelope(0.987, 174, 1.382);
    const lower = S.ExerciseStepMask.envelope(0.1, 80, 0.234, -62);
    const pins = [];
    let end = 0;
    for (let site = 0; site < 4; site++) {
      const [cx, cy] = center[site];
      const torso = site < 2,
        probe = torso ? trunk : lower;
      const j = torso ? 0 : first(Math.sign(cx)) + 1;
      const w = torso ? 37 : 25,
        h = torso ? 31 : 34;
      // The footplate follows the sampled surface. Its upper rim
      // transitions to a plane so that the hard casing stays flat.
      let base = -Infinity;
      for (let u = -w / 2; u <= w / 2; u += 1.5)
        for (let v = -h / 2; v <= h / 2; v += 2) base = Math.max(base, probe(cx + u, cy + v));
      base += 2.5;
      const pad = (x, y, z) => {
        const depth = probe(cx + x, cy + y) + 0.46;
        return [cx + x, cy + y, depth + ((Math.max(depth + 1.6, base) - depth) * z) / 4];
      };
      const flat = (x, y, z) => [cx + x, cy + y, base + z];
      const shift = (dx, dy) => (x, y, z) => flat(x + dx, y + dy, z);
      const dot = (x, y, r, t, c) =>
        radial(
          j,
          shift(x, y),
          [
            [0, t],
            [r, t, ink],
            [r, t + 0.32, c],
            [0, t + 0.37, c],
          ],
          detail ? 16 : 9,
        );
      const accent = accents[site];
      const hub = torso ? 0 : 2;
      const set = torso
        ? ([, y]) => {
            const r = smooth(0.953, 1.269, y);
            return [0, 1, 0, 1 - r, r];
          }
        : () => [j, 0, 0, 1, 0];
      bind(set, () => {
        block(j, pad, w + 7, h + 9, 7, 0, 4, edge, ink, 15);
        block(j, flat, w + 2, h + 2, 6, -0.2, 1.9, accent, ink, 15);
        block(j, flat, w, h, 5.5, 1.4, 6.1, resin, metal);
        block(j, flat, w - 2.8, h - 3, 4.7, 7, 1.3, ink, edge, 15);
        block(j, shift(0, 3), w - 6.8, 11 + hub, 3, 8.2, 0.84, edge, ink, 15);
        block(j, shift(0, 3), w - 7.8, 10 + hub, 2.8, 8.85, 0.66, 0x163345, ink, 15);
        dot(0, 3, 2.5, 9.53, accent);
        if (detail) {
          dot(-w * 0.3, -h * 0.29, 1.3, 8.4, metal);
          dot(w * 0.3, -h * 0.29, 1.3, 8.4, metal);
          for (let k = -2; k <= 2; k++)
            wire(j, (v) => flat(k * 1.84, -10 + v * 3, 8.41), 0.36, edge, 1, [0, 0, 1], 15, 5);
          for (const d of [-1, 1])
            wire(j, (v) => flat(d * (4.8 + v * (w / 2 - 10.3)), 3, 9.56), 0.32, accent, 2, [0, 1, 0], 15, 5);
          for (let k = 0; k < 3; k++) dot((k - 1) * 2.4, h / 2 - 3.9, 0.46, 8.4, accent);
        }
      });
      if (site === 1) end = gear.size();
      const xyz = flat(0, 3, 9.9).map((v) => v * 0.001);
      pins.push({ xyz, torso, j, weight: torso ? Math.round(255 * smooth(0.953, 1.269, xyz[1])) / 255 : 0 });
    }
    const mesh = gear.finish();
    return { mesh, pins, end };
  }
  function model(detail = true) {
    if (!positions.has(detail)) positions.set(detail, create(detail));
    return positions.get(detail);
  }
  const concat = (a, b) => {
    const x = new a.constructor(a.length + b.length);
    x.set(a);
    x.set(b, a.length);
    return x;
  };
  function mount(pose, detail = true) {
    const other = pose.props;
    if (!other || other.vent) throw new RangeError('recorders');
    if (!mounted.has(other)) mounted.set(other, new Map());
    const variants = mounted.get(other);
    if (!variants.has(detail)) {
      const { mesh: m, end } = model(detail);
      const props = {
        ...other,
        count: other.count + m.count,
        vertices: concat(other.vertices, m.vertices),
        weights: concat(other.weights, m.weights),
        indices: concat(
          other.indices,
          m.indices.map((i) => i + other.count),
        ),
      };
      props.triangles = props.indices.length / 3;
      props.vent = H.registration(props, other.count, other.count + end);
      variants.set(detail, props);
    }
    return { ...pose, props: variants.get(detail) };
  }
  function anchors(pose, chest) {
    const skin = S.Body.anatomy().byId[1781];
    const bone = (j) => pose.bones.subarray(j * 8, j * 8 + 8);
    return model(false).pins.map(({ xyz, torso, j, weight }) => {
      if (!torso) return point(bone(j), xyz);
      const dx = [];
      S.Thorax.field(skin, ...xyz, dx);
      const p = xyz.map((v, k) => v + dx[k] + dx[3 + k] * chest.t);
      return point(blend(bone(0), bone(1), weight), p);
    });
  }
  S.EffortRecorder = Object.freeze({ model, mount, anchors });
})(globalThis.HWMStudio);
