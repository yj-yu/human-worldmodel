/* Seeded canopies and planted banks. The atlas is drawn in memory from
 * branching strokes, tufts and leaves. No downloaded plant sprites. */
(function (S) {
  'use strict';
  const H = S.HanGeo,
    { M, up, add, at, random, rgb, mult, pi, tau, along, transform } = H;
  const P = S.HanParks,
    { inside, polygon, clamp } = P;
  let cache;
  function atlas() {
    if (cache) return cache;
    const el = document.createElement('canvas'),
      c = el.getContext('2d');
    const n = 512;
    el.width = 4 * n;
    el.height = 2 * n;
    const rand = random(8365);
    function ink(x, y, X, Y, w, color) {
      c.strokeStyle = color;
      c.lineWidth = w;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(X, Y);
      c.stroke();
    }
    function sprout(x, y, scale, k, gain, dense = 1) {
      const depth = clamp((500 - y) * 0.002, 0.06, 1);
      const gain0 = gain * (0.69 + 0.44 * depth);
      for (let j = 0; j < dense * 80; j++) {
        const a = tau * rand(),
          r = Math.sqrt(rand());
        const px = x + Math.cos(a) * scale * r,
          py = y + Math.sin(a) * scale * r * 0.77;
        const bright = clamp((0.57 + 0.35 * rand() - 0.168 * Math.sin(a) * r) * gain0, 0.19, 1.14);
        const size = scale * (0.043 + 0.095 * rand());
        const green = Math.round(220 * bright);
        const red = Math.round((k === 3 ? 130 : 164) * bright);
        const blue = Math.round((k === 3 ? 125 : 99) * bright);
        c.fillStyle = 'rgb(' + red + ',' + green + ',' + blue + ')';
        c.beginPath();
        c.ellipse(px, py, size * (1.36 + rand()), size * 0.88, rand() * pi, 0, tau);
        c.fill();
      }
    }
    function deciduous(k) {
      const clusters = [];
      const compact = k === 4;
      const pine = k === 3;
      for (let y = 0; y < 7; y++) {
        const count = 5 + Math.floor(rand() * 6);
        const v = (y + 1) / 8;
        const reach = (pine ? 1.15 - v : 0.73 + 0.27 * Math.sin(v * pi)) * 165;
        for (let i = 0; i < count; i++) {
          const a = (tau * (i + rand())) / count;
          const r = 0.46 + 0.52 * rand();
          const x = 256 + Math.cos(a) * r * reach,
            top = 406 - 327 * v + (rand() - 0.5) * 52 + Math.abs(x - 256) * 0.46;
          const sx = 256 + (rand() - 0.5) * 18;
          const sy = clamp(top + 38 + rand() * 69, 118, 490);
          const tint = k === 1 ? '#7b7862' : '#675746';
          ink(sx, sy, x, top, 3.6 + rand() * 5.4, tint);
          clusters.push([x, top, 39 + rand() * 28, 0.65 + rand() * 0.35]);
          for (let j = 0; j < 4; j++) {
            const h = x + (rand() - 0.5) * 73,
              t = top - rand() * 37;
            ink(x, top, h, t, 1.95, '#5d5341');
            clusters.push([h, t, 15 + rand() * 27, 0.72 + rand() * 0.47]);
          }
        }
      }
      if (!compact) ink(256, 497, 257, 112, 13, k === 1 ? '#b4aba1' : '#605145');
      clusters.sort((a, b) => b[1] - a[1]);
      for (const [x, y, s, b] of clusters) {
        sprout(
          clamp(x, 75, 437),
          clamp(y, 69, 442),
          Math.min(s, Math.min(x, 512 - x, 512 - y, y + 10) * 0.86),
          k,
          b,
          0.73,
        );
      }
    }
    for (let k = 0; k < 8; k++) {
      c.save();
      c.translate(n * (k % 4), n * (k >> 2));
      c.beginPath();
      c.rect(5, 5, 502, 502);
      c.clip();
      c.lineCap = 'round';
      if (k === 0 || k === 1 || k === 3 || k === 4) deciduous(k);
      else if (k === 2) {
        ink(255, 505, 251, 20, 17, '#755840');
        for (let j = 0; j < 145; j++) {
          const v = j / 145,
            t = 424 - v * 343,
            w = (1 - v * 0.89) * (110 + rand() * 78);
          const x = 255 + w * (j % 2 ? -1 : 1) * rand(),
            y = t - 15 - 42 * rand();
          ink(255, t, x, y, (1.2 - v) * 6, '#594d39');
          sprout(x, y, 31 + rand() * 29, k, 0.78 + rand() * 0.39, 1.2);
        }
      } else if (k === 7) {
        for (let i = 0; i < 166; i++) {
          const a = rand() * tau,
            r = rand() ** 0.52;
          const x = 256 + 173 * r * Math.cos(a),
            y = 256 + 173 * r * Math.sin(a);
          sprout(x, y, 36 + 29 * rand(), 1, 0.97 + rand() * 0.27 - 0.31 * r, 0.68);
        }
      } else {
        for (let j = 0; j < 240; j++) {
          const x = 55 + rand() * 402,
            dx = rand() * 125 - 62,
            dy = rand() * 241 + (k === 6 ? 134 : 31);
          c.beginPath();
          c.moveTo(x, 510);
          c.quadraticCurveTo(x + dx * 0.16, dy + (510 - dy) * 0.47, clamp(x + dx, 12, 498), dy);
          c.strokeStyle = ['#5e743a', '#768439', '#c1b773', '#94ad59', '#6c7e37'][j % 5];
          c.lineWidth = 1 + rand() * 5;
          c.stroke();
          if (k === 6 && j % 2 === 0) {
            const height = 35 + rand() * 76;
            ink(x + dx, dy + 9, x + dx * 1.12, dy - height, 5, '#765aa1');
            for (let i = 0; i < 20; i++) {
              c.fillStyle = ['#9887cf', '#8a6fbd', '#d8abe0', '#cddeef', '#ac94df'][i % 5];
              c.fillRect(x + dx + (rand() - 0.5) * 13, dy - rand() * height, 3 + rand() * 5, 4 + rand() * 7);
            }
          }
        }
      }
      c.restore();
    }
    cache = el;
    return el;
  }
  function card(m, p, w, h, angle, c, tile) {
    const normal = [w, h, angle],
      color = rgb(c);
    const a = m.vertex(p, normal, color, M.leaf, tile + 0.001, 0.001);
    m.vertex(p, normal, color, M.leaf, tile + 0.999, 0.001);
    m.vertex(p, normal, color, M.leaf, tile + 0.999, 0.999);
    m.vertex(p, normal, color, M.leaf, tile + 0.001, 0.999);
    m.tri(a, a + 1, a + 2);
    m.tri(a, a + 2, a + 3);
  }
  // Flare the trunk where it meets the soil. Bark grooves follow the
  // circumference even when the upper stem tapers or leans.
  function stem(m, p, h, r, color, angle) {
    const count = 8;
    const rings = [
      [-0.075, 1.82, 0.55],
      [0.095, 1.31, 0.84],
      [Math.min(0.69, h * 0.18), 0.965, 1],
      [h * 0.67, 0.43, 0.94],
    ];
    for (const [k, [lift, scale, tone]] of rings.entries()) {
      for (let i = 0; i <= count; i++) {
        const a = angle + (tau * i) / count;
        const rib = 1 + 0.16 * Math.cos(3 * a + angle) - 0.11 * Math.sin(4 * a);
        const x = Math.cos(a),
          z = Math.sin(a);
        const radius = r * scale * (k < 2 ? rib : 1);
        const q = [p[0] + x * radius, p[1] + lift, p[2] + z * radius];
        const normal = H.unit([x, k === 0 ? 0.69 : k === 1 ? 0.31 : 0.02, z]);
        const at = m.vertex(
          q,
          normal,
          rgb(color, tone * (1.33 - 0.33 * rib)),
          M.bark,
          (tau * i * r) / count,
          lift,
        );
        if (!k || !i) continue;
        const j = at - count - 1;
        m.tri(j - 1, at - 1, j);
        m.tri(at - 1, at, j);
      }
    }
  }
  // Remote groves also include the bank approaches below the bridges.
  // The surveyed bridge polygon diverges from the drawn deck at either
  // landing. Use the same station lines as the two road meshes, including
  // the footways. Low planting still fits under the spans.
  function crownLimit(g) {
    const sides = [];
    for (const { p, width } of S.HanBridges.carriageways(g)) {
      const r = width * 0.5 + (g.nodeul ? 4 : 3.95);
      const line = p.map(([x, , z]) => [x, z]);
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1],
          b = line[i];
        sides.push({
          a,
          b,
          r,
          minX: Math.min(a[0], b[0]) - r,
          minZ: Math.min(a[1], b[1]) - r,
          maxX: Math.max(a[0], b[0]) + r,
          maxZ: Math.max(a[1], b[1]) + r,
        });
      }
    }
    const ceiling = g.nodeul ? 10 : 8;
    return (x, y, z, w, h) => {
      if (y + h < ceiling) return w;
      for (const edge of sides) {
        const reach = 0.53 * w + 0.28;
        if (x < edge.minX - reach || x > edge.maxX + reach || z < edge.minZ - reach || z > edge.maxZ + reach)
          continue;
        const room = P.edgePoint([x, z], edge.a, edge.b).d - edge.r;
        w = Math.min(w, (room - 0.28) / 0.53);
        if (w <= 0) break;
      }
      return w;
    };
  }
  function create(g) {
    const soil = S.HanCity.soil(g);
    const plant = (p) => (p[1] === g.ground ? [p[0], soil, p[2]] : p);
    const rand = random(g.nodeul ? 32628 : 4178);
    const colors = [0x87a980, 0x8baf96, 0x96ac87, 0xc9bb9a, 0x7c998c, 0xa0bd85, 0xbdb6a1, 0xd5ae84, 0xa5b197];
    // Shared atlas quad. The bottom of the stroke lies a little above
    // the texture edge, so sink each trunk into the bank by 3% of its height.
    const distant = [],
      riverside = [];
    const seeds = random(413338);
    function farTree(x, y, z, w, h, tint, tile) {
      if (fitCrown(x, y, z, w, h) < w || roadbed(x, z)) return;
      if (g.urban && S.HanIchon && h > 0) {
        const height = S.HanIchon.canopy(g, x, z, h);
        if (height < h - 0.01) {
          // The near lawn needs a physical trunk, crown, ground
          // shadow and reflection instead of a distant sprite.
          riverside.push({
            p: [x, y - 0.08, z],
            h: height,
            k: tile,
            shade: tint,
            w: (w * height) / h,
            seed: seeds(),
          });
          return;
        }
      }
      distant.push(x, y - 0.03 * h, z, tile, w, h, tint);
    }
    const trees = [],
      clumps = [],
      barriers = [];
    const select = () => colors[Math.floor(rand() * colors.length)];
    const decks = (g.nodeul ? [880047957, 880047958] : [872068120]).map(g.way);
    const fitCrown = crownLimit(g);
    const roadbed = (x, z) => decks.some((poly) => inside([x, z], poly));
    const roads = [];
    for (const [, width, ...coords] of g.data.roads) {
      const pts = P.pairs(coords, 1);
      for (let i = 1; i < pts.length; i++) {
        const [x, z] = pts[i - 1],
          [a, b] = pts[i];
        const r = 2.3 + 0.5 * Math.abs(width);
        roads.push([
          Math.min(x, a) - r,
          Math.min(z, b) - r,
          Math.max(x, a) + r,
          Math.max(z, b) + r,
          pts[i - 1],
          pts[i],
          r,
        ]);
      }
    }
    function rightOfWay(x, z) {
      if (roadbed(x, z)) return true;
      for (const segment of roads) {
        if (
          x >= segment[0] &&
          x <= segment[2] &&
          z >= segment[1] &&
          z <= segment[3] &&
          P.edgePoint([x, z], segment[4], segment[5]).d < segment[6]
        )
          return true;
      }
      return false;
    }
    function tree(p, h, k = 0, shade = select(), w = 0, bark = null) {
      const tree = {
        p: plant(p),
        h,
        k,
        shade,
        bark,
        w: w || h * (k === 2 ? 0.42 : 0.68 + rand() * 0.34),
        seed: rand(),
      };
      tree.w = fitCrown(...tree.p, tree.w, h);
      if (tree.w >= h * 0.26) trees.push(tree);
    }
    function cover(p, h, k = 4, w = h * (1.28 + rand() * 1.02), c = 0xd8dfb3) {
      clumps.push({ p: plant(p), h, k, w, c });
    }
    function outsideAll(x, z) {
      return barriers.every((fn) => !fn(x, z));
    }
    function avoid(fn) {
      barriers.push(fn);
    }
    function clear(x, z, r = 1.7) {
      if (roadbed(x, z)) return false;
      for (const e of g.edges) {
        const a = e.a.p,
          b = e.b.p,
          w = e.width * 0.5 + r;
        if (
          x < Math.min(a[0], b[0]) - w ||
          x > Math.max(a[0], b[0]) + w ||
          z < Math.min(a[2], b[2]) - w ||
          z > Math.max(a[2], b[2]) + w
        )
          continue;
        const dx = b[0] - a[0],
          dz = b[2] - a[2],
          t = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz));
        if ((a[0] + dx * t - x) ** 2 + (a[2] + dz * t - z) ** 2 < w * w) return false;
      }
      return true;
    }
    function forest(ring, density, small = false, level = null) {
      const [x, z, a, b] = H.bounds(ring);
      for (let v = z; v < b; v += density) {
        for (let u = x; u < a; u += density) {
          const r = u + rand() * density,
            s = v + rand() * density;
          if (!inside([r, s], ring) || !outsideAll(r, s) || !clear(r, s, 1)) continue;
          const q = [r, level ? level(r, s) : g.ground, s];
          const size = (small ? 4.3 : 6) + rand() * (small ? 5 : 7.6);
          tree(q, size, rand() < 0.11 ? 3 : rand() < 0.19 ? 2 : rand() < 0.5 ? 0 : 1);
          if (rand() < 0.31) cover(q, 1.4 + 1.3 * rand());
        }
      }
    }
    function garden() {
      const ridge = (x, z) => S.HanCity.forestLevel(...S.HanParks.nodeulFrame.coord([x, z]));
      // Low, spaced crowns behind Nodeul Yard let the river and the
      // Yeouido skyline show through from the upper rows of the Stand.
      for (const id of g.wood) {
        const west = g.nodeul && id !== 989393020;
        forest(g.way(id), west ? 7.28 : g.nodeul ? 5.15 : 5.74, west, id === 989393020 ? ridge : null);
      }
      if (!g.nodeul) {
        forest(
          [
            [-408, -178],
            [-399, -221],
            [-375, -230],
            [-350, -232],
            [-264, -197],
            [-288, -94],
            [-363, -141],
          ],
          4.9,
        );
        forest(
          [
            [172, 4],
            [242, 115],
            [219, 188],
            [165, 189],
            [143, 172],
            [117, 153],
          ],
          5.7,
        );
      }
      // One row of trees at the bank. Leave the open riverside walk and
      // the west lawn clear. No tree is planted on a mapped path.
      const outline = H.area(g.outline) > 0 ? g.outline : g.outline.slice().reverse();
      const p = outline.concat([outline[0]]).map((q) => at(q, g.ground));
      along(
        H.ribbon(p, 0, g.nodeul ? 9 : 7).map((s) => s[0]),
        6.86,
        ([x, y, z]) => {
          if ((g.nodeul && (x < -286 || x > 172)) || (!g.nodeul && x > 151)) return;
          if (rand() < 0.22 || !clear(x, z, 1.6) || !inside([x, z], outline) || !outsideAll(x, z)) return;
          tree([x, y, z], 4.8 + rand() * 4.6, rand() < 0.5 ? 0 : 3);
        },
        1,
      );
      if (g.nodeul) {
        for (const id of [989393024, 989393025, 989393026, 989393028, 989393029, 989393030]) {
          const ring = polygon(g.way(id));
          const [x, z, a, b] = H.bounds(ring);
          for (let j = 0; j < 64; j++) {
            const p = [x + rand() * (a - x), g.ground, z + rand() * (b - z)];
            if (inside([p[0], p[2]], ring) && clear(p[0], p[2], 1.65)) {
              if (rand() < 0.077) tree(p, 4 + 6 * rand(), rand() < 0.33 ? 3 : 0);
              else if (rand() < 0.26) cover(p, 0.69 + 2.2 * rand());
            }
          }
        }
      }
    }
    function grow(m, extras) {
      garden();
      S.HanCity.shoreTrees(
        g,
        (x, y, z, h) => {
          if (rightOfWay(x, z) || S.HanYanghwa?.reserve(g, x, z) || S.HanNaru?.reserve(g, x, z)) return;
          if (g.nodeul) y += S.HanNaru?.lift(x, z) || 0;
          const local = !g.nodeul && x < 0 && x > -566 && z > 0 && z < 290;
          if (local) {
            if (clear(x, z)) tree([x, y, z], h, rand() < 0.44 ? 2 : 0);
            return;
          }
          farTree(x, y, z, h * 0.97, h, mult(select(), 0.95), rand() < 0.5 ? 0 : 2);
        },
        (x, y, z, h, grove) => {
          if (S.HanYanghwa?.reserve(g, x, z) || S.HanNaru?.reserve(g, x, z)) return;
          if (g.nodeul) y += S.HanNaru?.lift(x, z) || 0;
          const tint = grove ? 0x658369 : 0x95ab81;
          farTree(
            x,
            y,
            z,
            h * (grove ? 1.3 : 0.87),
            h,
            mult(tint, 0.8 + 0.37 * rand()),
            grove && rand() < 0.44 ? 3 : 0,
          );
        },
      );
      S.HanHorizon.groves(g, farTree);
      trees.push(...riverside);
      for (const { p, h, k, w, seed, shade, bark } of trees) {
        const start = add(p, up, h * 0.205);
        const a = seed * tau;
        const trunk = bark ?? (k === 1 && rand() > 0.64 ? 0xb9b4a6 : rand() < 0.55 ? 0x625042 : 0x776453);
        const width = clamp(0.0189 * h, 0.091, 0.34);
        if (Math.abs(p[1] - soil) < 0.1 && h > 1.82) stem(m, p, h, width, trunk, a);
        else m.rod(p, add(p, up, h * 0.67), width, trunk, M.bark, 6, width * 0.43);
        const f = transform(p, a);
        for (let j = 0; j < 3; j++) {
          const t = a + (pi * j) / 3;
          // Anchor all three branch bases inside the physical trunk.
          card(m, start, w * (0.89 + rand() * 0.16), h * (0.74 + rand() * 0.11), t, shade, k);
          const b = f(Math.sin(2 * t) * w * 0.24, h * (0.49 + 0.19 * rand()), Math.cos(2 * t) * w * 0.24);
          extras.rod(add(p, up, h * (0.17 + j * 0.083)), b, width * 0.58, trunk, M.bark, 5, width * 0.19);
          card(
            extras,
            add(b, up, -0.07 * h),
            w * 0.5,
            h * 0.37,
            t + pi * 0.5,
            mult(shade, 1.05),
            k === 2 ? 2 : 4,
          );
        }
        // A radial cap keeps the crown legible when looking straight down.
        card(m, add(p, up, h * 0.66), w * 0.82, w * 0.85, a, shade, 7);
      }
      for (const { p, h, k, w, c } of clumps) {
        const theta = rand() * pi;
        for (let j = 0; j < 3; j++) card(m, p, w, h * (0.84 + 0.22 * rand()), theta + (pi * j) / 3, c, k);
      }
    }
    return { grow, tree, cover, forest, avoid, clear, atlas, distant, trees, clumps, fixtures: [] };
  }
  S.HanGreen = Object.freeze({ atlas, create, card });
})(globalThis.HWMStudio);
