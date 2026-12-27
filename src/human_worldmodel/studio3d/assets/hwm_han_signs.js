/* Hand-built street furniture and bilingual signs. Labels are set with
 * the local system fonts, shared by the gate, halls and trail markers. */
(function (S) {
  'use strict';
  const { M, add, up, along, transform, ribbon, random } = S.HanGeo;
  const signs = [
    ['노들섬', 'NODEUL ISLAND'],
    ['라이브하우스', 'LIVE HOUSE'],
    ['노들서가', 'NODEUL BOOKSTORE'],
    ['다목적홀 숲', 'FOREST HALL'],
    ['선유도공원', 'Seonyudo Park'],
    ['선유도 이야기관', 'STORY HALL'],
    ['선유교', 'SEONYUGYO'],
    ['선유정', 'SEONYUJEONG'],
    ['한강대교', 'HANGANG BRIDGE'],
    ['양화대교', 'YANGHWA BRIDGE'],
    ['노들섬 둘레길', 'RIVER WALK'],
    ['노들스퀘어', 'NODEUL SQUARE'],
    ['시간의 정원', 'GARDEN OF TIME'],
    ['녹색기둥의 정원', 'GREEN COLONNADE'],
    ['수생식물원', 'AQUATIC GARDEN'],
    ['수질정화원', 'PURIFICATION GARDEN'],
    ['양화한강공원', 'YANGHWA HANGANG PARK'],
    ['양화선착장', 'YANGHWA PIER'],
    ['전망카페', 'RIVER VIEW CAFÉ'],
    ['공원 매점', 'PARK STORE'],
    ['승강기', 'ELEVATOR'],
    ['한강 수변길', 'RIVER WALK'],
    ['노들나루공원', 'NODEULNARU PARK'],
    ['9   노들역   2', '918   NODEUL   ·   EXIT 2'],
    ['용양봉저정', 'YONGYANGBONGJEOJEONG'],
    ['인조잔디구장', 'FOOTBALL FIELD'],
    ['음수대', 'DRINKING FOUNTAIN'],
    ['한강 가는 길', 'TO THE HAN RIVER'],
    ['스카이 스위트', 'SKY SUITE'],
    ['티하우스 · 동편', 'TEA HOUSE · EAST'],
    ['커피하우스 · 서편', 'COFFEE HOUSE · WEST'],
    ['양화대교전망카페', 'YANGHWA BRIDGE CAFÉ'],
    ['노들섬', '03340  ·  NODEUL ISLAND'],
    ['노들섬', '03341  ·  NODEUL ISLAND'],
    ['한강대교스카이스위트', '03338   ·   SKY SUITE'],
    ['한강대교스카이스위트', '03339   ·   SKY SUITE'],
    ['어반플랜트', 'URBAN PLANT    ·    HANGANG'],
    ['이촌한강공원', 'ICHON HANGANG PARK'],
    ['한강대교', null],
    ['양화대교', 'YANGHWA BRIDGE'],
  ];
  const rows = Math.ceil(signs.length / 2);
  let cached;
  function atlas() {
    if (cached) return cached;
    const el = document.createElement('canvas');
    el.width = 2048;
    el.height = 2048;
    const c = el.getContext('2d');
    c.scale(1, 8 / rows);
    c.fillStyle = 'white';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let i = 0; i < signs.length; i++) {
      const x = (i % 2) * 1024 + 512,
        y = Math.floor(i / 2) * 256;
      const [ko, en] = signs[i];
      if (!en) {
        // Use the long dimension of the texture cell for vertical lettering.
        c.save();
        c.translate(x, y + 128);
        c.rotate(-Math.PI / 2);
        c.font = '700 185px "Noto Serif CJK KR", serif';
        for (let j = 0; j < ko.length; j++) c.fillText(ko[j], 0, 231 * (j - (ko.length - 1) * 0.5), 210);
        c.restore();
        continue;
      }
      c.font = '700 132px "Noto Sans CJK KR", sans-serif';
      c.fillText(ko, x, y + 88, 917);
      c.font = '600 55px sans-serif';
      c.fillText(en, x, y + 202, 909);
    }
    cached = el;
    return el;
  }
  function sign(m, p, yaw, id, width, c = 0xf4eddc, height = width * 0.25) {
    const f = transform(p, yaw),
      x = width / 2,
      y = height / 2;
    const a = f(-x, y, 0),
      b = f(x, y, 0),
      q = f(x, -y, 0),
      r = f(-x, -y, 0);
    const u = (id % 2) * 0.5,
      v = Math.floor(id / 2) / rows;
    m.quad(
      ...(signs[id][1] ? [a, b, q, r] : [b, q, r, a]),
      c,
      M.sign,
      [-Math.sin(yaw), 0, Math.cos(yaw)],
      0.499,
      1 / rows - 0.001,
      u + 0.0005,
      v + 0.0005,
    );
  }
  function bench(m, p, yaw, width = 1.94, back = true) {
    const f = transform(p, yaw),
      steel = 0x424c4c,
      oak = 0x975732;
    for (let j = 0; j < 4; j++) m.box(f(0, 0.41, (j - 1.5) * 0.129), width, 0.064, 0.112, oak, M.wood, yaw);
    if (back)
      for (let j = 0; j < 3; j++)
        m.box(f(0, 0.53 + j * 0.118, -0.247 - j * 0.017), width, 0.101, 0.066, 0xac6b41, M.wood, yaw);
    for (const a of [-1, 1]) {
      const x = (width / 2 - 0.19) * a;
      for (const j of [-1, 1]) m.box(f(x, -0.032, j * 0.178), 0.077, 0.448, 0.078, steel, M.steel, yaw);
      m.box(f(x, 0.325, 0), 0.104, 0.081, 0.55, steel, M.steel, yaw);
      if (back) m.beam(f(x, 0.36, -0.246), f(x, 0.89, -0.339), 0.059, 0.061, steel);
    }
  }
  function lamp(m, p, h = 4.2, c = 0x3e4948) {
    m.rod(p, add(p, up, h), 0.084, c, M.steel, 6, 0.062);
    m.rod(add(p, up, h), add(p, up, h + 0.34), 0.144, 0xffdb90, M.bulb, 8, 0.177);
    m.rod(add(p, up, h + 0.34), add(p, up, h + 0.41), 0.26, c, M.steel, 9, 0.184, true);
  }
  function marker(m, p, yaw, index) {
    const f = transform(p, yaw);
    m.box(p, 1.18, 0.68, 0.14, 0x564d3f, M.wood, yaw);
    m.box(f(0, 0.65, 0), 1.65, 0.49, 0.19, 0x2c4740, M.steel, yaw);
    sign(m, f(0, 0.91, 0.105), yaw, index, 1.48, 0xeee4bc);
  }
  function furnish(m, detail, g, greens) {
    const rand = random(682);
    const tracks = g.nodeul ? [989393042, 989393034, 989393039] : [38611959, 270320109, 304310854];
    for (const id of tracks) {
      const { points: p, width } = g.byId.get(id);
      const left = ribbon(p, 0, -width / 2 - 0.78).map((k) => k[0]);
      let index = 0;
      along(
        left,
        22.5,
        (p, yaw) => {
          index++;
          const [x, y, z] = p;
          if (!S.HanParks.inside([x, z], g.outline) || !greens.clear(x, z, 0.34)) return;
          if (!g.nodeul && x > 130) return;
          if (index % 3 === 1 || !g.nodeul) lamp(m, p, 4 + rand() * 0.6);
          else bench(m, p, yaw, 2.25, true);
          if (g.nodeul && index % 5 === 0) marker(detail, [x, y, z + 1.48], yaw, 10);
        },
        12,
      );
    }
  }
  S.HanSigns = Object.freeze({ atlas, sign, bench, lamp, marker, furnish });
})(globalThis.HWMStudio);
