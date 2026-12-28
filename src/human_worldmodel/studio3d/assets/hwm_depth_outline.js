/* Project a second state in the current camera. The union of projected
 * triangles retains gaps and concavities that a convex hull would lose. */
(function (S) {
  'use strict';
  function mask(mesh, frame, width, height, top = 0, density = 1) {
    const { positions: q, indices, first } = mesh,
      { m, scale } = frame;
    const projected = new Float32Array((2 * q.length) / 3);
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (let i = 0, j = 0; i < q.length; i += 3, j += 2) {
      const a = q[i],
        b = q[i + 1] - 0.86,
        c = q[i + 2];
      const x = width / 2 + scale * (m[0] * a + m[6] * c + frame.x);
      const y = frame.height / 2 - top - scale * (m[1] * a + m[4] * b + m[7] * c + frame.y);
      projected[j] = x;
      projected[j + 1] = y;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    const left = Math.floor(Math.max(-2, x0)) - 1,
      up = Math.floor(Math.max(-2, y0)) - 1;
    const w = Math.ceil(Math.min(width + 2, x1) - left) + 1,
      h = Math.ceil(Math.min(height + 2, y1) - up) + 1;
    if (w < 1 || h < 1) return null;
    const scalePx = Math.min(density, 960 / Math.max(w, h));
    const W = Math.max(3, Math.ceil(w * scalePx)),
      H = Math.max(3, Math.ceil(h * scalePx));
    const bitmap = new Uint8Array(W * H);
    for (let i = 0; i < projected.length; i += 2) {
      projected[i] = (projected[i] - left) * scalePx - 0.5;
      projected[i + 1] = (projected[i + 1] - up) * scalePx - 0.5;
    }
    for (let i = 0; i < indices.length; i += 3) {
      const a = 2 * (indices[i] - first),
        b = 2 * (indices[i + 1] - first),
        c = 2 * (indices[i + 2] - first);
      const x = projected[a],
        y = projected[a + 1],
        dx = projected[b] - x,
        dy = projected[b + 1] - y,
        ex = projected[c] - x,
        ey = projected[c + 1] - y;
      const det = dx * ey - dy * ex;
      if (Math.abs(det) < 1e-12) continue;
      const l = Math.max(0, Math.ceil(x + Math.min(0, dx, ex))),
        r = Math.min(W - 1, Math.floor(x + Math.max(0, dx, ex)));
      const t = Math.max(0, Math.ceil(y + Math.min(0, dy, ey))),
        d = Math.min(H - 1, Math.floor(y + Math.max(0, dy, ey)));
      const du = ey / det,
        dv = -dy / det;
      for (let j = t; j <= d; j++) {
        let u = (l - x) * du - ((j - y) * ex) / det,
          v = (l - x) * dv + ((j - y) * dx) / det;
        for (let k = j * W + l, stop = j * W + r; k <= stop; k++, u += du, v += dv) {
          if (u >= -1e-6 && v >= -1e-6 && u + v <= 1.000001) bitmap[k] = 1;
        }
      }
    }
    return { bitmap, W, H, left, up, scalePx };
  }
  const segments = [
    [],
    [3, 0],
    [0, 1],
    [3, 1],
    [1, 2],
    [3, 0, 1, 2],
    [0, 2],
    [3, 2],
    [2, 3],
    [0, 2],
    [0, 1, 2, 3],
    [1, 2],
    [3, 1],
    [0, 1],
    [3, 0],
    [],
  ];
  // A shared edge belongs to two cells. Join the segments once instead
  // of rasterising a round cap for every pixel around a silhouette.
  function contours({ bitmap: m, W, H, left, up, scalePx }) {
    const edges = new Map();
    function connect(a, b) {
      const prior = edges.get(a);
      if (prior) prior.push(b);
      else edges.set(a, [b]);
    }
    const advance = [0, 3, 2 * W, 1];
    for (let j = 0; j < H - 1; j++)
      for (let x = 0; x < W - 1; x++) {
        const k = j * W + x;
        const code = m[k] + 2 * m[k + 1] + 4 * m[k + 1 + W] + 8 * m[k + W];
        const row = segments[code];
        for (let n = 0; n < row.length; n += 2) {
          const a = 2 * k + advance[row[n]],
            b = 2 * k + advance[row[n + 1]];
          connect(a, b);
          connect(b, a);
        }
      }
    const paths = [];
    function follow(start) {
      let current = start;
      const points = [];
      while (edges.has(current)) {
        const k = current >> 1;
        points.push(
          left + ((k % W) + (current & 1 ? 0.5 : 1)) / scalePx,
          up + (Math.floor(k / W) + (current & 1 ? 1 : 0.5)) / scalePx,
        );
        const [a, b] = edges.get(current);
        edges.delete(current);
        // A used edge has already been removed. An open chain on the
        // viewport border may end without returning to its initial point.
        current = edges.has(a) ? a : b;
        if (current === undefined || !edges.has(current)) {
          paths.push({ points, closed: points.length > 4 && (a === start || b === start) });
          return;
        }
      }
    }
    for (const [start, neighbors] of edges) if (neighbors.length === 1) follow(start);
    for (const start of edges.keys()) follow(start);
    return paths;
  }
  function draw(g, grid) {
    if (!grid) return;
    grid.paths ??= contours(grid);
    g.save();
    g.beginPath();
    for (const { points: p, closed } of grid.paths) {
      g.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
      if (closed) g.closePath();
    }
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.lineWidth = 3.3;
    g.strokeStyle = '#1e1208ac';
    g.stroke();
    g.lineWidth = 1.55;
    g.strokeStyle = '#ffdc90';
    g.stroke();
    g.restore();
  }
  S.DepthOutline = Object.freeze({ mask, contours, draw });
})(globalThis.HWMStudio);
