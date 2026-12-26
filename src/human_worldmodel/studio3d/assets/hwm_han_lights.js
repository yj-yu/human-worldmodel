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
    for (const [point, radius, gain] of green.fixtures || []) deposit(point, radius, gain, 0);
    for (const t of g.tracks) {
      if (t.kind === 'bank') continue;
      const elevated = ['arch', 'sidewalk', 'access', 'deck', 'lookout'].includes(t.kind);
      const side = H.ribbon(t.points, 0, -t.width * 0.46).map((r) => r[0]);
      H.along(side, 4, (p) => deposit(p, t.width * 1.82, 16, elevated ? 1 : 0));
      H.along(side, elevated ? 14.7 : 22.5, (p) => deposit(p, elevated ? 11 : 16, 123, elevated ? 1 : 0), 12);
    }
    for (const t of traffic) {
      if (t.kind !== 'road') continue;
      const side = H.ribbon(
        t.core || t.points,
        0,
        (t.core && t.speed > 0 ? -1 : 1) * (t.width * 0.5 - 0.21),
      ).map((r) => r[0]);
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
    // Store a 16 m distance band at the waterline in the spare alpha
    // channel. Measuring from the toe instead of the crest keeps the
    // shallow tint beside each rock even on the wide sloping sections.
    function edge(p, q) {
      const dx = q[0] - p[0],
        dz = q[2] - p[2],
        d = dx * dx + dz * dz;
      if (d < 1e-8) return;
      const x = p[0] + size * 0.5,
        z = p[2] + size * 0.5,
        r = 16;
      const u = Math.max(0, Math.floor(x + Math.min(0, dx) - r));
      const v = Math.max(0, Math.floor(z + Math.min(0, dz) - r));
      const U = Math.min(size, Math.ceil(x + Math.max(0, dx) + r));
      const V = Math.min(size, Math.ceil(z + Math.max(0, dz) + r));
      for (let j = v; j < V; j++) {
        const b = j + 0.5 - z;
        for (let i = u; i < U; i++) {
          const a = i + 0.5 - x,
            t = Math.max(0, Math.min(1, (dx * a + dz * b) / d));
          const d2 = (a - t * dx) ** 2 + (b - t * dz) ** 2;
          if (d2 >= r * r) continue;
          const k = (j * size + i) * 4 + 3;
          image[k] = Math.max(image[k], Math.round(255 * (1 - Math.sqrt(d2) / r)));
        }
      }
    }
    const { sections } = S.HanShore.profile(g);
    for (let i = 0; i < sections.length; i++)
      edge(sections[i].water, sections[(i + 1) % sections.length].water);
    for (const ring of g.banks) {
      let prev = H.at(ring.at(-1), 0);
      for (const point of ring) {
        const p = H.at(point, 0);
        edge(prev, p);
        prev = p;
      }
    }
    return image;
  }
  S.HanLights = Object.freeze({ size, ground });
})(globalThis.HWMStudio);
