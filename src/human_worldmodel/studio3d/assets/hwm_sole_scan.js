/* A plantar projection of the same BodyParts3D skin and bones as the
 * live view. This is a reference outline, not an individual footprint. */
(function (S) {
  'use strict';
  const memo = new Map();
  const W = 320,
    H = 136;
  function create(side) {
    if (side !== 'R' && side !== 'L') return null;
    if (memo.has(side)) return memo.get(side);
    const sign = side === 'R' ? -1 : 1;
    const { heel, ball } = S.Footing.pads(null).feet[sign < 0 ? 0 : 1];
    const dx = ball[0] - heel[0],
      dz = ball[2] - heel[2],
      span = Math.hypot(dx, dz);
    const a = dx / span,
      b = dz / span;
    const { layers } = S.Body.anatomy();
    const skin = layers[0].vertices;
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (let i = 0; i < skin.length; i += 12) {
      if (skin[i] * sign <= 0 || skin[i + 1] > 0.085) continue;
      const x = skin[i] - heel[0],
        z = skin[i + 2] - heel[2];
      const u = x * a + z * b,
        v = x * b - z * a;
      minX = Math.min(minX, u);
      maxX = Math.max(maxX, u);
      minY = Math.min(minY, v);
      maxY = Math.max(maxY, v);
    }
    const s = Math.min((W - 28) / (maxX - minX), (H - 20) / (maxY - minY));
    const cx = W * 0.5 - s * 0.5 * (maxX + minX),
      cy = H * 0.5 - s * 0.5 * (maxY + minY);
    // From below, anterior is to the right, anatomical left is down.
    const point = (u, v) => [cx + s * span * u * 0.01, cy - sign * s * span * v * 0.01];
    const ratio = 3,
      width = W * ratio,
      height = H * ratio,
      n = width * height;
    const ids = new Uint16Array(n),
      depth = new Float32Array(n),
      rgba = new Uint8ClampedArray(4 * n);
    const p = new Float32Array((8 * Math.max(skin.length, layers[2].vertices.length)) / 12);
    for (const k of [0, 2]) {
      const layer = layers[k],
        v = layer.vertices;
      for (let i = 0, j = 0; i < v.length; i += 12, j += 8) {
        const x = v[i] - heel[0],
          y = v[i + 1],
          z = v[i + 2] - heel[2];
        p[j] = (cx + s * (x * a + z * b)) * ratio;
        p[j + 1] = (cy + s * (x * b - z * a)) * ratio;
        p[j + 2] = -y;
        p[j + 7] = v[i] * sign <= 0 ? -1 : 0.118 - y;
        if (p[j + 7] < 0) continue;
        const nx = v[i + 3],
          ny = v[i + 4],
          nz = v[i + 5];
        const dot = Math.max(0, -0.44 * nx - 0.83 * ny - 0.34 * nz);
        const edge = (1 - Math.min(1, Math.abs(ny))) ** 2;
        if (k === 0) {
          const glow = 0.5 * dot + edge;
          p[j + 3] = 13 + 25 * glow;
          p[j + 4] = 35 + 72 * glow;
          p[j + 5] = 48 + 75 * glow;
          p[j + 6] = 0.52 + 0.35 * edge;
        } else {
          const key = (0.3 + 0.58 * dot + 0.12 * edge) * Math.max(0.4, 1 - 4 * y);
          p[j + 3] = 30 + 110 * key;
          p[j + 4] = 55 + 119 * key;
          p[j + 5] = 69 + 120 * key;
          p[j + 6] = 0.92;
        }
      }
      S.Body.rasterize(layer, p, width, height, { ids, depth, rgba });
      if (!k) continue;
      // Fine seams between bones survive the subsequent downsample.
      for (let i = width + 1; i < n - width - 1; i++)
        if (ids[i]) {
          if (ids[i] !== ids[i - 1] || ids[i] !== ids[i - width]) {
            for (let j = i * 4; j < i * 4 + 3; j++) rgba[j] += 36;
          } else if (ids[i] !== ids[i + 1] || ids[i] !== ids[i + width]) {
            for (let j = i * 4; j < i * 4 + 3; j++) rgba[j] *= 0.72;
          }
        }
    }
    const out = { width, height, rgba, point, span };
    memo.set(side, out);
    return out;
  }
  function draw(canvas, side) {
    const scan = create(side);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      canvas.width = scan.width;
      canvas.height = scan.height;
      ctx.putImageData(new ImageData(scan.rgba, scan.width, scan.height), 0, 0);
    }
    return scan.point;
  }
  S.SoleScan = Object.freeze({ create, draw });
})(globalThis.HWMStudio);
