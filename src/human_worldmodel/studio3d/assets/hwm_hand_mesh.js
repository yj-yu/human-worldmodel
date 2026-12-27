/* Right hand, BodyParts3D 4.0 (DBCLS, CC BY 4.0). Atlas-space rig in metres.
 * Glove angles set flexion targets. The mapping of abduction, opposition,
 * soft tissue weights and limits is illustrative. No contact solver.
 */
(function (S) {
  'use strict';
  const R = S.GaitRig,
    {
      add,
      sub,
      mul,
      dot,
      cross,
      unit,
      norm,
      mix,
      swing,
      smooth,
      qmul,
      qx,
      qz,
      turn,
      point,
      transform,
      clip,
    } = R.skeleton;
  const handIds =
    '1466 1470 1471 1472 1473 1475 1476 1481 1482 1483 1484 1487 1489 1490 1491 1492 1493 1494 1495 1496 1497 1498 1499 1501 1502 1503 1509 1510 1511 1514 1515 1517 1518 2270 2272 2279 2280 2281 2283 2286 2288 2289 2290 2294 2296 2300 2301 2310 2312 2342 2343 2344 2345 2346 2347 2349 2350 2351 2352 2353 2354 2355 2356 2357 2358 2359 2360 2363 2364 2365 2366 2367 2368 2369 2370 2371 2372 3193 3194 3196 3197 3198 3292 3303 3304 3306 3322 3323 3325 3326 3327 3349 3350 3352 3354 3356 3358 3361 3367 3374 3382 3383 3388 3389 3390 3391';
  const handRecords = '';
  const keys = handIds.split(' ').map((id) => 'FJ' + id);
  const modes = ['skin', 'cut', 'deep', 'blood', 'bone'];
  const DEG = Math.PI / 180;
  const forward = unit([-0.14, -1, 0.2]),
    normal = unit([0, 0.2, 1]),
    radial = unit(cross(forward, normal));
  const wrist = [-0.248, 0.886, 0.031],
    palm = 17,
    arm = 8;
  const origin = [0, 0.795, 0],
    stand = qmul(qz(Math.PI + 0.14), qx(Math.atan(0.2)));
  const rotate = (axis, angle) => [...mul(axis, Math.sin(angle * 0.5)), Math.cos(angle * 0.5)];
  const axis = (x, y, z) => unit(add(mul(radial, x), add(mul(forward, y), mul(normal, z))));
  const phalanges = [
    ['3350', '3327', '3198'],
    ['3322', '3303', '3193'],
    ['3325', '3306', '3196'],
    ['3326', '3292', '3197'],
    ['3323', '3304', '3194'],
  ];
  const fingers = [
    [21, [-0.273, 0.87, 0.036], [-0.302, 0.844, 0.056], [-0.314, 0.816, 0.07]],
    ...S.ReachBinding.digits,
  ];
  const tips = [
    [-0.321, 0.799, 0.081],
    [-0.306, 0.742, 0.095],
    [-0.276, 0.733, 0.104],
    [-0.248, 0.745, 0.103],
    [-0.223, 0.756, 0.091],
  ];
  const chains = fingers.map(([id, ...p], d) => {
    const pivots = [...p, tips[d]];
    const segments = pivots.slice(0, 3).map((a, j) => {
      const b = pivots[j + 1],
        v = sub(b, a),
        dir = unit(v);
      return { a, b, v, dir, len: norm(v), id: id + j, key: 'FJ' + phalanges[d][j] };
    });
    return { id, pivots, segments, channels: S.HandSignals.digitChannels[d] };
  });
  const rigid = new Map(chains.flatMap((c) => c.segments.map((s) => [s.key, s.id])));
  function pose(angles, base = stand, target = origin) {
    const a = angles,
      bones = new Float32Array(S.ReachBinding.joints * 8);
    function set(id, q, at, goal) {
      const t = transform(q, at, goal);
      bones.set(t, id * 8);
      return t;
    }
    set(arm, base, wrist, target);
    const q = qmul(base, qmul(rotate(normal, a[21] * DEG), rotate(radial, a[20] * DEG)));
    const hand = set(palm, q, wrist, target);
    const joints = [];
    const curled =
      smooth(26, 54, Math.min(a[4], a[7])) * smooth(34, 67, Math.min(a[5], a[8])) * smooth(-19, 7, a[0]);
    // Abduction is a relative angle. Distribute it across the four rays,
    // attenuating splay as the MCPs close. Limit drift of the central ray.
    const openness = (i) => 1 - 0.92 * smooth(13, 60, a[i]);
    const gaps = [10, 14, 18].map(
      (i, j) =>
        clip(-a[i], 0, 42) * (0.14 + 0.57 * Math.min(openness([4, 7, 11][j]), openness([7, 11, 15][j]))),
    );
    const spread = [gaps[0], 0, -gaps[1], -gaps[1] - gaps[2]];
    const balance = (spread[0] + spread[2] + spread[3]) * 0.25;
    const fold = smooth(28, 65, (a[5] + a[8] + a[12] + a[16]) * 0.25);
    const oppose = clip((a[0] + 8) / 90 + fold * smooth(-28, 16, a[0]) * 0.35, -0.3, 1);
    for (let d = 0; d < 5; d++) {
      const { segments, channels, pivots } = chains[d];
      let anchor = point(hand, pivots[0]),
        flex = 0;
      const posed = [anchor];
      for (let j = 0; j < 3; j++) {
        const { id, a: rest, b, v } = segments[j];
        let rot;
        if (d === 0) {
          // Thumb rotation is about the first metacarpal in an oblique plane.
          // An approximate opposition arc changes both the ray and its roll.
          const s = oppose,
            side = clip((a[3] - 4) * 0.017, -0.1, 0.28);
          const direction =
            j === 0
              ? axis(0.86 - 0.94 * s + side, 0.8 - 0.12 * s, 0.39 + 0.77 * s)
              : j === 1
                ? axis(0.48 - 1.12 * s + side, 0.98 - 0.12 * s, 0.24 - 0.16 * s)
                : axis(0.3 - 0.99 * s + side, 0.98 - 0.18 * s, 0.16 - 0.14 * s);
          // As the index and middle fingers close, rotate the saddle joint
          // and place the thumb outside the curved rays. A single continuous
          // posture rule for all actions, without action IDs or object labels.
          const around =
            j === 0 ? axis(0.39, 0.462, 0.849) : j === 1 ? axis(-0.046, 0.61, 0.87) : axis(-0.38, 0.49, 0.87);
          const open = unit(mix(direction, around, curled));
          if (j > 0) flex += a[j];
          const hinge = unit(cross(open, axis(-0.92, 0.16, 0.3 - 0.55 * s)));
          rot = qmul(rotate(hinge, DEG * flex), qmul(rotate(open, s * 0.32 + curled * 0.69), swing(v, open)));
        } else {
          const fan = clip(spread[d - 1] - balance, -23, 25) + [0, 4, 1, -1.6, -6][d];
          const open = turn(rotate(normal, -fan * DEG), forward);
          flex += a[channels[j]];
          const hinge = unit(cross(open, normal));
          rot = qmul(rotate(hinge, flex * DEG), swing(v, open));
        }
        const t = set(id, qmul(q, rot), rest, anchor);
        anchor = point(t, b);
        posed.push(anchor);
      }
      joints.push(posed);
    }
    joints.push([target]);
    return { bones, joints, activity: false, signal: [], gap: 1000 * norm(sub(joints[0][3], joints[1][3])) };
  }

  // Reuse the body's exposed skin. Weld coincident vertices first so the
  // smoother sees the same vertex on both sides of an atlas seam. One Loop
  // step on this small crop avoids subdividing the entire 1.7 m body.
  function exterior() {
    const { layers, parts } = S.Body.anatomy();
    const { vertices: v, indices: f } = layers[0];
    const arms = R.skinArms(layers[0]);
    const p = parts.find((q) => q.key === 'FJ2810'),
      map = new Map(),
      lookup = new Map();
    const pts = [],
      adj = [],
      edges = new Map(),
      tri = [];
    function get(k) {
      if (map.has(k)) return map.get(k);
      const i = 12 * k,
        tag = v[i] + '/' + v[i + 1] + '/' + v[i + 2];
      if (!lookup.has(tag)) {
        lookup.set(tag, pts.length);
        adj.push(new Set());
        pts.push([v[i], v[i + 1], v[i + 2], v[i + 11]]);
      }
      const index = lookup.get(tag);
      map.set(k, index);
      return index;
    }
    function mid(a, b, c) {
      adj[a].add(b);
      adj[b].add(a);
      const key = 1e6 * Math.min(a, b) + Math.max(a, b);
      if (!edges.has(key)) edges.set(key, { a, b, neighbors: [], n: edges.size });
      const edge = edges.get(key);
      edge.neighbors.push(c);
      return -edge.n - 1;
    }
    function inHand(i) {
      return arms[i / 12] && v[i] < 0 && v[i + 1] > 0.68 && v[i + 1] < 1.155 && (v[i + 10] & 4095) === p.id;
    }
    for (let j = 0; j < f.length; j += 3) {
      if (!inHand(12 * f[j]) || !inHand(12 * f[j + 1]) || !inHand(12 * f[j + 2])) continue;
      const a = get(f[j]),
        b = get(f[j + 1]),
        c = get(f[j + 2]);
      if (a === b || b === c || c === a) continue;
      const u = mid(a, b, c),
        w = mid(b, c, a),
        h = mid(c, a, b);
      tri.push(a, u, h, b, w, u, c, h, w, u, w, h);
    }
    const n = pts.length + edges.size,
      positions = new Float32Array(3 * n),
      uvs = new Float32Array(2 * n);
    function store(i, v) {
      positions.set(v.slice(0, 3), i * 3);
      uvs[2 * i + 1] = v[3];
    }
    for (let i = 0; i < pts.length; i++) {
      const beta = adj[i].size < 4 ? 3 / 16 : 3 / (8 * adj[i].size);
      const row = pts[i].slice();
      for (const j of adj[i]) for (let k = 0; k < 3; k++) row[k] += beta * (pts[j][k] - pts[i][k]);
      store(i, row);
    }
    for (const { a, b, neighbors, n: id } of edges.values()) {
      const row = pts[a].map((v, k) => (v + pts[b][k]) * 0.5);
      if (neighbors.length === 2)
        for (let j = 0; j < 3; j++)
          row[j] += 0.125 * (pts[neighbors[0]][j] + pts[neighbors[1]][j] - 2 * row[j]);
      store(id + pts.length, row);
    }
    const indices = Uint32Array.from(tri, (v) => (v < 0 ? pts.length - v - 1 : v));
    return { n, id: p.id, key: p.key, geometry: { positions, indices, uvs } };
  }
  function skinNormals(v, f, offset) {
    for (let j = offset * 12; j < v.length; j += 12) v[j + 3] = v[j + 4] = v[j + 5] = 0;
    for (let j = 0; j < f.length; j += 3) {
      const a = 12 * f[j],
        b = 12 * f[j + 1],
        c = 12 * f[j + 2];
      const x = v[b] - v[a],
        y = v[b + 1] - v[a + 1],
        z = v[b + 2] - v[a + 2],
        u = v[c] - v[a],
        w = v[c + 1] - v[a + 1],
        r = v[c + 2] - v[a + 2];
      const nx = y * r - z * w,
        ny = z * u - x * r,
        nz = x * w - y * u;
      for (let k = j; k < j + 3; k++) {
        const i = 12 * f[k];
        v[i + 3] += nx;
        v[i + 4] += ny;
        v[i + 5] += nz;
      }
    }
    for (let j = offset * 12; j < v.length; j += 12) {
      const x = v[j + 3],
        y = v[j + 4],
        z = v[j + 5];
      const s = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      v[j + 3] *= s;
      v[j + 4] *= s;
      v[j + 5] *= s;
    }
  }

  // Fit tissue weights to the rest chains, including oblique joint planes.
  // Harmonic relaxation is over connected edges, so close but unconnected
  // fingers do not pull one another. Never diffuse a rigid bone.
  function nearest(p, only) {
    let min = Infinity,
      ray = 0;
    for (let d = 0; d < chains.length; d++) {
      if (only >= 0 && only !== d) continue;
      for (const { a, v, len } of chains[d].segments) {
        const x = p[0] - a[0],
          y = p[1] - a[1],
          z = p[2] - a[2];
        const t = clip((x * v[0] + y * v[1] + z * v[2]) / (len * len), 0, 1);
        const sq = (x - v[0] * t) ** 2 + (y - v[1] * t) ** 2 + (z - v[2] * t) ** 2;
        if (sq < min) {
          min = sq;
          ray = d;
        }
      }
    }
    return ray;
  }
  function couple(point, d) {
    const p = chains[d],
      s = p.segments;
    const f = d === 0 ? dot(sub(point, s[0].a), s[0].dir) : dot(sub(point, s[0].a), forward);
    if (f < 0.014) return [palm, s[0].id, smooth(-0.014, 0.014, f)];
    const d1 = dot(sub(point, s[1].a), unit(add(s[0].dir, s[1].dir)));
    if (d1 < 0.012) return [s[0].id, s[1].id, smooth(-0.01, 0.01, d1)];
    const d2 = dot(sub(point, s[2].a), unit(add(s[1].dir, s[2].dir)));
    return [s[1].id, s[2].id, smooth(-0.007, 0.007, d2)];
  }
  // At the thumb base, a single transverse threshold would include
  // thenar skin in the forearm. Blend using distance to its own ray.
  function thumbShare(p) {
    const first = chains[0].segments[0],
      v = sub(p, first.a);
    const f = dot(v, first.dir),
      r = norm(sub(v, mul(first.dir, f)));
    const base = smooth(-0.006, 0.027, f) * (1 - smooth(0.008, 0.035, r));
    const side = -p[0] + 0.48 * (p[2] - 0.059) + 0.47 * (p[1] - 0.821);
    // The index and thumb are less than a centimetre apart in parts
    // of this crop. Retain the clear gap between their rest surfaces.
    const web = smooth(0.814, 0.85, p[1]),
      thumb = smooth(0.303, 0.312, side);
    const taper = web + (1 - web) * thumb;
    return taper * (1 - (1 - base) * (1 - smooth(0.032, 0.068, f)));
  }
  function bind(layer, ranges, byId) {
    const { vertices: v, indices: f, count } = layer;
    const extra = [],
      links = [];
    const w = new Uint8Array(count * 8),
      ids = [arm, palm, ...chains.flatMap((q) => q.segments.map((t) => t.id))];
    for (const [key, { id, first, n, offset, end, type }] of ranges) {
      const part = byId[id],
        name = part.name;
      if (type === 3) {
        const k = rigid.get(key) ?? (/radius|ulna/i.test(name) ? arm : palm);
        for (let i = first; i < first + n; i++) {
          w[8 * i] = k;
          w[8 * i + 4] = 255;
        }
        continue;
      }
      const specific = /pollicis|thumb/i.test(name)
        ? 0
        : /index|indicis/i.test(name)
          ? 1
          : /middle finger/i.test(name)
            ? 2
            : /ring finger/i.test(name)
              ? 3
              : /little finger|digiti minimi/i.test(name)
                ? 4
                : -1;
      const adj = Array.from({ length: n }, () => []);
      for (let j = offset; j < end; j += 3)
        for (let k = 0; k < 3; k++) {
          const a = f[j + k] - first,
            b = f[j + ((k + 1) % 3)] - first;
          adj[a].push(b);
          adj[b].push(a);
        }
      const m = ids.length,
        weights = new Float32Array(n * m);
      for (let i = 0; i < n; i++) {
        const s = (first + i) * 12;
        const p = [v[s], v[s + 1], v[s + 2]];
        const armWeight = smooth(0.858, 0.913, p[1]);
        weights[m * i] = armWeight;
        if (armWeight === 1) continue;
        let d = nearest(p, specific);
        if (!d && p[1] < 0.814 && thumbShare(p) === 0) d = 1;
        const [a, b, t] = couple(p, d);
        const portion = (1 - armWeight) * (d ? 1 : thumbShare(p));
        weights[m * i + 1] = 1 - armWeight - portion;
        weights[m * i + ids.indexOf(a)] += portion * (1 - t);
        weights[m * i + ids.indexOf(b)] += portion * t;
      }
      const original = weights.slice(),
        skin = type === 30,
        passes = skin ? 52 : 14;
      for (let pass = 0; pass < passes; pass++)
        for (let i = 0; i < n; i++) {
          const neighbors = adj[i],
            base = i * m;
          if (!neighbors.length || original[base] === 1) continue;
          const y = v[12 * (first + i) + 1];
          const pin = skin ? 0.026 + 0.23 * (1 - smooth(0.799, 0.831, y)) : 0.95;
          for (let k = 0; k < m; k++) {
            let sum = pin * original[base + k];
            for (let j = 0; j < neighbors.length; j++) sum += weights[neighbors[j] * m + k];
            weights[base + k] = sum / (pin + neighbors.length);
          }
        }
      for (let i = 0; i < n; i++) {
        let a = -1,
          b = -1,
          c = -1,
          x = 0,
          y = 0,
          z = 0;
        for (let k = 0; k < m; k++) {
          const p = weights[i * m + k];
          if (p > x) {
            c = b;
            z = y;
            b = a;
            y = x;
            a = k;
            x = p;
          } else if (p > y) {
            c = b;
            z = y;
            b = k;
            y = p;
          } else if (p > z) {
            c = k;
            z = p;
          }
        }
        // Keep the continuous field around the thenar web. Truncating
        // near-equal fourth and fifth influences can open a visible ridge.
        if (skin && x + y + z < 0.999) {
          const start = links.length;
          for (let k = 0; k < m; k++)
            if (weights[i * m + k] > 0.00002) links.push(ids[k] * 8, weights[i * m + k]);
          extra.push((first + i) * 12, start, links.length);
        }
        const index = 8 * (first + i),
          scale = 255 / (x + y + z);
        w[index] = ids[a];
        w[index + 1] = ids[b] ?? 0;
        w[index + 2] = ids[c] ?? 0;
        w[index + 5] = Math.round(scale * y);
        w[index + 6] = Math.round(scale * z);
        w[index + 4] = 255 - w[index + 5] - w[index + 6];
      }
    }
    return { primary: w, extra: new Uint32Array(extra), links: new Float32Array(links) };
  }

  // For vertices spanning more than three joints, restore the full dual
  // quaternion blend before recomputing surface normals.
  function correctSkin(out, v, poses, { extra, links }) {
    const q = new Float64Array(8);
    for (let i = 0; i < extra.length; i += 3) {
      const a = extra[i];
      q.fill(0);
      for (let j = extra[i + 1]; j < extra[i + 2]; j += 2) {
        const k = links[j],
          t = links[j + 1];
        for (let l = 0; l < 8; l++) q[l] += t * poses[k + l];
      }
      const [x, y, z, w, m, n, o, r] = q;
      const s = 2 / (x * x + y * y + z * z + w * w);
      const px = v[a],
        py = v[a + 1],
        pz = v[a + 2];
      const u = y * pz - z * py + px * w + m,
        vv = z * px - x * pz + py * w + n,
        h = x * py - y * px + pz * w + o;
      out[a] = px + s * (y * h - z * vv + w * m - r * x);
      out[a + 1] = py + s * (z * u - x * h + w * n - r * y);
      out[a + 2] = pz + s * (x * vv - y * u + w * o - r * z);
    }
  }
  function tissueEdges(vertices, indices, start) {
    const ends = [],
      rest = [];
    for (let i = 0; i < indices.length; i++) {
      const a = indices[i],
        b = indices[i % 3 === 2 ? i - 2 : i + 1];
      if (a > b || a < start || vertices[12 * a + 1] > 0.925) continue;
      const u = 12 * a,
        v = 12 * b;
      const d = Math.hypot(
        vertices[u] - vertices[v],
        vertices[u + 1] - vertices[v + 1],
        vertices[u + 2] - vertices[v + 2],
      );
      if (d < 0.00005) continue;
      ends.push(u, v);
      rest.push(d);
    }
    const e = new Uint32Array(ends),
      lengths = new Float32Array(rest);
    // Limit local stretching/compression from the field at the mobile web.
    // Positions are always rebuilt from the atlas at the requested time.
    // These geometric passes have no inertia and yield no force estimate.
    return function project(v) {
      for (let k = 0; k < 5; k++)
        for (let j = 0; j < lengths.length; j++) {
          const a = e[2 * j],
            b = e[2 * j + 1],
            d = lengths[j];
          const x = v[a] - v[b],
            y = v[a + 1] - v[b + 1],
            z = v[a + 2] - v[b + 2];
          const dd = x * x + y * y + z * z;
          if (dd === 0 || (dd < 1.1025 * d * d && dd > 0.9025 * d * d)) continue;
          const u = 0.44 * (1 - (d * (dd > d * d ? 1.05 : 0.95)) / Math.sqrt(dd));
          v[a] -= u * x;
          v[b] += u * x;
          v[a + 1] -= u * y;
          v[b + 1] += u * y;
          v[a + 2] -= u * z;
          v[b + 2] += u * z;
        }
    };
  }

  // A skin cut uses a rest-space radial coordinate, so the edge travels
  // with the hand as it bends. The source masks of deeper structures stay
  // intact, including their exact part IDs.
  function group(p) {
    if (p.layer === 0) return 30;
    if (p.layer === 7) return 8;
    if (p.group === 'tendon') return 28;
    if (p.layer === 2) return 3;
    return 29;
  }
  function color(p, type, y) {
    if (type === 3) return 0xefd8b2;
    if (type === 28) return 0xccbd9f;
    if (type === 30) return 0xe0a27e;
    if (type === 8) return p.group === 'arteries' ? 0xe94533 : 0x4085ca;
    // For extrinsic muscles the narrow distal extensions contain tendon
    // tissue. Blend an ivory sheen with the muscle using a geometric mask.
    const t = p.bounds.max[1] > 0.94 && p.key !== 'FJ1503' ? 1 - smooth(0.892, 0.965, y) : 0;
    return (Math.round(179 + 52 * t) << 16) + (Math.round(59 + 148 * t) << 8) + Math.round(47 + 127 * t);
  }
  function build() {
    const bytes = handRecords ? Uint8Array.from(atob(handRecords), (c) => c.charCodeAt(0)) : null;
    const parts = [...S.AtlasRenderer.studySurfaces(keys, bytes), exterior()];
    const { byId } = S.Body.anatomy();
    const count = parts.reduce((n, p) => n + p.n, 0),
      vertices = new Float32Array(count * 12);
    const indices = new Uint32Array(parts.reduce((n, p) => n + p.geometry.indices.length, 0)),
      ranges = new Map();
    let first = 0,
      offset = 0;
    for (const p of parts) {
      const q = byId[p.id];
      if (q?.key !== p.key) throw Error('Right hand atlas ID mismatch');
      const { positions: v, normals, indices: f, uvs } = p.geometry,
        type = group(q);
      for (let j = 0; j < p.n; j++) {
        const i = 12 * (j + first);
        for (let k = 0; k < 3; k++) {
          vertices[i + k] = vertices[i + 6 + k] = v[3 * j + k];
          vertices[i + 3 + k] = normals?.[3 * j + k] ?? 0;
        }
        if (type === 8) vertices[i + 6] = q.group === 'arteries' ? 1 : 0;
        vertices[i + 9] = color(q, type, v[3 * j + 1]);
        vertices[i + 10] = p.id + 4096 * type;
        vertices[i + 11] = 0.29 + 0.71 * uvs[2 * j + 1];
      }
      for (let j = 0; j < f.length; j++) indices[offset + j] = first + f[j];
      ranges.set(p.key, { id: p.id, first, n: p.n, offset, end: offset + f.length, type });
      offset += f.length;
      first += p.n;
    }
    const source = { vertices, indices, count, triangles: indices.length / 3 };
    const field = bind(source, ranges, byId),
      weights = field.primary;
    const filters = {
      skin: (t) => t === 30,
      cut: () => true,
      deep: (t) => t !== 30,
      blood: (t) => t === 3 || t === 8,
      bone: (t) => t === 3,
    };
    const layers = Object.fromEntries(
      modes.map((mode) => {
        const runs = [...ranges.values()].filter((r) => filters[mode](r.type));
        const f = new Uint32Array(runs.reduce((n, r) => n + r.end - r.offset, 0));
        let i = 0;
        for (const r of runs) {
          f.set(indices.subarray(r.offset, r.end), i);
          i += r.end - r.offset;
        }
        return [mode, { count, indices: f, triangles: f.length / 3 }];
      }),
    );
    const start = ranges.get('FJ2810').first;
    skinNormals(vertices, layers.skin.indices, start);
    const relax = tissueEdges(vertices, layers.skin.indices, start);
    let previous,
      transformed,
      revision = 0;
    function frame(angles, mode = 'cut', cut = 50) {
      const id = angles.join('/') + '/' + mode;
      if (previous !== id) {
        const current = pose(angles),
          out = R.deform(source, current, 0, 0, weights).vertices;
        if (mode === 'skin' || mode === 'cut') {
          correctSkin(out, vertices, current.bones, field);
          relax(out);
          skinNormals(out, layers.skin.indices, start);
        }
        transformed = { ...current, layer: { ...layers[mode], vertices: out }, revision: ++revision };
        previous = id;
      }
      return {
        ...transformed,
        proximal: 1.071,
        plane: [0, 0, 0, mode === 'cut' ? 0.203 + cut * 0.00136 : 1],
      };
    }
    return { source, weights, ranges, layers, frame };
  }

  // Distal coordinates (mm in the reference mesh) for simulated nail beds,
  // pads and flexion lines. These are visual landmarks, unrelated to any
  // participant's biometric records. The same frame survives all poses.
  const nailBeds = [
    [4.6, 23.7, -3.8, 6.5, 8.0],
    [4.1, 23.4, 2.8, 5.7, 7.55],
    [3.3, 21.6, 2.2, 5.8, 7.9],
    [2.8, 20.8, 1.8, 5.3, 7.45],
    [-0.7, 18.3, 3.5, 4.3, 6.2],
  ];
  const vectorGL = (v) => 'vec3(' + v.map((x) => x.toFixed(6)).join(',') + ')';
  function creases() {
    return chains
      .map(({ segments }, d) => {
        const distal = segments[2],
          tip = distal.a,
          long = distal.dir;
        const ref = d === 0 ? unit([1, 0, 0.22]) : normal;
        const across = unit(cross(long, ref)),
          inside = unit(cross(across, long));
        const [x, y, z, w, l] = nailBeds[d];
        const fold = segments
          .slice(1)
          .map(({ a, dir }, j) => {
            const v = unit(add(dir, segments[j].dir));
            const side = unit(cross(v, ref));
            const toward = unit(cross(side, v));
            return `
       {
         vec3 delta=p-${vectorGL(mul(a, 1000))};
         float u=dot(delta,${vectorGL(side)});
         float h=dot(delta,${vectorGL(toward)});
         float t=dot(delta,${vectorGL(v)})+.028*u*u+1.3*noiseA;
         float sideMask=(1.-smoothstep(5.,9.4,abs(u)))*(1.-smoothstep(10.,14.,abs(h)));
         float twin=min(abs(t),.87*abs(t+2.3)+.22);
         float roll=1.-smoothstep(.15,.84+aa,twin);
         float shade=(1.-smoothstep(.1,2.2+aa,twin));
         reliefFold=max(reliefFold,sideMask*roll);
         crease=max(crease,(roll*.66+shade*.34)*sideMask*mix(.7,1.,smoothstep(-4.,3.,h)));
         knuckle=max(knuckle,sideMask*(1.-smoothstep(2.,11.,abs(t))));
       }`;
          })
          .join('');
        return `
      {
        vec3 q=p-${vectorGL(mul(tip, 1000))};
        vec3 localPad=vec3(dot(q,${vectorGL(across)}),dot(q,${vectorGL(long)}),dot(q,${vectorGL(inside)}))-${vectorGL([x, y, z])};
        float d=dot(localPad,localPad);
        if(d<nearestPad){pad=localPad;nearestPad=d;sizePad=vec2(${w.toFixed(3)},${l.toFixed(3)});}
        ${fold}
      }`;
      })
      .join('');
  }
  const material = String.raw`
 if(kind==30.){
   vec3 p=1000.*fibre;
   float aa=min(1.8,footprint*720.);
   float noiseA=rough(.19*p+3.6)-.5;
   float hueBand=rough(.037*p+5.3)-.5;
   float tiny=rough(1.4*p+1.1*noiseA)-.5;
   float grainA=rough(.57*p+noiseA)-.5;
   vec3 pad=vec3(0.);
   vec2 sizePad=vec2(1.);
   float nearestPad=1e6,crease=0.,knuckle=0.,reliefFold=0.;
   if(p.y<858.){${creases()}}
   // Rounded distal plate, pale free edge and lunula.
   float dome=.028*pad.x*pad.x;
   vec2 box=abs(vec2(pad.x+.05*pad.y,pad.y+dome))-(sizePad-vec2(2.7));
   float edgeNail=length(max(box,vec2(0.)))+min(0.,max(box.x,box.y))-2.7;
   float dorsal=1.-smoothstep(-2.8,-1.2,pad.z);
   float nail=(1.-smoothstep(-.28-aa,.19+aa,edgeNail))*dorsal;
   float nailBed=(1.-smoothstep(.0,.68+aa,abs(edgeNail-.13)))*dorsal;
   float tip=smoothstep(sizePad.y-1.55-aa,sizePad.y-.87+aa,pad.y+dome);
   float moon=1.-smoothstep(3.6,4.2+aa,length(vec2(pad.x*.76,pad.y+sizePad.y+1.85)));
   float digit=1.-smoothstep(9.,17.,sqrt(nearestPad));
   float swirl=length(vec2(pad.x+.055*pad.y,.66*pad.y-1.7));
   float microRidge=sin(swirl*12.25+.43*noiseA)*digit*smoothstep(1.,4.,pad.z);
   // The three palm creases follow the thenar eminence and metacarpals.
   vec2 s=vec2(-p.x-258.-.14*(879.-p.y),878.-p.y);
   float x=s.x;
   float y=s.y+1.45*noiseA+.41*grainA;
   float palmMask=smoothstep(36.,57.,p.z)*(1.-smoothstep(29.,46.,abs(x)));
   float line1=abs(y-60.7+.018*(x+13.)*(x+13.)-.19*x)+max(0.,x-8.);
   float line2=abs(y-48.8-.007*x*x-.22*x)+max(0.,-x-20.);
   float line3=abs(x-6.-.0172*(y-29.)*(y-29.))+max(0.,abs(y-34.)-23.);
   float palmLine=min(min(line1,line2),line3);
   float arc=1.-smoothstep(.14,1.02+aa,palmLine);
   float ripple=sin(6.3*(p.y-.21*p.x)+4.1*noiseA+.21*p.z)*palmMask;
   float wristLine=p.y-883.+.122*(p.x+251.)+.104*p.z+1.5*noiseA;
   float wristMark=1.-smoothstep(.02,1.+aa,min(abs(wristLine),abs(wristLine-3.6)+.34));
   float wristTone=wristMark*smoothstep(15.,39.,p.z);
   crease=max(crease,max(.43*arc*palmMask,.46*wristTone));
   reliefFold=max(reliefFold,max(arc*palmMask,wristTone));
   vec3 plate=mix(vec3(.885,.58,.51),vec3(.985,.881,.755),.82*tip+.40*moon);
   float tint=clamp(.5+.59*hueBand+.25*noiseA+.21*palmMask,0.,1.);
   vec3 skinTint=mix(vec3(.755,.433,.307),vec3(.98,.716,.56),tint);
   skinTint=mix(skinTint,vec3(.90,.48,.38),.41*digit+.30*knuckle);
   skinTint*=1.-vec3(.20,.29,.31)*(crease+.64*nailBed);
   color=mix(skinTint,plate,nail);
   grain=mix(.058*noiseA+.056*grainA*fine+.083*tiny*closeUp+.023*microRidge,.021*grainA,nail);
   relief=.000072*tiny*closeUp+.000017*(microRidge+.65*ripple)*closeUp-.00017*reliefFold*fine;
   relief+=.00041*nail-.00018*nailBed;
   spec=mix(.127,.265,nail);power=mix(29.,86.,nail);scatter=mix(.205,.105,nail);
 }
`;
  let mesh;
  S.HandMesh = Object.freeze({
    modes,
    material,
    chains,
    wrist,
    pose,
    skinNormals,
    mesh: () => (mesh ??= build()),
  });
})(globalThis.HWMStudio);
