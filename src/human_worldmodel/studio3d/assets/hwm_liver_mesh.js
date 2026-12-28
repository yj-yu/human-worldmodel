/* Spatially curved human liver section in µm. This original schematic uses
 * published scales and the explicit assumptions in tools/atlas/LIVER.md. */
(function (S) {
  'use strict';
  const M = S.MicroMesh,
    L = S.Liver,
    V = S.Math.Vec3,
    { clamp } = S.Math;
  const { sin, cos, PI, hypot, sqrt, abs, max, min, floor } = Math;
  const tau = 2 * PI,
    R = L.anatomy.radius;
  const K = Object.freeze({
    tissue: 10,
    nucleus: 11,
    core: 12,
    edge: 13,
    vein: 14,
    portal: 15,
    artery: 16,
    bile: 17,
    lumen: 18,
    wall: 19,
    sinus: 20,
    venule: 21,
    blood: 22,
    amber: 23,
    canal: 24,
    plasma: 25,
    endo: 26,
    endon: 27,
    lipid: 28,
    nucleolus: 29,
    mito: 30,
    glycogen: 31,
    er: 32,
    stroma: 33,
    kupffer: 34,
    thread: 35,
    chromatin: 36,
    membrane: 37,
    microvillus: 38,
    matrix: 39,
    crista: 40,
    beta: 41,
    glucan: 42,
    residue: 43,
    linkTip: 44,
    fork: 45,
    glycogenin: 46,
    reticulum: 47,
    cistern: 48,
    solute: 49,
  });
  function random(seed) {
    let x = seed >>> 0;
    return () => {
      x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
      return x / 4294967296;
    };
  }
  const point = (x, y, z = 0) => [x, y, z];
  const offset = (p, x, y, z) => [p[0] + x, p[1] + y, p[2] + z];
  const lerp = (p, q, t) => [0, 1, 2].map((i) => (1 - t) * p[i] + t * q[i]);
  const draw = (mesh, tint = 0, marked = false) => ({
    mesh,
    fixed: true,
    pose: { ...M.identity, tint, marked },
  });
  const each = (n, f) => Array.from({ length: n }, (_, i) => f(i / n, i));
  // Mean centre-to-vertex distance is 595 µm. Geometry stays independent
  // of the selected protein and body clock.
  const portals = [1.02, 0.89, 1.08, 0.95, 1.03, 1.03].map((scale, i) => {
    const a = [0.13, 1.17, 2.06, 3.22, 4.14, 5.18][i];
    return point(cos(a) * R * scale, sin(a) * R * scale);
  });
  function triad(i) {
    const center = portals[i],
      angle = Math.atan2(center[1], center[0]);
    const slot = (side) =>
      offset(center, -side * sin(angle) + 5 * cos(angle), side * cos(angle) + 5 * sin(angle), 0);
    return [center, slot(44), slot(-43)];
  }
  const anchors = portals.flatMap((_, i) => triad(i));
  function coordinate(x, y) {
    const cv = hypot(x, y);
    const pv = min(...portals.map((p) => hypot(x - p[0], y - p[1])));
    return cv / (cv + pv);
  }
  function inside(x, y, margin = 0) {
    for (let i = 0; i < 6; i++) {
      const a = portals[i],
        b = portals[(i + 1) % 6];
      if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) > margin * hypot(b[0] - a[0], b[1] - a[1]))
        continue;
      return false;
    }
    return true;
  }
  const height = (x, y) =>
    6 * sin(x * 0.023 + 0.1) * cos(y * 0.019) +
    3.2 * sin(y * 0.054 + 0.017 * x) +
    2.6 * cos(0.049 * x - 0.021 * y);
  function perimeter(q) {
    const t = 6 * (q - Math.floor(q));
    const i = Math.floor(t);
    return lerp(portals[i], portals[(i + 1) % 6], t - i);
  }
  // Accumulate distance once. Motion follows arc length, including changes
  // in slope. Orientation follows the transported frame.
  function path(points) {
    const knots = M.frames(points);
    let length = 0;
    const distance = points.map((p, i) => (i ? (length += V.length(V.sub(p, points[i - 1]))) : 0));
    if (!length || !Number.isFinite(length)) throw RangeError('liver-path');
    function sample(offset) {
      const s = clamp(offset, 0, length);
      let left = 0,
        right = distance.length - 1;
      while (right - left > 1) {
        const mid = (left + right) >> 1;
        if (distance[mid] > s) right = mid;
        else left = mid;
      }
      const u = (s - distance[left]) / (distance[right] - distance[left]);
      const p = knots[left],
        q = knots[right];
      const front = V.normalize(lerp(p.front, q.front, u)),
        up = V.normalize(V.cross(front, p.right));
      return { center: lerp(points[left], points[right], u), front, up, right: V.cross(up, front) };
    }
    return { points, length, sample };
  }

  function vessel(b, kind, points, radius, wall, sides, open = false, wobble = 0) {
    const rails = M.frames(points),
      n = rails.length - 1;
    const ring = (u, v, inner) => {
      const i = Math.round(v * n);
      const ang = (open ? PI : tau) * u + (open ? PI : 0);
      const r =
        radius * (1 + wobble * (0.48 * sin(3 * ang + v * 5) + 0.52 * cos(4.4 * v - ang))) -
        (inner ? wall : 0);
      return [M.point(rails[i], cos(ang) * r, sin(ang) * r), inner ? K.lumen : kind, inner ? 0.81 : 1, v];
    };
    b.patch(sides, n, (u, v) => ring(u, v, false), !open);
    b.patch(sides, n, (u, v) => ring(u, v, true), !open, 0, true);
    for (const side of [0, 1]) {
      b.patch(
        sides,
        4,
        (u, v) => {
          const outer = ring(u, side, false)[0],
            inner = ring(u, side, true)[0];
          const p = lerp(outer, inner, v);
          return [
            V.scaleAndAdd(p, rails[side * n].front, (side ? 1 : -1) * wall * 0.18 * sin(PI * v)),
            kind,
            1.13,
            v,
          ];
        },
        !open,
        0,
        !side,
      );
    }
    if (open) {
      for (const side of [0, 1])
        b.patch(
          1,
          n,
          (u, v) => [lerp(ring(side, v, false)[0], ring(side, v, true)[0], u), kind, 1.1, v],
          false,
          0,
          !!side,
        );
    }
  }
  // One irregular rounded hepatocyte. A shallow bowl surrounds each
  // cut nucleus and contact edges are darker than the exposed centre.
  function parenchyma(b, p, r, seed, low, show = true, thin = false) {
    const phi = seed * tau;
    const pole = low ? 4 : 6;
    const n = thin ? (low ? 7 : 12) : low ? 9 : 18;
    b.patch(
      n,
      pole,
      (u, v) => {
        const a = tau * u + phi * 0.09;
        const w = PI * (v - 0.5);
        const h = M.power(sin(w), 0.68);
        const bulge = M.power(cos(w), 0.67);
        const radius =
          bulge * (1 - 0.042 * cos(6 * a) + 0.062 * sin(3 * a + phi) + 0.032 * sin(5 * a - phi * 2));
        const x = radius * cos(a),
          y = radius * sin(a);
        const dh = show && h > 0 ? 0.12 * Math.exp(-3 * radius * radius) : 0;
        const q = offset(p, x * r[0], y * r[1], (h - dh + 0.05 * x * sin(phi) + 0.07 * y * cos(phi)) * r[2]);
        return [q, K.tissue, (0.83 + 0.21 * seed) * (1 - 0.19 * abs(radius)), v];
      },
      true,
      3,
    );
    if (!show) return;
    const q = offset(p, r[0] * 0.235 * cos(phi), r[1] * 0.22 * sin(phi), r[2] * (thin ? 0.85 : 0.81));
    M.ball(
      b,
      K.nucleus,
      q,
      [r[0] * 0.355, r[1] * 0.342, r[2] * 0.29],
      thin ? (low ? 6 : 8) : low ? 7 : 14,
      thin ? (low ? 3 : 5) : low ? 4 : 8,
      0.88 + seed * 0.17,
    );
    if (!low && seed > 0.25)
      M.ball(b, K.nucleolus, offset(q, 1, 0, r[2] * 0.267), [1.1, 1.2, 0.65], 6, 4, 0.81);
  }
  function vesselTrunks(low) {
    const b = M.builder();
    const cv = each(25, (u) => point(5 * sin(4 * u - 0.5), -5 * cos(4 * u + 0.5), -145 + 177 * u));
    vessel(b, K.vein, cv, 43, 5.5, low ? 32 : 60, false, 0.08);
    for (let i = 0; i < 6; i++) {
      const group = triad(i);
      group.forEach((q, j) => {
        const kind = [K.portal, K.artery, K.bile][j];
        const p = each(19, (u) =>
          offset(q, 8 * sin(u * 3 + i) + u * 2, 9 * cos(u * 2 + i + j), -137 + u * (164 + 8 * sin(i * j))),
        );
        vessel(b, kind, p, [27, 12, 10][j], [4, 3, 3][j], low ? 16 : 26, false, j === 0 ? 0.15 : 0.08);
        if (j === 2) {
          // Portal bile duct wall in transverse section.
          const cap = p.at(-1);
          each(13, (u, n) =>
            M.ball(
              b,
              K.bile,
              offset(cap, 8.7 * cos(u * tau), 8.7 * sin(u * tau), 0.12),
              [1.62, 1.65, 1.56],
              6,
              3,
              0.88 + 0.2 * sin(n),
            ),
          );
        }
      });
    }
    return b.finish();
  }

  // Single compact section. A shallow support follows the cut relief. The
  // displayed thickness, outline, portal count and wall profiles are choices.
  function support(low) {
    const b = M.builder();
    const steps = low ? 96 : 204;
    const xy = (u, v) => {
      const [x, y] = perimeter(u),
        r = hypot(x, y);
      const s = 42 / r + v * (1 - 42 / r);
      return [s * x, s * y];
    };
    for (const z of [0, 1]) {
      b.patch(
        steps,
        low ? 10 : 19,
        (u, v) => {
          const [x, y] = xy(u, v);
          return [point(x, y, z ? height(x, y) * 0.65 - 13 : -101 + 5 * sin(43 * u) * v), K.core, 0.78, v];
        },
        true,
        0,
        !!z,
      );
    }
    b.patch(
      steps,
      14,
      (u, v) => {
        const [x, y] = xy(u, 1);
        const f = 1 + 0.006 * sin(41 * u + 3 * v) * sin(PI * v);
        return [
          point(f * x, f * y, (-101 + 5 * sin(43 * u)) * (1 - v) + v * (height(x, y) * 0.65 - 13)),
          K.edge,
          0.67 + 0.17 * v + 0.06 * sin(170 * u + 5 * v),
          v,
        ];
      },
      true,
    );
    const rand = random(113);
    for (let layer = 0; layer < 4; layer++) {
      const n = low ? 149 : 156;
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5 * (layer % 2)) / n;
        const [x, y] = perimeter(u);
        if (anchors.some((a) => hypot(x - a[0], y - a[1]) < 26)) continue;
        const z = -21.5 * layer - 23 + 4 * (rand() - 0.5) + 0.38 * height(x, y);
        M.ball(b, K.edge, point(x, y, z), [12, 11.3, 11.5], low ? 5 : 8, low ? 4 : 6, 0.68 + 0.31 * rand());
      }
    }
    return b.finish();
  }
  let sites;
  function surface() {
    if (sites) return sites;
    const rand = random(714);
    const cells = [];
    for (let j = -33; j <= 33; j++) {
      for (let i = -31; i <= 31; i++) {
        let x = 22.6 * (i + 0.5 * (j & 1)),
          y = 19.7 * j;
        x += 3.7 * sin(y * 0.023) + 2 * sin(x * 0.039) + 2.6 * (rand() - 0.5);
        y += 3.2 * cos(x * 0.024) + 2.7 * (rand() - 0.5);
        if (
          !inside(x, y, -2) ||
          hypot(x, y) < 54 ||
          anchors.some((p, h) => hypot(x - p[0], y - p[1]) < (h % 3 ? 20 : 33))
        )
          continue;
        const z = height(x, y) - 9 + 3 * (rand() - 0.5);
        const center = point(x, y, z),
          s = coordinate(x, y),
          zone = L.bin(s);
        const scale = 11.9 + 1.2 * rand();
        cells.push({
          point: point(x, y, z + 10),
          s,
          zone,
          center,
          scale,
          seed: rand(),
          nucleus: rand() > 0.23,
        });
      }
    }
    return (sites = cells);
  }
  function plates(low) {
    const cells = surface(),
      bands = each(5, () => M.builder());
    // Each cell owns a contiguous triangle range. The continuous lens can
    // replace just one shell with a cutaway without rebuilding the lobule.
    const spans = cells.map(({ center, zone, scale, seed, nucleus }) => {
      const band = bands[zone],
        first = band.indexCount();
      parenchyma(band, center, [scale, scale * 0.933, 10.9], seed, low, nucleus, true);
      return [first, band.indexCount()];
    });
    return { meshes: bands.map((b) => b.finish()), cells, spans };
  }
  // Rings have an increasing number of paths toward the periphery.
  // Shared junction coordinates keep every labelled branch connected. A
  // secondary arc links adjacent tributaries at irregular intervals.
  function plexus(low) {
    const rand = random(402);
    const red = M.builder(),
      blue = M.builder(),
      bile = M.builder();
    const spacing = L.anatomy.spacing;
    const rings = [0.077, 0.148, 0.219, 0.291, 0.36, 0.43, 0.502, 0.573, 0.645, 0.72, 0.79, 0.859, 0.934];
    const counts = rings.map((f) => Math.round((tau * R * f) / spacing));
    const nodes = rings.map((r, k) => {
      const m = counts[k];
      return each(m, (u, i) => {
        const a =
          u + 0.009 * sin(21 * u + 4.9 * r) + 0.004 * sin(5.4 * r + 1.17) + (0.42 * (rand() - 0.5)) / m;
        const edge = perimeter(a),
          s = r + 0.022 * (rand() - 0.5);
        const x = s * edge[0],
          y = s * edge[1];
        const z = (k ? height(x, y) : 0) + 2.1 + 8.5 * (rand() - 0.5);
        if (!k) {
          // Continue through the wall and end at the central lumen. The
          // trunk is slightly curved, even across this thin section.
          const t = (z + 145) / 177,
            length = hypot(x, y);
          return point(
            5 * sin(4 * t - 0.5) + (34 * x) / length,
            -5 * cos(4 * t + 0.5) + (34 * y) / length,
            z,
          );
        }
        return point(x, y, z);
      });
    });
    const weave = (a, b, amp, phase, n) => {
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        len = max(hypot(dx, dy), 1);
      return each(n + 1, (_, i) => {
        const t = i / n;
        if (!i) return a;
        if (i === n) return b;
        const drift = amp * sin(t * PI) * (sin(6 * t + phase) + 0.45 * sin(10 * t + phase));
        return offset(
          lerp(a, b, t),
          (-drift * dy) / len,
          (drift * dx) / len,
          0.56 * amp * sin(t * PI) * cos(t * 5 + phase),
        );
      });
    };
    const veins = [],
      trails = [],
      routes = [];
    const last = nodes.length - 1;
    for (let k = 1; k <= last; k++) {
      const n = counts[k],
        previous = counts[k - 1];
      const segments = [];
      for (let i = 0; i < n; i++) {
        const j = Math.round((i * previous) / n) % previous;
        const a = nodes[k][i],
          b = nodes[k - 1][j],
          phase = rand() * tau;
        const ps = weave(a, b, 3.7, phase, low ? 4 : 7);
        const radius = L.anatomy.diameter * 0.5 * (0.85 + 0.24 * rand());
        M.line(
          red,
          K.sinus,
          ps,
          (t) => radius * (1 + 0.095 * cos(t * tau + phase)),
          low ? 5 : 7,
          0.9 + rand() * 0.16,
          false,
        );
        if (rand() < 0.37 && k > 1) {
          const branch = weave(a, nodes[k][(i + 1) % n], 3.6, tau * rand(), low ? 3 : 6);
          M.line(red, K.sinus, branch, 3.36, low ? 5 : 7, 0.88, false);
        }
        if (!low || i % 2 === 0) M.ball(red, K.sinus, a, radius * 1.04, low ? 5 : 7, low ? 3 : 5, 0.94);
        segments.push({ ps, j });
      }
      veins.push(segments);
    }
    // The outer terminal supply arbor distributes portal blood and receives
    // a smaller arteriole. Lateral tributaries enter on either side.
    for (let i = 0; i < 6; i++) {
      const [p, a, d] = triad(i);
      const n = counts[last];
      const base = Math.round((n * i) / 6);
      const tip = V.scale(p, 0.88);
      tip[2] = 2;
      const join = lerp(p, tip, 0.71);
      M.line(
        red,
        K.artery,
        M.samples([a, offset(lerp(a, join, 0.43), 0, 0, 8), join], 5),
        (t) => 6.3 - 2.8 * t,
        low ? 7 : 11,
      );
      for (const side of [-1, 1]) {
        const supply = [p],
          drain = [d],
          branches = [];
        const end = Math.round((n * (i + 0.5 * side)) / 6);
        for (let j = base; ; j += side) {
          const slot = (n + j) % n;
          const root = nodes[last][slot];
          const edge = perimeter(j / n);
          const feed = lerp(root, edge, 0.57);
          feed[2] = height(feed[0], feed[1]) + 1;
          const out = offset(feed, 0, 1, 9);
          const stream = weave(feed, root, 2, rand() * tau, low ? 3 : 6);
          supply.push(feed);
          drain.push(out);
          M.line(blue, K.venule, stream, 4.45, low ? 5 : 8, 0.95, false);
          if (j !== base && (j - base) % 3 === 0) {
            const way = [...stream];
            let h = slot;
            for (let step = last - 1; step >= 0; step--) {
              const edge = veins[step][h];
              way.push(...edge.ps.slice(1));
              h = edge.j;
            }
            const thread = way
              .slice(0, -(low ? 2 : 4))
              .map((p, m) => offset(p, 4.5 * sin(0.5 * m), 3.9 * cos(0.29 * m), 6.7));
            const rev = [out, ...thread].reverse();
            M.line(bile, K.canal, rev, 1.12, low ? 4 : 6, 0.88);
            branches.push({ way, rev, until: 3 * (supply.length - 1) });
          }
          if (j === end) break;
        }
        const inflow = M.samples(supply, 3),
          outflow = M.samples(drain, 3);
        M.line(blue, K.venule, inflow, (t) => 12 - 7.6 * t, low ? 7 : 11, 0.98);
        M.line(bile, K.bile, outflow, (t) => 4.2 - 2.8 * t, low ? 6 : 9, 0.9);
        for (const { way, rev, until } of branches) {
          routes.push(path([...inflow.slice(0, until), ...way]));
          trails.push(path([...rev, ...outflow.slice(0, until).reverse()]));
        }
      }
      {
        // Terminal portal venule bridging the lateral branches.
        M.line(blue, K.venule, M.samples([p, join, nodes[last][base]], 4), (t) => 12 - 5 * t, low ? 7 : 10);
      }
    }
    return { sinus: red.finish(), vessels: blue.finish(), bile: bile.finish(), routes, trails };
  }

  function lobule(low = false) {
    return { plates: plates(low), base: support(low), ...plexus(low), trunks: vesselTrunks(low) };
  }
  function tint(marker, zone) {
    if (marker < 0) return 0;
    const measure = L.abundance(zone, marker);
    // Reserve zero for natural tissue and a separate neutral for absent data.
    return measure ? 6 + clamp(measure.mean, -2.5, 2.5) : 1;
  }
  function place(asset, route, dist, scale = 1, lift = 0, turn = 0) {
    const s = ((dist % route.length) + route.length) % route.length;
    const pose = route.sample(s);
    pose.center[2] += lift;
    if (turn) {
      const { right, front } = pose;
      pose.right = V.scaleAndAdd(V.scale(right, cos(turn)), front, sin(turn));
      pose.front = V.scaleAndAdd(V.scale(front, cos(turn)), right, -sin(turn));
    }
    return { mesh: asset, pose: { ...pose, scale, tint: 0 } };
  }
  function bead(kind, n = 8) {
    const b = M.builder();
    M.ball(b, kind, [0, 0, 0], 1, n, n - 2);
    return b.finish();
  }
  function overview(store, view, c, low) {
    const x = (store.lobule ??= lobule(low));
    const all = [];
    if (view.mode === 'lobule') {
      all.push(draw(x.base));
      x.plates.meshes.forEach((m, i) => all.push(draw(m, tint(c.marker, i), c.focus && i === c.zone)));
    }
    if (c.vessels || view.mode === 'vessels') all.push(draw(x.sinus), draw(x.vessels));
    if (c.bile) all.push(draw(x.bile));
    all.push(draw(x.trunks));
    if (c.markers) {
      const tracer = (store.tracer ??= bead(K.amber));
      const green = (store.green ??= bead(K.canal));
      if (c.vessels || view.mode === 'vessels')
        x.routes.forEach((r, i) => {
          if (i % 2) return;
          all.push(place(tracer, r, c.time * L.anatomy.speed + i * 63, 5.8, 4.8));
        });
      if (c.bile)
        x.trails.forEach((r, i) => {
          if (i % 2 !== 1) return;
          all.push(place(green, r, c.time * L.anatomy.speed * 0.37 + i * 47, 4.1, 3));
        });
    }
    return all;
  }
  S.LiverMesh = Object.freeze({
    K,
    tau,
    portals,
    triad,
    surface,
    coordinate,
    inside,
    random,
    point,
    offset,
    lerp,
    draw,
    each,
    place,
    bead,
    parenchyma,
    path,
    vessel,
    lobule,
    tint,
    overview,
  });
})(globalThis.HWMStudio);
