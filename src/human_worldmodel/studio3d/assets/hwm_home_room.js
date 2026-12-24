/* Original apartment. Small details use the same metre scale as the collision
 * plan, independent of viewport, locale or renderer. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    { Mat: T } = S.HomeMesh,
    M = S.HomeMap,
    pi = Math.PI;
  const cream = 0xf6f0df,
    plaster = 0xefe8dd,
    white = 0xfffbf1,
    oak = 0xc1956b,
    walnut = 0x966240,
    ash = 0xdcb28a,
    coal = 0x322f2c,
    steel = 0x9d9d99,
    gold = 0xbe8b53,
    iron = 0x494944,
    blue = 0x435c6a,
    clay = 0xbd674a,
    green = 0x586c55;
  const tones = [cream, walnut, clay, oak, blue, green, 0xd39f44, 0x324447, 0xbbbbb7];
  function curtains(mesh) {
    const { part, patch } = mesh;
    function curtain(x, z, w, h = 2.63) {
      part(1, () => {
        patch(42, 5, w * 1.24, h, 0xe8ddcd, T.linen, (u, v) => {
          const f = (9.75 * u + 0.14 * v + 0.05 * Math.sin(5 * u + 6 * v)) * pi;
          const d = 0.045 * Math.sin(f) + 0.023 * Math.sin(8 * u);
          return [
            [x + w * (u - 0.5) * (1 - 0.23 * v), 0.034 + h * v + 0.01 * Math.cos(f), z + d],
            [...S.HomeMesh.unit([-1.42 * Math.cos(f), 0.04, 1])],
          ];
        });
        mesh.patches.at(-1).breeze = 'curtain';
        if (w < 0.3) mesh.patches.at(-1).track = z;
      });
    }
    curtain(-4.23, -3.56, 0.69);
    curtain(1.29, -3.56, 0.68);
    curtain(0.07, -3.58, 0.22);
    curtain(-2.98, -3.58, 0.23);
  }
  // Rounded foam with a stuffed crown. Fit both the corner radius and
  // the extra volume before baking the room. The middle two contact
  // surfaces keep their chart coordinates when someone sits down.
  function pad(mesh, center, dims, color, roll, back, middle) {
    const axis = back ? 0 : 1,
      sign = back ? -1 : 1;
    const half = dims.map((q) => q * 0.5);
    const radius = dims[axis] * (back ? 0.332 : 0.42);
    const steps = dims.map((d, k) => (k === axis ? 12 : 2 * Math.ceil(d * (middle ? 28 : 16))));
    const { unit } = S.HomeMesh;
    const puff = ([x, y, z]) => {
      const a = (back ? y : x) / half[back ? 1 : 0],
        b = z / half[2];
      const envelope = Math.max(0, 1 - a ** 4) * Math.max(0, 1 - b ** 4);
      // Stretched linen, with a little extra fullness in the lumbar area.
      const crease =
        Math.exp(-(((Math.abs(a) - 0.785) / 0.08) ** 2)) + Math.exp(-(((Math.abs(b) - 0.81) / 0.07) ** 2));
      // The short side turns down just before the piped edge. Tuck
      // the crown there so the fabric clears the back of the knee.
      const fold = back ? 0 : 0.0084 * Math.exp(-(((Math.abs(a) - 0.94) / 0.057) ** 2)) * (1 - b ** 6);
      return envelope * ((back ? 0.112 - 0.007 * a : 0.031) - (back ? 0.008 : 0.005) * crease) - fold;
    };
    const shape = (q) => {
      const core = q.map((s, k) => Math.sign(s) * Math.min(Math.abs(s), half[k] - radius));
      const normal = unit(q.map((v, k) => v - core[k]));
      const p = core.map((s, k) => s + normal[k] * radius);
      if (q[axis] * sign <= 0) return [p, normal];
      // Fade the crown to zero before reaching the welt on the skirt.
      const gain = Math.min(1, Math.max(0, ((sign * p[axis]) / half[axis] - 0.24) / 0.48));
      const f = gain * gain * (3 - 2 * gain);
      const step = 0.0001;
      const out = puff(p);
      const gradient = p.map((v, k) => {
        if (k === axis) return 0;
        const shifted = p.slice();
        shifted[k] += step;
        const above = puff(shifted);
        shifted[k] -= 2 * step;
        return (sign * f * (above - puff(shifted))) / (2 * step);
      });
      const stretch = 1 + (out * 6 * gain * (1 - gain)) / (0.48 * half[axis]);
      p[axis] += sign * f * out;
      return [
        p,
        unit(normal.map((v, k) => (k === axis ? v / stretch : v - (gradient[k] * normal[axis]) / stretch))),
      ];
    };
    mesh.group(
      ...center,
      0,
      () => {
        for (let k = 0; k < 3; k++)
          for (const face of [-1, 1]) {
            const a = (k + 1) % 3,
              b = (k + 2) % 3;
            mesh.patch(steps[a], steps[b], dims[a], dims[b], color, T.linen, (s, t) => {
              const q = [0, 0, 0];
              q[k] = face * half[k];
              q[a] = (s - 0.5) * dims[a];
              q[b] = (t - 0.5) * dims[b];
              return shape(q);
            });
            if (middle && face === sign && axis === k)
              mesh.patches.at(-1).cushion = { axis, sign, center, roll, dims };
          }
        // One continuous welt around the four radiused edges. Its tube
        // sits partially inside the side panel, below the moving crown.
        const a = (axis + 1) % 3,
          b = (axis + 2) % 3;
        const seam = [];
        for (let corner = 0; corner < 4; corner++) {
          const mid = ((corner + 0.5) * pi) / 2;
          const x = Math.sign(Math.cos(mid)) * (half[a] - radius);
          const y = Math.sign(Math.sin(mid)) * (half[b] - radius);
          for (let i = 0; i <= 7; i++) {
            const angle = ((corner + i / 7) * pi) / 2;
            seam.push([x, y, Math.cos(angle), Math.sin(angle)]);
          }
        }
        mesh.patch(
          seam.length,
          7,
          2 * (dims[a] + dims[b]) - (8 - 2 * pi) * radius,
          0.023,
          back ? 0xb5a994 : 0xbeb099,
          T.linen,
          (u, v, i) => {
            const [x, y, c, s] = seam[i % seam.length];
            const ring = 2 * pi * v,
              r = 0.0038,
              radial = radius - 0.0005 + r * Math.cos(ring);
            const p = [0, 0, 0],
              n = [0, 0, 0];
            p[a] = x + c * radial;
            p[b] = y + s * radial;
            p[axis] = sign * (half[axis] - radius) + r * Math.sin(ring);
            n[a] = c * Math.cos(ring);
            n[b] = s * Math.cos(ring);
            n[axis] = Math.sin(ring);
            return [p, n];
          },
        );
      },
      roll,
    );
  }

  function build({ outside = true } = {}) {
    const mesh = S.HomeMesh.create();
    const { random: R, group, part, box: B, ball: E, rod, post, arc, lathe: L, patch } = mesh;
    const pick = (list) => list[Math.floor(R() * list.length)];
    const fit = (name, y, h, c, m = 0, r = 0, margin = 0) => {
      const [a, b, x, z] = M.furniture[name];
      B((a + x) / 2, y, (b + z) / 2, x - a - margin, h, z - b - margin, c, m, r);
    };
    function cover(material, color, r = 0) {
      const { x, z, width, depth, height } = M.coverings.find((t) => t.material === material);
      B(x, height / 2, z, width, height, depth, color, T[material], r);
    }
    function art(x, y, z, w, h, turn, m = T.print) {
      group(x, y, z, turn, () => {
        B(0, 0, 0, w, h, 0.042, walnut, T.veneer, 0.008, 1);
        B(0, 0, 0.022, w - 0.032, h - 0.032, 0.004, cream);
        const dx = w * 0.413,
          dy = h * 0.423;
        patch(1, 1, dx * 2, dy * 2, white, m, (u, v) => [
          [dx * (2 * u - 1), dy * (2 * v - 1), 0.025],
          [0, 0, 1],
        ]);
      });
    }
    function pendant(x, z, y, r) {
      part(2, () => {
        post(x, 2.696, z, 0.076, 0.022, coal);
        post(x, y, z, 0.004, 2.7 - y, coal, 0, 8);
        post(x, y + 0.09, z, 0.027, 0.075, gold, T.brass);
        L(
          x,
          y,
          z,
          [
            [0.004, 0.11],
            [r * 0.32, 0.109],
            [r * 0.56, 0.085],
            [r * 0.86, 0.044],
            [r, 0.005],
            [r, -0.013],
            [r * 0.95, -0.013],
            [r * 0.9, 0.018],
            [0.028, 0.084],
          ],
          cream,
          T.ceramic,
          40,
        );
        E(x, y - 0.01, z, r * 0.56, 0.087, r * 0.56, white, T.bulb, 20);
      });
    }
    function frame(x, w, z, base, top, splits) {
      // Recessed aluminium sash and rails. Glass is open to the light solver.
      part(1, () => {
        const h = top - base;
        for (let i = 0; i <= splits; i++) {
          const a = x - w / 2 + (w * i) / splits;
          B(a, (top + base) / 2, z, 0.054, h, 0.105, iron, T.metal);
          B(a - 0.019, (top + base) / 2, z + 0.058, 0.012, h, 0.012, steel, T.metal);
        }
        for (const t of [base + 0.036, top - 0.04]) {
          B(x, t, z, w, 0.076, 0.105, coal, T.metal);
          for (let j = 0; j < 2; j++) B(x, t, z + 0.047 + j * 0.02, w, 0.019, 0.013, steel, T.metal);
        }
        B(x, base, z + 0.01, w + 0.06, 0.03, 0.245, ash, T.oak);
      });
    }
    function partition(x1, z1, x2, z2, c = plaster, bottom = 0, top = 2.72) {
      const x = (x1 + x2) / 2,
        z = (z1 + z2) / 2,
        w = x2 - x1,
        d = z2 - z1;
      B(x, (bottom + top) / 2, z, w, top - bottom, d, c);
      if (!bottom) {
        B(x, 0.042, z, w + 0.025, 0.084, d + 0.025, c === plaster ? 0xd2bfa8 : 0xc6b3a2, T.veneer);
      }
    }
    function hutch() {
      // The front edge, door jambs and skirting stay visible in the cutaway.
      B(0.1, -0.055, 0, 9.8, 0.11, 7.5, 0xd4a97d, T.floor);
      cover('tile', 0xdcd9d0);
      part(1, () => {
        for (const w of M.walls) partition(...w);
        partition(5, -3.75, 5.12, 3.75);
        partition(-4.9, 3.75, 5.1, 3.87);
        partition(-4.92, -3.75, -4.8, -0.12);
        partition(-4.92, 1.17, -4.8, 3.75);
        partition(-4.92, -0.12, -4.8, 1.17, plaster, 0, 1.09);
        partition(-4.92, -0.12, -4.8, 1.17, plaster, 2.01);
        for (const [x1, x2] of [
          [-4.8, -4.51],
          [1.55, 2.36],
          [4.67, 5],
        ])
          partition(x1, -3.87, x2, -3.75);
        partition(-4.51, -3.87, 1.55, -3.75, plaster, 0, 0.08);
        partition(2.36, -3.87, 4.67, -3.75, plaster, 0, 1.18);
        partition(-4.54, -3.87, 4.71, -3.75, plaster, 2.45);
        for (const z of [0.2, 2.48]) {
          partition(1.84, z - 0.515, 1.96, z + 0.515, plaster, 2.19);
          B(1.9, 2.17, z, 0.175, 0.075, 1.14, ash, T.oak);
          for (const k of [-1, 1]) B(1.9, 1.085, z + k * 0.512, 0.175, 2.17, 0.058, ash, T.veneer);
          B(1.9, 0.006, z, 0.155, 0.012, 0.975, walnut, T.veneer);
        }
      });
      frame(-1.48, 6.06, -3.791, 0.082, 2.45, 4);
      frame(3.515, 2.31, -3.791, 1.18, 2.45, 2);
      group(-4.84, 0, 0.525, pi / 2, () => frame(0, 1.29, 0, 1.09, 2.01, 2));
      curtains(mesh);
      part(2, () => {
        B(0.1, 2.78, 0, 10, 0.12, 7.6, cream);
        B(-1.52, 2.628, -3.53, 6.34, 0.184, 0.073, white);
        for (const [x, z] of [
          [-3.74, 1.15],
          [-2.48, 2.52],
          [-0.46, 1.45],
          [0.02, -1.28],
          [3, 0.09],
          [3.24, 2.34],
          [4.18, 2.34],
          [0.04, -2.74],
        ]) {
          post(x, 2.707, z, 0.087, 0.013, plaster);
          post(x, 2.704, z, 0.066, 0.005, white, T.bulb, 20);
        }
      });
      pendant(-2.51, -1.36, 1.7, 0.34);
      pendant(3.58, -1.02, 2.17, 0.238);
    }
    // Exterior geometry uses local window bays and floor counts. Keep it
    // entirely on layer 3, outside the apartment light bake and hit tests.
    function neighbourhood() {
      const street = -17.65,
        slab = 2.97,
        chalk = 0xd4cec1,
        graphite = 0x535e65;
      const stone = [0xe3dac8, 0xc8c7bd, 0xaab2b1, 0xcac2b6, 0xbeb6a8];
      const masonry = [0xab7055, 0xb58267, 0x965a48, 0xc09b82];
      const glass = [0x7193a4, 0x567b8e, 0x8a9da3, 0x65879a];
      const leaf = [0x435e3e, 0x516c39, 0x707e3d, 0x35594a, 0x5c783d];
      const box = (x, y, z, w, h, d, c) => B(x, y, z, w, h, d, c, T.city);
      const skin = (kind, bays = 1, floors = 1, side = false, seed = 0) => ({
        kind,
        bays,
        floors,
        side,
        seed,
      });
      function facade(w, d, kind, floors, seed) {
        // A box has two sides per axis. Side walls run up its U axis.
        const faces = mesh.patches.slice(-6);
        const bays = Math.max(2, Math.round(w / (kind === 2 ? 1.64 : kind === 3 ? 2.47 : 3.17)));
        for (const k of [0, 1, 4, 5]) {
          const side = k < 2;
          if (side && kind !== 2 && seed % 3 === 1) continue;
          const columns = side ? Math.max(2, Math.round(d / 3.21)) : bays;
          faces[k].city = skin(kind, columns, floors, side, (seed * 3 + k) % 29);
        }
      }
      // A staggered neighbourhood, with low garden blocks close to the
      // balcony and a broken skyline that leaves the wooded ridge visible.
      function building(x, z, width, depth, floors, kind, turn, near, id) {
        const h = floors * slab,
          top = street + h,
          front = 0.5 * depth;
        const tint = pick(kind === 3 ? masonry : kind === 2 ? glass : stone);
        const edge = kind === 3 ? graphite : chalk;
        group(x, street, z, turn, () => {
          box(0, h / 2, 0, width, h, depth, tint);
          facade(width, depth, kind, floors, id);
          box(0, h + 0.15, 0, width + 0.33, 0.33, depth + 0.34, edge);
          box(
            -width * 0.186,
            h + 1.315,
            -0.41,
            width * 0.37,
            2.29,
            depth * 0.39,
            kind === 2 ? graphite : 0xa7aaa6,
          );
          if (!near) return;
          // Stair core and alternating bays. The slabs and return walls
          // project towards the observer, including in oblique views.
          const corner = width * 0.369,
            tower = kind === 2 ? graphite : 0xb4b4ad;
          if (kind !== 3) {
            box(corner, h * 0.5 + 0.68, front - 0.09, width * 0.12, h + 1.37, 1.06, tower);
            box(corner, h * 0.502, front + 0.461, width * 0.043, h * 0.978, 0.052, 0x425762);
          }
          if (kind === 1) {
            const span = width * 0.624,
              at = -width * 0.108;
            for (const s of [-1, 1]) box(at + (s * span) / 2, h * 0.5, front + 0.476, 0.201, h, 1.06, edge);
            for (let i = 1; i < floors; i++) {
              const y = slab * i;
              box(at, y, front + 0.563, span + 0.306, 0.217, 1.16, edge);
              box(at, y + 0.72, front + 1.03, span, 1.09, 0.08, 0x6e858c);
              box(at, y + 1.296, front + 1.03, span + 0.18, 0.069, 0.13, graphite);
            }
            for (const s of [-1, 1])
              box(at + s * span * 0.167, h * 0.5, front + 1.092, 0.092, h, 0.109, edge);
          } else if (kind === 2) {
            for (let i = -3; i <= 3; i++) box(i * width * 0.14, h * 0.5, front, 0.104, h, 0.57, 0x9aa9a8);
          } else {
            for (let i = 2; i < floors; i += 2)
              box(0, slab * i, front + 0.09, width + 0.14, 0.14, 0.27, 0xd6c7b9);
          }
          // Rooftop service enclosure, vent slots, power cabinet and mast.
          box(-width * 0.186, h + 2.49, -0.41, width * 0.39, 0.18, depth * 0.41, edge);
          for (let j = 0; j < 3; j++)
            box(
              -width * 0.179,
              h + 1.18 + 0.28 * j,
              depth * 0.195 - 0.384,
              width * 0.179,
              0.132,
              0.09,
              graphite,
            );
          const tx = width * 0.198;
          box(tx, h + 0.89, -0.78, 2.43, 1.28, 1.94, 0x8f9b99);
          box(tx, h + 1.57, -0.78, 2.54, 0.13, 2.02, 0x637075);
          if (id % 3 !== 0) {
            const y = h + 3.76;
            box(-width * 0.27, y, -0.78, 0.087, 3.11, 0.087, graphite);
            box(-width * 0.27, y + 0.7, -0.78, 1.34, 0.061, 0.052, graphite);
            box(-width * 0.27, y + 1.21, -0.78, 0.81, 0.056, 0.064, graphite);
          }
          if (top < 1) {
            for (const side of [-1, 1]) {
              group(
                side * width * 0.225,
                h + 0.82,
                depth * 0.348,
                0,
                () => {
                  box(0, 0, 0, width * 0.377, 0.13, 2.15, 0x385563);
                  for (let j = -2; j <= 2; j++) box(width * 0.088 * j, 0.073, 0, 0.056, 0.05, 2.15, 0xa6b6b4);
                },
                0,
                0.356,
              );
            }
          }
        });
      }
      let serial = 0;
      for (const [row, z, step, lo, span] of [
        [0, -34, 23, 5, 4],
        [1, -56, 24, 6, 4],
        [2, -81, 22, 5, 5],
        [3, -116, 25, 6, 6],
        [4, -151, 24, 7, 7],
      ]) {
        const count = 3 + row;
        for (let i = -count; i <= count; i++) {
          const x = (i + (row % 2 ? 0.41 : -0.21)) * step + R() * 2.18;
          if (row > 1 && R() < 0.19) continue;
          let floors = lo + Math.floor(R() * span);
          if (!row) floors = [8, 6, 7, 5, 7, 6, 8][i + count];
          if (row === 1 && i === 0) floors = 6;
          const kind = row === 0 ? (i === 0 ? 3 : 1) : row === 1 ? pick([1, 1, 2, 3]) : pick([1, 2, 2, 3, 1]);
          building(
            x,
            z + R() * 3.17,
            step * (0.59 + 0.192 * R()),
            9.4 + R() * 2.17,
            floors,
            kind,
            (R() - 0.51) * 0.368,
            row < 2,
            ++serial,
          );
        }
      }
      // Lower terraces and a street seen through the balustrade.
      box(0, street - 0.58, 0, 398, 1.13, 398, 0x807c75);
      mesh.patches.at(-3).city = skin(5);
      box(0, -14.88, -14.77, 142, 5.52, 9.48, 0x8c8c79);
      box(0, -12.11, -14.77, 142, 0.12, 9.31, 0x707942);
      // Build a stable network of tapered stems first. Grow curved sprays
      // from their tips, with neighbouring leaves turning different ways.
      // Their independent seed keeps all later buildings and pots in place.
      function tree(j, x, z, tall) {
        const base = -12.081,
          bark = 0x524539;
        const crown = pick(leaf);
        const random = S.HomeMesh.create(1387 + 81671 * j).random;
        const near = Math.abs(x) < 24 && Math.abs(z) < 24;
        const branch = (p, q, from, to, n) => {
          rod(p, q, from, bark, T.city, n, to, false);
          mesh.patches.at(-1).city = skin(8);
        };
        const leader = [[x, base, z]];
        const levels = near ? 6 : 2;
        const tiltA = 0.5 * j,
          tiltB = 2.7 * j;
        for (let i = 1; i <= levels; i++) {
          const v = i / levels;
          const p = [
            x + v * (0.34 * Math.sin(tiltA) + 0.205 * Math.sin(tiltB + i * 1.54)),
            base + v * (tall - 0.73),
            z + v * (0.21 * Math.cos(tiltB) + 0.175 * Math.cos(tiltA + i * 1.93)),
          ];
          const radius = 0.214 - 0.151 * v;
          branch(leader[i - 1], p, radius + 0.151 / levels, radius, 7);
          leader.push(p);
        }
        // A side branch starts on the centre line of its own trunk section.
        function stem(y) {
          const u = Math.min(levels, Math.max(0, ((y - base) * levels) / (tall - 0.73)));
          const i = Math.min(levels - 1, Math.floor(u));
          return leader[i].map((n, k) => n + (leader[i + 1][k] - n) * (u - i));
        }
        for (let l = 0; l < 13; l++) {
          const a = l * 2.39 + 0.77 * R(),
            r = l ? 0.52 + 1.97 * R() : 0;
          const h = base + tall - 0.816 * r + 1.33 * (R() - 0.49);
          const w = 0.991 + 0.724 * R();
          const X = x + r * Math.sin(a),
            Z = z + r * Math.cos(a);
          const hub = l ? [X, h - w * 0.6, Z] : leader.at(-1);
          if (l) {
            const root = stem(h - 2.63 - R() * 0.51);
            const knuckle = [
              x + 0.66 * (X - x) + (random() - 0.5) * 0.53,
              root[1] + (hub[1] - root[1]) * 0.48,
              z + 0.66 * (Z - z) + (random() - 0.5) * 0.53,
            ];
            if (near) {
              branch(root, knuckle, 0.087, 0.047, 5);
              branch(knuckle, hub, 0.049, 0.015, 4);
            } else branch(root, hub, 0.083, 0.019, 4);
          }
          const scaleY = 0.729 + 0.468 * R(),
            col = l % 3 === 1 ? pick(leaf) : crown;
          for (let k = 0; k < (near ? 9 : 5); k++) {
            const yaw = a + 2.4 * k + random() * 0.46,
              side = Math.cos(yaw),
              forward = Math.sin(yaw);
            const up = k === 0 ? 1.46 : k > 6 ? -0.1 + random() * 0.51 : 0.611 + random() * 0.932;
            const reach = k === 0 ? 0.32 : 1.16 + random() * 0.563;
            const twist = (random() - 0.5) * 1.27;
            const lean = 0.84 + random() * 0.42;
            const span = w * (1.38 + random() * 0.521);
            const face = side * Math.sin(a) - forward * Math.cos(a);
            patch(1, 2, 1, 1, col, T.city, (u, v) => {
              const s = (u - 0.5) * span * S.HomeMesh.sprayWidth(v);
              const curve = v * (1 - v);
              const offset = (reach * v - 0.237 * curve) * w;
              const turn = yaw + twist * (v - 0.27);
              const dx = s * Math.cos(turn) + forward * offset;
              const dz = -s * Math.sin(turn) + side * offset;
              const y = (v * up * lean + curve * 1.31) * scaleY * w + twist * s * 0.57;
              const normal = S.HomeMesh.unit([
                dx + 0.393 * Math.sin(a),
                y / w - 0.63 + 0.154 * face - 0.091 * r,
                dz + 0.393 * Math.cos(a),
              ]);
              return [[hub[0] + dx, hub[1] + y, hub[2] + dz], normal];
            });
            // Keep the leader and alternating outer twigs in the moving
            // software view. Other renderers always see the complete tree.
            mesh.patches.at(-1).city = {
              ...skin(6, 1, 1, false, Math.floor(random() * 4)),
              thin: k === 2 || k === 4 || k === 5 || k === 8,
            };
          }
        }
      }
      for (let j = 0; j < 23; j++) tree(j, -65 + j * 5.88, -12.46 - R() * 5.03, 9.74 + R() * 2.817);
      // Warm pools on the lower road, far below the moving figure.
      for (let j = -5; j <= 5; j++) {
        const x = j * 11.38;
        box(x, street + 2.85, -20.56, 0.116, 5.7, 0.116, graphite);
        box(x, street + 5.72, -21.31, 0.163, 0.147, 1.53, graphite);
        box(x, street + 5.58, -22.04, 0.427, 0.13, 0.75, 0xffd487);
        for (const p of mesh.patches.slice(-6)) p.city = skin(7);
      }
      // The west window looks down a second street, perpendicular to
      // the balcony. The first terrace ends at z = -10.03 m. Keep the
      // school roof below the ridge, with residential blocks behind.
      building(-34.4, -0.5, 15.6, 10.8, 5, 3, pi / 2 - 0.038, true, ++serial);
      building(-31.9, 19.65, 19.1, 9.8, 8, 1, pi / 2 + 0.072, true, ++serial);
      for (const [x, n] of [
        [-54, 4],
        [-78, 5],
        [-114, 6],
        [-147, 7],
      ]) {
        for (let k = 0; k < n; k++) {
          const width = 14 + 4.9 * R();
          const z = -8.8 + width * 0.5 + 23.5 * k + 2.4 * R();
          const height = k === 0 && n === 4 ? 7 : Math.floor(6 + (n - 1) * R());
          const kind = k === 0 && n === 4 ? 1 : pick([1, 2, 3, 1, 2]);
          building(
            x + R() * 2.8,
            z,
            width,
            10 + 2 * R(),
            height,
            kind,
            pi / 2 + 0.26 * (R() - 0.5),
            n === 4,
            ++serial,
          );
        }
      }
      box(-14.74, -14.88, 18.97, 9.44, 5.52, 58, 0x8c8c79);
      box(-14.74, -12.11, 18.97, 9.33, 0.12, 58, 0x748348);
      for (let j = 0; j < 9; j++) tree(23 + j, -12.27 - 4.14 * R(), -7.17 + j * 6.28, 9.61 + 3.06 * R());
      for (let j = 0; j < 5; j++) {
        const z = j * 11.38;
        box(-20.56, street + 2.85, z, 0.116, 5.7, 0.116, graphite);
        box(-21.31, street + 5.72, z, 1.53, 0.147, 0.163, graphite);
        box(-22.04, street + 5.58, z, 0.75, 0.13, 0.427, 0xffd487);
        for (const p of mesh.patches.slice(-6)) p.city = skin(7);
      }
    }
    function balcony() {
      part(3, () => {
        B(0.12, -0.075, -4.59, 9.88, 0.15, 1.72, 0xb6aa9a, T.tile);
        // Return the low parapet and guard rail at both ends of the slab.
        for (const x of [-4.754, 4.99]) {
          B(x, 0.068, -4.574, 0.135, 0.22, 1.57, plaster);
          B(x, 1.094, -4.568, 0.067, 0.047, 1.59, iron, T.metal);
          for (let i = 0; i <= 9; i++)
            B(x, 0.627, -5.35 + i * 0.164, i === 0 || i === 9 ? 0.048 : 0.026, 0.935, 0.025, iron, T.metal);
        }
        B(0.12, 0.068, -5.37, 9.88, 0.22, 0.16, plaster);
        for (let i = 0; i < 60; i++) B(-4.73 + i * 0.165, 0.623, -5.35, 0.019, 0.925, 0.026, iron, T.metal);
        B(0.12, 1.094, -5.35, 9.87, 0.047, 0.067, iron, T.metal);
        for (const x of M.balcony.planters) {
          const body = x < 0 ? 0xa76448 : 0x797364;
          // Fired clay trough with a raised lip, dark soil and a drip tray.
          B(x, 0.184, -5, 0.724, 0.374, 0.327, body, T.stone, 0.018, 1);
          B(x, 0.031, -5, 0.773, 0.045, 0.371, 0x6a483b, T.stone, 0.01, 1);
          B(x, 0.352, -5, 0.758, 0.047, 0.347, 0x653a2d);
          B(x, 0.395, -5, 0.788, 0.067, 0.37, body, T.stone, 0.018, 1);
          B(x, 0.432, -5, 0.731, 0.012, 0.313, 0x4d3725, T.stone);
          for (const side of [-1, 1]) {
            B(x, 0.439, -5 + side * 0.173, 0.784, 0.026, 0.031, body, T.stone, 0.007, 1);
            B(x + side * 0.376, 0.439, -5, 0.03, 0.026, 0.33, body, T.stone, 0.007, 1);
            B(x + side * 0.243, 0.206, -4.834, 0.019, 0.295, 0.012, 0x684033);
          }
          for (let n = 0; n < 7; n++) {
            const y = 0.582 + 0.07 * Math.cos(3.78 * n + x);
            const X = x + 0.283 * Math.sin(n * 2.49),
              Z = -4.89 + 0.061 * Math.cos(5.71 * n);
            rod([x, 0.411, -5], [X, y, Z], 0.002, 0x496439, 0, 4, 0.001, false);
            for (let k = 0; k < 5; k++) {
              const a = (k * 2 * pi) / 5;
              E(
                X + 0.019 * Math.cos(a),
                y + 0.016 * Math.sin(a),
                Z + 0.011,
                0.017,
                0.015,
                0.009,
                n % 3 === 1 ? 0xe79d54 : 0xc94430,
                0,
                5,
              );
            }
            E(X, y, Z + 0.021, 0.012, 0.012, 0.007, 0xfbc661, 0, 5);
          }
          for (let i = 0; i < 11; i++) {
            const z = -5.02 + R() * 0.13,
              X = x + R() * 0.696 - 0.348,
              y = 0.48 + R() * 0.44;
            rod([x, 0.392, -5], [X, y, z], 0.004, 0x634932, 0, 4, 0.002, false);
            for (let j = 0; j < 13; j++) {
              const a = R() * 2 * pi,
                r = 0.05 + R() * 0.09,
                d = Math.sin(a),
                c = Math.cos(a),
                h = y - (j / 13) * 0.2;
              const col = pick([0x809457, 0x758a53, 0x567446, 0x739153, 0x375b37]);
              patch(2, 4, r, r * 1.8, col, T.leaf, (u, v) => {
                const b = (u - 0.5) * r * (0.01 + Math.sin(pi * v)),
                  l = v * r * 1.32;
                return [
                  [
                    X + l * c - b * d,
                    h + r * (0.5 * v + 0.3 * Math.sin(pi * v)) - Math.abs(b) * 0.3,
                    z + l * d + b * c,
                  ],
                  S.HomeMesh.unit([c * (2 * v - 0.8) - d * (u - 0.5), 1, d * (2 * v - 0.8) + c * (u - 0.5)]),
                ];
              });
              mesh.patches.at(-1).city = { kind: 0, bays: 1, floors: 1, seed: 0 };
            }
          }
        }
        neighbourhood();
      });
    }
    hutch();
    function pot(x, y, z, r, h, c) {
      L(
        x,
        y,
        z,
        [
          [0, 0],
          [r * 0.75, 0],
          [r * 0.8, 0.016],
          [r, h * 0.94],
          [r, h],
          [r * 0.9, h],
          [r * 0.88, h * 0.9],
          [0, h * 0.88],
        ],
        c,
        T.ceramic,
      );
      post(x, y + h * 0.938, z, r * 0.898, 0.003, 0x4f3b30);
    }
    function plant(x, y, z, r, size, count, c = clay) {
      const h = r * 1.8;
      pot(x, y, z, r, h, c);
      for (let i = 0; i < count; i++) {
        const angle = 2.39996 * i,
          len = size * (0.4 + 0.6 * R()),
          reach = size * (0.095 + 0.25 * R()),
          rise = len * 0.93;
        group(x, y + h * 0.95, z, angle, () => {
          rod([0, 0, 0], [0, rise, reach], 0.005 * size, 0x5b6d35, 0, 6, 0.003 * size, false);
          const tip = 0.27 * size * (0.87 + R() * 0.36),
            bend = R() * 0.26 * size;
          patch(
            4,
            9,
            0.17 * size,
            tip,
            pick([0x486039, 0x58773a, 0x356248, 0x82904d, 0x3e5734]),
            T.leaf,
            (u, v) => {
              const a = (u - 0.5) * 2;
              const w = size * 0.083 * Math.pow(0.001 + Math.sin(v * pi), 0.68);
              return [
                [a * w, rise + 0.085 * size * Math.sin(pi * v) - v * v * bend + w * a * a * 0.22, reach + v * tip],
                S.HomeMesh.unit([-a * 0.38, 1, (v * bend * 2 - 0.27 * size * Math.cos(pi * v)) / tip]),
              ];
            },
          );
          mesh.patches.at(-1).breeze = 'leaf';
        });
      }
    }
    function book(x, y, z, w, h, d, c) {
      B(x, y + h / 2, z, w, h, d, c);
      for (const k of [0.19, 0.9]) B(x, y + h * k, z + d / 2, w * 0.85, h * 0.018, 0.004, cream);
    }
    function vessel(x, y, z, r, h, c = cream) {
      L(
        x,
        y,
        z,
        [
          [0, 0],
          [r * 0.68, 0],
          [r, 0.23 * h],
          [r * 0.99, 0.58 * h],
          [r * 0.91, 0.7 * h],
          [r * 0.45, 0.81 * h],
          [r * 0.38, h],
          [r * 0.29, h],
          [r * 0.3, 0.68 * h],
          [0, 0.65 * h],
        ],
        c,
        T.ceramic,
      );
    }
    function cup(x, y, z, c = cream) {
      L(
        x,
        y,
        z,
        [
          [0, 0],
          [0.036, 0],
          [0.041, 0.016],
          [0.044, 0.094],
          [0.043, 0.098],
          [0.039, 0.098],
          [0.036, 0.018],
          [0, 0.015],
        ],
        c,
        T.ceramic,
      );
      group(
        x + 0.048,
        y + 0.053,
        z,
        0,
        () => arc(0, 0, 0, 0.024, 0.031, 0.005, c, T.ceramic, -pi * 0.61, pi * 0.61, 12),
        0,
        pi / 2,
      );
      post(x, y + 0.079, z, 0.039, 0.002, 0x492313, T.ceramic);
    }
    function cushion(x, y, z, w, h, d, c, roll = 0, pitch = 0, turn = 0) {
      group(
        x,
        y,
        z,
        turn,
        () => {
          B(0, 0, 0, w, h, d, c, T.linen, Math.min(w, h, d) * 0.42, 4);
        },
        roll,
        pitch,
      );
    }
    function lounge() {
      fit('sofa', 0.249, 0.34, 0xb6a68b, T.linen, 0.06);
      for (const z of [-2.89, -0.75]) {
        B(1.34, 0.43, z, 0.89, 0.53, 0.215, 0xc2b49c, T.linen, 0.056, 3);
        for (const x of [1.06, 1.59]) post(x, 0, z, 0.037, 0.093, walnut, T.veneer);
      }
      B(1.683, 0.56, -1.82, 0.214, 0.84, 2.2, 0xb4a38a, T.linen, 0.073, 3);
      for (let j = 0; j < 3; j++) {
        const z = -1.185 - j * 0.635;
        const p = M.sofaPad;
        const middle = j === 1;
        pad(mesh, [p.center, p.level, z], [p.width, p.height, p.depth], 0xe1d5c1, p.roll, false, middle);
        pad(mesh, [1.485, 0.785, z], [0.251, 0.636, 0.637], 0xe0d3be, -0.165, true, middle);
      }
      cushion(1.238, 0.736, -0.99, 0.2, 0.472, 0.421, clay, -0.32, 0.21, 0.12);
      cushion(1.238, 0.755, -2.62, 0.21, 0.503, 0.451, blue, -0.36, -0.094, -0.12);
      cushion(1.12, 0.715, -2.38, 0.176, 0.381, 0.43, 0xdfb679, -0.49, 0.26);
      cover('rug', 0xdcd2bd, 0.013);
      for (const [x, z] of [
        [0.08, -1.49],
        [-0.265, -1.68],
        [0.049, -2.01],
      ]) {
        rod([x, 0.03, z], [x * 0.7, 0.39, z * 0.72 - 0.48], 0.04, walnut, T.veneer, 14, 0.05);
      }
      E(-0.065, 0.408, -1.758, 0.403, 0.065, 0.577, walnut, T.oak, 36);
      B(-0.093, 0.485, -1.63, 0.219, 0.032, 0.277, cream);
      B(-0.093, 0.504, -1.63, 0.224, 0.01, 0.279, 0x59664e);
      B(-0.093, 0.51, -1.59, 0.101, 0.002, 0.093, cream);
      cup(0.006, 0.465, -2.028, 0xc98c65);
      const x = 1.425,
        z = -3.425;
      post(x, 0, z, 0.15, 0.028, coal);
      post(x, 0.02, z, 0.011, 1.47, gold, T.brass);
      E(x, 1.465, z, 0.146, 0.157, 0.146, cream, T.bulb);
      part(1, () => art(1.807, 1.703, -1.817, 1.214, 1.077, -pi / 2));
      plant(-4.327, 0, -3.315, 0.229, 1.39, 30, 0xc5a27b);
      // Entrance storage and a set of small ceramic objects.
      fit('hall', 0.468, 0.84, 0x976c4a, T.veneer, 0.013);
      B(1.655, 0.896, 1.258, 0.376, 0.065, 0.889, ash, T.oak);
      for (let i = 0; i < 20; i++) B(1.477, 0.48, 0.864 + i * 0.041, 0.017, 0.777, 0.027, oak, T.veneer);
      vessel(1.63, 0.93, 1.382, 0.118, 0.225, cream);
      vessel(1.67, 0.93, 1.08, 0.076, 0.326, clay);
      part(1, () => {
        group(
          1.806,
          1.6,
          1.26,
          pi / 2,
          () => {
            post(0, -0.019, 0, 0.371, 0.034, walnut, T.oak, 36);
            post(0, 0.016, 0, 0.354, 0.01, 0xb9c9cf, T.mirror, 36);
          },
          0,
          -pi / 2,
        );
        B(-0.048, 2.078, 3.729, 1.379, 0.774, 0.044, 0xe9e4dd);
      });
      part(1, () => art(-0.048, 2.078, 3.686, 1.355, 0.75, pi, T.art));
    }
    function chair(x, z, turn) {
      group(x, 0, z, turn, () => {
        for (const a of [-1, 1])
          for (const b of [-1, 1])
            rod([0.219 * a, 0, 0.207 * b], [0.17 * a, 0.438, 0.173 * b], 0.017, walnut, T.veneer, 10, 0.024);
        B(0, 0.445, 0, 0.475, 0.063, 0.463, walnut, T.oak, 0.029);
        B(0, 0.493, 0.006, 0.464, 0.066, 0.449, 0xb4a389, T.linen, 0.032);
        for (const a of [-1, 1])
          rod([0.187 * a, 0.425, -0.179], [0.211 * a, 0.85, -0.24], 0.016, walnut, T.veneer, 10, 0.023);
        B(0, 0.81, -0.229, 0.487, 0.153, 0.054, walnut, T.oak, 0.026, 3);
      });
    }
    function dining() {
      fit('table', 0.757, 0.071, oak, T.oak, 0.032);
      for (const x of [-2.936, -2.084])
        for (const z of [-2.014, -0.646]) {
          post(x, 0, z, 0.055, 0.735, walnut, T.veneer, 14, 0.066);
        }
      chair(-3.242, -1.36, pi / 2);
      chair(-1.791, -1.36, -pi / 2);
      chair(-2.51, -2.352, 0);
      chair(-2.51, -0.312, pi);
      L(
        -2.514,
        0.795,
        -1.49,
        [
          [0, 0],
          [0.066, 0],
          [0.126, 0.031],
          [0.191, 0.123],
          [0.195, 0.13],
          [0.18, 0.129],
          [0.085, 0.026],
          [0, 0.017],
        ],
        0xd0b184,
        T.oak,
        36,
      );
      for (const [x, z, y, c] of [
        [-0.061, 0.034, 0.914, 0xbd4030],
        [0.055, 0.051, 0.9, 0xd55c1a],
        [0.04, -0.053, 0.912, 0xa6a156],
        [0.018, 0.004, 0.989, 0xd54328],
      ]) {
        E(x - 2.51, y, -1.49 + z, 0.054, 0.056, 0.051, c, T.ceramic);
        rod([x - 2.51, y + 0.041, -1.49 + z], [x - 2.52, y + 0.068, -1.49 + z], 0.003, walnut, 0, 6);
      }
      for (const z of [-1.93, -0.748]) {
        B(-2.51, 0.795, z, 0.451, 0.004, 0.31, 0xb1a98c, T.linen);
        L(
          -2.51,
          0.799,
          z,
          [
            [0, 0],
            [0.079, 0],
            [0.13, 0.018],
            [0.128, 0.025],
            [0.085, 0.012],
            [0, 0.012],
          ],
          cream,
          T.ceramic,
          28,
        );
        const first = mesh.patches.length;
        for (const k of [1, 2]) B(-2.371 + k * 0.012, 0.805, z, 0.005, 0.006, 0.233, walnut);
        if (z === -0.748) for (const p of mesh.patches.slice(first)) p.chopsticks = true;
      }
      cup(-2.142, 0.794, -1.045, 0x658485);
      vessel(-2.823, 0.794, -1.093, 0.067, 0.26, clay);
    }
    lounge();
    dining();
    function faucet(x, y, z) {
      post(x, y, z - 0.001, 0.039, 0.023, steel, T.chrome, 32);
      post(x, y + 0.023, z, 0.033, 0.059, steel, T.chrome, 28);
      post(x, y + 0.069, z, 0.034, 0.0028, iron, T.metal, 24);
      post(x, y + 0.08, z, 0.021, 0.016, steel, T.chrome, 24);
      post(x, y + 0.082, z, 0.015, 0.188, steel, T.chrome, 24);
      group(
        x,
        y + 0.265,
        z + 0.104,
        pi / 2,
        () => arc(0, 0, 0, 0.104, 0.104, 0.015, steel, T.chrome, 0, pi, 32),
        0,
        -pi / 2,
      );
      L(
        x,
        y + 0.211,
        z + 0.208,
        [
          [0, 0],
          [0.019, 0],
          [0.021, 0.002],
          [0.021, 0.014],
          [0.02, 0.015],
          [0.021, 0.016],
          [0.021, 0.061],
          [0.019, 0.064],
          [0.015, 0.065],
        ],
        steel,
        T.chrome,
        32,
      );
      post(x, y + 0.2247, z + 0.208, 0.0211, 0.0016, coal, T.metal, 28);
      post(x, y + 0.2107, z + 0.208, 0.013, 0.001, 0x322f2a, T.metal, 22);
      rod([x, y + 0.062, z], [x + 0.075, y + 0.12, z], 0.009, steel, T.chrome, 16);
      E(x + 0.075, y + 0.12, z, 0.009, 0.009, 0.009, steel, T.chrome, 12);
    }
    function machine(x, y, z) {
      group(x, y, z, pi / 2, () => {
        B(0, 0.192, 0, 0.332, 0.381, 0.308, coal, T.metal, 0.038);
        B(0, 0.287, 0.129, 0.338, 0.169, 0.188, steel, T.metal, 0.022);
        B(0, 0.059, 0.203, 0.333, 0.061, 0.21, coal, T.metal, 0.017);
        for (let j = 0; j < 13; j++) B(-0.137 + j * 0.023, 0.093, 0.222, 0.013, 0.007, 0.15, steel, T.metal);
        post(0, 0.178, 0.189, 0.057, 0.037, steel, T.metal);
        rod([0, 0.195, 0.188], [0.175, 0.195, 0.27], 0.013, coal);
        for (const k of [-1, 1]) {
          rod([0.088 * k, 0.282, 0.217], [0.088 * k, 0.282, 0.237], 0.032, coal, T.metal, 16);
          E(0.088 * k, 0.282, 0.238, 0.022, 0.022, 0.007, steel, T.metal);
        }
        E(0, 0.299, 0.227, 0.01, 0.01, 0.006, 0xffac4f, T.bulb);
        cup(-0.023, 0.096, 0.219);
      });
    }
    function cabinets(x, z, w, turn, n, upper = true) {
      group(x, 0, z, turn, () => {
        B(0, 0.056, -0.043, w - 0.06, 0.112, 0.486, walnut, T.veneer);
        B(0, 0.491, -0.022, w, 0.774, 0.586, oak, T.veneer);
        for (let i = 0; i < n; i++) {
          const a = (w / n) * (i + 0.5) - w * 0.5;
          for (const [b, h] of [
            [0.114, 0.535],
            [0.661, 0.21],
          ]) {
            B(a, b + h / 2, 0.289, w / n - 0.008, h, 0.039, ash, T.veneer, 0.007, 1);
            B(a, b + h - 0.059, 0.324, 0.198, 0.017, 0.028, iron, T.metal, 0.008, 1);
          }
          if (upper) {
            B(a, 2.093, -0.119, w / n - 0.007, 1.066, 0.392, plaster, 0, 0.009);
            B(a, 1.557, -0.023, w / n - 0.037, 0.012, 0.115, cream, T.bulb);
          }
        }
        if (upper) B(0, 1.224, -0.298, w, 0.686, 0.022, cream, T.tile);
      });
    }
    function induction() {
      // Vitroceramic plate over a hairline stainless trim. Keep the markings
      // flush with the plate so the base of the pot actually rests on it.
      const { x, y, z, r, lip } = M.hob;
      B(-2.971, 0.951, 3.391, 0.831, 0.016, 0.525, steel, T.metal, 0.006, 2);
      B(-2.971, 0.958, 3.391, 0.825, 0.014, 0.52, 0x171d21, T.metal, 0.006, 2);
      for (const a of [x, -2.8])
        for (const b of [z, 3.514]) {
          // Thin interrupted circles and an engraved centre target.
          arc(a, y + 0.00022, b, 0.102, 0.102, 0.00065, 0xadb5ba, T.metal, 0, 2 * pi, 48);
          arc(a, y + 0.00033, b, 0.095, 0.095, 0.00035, 0x768391, T.metal, 0.08, pi - 0.08, 24);
          arc(a, y + 0.00033, b, 0.095, 0.095, 0.00035, 0x768391, T.metal, pi + 0.08, 2 * pi - 0.08, 24);
          B(a, y + 0.0002, b, 0.045, 0.0005, 0.0014, steel, T.metal);
          B(a, y + 0.0002, b, 0.0014, 0.0005, 0.045, steel, T.metal);
        }
      group(-2.996, y, 3.191, 0, () => {
        arc(0, 0.0003, 0, 0.012, 0.012, 0.001, steel, T.metal, -0.99, pi + 0.99, 18);
        B(0, 0.0005, -0.009, 0.002, 0.001, 0.019, steel, T.metal);
        for (const k of [-1, 1]) {
          B(k * 0.046, 0.0005, 0, 0.015, 0.001, 0.0016, steel, T.metal);
          if (k === 1) B(k * 0.046, 0.0005, 0, 0.0016, 0.001, 0.015, steel, T.metal);
        }
      });
      group(x, y, z, 0, () => {
        // A rounded iron base, enamel body, rolled rim and contrasting
        // vitreous lining. Capacity is measured up from the inside floor.
        const colour = 0xc24a2b;
        L(
          0,
          0,
          0,
          [
            [0, 0],
            [0.067, 0],
            [0.071, 0.001],
            [0.075, 0.005],
            [0.08, 0.009],
            [0.086, 0.017],
            [0.088, 0.024],
            [0.089, 0.05],
            [0.09, 0.085],
            [0.091, lip - 0.004],
            [0.092, lip - 0.002],
            [0.09, lip],
            [r, lip],
          ],
          colour,
          T.ceramic,
          56,
        );
        L(
          0,
          0,
          0,
          [
            [0.09, lip],
            [r + 0.001, lip],
            [r, lip - 0.001],
            [r, lip - 0.004],
            [r, 0.032],
            [r - 0.002, 0.021],
            [r - 0.005, 0.015],
            [r - 0.009, 0.011],
            [r - 0.014, 0.009],
            [0.045, 0.009],
            [0, 0.009],
          ],
          0xefe1c2,
          T.ceramic,
          56,
        );
        arc(0, lip, 0, 0.088, 0.088, 0.002, 0x393532, T.metal, 0, 2 * pi, 56);
        arc(0, 0.021, 0, 0.0872, 0.0872, 0.0008, 0xbc4327, T.ceramic, 0, 2 * pi, 48);
        for (const side of [-1, 1]) {
          for (const end of [-1, 1]) {
            rod(
              [0.083 * side, 0.072, 0.029 * end],
              [0.122 * side, 0.084, 0.029 * end],
              0.0068,
              colour,
              T.ceramic,
              16,
              0.006,
            );
            E(0.121 * side, 0.084, 0.029 * end, 0.007, 0.006, 0.0065, colour, T.ceramic, 12);
            E(0.085 * side, 0.073, 0.029 * end, 0.012, 0.0095, 0.011, colour, T.ceramic, 14);
          }
          B(0.122 * side, 0.084, 0, 0.014, 0.0125, 0.061, colour, T.ceramic, 0.0058, 3);
        }
      });
      // The lid moves between the pot and an unused zone at runtime.
      // A spoon rest and two small canisters beside the hob
      // supply scale cues in a close first-person view.
      group(-2.432, 0.944, 3.344, -0.1, () => {
        L(
          0,
          0,
          0,
          [
            [0, 0],
            [0.042, 0],
            [0.052, 0.004],
            [0.054, 0.013],
            [0.052, 0.015],
            [0.046, 0.011],
            [0.042, 0.005],
            [0, 0.005],
          ],
          0x587981,
          T.ceramic,
          28,
          2.42,
        );
        E(0, 0.017, 0.055, 0.026, 0.008, 0.044, walnut, T.oak, 20);
        rod([0, 0.017, 0.032], [0, 0.025, -0.177], 0.0063, walnut, T.oak, 16, 0.009);
        E(0, 0.025, -0.177, 0.009, 0.009, 0.01, walnut, T.oak, 14);
      });
      for (const k of [-1, 1]) {
        const a = -2.502 + k * 0.065;
        const h = 0.093 + (k + 1) * 0.017;
        post(a, 0.943, 3.644, 0.046, h, k < 0 ? cream : green, T.ceramic, 28);
        post(a, 0.943 + h, 3.644, 0.045, 0.014, oak, T.oak, 26);
        post(a, 0.957 + h, 3.644, 0.012, 0.007, walnut, T.oak);
        arc(a, 0.965, 3.644, 0.046, 0.046, 0.00085, oak, T.veneer);
      }
    }
    function kitchen() {
      cabinets(-4.469, 1.058, 2.837, pi / 2, 5, false);
      cabinets(-3.14, 3.431, 3.24, pi, 5, true);
      B(-4.47, 0.49, 2.798, 0.625, 0.769, 0.684, oak, T.veneer);
      B(-4.466, 0.909, 1.727, 0.68, 0.068, 2.297, cream, T.stone, 0.0015);
      B(-4.466, 0.909, -0.122, 0.68, 0.068, 0.485, cream, T.stone, 0.0015);
      B(-3.157, 0.909, 3.436, 3.31, 0.068, 0.69, cream, T.stone, 0.011);
      // Recessed steel sink. The worktop is cut around the basin.
      for (const v of [-1, 1]) B(-4.466 + v * 0.278, 0.909, 0.349, 0.124, 0.068, 0.466, cream, T.stone);
      B(-4.466, 0.88, 0.349, 0.46, 0.02, 0.481, steel, T.metal);
      for (const k of [-1, 1]) {
        B(-4.466 + 0.211 * k, 0.916, 0.349, 0.013, 0.085, 0.464, steel, T.metal);
        B(-4.466, 0.916, 0.349 + k * 0.229, 0.436, 0.085, 0.012, steel, T.metal);
      }
      // Drain strainer with a rolled edge, perforations and centre plug.
      group(-4.465, 0.8901, 0.349, 0, () => {
        L(
          0,
          0,
          0,
          [
            [0, 0.001],
            [0.035, 0.001],
            [0.044, 0.002],
            [0.05, 0.0002],
          ],
          steel,
          T.metal,
          32,
        );
        arc(0, 0.003, 0, 0.042, 0.042, 0.0015, steel, T.chrome, 0, pi * 2, 36);
        post(0, 0.001, 0, 0.033, 0.001, 0x292a2a, T.metal, 32);
        for (let i = 0; i < 12; i++)
          group(0, 0, 0, (i * pi) / 6, () => B(0, 0.003, 0.022, 0.005, 0.001, 0.025, steel, T.metal, 0.0003));
        post(0, 0.001, 0, 0.013, 0.004, steel, T.chrome, 24);
      });
      group(-4.748, 0.944, 0.36, pi / 2, () => faucet(0, 0, 0));
      vessel(-4.672, 0.943, -0.034, 0.057, 0.144, 0x709478);
      machine(-4.528, 0.945, 1.824);
      group(-4.545, 1.247, 2.605, pi / 2, () => B(0, 0, 0, 0.317, 0.607, 0.045, oak, T.oak, 0.021), 0, -0.22);
      for (let i = 0; i < 2; i++) {
        const x = -4.616 + 0.19 * i;
        post(x, 0.941, 2.332, 0.083, 0.195, cream, T.ceramic);
        post(x, 1.136, 2.332, 0.084, 0.021, walnut, T.oak);
      }
      part(1, () => {
        for (const h of [1.584, 2.122]) {
          B(-4.646, h, 2.158, 0.315, 0.044, 1.936, oak, T.oak);
          for (const z of [1.4, 2.878]) B(-4.76, h - 0.095, z, 0.029, 0.153, 0.023, iron);
        }
        plant(-4.61, 1.606, 1.458, 0.092, 0.327, 14, cream);
        for (let j = 0; j < 4; j++) cup(-4.637, 1.606, 1.835 + j * 0.161, [cream, cream, blue, clay][j]);
        for (let i = 0; i < 3; i++) {
          const z = 2.476 + i * 0.21;
          post(-4.637, 1.606, z, 0.078, 0.218, 0xd4bf9e, T.ceramic);
          post(-4.637, 1.823, z, 0.079, 0.023, oak);
        }
        vessel(-4.618, 2.144, 1.405, 0.122, 0.241, cream);
        for (let i = 0; i < 6; i++)
          book(-4.616, 2.144, 1.794 + i * 0.051, 0.194, 0.21 + R() * 0.109, 0.049, pick(tones));
        vessel(-4.605, 2.144, 2.351, 0.107, 0.343, clay);
        vessel(-4.612, 2.144, 2.719, 0.151, 0.196, blue);
      });
      induction();
      for (let j = 0; j < 4; j++)
        L(
          -2.182,
          0.943 + j * 0.025,
          3.412,
          [
            [0, 0],
            [0.087, 0],
            [0.149, 0.037],
            [0.142, 0.041],
            [0, 0.016],
          ],
          cream,
          T.ceramic,
        );
      plant(-1.799, 0.943, 3.459, 0.109, 0.432, 16, 0x4f6349);
      // Replace the closed cabinet with its interior only while choosing
      // food. Closed surfaces still receive the complete room light bake.
      part(5, () => {
        fit('fridge', 1.007, 1.987, 0x646b67, T.metal, 0.052);
        for (const [y, h] of [
          [0.367, 0.651],
          [1.37, 1.296],
        ]) {
          B(-1.073, y, 2.951, 0.835, h, 0.118, 0xd9d6cc, T.metal, 0.033);
          B(-1.075, y - h * 0.5 + 0.019, 2.898, 0.745, 0.024, 0.023, coal);
        }
        B(-1.073, 1.374, 2.889, 0.01, 1.24, 0.008, coal, T.metal, 0.003, 1);
        B(-0.809, 1.592, 2.886, 0.142, 0.063, 0.011, iron, T.metal);
        B(-0.81, 1.592, 2.88, 0.087, 0.006, 0.005, cream, T.bulb);
        for (const [x, y, c] of [
          [-1.32, 1.52, 0xf9e09b],
          [-1.16, 1.294, cream],
        ]) {
          group(
            x,
            y,
            2.889,
            pi,
            () => {
              B(0, 0, 0, 0.131, 0.149, 0.006, c);
              for (let j = 0; j < 4; j++)
                B(-0.008, -0.009 - j * 0.013, 0.004, 0.074 - 0.008 * j, 0.003, 0.002, walnut);
              E(0, 0.063, 0.011, 0.017, 0.017, 0.008, clay, T.ceramic);
            },
            0.141,
          );
        }
      });
    }
    kitchen();
    // A lens-shaped pair of panels pinched together at the welt. Small
    // gathers start at different points along each edge of the four cases.
    function pillow(x, y, z, w, h, d, colour, tilt, key) {
      group(
        x,
        y,
        z,
        0,
        () => {
          const seamColour = colour === white ? 0xe6d8c6 : 0x77887c;
          const shell = (u, v, side) => {
            const a = Math.sin((u - 0.5) * pi),
              b = Math.sin((v - 0.5) * pi);
            const q = Math.max(0, Math.cos((u - 0.5) * pi) * Math.cos((v - 0.5) * pi));
            const crest = Math.pow(q, 0.855),
              corner = a * a * b * b;
            const along = Math.abs(a) > 0.775 ? b + 0.22 * a : a - 0.11 * b;
            const wave =
              0.024 * Math.cos(27 * along + key + 6 * q) + 0.051 * Math.sin(42 * along - 7 * q + key);
            const dip = Math.exp(-((a - 0.019) ** 2 * 10 + b * b * 4));
            const puff = crest * (1 + wave * (1 - q) * 2.7 - (key === 1 ? 0.13 : 0.032) * dip);
            return [
              w * 0.5 * a * (1 - 0.068 * b ** 6 + 0.017 * b * Math.sin(key)),
              h * (0.5 * side * puff + 0.038 * Math.sin(4 * a + key) * b + 0.146 * corner - 0.026 * b),
              d * 0.5 * b * (1 - 0.094 * a ** 6 + 0.029 * a * Math.cos(key)),
            ];
          };
          for (const side of [1, -1]) {
            patch(32, 20, w, d, colour, T.linen, (u, v) => {
              const p = shell(u, v, side),
                eps = 0.0001;
              const tangent = (a, b) =>
                S.HomeMesh.sub(
                  shell(Math.min(1, u + a), Math.min(1, v + b), side),
                  shell(Math.max(0, u - a), Math.max(0, v - b), side),
                );
              const n = S.HomeMesh.unit(S.HomeMesh.cross(tangent(0, eps), tangent(eps, 0)));
              return [p, n.map((v) => v * side)];
            });
          }
          // Bias tape at the perimeter. Use a continuous seam at the front.
          part(
            0,
            () => {
              for (const v of [0, 1]) {
                patch(32, 6, w, 0.022, seamColour, T.linen, (u, t) => {
                  const p = shell(u, v, 1),
                    b = pi * 2 * t,
                    n = [0, Math.cos(b), Math.sin(b)];
                  return [S.HomeMesh.add(p, S.HomeMesh.scale(n, 0.0032)), n];
                });
              }
              for (const u of [0, 1]) {
                patch(20, 5, d, 0.022, seamColour, T.linen, (v, t) => {
                  const p = shell(u, v, 1),
                    b = pi * 2 * t,
                    n = [Math.sin(b), Math.cos(b), 0];
                  return [S.HomeMesh.add(p, S.HomeMesh.scale(n, 0.0032)), n];
                });
              }
            },
            0.54,
          );
        },
        0,
        tilt,
      );
    }
    function bedside() {
      fit('night', 0.242, 0.48, oak, T.veneer, 0.028);
      part(
        0,
        () => {
          B(2.34, 0.288, -3.117, 0.428, 0.255, 0.018, walnut, T.veneer, 0.008);
          B(2.34, 0.296, -3.105, 0.404, 0.208, 0.015, oak, T.veneer, 0.004);
          B(2.34, 0.305, -3.078, 0.122, 0.013, 0.018, gold, T.brass, 0.006);
          for (const k of [-1, 1]) B(2.34 + k * 0.047, 0.305, -3.092, 0.009, 0.01, 0.025, gold, T.brass);
          // The luminous shade shares the same centre as the area emitter.
          const x = 2.351,
            z = -3.401;
          L(
            x,
            0.482,
            z,
            [
              [0, 0],
              [0.078, 0],
              [0.08, 0.01],
              [0.088, 0.031],
              [0.088, 0.052],
              [0.083, 0.065],
              [0.059, 0.1],
              [0.041, 0.122],
              [0.033, 0.138],
              [0, 0.139],
            ],
            0x537470,
            T.ceramic,
            28,
          );
          for (const [a, r] of [
            [0.491, 0.08],
            [0.543, 0.085],
            [0.618, 0.033],
          ])
            arc(x, a, z, r, r, 0.0029, gold, T.brass, 0, 2 * pi, 28);
          post(x, 0.618, z, 0.014, 0.09, gold, T.brass);
          E(x, 0.759, z, 0.052, 0.065, 0.052, 0xe9c491, T.bulb, 20);
          // Thirty-six ridges and a fine contrasting hem at either end.
          for (const [lo, hi, c] of [
            [0, 0.028, 0x705132],
            [0.028, 0.975, 0xab906c],
            [0.975, 1, 0x765637],
          ]) {
            patch(144, 2, 0.81, 0.198 * (hi - lo), c, T.bulb, (u, v, i) => {
              const a = 2 * pi * u,
                f = lo + v * (hi - lo),
                r = 0.146 - 0.039 * f + 0.0039 * Math.cos(i * pi * 0.5);
              const sin = Math.sin(a),
                cos = Math.cos(a),
                slope = 1.08 * Math.sin(i * pi * 0.5);
              return [
                [x + r * cos, 0.672 + 0.19 * f, z + r * sin],
                S.HomeMesh.unit([cos - slope * sin, 0.2, sin + slope * cos]),
              ];
            });
          }
          // The face in displayAt is aligned to the front glass in this frame.
          group(2.359, 0.561, -3.215, 0.26, () => {
            for (const k of [-1, 1]) {
              B(k * 0.091, -0.068, 0.001, 0.037, 0.021, 0.068, coal, T.paint, 0.006, 1);
              B(k * 0.099, 0.062, -0.008, 0.034, 0.009, 0.024, gold, T.brass, 0.004, 1);
            }
            B(0, 0, 0, 0.279, 0.119, 0.113, 0x34504d, T.paint, 0.022, 3);
            B(0, 0, 0.056, 0.255, 0.101, 0.009, gold, T.brass, 0.0044, 2);
            B(0, 0, 0.061, 0.246, 0.092, 0.007, 0x1e2225, T.paint, 0.003, 1);
            patch(1, 1, 0.234, 0.083, 0x262524, T.display, (u, v) => [
              [(u - 0.5) * 0.234, (v - 0.5) * 0.083, 0.065],
              [0, 0, 1],
            ]);
          });
        },
        0.65,
      );
    }
    function bedroom() {
      fit('bed', 0.199, 0.375, walnut, T.veneer, 0.036);
      B(3.48, 0.648, -3.574, 1.88, 1.128, 0.132, oak, T.oak, 0.029);
      cushion(3.48, 0.419, -2.516, 1.692, 0.287, 2.06, cream);
      // Recessed walnut slats and two oak rails above the cushions.
      part(
        0,
        () => {
          B(3.48, 1.012, -3.501, 1.788, 0.307, 0.014, 0x59392a, T.veneer, 0.005, 1);
          for (let i = 0; i < 42; i++)
            B(2.623 + i * 0.0418, 1.012, -3.483, 0.035, 0.301, 0.029, 0xad7952, T.veneer, 0.006, 1);
          for (const dy of [-0.165, 0.165])
            B(3.48, 1.012 + dy, -3.486, 1.836, 0.028, 0.039, oak, T.oak, 0.005, 1);
          B(3.48, 1.192, -3.489, 1.824, 0.004, 0.02, gold, T.brass);
        },
        0.66,
      );
      for (const [i, x] of [3.065, 3.891].entries()) {
        pillow(x, 0.704, -3.135, 0.742, 0.221, 0.462, white, 0.288, 1 + i);
        pillow(x, 0.794, -3.313, 0.794, 0.293, 0.453, 0x92a59b, 0.41, 3 + i);
      }
      cushion(3.48, 0.565, -2.202, 1.801, 0.239, 1.533, 0xf1eae0);
      cushion(3.48, 0.659, -2.67, 1.833, 0.151, 0.334, 0xdbd2c0);
      cushion(3.48, 0.681, -1.835, 1.81, 0.072, 0.417, 0x8d7861);
      for (let i = 0; i < 12; i++)
        B(2.664 + i * 0.151, 0.713, -1.839, 0.014, 0.011, 0.389, 0xb08f70, T.linen);
      bedside();
      fit('work', 0.742, 0.063, oak, T.oak, 0.023);
      const [, north, , south] = M.furniture.work;
      for (const z of [north + 0.08, south - 0.088]) B(4.688, 0.355, z, 0.476, 0.715, 0.055, walnut, T.oak);
      group(4.765, 0.78, -0.31, -pi / 2, () => {
        B(0, 0.021, 0, 0.214, 0.042, 0.186, iron, T.metal, 0.012);
        B(0, 0.142, 0, 0.069, 0.236, 0.047, steel, T.metal);
        B(0, 0.345, 0, 0.704, 0.418, 0.046, coal, T.metal, 0.017);
        B(0, 0.347, 0.026, 0.676, 0.382, 0.01, 0x5a7684, T.display);
        // A desk mat, a compact keyboard plate, braided lead and a wheel
        // mouse. The animated caps are a separate batch in both views.
        B(0.091, -0.005, 0.189, 0.55, 0.003, 0.322, 0x5b625e, T.linen, 0.0014);
        B(0.091, -0.006, 0.189, 0.553, 0.0024, 0.325, 0x393e37, T.linen, 0.001);
        B(0.0002875, -0.003, 0.2049, 0.282, 0.002, 0.096, coal, T.paint, 0.00075);
        B(0.0002875, 0.001, 0.2049, 0.301, 0.007, 0.11, 0x94877b, T.metal, 0.003);
        B(0.0002875, 0.005, 0.2049, 0.298, 0.007, 0.108, 0x213233, T.metal, 0.003);
        B(0.0002875, 0.0085, 0.203, 0.287, 0.001, 0.096, 0x192324, T.paint, 0.00045, 1);
        B(-0.112, 0.005, 0.144, 0.013, 0.005, 0.021, coal, T.paint, 0.0015);
        let prev;
        for (let i = 0; i <= 16; i++) {
          const u = i / 16;
          const p = [
            -0.112 - 0.048 * Math.sin(u * pi * 0.75),
            0.004 - 0.0065 * Math.sin(pi * u),
            0.136 - 0.189 * u,
          ];
          if (prev) rod(prev, p, 0.00195, 0x38423e, T.linen, 8);
          prev = p;
        }
        post(-0.146, -0.0065, -0.056, 0.018, 0.002, steel, T.metal, 22);
        post(-0.146, -0.005, -0.056, 0.014, 0.0015, coal, T.paint, 18);
        group(0.226, -0.0035, 0.209, -0.145, () => {
          E(0, 0.009, 0, 0.035, 0.012, 0.057, iron, T.metal);
          E(0, 0.012, 0.001, 0.0345, 0.018, 0.056, 0xf2ebdc, T.paint, 24);
          E(0, 0.018, 0.014, 0.034, 0.017, 0.044, 0xe5dece, T.paint, 24);
          E(0, 0.026, -0.022, 0.005, 0.003, 0.011, coal, T.metal);
          E(0, 0.027, -0.022, 0.0035, 0.0045, 0.008, 0x5d6362, T.linen);
          B(0, 0.025, -0.032, 0.0007, 0.0014, 0.012, coal, T.paint);
        });
        B(0, 0.123, 0.022, 0.105, 0.0025, 0.003, 0x666765, T.metal, 0.001);
        E(0.312, 0.15, 0.023, 0.0024, 0.0024, 0.0016, 0x81cfbf, T.bulb, 8);
      });
      plant(4.748, 0.777, 0.259, 0.092, 0.49, 15, white);
      for (let j = 0; j < 5; j++)
        book(4.57, 0.774, north + 0.052 + j * 0.048, 0.207, 0.252 + R() * 0.069, 0.046, pick(tones));
      post(4.209, 0, -0.32, 0.19, 0.034, coal);
      post(4.209, 0.033, -0.32, 0.026, 0.42, steel, T.metal);
      E(4.209, 0.469, -0.32, 0.235, 0.058, 0.237, blue, T.linen);
      part(1, () => art(3.062, 1.661, 0.679, 0.712, 0.963, pi, T.art));
    }
    // Details that read at the basin's eye-height and close cameras.
    function vanity() {
      // The drain sits just above the elliptical inner wall of the bowl.
      post(4.689, 0.938, 2.943, 0.035, 0.0065, iron, T.metal, 32);
      L(
        4.689,
        0.941,
        2.943,
        [
          [0.027, 0.0036],
          [0.029, 0.0051],
          [0.034, 0.0051],
          [0.0365, 0.002],
        ],
        steel,
        T.chrome,
        40,
      );
      L(
        4.689,
        0.939,
        2.943,
        [
          [0.024, 0.002],
          [0.024, 0.008],
          [0.022, 0.0095],
          [0.017, 0.01],
          [0, 0.0105],
        ],
        steel,
        T.chrome,
        32,
      );
      // Amber soap, a ceramic collar, and a dark pump facing the bowl.
      group(4.592, 0.905, 2.508, -0.66, () => {
        L(
          0,
          0,
          0,
          [
            [0, 0],
            [0.041, 0],
            [0.046, 0.003],
            [0.049, 0.009],
            [0.049, 0.137],
            [0.047, 0.146],
            [0.04, 0.151],
            [0.017, 0.159],
            [0.017, 0.174],
            [0, 0.174],
          ],
          0x9a5223,
          T.ceramic,
          32,
        );
        post(0, 0.028, 0, 0.0495, 0.083, cream, T.paint, 32);
        post(0, 0.096, 0, 0.05, 0.004, green, T.paint, 32);
        for (const y of [0.044, 0.051, 0.058]) post(0, y, 0, 0.0498, 0.0012, 0xc7b697, T.paint, 32);
        E(0, 0.079, 0.0493, 0.01, 0.01, 0.0011, green, T.paint, 12);
        post(0, 0.162, 0, 0.022, 0.021, coal, T.metal, 24);
        post(0, 0.182, 0, 0.01, 0.021, steel, T.chrome, 16);
        B(0, 0.204, 0.025, 0.027, 0.012, 0.078, coal, T.metal, 0.005, 2);
        B(0, 0.198, 0.061, 0.021, 0.012, 0.012, coal, T.metal, 0.003, 1);
      });
      // Glazed tumbler and two angled brush heads.
      group(4.671, 0.905, 3.387, 0, () => {
        L(
          0,
          0,
          0,
          [
            [0, 0],
            [0.038, 0],
            [0.046, 0.008],
            [0.052, 0.112],
            [0.052, 0.115],
            [0.05, 0.117],
            [0.047, 0.116],
            [0.04, 0.018],
            [0, 0.018],
          ],
          green,
          T.ceramic,
          32,
        );
        for (const k of [-1, 1]) {
          const c = k > 0 ? blue : clay;
          group(
            0.008 * k,
            0.019,
            0.008 * k,
            k > 0 ? 0.48 : -0.28,
            () => {
              const line = (start, end, r, q, col) => rod([0, start, 0], [0, end, 0], r, col, T.ceramic, 10, q);
              line(0, 0.106, 0.008, 0.006, c);
              line(0.106, 0.154, 0.006, 0.004, cream);
              B(0, 0.165, 0, 0.006, 0.031, 0.012, c, T.ceramic, 0.003, 2);
              for (let i = 0; i < 6; i++) {
                B(
                  -0.007,
                  0.154 + 0.0044 * i,
                  0,
                  0.011 + (i % 2) * 0.002,
                  0.0039,
                  0.01,
                  i === 1 || i === 5 ? 0x88c0b4 : white,
                  T.linen,
                );
              }
            },
            -0.17 * k,
            0.114 * k,
          );
        }
      });
      // The diffuse strip corresponds to a light in the irradiance bake.
      part(1, () => {
        B(4.921, 2.186, 2.939, 0.084, 0.07, 0.183, coal, T.metal, 0.012);
        B(4.789, 2.192, 2.939, 0.216, 0.022, 0.042, iron, T.metal, 0.007);
        B(4.67, 2.199, 2.939, 0.066, 0.026, 0.795, coal, T.metal, 0.009);
        B(4.67, 2.179, 2.939, 0.058, 0.023, 0.782, white, T.bulb, 0.01);
      });
    }
    function bath() {
      part(1, () => {
        B(4.984, 1.369, 2.291, 0.03, 2.714, 2.91, 0xc3cbc4, T.tile);
        B(3.459, 1.369, 3.738, 2.99, 2.714, 0.037, 0xccc9c1, T.tile);
        B(3.479, 1.376, 0.862, 3.004, 2.706, 0.041, 0xc3cbc4, T.tile);
      });
      fit('basin', 0.528, 0.671, 0x865e44, T.veneer, 0.024);
      fit('basin', 0.868, 0.072, cream, T.stone, 0.023);
      L(
        4.689,
        0.906,
        2.943,
        [
          [0, 0],
          [0.117, 0],
          [0.156, 0.013],
          [0.177, 0.032],
          [0.191, 0.059],
          [0.219, 0.136],
          [0.222, 0.145],
          [0.221, 0.149],
          [0.217, 0.15],
          [0.201, 0.15],
          [0.198, 0.15],
          [0.195, 0.145],
          [0.175, 0.109],
          [0.142, 0.051],
          [0, 0.032],
        ],
        white,
        T.ceramic,
        68,
        1.29,
      );
      post(4.927, 0.903, 2.952, 0.04, 0.019, steel, T.chrome, 32);
      group(4.927, 0.921, 2.952, -pi / 2, () => faucet(0, 0, 0));
      group(4.932, 1.729, 2.929, -pi / 2, () => {
        B(0, 0, 0, 1.039, 0.805, 0.067, iron, T.metal, 0.033, 3);
        B(0, 0, 0.035, 0.997, 0.757, 0.009, 0xb7c5c8, T.mirror);
      });
      vanity();
      // Basin, cistern, seat and hinges. No human body is exposed here.
      L(
        3.14,
        0.019,
        3.332,
        [
          [0, 0],
          [0.161, 0],
          [0.157, 0.054],
          [0.149, 0.139],
          [0.181, 0.241],
          [0.211, 0.277],
          [0.221, 0.334],
          [0.217, 0.389],
          [0.164, 0.391],
          [0.157, 0.31],
          [0.099, 0.27],
          [0.074, 0.19],
          [0, 0.184],
        ],
        white,
        T.ceramic,
        36,
        1.39,
      );
      E(3.14, 0.281, 3.334, 0.106, 0.009, 0.144, 0x92b9c6, T.water);
      B(3.14, 0.569, 3.614, 0.48, 0.566, 0.196, cream, T.ceramic, 0.043);
      B(3.14, 0.85, 3.614, 0.492, 0.037, 0.209, white, T.ceramic, 0.016);
      post(3.14, 0.864, 3.614, 0.035, 0.009, steel, T.metal, 18);
      const rim = M.toiletSeat;
      arc(rim.x, rim.y, rim.z, rim.rx, rim.rz, rim.tube, white, T.ceramic, 0, 2 * pi, 38);
      B(3.14, 0.678, 3.473, 0.411, 0.468, 0.034, cream, T.ceramic, 0.016);
      B(4.413, 0.057, 1.475, 1.121, 0.101, 1.245, white, T.stone, 0.022);
      post(4.094, 0.103, 1.852, 0.059, 0.009, iron, T.metal);
      for (const x of [3.898, 4.426, 4.949]) post(x, 0.098, 2.098, 0.018, 2.125, coal, T.metal);
      B(4.437, 2.225, 2.098, 1.056, 0.031, 0.034, iron, T.metal);
      for (const z of [0.96, 2.096]) B(3.898, 2.222, z, 0.036, 0.035, 0.039, iron);
      post(4.469, 0.884, 0.969, 0.013, 1.207, steel, T.metal);
      rod([4.469, 2.09, 0.969], [4.469, 2.09, 1.428], 0.016, steel, T.metal);
      post(4.469, 2.026, 1.413, 0.151, 0.044, steel, T.metal, 24);
      B(4.47, 0.945, 0.959, 0.287, 0.062, 0.138, steel, T.metal, 0.023);
      B(2.864, 1.219, 0.987, 0.747, 0.027, 0.029, steel, T.metal);
      B(2.871, 0.923, 1.005, 0.468, 0.631, 0.058, 0x738a7c, T.linen, 0.025);
    }
    function purifier() {
      const { x, z, r, level, face, width, height } = M.cleaner;
      const bone = 0xf5f2e9,
        cool = 0xb7b7af,
        ink = 0x16242a;
      part(
        0,
        () =>
          group(x, 0, z, pi / 2, () => {
            const shell = (profile, c, m = T.paint, n = 56) => L(0, 0, 0, profile, c, m, n);
            // Rubber foot, brushed skirt with an undercut and removable sleeve.
            shell(
              [
                [0.001, 0.002],
                [0.154, 0.002],
                [0.159, 0.007],
                [0.159, 0.03],
                [0.172, 0.034],
              ],
              0x414747,
            );
            shell(
              [
                [0.156, 0.016],
                [0.177, 0.016],
                [0.187, 0.021],
                [0.193, 0.034],
                [0.193, 0.046],
                [0.19, 0.048],
                [0.17, 0.048],
              ],
              cool,
              T.metal,
            );
            shell(
              [
                [0.19, 0.046],
                [0.19, 0.052],
              ],
              ink,
            );
            shell(
              [
                [0.183, 0.048],
                [0.192, 0.049],
                [r, 0.055],
                [r, 0.436],
                [0.195, 0.443],
                [0.183, 0.445],
              ],
              bone,
            );
            shell(
              [
                [0.188, 0.441],
                [0.188, 0.452],
              ],
              ink,
              T.metal,
            );
            // A slightly tapered case, turned lip and recessed black plenum.
            shell(
              [
                [0.184, 0.446],
                [0.194, 0.447],
                [r, 0.451],
                [r, 0.491],
                [0.191, 0.722],
                [0.19, 0.748],
                [0.188, 0.757],
                [0.184, 0.761],
                [0.179, 0.763],
                [0.175, 0.762],
                [0.173, 0.757],
                [0.173, 0.734],
              ],
              bone,
            );
            shell(
              [
                [0.173, 0.753],
                [0.171, 0.738],
                [0.168, 0.715],
                [0.14, 0.702],
                [0.078, 0.702],
                [0.065, 0.754],
              ],
              ink,
              T.metal,
            );
            shell(
              [
                [0.184, 0.757],
                [0.182, 0.763],
                [0.18, 0.764],
                [0.177, 0.762],
              ],
              0xd6dccd,
              T.metal,
            );
            // Each radial louvre curves toward the outlet. Its rounded upper
            // edge catches a thread of light above the dark intake cavity.
            for (let i = 0; i < 56; i++) {
              const a = (i * 2 * pi) / 56;
              patch(5, 4, 0.101, 0.024, 0xced0c9, T.paint, (u, v, j, k) => {
                const offset = [-0.00185, -0.00185, 0, 0.00185, 0.00185][k];
                const height = [-0.012, -0.002, 0, -0.002, -0.012][k];
                const angle = a + 0.31 * u - 0.11 * u * u;
                const radial = 0.067 + 0.108 * u;
                const c = Math.cos(angle),
                  s = Math.sin(angle);
                const slope = ((0.31 - 0.22 * u) * radial) / 0.108;
                const up = [0, 0.58, 1, 0.58, 0][k],
                  sign = (Math.sign(k - 2) * Math.sqrt(1 - up * up)) / Math.hypot(1, slope);
                return [
                  [radial * c - offset * s, 0.765 - 0.009 * u + height, radial * s + offset * c],
                  [-sign * (s + c * slope), up, sign * (c - s * slope)],
                ];
              });
            }
            shell(
              [
                [0.066, 0.732],
                [0.07, 0.755],
                [0.071, 0.769],
                [0.068, 0.774],
                [0.06, 0.775],
              ],
              cool,
              T.metal,
              40,
            );
            // Light ring and power mark share a texture with the front display.
            shell(
              [
                [0.068, 0.772],
                [0.066, 0.775],
                [0.001, 0.775],
              ],
              ink,
              T.display,
              48,
            );
            B(0, level, 0.18, 0.224, 0.126, 0.049, 0xc1c5be, T.metal, 0.019, 3);
            B(0, level, face - 0.0065, 0.218, 0.119, 0.012, ink, T.metal, 0.005, 3);
            patch(1, 1, width, height, ink, T.display, (u, v) => [
              [(u - 0.5) * width, level + (v - 0.5) * height, face],
              [0, 0, 1],
            ]);
            for (let i = -2; i <= 2; i++)
              B(
                i * 0.008,
                0.503,
                0.196,
                0.004,
                0.009 + (0.5 + 0.5 * Math.cos(i * 1.3)) * 0.014,
                0.003,
                0xb0b4ac,
                T.metal,
                0.001,
                1,
              );
          }),
        0.89,
      );
    }
    function climatePanel() {
      // The local positive Z points into the room. Keep wall controls out of
      // the top-down cutaway but include their real surface in the light bake.
      const { unit, dial } = M.cooling;
      const face = (x, y, z, w, h) =>
        patch(1, 1, w, h, white, T.display, (u, v) => [
          [x + (u - 0.5) * w, y + (v - 0.5) * h, z],
          [0, 0, 1],
        ]);
      part(
        1,
        () => {
          group(M.extent[0], unit.y, unit.z, pi / 2, () => {
            const { w, d, h } = unit;
            // Heat exchanger, curved cover, seam and the two return grilles.
            B(0, 0, 0.102, w - 0.017, h - 0.008, 0.212, 0xbabdb8, T.paint, 0.034);
            B(0, 0.039, d - 0.073, w, h - 0.079, 0.141, 0xf4f4f1, T.paint, 0.03);
            B(0, 0.038, d - 0.012, w - 0.019, h - 0.104, 0.025, 0xfafaf8, T.paint, 0.01);
            B(0, 0.14, d + 0.001, w - 0.075, 0.003, 0.001, 0xb1b6af, T.metal);
            B(0, -0.151, d - 0.055, w - 0.112, 0.084, 0.02, 0x31383b, T.metal, 0.009, 1);
            // Vertical dividers and pitched discharge vanes.
            for (let i = -6; i <= 6; i++) B(i * 0.078, -0.151, d - 0.032, 0.005, 0.069, 0.026, 0x979c97);
            for (const [y, z] of [
              [-0.146, d - 0.023],
              [-0.18, d - 0.035],
            ]) {
              group(0, y, z, 0, () => B(0, 0, 0, w - 0.137, 0.007, 0.066, 0xdfdfda, T.paint, 0.003, 1), 0, 0.33);
            }
            for (const dx of [-0.262, 0.262]) {
              B(dx, 0.193, 0.086, 0.465, 0.01, 0.084, 0x858886);
              for (const z of [0.062, 0.086, 0.11]) B(dx, 0.199, z, 0.46, 0.006, 0.011, 0xdadbd5);
            }
            // Charcoal inset and an emissive temperature readout.
            B(0.398, 0.033, d + 0.002, 0.174, 0.075, 0.01, 0x192b30, T.metal, 0.005, 1);
            face(0.398, 0.033, d + 0.0072, 0.154, 0.06);
            for (let i = 0; i < 4; i++)
              B(
                -0.444 + i * 0.009,
                0.031,
                d + 0.002,
                0.004,
                0.018 - Math.abs(1.5 - i) * 0.006,
                0.002,
                steel,
                T.metal,
              );
          });
          group(M.extent[0], dial.y, dial.z, pi / 2, () => {
            const { w, h, d } = dial;
            B(0, 0, 0.012, w - 0.016, h - 0.019, 0.026, 0x898e8c, T.paint, 0.008, 1);
            B(0, 0, d - 0.016, w, h, 0.032, 0xf6f4ed, T.paint, 0.013);
            B(0, 0, d - 0.001, w - 0.021, h - 0.027, 0.008, 0x202d32, T.metal, 0.004, 1);
            face(0, 0, d + 0.0033, 0.272, 0.153);
          });
        },
        0.81,
      );
    }
    function cycle() {
      group(0.421, 0.016, 3, pi, () => {
        for (const z of [-0.466, 0.458]) {
          B(0, 0.039, z, 0.543, 0.076, 0.099, coal, T.metal, 0.03);
          for (const x of [-0.244, 0.244]) B(x, 0.029, z, 0.077, 0.081, 0.118, 0x47494a, T.metal, 0.013);
        }
        const pipe = (a, b, r, c = coal) => rod([0, ...a], [0, ...b], r, c, T.metal, 14);
        pipe([0.085, -0.471], [0.085, 0.455], 0.046);
        pipe([0.084, -0.451], [0.548, 0.255], 0.048);
        pipe([0.115, 0.419], [0.946, -0.213], 0.039, blue);
        pipe([0.544, 0.255], [1.205, 0.422], 0.043, blue);
        pipe([0.665, -0.002], [0.987, -0.217], 0.046, steel);
        E(0, 1.02, -0.225, 0.152, 0.048, 0.181, coal, T.linen);
        E(0, 1.016, -0.121, 0.069, 0.041, 0.189, coal, T.linen);
        rod([-0.058, 0.397, 0.312], [0.058, 0.397, 0.312], 0.291, iron, T.metal, 40);
        for (const k of [-1, 1]) {
          group(
            0.061 * k,
            0.397,
            0.312,
            0,
            () => arc(0, 0, 0, 0.255, 0.255, 0.014, clay, T.metal, 0, pi * 2, 40),
            pi / 2,
          );
          rod([0.25 * k, 1.18, 0.339], [0.25 * k, 1.239, 0.569], 0.028, coal);
        }
        rod([-0.251, 1.177, 0.339], [0.251, 1.177, 0.339], 0.024, coal);
        group(
          0,
          1.237,
          0.403,
          pi,
          () => {
            B(0, 0, 0, 0.241, 0.159, 0.062, coal, T.metal, 0.021);
            B(0, 0.006, 0.032, 0.198, 0.117, 0.009, blue, T.display);
          },
          0,
          -0.54,
        );
      });
    }
    bedroom();
    bath();
    cycle();
    climatePanel();
    purifier();
    if (outside) balcony();
    return mesh.patches;
  }
  S.HomeRoom = Object.freeze({ build, curtains });
})(globalThis);
