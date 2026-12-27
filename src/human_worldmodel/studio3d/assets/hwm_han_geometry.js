/* Small indexed mesh writer for the Han scenes. Positions, deck UVs
 * and section lengths use metres. No external 3D engine or map tiles. */
(function (S) {
  'use strict';
  const { gap, polygon, mix, clamp, frame } = S.HanParks;
  const pi = Math.PI,
    tau = 2 * pi;
  const M = Object.freeze({
    stone: 0,
    grass: 1,
    walk: 2,
    road: 3,
    roof: 4,
    city: 5,
    steel: 6,
    glass: 7,
    wood: 8,
    brick: 9,
    gravel: 10,
    soil: 11,
    bulb: 12,
    leaf: 13,
    ridge: 14,
    sign: 15,
    riverwall: 16,
    spire: 17,
    paint: 18,
    pond: 19,
    bark: 20,
    deck: 21,
    trail: 22,
    track: 23,
    glow: 24,
    urban: 28,
    masonry: 29,
    shale: 30,
    rock: 31,
    panel: 32,
    frost: 33,
    glazing: 34,
    paver: 35,
    pebbles: 36,
    concrete: 37,
    ivy: 38,
    flood: 39,
    basket: 40,
    bamboo: 41,
    blade: 42,
    grate: 43,
    slat: 44,
    display: 45,
    beacon: 46,
    fabric: 47,
    flare: 48,
    beam: 49,
    contact: 50,
    person: 51,
    jersey: 52,
    pane: 53,
    net: 54,
    turf: 55,
    ball: 56,
    millwork: 57,
    lining: 58,
    parquet: 59,
    ceramic: 60,
    bar: 61,
    worktop: 62,
    autoPaint: 63,
    autoGlass: 64,
    express3: 65,
    express4: 66,
    wheel: 67,
    door: 68,
    rearLight: 69,
    headlamp: 70,
    destination: 71,
    pad: 72,
    petal: 73,
    grassBlade: 74,
    salon: 75,
    plate: 76,
    pier: 77,
    granite: 78,
  });
  const up = [0, 1, 0];
  const add = (a, b, t = 1) => [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const unit = (a) => {
    const n = Math.hypot(...a) || 1;
    return [a[0] / n, a[1] / n, a[2] / n];
  };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const rgb = (c, g = 1) => [
    (g * ((c >> 16) & 255)) / 255,
    (g * ((c >> 8) & 255)) / 255,
    (g * (c & 255)) / 255,
  ];
  const mult = (c, f) =>
    Math.round(clamp((c >> 16) * f, 0, 255)) * 65536 +
    Math.round(clamp(((c >> 8) & 255) * f, 0, 255)) * 256 +
    Math.round(clamp((c & 255) * f, 0, 255));
  function random(seed) {
    let s = seed | 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) | 0;
      return (s >>> 0) / 4294967296;
    };
  }
  function area(loop) {
    let sum = 0;
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i],
        b = loop[(i + 1) % loop.length];
      sum += a[0] * b[1] - b[0] * a[1];
    }
    return sum * 0.5;
  }
  const orient = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  function ears(ring) {
    // Closed rings are stripped by the caller. Work directly with source
    // vertex indices, eliminating only collinear boundary points.
    const live = ring.map((_, i) => i),
      out = [];
    if (area(ring) < 0) live.reverse();
    while (live.length >= 3) {
      const n = live.length;
      let pick = -1;
      for (let j = 0; j < n; j++) {
        const ia = live[(j + n - 1) % n],
          ib = live[j],
          ic = live[(j + 1) % n];
        const a = ring[ia],
          b = ring[ib],
          c = ring[ic];
        const turn = orient(a, b, c);
        if (turn < -1e-7) continue;
        if (turn < 1e-7) {
          pick = j;
          break;
        }
        let occupied = false;
        for (const k of live) {
          if (k === ia || k === ib || k === ic) continue;
          const p = ring[k];
          if (orient(a, b, p) >= -1e-7 && orient(b, c, p) >= -1e-7 && orient(c, a, p) >= -1e-7) {
            occupied = true;
            break;
          }
        }
        if (occupied) continue;
        out.push(ia, ic, ib);
        pick = j;
        break;
      }
      if (pick === -1) throw new RangeError('Incomplete park polygon');
      live.splice(pick, 1);
    }
    return out;
  }
  function transform(origin, yaw) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    return (x, y, z) => [origin[0] + x * c - z * s, origin[1] + y, origin[2] + x * s + z * c];
  }
  function bounds(ring) {
    let x = Infinity,
      z = Infinity,
      a = -Infinity,
      b = -Infinity;
    for (const [u, v] of ring) {
      x = Math.min(x, u);
      z = Math.min(z, v);
      a = Math.max(a, u);
      b = Math.max(b, v);
    }
    return [x, z, a, b];
  }
  const at = (a, h) => [a[0], h, a[1]];
  function writer() {
    let vert = new Float32Array(12 * 2048),
      index = new Uint32Array(4096);
    let count = 0,
      entries = 0;
    function vertex(p, n, c, m, u = 0, v = 0) {
      if ((count + 1) * 12 > vert.length) {
        const tmp = new Float32Array(vert.length * 2);
        tmp.set(vert);
        vert = tmp;
      }
      const k = count * 12;
      vert[k] = p[0];
      vert[k + 1] = p[1];
      vert[k + 2] = p[2];
      vert[k + 3] = n[0];
      vert[k + 4] = n[1];
      vert[k + 5] = n[2];
      vert[k + 6] = c[0];
      vert[k + 7] = c[1];
      vert[k + 8] = c[2];
      vert[k + 9] = m;
      vert[k + 10] = u;
      vert[k + 11] = v;
      return count++;
    }
    function tri(a, b, c) {
      if (entries + 3 > index.length) {
        const tmp = new Uint32Array(index.length * 2);
        tmp.set(index);
        index = tmp;
      }
      index[entries++] = a;
      index[entries++] = b;
      index[entries++] = c;
    }
    function quad(a, b, c, d, color, m = 0, normal = null, U = gap(a, b), V = gap(a, d), u = 0, v = 0) {
      const n = normal || unit(cross(sub(b, a), sub(d, a)));
      const k = typeof color === 'number' ? rgb(color) : color;
      const start = vertex(a, n, k, m, u, v);
      vertex(b, n, k, m, u + U, v);
      vertex(c, n, k, m, u + U, v + V);
      vertex(d, n, k, m, u, v + V);
      tri(start, start + 1, start + 2);
      tri(start, start + 2, start + 3);
    }
    function sheet(points, y, c, m = 0) {
      const pts = polygon(points),
        order = ears(pts),
        start = count;
      const color = rgb(c);
      for (const [x, z] of pts) vertex([x, y, z], up, color, m, x, z);
      for (let i = 0; i < order.length; i += 3)
        tri(start + order[i], start + order[i + 1], start + order[i + 2]);
    }
    function walls(points, y, h, c, m = 0, facade = 0) {
      const pts = polygon(points),
        sign = area(pts) > 0 ? 1 : -1;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i],
          b = pts[(i + 1) % pts.length],
          w = gap(a, b);
        if (w < 0.001) continue;
        const normal = [(sign * (b[1] - a[1])) / w, 0, (sign * (a[0] - b[0])) / w];
        quad(at(a, y), at(b, y), at(b, y + h), at(a, y + h), c, m, normal, w, h, facade);
      }
    }
    function block(points, y, h, c, m = 0, roof = 0xd0cbc0, mat = M.roof, phase = 0) {
      walls(points, y, h, c, m, phase);
      if (roof !== null) sheet(points, y + h, roof, mat);
    }
    function box(p, w, h, d, c, m = 0, yaw = 0, roof = c, bottom = false) {
      const f = transform(p, yaw);
      const a = f(-w / 2, 0, -d / 2),
        b = f(w / 2, 0, -d / 2),
        q = f(w / 2, 0, d / 2),
        r = f(-w / 2, 0, d / 2);
      const A = add(a, up, h),
        B = add(b, up, h),
        Q = add(q, up, h),
        R = add(r, up, h);
      quad(b, a, A, B, c, m);
      quad(q, b, B, Q, c, m);
      quad(r, q, Q, R, c, m);
      quad(a, r, R, A, c, m);
      if (roof !== null) quad(A, R, Q, B, roof, m, up, d, w);
      if (bottom) quad(a, b, q, r, c, m);
    }
    function beam(a, b, w, h, c, m = M.steel, ends = true) {
      const f = unit(sub(b, a));
      const right = unit(cross(f, Math.abs(f[1]) > 0.999 ? [0, 0, 1] : up));
      const top = cross(right, f);
      const side = (x, u, v) => add(add(x, right, (u * w) / 2), top, (v * h) / 2);
      const points = [
        [1, -1],
        [1, 1],
        [-1, 1],
        [-1, -1],
      ];
      const A = points.map((k) => side(a, ...k)),
        B = points.map((k) => side(b, ...k));
      const len = gap(a, b);
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        quad(A[i], B[i], B[j], A[j], c, m, null, len, i % 2 ? w : h);
      }
      if (ends) {
        quad(A[0], A[1], A[2], A[3], c, m);
        quad(B[3], B[2], B[1], B[0], c, m);
      }
    }
    function rod(a, b, r, c, m = M.steel, n = 7, r2 = r, cap = false) {
      const f = unit(sub(b, a)),
        axis = unit(cross(f, Math.abs(f[1]) > 0.9 ? [0, 0, 1] : up)),
        axis2 = cross(f, axis);
      const start = count,
        color = rgb(c),
        h = gap(a, b);
      for (let i = 0; i <= n; i++) {
        const t = (tau * i) / n,
          normal = add(
            [axis[0] * Math.cos(t), axis[1] * Math.cos(t), axis[2] * Math.cos(t)],
            axis2,
            Math.sin(t),
          );
        const u = t * r;
        vertex(add(a, normal, r), normal, color, m, u, 0);
        vertex(add(b, normal, r2), normal, color, m, u, h);
        if (!i) continue;
        const k = start + 2 * i;
        tri(k - 2, k, k - 1);
        tri(k - 1, k, k + 1);
        if (cap && i > 1 && i < n) tri(start + 1, k - 1, k + 1);
      }
    }
    function disk(p, r, c, m = 0, n = 32) {
      const color = rgb(c),
        k = vertex(p, up, color, m, 0, 0);
      for (let i = 0; i <= n; i++) {
        const x = Math.cos((tau * i) / n) * r,
          z = Math.sin((tau * i) / n) * r;
        const j = vertex(add(p, [x, 0, z]), up, color, m, x, z);
        if (i) tri(k, j, j - 1);
      }
    }
    function strip(points, width, c, m = M.walk, height = 0, bias = 0, thick = 0, edge = 0xb0a694) {
      const sides = ribbon(points, width, bias, height);
      let s = 0;
      for (let i = 1; i < sides.length; i++) {
        const [a, b] = sides[i - 1],
          [d, e] = sides[i],
          length = gap(points[i - 1], points[i]);
        const f = unit(sub(points[i], points[i - 1]));
        const n = unit(cross(cross(f, up), f));
        if (Math.abs(f[1]) > 0.001) {
          // Preserve the centre height even where a mitred strip twists.
          const l = mix(a, b, 0.5),
            r = mix(d, e, 0.5);
          quad(a, l, r, d, c, m, n, width / 2, length, 0, s);
          quad(l, b, e, r, c, m, n, width / 2, length, width / 2, s);
        } else quad(a, b, e, d, c, m, n, width, length, 0, s);
        if (thick) {
          const A = add(a, up, -thick),
            B = add(b, up, -thick),
            D = add(d, up, -thick),
            E = add(e, up, -thick);
          quad(a, d, D, A, edge, 0);
          quad(e, b, B, E, edge, 0);
          quad(A, D, E, B, edge, 0, [0, -1, 0]);
          if (i === 1) quad(b, a, A, B, edge);
          if (i === sides.length - 1) quad(d, e, E, D, edge);
        }
        s += length;
      }
      return sides;
    }
    // Project selected surfaces onto one local x/z frame. UV seams at
    // triangle or furniture boundaries would split the interior light.
    function planarUV(first, local, low, high) {
      for (let i = first * 12; i < count * 12; i += 12) {
        if (vert[i + 9] < low || vert[i + 9] > high) continue;
        const [u, v] = local.coord([vert[i], vert[i + 2]]);
        vert[i + 10] = u;
        vert[i + 11] = v;
      }
    }
    function finish() {
      const result = { vertices: vert.slice(0, count * 12), indices: index.slice(0, entries) };
      vert = null;
      index = null;
      return result;
    }
    return {
      vertex,
      planarUV,
      tri,
      quad,
      sheet,
      walls,
      block,
      box,
      beam,
      rod,
      disk,
      strip,
      finish,
      count: () => count,
    };
  }
  function ribbon(points, width, bias = 0, dy = 0) {
    // Parallel offsets meet at the true bisector. Clamp near reversals
    // so a sharp turn cannot stretch a kerb halfway across the park.
    const n = points.length;
    const normal = (a, b) => unit([a[2] - b[2], 0, b[0] - a[0]]);
    const closed = n > 2 && gap(points[0], points.at(-1)) < 0.01;
    return points.map((p, i) => {
      const a = normal(points[i - 1] || points[closed ? n - 2 : i], p),
        b = normal(p, points[i + 1] || points[closed ? 1 : i]);
      const m = unit(add(a, b)),
        l = (i === 0 || i === n - 1) && !closed ? 1 : 1 / Math.max(0.46, m[0] * b[0] + m[2] * b[2]);
      const q = add(p, up, dy);
      return [add(q, m, (bias - width / 2) * l), add(q, m, (bias + width / 2) * l)];
    });
  }
  function length(points) {
    let d = 0;
    for (let i = 1; i < points.length; i++) d += gap(points[i], points[i - 1]);
    return d;
  }
  function along(points, step, cb, initial = 0) {
    let next = initial,
      s = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i],
        d = gap(a, b);
      while (next < d) {
        const p = mix(a, b, next / d),
          yaw = Math.atan2(b[2] - a[2], b[0] - a[0]);
        cb(p, yaw, s + next);
        next += step;
      }
      s += d;
      next -= d;
    }
  }
  // An optional second index stream, with the same coordinates, for
  // mirrors, coarse shadows and software interaction. Keep structural
  // surfaces, signs, paths, and a single canopy for each tree.
  // The two streams partition the source triangles. While walking, a
  // software renderer can add the missing detail near the camera.
  function distant(mesh, local = false) {
    const { vertices: v, indices: t } = mesh;
    const spare = new Uint32Array(t.length);
    let count = 0;
    for (let i = 0; i < t.length; i += 3) {
      const a = t[i] * 12,
        b = t[i + 1] * 12,
        c = t[i + 2] * 12;
      const mat = v[a + 9];
      let small = false;
      if (mat === M.leaf) {
        // Coarse interaction uses a cross-plane, the overhead cap
        // and the view-facing bank rows. Shrubs reappear up close.
        small = v[a + 4] < 2 || (v[a + 5] >= 0 && v[a + 10] < 7 && Math.abs(Math.cos(v[a + 5])) < 0.76);
      } else if (mat !== M.sign && mat !== M.walk && mat !== M.deck && mat !== M.road && mat !== M.pond) {
        const x = v[b] - v[a],
          y = v[b + 1] - v[a + 1],
          z = v[b + 2] - v[a + 2];
        const u = v[c] - v[a],
          w = v[c + 1] - v[a + 1],
          r = v[c + 2] - v[a + 2];
        const area = (y * r - z * w) ** 2 + (z * u - x * r) ** 2 + (x * w - y * u) ** 2;
        small = area < (mat === M.bark ? 0.022 : 3.5) && mat !== M.trail;
      }
      if (small !== local) continue;
      spare[count++] = t[i];
      spare[count++] = t[i + 1];
      spare[count++] = t[i + 2];
    }
    return spare.subarray(0, count);
  }
  // Consecutive index ranges keep the original submission order, including
  // coincident decals. The ranges share the static GPU index buffer.
  function sectors(vertices, indices, offset = 0, span = 48) {
    const rows = [];
    let first = 0;
    for (let k = 0; k < indices.length; ) {
      let x = Infinity,
        y = Infinity,
        z = Infinity,
        a = -Infinity,
        b = -Infinity,
        c = -Infinity;
      const limit = Math.min(k + 3 * 256, indices.length);
      for (; k < limit; k += 3) {
        const v = indices[k] * 12;
        const u = vertices[v],
          t = vertices[v + 2];
        if (
          k >= first + 24 &&
          (u > a + span ||
            u < x - span ||
            t > c + span ||
            t < z - span ||
            a - x > span * 1.15 ||
            c - z > span * 1.15)
        )
          break;
        for (let j = 0; j < 3; j++) {
          const i = indices[k + j] * 12;
          const u = vertices[i],
            h = vertices[i + 1],
            t = vertices[i + 2];
          // Cards start as four coincident vertices. Include every
          // possible rotation of a vertical card or horizontal crown.
          let r = 0,
            height = 0;
          if (vertices[i + 9] === M.leaf) {
            r = 0.5 * vertices[i + 3];
            if (vertices[i + 10] >= 7) r += 0.54 * vertices[i + 4];
            else height = vertices[i + 4];
          }
          x = Math.min(x, u - r);
          a = Math.max(a, u + r);
          y = Math.min(y, h);
          b = Math.max(b, h + height);
          z = Math.min(z, t - r);
          c = Math.max(c, t + r);
        }
      }
      rows.push(x, y, z, a, b, c, first + offset, k + offset);
      first = k;
    }
    const box = new Float64Array(rows);
    const offsets = new Int32Array(rows.length / 8),
      counts = new Int32Array(offsets.length);
    const plane = new Float64Array(24);
    const result = { offsets, counts, size: 0, entries: 0 };
    function visible(vp, gap = 0, maxDraws = Infinity, focus = null) {
      // Six homogeneous clip inequalities. For each plane, test the
      // corner of a range closest to the interior of the frustum.
      for (let j = 0; j < 3; j++)
        for (let k = 0; k < 4; k++) {
          const p = vp[k * 4 + 3],
            n = vp[k * 4 + j];
          plane[j * 8 + k] = p + n;
          plane[j * 8 + 4 + k] = p - n;
        }
      let n = 0,
        end = -1,
        sum = 0;
      sector: for (let i = 0; i < box.length; i += 8) {
        if (focus) {
          const [x, y, z, r] = focus;
          const a = Math.max(0, box[i] - x, x - box[i + 3]),
            b = Math.max(0, box[i + 1] - y, y - box[i + 4]),
            c = Math.max(0, box[i + 2] - z, z - box[i + 5]);
          if (a * a + b * b + c * c > r * r) continue;
        }
        for (let j = 0; j < 24; j += 4) {
          const x = plane[j],
            y = plane[j + 1],
            z = plane[j + 2],
            w = plane[j + 3];
          if (
            x * box[x < 0 ? i : i + 3] + y * box[y < 0 ? i + 1 : i + 4] + z * box[z < 0 ? i + 2 : i + 5] + w <
            -0.001
          )
            continue sector;
        }
        const start = box[i + 6],
          tail = box[i + 7];
        if (n && start - end <= gap) {
          counts[n - 1] += tail - end;
          sum += tail - end;
        } else {
          offsets[n] = start * 4;
          counts[n++] = tail - start;
          sum += tail - start;
        }
        end = tail;
      }
      // Devices without multi-draw should not pay for hundreds of tiny
      // submissions. Bridge short gaps, drawing some extra hidden geometry.
      if (n > maxDraws && maxDraws >= 1) {
        for (let threshold = 96; n > maxDraws; threshold *= 3) {
          let keep = 1;
          for (let j = 1; j < n; j++) {
            const start = offsets[j] / 4,
              end = offsets[keep - 1] / 4 + counts[keep - 1];
            if (start - end <= threshold) {
              counts[keep - 1] += start - end + counts[j];
              sum += start - end;
            } else {
              offsets[keep] = offsets[j];
              counts[keep++] = counts[j];
            }
          }
          n = keep;
        }
      }
      result.size = n;
      result.entries = sum;
      return result;
    }
    return { visible, regions: rows.length / 8 };
  }
  // Axis-aligned primitives in the same east/south/height frame as
  // the mapped plan. Local spans use metres. World vectors use x/y/z.
  function framed(m, local) {
    const { point: p, yaw } = local;
    const box = (x, z, y, w, h, d, c, mat = M.steel) => m.box(p(x, z, y), w, h, d, c, mat, yaw, c, true);
    const rod = (a, b, r = 0.035, c = 0xece9dd, k = M.steel, t = r) =>
      m.rod(p(...a), p(...b), r, c, k, 6, t, true);
    const bar = (a, b, w, h, c = 0xece9dd, k = M.steel) => m.beam(p(...a), p(...b), w, h, c, k);
    return { p, box, rod, bar };
  }
  S.HanGeo = Object.freeze({
    framed,
    distant,
    sectors,
    M,
    up,
    pi,
    tau,
    add,
    sub,
    unit,
    cross,
    rgb,
    mult,
    random,
    area,
    ears,
    transform,
    frame,
    bounds,
    at,
    writer,
    ribbon,
    length,
    along,
  });
})(globalThis.HWMStudio);
