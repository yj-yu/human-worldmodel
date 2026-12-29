/* Endoscope-inspired illustrative finish. Texture, tint and light are
 * synthetic. Lock them to neutral coordinates even during expiration. */
(function (S) {
  'use strict';
  let tile;
  function noise() {
    if (tile) return tile;
    tile = new Uint8Array(64 * 64 * 64);
    let seed = 0xe1b3881;
    for (let i = 0; i < tile.length; i++) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      tile[i] = seed >>> 24;
    }
    return tile;
  }
  // Same periodic linear sampler as a WebGL2 R8 volume at (p+.5)/64.
  function field(x, y, z) {
    const i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z);
    const a = x - i,
      b = y - j,
      c = z - k;
    const x0 = i & 63,
      x1 = (i + 1) & 63,
      y0 = (j & 63) << 6,
      y1 = ((j + 1) & 63) << 6;
    const z0 = (k & 63) << 12,
      z1 = ((k + 1) & 63) << 12;
    const u = (1 - a) * (1 - b),
      v = a * (1 - b),
      w = (1 - a) * b,
      q = a * b;
    const r =
      tile[x0 + y0 + z0] * u + tile[x1 + y0 + z0] * v + tile[x0 + y1 + z0] * w + tile[x1 + y1 + z0] * q;
    const s =
      tile[x0 + y0 + z1] * u + tile[x1 + y0 + z1] * v + tile[x0 + y1 + z1] * w + tile[x1 + y1 + z1] * q;
    return (r + (s - r) * c) / 255 - 0.5;
  }
  const sat = (x) => Math.max(0, Math.min(1, x));
  // A geometric range view uses five-millimetre bands. Depth here is
  // distance along a camera ray in the deformed display, never wall thickness.
  function range(rgba, p, d, dot) {
    const a = sat(d * 0.1),
      b = sat((d - 10) / 10),
      c = sat((d - 20) / 28);
    const line = sat(1 - Math.abs(d - 5 * Math.round(d / 5)) / 0.11) * sat(2.5 - 0.052 * d);
    const shade = (0.57 + 0.43 * Math.sqrt(dot)) * (1 - 0.56 * sat((d - 48) / 28));
    rgba[p] = shade * (254 - 204 * a + 4 * b - 12 * c) + 50 * line;
    rgba[p + 1] = shade * (205 + 11 * a - 87 * b - 93 * c) + 50 * line;
    rgba[p + 2] = shade * (110 + 82 * a + 27 * b - 117 * c) + 50 * line;
  }
  function shade({ cam, g, depth, width, height, focal }, rgba, mode = 0) {
    noise();
    const { eye, right, front, up, transform, at } = cam;
    const reach = 5.5 + 2.31 * at.r;
    for (let row = 0; row < height; row++) {
      const b = (height * 0.5 - 0.5 - row) / focal;
      for (let i = 0, t = row * width; i < width; i++, t++) {
        const k = t * 5,
          p = t * 4;
        rgba[p + 3] = 255;
        if (!depth[t]) {
          rgba[p] = 15;
          rgba[p + 1] = 4;
          rgba[p + 2] = 9;
          continue;
        }
        const a = (i + 0.5 - width * 0.5) / focal;
        const z = 1 / depth[t];
        const len = Math.sqrt(1 + a * a + b * b),
          d = z * len;
        if (mode === 2) {
          const nx = g[k],
            ny = g[k + 1],
            nz = g[k + 2];
          range(
            rgba,
            p,
            d,
            sat((nx * a + ny * b + nz) / (len * Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-7))),
          );
          continue;
        }
        const x = (eye[0] + z * (front[0] + a * right[0] + b * up[0])) / transform.scale;
        const dy = eye[1] + z * (front[1] + a * right[1] + b * up[1]);
        const y = dy > 155 ? dy : 155 + (dy - 155) / transform.vertical;
        const w = (eye[2] + z * (front[2] + a * right[2] + b * up[2]) + 39) / transform.scale - 39;
        const broad = field(0.17 * x, 0.13 * y, 0.17 * w);
        const fiber = field(0.41 * x - 0.06 * y, 0.23 * y + 0.32 * broad, 0.44 * w + 0.61 * broad);
        const middle = field(1.33 * x, 0.92 * y + fiber, 1.46 * w + broad);
        const grain = field(4.52 * x, 4.33 * y, 4.61 * w);
        const pore = field(12.4 * x, 12.1 * y, 13.5 * w);
        const fine = sat(1.65 - (d * 9) / focal);
        const rough = middle * 0.46 + grain * 0.68 + 0.83 * pore * fine;
        const furrow =
          sat((y - 82) * 0.105) * g[k + 3] * Math.sin(1.13 * y - 0.11 * x + 0.23 * w + 1.4 * broad);
        const filaments = sat(1 - Math.abs(fiber + 0.16 * middle + 0.031 * grain) * 30);
        const branch = filaments * sat(0.22 + 1.8 * broad + 0.6 * middle) * sat(1.4 - (d * 4) / focal);
        const m = 0.188 * rough,
          h = 0.196 * (0.56 * grain + fiber * 0.54 - 0.8 * fine * pore - 0.3 * middle) + 0.065 * furrow,
          l = 0.185 * (0.22 * grain + broad * 0.26 + 0.29 * middle - 0.84 * pore * fine);
        const nx = g[k] + m * right[0] + h * right[1] + l * right[2];
        const ny = g[k + 1] + m * up[0] + h * up[1] + l * up[2];
        const nz = g[k + 2] + m * front[0] + h * front[1] + l * front[2];
        const n = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-7);
        const view = sat(((nx * a + ny * b + nz) * n) / len);
        const diffuse = sat(
          (g[k] * (a + 0.1) + g[k + 1] * (b - 0.08) + g[k + 2]) /
            Math.sqrt(
              (1 + (a + 0.1) * (a + 0.1) + (b - 0.08) * (b - 0.08)) *
                (g[k] * g[k] + g[k + 1] * g[k + 1] + g[k + 2] * g[k + 2] + 1e-7),
            ),
        );
        const incidence = 0.34 + 0.57 * Math.sqrt(diffuse) + 0.09 * view;
        const loss = 1 / (1 + (d * d) / (reach * reach));
        const shade = (0.23 + 0.77 * Math.sqrt(loss)) * Math.sqrt(loss);
        const angle = 1 / (1 + 0.28 * (a * a + b * b));
        const light = angle * incidence * shade;
        const body = 0.135 * broad + 0.135 * fiber + 0.075 * middle + 0.054 * rough + 0.057 * furrow;
        // Broad veil and a narrower wet highlight from a coaxial source.
        const sq = view * view,
          s4 = sq * sq,
          s8 = s4 * s4,
          s16 = s8 * s8;
        const gloss =
          angle *
          loss *
          (18 * sq + 48 * s4 + 50 * s16 + 300 * s16 * s16 * s16) *
          sat(0.78 + 0.49 * grain + 0.61 * middle + 0.41 * pore * fine);
        const raw = 9 + light * (344 + 128 * body - 18 * branch) + gloss * 0.9;
        const red = raw <= 209 ? raw : 209 + (46 * (raw - 209)) / (raw - 163);
        const green = 2 + light * (142 + 204 * body + 21 * light - 42 * branch) + gloss * 0.95;
        const blue = 5 + light * (119 + 148 * body + 17 * light - 38 * branch) + gloss;
        const mark = mode === 1 ? (g[k + 4] > 1.5 ? 0.91 : g[k + 4] * 0.35) : 0;
        rgba[p] = red + (37 + 26 * light - red) * mark;
        rgba[p + 1] = green + (94 + 169 * light - green) * mark;
        rgba[p + 2] = blue + (124 + 133 * light - blue) * mark;
      }
    }
    return rgba;
  }
  S.AirwayMaterial = Object.freeze({ noise, shade });
})(globalThis.HWMStudio);
