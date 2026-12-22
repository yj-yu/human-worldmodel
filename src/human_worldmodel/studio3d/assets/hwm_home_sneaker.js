/* Original low-top sneakers. Cross sections are given in millimetres
 * from the ankle. The same sole profile is used in HomeGait.shoe. */
(function (root) {
  'use strict';
  const S = root.HWMStudio;
  const profiles = new Map();
  // Heel to toe, half width, outsole bottom, welt, upper, inset.
  const stations = [
    [-79, 0.4, -76, -75.9, -75.7, 0],
    [-77, 15, -82, -59, -36, 0],
    [-73, 24, -86, -57, -7, 0],
    [-64, 39, -92, -56, 10, 0],
    [-52, 48, -97, -56, 17, 0],
    [-34, 54, -97, -56, 20, 0],
    [-9, 55, -97, -57, 21, 0],
    [18, 53, -97, -59, 22, 0],
    [45, 53, -97, -61, 21, 0],
    [70, 55, -97, -63, 9, 1],
    [92, 58, -97, -65, -3, 2],
    [111, 60, -97, -65, -14, 3],
    [128, 61, -97, -65, -23, 4],
    [146, 59, -97, -65, -27, 6],
    [163, 55, -97, -65, -31, 8],
    [171, 51, -97, -65, -34, 9],
    [184, 42, -93, -62, -40, 11],
    [195, 28, -86, -61, -47, 14],
    [199, 17, -78.4, -63, -53, 14],
    [201, 0.4, -75, -74.9, -74.7, 14],
  ];
  // Exact bottom-centre samples common to both mesh resolutions.
  const pads = stations
    .filter(([u]) => [-52, 70, 163, 195].includes(u))
    .map(([u, , h, , , shift]) => [u * 0.001, h * 0.001, shift * 0.001]);
  const shape = [
    [0, 0],
    [0.86, 0],
    [0.958, 0.048],
    [0.998, 0.159],
    [1, 0.26],
    [0.992, 0.311],
    [0.992, 0.416],
    [1, 0.48],
    [1, 0.792],
    [0.974, 0.935],
    [0.918, 1],
    [0.924, 1.212],
    [0.859, 1.47],
    [0.721, 1.72],
    [0.57, 1.883],
    [0.32, 1.976],
    [0, 2],
  ];
  const tread = stations.flatMap(([u, r, b, y, , x]) =>
    shape.slice(0, 5).map(([width, h]) => [u * 0.001, r * width * 0.001, (b + h * (y - b)) * 0.001, x * 0.001]),
  );
  function make(coarse, side) {
    const { Mat: T, sub, cross, unit, scale, create } = S.HomeMesh;
    const rows = stations.filter(([u]) => !coarse || ![-73, -34, 18, 45, 128, 199].includes(u));
    // A compound section from the centre of the tread, around one
    // curved edge and up over the instep. Fractions of the stack height.
    const mesh = [];
    for (const k of [-1, 1]) {
      const points = rows.map(([u, r, b, y, h, x]) =>
        shape.map(([width, z]) => [
          (k * r * width - side * x) * 0.001,
          (z <= 1 ? b + z * (y - b) : y + (z - 1) * (h - y)) * 0.001,
          -u * 0.001,
        ]),
      );
      function panel(i0, i1, j0, j1, color, m = T.linen) {
        const cols = Array.from({ length: i1 - i0 + 1 }, (_, i) => i0 + i).filter(
          (i) => !coarse || ![2, 5, 7, 9, 11, 13, 15].includes(i),
        );
        const nx = cols.length - 1,
          ny = j1 - j0;
        const base = new Float32Array((nx + 1) * (ny + 1) * 6);
        let index = 0;
        for (let j = j0; j <= j1; j++)
          for (const i of cols) {
            const p = points[j][i];
            const up = sub(points[j][Math.min(shape.length - 1, i + 1)], points[j][Math.max(0, i - 1)]);
            const along = sub(points[Math.min(rows.length - 1, j + 1)][i], points[Math.max(0, j - 1)][i]);
            const normal = scale(unit(cross(along, up)), k);
            base.set(p, index);
            base.set(normal, index + 3);
            index += 6;
          }
        mesh.push({ base, first: j0, patch: { nx, ny, color, m, w: 1, h: 1, points: base.slice() } });
      }
      const tail = rows.length - 1;
      panel(0, 4, 0, tail, 0x8e694c);
      panel(4, 6, 0, tail, 0x353d3b);
      panel(6, 10, 0, tail, 0xe4dac7);
      const heel = rows.findIndex((q) => q[0] === -9),
        toe = rows.findIndex((q) => q[0] === 146);
      panel(10, 16, 0, heel, 0x32635e);
      panel(10, 16, heel, toe, 0xe0d5be);
      panel(10, 16, toe, tail, 0xbcae94);
    }
    // The collar and laces sit behind the flex joint.
    const g = create(undefined, coarse);
    g.arc(0, 0.014, 0.008, 0.047, 0.061, 0.009, 0x254e4a, T.linen, 0, 2 * Math.PI, 24);
    g.ball(0, 0.017, -0.041, 0.034, 0.012, 0.027, 0xb7aa92, T.linen, 14);
    for (const k of [-1, 1]) {
      const rail = (i) => [k * 0.028, 0.016 - 0.0074 * i, -0.045 - 0.014 * i];
      g.rod(rail(-0.21), rail(3.24), 0.006, 0x9d8c74, T.linen, 9, 0.005);
      for (let i = 0; i <= 3; i++) {
        const a = rail(i);
        if (!coarse) g.post(a[0], a[1] + 0.002, a[2], 0.0054, 0.009, 0x847562, T.metal, 8);
        if (!i) continue;
        const b = rail(i - 1);
        b[0] *= -1;
        const c = [0, (a[1] + b[1]) * 0.5 + 0.0085 + k * 0.0024, (a[2] + b[2]) * 0.5];
        for (const p of [a, b]) {
          p[1] += 0.006;
          g.rod(p, c, 0.0034, 0xf8f1e4, T.linen, 8, 0.0038, false);
        }
      }
      if (!coarse)
        for (let i = 0; i < 2; i++) {
          const z = 0.009 - i * 0.014;
          g.rod([k * 0.051, -0.053, z], [k * 0.039, -0.006, z - 0.028], 0.0039, 0x427671, T.linen, 8);
        }
    }
    return { rows, mesh, parts: mesh.map((p) => p.patch), heel: g.patches };
  }
  const flat = S.HomeGait.shoe();
  function draw(m, side, boot = flat, coarse = false) {
    const key = coarse ? side : 2 * side;
    if (!profiles.has(key)) profiles.set(key, make(coarse, side));
    const { rows, mesh, parts, heel } = profiles.get(key);
    const frame = rows.map(([u]) => boot.strip(0.001 * u));
    for (const {
      base,
      first,
      patch: { nx, ny, points },
    } of mesh) {
      let p = 0;
      for (let j = 0; j <= ny; j++) {
        const { y, z, c, s } = frame[first + j];
        for (let i = 0; i <= nx; i++) {
          const offset = base[p + 1] - S.HomeGait.pivot;
          points[p + 1] = y + c * offset;
          points[p + 2] = z + s * offset;
          points[p + 4] = c * base[p + 4] - s * base[p + 5];
          points[p + 5] = s * base[p + 4] + c * base[p + 5];
          p += 6;
        }
      }
    }
    m.instance(parts, true);
    m.group(0, 0, 0, 0, () => m.instance(heel, true), 0, boot.pitch);
  }
  S.HomeSneaker = Object.freeze({ draw, pads, tread });
})(globalThis);
