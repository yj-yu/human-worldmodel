/* A small seamless procedural 3-D material for the software lung preview.
 * These markings illustrate the surface. They are not resolved alveoli.
 * The field is attached in millimetres to the undeformed reference mesh.
 * No browser image, network resource or time-dependent seed is used. */
(function (S) {
  'use strict';
  let field;
  function material() {
    // Eight disordered cells per axis. Distances to the two nearest sites
    // describe the boundary. Cache the sampler rather than a camera image.
    const tile = new Float32Array(64 * 64 * 64);
    const jitter = new Float32Array(8 * 8 * 8 * 4);
    let word = 775467;
    const next = () => {
      word = (Math.imul(1664525, word) + 1013904223) >>> 0;
      return word / 4294967296;
    };
    for (let i = 0; i < jitter.length; i++) jitter[i] = 0.16 + 0.68 * next();
    for (let z = 0, j = 0; z < 64; z++)
      for (let y = 0; y < 64; y++)
        for (let x = 0; x < 64; x++, j++) {
          const a = x >> 3,
            b = y >> 3,
            c = z >> 3;
          let first = 10,
            second = 10,
            chosen = 0;
          for (let k = c - 1; k <= c + 1; k++)
            for (let l = b - 1; l <= b + 1; l++)
              for (let i = a - 1; i <= a + 1; i++) {
                const id = ((i & 7) + 8 * (l & 7) + 64 * (k & 7)) * 4;
                const dx = i + jitter[id] - x / 8,
                  dy = l + jitter[id + 1] - y / 8,
                  dz = k + jitter[id + 2] - z / 8;
                const d = dx * dx + dy * dy + dz * dz;
                if (d < first) {
                  second = first;
                  first = d;
                  chosen = id;
                } else if (d < second) second = d;
              }
          const gap = Math.sqrt(second) - Math.sqrt(first);
          const boundary = Math.max(0, 1 - 12 * gap);
          tile[j] =
            1.008 -
            0.24 * boundary * boundary -
            0.059 * first +
            0.095 * (jitter[chosen + 3] - 0.5) +
            0.135 * (next() - 0.5);
        }
    return tile;
  }
  function sample(x, y, z) {
    const i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z);
    const s = x - i,
      t = y - j,
      w = z - k;
    const a = i & 63,
      b = (i + 1) & 63,
      c = (j & 63) << 6,
      d = ((j + 1) & 63) << 6,
      e = (k & 63) << 12,
      f = ((k + 1) & 63) << 12;
    const data = (field ??= material());
    const lo =
      (data[a + c + e] * (1 - s) + data[b + c + e] * s) * (1 - t) +
      (data[a + d + e] * (1 - s) + data[b + d + e] * s) * t;
    const hi =
      (data[a + c + f] * (1 - s) + data[b + c + f] * s) * (1 - t) +
      (data[a + d + f] * (1 - s) + data[b + d + f] * s) * t;
    return lo * (1 - w) + hi * w;
  }
  function shade(cam, center, gaps, cal, { radius, shift }) {
    // Analytic inverse of the free deformation in Lung.point. Supine
    // and prone calibrations have different vertical fields.
    if (cal.mode !== 'free') return null;
    const { width, height, m, scale } = cam;
    const [ox, oy, oz] = center;
    const vertical = 1 + shift * cal.a[0];
    return (i, j, depth, id) => {
      const x = (i - width * 0.5) / scale,
        y = (height * 0.5 - j) / scale;
      const offset = gaps?.[id];
      const px = (ox + x * m[0] + y * m[1] + depth * m[2] - (offset?.[0] ?? 0)) / radius;
      const py = oy + x * m[3] + y * m[4] + depth * m[5] - (offset?.[1] ?? 0);
      const pz = (oz + x * m[6] + y * m[7] + depth * m[8] - (offset?.[2] ?? 0) + 39) / radius - 39;
      const sy = py > 1455 ? py : 1455 + (py - 1455) / vertical;
      return sample(px * 1.1, sy * 1.1, pz * 1.1);
    };
  }
  S.LungSurface = Object.freeze({ shade, sample });
})(globalThis.HWMStudio);
