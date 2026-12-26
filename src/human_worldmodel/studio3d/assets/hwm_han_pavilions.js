/* Nodeul Island. The angle follows the main volumes west of Hangang
 * Bridge. Existing footprints, offsets and authored façade components
 * are distinct from the announced redevelopment. */
(function (S) {
  'use strict';
  const H = S.HanGeo,
    { M, frame, pi, up, random, transform } = H;
  const { sign, bench, lamp } = S.HanSigns;
  const cream = 0xd9cbbb,
    copper = 0x98593c,
    black = 0x354347,
    slate = 0x728083;
  function operations(m, x, z, angle) {
    const f = frame(x, z, angle);
    const p = f.point;
    function box(u, v, y, w, h, d, c, mat = 0, roof = c, turn = 0) {
      m.box(p(u, v, y), w, h, d, c, mat, angle + turn, roof);
    }
    function slab(x0, z0, x1, z1, y, c, mat = M.walk) {
      m.quad(p(x0, z0, y), p(x1, z0, y), p(x1, z1, y), p(x0, z1, y), c, mat, up, x1 - x0, z1 - z0);
    }
    function text(x, z, y, id, w, rot = 0, c) {
      sign(m, p(x, z, y), angle + rot, id, w, c);
    }
    return { p, box, slab, text, coord: f.coord, angle };
  }
  function nodeul(m, extras, g, green) {
    const yaw = 0.444;
    const { p, box, slab, text, coord } = operations(m, -148, -146, yaw);
    const fine = operations(extras, -148, -146, yaw).box;
    const rand = random(9938);
    const y = g.ground;
    const pave = 0xcbbca1;
    // West ground level, pedestrian arcade and the low lawn border.
    slab(-55, -49, 48, 39, y + 0.048, pave);
    slab(-31, 39, 59, 53, y + 0.064, 0xada191, M.walk);
    slab(48, -41, 74, 39, y + 0.051, 0xbeb399);
    m.sheet(g.way(989393022), y + 0.082, 0x8da158, M.grass);
    for (const id of g.structures) {
      const i = id === 813097034 ? 0 : id === 813097036 ? 1 : 2;
      const from = i === 2 ? 12.26 : y;
      const cap = [18.81, 13.25, 19.04][i];
      const pts = g.way(id);
      m.block(
        pts,
        from,
        cap - from,
        [cream, 0x879ca5, 0xb8b5a4][i],
        i === 1 ? M.glass : M.brick,
        0xacae9d,
        M.roof,
      );
      m.walls(pts, cap - 0.47, 0.44, 0x98958b, M.steel);
    }
    // Deep-set hall, warm vertical metal screen and stepped public roofs.
    box(-10, -39, y + 0.2, 22.6, 15.95, 23.7, copper, M.steel, 0x697273);
    for (let side of [-1, 1]) {
      for (let j = 0; j < 34; j++) {
        const c = j % 4 === 2 ? 0x794937 : 0xb17553;
        box(-20.83 + j * 0.657, -39 + side * 11.99, y + 0.45, 0.224, 15.98, 0.39, c, M.steel);
      }
      for (let j = 0; j < 36; j++)
        box(
          -10 + side * 11.57,
          -50.7 + j * 0.67,
          y + 0.41,
          0.47,
          16,
          0.23,
          j % 2 ? 0x976247 : 0x754731,
          M.steel,
        );
    }
    box(-10, -26.58, 18.81, 21.94, 1.08, 0.56, 0x443b36, M.steel);
    box(-10, -38.5, 21.21, 23.17, 0.28, 24.62, 0xb8aaa2, M.steel);
    box(-9.9, -39, 21.43, 19.3, 0.21, 20.99, 0x686b63, M.roof);
    for (let x = -17; x < -3; x += 3.18) box(x, -39, 21.62, 2.42, 0.37, 17.3, 0x91938c, M.steel);
    box(-21.9, -39, 10.99, 0.52, 5.95, 20.98, black, M.steel);
    text(-22.21, -39, 14, 1, 17.8, pi * 0.5);
    // The western book garden and low storefront facing the yard.
    box(-41.7, -5, 5.22, 11.6, 6.3, 19.6, 0xa68264, M.brick, 0xbbada0);
    box(-47.61, -5, 5.45, 0.38, 3.7, 19.48, 0x66797e, M.glass);
    box(-47.94, -5, 9.6, 2.19, 0.34, 20.94, cream);
    text(-47.97, -5, 10.79, 2, 6.22, pi * 0.5);
    for (let j = -15; j <= 5; j += 2.5) box(-47.98, j, 5.4, 0.23, 4.33, 0.19, black, M.steel);
    for (let i = 0; i < 4; i++) box(-41.7, -11 + i * 4, 11.52, 8.04, 0.42, 1.48, 0x4e6471, M.steel, 0x384f55);
    // Office, exhibition spaces and the raised square above the gallery.
    box(24, -37, 18.81, 23, 2.12, 15.8, 0x837d72, M.steel, 0xbeb5a2);
    for (let j = 0; j < 7; j++) box(15 + j * 3, -37, 20.91, 2.4, 0.28, 13.8, 0x545f62, M.steel);
    box(69, 1, 5.29, 17.5, 9.25, 46, cream, M.brick, 0xbcb6a7);
    box(59.95, 4, 5.7, 0.87, 6.1, 36.8, 0x657781, M.glass);
    for (const j of [-1, 1]) {
      const x = 21;
      box(x, j === 1 ? 15 : -5, 5.32, 33, 6.8, 16.7, 0xa28164, M.brick, 0xbdac99);
      box(x, j === 1 ? 6.41 : 3.44, 5.57, 32.9, 4.5, 0.72, 0x789192, M.glass);
      for (let i = 0; i <= 10; i++)
        box(5 + i * 3.2, j === 1 ? 6.13 : 3.77, 5.31, 0.33, 5.3, 0.47, black, M.steel);
    }
    box(21, 5, 10.95, 34, 0.79, 6, 0xb9ac96);
    box(3, 5.1, 5.31, 2, 5.32, 18, 0xb4a898);
    box(15, 12, 12.22, 16, 0.19, 8.65, 0x8c9f63, M.grass);
    for (let i = 0; i < 3; i++) box(12 + 6.2 * i, 35, 13.31, 3.5, 0.96, 7.22, 0xadb1ae, M.steel);
    // Broad pedestrian steps, with a parallel accessible plaza path.
    for (let i = 0; i < 29; i++) {
      const h = 0.236 * (i + 1);
      box(43 + i * 0.577, 6, y + 0.083, 0.61, h, 26.46, i % 5 ? 0xc6ae8c : 0xbb976b, M.wood);
    }
    for (let i = 0; i < 6; i++) {
      const x = -35 + i * 11.6;
      m.rod(p(x, 53, 5.25), p(x, 53, 10), 0.13, 0x545e5a, M.steel, 7);
      lamp(m, p(x, -51, y), 3.68);
    }
    // West deck posts stop short of the central carriageway.
    for (const i of [-26, -7, 5, 17, 52, 65, 76, 140, 157]) {
      const z = i < 18 ? -13.8 : -24;
      const bottom = i >= 130 ? 12.24 : y;
      for (const dz of [-2, 2]) {
        m.rod(p(i, z + dz, bottom), p(i, z + dz, 19.08), 0.37, slate, M.steel, 10, 0.32);
      }
    }
    box(58, -24, 18.59, 33, 0.54, 11, 0xc0b29a, M.wood);
    text(57, -18.4, 18.65, 11, 5.48);
    box(148, -7, 12.32, 12.42, 5.87, 41.54, 0x946145, M.wood, 0x7f8274);
    for (let j = -26; j < 14.5; j += 0.87) box(154.95, j, 12.47, 0.55, 6.45, 0.21, 0x8c664f, M.steel);
    box(155.28, -6, 14.12, 0.4, 3.54, 15.5, black, M.steel);
    text(155.52, -6, 15.83, 3, 11.5, -pi * 0.5);
    // Large lettering faces the lawn. Paired benches, entrance bollards,
    // market canopies, shade planting, bus platforms and roof planters.
    box(-54, 11, y + 0.02, 0.61, 3.43, 17.9, 0x674938, M.wood);
    text(-54.4, 11, y + 1.82, 0, 12.97, pi * 0.5, 0xfff4db);
    for (let z = -16; z < 31; z += 6.42) {
      bench(extras, p(-52.5, z, y + 0.06), yaw + pi * 0.5, 3.45);
      if (z < 2 || z > 20) green.tree(p(-51.5, z, y + 0.04), 6 + rand() * 2, 0);
    }
    for (const v of [-38, -27])
      for (const u of [-51, -45, -39]) green.tree(p(u, v, y + 0.04), 4.93 + rand() * 1.48, 0);
    for (let j = 0; j < 14; j++) {
      const x = -89 + rand() * 20,
        z = -26 + rand() * 46;
      const [px, , pz] = p(x, z, y);
      if (!green.clear(px, pz, 2)) continue;
      if (rand() > 0.34) continue;
      const color = [0x9f5944, 0x576e6a, 0xeee1cc, 0x998d77][j % 4];
      fine(x, z, y + 0.076, 1.9, 0.05, 2.43, color, M.wood);
    }
    for (let i = 0; i < 9; i++) {
      const x = -20 + 7.9 * i;
      if (i < 3) {
        box(x, 31, y + 0.17, 5.9, 2.22, 6.36, 0x86785e, M.wood);
        box(x, 31, y + 2.41, 6.71, 0.39, 7.33, 0xe5d8bf);
      }
      if (i < 4) green.tree(p(x, 23, y + 0.15), 6.91 + rand() * 1.23, rand() < 0.5 ? 0 : 1);
      for (const v of [52, -55]) green.cover(p(x, v, y + 0.06), 0.87, 4, 3.2);
    }
    for (const [x, z] of [
      [-68, -34],
      [-64, 23],
      [-93, -8],
      [-83, 12],
      [-81, -23],
    ]) {
      if (x !== -93) green.tree(p(x, z, y), 5.2 + rand() * 1.6, 1);
    }
    // Piers and approach beds around the two bridge-side bus stops.
    for (const id of [946008036, 946008042]) {
      const t = g.byId.get(id);
      const c = t.points[id === 946008036 ? 11 : 6];
      const f = transform(c, yaw + 0.07);
      const s = id === 946008036 ? -1 : 1;
      m.box(f(s * 1.94, 0, 0), 1.2, 2.29, 7.97, 0x586e71, M.glass, yaw);
      m.box(f(s * 1.7, 2.4, 0), 2.57, 0.28, 9.44, 0x634f3d, M.steel, yaw);
      m.box(f(s * 1.7, 2.29, 0), 2.76, 0.16, 9.92, 0xddbf89, M.bulb, yaw);
    }
    green.avoid((x, z) => {
      const [u, v] = coord([x, z]);
      return u > -56 && u < 170 && v > -61 && v < 64;
    });
  }
  function draw(m, detail, g, green) {
    if (g.nodeul) nodeul(m, detail, g, green);
    S.HanSigns.furnish(m, detail, g, green);
  }
  S.HanPavilions = Object.freeze({ operations, draw });
})(globalThis.HWMStudio);
