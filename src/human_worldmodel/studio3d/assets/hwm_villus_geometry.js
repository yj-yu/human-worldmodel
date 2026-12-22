/* Idealized duodenal cross-section. Coordinates are micrometres until
 * packing. Dimensions and qualitative sources in tools/atlas/VILLUS.md.
 * Vessel paths are a drawing, independent of intestinal transport rates. */
(function (S) {
  'use strict';
  const { surface, orthogonal } = S.TissueGeometry;
  const { cross, normalize, sub, scaleAndAdd } = S.Math.Vec3;
  const { sin, cos, PI } = Math,
    tau = 2 * PI;
  const mix = (a, b, s) => a + (b - a) * s;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const lerp = (a, b, s) => a.map((x, i) => mix(x, b[i], s));
  const drawScale = 0.5; // Two micrometres per unit keep all depths inside ±320.
  const limits = Object.freeze({ height: [425, 450, 525], depth: [115, 130, 150], angle: [0, 145, 250] });
  function build({ height = 450, depth = 130, angle = 145 } = {}) {
    for (const [key, value] of Object.entries({ height, depth, angle })) {
      const [lo, , hi] = limits[key];
      if (!Number.isFinite(value) || value < lo || value > hi) throw new RangeError(key);
    }
    const center = (height - depth) / 2;
    const world = ([x, y, z]) => [x * drawScale, (y - center) * drawScale, z * drawScale];
    const eye = surface('wall'),
      field = surface('field'),
      floor = surface('crypt'),
      plexus = surface('blood'),
      lymph = surface('lymph');
    let seed = 24397;
    function random() {
      seed = (1664525 * seed + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    function grid(obj, rows, cols, closed, point) {
      const count = closed ? cols : cols + 1;
      for (let j = 0; j <= rows; j++) {
        const start = obj.count();
        for (let i = 0; i < count; i++) {
          const [p, k, ao, x = 0, y = 0] = point(j / rows, i / cols);
          obj.addPoint(world(p), k, ao, x, y);
        }
        if (j) obj.join(start - count, start, count, false, closed);
      }
    }
    // Parallel-transport a cross-section down a non-planar path.
    function tube(obj, kind, steps, cols, shape) {
      let u;
      const spine = Array.from({ length: steps + 1 }, (_, i) => shape(i / steps));
      for (let j = 0; j <= steps; j++) {
        const [p, r, hue, light = 1] = spine[j];
        const d = normalize(sub(spine[Math.min(j + 1, steps)][0], spine[Math.max(0, j - 1)][0]));
        u = orthogonal(d, u);
        const w = cross(d, u),
          off = obj.count();
        for (let i = 0; i < cols; i++) {
          const a = (tau * i) / cols;
          const q = scaleAndAdd(p, u, r * cos(a));
          scaleAndAdd(q, w, r * sin(a), q);
          obj.addPoint(world(q), kind, light, hue, j / steps);
        }
        if (j) obj.join(off - cols, off, cols);
      }
    }
    // Keep common longitude coordinates through the wall and plexus.
    // The upper part is a rounded cap with its own arclength parameter.
    function axis(t) {
      return [10 * sin(t * 4) - 6 * t * t, 7 * sin(t * 5)];
    }
    function point(s, a, inset = 0) {
      const arc = PI * 0.5 * clamp((s - 0.77) / 0.23),
        t = Math.min(1, s / 0.77);
      const y = (height - 84) * t + (84 - inset) * sin(arc);
      const [x, z] = axis(y / height);
      const bump = 1 + 0.037 * cos(3 * a + 2 * s) + 0.027 * sin(6 * a - 7 * s) + 0.014 * cos(11 * a + 22 * s);
      const q = Math.max(0.0001, cos(arc)) * bump;
      const width = 99 - 5 * cos(7 * t) - 7 * t - 5 * sin(13 * t);
      const thick = 72 + 3 * sin(4 * t) - 3 * t;
      return [x + (width - inset) * sin(a) * q, y, z + (thick - inset) * cos(a) * q];
    }
    const edge = (s, side) => ((angle * PI) / 360) * (side + 0.064 * sin(s * 5) + 0.026 * cos(8 * s));
    function wall() {
      for (const inset of angle ? [0, 22] : [0]) {
        grid(eye, 74, 88, !angle, (s, v) => {
          const theta = mix(edge(s, 1), tau + edge(s, -1), v);
          return [point(s, theta, inset), inset ? 23 : 20, (inset ? 0.62 : 0.8) + s * 0.18, s, v];
        });
      }
      if (!angle) return;
      for (const side of [-1, 1]) {
        const rim = (s, v) => point(s, edge(s, side), 22 * v);
        grid(eye, 118, 8, false, (s, v) => [rim(s, v), 21, 0.9 + 0.1 * s, s, v]);
        // Nuclei in the exposed columnar layer. A cell count is not inferred.
        const cells = Math.round(height / 9.1);
        for (let j = 0; j < cells; j++) {
          const s = (j + 0.5 + 0.14 * sin(124 * j)) / cells;
          const u = normalize(sub(rim(s + 0.001, 0.7), rim(s - 0.001, 0.7)));
          const v = normalize(sub(rim(s, 1), rim(s, 0)));
          const n = normalize(cross(u, v));
          eye.sphere(
            world(rim(s, 0.64 + 0.09 * sin(13 * j))),
            u,
            v,
            n,
            [1.44, 2.14, 0.89],
            22,
            0.5 + 0.45 * sin(j * 13.5),
          );
        }
      }
    }
    function neighbours() {
      for (const side of [-1, 1]) {
        grid(field, 43, 55, true, (s, v) => {
          const [x, y, z] = point(s, v * tau);
          return [
            [
              side * (236 + 25 * s) + x * (0.83 + 0.056 * sin(s * 7)),
              y * (side === 1 ? 0.88 : 0.72),
              z - 82 - 20 * s,
            ],
            30,
            0.76 + 0.2 * s,
            s,
            0.12,
          ];
        });
        grid(field, 35, 45, true, (s, v) => {
          const [x, y, z] = point(s, v * tau);
          return [
            [
              side * (118 - 21 * sin(4 * s)) + x * 0.86,
              y * (side === 1 ? 0.62 : 0.82),
              z * 0.93 - 220 + 13 * cos(s * 9),
            ],
            30,
            0.69 + 0.24 * s,
            s,
            0.93,
          ];
        });
      }
    }
    const neck = 142;
    function crypts() {
      // Paired half-glands cut by z=0 share the villus origin. Their luminal
      // ends reach exactly -depth. Each has a rounded base and an outer rim.
      const radius = (s) => 18 + 4 * cos(6 * s) + 4 * Math.exp(-96 * (s - 0.56) ** 2);
      const bottom = -depth - 43;
      const gland = (s, a, wall) => {
        const v = Math.min(1, s / 0.8),
          arc = PI * 0.5 * clamp((s - 0.8) / 0.2);
        const r = (radius(v) + wall) * Math.max(0.0001, cos(arc));
        return [r * cos(a), -(depth - 20) * v - (20 + wall) * sin(arc), -r * sin(a)];
      };
      for (const side of [-1, 1]) {
        function path(s, a, wall) {
          const q = gland(s, a, wall);
          q[0] += side * neck;
          return q;
        }
        grid(floor, 42, 28, false, (s, v) => [
          path(s, v * PI, 0),
          24,
          0.54 + 0.4 * Math.abs(2 * v - 1) - 0.18 * s,
          s,
          v,
        ]);
        for (const a of [0, PI]) {
          grid(floor, 43, 6, false, (s, v) => [path(s, a, 18 * v), 21, 0.83, s * 0.3, v]);
          for (let i = 0; i < 16; i++) {
            const s = (i + 0.5) / 16;
            const u = normalize(sub(path(s + 0.001, a, 14), path(s - 0.001, a, 14)));
            const v = normalize(sub(path(s, a, 18), path(s, a, 0)));
            floor.sphere(world(path(s, a, 12)), u, v, [0, 0, 1], [1.25, 1.79, 0.93], 22, (i % 4) / 4);
          }
        }
      }
      function split(j, r) {
        return [
          [-330, -neck - r],
          [-neck + r, neck - r],
          [neck + r, 330],
        ][j];
      }
      for (let section = 0; section < 3; section++) {
        grid(floor, 74, 12, false, (s, v) => {
          const [r, y] = gland(s, 0, 18),
            [a, b] = split(section, r);
          return [[mix(a, b, v), y, -0.15], 31, 0.88 - 0.24 * s, s, v];
        });
      }
      grid(floor, 3, 56, false, (s, v) => [
        [mix(-330, 330, v), mix(bottom, -depth - 18, s), -0.15],
        31,
        0.51 + 0.13 * s,
        s,
        v,
      ]);
      // Ledge under the central cut. Keep a continuous base when the
      // section closes over the front of the connective tissue.
      const ledge = (x) =>
        72 * Math.min(Math.max(0, cos((angle * PI) / 360)), Math.sqrt(Math.max(0, 1 - (x / 99) ** 2)));
      grid(floor, 7, 96, false, (s, v) => {
        const x = 198 * (v - 0.5);
        return [[x, -12 * s, ledge(x) * (1 - s)], 31, 0.75 + 0.12 * s, s, v];
      });
      grid(floor, 18, 235, false, (s, v) => {
        const x = mix(-330, 330, v);
        const z = -Math.sqrt(Math.max(0, radius(0) ** 2 - (Math.abs(x) - neck) ** 2));
        return [[x, 0, mix(z + ledge(x), -298, s)], 20, 0.82, s, v];
      });
      grid(floor, 7, 60, false, (s, v) => [[mix(-330, 330, v), bottom, -298 * s], 31, 0.55, s, v]);
      grid(floor, 6, 60, false, (s, v) => [[mix(-330, 330, v), bottom * s, -298], 31, 0.65, s, v]);
      for (const x of [-330, 330])
        grid(floor, 8, 12, false, (s, v) => [[x, bottom * s, -298 * v], 31, 0.62, s, v]);
    }
    // Central, blind-ended lymphatic. Its open end runs into the base.
    function lacteal() {
      grid(lymph, 62, 34, true, (s, v) => {
        const t = Math.min(1, s / 0.93),
          arc = PI * 0.5 * clamp((s - 0.93) / 0.07),
          a = tau * v;
        const y = mix(-depth - 34, height - 109, t) + 21 * sin(arc);
        const [x, z] = axis(Math.max(0, y / height));
        const r =
          (15.5 + 2.7 * sin(t * 15) + 2 * sin(t * 4) + 2.7 * t + 1.2 * cos(3 * a + 19 * t)) *
          Math.max(0.0001, cos(arc));
        return [[x + 3 * sin(t * 10) + r * sin(a), y, z + 11 + 1.14 * r * cos(a)], 28, 0.85 + 0.14 * t, t, v];
      });
    }
    function trunk(side, t) {
      const y = mix(-depth - 38, height - 90, t);
      const [x, z] = axis(clamp(y / height));
      const d = 32 + 5 * sin(18 * t) + 29 * (1 - clamp(t * 3));
      return [x + side * d, y, z + 15 + 6 * cos(side + 11 * t)];
    }
    function blood() {
      // The capillary network is embedded just inside the inner surface.
      // Jittered rings share exact nodes with the longitudinal connections.
      const count = 10;
      const latitude = [0.012, 0.117, 0.218, 0.318, 0.414, 0.514, 0.626, 0.724, 0.818, 0.915];
      const nodes = latitude.map((v, j) =>
        Array.from({ length: count }, (_, i) => {
          const s = v + (j === 0 ? 0.008 : 0.049) * (random() - 0.5);
          const a = (tau * (i + 0.5 + 0.19 * sin(4 * j + i) + 0.24 * (random() - 0.5))) / count;
          return { s, a, p: point(s, a, 32), h: 0.49 + 0.44 * sin(a), r: 4.55 + random() * 1.13 };
        }),
      );
      function join(a, b) {
        const phase = random() * tau,
          k = 3 + random() * 3;
        tube(plexus, 25, 13, 9, (t) => {
          const q = Math.sin(PI * t) ** 2,
            u = phase + k * t;
          const s = mix(a.s, b.s, t) + 0.008 * cos(u * 1.1) * q;
          const theta = mix(a.a, b.a, t) + q * 0.061 * sin(u);
          return [
            point(s, theta, 32 + q * 1.6 * sin(1.4 * u)),
            mix(a.r, b.r, t) * (1 + q * 0.054 * cos(u)),
            mix(a.h, b.h, t),
            0.9 + 0.075 * q,
          ];
        });
      }
      function fork(a, b, h1, h2, r1, r2, kind = 25) {
        const phase = random() * tau;
        tube(plexus, kind, 16, 10, (t) => {
          const q = Math.sin(PI * t),
            u = phase + t * 5.7;
          const p = lerp(a, b, t);
          p[0] += 4 * sin(u) * q;
          p[1] += 6 * cos(u) * q;
          p[2] += 3 * sin(1.5 * u) * q;
          return [p, mix(r1, r2, t) * (1 + 0.065 * sin(u)), mix(h1, h2, t), 0.93];
        });
      }
      // Round each branch junction. Adjacent tubes use the same local
      // radius, location and chromatic coordinate even at the seam.
      function junction(p, h, r) {
        grid(plexus, 7, 10, true, (v, s) => {
          const a = PI * (v - 0.5);
          const l = r * Math.max(0.001, cos(a));
          return [[p[0] + l * sin(s * tau), p[1] + r * sin(a), p[2] + l * cos(s * tau)], 25, 0.925, h, v];
        });
      }
      for (const [j, row] of nodes.entries()) {
        for (const [i, node] of row.entries()) {
          junction(node.p, node.h, node.r * 1.032);
          if (j > 0) join(nodes[j - 1][i], node);
          const beside = i === count - 1 ? { ...row[0], a: row[0].a + tau } : row[i + 1];
          if (
            j === 0 ||
            j === nodes.length - 1 ||
            (i === count - 1 ? j === 2 || j === 6 : (j + i) % 2 === 0 || random() < 0.12)
          )
            join(node, beside);
        }
      }
      // Terminal arches over the apex.
      junction(point(1, 0, 32), 0.5, 4.3);
      for (const i of [1, 3, 5, 7, 9]) {
        const { p, h } = nodes.at(-1)[i];
        fork(p, point(1, 0, 32), h, 0.5, 4.5, 4);
      }
      for (const side of [-1, 1]) {
        const k = side < 0 ? 26 : 27,
          hue = side < 0 ? 0 : 1,
          base = side < 0 ? 9 : 10.8;
        tube(plexus, k, 65, 16, (t) => [trunk(side, t), mix(base, 5, t * t) + 0.52 * cos(21 * t), hue, 0.94]);
        for (const j of [0, 1, 3, 5, 7, 8]) {
          const node = nodes[j][(side === 1 ? 1 : 8) + (j === 1 || j === 5 ? side : 0)];
          const t = j === 8 ? 1 : clamp((node.p[1] + depth + 23) / (height + depth - 52));
          fork(trunk(side, t), node.p, hue, node.h, 6.5, 5, k);
        }
        for (const j of [1, 3, 5, 7]) {
          const node = nodes[j][side === 1 ? 3 : 6];
          const t = clamp((node.p[1] + depth + 57) / (height + depth - 52));
          fork(trunk(side, t), node.p, hue, node.h, 5.3, 4.9, k);
        }
        const basePoint = trunk(side, 0.06);
        const bend = [side * 155, -depth - 29, 8];
        junction(bend, hue, 6.8);
        fork(basePoint, bend, hue, hue, base, 6.5, k);
        fork(bend, [side * 330, -depth - 20, 7], hue, hue, 6.5, 7.5, k);
        for (const sign of [-1, 1]) {
          const x = side * (neck + sign * 47);
          const a =
            sign < 0
              ? lerp(basePoint, bend, (x - basePoint[0]) / (bend[0] - basePoint[0]))
              : lerp(bend, [side * 330, -depth - 20, 7], (x - bend[0]) / (side * 330 - bend[0]));
          const top = [x, -6, 7];
          fork(a, top, hue, hue, 5.8, 4.3, k);
          junction(top, hue, 4.4);
          tube(plexus, 25, 16, 8, (t) => {
            const a = t * PI * 0.5;
            return [
              [side * (neck + sign * 47 * cos(a)), -6 - 5 * t, 7 - 47 * sin(a)],
              4.3,
              mix(hue, 0.5, t),
              0.85,
            ];
          });
        }
        const first = nodes[0][side === 1 ? 0 : 9];
        fork(first.p, trunk(side, 0.15), first.h, hue, 5.4, 5.8);
      }
      return nodes;
    }
    wall();
    neighbours();
    crypts();
    lacteal();
    const network = blood();
    const meshes = [eye, field, floor, lymph, plexus].map((o) => o.finish());
    const channels = [];
    // Each guide starts in the lumen, passes through the epithelium and
    // ends on a blood capillary. These are not simulated trajectories.
    for (const j of [1, 2, 3, 4, 5, 6, 7, 8])
      for (const i of [0, 1, 2, 7, 8, 9]) {
        const t = network[j][i],
          a = t.a > PI ? t.a - tau : t.a;
        const inWall = a >= edge(t.s, 1) || a <= edge(t.s, -1);
        channels.push({
          a,
          inWall,
          entry: world(point(t.s, a, -29)),
          outer: world(point(t.s, a, 0)),
          end: world(t.p),
        });
      }
    return {
      meshes,
      channels,
      point: (s, a, inset = 0) => world(point(s, a, inset)),
      world,
      extent: [290, (height + depth + 138) * drawScale],
    };
  }
  S.VillusGeometry = Object.freeze({ build, limits, drawScale });
})(globalThis.HWMStudio);
