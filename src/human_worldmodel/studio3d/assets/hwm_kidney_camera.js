/* Coordinates in millimeters. Preserve the source junction positions.
   Hermite guides soften long rendered segments without changing hydraulic length. */
(function (S) {
  'use strict';
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const point = (p, i) => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
  const mid = (a, b) => a.map((x, k) => (x + b[k]) / 2);
  function build(g) {
    const { size, paths, r, parent } = g;
    const vertices = new Float32Array((size + 1 + 2 * paths) * 3);
    for (let j = 0; j < 3 * size; j++) vertices[j] = g.xyz[j] * 0.001;
    for (let k = 0; k < 3; k++) vertices[3 * size + k] = g.origin[k] * 0.001;
    const next = new Int32Array(paths).fill(-1);
    const dir = new Float32Array(paths * 3),
      length = new Float32Array(paths);
    for (let i = 0; i < paths; i++) {
      const p = parent[i] < 0 ? size : parent[i],
        v = 3 * i,
        w = 3 * p;
      const x = vertices[v] - vertices[w],
        y = vertices[v + 1] - vertices[w + 1],
        z = vertices[v + 2] - vertices[w + 2];
      const d = Math.max(0.000001, Math.hypot(x, y, z));
      dir[v] = x / d;
      dir[v + 1] = y / d;
      dir[v + 2] = z / d;
      length[i] = d;
      if (p !== size && (next[p] < 0 || r[i] > r[next[p]])) next[p] = i;
    }
    const offsets = new Int32Array(paths + 1),
      chains = [],
      marks = new Int32Array(paths);
    let used = size + 1;
    function tangent(i, j, w) {
      const a = point(dir, i);
      if (j < 0) return a;
      const b = point(dir, j);
      const agreement = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const k = clamp(1 + agreement, 0, 1) * Math.min(1, (2 * length[j]) / length[i]) * w;
      return a.map((x, d) => (1 - k) * x + k * b[d]);
    }
    for (let i = 0; i < paths; i++) {
      const p = parent[i] < 0 ? size : parent[i];
      const n = length[i] > 0.9 ? 2 * Math.min(12, Math.ceil(Math.sqrt(length[i]) * 2.4)) : 1;
      offsets[i] = chains.length;
      chains.push(p);
      marks[i] = i;
      if (n > 1) {
        const a = point(vertices, p),
          b = point(vertices, i);
        const v = tangent(i, parent[i], next[parent[i]] === i ? 0.57 : 0.42);
        const u = tangent(i, next[i], 0.5);
        for (let j = 1; j < n; j++) {
          const t = j / n,
            k = t * (1 - t);
          for (let d = 0; d < 3; d++) {
            vertices[used * 3 + d] =
              a[d] + (b[d] - a[d]) * t * t * (3 - 2 * t) + k * length[i] * ((1 - t) * v[d] - t * u[d]);
          }
          if (2 * j === n) marks[i] = used;
          chains.push(used++);
        }
      }
      chains.push(i);
    }
    offsets[paths] = chains.length;
    if (used * 3 > vertices.length) throw new RangeError('vascular curve');
    const xyz = vertices.slice(0, used * 3);
    function center(i) {
      return marks[i] !== i ? point(xyz, marks[i]) : mid(point(xyz, chains[offsets[i]]), point(xyz, i));
    }
    return { xyz, offsets, chains: new Int32Array(chains), marks, center, length };
  }
  const start = () => ({ yaw: -1.78, pitch: -0.155, zoom: 1, cx: 20.5, cy: 38, cz: 57, x: 0, y: 0 });
  function project(cam, w, h, pad = 0) {
    const c = Math.cos(cam.yaw),
      s = Math.sin(cam.yaw),
      u = Math.cos(cam.pitch),
      v = Math.sin(cam.pitch);
    const unit = Math.min(w / 97, (h - 2 * pad) / 129) * cam.zoom;
    const x = w / 2 + cam.x * unit,
      y = h / 2 + cam.y * unit;
    const rotation = [c, s, 0, s * v, -c * v, -u, s * u, -c * u, v];
    const position = (a, b, d) => {
      a -= cam.cx;
      b -= cam.cy;
      d -= cam.cz;
      return [
        x + unit * (c * a + s * b),
        y + unit * ((s * a - c * b) * v - u * d),
        unit * ((s * a - c * b) * u + v * d),
      ];
    };
    const [tx, ty, tz] = position(0, 0, 0);
    function all(points, out) {
      for (let i = 0; i < points.length; i += 3) {
        const a = points[i],
          b = points[i + 1],
          d = points[i + 2],
          l = s * a - c * b;
        out[i] = tx + unit * (c * a + s * b);
        out[i + 1] = ty + unit * (l * v - u * d);
        out[i + 2] = tz + unit * (l * u + v * d);
      }
    }
    const z0 = position(23, 31, 57)[2];
    return { w, h, unit, position, all, rotation, tx, ty, tz, z0 };
  }
  function territory(t, j) {
    const flags = new Uint8Array(t.n);
    flags[j] = 2;
    for (let i = t.parent[j]; i >= 0; i = t.parent[i]) flags[i] = 1;
    for (let i = j + 1; i < t.n; i++) if (flags[t.parent[i]] >= 2) flags[i] = 3;
    return flags;
  }
  S.KidneyCamera = Object.freeze({ build, start, project, territory, clamp, point });
})(globalThis.HWMStudio);
