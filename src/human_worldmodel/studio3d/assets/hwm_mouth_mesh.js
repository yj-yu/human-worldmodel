/* One cut through the moving mouth. Real atlas teeth and jaw, illustrative
 * section surfaces, tongue wave and food marker. Local diagrams are in mm.
 * The marker describes position and texture, not bolus volume or density. */
(function (S) {
  'use strict';
  const K = S.GaitRig.skeleton;
  const J = S.MotionJaw;
  const { smooth, clip } = K;
  const pi = Math.PI,
    tau = 2 * pi;
  const sat = (x) => clip(x, 0, 1);
  const blend = (a, b, t) => a + (b - a) * t;
  const material = 31;
  const rgb = (color, value = 1) =>
    [16, 8, 0].reduce(
      (c, shift) => c | (Math.min(255, Math.round(((color >> shift) & 255) * value)) << shift),
      0,
    );
  function template(dental = false) {
    const vertices = [],
      index = [],
      weights = [],
      moving = [];
    const ids = [];
    function add(x, y, z, nx, ny, nz, joint, style, color, id, ao = 1) {
      weights.push(joint, 0, 0, 0, 255, 0, 0, 0);
      return (
        vertices.push(
          0.001 * x,
          0.001 * y,
          0.001 * z,
          nx,
          ny,
          nz,
          0,
          0,
          style,
          color,
          material * 4096 + id,
          ao,
        ) /
          12 -
        1
      );
    }
    const { layers } = S.Body.anatomy();
    // Keep the far side of the jaws. Cut through triangles at the midline
    // instead of dropping every face that straddles the section.
    // Extend the context to the cranial vault, trachea, oesophagus
    // and supporting neck muscles. Crop before entering the shoulders.
    const context = new Set([
      800, 801, 1827, 1347, 1370, 1371, 1373, 1376, 1386, 1388, 1389, 1412, 1413, 1419, 1420, 1831, 1833,
      1815, 1835, 1836, 1837, 1813, 1816, 1838, 1832, 881, 892, 897, 898, 1861, 1862, 1846, 1849, 1852, 1855,
      377, 385, 3, 804, 1817, 1828, 1834, 1857, 391, 394, 396, 398, 410, 412, 416, 418, 420, 444, 446, 450,
      453, 567, 1302, 1306, 1318, 1326, 1372, 1374, 1375, 1378, 1379, 1380, 1381, 1382, 1383, 1384, 1385,
      1387, 1436, 1437, 1438, 1439, 1440, 1441, 1888, 1893, 1894, 1895,
    ]);
    for (const k of dental ? [2, 4] : [2, 4, 1, 3, 5]) {
      const { vertices: v, indices } = layers[k];
      const lookup = new Map();
      for (let i = 0; i < indices.length; i += 3) {
        const id = v[12 * indices[i] + 10] & 4095;
        const tooth = id >= (dental ? 1782 : 1796) && id <= 1809;
        if (dental && !J.upper(id) && !J.lower(id)) continue;
        if (!tooth && !context.has(id)) continue;
        if (v[12 * indices[i] + 1] < 1.38) continue;
        const gum = id === 800 || id === 801;
        const jaw = J.lower(id);
        const style = k === 1 || id === 804 ? 6 : gum || k === 3 ? 3 : tooth ? 1 : 2;
        const color =
          k === 3
            ? 0xd79883
            : id === 804
              ? 0x9c3a45
              : id === 3
                ? 0xd99c88
                : k === 1
                  ? id % 2
                    ? 0xd06550
                    : 0xa9433b
                  : gum
                    ? 0xcc6062
                    : tooth
                      ? 0xfff1ce
                      : 0xd6b88f;
        function copy(j) {
          let result = lookup.get(j);
          if (result === undefined) {
            const n = 12 * j;
            result = add(
              1000 * v[n],
              1000 * v[n + 1],
              1000 * v[n + 2],
              v[n + 3],
              v[n + 4],
              v[n + 5],
              jaw ? J.jaw : 2,
              style,
              color,
              id,
              0.73 + 0.27 * v[n + 11],
            );
            if ([1347, 1371, 1373, 1412].includes(id)) {
              const w = Math.round(255 * smooth(0.034, 0.07, v[n + 2]));
              weights[8 * result + 1] = J.jaw;
              weights[8 * result + 5] = w;
              weights[8 * result + 4] = 255 - w;
            }
            lookup.set(j, result);
          }
          return result;
        }
        const boundary = dental ? 0.08 : tooth ? 0.001 : -0.0007;
        const tri = [];
        for (let j = 0; j < 3; j++) {
          const a = indices[i + j],
            b = indices[i + ((j + 1) % 3)];
          const x = v[12 * a],
            other = v[12 * b];
          if (x <= boundary) tri.push(copy(a));
          if (x > boundary !== other > boundary) {
            const f = (boundary - x) / (other - x);
            const at = (d) => blend(v[12 * a + d], v[12 * b + d], f);
            tri.push(
              add(
                boundary * 1000,
                1000 * at(1),
                1000 * at(2),
                at(3),
                at(4),
                at(5),
                jaw ? J.jaw : 2,
                style,
                color,
                id,
                0.9,
              ),
            );
          }
        }
        if (tri.length >= 3) {
          if (!ids.includes(id)) ids.push(id);
          for (let p = 1; p < tri.length - 1; p++) index.push(tri[0], tri[p], tri[p + 1]);
        }
      }
    }
    // The far facial envelope provides a continuous cut edge at the chin
    // and neck. Its lower border shares the exterior jaw weights.
    if (!dental) {
      const { vertices: v, indices } = layers[0],
        lookup = new Map();
      function skin(j) {
        if (lookup.has(j)) return lookup.get(j);
        const k = 12 * j,
          y = v[k + 1],
          z = v[k + 2],
          x = v[k];
        const i = add(x * 1000, y * 1000, z * 1000, v[k + 3], v[k + 4], v[k + 5], 2, 7, 0x9d534b, 1781, 1);
        J.bind(weights, 8 * i, 1781, x, y, z);
        lookup.set(j, i);
        return i;
      }
      function clipAt(points, d, test) {
        const out = [];
        for (let i = 0; i < points.length; i++) {
          const a = points[i],
            b = points[(i + 1) % points.length];
          const c = vertices[a * 12 + d],
            other = vertices[b * 12 + d];
          if (c <= test) out.push(a);
          if (c <= test !== other <= test) {
            const t = (test - c) / (other - c),
              get = (k) => blend(vertices[12 * a + k], vertices[12 * b + k], t);
            const q = add(
              get(0) * 1000,
              get(1) * 1000,
              get(2) * 1000,
              get(3),
              get(4),
              get(5),
              2,
              7,
              0xa6534f,
              1781,
              0.94,
            );
            J.bind(weights, 8 * q, 1781, get(0), get(1), get(2));
            out.push(q);
          }
        }
        return out;
      }
      for (let i = 0; i < indices.length; i += 3) {
        const a = 12 * indices[i],
          b = 12 * indices[i + 1],
          c = 12 * indices[i + 2];
        if (v[a + 1] < 1.38 || Math.min(v[a], v[b], v[c]) > -0.0025 || Math.max(v[a], v[b], v[c]) < -0.126)
          continue;
        if (v[a + 1] < 1.543 && v[a + 1] > 1.526 && v[a + 2] > 0.087 && v[a] > -0.025) continue;
        const points = clipAt([skin(indices[i]), skin(indices[i + 1]), skin(indices[i + 2])], 0, -0.0025);
        for (let j = 1; j < points.length - 1; j++) index.push(points[0], points[j], points[j + 1]);
      }
    }
    const fixed = vertices.length / 12;
    function patch(joint, id, style, color, n, m, shape, wrap = true) {
      const start = vertices.length / 12;
      for (let i = 0; i <= n; i++) {
        for (let j = 0; j <= m; j++) {
          const c = typeof color === 'function' ? color(i / n, j / m) : color;
          const a = add(0, 0, 0, 0, 0, 1, joint, style, c, id);
          if (i && j) index.push(a - m - 2, a - m - 1, a, a, a - 1, a - m - 2);
        }
      }
      moving.push({ start, n, m, shape, wrap });
    }
    // Tube stations from anterior to posterior. An oval cross section
    // perpendicular to the centreline avoids folding at the soft palate.
    function tube(points, id, style, color, move = null, sides = 14) {
      const n = points.length - 1;
      patch(2, id, style, color, n * 3, sides, (u, v, s) => {
        const i = Math.min(n - 1, Math.floor(u * n)),
          t = u * n - i;
        const a = points[Math.max(i - 1, 0)],
          b = points[i],
          c = points[i + 1],
          d = points[Math.min(n, i + 2)];
        const cat = (k) =>
          b[k] +
          0.5 *
            t *
            (c[k] -
              a[k] +
              t * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + t * (3 * (b[k] - c[k]) + d[k] - a[k])));
        const gy = blend(c[1] - a[1], d[1] - b[1], t),
          gz = blend(c[2] - a[2], d[2] - b[2], t);
        const w = (cat(4) * Math.cos(v * tau)) / (Math.hypot(gy, gz) || 1);
        const p = [cat(0) + cat(3) * Math.sin(v * tau), cat(1) + gz * w, cat(2) - gy * w];
        return move ? move(p, u, v, s) : p;
      });
    }
    function orb(joint, id, style, color, n, m, pose) {
      patch(joint, id, style, color, n, m, (u, v, s) => {
        const h = (u - 0.5) * (pi - 0.0001),
          r = Math.cos(h);
        return pose(s, Math.sin(v * tau) * r, Math.sin(h), Math.cos(v * tau) * r);
      });
    }
    if (!dental) {
      // The hard palate blends into a lift of the soft palate. The posterior
      // wall and floor frame the translucent route at the back of the tongue.
      tube(
        [
          [-4, 1546, 84, 0.3, 0.5],
          [-6, 1547, 79, 6, 2.3],
          [-8, 1550, 69, 8, 2.9],
          [-9, 1553, 56, 9, 3.2],
          [-9, 1552, 45, 9, 3],
          [-8, 1550, 36, 8, 2.6],
          [-7, 1547, 28, 7, 2.1],
          [-5, 1543, 24, 5, 2.1],
          [-3, 1539, 22, 3, 2],
          [-2, 1537, 22, 1, 0.4],
        ],
        4095,
        3,
        0xe57d76,
        (p, u, v, s) => {
          const lift = s.seal * smooth(0.43, 1, u);
          p[1] += lift * 13;
          p[2] -= lift * 9;
          return p;
        },
      );
      tube(
        [
          [-5, 1587, 7, 1, 0.5],
          [-9, 1571, 9, 11, 3],
          [-9, 1546, 8, 12, 2.6],
          [-9, 1526, 6, 12, 2.4],
          [-9, 1509, 5, 12, 2.7],
          [-8, 1494, 3, 11, 2.8],
          [-8, 1479, 0, 8, 2.5],
          [-8, 1472, -1, 2, 0.6],
        ],
        4095,
        6,
        0xa34e52,
      );
      tube(
        [
          [-6, 1514, 23, 2, 1],
          [-8, 1504, 21, 9, 1.6],
          [-8, 1494, 19, 10, 2.4],
          [-8, 1482, 14, 9, 2.2],
          [-8, 1474, 13, 8, 1.6],
          [-8, 1472, 12, 2, 0.2],
        ],
        4095,
        6,
        0xcd7971,
        (p, u, v, s) => {
          p[1] += 7 * s.seal * (1 - u);
          p[2] += 4 * s.seal * (1 - u);
          return p;
        },
      );
      // Epiglottic tilt and laryngeal lift are schematic.
      tube(
        [
          [0, 1500, 25, 2, 0.4],
          [-2, 1508, 23, 5, 1.2],
          [-1, 1515, 22, 6, 1.2],
          [0, 1519, 21, 2, 0.5],
        ],
        4,
        6,
        0xf49a86,
        (p, u, v, s) => {
          p[1] += s.seal * (8 - 14 * u);
          p[2] += s.seal * (1 - 7 * u);
          return p;
        },
      );
      // A deforming tongue envelope between the floor and palate. The
      // dorsal wave travels backwards, leaving room for the moving marker.
      patch(
        2,
        872,
        4,
        (u, v) => rgb(0xc75361, 0.82 + 0.19 * Math.cos(v * tau) + 0.028 * Math.sin(47 * u)),
        64,
        44,
        (u, v, s) => {
          const z = 21 + 61 * u;
          const f = Math.sin(pi * u) ** 0.62;
          const arch = 0.5 + 0.5 * Math.cos(v * tau);
          const peak = Math.exp(-((u - 0.62) ** 2) / 0.082);
          const base = 1512 + 26 * smooth(0.0, 0.35, u) + 2 * peak - 4 * smooth(0.68, 1, u);
          const squash = 1 - smooth(0.15, 0.66, s.transit);
          const lift =
            9 *
            smooth(0.12, 0.54, s.transit) *
            (1 - smooth(0.66, 0.98, s.transit)) *
            smooth(-0.02, 0.44, u + 0.68 * s.transit);
          const dip = (2.4 + 2.6 * s.chewed) * peak * squash * s.transfer;
          const top = base + lift - dip - 0.68 * s.gap * smooth(0.01, 0.56, u);
          const h = 14 * f * (1.1 - 0.62 * u);
          const edge = 1.05 * f * Math.sin(v * tau * 2.5) ** 2;
          const groove = 1.1 * f * Math.exp(-120 * Math.sin(v * tau) ** 2);
          const y = top - h * (1 - Math.cos(v * tau)) - edge - groove + 0.32 * f * Math.cos(u * 43) * arch;
          const x = 10.1 * f * Math.sin(v * tau) + s.lateral * 0.75 * peak + s.sideRoll * f - 1.4;
          return [x - 3, y, z + 2 * s.seal * (1 - u) - 3 * s.transit * peak];
        },
      );
      // Suprahyoid floor travels with the lower dentition.
      tube(
        [
          [-3, 1508, 25, 2, 1],
          [-7, 1513, 36, 6, 3],
          [-6, 1516, 51, 8, 3.5],
          [-6, 1517, 65, 8, 3.4],
          [-2, 1517, 73, 1, 1],
        ],
        4095,
        6,
        0xb9544d,
        (p, u, v, s) => {
          p[1] += (1 - u) * 6 * s.seal - s.gap * u * 0.8;
          p[2] -= s.gap * u * 0.21;
          return p;
        },
      );
      // A stylized muscular slip is anchored between the orbital rim and the
      // ramus. It is lateral to the far hemi-mandible in this section.
      for (let k = 0; k < 9; k++) {
        const t = k / 8;
        tube(
          [
            [-47, 1574 - 5 * t, 24 + 21 * t, 1, 0.3],
            [-45, 1563, 22 + 21 * t, 2.2, 1.8],
            [-46, 1540, 17 + 19 * t, 3.4, 1.7],
            [-44, 1521, 11 + 18 * t, 3.1, 1.7],
            [-42, 1515, 11 + 17 * t, 1, 0.5],
          ],
          4095,
          6,
          k % 2 ? 0xb13b38 : 0xc75146,
          (p, u, v, s) => {
            p[1] -= 0.36 * s.gap * u;
            p[2] -= 0.53 * s.gap * u;
            return p;
          },
          8,
        );
      }
      // Closed soft-tissue curves trace the incisal edge as the jaw opens.
      orb(2, 877, 3, 0xc05459, 13, 22, (_, x, y, z) => [
        -2 + 20 * x,
        1540.4 + 4.3 * y + 1.8 * x * x,
        96 + 5.64 * z - 8 * x * x,
      ]);
      orb(J.jaw, 877, 3, 0xe17776, 13, 22, (_, x, y, z) => [
        -2 + 20 * x,
        1530.4 + 5.6 * y + 4 * x * x,
        94 + 5.8 * z - 6 * x * x,
      ]);
      // Labial vestibule, philtrum, submandibular margin and nasal septum.
      // Continuous sections connect the vermilion to the rest of the profile.
      function tissue(joint, id, style, c, profile, width) {
        const n = profile.length - 1;
        patch(joint, id, style, c, n * 4, 18, (u, v) => {
          const i = Math.min(n - 1, Math.floor(n * u)),
            t = n * u - i;
          const a = profile[Math.max(i - 1, 0)],
            b = profile[i],
            d = profile[i + 1],
            e = profile[Math.min(n, i + 2)];
          const cat = (k) =>
            b[k] +
            0.5 *
              t *
              (d[k] -
                a[k] +
                t * (2 * a[k] - 5 * b[k] + 4 * d[k] - e[k] + t * (3 * (b[k] - d[k]) + e[k] - a[k])));
          const r = Math.max(0.1, cat(2)),
            f = Math.cos(v * tau);
          return [width * Math.sin(v * tau) - 0.44 * width, cat(0), cat(1) + r * f];
        });
      }
      tissue(
        2,
        1813,
        6,
        0xe39580,
        [
          [1596, 101, 0.1],
          [1587, 104, 3],
          [1576, 108, 6],
          [1570, 110, 8],
          [1564, 109, 7],
          [1556, 101, 5],
          [1547, 98, 3],
          [1540, 98, 2],
          [1539, 98, 0.1],
        ],
        8,
      );
      tissue(
        2,
        4095,
        3,
        0x9c4149,
        [
          [1567, 104, 0.01],
          [1563, 100, 4],
          [1558, 96, 3],
          [1551, 95, 2],
          [1544, 93, 2],
          [1540, 94, 0.2],
        ],
        7,
      );
      tissue(
        J.jaw,
        4095,
        6,
        0xcd7362,
        [
          [1531, 95, 0.1],
          [1526, 94, 4],
          [1520, 91, 5],
          [1516, 89, 5.6],
          [1507, 87, 7.2],
          [1497, 85, 7.3],
          [1491, 78, 5],
          [1489, 71, 1],
          [1489, 69, 0.1],
        ],
        10,
      );
      tube(
        [
          [-20, 1541, 91, 1, 0.2],
          [-20, 1547, 80, 8, 3.1],
          [-25, 1550, 68, 8, 3.2],
          [-29, 1554, 55, 6, 4.2],
          [-25, 1551, 36, 7, 4.1],
          [-14, 1547, 25, 2, 1],
        ],
        4095,
        3,
        0xb9414f,
      );
      // Lamina over the pharyngeal wall and a continuous shadow behind the
      // throat. Extending caudally keeps the exit inside the oesophageal route.
      tube(
        [
          [-12, 1594, 7, 1, 0.2],
          [-11, 1573, 8, 10, 4.2],
          [-11, 1553, 14, 10, 6.4],
          [-11, 1533, 15, 10, 7.6],
          [-11, 1512, 14, 10, 5.3],
          [-11, 1490, 10, 10, 5.4],
          [-11, 1472, 8, 9, 5.2],
          [-12, 1450, 4, 7, 3],
        ],
        4095,
        7,
        0x641d30,
      );
      tube(
        [
          [-25, 1541, 83, 1, 0.1],
          [-25, 1537, 76, 6, 6.1],
          [-30, 1536, 67, 6, 10],
          [-37, 1530, 51, 6, 15],
          [-29, 1530, 32, 7, 12],
          [-22, 1533, 21, 5, 10],
        ],
        4095,
        7,
        0x692e34,
        (p, u, v, s) => {
          p[1] -= 0.43 * s.gap;
          return p;
        },
      );
    }
    if (dental) {
      // Close the root side of both gingival arches. The teeth retain
      // their actual positions even though the surrounding bone is hidden.
      for (const lower of [false, true]) {
        patch(lower ? J.jaw : J.head, lower ? 801 : 800, 3, lower ? 0xb0564c : 0xc05d5c, 64, 18, (u, v) => {
          const a = (u - 0.5) * pi;
          const w = Math.sin(v * tau) * (lower ? 5.9 : 7.1);
          const x = (27 + w) * Math.sin(a) - 0.6;
          const z = 47 + (36 + w) * Math.cos(a);
          const h = lower ? 1515 + 15 * Math.abs(Math.sin(a)) ** 3 : 1555 + 2 * Math.abs(Math.sin(a)) ** 2;
          return [x, h + (lower ? 4.75 : 7.7) * Math.cos(tau * v), z];
        });
      }
    }
    // A closed food particle and a bounded cloud of smaller fragments.
    // Their colour and position make the handoff readable at mobile scale.
    const particle = (i, seed) => Math.sin(seed * 19.88 + i * 37.1) * 0.5 + 0.5;
    orb(2, 4095, 5, 0xf5b353, 23, 32, (s, x, y, z) => {
      const rough = 1 + (0.047 + 0.077 * s.chewed) * Math.cos(x * 11 + y * 8) * Math.sin(11 * z - 9 * y);
      const { center: p, size: r } = s;
      return [p[0] + r[0] * x * rough, p[1] + r[1] * y * rough, p[2] + r[2] * z * rough];
    });
    for (let i = 0; i < 34; i++) {
      const a = tau * particle(i, 1),
        b = pi * (particle(i, 2) - 0.5);
      const offset = [Math.cos(b) * Math.sin(a), Math.sin(b), Math.cos(b) * Math.cos(a)];
      const radius = 0.69 + 1.39 * particle(i, 4);
      orb(2, 4095, 5, [0xffd477, 0xcc6e29, 0xf4b052, 0xf6cb65][i % 4], 5, 7, (s, x, y, z) => {
        const f = s.flakes * (1.28 + 0.12 * Math.sin(s.progress * 2 * pi + i));
        const r = radius * f;
        return [x, y, z].map((v, j) => s.center[j] + offset[j] * s.size[j] * f + r * v);
      });
    }
    return {
      ids,
      fixed,
      moving,
      layer: {
        vertices: new Float32Array(vertices),
        weights: new Uint8Array(weights),
        indices: new Uint32Array(index),
        count: vertices.length / 12,
        triangles: index.length / 3,
      },
    };
  }
  function sample(s) {
    const { transit: t, transfer: a, progress } = s;
    const chew = sat(progress / s.count);
    const close = 1 - s.gap / 16.6;
    const compact = smooth(0.66, 1, chew);
    const seal = smooth(0.02, 0.4, t) * (1 - smooth(0.68, 1, t));
    const take = smooth(0.19, 1, a);
    const swallow = smooth(0.05, 0.65, t);
    const fall = smooth(0.45, 1, t);
    const sideRoll = 1.6 * Math.sin(pi * progress) * smooth(0, 0.65, progress) * (1 - compact);
    const visible = smooth(0.02, 0.27, s.contact + a) * (1 - smooth(0.84, 1, t));
    // Both lenses share the same marker. Move it toward the near
    // premolars as the food clears the incisors, then to the midline.
    const x = blend(2, 19.8 + sideRoll, take) * (1 - swallow);
    // A stationary oral section (e.g. a tongue instruction) has no
    // swallowing marker and can stay independent of the apartment.
    const esophagus = fall ? S.HomeSection.esophagus() : null;
    const inlet = esophagus ? esophagus.rings[0] : [0, 0, 0];
    const z =
      blend(101, 62 - 6 * chew - 1.8 * Math.sin(progress * pi), take) * (1 - swallow) +
      swallow * blend(15, inlet[1] * 1000, fall);
    const y = blend(
      blend(1535 - 0.46 * s.gap, 1534.6 - 0.43 * s.gap, take) + chew - 10 * swallow,
      esophagus ? esophagus.top * 1000 : 0,
      fall,
    );
    const size = [
      blend(6.7, 5.1, swallow),
      blend(6.5 - 4.05 * close, 8.9, swallow),
      blend(11.5, 4.7, swallow),
    ].map((v) => Math.max(0.0001, v * visible));
    return {
      ...s,
      sideRoll,
      seal,
      center: [x + fall * inlet[0] * 1000, y, z],
      size,
      chewed: chew,
      flakes: visible * (0.25 + 0.84 * sat(Math.sin(chew * pi)) ** 0.47) * (1 - swallow),
    };
  }
  // Shared topology. Recompute normals from centred surface tangents.
  // Forward and backward seeks at identical times produce identical arrays.
  function update(p, v, s) {
    const { n, m, shape, start, wrap } = p;
    const stride = 12 * (m + 1);
    const offset = 12 * start;
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= m; j++) {
        const k = offset + i * stride + 12 * j,
          q = shape(i / n, j / m, s);
        v[k] = q[0] * 0.001;
        v[k + 1] = q[1] * 0.001;
        v[k + 2] = q[2] * 0.001;
      }
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= m; j++) {
        const k = offset + i * stride + 12 * j;
        const next = i === n ? k : k + stride,
          prev = i ? k - stride : k;
        const l = j ? k - 12 : wrap ? k + 12 * (m - 1) : k,
          r = j === m ? (wrap ? k - 12 * (m - 1) : k) : k + 12;
        const x = v[next] - v[prev],
          y = v[next + 1] - v[prev + 1],
          z = v[next + 2] - v[prev + 2];
        const a = v[r] - v[l],
          b = v[r + 1] - v[l + 1],
          c = v[r + 2] - v[l + 2];
        const nx = y * c - z * b,
          ny = z * a - x * c,
          nz = x * b - y * a;
        const length = Math.hypot(nx, ny, nz);
        if (length > 1e-18) {
          v[k + 3] = nx / length;
          v[k + 4] = ny / length;
          v[k + 5] = nz / length;
        } else {
          v[k + 3] = 0;
          v[k + 4] = 1;
          v[k + 5] = 0;
        }
      }
  }
  // A section writes its tongue, food and jaw into a mutable vertex bank.
  // Two views at different phases must not share that storage.
  function channel() {
    const instances = [];
    return (state, dental = false) => updateFrame(instances, state, dental);
  }
  const frame = channel();
  function updateFrame(instances, state, dental) {
    const instance = (instances[+dental] ??= { ...template(dental), revision: -2, level: 0 });
    const key = [
      state.progress,
      state.count,
      state.gap,
      state.lateral,
      state.transit,
      state.transfer,
      state.contact,
    ].join('/');
    if (instance.key === key) return instance;
    instance.key = key;
    const s = sample(state);
    for (const p of instance.moving) update(p, instance.layer.vertices, s);
    instance.revision--;
    return instance;
  }
  // Surface variation is locked to the anatomy, not the screen.
  const shader = `
 if(kind==31.){
   float mat=fibre.z;
   vec3 mm=local*1000.;
   float tint=rough(.13*mm)-.5;
   float fineOral=(rough(1.3*mm)-.5)*fine;
   if(mat==1.){
     float striae=rough(mm*vec3(1.4,.16,1.2))-.5;
     relief=.000029*striae*closeUp;grain=.053*tint+.032*striae;
     spec=.62;power=116.;scatter=.12;glint=.12*pow(shine,16.);
     color+=vec3(.015,.08,.19)*edge;
   }else if(mat==2.){
     float pit=pow(abs(fineOral)*2.,4.);
     grain=.15*tint+.044*fineOral-.14*pit;relief=.000082*(fineOral-pit);
     spec=.15;scatter=.106;
   }else if(mat==5.){
     grain=.23*tint+.19*fineOral;relief=.00024*fineOral;
     spec=.34;power=48.;glint=.19*pow(shine,15.);scatter=.3;
     color+=vec3(.1,.045,.019);
   }else{
     float fibreLine=rough(mm*vec3(.76,.88,.11)+.6*tint)-.5;
     float papilla=rough(1.71*mm+.51*tint);
     float capillary=1.-smoothstep(.006,.055,abs(rough(.25*mm+.9*tint)-.5));
     bool tongue=mat==4.;
     grain=.16*tint+.067*fineOral+(mat==6.?.16*fibreLine:0.);
     color-=vec3(.055,.069,.029)*capillary;
     if(tongue){color+=.13*papilla;grain+=.118*fineOral;}
     relief=.00012*fineOral+.000094*fibreLine+(tongue?.00026*papilla*closeUp:0.);
     spec=tongue?.55:.37;power=63.;scatter=.24;
     glint=.157*pow(shine,16.)*(.76+.24*papilla);
   }
 }
 `;
  function shade(c, q, style, x, y, z, facing, scale) {
    const n = S.BodyFinish.noise;
    const f = sat((scale - 850) / 1200);
    const sheen = sat(facing);
    const a = n(x * 130, y * 130, z * 130),
      b = n(1300 * x, 1300 * y, 1300 * z) * f;
    let shade = 1 + 0.135 * a + 0.089 * b,
      wet = 0;
    if (style === 1) {
      shade = 1 + 0.065 * a + 0.041 * n(1430 * x, 160 * y, 1230 * z);
      wet = 9 * (1 - sheen) + 12 * sheen ** 18;
    } else if (style === 2) {
      const pit = (Math.abs(b) * 2) ** 4;
      shade += 0.04 * a - 0.14 * pit;
    } else if (style === 5) {
      shade += 0.13 * a + 0.16 * b;
      wet = 8 + 14 * sheen ** 11;
    } else {
      const stripe = n(760 * x + a * 0.6, 880 * y + a * 0.6, 110 * z + a * 0.6);
      const branch = sat(1 - 19 * Math.abs(n(250 * x + 0.9 * a, 250 * y + 0.9 * a, 250 * z + 0.9 * a)));
      shade += 0.087 * a + (style === 6 ? 0.14 : 0.06) * stripe;
      if (style === 4) shade += 0.14 * n(1710 * x, 1710 * y, 1710 * z) * f;
      c[q + 1] *= 1 - 0.165 * branch;
      wet = 13 * sheen ** 14 + 5 * (1 - sheen);
    }
    c[q] = shade * c[q] + wet;
    c[q + 1] = shade * c[q + 1] + wet * 0.94;
    c[q + 2] = shade * c[q + 2] + wet * 0.84;
  }

  S.MouthMesh = Object.freeze({ frame, sample, shader, shade, channel });
})(globalThis.HWMStudio);
