/* Original local meshes for the traffic on the two bridges. +X is
 * forward, +Z is the right (platform) side. Dimensions are illustrative.
 * Pivot and door data live only on vertices that use those attributes. */
(function (S) {
  'use strict';
  const H = S.HanGeo;
  const { M, pi, tau, add, rgb, up, unit } = H;
  const ink = 0x162028,
    trim = 0x242a2e,
    chrome = 0xcbd2d2,
    mist = 0xb6c6cf,
    black = 0x10161a;
  const paint = M.autoPaint,
    glass = M.autoGlass,
    white = 0xffffff;
  const spec = {
    car: { half: 1.39, r: 0.333, width: 1.845, length: 4.617 },
    suv: { half: 1.432, r: 0.366, width: 1.918, length: 4.741 },
    bus: { half: 3.024, r: 0.476, width: 2.454, length: 10.867 },
  };
  const encode = (m, first, id, x, y) => ({ m, first, end: m.count(), id, x, y });
  function apply(mesh, edits, m) {
    const v = mesh.vertices;
    for (const a of edits)
      if (a.m === m)
        for (let i = a.first * 12; i < a.end * 12; i += 12) {
          const material = v[i + 9];
          v[i + 9] = a.id;
          if (a.id === M.destination) continue;
          v[i + 10] = a.x;
          v[i + 11] = a.y ?? material;
        }
    return mesh;
  }
  // Rounded shoulders, tyre bead, recessed rims, spokes and hubs all
  // rotate as one piece about the local axle, also when the bus slows.
  function wheels(m, info, far, edits, bus) {
    const { half, r, width } = info;
    const n = far ? 8 : bus ? 28 : 24;
    for (const side of [-1, 1])
      for (const x of [-half, half]) {
        const start = m.count(),
          z = side * (width * 0.5 - 0.009);
        const p = (a, u, v) => [x + r * u * Math.cos(a), r + r * u * Math.sin(a), z + r * v * side];
        const normal = (a, u, v) => unit([u * Math.cos(a), u * Math.sin(a), v * side]);
        const band = (u, v, b, h, c, f, g) => {
          let prev, prev2;
          for (let i = 0; i <= n; i++) {
            const a = (tau * i) / n;
            const k = m.vertex(p(a, u, v), normal(a, ...f), rgb(c), M.stone);
            const l = m.vertex(p(a, b, h), normal(a, ...g), rgb(c), M.stone);
            if (i) {
              m.tri(prev, prev2, k);
              m.tri(k, prev2, l);
            }
            prev = k;
            prev2 = l;
          }
        };
        const cylinder = (a, b, amount, c, k = n) =>
          m.rod(p(0, 0, a), p(0, 0, b), r * amount, c, M.steel, k, r * amount, true);
        if (far) {
          cylinder(-0.56, 0, 1, 0x1e1e23);
          cylinder(0, 0.015, 0.59, 0x989896);
        } else {
          const wall = 0x212326;
          band(1, -0.61, 1, -0.092, 0x1c1c1e, [1, 0], [1, 0.09]);
          band(1, -0.092, 0.928, -0.017, 0x28282b, [1, 0.1], [0.18, 1]);
          band(0.928, -0.017, 0.692, 0.002, wall, [0.18, 1], [-0.13, 1]);
          band(0.692, 0.002, 0.63, -0.014, 0x29292d, [-0.13, 1], [-0.4, 1]);
          band(0.63, -0.014, 0.6, 0.011, chrome, [0, 1], [0, 1]);
          band(0.6, 0.011, 0.55, -0.008, mist, [0, 1], [-1, 0]);
          band(0.55, -0.008, 0.55, -0.099, 0x84888c, [-1, 0], [-1, 0]);
          cylinder(-0.61, -0.096, 0.589, 0x434343);
          cylinder(-0.092, 0.018, 0.226, 0x9b9c9d, 14);
          cylinder(0.018, 0.036, 0.123, chrome, 12);
          const count = bus ? 10 : 5;
          for (let i = 0; i < count; i++) {
            const angle = (tau * i) / count;
            for (const k of bus ? [0] : [-1, 1]) {
              const a = angle + k * 0.083;
              m.beam(
                p(a, 0.158, 0.006),
                p(angle + k * 0.226, 0.571, -0.026),
                r * (bus ? 0.118 : 0.101),
                r * 0.082,
                chrome,
                M.steel,
                false,
              );
            }
          }
        }
        edits.push(encode(m, start, M.wheel, x, r));
      }
  }
  // Mesh the cut-out instead of painting a wheel disc on a solid panel.
  function outline(m, side, info, far, body, bottom, top, outer) {
    const { r, half } = info;
    const radius = r + 0.056,
      steps = far ? 4 : 12,
      w = info.width * 0.5;
    for (const x of [-half, half]) {
      const a = x - radius,
        b = x + radius;
      const p = (x, y, z) => [x, y, side * z];
      for (let i = 0; i < steps; i++) {
        const arc = (j, k = 0, z = 0) => {
          const t = (Math.PI * j) / steps;
          return p(x - (radius + k) * Math.cos(t), r + (radius + k) * Math.sin(t), w + z);
        };
        const l = arc(i),
          h = arc(i + 1);
        const n = [0, 0, side];
        m.quad(l, h, p(h[0], top, w), p(l[0], top, w), white, body, n);
        m.quad(l, arc(i, 0, -0.266), arc(i + 1, 0, -0.266), h, black, M.stone);
        if (!far)
          m.quad(
            arc(i, 0, 0.004),
            arc(i + 1, 0, 0.004),
            arc(i + 1, 0.028, 0.004),
            arc(i, 0.028, 0.004),
            outer,
            M.steel,
            n,
          );
      }
      for (const [q, s] of [
        [a, -1],
        [b, 1],
      ]) {
        m.quad(p(q, r, w), p(q, bottom, w), p(q, bottom, w - 0.259), p(q, r, w - 0.259), trim, M.stone);
        if (!far)
          m.box([q + 0.014 * s, bottom, side * (w + 0.003)], 0.029, r - bottom, 0.009, outer, M.steel);
      }
    }
  }

  // Reuse the seated visitor proportions. The local pose is rigid in
  // bus space, so hands on the wheel must not receive crowd animation.
  function occupant(m, pose, offset, color) {
    const { vertices: v, indices } = S.HanVisitors.body(pose);
    const start = m.count(),
      coat = rgb(color);
    for (let i = 0; i < v.length; i += 12) {
      const p = add(offset, [v[i], v[i + 1], v[i + 2]]);
      const dyed = v[i + 9] === M.jersey;
      m.vertex(
        p,
        [v[i + 3], v[i + 4], v[i + 5]],
        dyed ? coat : [v[i + 6], v[i + 7], v[i + 8]],
        M.person,
        0,
        v[i + 11],
      );
    }
    for (let i = 0; i < indices.length; i += 3)
      m.tri(start + indices[i], start + indices[i + 1], start + indices[i + 2]);
  }

  // Sew longitudinal stations with normals taken across both neighbours.
  // Section points are ordered from the right skirt up over the roof.
  function shell(m, rings, side, c, material) {
    let last;
    const d = H.sub;
    for (const [i, ring] of rings.entries()) {
      const ids = [];
      for (let j = 0; j < ring.length; j++) {
        const along = d((rings[i + 1] || ring)[j], (rings[i - 1] || ring)[j]);
        const around = d(ring[j + 1] || ring[j], ring[j - 1] || ring[j]);
        const n = unit(H.cross(along, around)).map((x) => x * side);
        ids.push(m.vertex(ring[j], n, rgb(c), material));
        if (i && j) {
          m.tri(last[j - 1], ids[j - 1], ids[j]);
          m.tri(last[j - 1], ids[j], last[j]);
        }
      }
      last = ids;
    }
  }
  function car(m, info, far, parked, suv) {
    const { box, beam } = m,
      { length, width, r, half } = info;
    const l = length * 0.5,
      w = width * 0.5,
      cut = r + 0.056;
    const base = suv ? 0.222 : 0.174,
      shoulder = suv ? 0.967 : 0.878,
      arch = suv ? 0.863 : 0.795;
    const roof = suv ? 1.706 : 1.467;
    const sill = suv ? 0x252527 : 0x55575a;
    box([0, base - 0.028, 0], length - 0.26, 0.154, width - 0.611, 0x1d1e22);
    const chest = suv ? 0.931 : 0.844;
    for (const s of [-1, 1]) {
      const p = (x, y, z = w) => [x, y, z * s],
        n = [0, 0, s];
      const side = (a, b, za = w, zb = w) => {
        const row = (x, z) => [p(x, base, z - 0.007), p(x, chest * 0.55, z - 0.018), p(x, arch, z)];
        shell(m, [row(a, za), row(b, zb)], s, white, paint);
        beam(p(a, base + 0.015, za - 0.015), p(b, base + 0.015, zb - 0.015), 0.048, 0.073, sill, M.steel);
      };
      const back = -half - cut,
        nose = half + cut;
      side(-half + cut, half - cut);
      side(-l, back, w - 0.164, w);
      side(nose, l, w, w - 0.178);
      outline(m, s, info, far, paint, base, arch, sill);
      const belt = [
        [-l, w - 0.164, 0.927],
        [-l + 0.1, w - 0.1, 1.013],
        [back, w, 1.057],
        [-0.62, w, 1.025],
        [0.68, w, 0.998],
        [nose, w, 0.967],
        [l - 0.12, w - 0.102, 0.939],
        [l, w - 0.178, 0.919],
      ];
      const shoulderSkin = belt.map(([x, z, k]) => [
        p(x, arch, z),
        p(x, shoulder * k - 0.023, z + 0.002),
        p(x, shoulder * k + 0.017, z - 0.079),
        p(x, shoulder * k + 0.033, 0),
      ]);
      shell(m, shoulderSkin, s, white, paint);
      const rear = suv ? -2.127 : -1.859,
        front = 1.49;
      const rearTop = suv ? -1.737 : -0.932,
        frontTop = suv ? 0.543 : 0.461;
      const bottom = (x) => p(x, shoulder + 0.021 - 0.022 * x, w - 0.076);
      const u = bottom(rear),
        v = bottom(front);
      const U = p(rearTop, roof - 0.065, w - 0.245),
        V = p(frontTop, roof - 0.072, w - 0.245);
      m.quad(u, v, V, U, 0x16242f, glass, unit([0, 0.353, s]));
      const edge = (a, b, thick, color, mat) => beam(a, b, thick, thick, color, mat, false);
      const at = S.HanParks.mix;
      for (const [a, b, sign] of [
        [u, U, -1],
        [v, V, 1],
      ]) {
        edge(a, b, sign < 0 ? 0.137 : 0.079, white, paint);
        const mid = (q, y) => [q[0] + sign * 0.083, q[1] + y, 0];
        m.quad(a, b, mid(b, 0.059), mid(a, 0.047), ink, glass, unit([sign, 0.95, 0]));
        if (!far) {
          edge(a, b, 0.049, ink, M.steel);
          edge(b, mid(b, 0.059), 0.051, black, M.steel);
          edge(a, mid(a, 0.047), 0.041, black, M.steel);
        }
      }
      const edge1 = at(u, v, 0.464),
        edge2 = at(U, V, 0.462);
      edge(edge1, edge2, 0.11, black, M.steel);
      edge(u, v, 0.031, chrome, M.steel);
      edge(U, V, 0.056, white, paint);
      shell(
        m,
        [U, at(U, V, 0.4), V].map(([x, y, z], i) => {
          const q = i === 1 ? 0.049 : 0;
          return [
            [x, y + q, z],
            [x, y + 0.047 + q, 0.67 * z],
            [x, y + 0.059 + q, 0],
          ];
        }),
        s,
        white,
        paint,
      );
      if (!far) {
        if (suv) {
          edge(at(u, v, 0.162), at(U, V, 0.11), 0.077, black, M.steel);
          edge(p(-1.638, roof, 0.532), p(0.383, roof, 0.532), 0.038, chrome, M.steel);
        }
        edge(
          p(edge1[0], base + 0.073, w - 0.009),
          p(edge1[0], shoulder - 0.029, w + 0.012),
          0.012,
          0x424544,
          M.steel,
        );
        for (const x of [-0.875, 0.021]) {
          box(p(x, arch - 0.045, w + 0.009), 0.186, 0.035, 0.038, chrome, M.steel);
          box(p(x, arch - 0.049, w), 0.208, 0.015, 0.022, trim, M.steel);
        }
        edge(
          p(0.91, shoulder + 0.037, w - 0.063),
          p(0.93, shoulder + 0.136, w + 0.068),
          0.059,
          trim,
          M.steel,
        );
        box(p(0.938, shoulder + 0.105, w + 0.095), 0.154, 0.117, 0.165, white, paint, 0.14 * s, white, true);
        box(p(0.85, shoulder + 0.12, w + 0.101), 0.022, 0.082, 0.149, mist, glass, 0.14 * s);
        box(p(1.012, shoulder + 0.117, w + 0.094), 0.023, 0.019, 0.166, chrome, M.headlamp, 0.14 * s);
        const link = (end, a, b, height, c, mat) =>
          beam(p(end * l, a, w - 0.34), p(end * (l - 0.144), b, w - 0.041), 0.067, height, c, mat);
        link(1, arch - 0.157, arch - 0.056, 0.139, ink, glass);
        link(1, arch - 0.093, arch + 0.005, 0.036, 0xe8f4ff, parked ? M.steel : M.headlamp);
        link(-1, arch - 0.158, arch - 0.093, 0.112, 0xce2618, parked ? M.steel : M.rearLight);
      }
    }
    for (const s of [-1, 1]) {
      const front = s > 0,
        x = s * l,
        y = arch - 0.17;
      box(
        [x - 0.01 * s, base + 0.009, 0],
        0.024,
        shoulder * 0.92 - base,
        width - (front ? 0.356 : 0.328),
        white,
        paint,
      );
      box([x + s * 0.007, base + 0.006, 0], 0.041, 0.105, width - 0.355, trim, M.steel);
      box([x + s * 0.016, base + 0.097, 0], 0.033, 0.207, front ? 0.94 : 0.536, front ? ink : trim, M.steel);
      if (!far && front)
        for (let j = 0; j < 4; j++)
          box([x + s * 0.036, base + 0.148 + j * 0.04, 0], 0.017, 0.013, 0.866, 0x717876, M.steel);
      if (!far) {
        box([x + s * 0.032, y + 0.032, 0], 0.061, 0.071, 0.151, chrome, M.steel);
        box([x + s * 0.055, base + 0.146, 0], 0.017, 0.118, 0.48, 0xeaece5, M.steel);
        if (!front) {
          box([x + s * 0.016, y - 0.014, 0], 0.04, 0.053, 1.19, 0xa41e14, M.steel);
          box([x + s * 0.024, y + 0.027, 0], 0.04, 0.016, 1.19, 0xda2614, parked ? M.steel : M.rearLight);
        }
      }
      for (const k of [-1, 1]) {
        const lamp = parked ? M.steel : front ? M.headlamp : M.rearLight;
        box([x + s * 0.013, y, k * 0.575], 0.039, 0.107, 0.32, front ? trim : 0xc92e1c, front ? glass : lamp);
        box([x + s * 0.036, y + 0.073, k * 0.574], 0.019, 0.036, 0.337, front ? 0xe8f4ff : 0xe82e24, lamp);
        if (!far && front)
          for (const u of [0.482, 0.56, 0.646])
            box([x + s * 0.038, y + 0.008, k * u], 0.026, 0.044, 0.057, 0xdee9f8, lamp);
      }
    }
  }

  function bus(m, panes, info, far, edits, nodeul) {
    const { width, length, half, r } = info,
      { box, beam, rod } = m;
    const w = width * 0.5,
      l = length * 0.5,
      cut = r + 0.056,
      lip = half + cut;
    const base = 0.293,
      belt = 1.181,
      edge = 1.061,
      top = 2.674,
      roof = 2.938;
    const strip = 0xe6eee3,
      amber = 0xf8bd4a,
      pipe = 0xe3a43e;
    const doors = [
      [-1.133, 0.111],
      [3.62, 4.724],
    ];
    function text(p, yaw, id, dx, dy) {
      const start = m.count();
      S.HanSigns.sign(m, p, yaw, id, dx, amber, dy);
      edits.push(encode(m, start, M.destination));
    }
    // Hollow low-floor cabin. The vestibules continue across the
    // sill into the aisle, with actual space behind the paired leaves.
    box([0, 0.199, 0], length - 0.34, 0.132, width - 0.611, trim, M.steel);
    box([0, 0.29, 0], length - 0.254, 0.119, width - 0.193, 0x65675f, M.steel, 0, 0x716f68, true);
    box([0, top, 0], length - 0.12, roof - top, width - 0.107, strip, M.steel, 0, 0xbacbc8, true);
    box([-0.255, roof, 0], 5.442, 0.245, 1.866, 0xd3d8d4, M.steel);
    box([-0.106, roof + 0.245, 0], 3.041, 0.06, 1.532, 0xbbc6c4, M.steel);
    for (const s of [-1, 1]) {
      const z = s * w,
        p = (x, y, d = 0) => [x, y, z + d * s],
        n = [0, 0, s];
      for (const x of [-half, half]) {
        box(p(x, 0.38, -0.317), 1.22, 0.612, 0.264, 0x41413c, M.steel);
      }
      const flank = (a, b) => box(p((a + b) * 0.5, base, -0.04), b - a, edge - base, 0.08, white, paint);
      const glaze = (a, b) => {
        if (far) m.quad(p(a, belt), p(b, belt), p(b, top), p(a, top), ink, glass, n);
        else panes.quad(p(a, belt), p(b, belt), p(b, top), p(a, top), 0x327272, M.pane, n);
      };
      const side = (a, b) => {
        box(p((a + b) / 2, edge, -0.027), b - a, 0.122, 0.067, trim, M.steel);
        box(p((a + b) / 2, 0.883, 0.01), b - a, 0.148, 0.034, strip, M.steel);
        const count = Math.ceil((b - a) / 1.788);
        for (let j = 0; j < count; j++) {
          const c = a + (j * (b - a)) / count,
            d = c + (b - a) / count;
          glaze(c, d);
          box(p(c, belt, -0.02), 0.082, top - belt, 0.076, black, M.steel);
          if (!far) {
            box(p((c + d) * 0.5, 2.304, -0.008), d - c, 0.038, 0.059, trim, M.steel);
            box(p((c + d) * 0.5, 0.36, 0.002), d - c, 0.043, 0.027, 0x44494a, M.steel);
            box(p(c, 0.57, 0.012), 0.112, 0.044, 0.04, amber, M.beacon);
          }
        }
        box(p(b, belt, -0.022), 0.081, top - belt, 0.076, black, M.steel);
      };
      outline(m, s, info, far, paint, base, edge, trim);
      flank(-l + 0.146, -lip);
      box(p(0, top - 0.068, -0.034), length - 0.284, 0.093, 0.081, black, M.steel);
      box(p(0, top + 0.025, -0.034), length - 0.26, 0.13, 0.08, white, paint);
      m.quad(
        p(-l + 0.134, top + 0.15),
        p(l - 0.134, top + 0.15),
        p(l - 0.134, roof, -0.127),
        p(-l + 0.134, roof, -0.127),
        strip,
        M.steel,
        unit([0, 1, s]),
      );
      if (s === 1) {
        flank(-half + cut, doors[0][0]);
        flank(doors[0][1], half - cut);
        flank(lip, doors[1][0]);
        flank(doors[1][1], l - 0.149);
        side(-l + 0.146, doors[0][0]);
        side(doors[0][1], doors[1][0]);
        side(doors[1][1], l - 0.145);
      } else {
        flank(-half + cut, half - cut);
        flank(lip, l - 0.146);
        side(-l + 0.146, l - 0.146);
      }
      if (!far) {
        for (let j = 0; j < 7; j++)
          box(p(-4.434, 0.469 + 0.047 * j, 0.013), 1.15, 0.022, 0.036, 0x303c3e, M.steel);
        const mid = s > 0 ? 1.114 : 0;
        box(p(mid, 2.209, 0.01), 1.799, 0.362, 0.044, black, M.steel);
        text(p(mid, 2.393, 0.043), s === 1 ? 0 : pi, nodeul ? 0 : 9, 1.455, 0.302);
        S.HanSigns.sign(m, p(1.26, 0.745, 0.058), s === 1 ? 0 : pi, nodeul ? 8 : 4, 1.33, white, 0.278);
        for (let i = -8; i <= 8; i++)
          box(p(i * 0.282, roof + 0.135, -0.289), 0.124, 0.086, 0.02, 0x84908b, M.steel);
      }
    }

    for (const [a, b] of doors) {
      const size = (b - a) * 0.5;
      box([(a + b) / 2, 0.273, w - 0.204], b - a, 0.11, 0.423, 0xe6b14a, M.steel);
      for (const s of [-1, 1]) {
        const x = s < 0 ? a : b,
          c = x - size * 0.5 * s;
        const leaf = (y, dx, h, d, col, material = M.steel, offset = 0) =>
          box([c, y, w + 0.038 + offset], dx, h, d, col, material);
        if (!far) {
          rod([x, 0.406, w - 0.21], [x, 2.651, w - 0.21], 0.027, pipe, M.steel, 8);
          box([x, 1.014, w - 0.188], 0.125, 0.187, 0.096, ink, M.steel);
          box([x, 1.087, w - 0.126], 0.092, 0.078, 0.034, 0x7fd1bd, M.beacon);
        }
        const start = m.count();
        leaf(0.369, size, 0.248, 0.051, ink);
        leaf(1.387, size, 0.114, 0.051, black);
        leaf(2.448, size, 0.213, 0.051, black);
        for (const u of [-1, 1])
          box([c + u * (size - 0.047) * 0.5, 0.383, w + 0.038], 0.053, 2.23, 0.061, black, M.steel);
        if (!far) {
          leaf(0.741, size - 0.042, 0.035, 0.031, amber, M.steel, 0.024);
          leaf(1.406, size * 0.5, 0.074, 0.037, 0xdfdfc9, M.steel, 0.029);
        }
        for (const [y, h] of [
          [0.61, 0.79],
          [1.488, 0.973],
        ]) {
          if (far) leaf(y, size - 0.03, h, 0.03, ink, glass);
          else {
            const first = panes.count(),
              d = size * 0.49,
              z = w + 0.04;
            panes.quad(
              [c - d, y, z],
              [c + d, y, z],
              [c + d, y + h, z],
              [c - d, y + h, z],
              0x4c7274,
              M.pane,
              [0, 0, 1],
            );
            edits.push(encode(panes, first, M.door, s * size * 0.956));
          }
        }
        edits.push(encode(m, start, M.door, s * size * 0.956));
      }
    }
    for (const s of [-1, 1]) {
      const front = s > 0,
        p = (z, y, k = 0) => [s * (l + k), y, z];
      const x = s * l;
      box(p(0, base, -0.061), 0.121, belt - base, width - 0.291, white, paint);
      box(p(0, base, -0.049), 0.143, 0.108, width - 0.303, 0x33393d, M.steel);
      box(p(0, 2.44, -0.092), 0.152, 0.431, width - 0.237, trim, M.steel);
      box(p(0, 2.858, -0.136), 0.179, 0.071, width - 0.318, strip, M.steel);
      const screen = far ? m : panes;
      const a = w - 0.14;
      screen.quad(
        p(-a, belt, -0.016),
        p(a, belt, -0.016),
        p(a, 2.491, -0.069),
        p(-a, 2.491, -0.069),
        0x23566b,
        far ? glass : M.pane,
        unit([s, 0.04, 0]),
      );
      for (const k of [-1, 1]) {
        const lamp = front ? M.headlamp : M.rearLight;
        const q = p(k * a, base),
          u = p(k * w, base, -0.154);
        m.quad(
          add(q, up, 0.79),
          add(u, up, 0.79),
          add(u, up, 2.53),
          add(q, up, 2.53),
          ink,
          M.steel,
          unit([s, 0, k]),
        );
        m.quad(q, u, add(u, up, 0.79), add(q, up, 0.79), white, paint, unit([s, 0, k]));
        box(p(0.825 * k, 0.525, 0.006), 0.031, 0.306, 0.323, ink, M.steel);
        box(p(0.825 * k, 0.69, 0.027), 0.032, 0.084, 0.301, front ? 0xe3f1ff : 0xf83618, lamp);
        box(p(0.825 * k, 0.559, 0.024), 0.03, 0.065, 0.301, front ? chrome : amber, front ? glass : M.beacon);
        if (!far && front) {
          beam(p(k * 1.137, 2.646, -0.322), p(k * 1.444, 2.605, 0.104), 0.067, 0.073, black, M.steel);
          beam(p(k * 1.444, 2.605, 0.104), p(k * 1.444, 2.211, 0.13), 0.043, 0.064, black, M.steel);
          box(p(k * 1.444, 1.898, 0.104), 0.112, 0.38, 0.241, trim, M.steel, -k * 0.257);
          box(p(k * 1.444, 1.932, 0.038), 0.017, 0.316, 0.178, 0x33546b, glass, -k * 0.257);
          beam(p(k * 0.3, 1.175, 0.029), p(k * 0.618, 1.578, 0.041), 0.033, 0.023, black);
          beam(p(k * 0.2, 1.376, 0.041), p(k * 0.942, 1.621, 0.042), 0.027, 0.019, black);
        }
      }
      if (!far) {
        text(p(0, 2.653, 0.01), (-s * pi) / 2, nodeul ? 0 : 9, 1.641, 0.329);
        box(p(0, 0.485, 0.021), 0.043, 0.154, 0.47, 0xf5c649, M.steel);
        box(p(0, 0.851, 0.014), 0.044, 0.131, 1.254, trim, M.steel);
        for (let i = 0; i < 3; i++) box(p(0, 0.872 + i * 0.042, 0.046), 0.025, 0.011, 1.227, chrome, M.steel);
      }
    }

    if (far) return;
    for (const s of [-1, 1]) {
      for (let j = 0; j < 10; j++) {
        const x = -4.872 + 0.867 * j;
        if (s === 1 && x > -0.22 - 1.24 && x < 0.54) continue;
        const y = Math.abs(Math.abs(x) - half) < 0.753 ? 1.138 : 0.824;
        const c = j % 3 === 0 ? 0x476c8a : 0x46666b;
        box([x, y - 0.352, s * 0.796], 0.123, 0.369, 0.071, trim, M.steel);
        box([x, y, s * 0.796], 0.438, 0.11, 0.594, c, M.steel);
        box([x - 0.222, y + 0.076, s * 0.796], 0.077, 0.589, 0.593, c, M.steel);
        box([x - 0.222, y + 0.645, s * 0.796], 0.082, 0.059, 0.614, 0xc3c9bb, M.steel);
        if (j % 2 === 0) {
          rod([x - 0.231, 0.387, s * 0.46], [x - 0.231, top, s * 0.46], 0.023, pipe, M.steel, 6);
          beam([x, 2.365, s * 0.45], [x, 2.193, s * 0.45], 0.021, 0.027, ink, M.steel, false);
          for (const a of [-1, 1])
            beam([x, 2.198, s * 0.45], [x + 0.078 * a, 2.088, s * 0.45], 0.025, 0.027, pipe);
          beam([x - 0.078, 2.088, s * 0.45], [x + 0.078, 2.088, s * 0.45], 0.026, 0.025, pipe);
        }
      }
      rod([-4.828, 2.365, s * 0.45], [4.497, 2.365, s * 0.45], 0.026, pipe, M.steel, 6);
      box([-0.23, 2.638, s * 0.731], 8.962, 0.046, 0.147, 0xfdf6da, M.beacon, 0, white, true);
    }
    box([4.933, 0.41, -0.551], 0.709, 0.783, 1.179, trim, M.steel);
    box([4.007, 1.054, -0.691], 0.533, 0.121, 0.594, trim, M.steel);
    box([3.757, 1.153, -0.691], 0.121, 0.742, 0.578, ink, M.steel);
    occupant(m, 'seat-driver', [4.032, 1.164, -0.69], 0x6188aa);
    occupant(m, 'seat-bench1', [1.999, 0.925, 0.797], 0x925946);
    occupant(m, 'seat-bench0', [-0.577, 0.925, -0.797], 0xd49c3d);
    occupant(m, 'seat-bench3', [-4.898, 0.925, 0.797], 0xa1ad8f);
    box([4.131, 0.409, -0.644], 1.016, 0.317, 1.125, 0x505355, M.steel);
    const hub = [4.591, 1.558, -0.69];
    const rim = (a) => [
      4.591 + 0.149 * Math.cos(a),
      1.558 + 0.095 * Math.cos(a),
      -0.69 + 0.183 * Math.sin(a),
    ];
    rod([4.816, 1.118, -0.69], hub, 0.042, ink);
    for (let j = 0; j < 16; j++) {
      rod(rim((tau * j) / 16), rim((tau * (j + 1)) / 16), 0.016, ink, M.steel, 5);
      if (j % 4 === 0) rod(rim((tau * j) / 16), hub, 0.013, trim, M.steel, 5);
    }
  }
  function shade(m, { width, length, half }) {
    const spot = (x, z, w, l, intensity) => {
      const p = (s, u) => [x + u * l, 0.018, z + w * s];
      m.quad(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), [intensity, 0, 0], M.contact, up, 1, 1);
    };
    for (const s of [-1, 1]) {
      spot(s * 0.23 * length, 0, width * 0.767, length * 0.487, 0.811);
      for (const j of [-1, 1]) spot(s * half, j * (width * 0.5 - 0.094), 0.334, 0.532, 0.89);
    }
  }
  function build(kind, nodeul, far = false) {
    const m = H.writer(),
      panes = H.writer(),
      edits = [];
    const info = spec[kind] || spec.car;
    const isBus = kind === 'bus';
    if (isBus) bus(m, panes, info, far, edits, nodeul);
    else car(m, info, far, kind === 'parked', kind === 'suv');
    if (!far) shade(panes, info);
    wheels(m, info, far, edits, isBus);
    return {
      body: apply(m.finish(), edits, m),
      glass: panes.count() ? apply(panes.finish(), edits, panes) : null,
    };
  }
  S.HanVehicles = Object.freeze({ spec, build });
})(globalThis.HWMStudio);
