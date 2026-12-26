/* Packed ground lighting. A one-metre grid avoids a per-fragment
 * loop over the scene's path and bridge fixtures. The blue channel
 * approximates shade immediately underneath trees. */
(function (S) {
  'use strict';
  const H = S.HanGeo;
  const size = 1536;
  function ground(g, green, traffic) {
    const image = new Uint8Array(size * size * 4);
    function deposit(p, r, gain, band) {
      const x = p[0] + size * 0.5,
        z = p[2] + size * 0.5;
      if (x + r < 0 || z + r < 0 || x - r >= size || z - r >= size) return;
      const q = 1 / (r * r);
      const endX = Math.min(size - 1, Math.ceil(x + r)),
        endZ = Math.min(size - 1, Math.ceil(z + r));
      for (let j = Math.max(0, Math.floor(z - r)); j <= endZ; j++) {
        const dz = (z - j - 0.5) ** 2;
        for (let i = Math.max(0, Math.floor(x - r)); i <= endX; i++) {
          const s = 1 - q * ((x - i - 0.5) ** 2 + dz);
          if (s <= 0) continue;
          const k = (j * size + i) * 4 + band;
          image[k] = Math.min(255, image[k] + Math.floor(s * s * gain));
        }
      }
    }
    for (const { p, h } of green.trees) {
      deposit(p, 0.42 * h, 63, 2);
      deposit(p, 1.42, 166, 2);
    }
    for (const { p } of green.clumps) deposit(p, 1.56, 86, 2);
    for (const t of g.tracks) {
      const elevated = ['arch', 'sidewalk', 'access', 'deck', 'lookout'].includes(t.kind);
      const side = H.ribbon(t.points, 0, -t.width * 0.46).map((r) => r[0]);
      H.along(side, 4, (p) => deposit(p, t.width * 1.82, 16, elevated ? 1 : 0));
      H.along(side, elevated ? 14.7 : 22.5, (p) => deposit(p, elevated ? 11 : 16, 123, elevated ? 1 : 0), 12);
    }
    for (const t of traffic) {
      if (t.kind !== 'road') continue;
      const side = H.ribbon(t.points, 0, t.width * 0.5 - 0.21).map((r) => r[0]);
      H.along(side, 38, (p) => deposit(p, 26, 170, 0), 4);
      H.along(t.points, 6, (p) => deposit(p, 11, 19, 1), 6);
    }
    for (const bank of g.banks) {
      const line = H.ribbon(
        bank.concat([bank[0]]).map((q) => H.at(q, 5)),
        0,
        -4,
      );
      H.along(
        line.map((q) => q[0]),
        22,
        (p) => deposit(p, 17, 94, 0),
      );
    }
    for (const i of g.structures) {
      const pts = g.way(i).map((p) => H.at(p, g.ground));
      H.along(pts, 6.45, (p) => deposit(p, 10.6, 77, 0), 1);
    }
    for (const n of g.names) deposit(n.anchor, 15, 114, 1);
    return image;
  }
  S.HanLights = Object.freeze({ size, ground });
})(globalThis.HWMStudio);
