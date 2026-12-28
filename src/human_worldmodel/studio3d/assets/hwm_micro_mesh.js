/* Shared indexed surface builder and moving coordinate frames for
 * magnified 3D views. The owning scene chooses its physical unit. */
(function (S) {
  'use strict';
  const { Vec3: V, computeSmoothNormals } = S.Math;
  const { PI, cos, sin, abs, pow, sign } = Math;
  const TAU = 2 * PI,
    X = [1, 0, 0],
    Y = [0, 1, 0],
    Z = [0, 0, 1];
  const identity = { center: [0, 0, 0], right: X, up: Y, front: Z, scale: 1, tint: 1 };
  function builder() {
    const p = [],
      values = [],
      idx = [],
      spheres = [];
    function sphere(kind, center, radius, tone = 1) {
      spheres.push(...center, radius, kind, tone);
    }
    // Winding runs along u, then v. Welded poles are single vertices.
    function patch(nx, ny, sample, wrap = false, poles = 0, reverse = false) {
      let row;
      const tri = (a, b, c) => {
        if (a !== b && b !== c && c !== a) idx.push(a, reverse ? c : b, reverse ? b : c);
      };
      for (let j = 0; j <= ny; j++) {
        const prev = row;
        row = [];
        const pole = (!j && poles & 1) || (j === ny && poles & 2);
        for (let i = 0; i <= nx; i++) {
          if (i && (pole || (wrap && i === nx))) row.push(row[0]);
          else {
            const [pos, kind, a = 0, b = 0] = sample(i / nx, j / ny);
            row.push(p.length / 3);
            p.push(pos[0], pos[1], pos[2]);
            values.push(kind, a, b);
          }
          if (i && j) {
            tri(prev[i - 1], prev[i], row[i]);
            tri(prev[i - 1], row[i], row[i - 1]);
          }
        }
      }
    }
    function finish() {
      const positions = new Float32Array(p);
      const indices = new Uint32Array(idx);
      return {
        positions,
        indices,
        ...(spheres.length ? { spheres: new Float32Array(spheres) } : {}),
        values: new Float32Array(values),
        normals: computeSmoothNormals(positions, indices),
      };
    }
    return { patch, sphere, finish, indexCount: () => idx.length };
  }

  // Difference samples are clamped at the two endpoints. Use a transported
  // transverse frame to avoid flips around a change of curvature.
  function frames(p, preference) {
    let right = preference;
    return p.map((center, i) => {
      const front = V.normalize(V.sub(p[i + 1] || center, p[i - 1] || center));
      if (!right || abs(V.dot(front, right)) > 0.97) right = abs(front[1]) > 0.9 ? X : Y;
      const up = V.normalize(V.cross(front, right));
      right = V.cross(up, front);
      return { center, right, up, front };
    });
  }
  function point(f, x, y, z = 0) {
    const a = V.scaleAndAdd(f.center, f.right, x);
    V.scaleAndAdd(a, f.up, y, a);
    return z ? V.scaleAndAdd(a, f.front, z, a) : a;
  }
  function ball(b, type, center, r, sides = 10, levels = 7, tone = 1, base = null) {
    const [x, y, z] = typeof r === 'number' ? [r, r, r] : r;
    const axes = base ? { ...base, center } : null;
    b.patch(
      sides,
      levels,
      (u, v) => {
        const a = u * TAU,
          c = (v - 0.5) * PI,
          t = cos(c);
        const dx = x * t * cos(a),
          dy = y * t * sin(a),
          dz = z * sin(c);
        const p = axes ? point(axes, dx, dy, dz) : [center[0] + dx, center[1] + dy, center[2] + dz];
        return [p, type, tone, v];
      },
      true,
      3,
    );
  }
  const power = (n, k) => sign(n) * pow(abs(n), k);
  function line(b, type, points, r, sides = 8, tone = 1, caps = true, shape = 1) {
    const rails = frames(points);
    const n = points.length - 1,
      border = +caps;
    const rings = n + 2 * border;
    b.patch(
      sides,
      rings,
      (u, v) => {
        const j = Math.round(rings * v) - border;
        const f = rails[Math.max(0, Math.min(n, j))];
        const k = j < 0 ? 0 : j > n ? 1 : j / n;
        const radius = typeof r === 'function' ? r(k, j) : r;
        if (j < 0 || j > n) return [f.center, type, tone, k];
        const a = u * TAU;
        return [point(f, power(cos(a), shape) * radius, power(sin(a), shape) * radius), type, tone, k];
      },
      true,
      caps ? 3 : 0,
    );
  }
  function spline(a, b, c, d, t) {
    const u = t * t,
      v = u * t;
    return Array.from(
      b,
      (x, j) =>
        0.5 *
        (2 * x +
          (-a[j] + c[j]) * t +
          (2 * a[j] - 5 * x + 4 * c[j] - d[j]) * u +
          (-a[j] + 3 * x - 3 * c[j] + d[j]) * v),
    );
  }
  function samples(control, n) {
    const end = control.length - 1;
    return Array.from({ length: n * end + 1 }, (_, i) => {
      const j = Math.min(end - 1, Math.floor(i / n));
      return spline(
        control[Math.max(0, j - 1)],
        control[j],
        control[j + 1],
        control[Math.min(end, j + 2)],
        i / n - j,
      );
    });
  }
  S.MicroMesh = Object.freeze({ builder, identity, frames, point, ball, line, spline, samples, power });
})(globalThis.HWMStudio);
