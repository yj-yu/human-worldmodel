'use strict';
// CPU-only checks of the meshes actually passed to WebGL. Ray-test
// every 38 cm or less at the centre, 36 cm either side, and at both ends.
const assert = require('node:assert/strict');
for (const mod of 'math walkway_motion home_gait home_sun han_data han_parks han_route han_geometry han_steps han_camera han_relief han_blocks han_cover han_spans han_horizon han_district han_metro han_shore han_city han_bridges han_transit han_green han_meadow han_signs han_pavilions han_wetland han_garden han_yanghwa han_ichon han_naru han_visitors han_walkers han_football han_stage han_lights han_vehicles han_cruise han_motion han_shaders han_render'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + mod + '.js');
const { HanParks: P, HanRoute: R, HanCamera: C } = globalThis.HWMStudio;
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, [a, b].join(' vs '));
for (const key of ['nodeul', 'seonyudo']) {
  const g = P.create(key),
    { edges } = g;
  const S = globalThis.HWMStudio,
    H = S.HanGeo,
    m = H.writer(),
    d = H.writer(),
    green = S.HanGreen.create(g);
  const traffic = [],
    sources = [];
  function scene(key, fn) {
    fn();
    sources.push([m.count(), key]);
  }
  scene('land', () => S.HanCity.terrain(m, g));
  scene('path', () => S.HanCity.paths(m, g));
  const piers = [];
  const drawBox = m.box;
  m.box = (p, w, h, d, ...args) => {
    if (p[1] < 0.5 && Math.abs(p[0]) < 1300 && Math.abs(p[2]) < 1400)
      piers.push({ x: p[0], z: p[2], w, d, r: Math.hypot(w, d) * 0.5 });
    drawBox(p, w, h, d, ...args);
  };
  scene('bridge', () => S.HanBridges.draw(m, g, traffic));
  // Inspect the emitted footings. One pier hidden by a white arch is
  // enough to obstruct the 112 m navigation opening.
  {
    const carriageways = traffic.filter((t) => t.kind === 'road');
    assert.equal(carriageways.length, 2);
    const wide = piers.filter((p) => p.w === 6.8);
    assert.equal(wide.length, g.nodeul ? 0 : 4);
    const point = (p) => [p.x, p.z];
    if (g.nodeul) {
      const banks = carriageways.map((r, i) => {
        const span = S.HanBridges.hangangSpan(g, r.core, i === 0);
        const track = S.HanTransit.track(span.line);
        assert.ok(track.length / 6 > 63 && track.length / 6 < 64);
        const sockets = Array.from({ length: 7 }, (_, n) => track.at((track.length * n) / 6)[0]);
        for (const [x, , z] of sockets)
          assert.ok(piers.some((p) => p.w === 6.23 && Math.hypot(p.x - x, p.z - z) < 0.05));
        return sockets;
      });
      const axis = H.unit(H.sub(banks[0][6], banks[0][0]));
      for (const [i, a] of banks[0].entries()) {
        const d = H.sub(banks[1][i], a);
        assert.ok(Math.abs(axis[0] * d[0] + axis[2] * d[2]) < 2.25);
      }
    } else
      for (let i = 0; i < 4; i += 2) {
        const a = point(wide[i]),
          b = point(wide[i + 1]);
        near(P.gap(a, b) - wide[i].w, 112, 0.05);
        for (const p of piers) {
          const { u, d } = P.edgePoint(point(p), a, b);
          if (u > 0.04 && u < 0.96) assert.ok(d > 7.5);
        }
      }
  }
  scene('district', () => S.HanDistrict.structures(m, g, traffic));
  m.box = drawBox;
  scene('rooms', () => S.HanPavilions.draw(m, d, g, green));
  scene('garden', () => S.HanGarden.draw(m, d, g, green));
  let nets;
  scene('naru', () => {
    nets = S.HanNaru.draw(m, d, g, green);
  });
  if (g.nodeul) {
    const { indices: idx, vertices: v } = nets;
    assert.ok(idx.length >= 32 * 6 && idx.every((i) => i < v.length / 12));
    assert.ok(v.every(Number.isFinite));
    const materials = new Set();
    for (let i = 0; i < v.length; i += 12) materials.add(v[i + 9]);
    assert.deepEqual(materials, new Set([H.M.net, H.M.pane]));
  } else assert.equal(nets, undefined);
  let glass;
  scene('yanghwa', () => {
    glass = S.HanYanghwa.draw(m, d, g, green);
  });
  if (g.nodeul) assert.equal(glass, undefined);
  else {
    const { vertices: v, indices: ix } = glass;
    assert.ok(v.every(Number.isFinite) && ix.length >= 37 * 6);
    assert.ok(ix.every((i) => i < v.length / 12));
    const materials = new Set();
    for (let i = 0; i < v.length; i += 12) materials.add(v[i + 9]);
    assert.deepEqual(materials, new Set([H.M.pane, H.M.contact]));
    const outlines = S.HanYanghwa.outlines(g);
    assert.equal(outlines.length, 5);
    // Each bank has eleven full-size port windows plus six small
    // door lights, with a second face on the room side.
    const outer = [];
    for (let i = 0; i < v.length; i += 48) {
      if (v[i + 9] !== H.M.pane || v[i + 1] < 10.2) continue;
      const n = [v[i + 3], v[i + 4], v[i + 5]];
      near(Math.hypot(...n), 1, 0.001);
      if (Math.abs(v[i + 1] - v[i + 25]) > 1.55 && Math.abs(v[i + 1] - v[i + 25]) < 1.72) outer.push(n);
    }
    assert.equal(outer.length, 44);
    for (let i = 0; i < outer.length; i += 2)
      near(
        outer[i].reduce((s, v, j) => s + v * outer[i + 1][j], 0),
        -1,
        0.001,
      );
    for (const [id, west] of [
      [657857607, true],
      [657857576, false],
    ]) {
      const edge = g.way(id).map((q) => H.at(q, 10.1));
      const outer = H.ribbon(edge, 0, 1.5).map((p) => p[0]);
      const [a, b] = S.HanYanghwa.frontage(outer, west);
      assert.equal(a[0], outer[0]);
      assert.equal(b.at(-1), outer.at(-1));
      near(H.length(outer) - H.length(a) - H.length(b), 29.28, 0.003);
    }
    for (const ring of outlines) assert.ok(ring.length >= 4 && ring.flat().every(Number.isFinite));
  }
  scene('forest', () => green.grow(m, d));
  const mainMesh = m.finish(),
    fineMesh = d.finish();
  const { vertices: vs, indices: ii } = mainMesh;
  const samples = [],
    grid = new Map();
  const index = (x, z) => Math.floor(x / 4) * 65536 + Math.floor(z / 4);
  for (const edge of edges) {
    const a = edge.a.p,
      b = edge.b.p;
    const side = H.unit([a[2] - b[2], 0, b[0] - a[0]]);
    for (const offset of [-0.36, 0, 0.36])
      for (let it = 0, n = Math.ceil(edge.length / 0.38); it <= n; it++) {
        const p = H.add(P.mix(a, b, it / n), side, offset),
          id = index(p[0], p[2]);
        const row = { x: p[0], h: p[1], z: p[2], way: edge.way, base: -100 };
        if (!grid.has(id)) grid.set(id, []);
        grid.get(id).push(row);
        samples.push(row);
      }
  }
  {
    // Grass follows the authored beds, not a rectangle around the lens.
    const field = S.HanMeadow;
    const beds = field.field(g, mainMesh);
    assert.equal(field.thatch().length, 4 * field.size ** 2);
    assert.deepEqual(field.thatch(), field.thatch());
    if (!g.nodeul) {
      const roots = green.trees.filter((t) => t.p[1] === S.HanCity.soil(g));
      assert.ok(roots.length > 1300);
      for (const { p } of roots) {
        const under = beds.bed(Math.round(p[0] / field.cell), Math.round(p[2] / field.cell));
        if (under) assert.ok(p[1] < under.y + 0.001);
      }
    }
    const blades = field.tuft();
    assert.ok(blades.indices.length > 300 && blades.vertices.every(Number.isFinite));
    for (let i = 0; i < blades.vertices.length; i += 12) {
      assert.equal(blades.vertices[i + 9], H.M.grassBlade);
      assert.ok(blades.vertices[i + 1] < 0.079);
    }
    for (const { x, z, h } of samples) {
      const q = beds.bed(Math.round(x / field.cell), Math.round(z / field.cell));
      if (q) assert.ok(Math.abs(q.y - h) > 0.081);
    }
    let buffers = 0,
      draws = 0,
      plants;
    const patch = field.create(g, mainMesh, (mesh, kind) => {
      assert.equal(kind, 8);
      assert.ok(mesh.indices.length);
      buffers++;
      return {
        place(a) {
          plants = Array.from(a);
        },
        draw() {
          draws++;
        },
      };
    });
    const eye = g.nodeul ? [-231, 6, -172] : [-212, 11, -120];
    const camera = { ...C.initial(g), ...C.viewpoint(eye, H.add(eye, [1, -0.3, 0.3])) };
    const shot = C.optic(g, camera, {}, 827, 491, false, [0, 0]);
    patch.draw({}, shot);
    assert.ok(plants.length > 200 && plants.length % 7 === 0);
    const first = plants;
    for (let i = 0; i < plants.length; i += 7) {
      const [x, y, z] = plants.slice(i, i + 3);
      assert.ok(P.gap(shot.eye, [x, y, z]) <= field.radius + 0.001);
      near(beds.bed(Math.round(x / field.cell), Math.round(z / field.cell)).y, y);
    }
    patch.draw({}, shot);
    assert.deepEqual(plants, first);
    patch.draw({}, { ...shot, eye: H.add(shot.eye, H.up, 38) });
    assert.equal(buffers, 1);
    assert.equal(draws, 2);
  }
  // Sparse vertical rays can pass either side of a rail. Clip every
  // solid triangle to each nearby inclined walking prism instead. Its
  // floor follows the same interpolated height as the route solver.
  const corridors = new Map();
  const hits = [];
  function register(edge, half = 0.36) {
    const a = edge.a.p,
      b = edge.b.p;
    const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
    assert.ok(length > 0.001);
    const cos = (b[0] - a[0]) / length,
      sin = (b[2] - a[2]) / length;
    const slope = (b[1] - a[1]) / length;
    function local(v, i) {
      const x = v[i] - a[0],
        z = v[i + 2] - a[2],
        u = x * cos + z * sin;
      return [u, z * cos - x * sin, v[i + 1] - a[1] - slope * u];
    }
    const segment = { edge, length, local, stamp: -1 };
    for (
      let x = Math.floor((Math.min(a[0], b[0]) - half) / 4);
      x <= Math.floor((Math.max(a[0], b[0]) + half) / 4);
      x++
    )
      for (
        let z = Math.floor((Math.min(a[2], b[2]) - half) / 4);
        z <= Math.floor((Math.max(a[2], b[2]) + half) / 4);
        z++
      ) {
        const id = x * 65536 + z;
        if (!corridors.has(id)) corridors.set(id, []);
        corridors.get(id).push(segment);
      }
  }
  function insidePrism({ length, local }, v, i, j, k, half = 0.36) {
    let ring = [local(v, i), local(v, j), local(v, k)];
    for (const [axis, bound, direction] of [
      [2, 0.21001, 1],
      [2, 2.03, -1],
      [1, -half, 1],
      [1, half, -1],
      [0, 0, 1],
      [0, length, -1],
    ]) {
      const next = [];
      let a = ring.at(-1),
        da = (a[axis] - bound) * direction;
      for (const b of ring) {
        const db = (b[axis] - bound) * direction;
        if (da < 0 !== db < 0) next.push(P.mix(a, b, da / (da - db)));
        if (db >= 0) next.push(b);
        a = b;
        da = db;
      }
      if (!next.length) return null;
      ring = next;
    }
    return ring[0];
  }
  for (const edge of edges) register(edge);
  let stamp = 0;
  // Urban context used to be outside the hit check even at the two
  // bridge approaches. Keep it in the same collision pass, including
  // tall structures with ground floors well below the deck.
  const context = S.HanCity.context(g);
  const floor = Math.min(...g.knots.map((n) => n.p[1]));
  const sourceAt = (mesh, i) =>
    mesh === context ? 'context' : mesh === fineMesh ? 'detail' : sources.find((s) => s[0] > i)[1];
  for (const mesh of [mainMesh, fineMesh, context]) {
    const { vertices: vs, indices: ii } = mesh;
    for (let k = 0; k < ii.length; k += 3) {
      const i = 12 * ii[k],
        j = 12 * ii[k + 1],
        t = 12 * ii[k + 2];
      const mat = vs[i + 9];
      if (mat === H.M.leaf) continue;
      if (mesh === context && Math.max(vs[i + 1], vs[j + 1], vs[t + 1]) < floor) continue;
      const a = vs[i],
        b = vs[i + 2],
        c = vs[j],
        d = vs[j + 2],
        e = vs[t],
        f = vs[t + 2];
      const dx = c - a,
        dz = d - b,
        ex = e - a,
        ez = f - b,
        det = dx * ez - ex * dz;
      stamp++;
      const minX = Math.floor(Math.min(a, c, e) / 4),
        maxX = Math.floor(Math.max(a, c, e) / 4);
      const minZ = Math.floor(Math.min(b, d, f) / 4),
        maxZ = Math.floor(Math.max(b, d, f) / 4);
      for (let x = minX; x <= maxX; x++)
        for (let z = minZ; z <= maxZ; z++) {
          const id = x * 65536 + z;
          const corridorsHere = corridors.get(id);
          if (corridorsHere)
            for (const segment of corridorsHere) {
              if (segment.stamp === stamp) continue;
              segment.stamp = stamp;
              const hit = insidePrism(segment, vs, i, j, t);
              if (!hit) continue;
              const e = segment.edge;
              hits.push({
                way: e.way,
                source: sourceAt(mesh, ii[k]) + '/' + mat,
                position: P.mix(e.a.p, e.b.p, hit[0] / segment.length),
                side: hit[1],
                height: hit[2],
              });
            }
          if (Math.abs(det) < 1e-7) continue;
          const nearby = grid.get(id);
          if (!nearby) continue;
          for (const p of nearby) {
            const u = ((p.x - a) * ez - (p.z - b) * ex) / det,
              v = ((p.z - b) * dx - (p.x - a) * dz) / det;
            if (u >= -0.0001 && v >= -0.0001 && u + v <= 1.0001) {
              const top = vs[i + 1] * (1 - u - v) + vs[j + 1] * u + vs[t + 1] * v - p.h;
              if (top <= 2.03 && top > p.base) {
                p.base = top;
                p.source = sourceAt(mesh, ii[k]) + '/' + mat;
              }
            }
          }
        }
    }
  }
  assert.deepEqual(hits.slice(0, 4), []);
  assert.ok(samples.length > 30000);
  const bad = samples.filter((p) => p.base < 0.07 || p.base > 0.21);
  assert.deepEqual(bad.slice(0, 4), []);
  // The optional setups have no right of way over even the outer edge
  // of a path. Clip each solid triangle to the FULL mapped width here.
  corridors.clear();
  for (const edge of edges) register(edge, edge.width * 0.5);
  const outline = S.HanStage.footprint(g);
  assert.equal(outline.length, 4);
  for (const pt of outline) {
    assert.equal(pt.length, 2);
    assert.ok(P.inside(pt, g.way(g.nodeul ? 989393021 : 304321896)));
  }
  // Practice belongs to the scene clock. Check samples in mixed
  // order so a hidden animation integrator cannot creep into the day.
  const training = S.HanFootball.practice(g);
  assert.equal(training.length, g.nodeul ? 2 : 0);
  if (g.nodeul) {
    const field = S.HanDistrict.rectangle(g.way(278144934));
    const radius = S.HanFootball.radius,
      surface = S.HanNaru.turf;
    const ball = S.HanFootball.ball();
    assert.equal(ball.indices.length, 180 * 3);
    assert.ok(ball.indices.every((i) => i < ball.vertices.length / 12));
    for (let j = 0; j < ball.vertices.length; j += 12)
      near(Math.hypot(...ball.vertices.subarray(j, j + 3)), radius);
    const states = new Set();
    for (const trial of training) {
      const { wait, duration, period, length, sample } = trial;
      const original = sample(0.95);
      near(P.gap(sample(-0.88).ball.p, sample(period - 0.88).ball.p), 0);
      for (let n = 0; n <= 5; n++) {
        const release = n * (wait + duration) + wait;
        const { players, ball } = sample(release);
        assert.equal(players.length, 5);
        const kicker = players[n % 5];
        assert.equal(kicker.key, 21);
        const stance = H.frame(kicker.p[0], kicker.p[2], kicker.yaw);
        // Tangency at the actual front of the raised boot, not the hip.
        near(P.gap(stance.point(0.119 + 0.17, 0.119, surface + 0.058), ball.p), radius, 0.006);
        near(P.gap(ball.p, sample(release - 1e-4).ball.p), 0);
        near(P.gap(ball.p, sample(release + duration).ball.p), length);
        near(P.gap(ball.p, sample(release + duration / 2).ball.p), length * 0.53375);
      }
      let last;
      for (let frame = 0; frame < period * 90; frame++) {
        const { ball, players } = sample(frame / 90);
        near(ball.p[1], surface + radius);
        if (last) assert.ok(P.gap(last, ball.p) < 15 / 90);
        last = ball.p;
        for (const [idx, { p, key }] of players.entries()) {
          assert.ok(Number.isInteger(key) && key >= 0 && key < 30);
          states.add(key);
          near(p[1], surface);
          const [x, z] = field.coord([p[0], p[2]]);
          assert.ok(Math.abs(x) < 37.97 && Math.abs(z) < 25.5);
          for (let i = 0; i < idx; i++) assert.ok(P.gap(p, players[i].p) > 2);
        }
      }
      assert.deepEqual(sample(0.95), original);
    }
    assert.equal(states.size, 30);
    for (let key = 0; key < 30; key++)
      for (let slim = 0; slim < 2; slim++) {
        const rig = S.HanFootball.rig(key, slim);
        const hip = (slim ? 0.865 : 0.924) - rig.lower;
        for (const s of [-1, 1]) {
          const pelvis = [0, hip, s * 0.087],
            { foot, knee } = rig.legs(pelvis, s);
          near(P.gap(knee, foot), slim ? 0.409 : 0.435);
          near(P.gap(knee, pelvis), slim ? 0.409 : 0.435);
          assert.ok(foot[1] >= 0.085);
        }
        const model = S.HanVisitors.body('player' + slim, rig);
        assert.ok(model.vertices.every(Number.isFinite));
        assert.ok(model.indices.every((i) => i < model.vertices.length / 12));
      }
  }

  // Test the toe curve as well as the planted heel on every stair.
  // The horizontal and vertical travel of a loaded shoe should cancel.
  const B = S.HanSteps,
    G = S.HomeGait;
  const flights = edges.filter(B.stairs);
  const fit = B.visible(g);
  assert.equal(flights.length, g.nodeul ? 7 : 6);
  for (const edge of flights) {
    const f = B.stairs(edge);
    const { n, depth, rise, low } = f;
    assert.ok(depth > 0.199 && rise > 0.09 && rise <= 0.134);
    for (const ascending of [true, false]) {
      let last;
      const sign = ascending ? 1 : -1;
      for (let k = 0; k <= 16 * n; k++) {
        const q = k / 16,
          u = ascending ? q : n - q;
        const p = S.HanParks.mix(f.low, f.high, u / n);
        const yaw = f.yaw + (ascending ? 0 : Math.PI);
        const placement = B.placement({ p, edge, yaw }, true);
        near(placement.q, q);
        const { gait } = placement;
        const h = low[1] + u * rise + 0.133;
        assert.ok(gait.feet.some((foot) => !foot.swing));
        for (const [i, foot] of gait.feet.entries()) {
          const {
            ankle: [, y, z],
            hip,
            knee,
            tread,
          } = foot;
          near(P.gap(hip, knee), G.thigh);
          near(P.gap(foot.ankle, knee), G.shin);
          for (const [toe, lift] of [
            [-0.052, 0],
            [0.171, 0],
            [0.184, 0.004],
            [0.195, 0.011],
            [0.201, 0.022],
          ]) {
            const station = u * depth + sign * (toe - z);
            const floor = f.top(Math.floor(station / depth));
            assert.ok(h + y - 0.097 + lift >= floor - 1e-6);
          }
          if (!foot.swing) {
            near(h + y - 0.097, f.top(tread) + 0.002);
            const prev = last?.feet[i];
            if (prev && !prev.swing) {
              near(z - prev.ankle[2], depth / 16);
              near(y - prev.ankle[1], (-sign * rise) / 16);
            }
          }
        }
        last = gait;
        if (k % 41 === 0) {
          const idle = B.placement({ p, edge, yaw }, false).gait;
          for (const foot of idle.feet) near(foot.ankle[1] + h - 0.097, f.top(foot.tread) + 0.002);
          assert.ok(!fit(H.add(p, H.up, 2), yaw - Math.PI * 0.5));
        }
      }
    }
  }

  // Both directions stay on a continuous, measured lane, including the
  // turnaround across the circuit seam. There is no traffic in the ledger.
  const W = S.HanWalkers;
  const passers = W.walkers(R.circuit(g));
  assert.equal(passers.length, 46);
  assert.deepEqual(
    passers.map((p) => p.at(13.51)),
    W.walkers(R.circuit(g)).map((p) => p.at(13.51)),
  );
  for (const { path, start, speed, at } of passers.slice(0, 2)) {
    const q = at(44.19);
    const phase = W.phaseAt(path.travel(start, speed * 44.19));
    assert.equal(q.i, phase.i);
    near(q.blend, phase.blend);
    assert.ok(P.gap(path.at(0).p, path.at(path.length).p) < 1e-6);
    let prev = path.at(-0.08);
    for (let d = 0; d < path.length; d += 0.08) {
      const step = path.at(d);
      const moved = P.gap(prev.p, step.p);
      assert.ok(moved > 0.05 && moved <= 0.08001);
      assert.ok(Math.abs(step.grade) < 0.3);
      assert.ok(Math.cos(prev.yaw - step.yaw) > 0.94);
      prev = step;
    }
  }
  if (g.nodeul) {
    const advance = S.HomeGait.stride / W.samples;
    for (const style of [-1, 0, 1, 2, 3]) {
      const poses = Array.from({ length: W.samples }, (_, i) => W.pair(i, style));
      let planted = 0;
      for (const [i, { vertices: v, next: n, indices }] of poses.entries()) {
        const next = poses[(i + 1) % W.samples];
        assert.ok(n.every(Number.isFinite) && v.every(Number.isFinite));
        assert.equal(n.length * 2, v.length);
        assert.deepEqual(indices, next.indices);
        assert.ok(indices.every((k) => k < v.length / 12));
        let low = Infinity;
        for (let k = 0; k < v.length; k += 12) {
          const j = k / 2;
          // The last-to-first blend must also match the next static buffer.
          for (let t = 0; t < 6; t++) assert.equal(n[j + t], next.vertices[k + t]);
          for (let t = 6; t < 10; t++) assert.equal(v[k + t], next.vertices[k + t]);
          assert.ok(Math.hypot(n[j + 3] + v[k + 3], n[j + 4] + v[k + 4], n[j + 5] + v[k + 5]) > 1.8);
          assert.ok(v[k + 1] >= -1e-6);
          low = Math.min(low, (v[k + 1] + n[j + 1]) / 2);
          if (style >= 0 && v[k + 1] === 0 && n[j + 1] === 0) {
            // A tread edge flat in both frames cancels root travel.
            near(n[j] - v[k], -advance);
            near(n[j + 2], v[k + 2]);
            planted++;
          }
        }
        assert.ok(low < (style < 0 ? 0.007 : 0.0001));
      }
      if (style >= 0) assert.ok(planted > 80);
    }
    let stride, items;
    const batch = S.HanMotion.movingBatch(W.pair(5, 2), (_, kind) => {
      assert.equal(kind, 6);
      return {
        place: (q) => {
          items = Array.from(q);
          stride = q.length;
        },
        draw() {},
      };
    });
    batch.items.push(0, 0, 0, 0, 1, 1, 1, 0.25, -0.125, 0, 0, 33, 0, 0, 0, 1, 1, 1, 0.625, 0, 0, 0);
    batch.draw({}, S.Math.Mat4.identity());
    assert.equal(stride, 11);
    assert.deepEqual(items, batch.items.slice(0, 11));
  }
  let before = 0;
  const poses = new Set();
  for (const setting of ['quiet', 'park', 'festival']) {
    const { mesh, light, anchor, people } = S.HanStage.create(g, setting);
    const mats = S.HanMeadow.clearings(g, mesh);
    assert.equal(mats.length, g.nodeul && setting === 'park' ? 38 : 0);
    assert.ok(anchor.every(Number.isFinite));
    assert.equal(anchor[3] > 0, setting === 'festival');
    if (setting === 'quiet') {
      assert.equal(people.length + mesh.indices.length + light.indices.length, 0);
      continue;
    }
    assert.ok(people.length > before);
    before = people.length;
    for (const [i, { p, yaw, pose }] of people.entries()) {
      poses.add(pose);
      assert.ok([...p, yaw].every(Number.isFinite));
      for (const e of edges) {
        const a = e.a.p,
          b = e.b.p;
        if (Math.abs(a[0] - p[0]) > e.length + e.width || Math.abs(a[2] - p[2]) > e.length + e.width)
          continue;
        assert.ok(P.edgePoint(p, a, b).d > e.width * 0.5 + 0.42, pose + ' blocks ' + e.way);
      }
      for (let j = 0; j < i; j++) assert.ok(P.gap(people[j].p, p) > 0.69, 'crowding at ' + pose);
      if (pose.startsWith('seat-low')) {
        const f = S.HanVisitors.tank(g),
          r = Math.hypot(...f.coord([p[0], p[2]]));
        assert.ok(S.HanGarden.tiers(5).some((row) => row.h === p[1] && r > row.r && r < row.r + 0.33));
      }
    }
    for (const m of [mesh, light]) {
      assert.ok(m.vertices.every(Number.isFinite));
      assert.ok(m.indices.every((i) => i < m.vertices.length / 12));
    }
    const { vertices: v, indices: idx } = mesh;
    for (let it = 0; it < idx.length; it += 3) {
      const [i, j, k] = [idx[it], idx[it + 1], idx[it + 2]].map((n) => 12 * n);
      const x = [v[i], v[j], v[k]],
        z = [v[i + 2], v[j + 2], v[k + 2]];
      if (g.nodeul) assert.ok(P.inside([x[0], z[0]], g.way(989393021)));
      stamp++;
      for (let a = Math.floor(Math.min(...x) / 4); a <= Math.floor(Math.max(...x) / 4); a++)
        for (let b = Math.floor(Math.min(...z) / 4); b <= Math.floor(Math.max(...z) / 4); b++)
          for (const segment of corridors.get(a * 65536 + b) || []) {
            if (segment.stamp === stamp) continue;
            segment.stamp = stamp;
            assert.equal(
              insidePrism(segment, v, i, j, k, segment.edge.width * 0.5),
              null,
              setting + ' crosses ' + segment.edge.way,
            );
          }
    }
  }
  for (const pose of poses) {
    const body = S.HanVisitors.body(pose);
    assert.ok(body.vertices.every(Number.isFinite));
    assert.ok(body.indices.length > 128 && body.indices.length < 2700);
    assert.ok(body.indices.every((i) => i < body.vertices.length / 12));
    // No triangle should stretch from a rotating prop back to a stationary piece.
    const tags = new Set();
    for (let i = 0; i < body.indices.length; i += 3) {
      const tri = Array.from(body.indices.subarray(i, i + 3), (idx) => {
        const u = body.vertices[idx * 12 + 10];
        return u < -10 ? Math.floor(-u - 10) : -1;
      });
      assert.equal(new Set(tri).size, 1);
      if (tri[0] >= 0) tags.add(tri[0]);
    }
    const expected =
      pose === 'mixer'
        ? [4, 5]
        : pose === 'lead'
          ? [2, 3]
          : pose.startsWith('wave')
            ? [Number(pose.at(-1)) % 2]
            : [];
    assert.deepEqual([...tags].sort(), expected);
  }
  // A return along a single edge used to rotate the camera in one
  // frame. Check a real fractional turnaround in both directions.
  const straight = edges.find((e) => e.length > 11 && Math.abs(e.b.p[1] - e.a.p[1]) < 0.01);
  const from = R.point(straight, 0.23),
    to = R.point(straight, 0.78);
  const ret = R.join(g, [from, to, from]);
  const half = ret.length * 0.5;
  let prev = R.pose(ret, half - 2.4),
    turn = 0;
  for (let j = -239; j <= 240; j++) {
    const q = R.pose(ret, half + j * 0.01);
    const delta = q.yaw - prev.yaw;
    const angle = Math.atan2(Math.sin(delta), Math.cos(delta));
    assert.ok(Math.abs(angle) < 0.016);
    turn += angle;
    prev = q;
  }
  near(Math.abs(turn), Math.PI);
  near(P.gap(R.pose(ret, half).p, to.p), 0);

  // An isolated vertical wall catches a back-facing ray, without
  // changing the first-person lens, route or map projection.
  const obstacle = H.writer();
  obstacle.box([0, 0, 4.1], 22, 14, 0.2, 0x999999);
  const wall = C.obstacles({ edges: [{ a: { p: [0, 0, -6] }, b: { p: [0, 0, 8] } }] }, obstacle.finish());
  near(wall([0, 1, 0], [0, 0, 1], 7), 4);
  near(wall([0, 1, 7], [0, 0, -1], 7), 2.8);
  near(wall([0, 1, 0], [1, 0, 0], 7), 7);
  const follow = { ...C.initial(g), mode: 'follow' },
    pose = { p: [0, 0, 0], yaw: 0 };
  const nearWall = C.optic(g, follow, pose, 1280, 720, false, [0, 0], wall);
  assert.ok(nearWall.eye[2] < 3.9 && nearWall.eye[2] > 3.4 && !nearWall.firstPerson);
  assert.ok(C.optic(g, follow, { ...pose, incline: -0.4 }, 1280, 720).look[1] < nearWall.look[1]);
  assert.ok(C.optic(g, follow, { ...pose, incline: 0.4 }, 1280, 720).look[1] > nearWall.look[1]);
  const eye = C.optic(g, { ...follow, mode: 'eye' }, pose, 1280, 720, false, [0, 0], wall);
  assert.ok(eye.firstPerson);
  near(eye.eye[1], 1.72);
  near(eye.eye[2], 0);
  if (!g.nodeul) {
    const { pond, water, cells, lens, pondY, waterY } = S.HanWetland;
    assert.equal(S.HanGarden.pits[0], pond);
    assert.equal(S.HanGarden.pits[1], water);
    for (const [i, bounds] of [pond, water].entries()) {
      const [x, z, a, b] = bounds;
      const { ribs, boxes } = cells(bounds);
      assert.ok(ribs.length >= 8 && boxes.length > 14);
      for (const [u, v, s] of boxes)
        assert.ok(u - s / 2 > x && u + s / 2 < a && v - s / 2 > z && v + s / 2 < b);
      const center = P.seonyuFrame.point((x + a) / 2, (z + b) / 2, 0);
      assert.ok(P.inside([center[0], center[2]], g.way(i ? 304321885 : 304321893)));
    }
    const f = P.seonyuFrame.point;
    function tank(eye, target) {
      const cam = { ...C.initial(g), ...C.viewpoint(f(...eye), f(...target)) };
      return S.HanWetland.nearby(C.optic(g, cam, g.names[0], 1100, 610));
    }
    // The complete footprint can surround a view even when not one
    // of the four corners is on screen. Cull the reverse direction.
    assert.equal(tank([0, 0, 11], [0, 1, 9.43]).pool.id, 'pond');
    assert.equal(tank([204, -23, 11], [230, -23, 9.5]), null);
    assert.equal(tank([198, -26, 9], [178, -23, 9.3]), null);
    assert.equal(tank([200, -33, 125], [180, -22, 9.42]), null);
    assert.equal(tank([90, 36, 8], [79, 12, 7.7]), null);
    for (const code of ['water', 'filter', 'birch', 'reed', 'pond', 'lily']) {
      const { eye, target, portrait } = lens(code);
      assert.ok(eye[1] > (['lily', 'pond'].includes(code) ? pondY : waterY) + 0.62);
      const guide = C.viewpoint(eye, target, portrait);
      const info = g.names.find((n) => n.code === code);
      assert.ok(info && P.gap(info.p, eye) < info.range / 2);
      for (const [w, h] of [
        [1520, 812],
        [320, 728],
      ]) {
        const shot = C.optic(g, { ...C.initial(g), ...guide }, info, w, h);
        const sheet = S.HanWetland.nearby(shot);
        assert.equal(sheet.pool.id, ['pond', 'lily'].includes(code) ? 'pond' : 'water');
        near(sheet.gain, 1);
        const { pool } = sheet;
        const reflection = C.mirror(shot, pool.y);
        near(shot.eye[1] + reflection.eye[1], 2 * pool.y);
        const plane = S.HanWetland.sheet(pool);
        assert.equal(plane.vertices.length, 4 * 12);
        assert.equal(plane.indices.length, 6);
        // At each actual corner reflection and main view must project
        // to the same point even on a rotated, above-river plane.
        const project = S.Math.Vec3.transformMat4;
        for (const [i, q] of pool.corners.entries()) {
          const a = project(q, shot.vp),
            b = project(q, reflection.vp);
          near(P.gap(a, b), 0, 0.00013);
          near(P.gap(plane.vertices.subarray(i * 12, i * 12 + 3), q), 0, 0.000014);
          assert.equal(plane.vertices[i * 12 + 9], H.M.pond);
        }
        const aim = shot.project(w < h && portrait ? portrait.target : target);
        near(aim[0], w / 2, 0.012);
        near(aim[1], h / 2, 0.012);
      }
    }
  }
  // Use the same deck and bridge geometry for the channel clearance check.
  // Index the water corridor too, outside the walker's 24 m search margin.
  {
    const V = S.HanCruise;
    const { reach, point } = V.course(g);
    const shots = V.vistas(g);
    const channel = shots[0].visitor.channel;
    const water = { edges: channel.map((p, i) => ({ a: { p }, b: { p: channel.at(i - 1) } })) };
    const hit = C.obstacles(water, mainMesh);
    const layer = S.HanHorizon.land(g);
    const banks = [g.outline, ...layer.banks, ...layer.islands, ...layer.far].map((line) => ({
      line,
      bb: H.bounds(line),
    }));
    const boat = V.ship();
    const lod = V.ship(false);
    assert.ok(boat.indices.length > 21000 && lod.indices.length < boat.indices.length * 0.4);
    for (let i = 0; i < boat.vertices.length; i += 12) {
      assert.ok(Math.abs(boat.vertices[i]) < 18.45);
      assert.ok(Math.abs(boat.vertices[i + 2]) < 4.1);
      assert.ok(boat.vertices[i + 1] < 6.82);
    }
    assert.deepEqual(
      shots.map((v) => v.key),
      ['cruise', 'bow', 'wake'],
    );
    assert.ok(reach > 2300 && reach < 3300);
    near(P.gap(point(-1).p, point(reach - 1).p), 0);
    near(P.gap(point(0.001).p, point(reach - 0.001).p), 0.002);
    for (let d = 0; d < reach; d += 1) {
      const { p, yaw } = point(d);
      const line = P.frame(p[0], p[2], yaw);
      // Ray-test from the water at five offsets to catch low deck beams.
      for (const z of [-4, -2, 0, 2, 4]) near(hit(line.point(0, z, 0.18), H.up, 7.5), 7.5);
      if (d % 4) continue;
      const xz = [p[0], p[2]];
      for (const {
        line,
        bb: [x, z, a, b],
      } of banks) {
        if (p[0] < x - 34 || p[0] > a + 34 || p[2] < z - 34 || p[2] > b + 34) continue;
        assert.ok(!P.inside(xz, line));
        for (let i = 0; i < line.length; i++) assert.ok(P.edgePoint(xz, line[i], line.at(i - 1)).d > 34);
      }
      const time = d / V.speed;
      const { p: q, d: station } = V.sample(g, time);
      const trail = V.wake(g, station);
      assert.equal(trail.length, 12);
      for (let i = 0; i < 6; i++) {
        const { p } = point(station + 17 - 18 * i);
        near(trail[i * 2], p[0], 0.0001);
        near(trail[i * 2 + 1], p[2], 0.0001);
      }
      for (const [w, h] of [
        [1440, 900],
        [360, 812],
      ]) {
        for (const v of shots) {
          assert.deepEqual(q, v.visitor.at(time).p);
          const frame = V.follow(g, v.visitor, time, { ...C.initial(g), ...v }, w, h, [0, -0.03]);
          assert.ok(frame.eye.every(Number.isFinite));
          if (v.key === 'cruise') {
            near(
              hit(
                frame.center,
                frame.look.map((x) => -x),
                frame.distance + 0.19,
              ),
              frame.distance + 0.19,
            );
            const [x, y] = frame.project(frame.center);
            near(x, w * 0.5, 0.08);
            near(y, h * 0.47, 0.08);
          } else {
            near(P.gap(frame.eye, q), v.key === 'bow' ? 12.59 : 14.78, 0.15);
            assert.ok(frame.eye[1] > (v.key === 'bow' ? 2.9 : 5.18));
            assert.ok(frame.eye[1] < (v.key === 'bow' ? 3.19 : 5.61));
          }
        }
      }
    }
    for (const v of shots) {
      const camera = { ...C.initial(g), ...v };
      const bounds = { w: 320, h: 568, x: 160, top: 234, bottom: 403 };
      for (const metres of [0, 161, 301, 690, 1050, 1715, 2123]) {
        const t = metres / V.speed;
        const shot = V.follow(g, v.visitor, t, camera, 320, 568, [0, -0.028], null, bounds);
        const { p, yaw, pitch } = v.visitor.at(t);
        const deck = P.frame(p[0], p[2], yaw);
        const height = (x, y, z = 0) => shot.project(deck.point(x, z, p[1] + y + x * pitch))[1];
        if (v.key === 'cruise') {
          assert.ok(height(7.36, 6.804) > bounds.top);
          assert.ok(height(17, 0) < bounds.bottom);
        } else {
          const stern = v.key === 'wake';
          const horizon = height(stern ? -1000 : 1000, 0);
          const rail = height(stern ? -14.76 : 18.07, stern ? 4.77 : 2.39);
          assert.ok(horizon > bounds.top && rail > horizon && rail < bounds.bottom);
        }
      }
    }
    // Conservative bounding circles for the piers, measured against
    // the full 37 x 8.2 m swept box every 20 cm including both U turns.
    assert.ok(piers.length);
    for (let d = 0; d < reach; d += 0.2) {
      const {
        p: [x, , z],
        yaw,
      } = point(d);
      const { coord } = P.frame(x, z, yaw);
      for (const pier of piers) {
        if (Math.abs(pier.x - x) > 60 || Math.abs(pier.z - z) > 60) continue;
        const [u, v] = coord([pier.x, pier.z]);
        const span = Math.hypot(Math.max(0, Math.abs(u) - 18.5), Math.max(0, Math.abs(v) - 4.1));
        assert.ok(span > pier.r + 2.6);
      }
    }
  }
  const sight = C.obstacles(g, mainMesh, fineMesh);
  // The twelve entry points use exactly the same walkers as the render
  // batches. Check the whole circuit, not only the initial share frame.
  const shots = W.strolls(g);
  assert.equal(shots.length, 6);
  for (const v of shots) {
    assert.ok(W.visitors(g).includes(v.visitor));
    assert.deepEqual(v.anchor, v.visitor.at(0).p);
    if (v.key === 'stroll-rise' || v.key === 'stroll-down') {
      const { start, speed, path } = v.visitor;
      const { p, yaw } = v.visitor.at(0);
      const support = fit(p, yaw);
      assert.equal(support.ascending, v.key === 'stroll-rise');
      const rig = W.rig(0, support.gait);
      const body = S.HanVisitors.body('walk1', null, rig);
      assert.ok(body.vertices.every(Number.isFinite));
      assert.ok(path.travel(start, speed) - start < 0.8);
      const lap = path.duration(start, path.length);
      assert.ok(lap > path.length);
      for (const d of [-2.5 * path.length, -0.3, 0, 13, 1.22 * path.length, 6 * path.length]) {
        near(path.travel(start, path.duration(start, d)), start + d);
      }
    }
    const camera = { ...C.initial(g), ...v };
    for (const [w, h] of [
      [1260, 800],
      [390, 844],
    ]) {
      for (let d = 0; d < v.visitor.path.length; d += 0.617) {
        const time = v.visitor.path.duration(v.visitor.start, d) / v.visitor.speed;
        const { p } = v.visitor.at(time);
        const shot = W.follow(g, v.visitor, time, camera, w, h, [0, -0.03], sight);
        assert.ok(!shot.firstPerson && shot.eye.every(Number.isFinite));
        const depth = sight(
          H.add(p, H.up, 0.902),
          shot.look.map((x) => -x),
          shot.distance + 0.19,
        );
        assert.ok(depth >= shot.distance + 0.17);
        for (const y of [0, 1.79]) {
          const [x, h0, z] = shot.project(H.add(p, H.up, y));
          assert.ok(z > 0 && x > 0 && x < w && h0 > 0 && h0 < h);
        }
      }
    }
  }
  // Real toolbar, navigation and activity bounds in both orientations.
  for (const [w, h, left, right, top, header, bottom] of [
    [320, 568, 276, 275, 94, 179, 412],
    [390, 844, 276, 335, 94, 179, 688],
    [568, 320, 342, 521, 45, 118, 229],
    [667, 375, 342, 611, 45, 118, 282],
    [875, 736, 396, 809, 63, 244, 624],
    [1280, 773, 415, 1217, 64, 259, 659],
  ]) {
    const bounds = W.composition(w, h, left, right, top, header, bottom);
    for (const v of shots) {
      for (const t of [0, 1.61, 4.97, 12.183]) {
        const frame = W.follow(g, v.visitor, t, { ...C.initial(g), ...v }, w, h, [0, 0], sight, bounds);
        const q = v.visitor.at(t);
        const head = frame.project(H.add(q.p, H.up, 1.79)),
          feet = frame.project(q.p);
        near(head[0], bounds.x, 0.01);
        assert.ok(head[1] >= bounds.top && feet[1] <= bounds.bottom);
        assert.ok(head[1] > header || head[0] > left);
        assert.ok(feet[0] < right);
        if (w === 568) assert.ok(feet[1] - head[1] > 112);
      }
    }
  }
  const testWalk = g.nodeul
    ? ['yard', 'stage', 'court', 'skyway', 'wood']
    : ['view', 'gate', 'water', 'filter', 'reed', 'birch', 'ivy', 'lily', 'pond', 'pavilion'];
  const walk = R.join(
    g,
    testWalk.map((code) => g.names.find((p) => p.code === code)),
  );
  let clipped = 0;
  for (let m = 0; m < walk.length; m += 0.54) {
    const p = R.pose(walk, m);
    const view = C.optic(g, follow, p, 1200, 750, false, [0, 0], sight);
    assert.ok(view.eye.every(Number.isFinite) && view.look.every(Number.isFinite));
    if (view.firstPerson) continue;
    const d = sight(
      H.add(p.p, H.up, 1.06),
      view.look.map((t) => -t),
      view.distance + 0.19,
    );
    assert.ok(d >= view.distance + 0.17);
    if (view.distance < follow.follow - 0.01) clipped++;
  }
  assert.ok(clipped > 0);
  const field = S.HanLights.ground(g, green, traffic);
  assert.equal(field.length, 4 * S.HanLights.size ** 2);
  assert.ok(field.includes(255));
  // Source points remain along the crest and the same waterline drives
  // the mesh and the alpha mask. Each outer band forms a simple loop.
  const coast = S.HanShore.profile(g);
  const { sections } = coast;
  assert.ok(sections.length > 300 && coast.length > 1550);
  for (const [x, z] of g.outline) {
    assert.ok(sections.some((q) => q.p[0] === x && q.p[2] === z));
  }
  const orient = (a, b, c) => Math.sign((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]));
  for (const band of ['sill', 'slope', 'lip', 'water', 'base']) {
    const n = sections.length;
    for (let i = 0; i < n; i++) {
      const a = sections[i][band],
        b = sections[(i + 1) % n][band];
      assert.ok(a.every(Number.isFinite) && orient(a, b, sections[i].p) > 0);
      for (let j = i + 2; j < n; j++) {
        const c = sections[j][band],
          d = sections[(j + 1) % n][band];
        const crosses = orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0;
        assert.ok(!crosses, band + ' folds over at ' + i + '/' + j);
      }
    }
  }
  const size = S.HanLights.size;
  function alpha([x, , z]) {
    return field[4 * (Math.floor(z + size * 0.5) * size + Math.floor(x + size * 0.5)) + 3];
  }
  for (const { sill, slope, base, water, lip } of sections) {
    near(water[1], 0);
    assert.ok(sill[1] > slope[1] && slope[1] > lip[1] && lip[1] > 0 && base[1] < 0);
    assert.ok(!P.inside([water[0], water[2]], g.outline));
    assert.ok(alpha(water) >= 243);
  }
  assert.equal(alpha(g.center), 0);
  const lod = H.distant({ vertices: vs, indices: ii });
  // The horizontal cap of each tall crown stays in the coarse stream.
  // A branch azimuth can exceed a full turn in either stream.
  const caps = (indices) => {
    let count = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const n = indices[i] * 12;
      if (vs[n + 9] === H.M.leaf && vs[n + 10] >= 7 && vs[n + 4] >= 2) count++;
    }
    return count;
  };
  assert.ok(caps(lod) > 50 && caps(lod) === caps(ii));
  // The local stream completes the coarse mesh without submitting
  // duplicate triangles. Its offsets begin after both other streams.
  const close = H.distant(mainMesh, true);
  assert.equal(close.length + lod.length, ii.length);
  let farIndex = 0,
    localIndex = 0;
  for (let k = 0; k < ii.length; k += 3) {
    const far = ii[k] === lod[farIndex] && ii[k + 1] === lod[farIndex + 1] && ii[k + 2] === lod[farIndex + 2];
    if (far) farIndex += 3;
    else {
      for (let j = 0; j < 3; j++) assert.equal(ii[k + j], close[localIndex + j]);
      localIndex += 3;
    }
  }
  assert.equal(farIndex, lod.length);
  assert.equal(localIndex, close.length);
  const offset = ii.length + lod.length;
  const bins = H.sectors(vs, close, offset, 12);
  const where = g.nodeul ? P.nodeulFrame.point(-7.7, 15.8, 6.4) : P.seonyuFrame.point(104.5, 31.725, 8.2);
  // Use an orthographic box for an independent, axis-aligned lens test.
  const vp = S.Math.Mat4.identity();
  vp[0] = vp[5] = vp[10] = 1 / 4096;
  const plan = bins.visible(vp, 42, 256, [...where, 45]);
  assert.ok(plan.entries > 0 && plan.entries < close.length * 0.68);
  const kept = new Uint8Array(close.length);
  for (let i = 0; i < plan.size; i++) {
    const k = plan.offsets[i] / 4 - offset;
    kept.fill(1, k, k + plan.counts[i]);
  }
  let leaves = 0;
  for (let k = 0; k < close.length; k++) {
    const a = close[k] * 12;
    const distance = Math.hypot(vs[a] - where[0], vs[a + 1] - where[1], vs[a + 2] - where[2]);
    if (distance > 45) continue;
    assert.equal(kept[k], 1);
    if (vs[a + 9] === H.M.ivy) leaves++;
  }
  if (!g.nodeul) assert.ok(leaves > 5000);
  // Independent clip-space reference. Every omitted triangle must have
  // all three corners on the outside of at least one common plane.
  // Reconstruct the actual shader corners of the foliage cards here,
  // including crowns and camera-facing cards, rather than their pivots.
  function outside(v, k, view) {
    const i = k * 12,
      { vp, eye } = view;
    let x = v[i],
      y = v[i + 1],
      z = v[i + 2];
    if (v[i + 9] === H.M.leaf) {
      const angle = v[i + 5] < -4 ? Math.atan2(eye[2] - z + 0.00001, eye[0] - x + 0.00001) : v[i + 5];
      const sn = Math.sin(angle),
        cs = Math.cos(angle);
      const u = ((v[i + 10] % 1) - 0.5) * v[i + 3],
        h = v[i + 11] * v[i + 4];
      if (v[i + 10] >= 7) {
        const t = h - 0.53 * v[i + 4];
        x += cs * u - sn * t;
        z += sn * u + cs * t;
      } else {
        x += sn * u;
        y += h;
        z -= cs * u;
      }
    }
    const w = x * vp[3] + y * vp[7] + z * vp[11] + vp[15];
    let mask = 0;
    for (let a = 0; a < 3; a++) {
      const q = x * vp[a] + y * vp[a + 4] + z * vp[a + 8] + vp[a + 12];
      if (q > w) mask |= 1 << (a * 2);
      if (-q > w) mask |= 2 << (a * 2);
    }
    return mask;
  }
  function auditRanges(mesh, indices, offset, views) {
    const bins = H.sectors(mesh.vertices, indices, offset);
    let hidden = 0;
    for (const [i, view] of views.entries()) {
      const many = i % 2 === 0;
      const limit = many ? 256 : 27;
      const result = bins.visible(view.vp, many ? 42 : 180, limit);
      const { offsets, counts, size, entries } = result;
      assert.ok(size <= limit);
      let cursor = 0,
        sum = 0;
      const omitted = (stop) => {
        for (; cursor < stop; cursor += 3) {
          const mask =
            outside(mesh.vertices, indices[cursor], view) &
            outside(mesh.vertices, indices[cursor + 1], view) &
            outside(mesh.vertices, indices[cursor + 2], view);
          if (!mask) assert.fail('Visible triangle omitted at ' + cursor + ' in view ' + i);
        }
      };
      for (let j = 0; j < size; j++) {
        const start = offsets[j] / 4 - offset;
        assert.ok(start >= cursor && start % 3 === 0 && counts[j] % 3 === 0 && counts[j] > 0);
        omitted(start);
        sum += counts[j];
        cursor += counts[j];
      }
      assert.ok(cursor <= indices.length);
      omitted(indices.length);
      assert.equal(sum, entries);
      hidden += indices.length - sum;
    }
    assert.ok(hidden > 0);
  }
  const orbit = C.optic(g, C.initial(g), pose, 991, 616);
  const onFoot = C.optic(g, { ...follow, mode: 'eye' }, R.pose(walk, walk.length * 0.4), 393, 851);
  // The ambient colour/depth buffer is safe only for stable
  // scenery in software playback. Motion, water and people stay live.
  const still = { ambient: true, moving: true, pose, setting: 'park' };
  const keyed = S.HanRender.ambientKey;
  const noon = [0.13, 0.92, 0.29];
  const sceneKey = keyed(true, orbit, noon, still);
  assert.ok(sceneKey);
  assert.equal(keyed(false, orbit, noon, still), null);
  for (const other of [{ walking: true }, { ambient: false }, { moving: false }, { setting: 'festival' }])
    assert.equal(keyed(true, orbit, noon, { ...still, ...other }), null);
  assert.equal(keyed(true, orbit, noon, { ...still, clock: 71, trafficTime: 19 }), sceneKey);
  assert.notEqual(keyed(true, orbit, noon, { ...still, setting: 'quiet' }), sceneKey);
  assert.notEqual(keyed(true, orbit, noon, { ...still, pose: { p: [8, 4, 3] } }), sceneKey);
  assert.notEqual(keyed(true, orbit, [0.13, 0.918, 0.296], still), sceneKey);
  assert.notEqual(keyed(true, onFoot, noon, still), sceneKey);
  assert.notEqual(keyed(true, { ...orbit, vp: onFoot.vp }, noon, still), sceneKey);
  const sunView = { vp: C.shadow(g.center, [0.44, 0.74, 0.51], 108), eye: [799, 1400, 907] };
  const views = [onFoot, C.mirror(onFoot), orbit, C.mirror(orbit), sunView];
  auditRanges(mainMesh, ii, 0, views);
  auditRanges(mainMesh, lod, ii.length, views);
  auditRanges(fineMesh, fineMesh.indices, 0, views);
  for (const mesh of [context, S.HanCity.relief(g)]) auditRanges(mesh, mesh.indices, 0, views);

  assert.ok(lod.length > 0 && lod.length < ii.length * 0.82 && lod.every((i) => i < vs.length / 12));
  for (const { vertices, indices } of [
    { vertices: vs, indices: ii },
    fineMesh,
    S.HanCity.relief(g),
    context,
    ...['bus', 'car', 'train'].map(S.HanMotion.vehicle),
    S.HanMotion.pedestrian(2),
    S.HanCruise.ship(true),
    S.HanCruise.ship(false),
  ]) {
    assert.ok(vertices.length && indices.length);
    assert.equal((vertices.length % 12) + (indices.length % 3), 0);
    assert.ok(vertices.every(Number.isFinite));
    assert.ok(indices.every((i) => i < vertices.length / 12));
  }
  // A vehicle may be mostly off screen with its front still visible.
  // Camera and shadow passes have independent subsets of the same fleet.
  const train = S.HanMotion.vehicle('train');
  let sent = [],
    draws = 0;
  const mobile = S.HanMotion.movingBatch(train, () => ({
    place(a) {
      sent = Array.from(a);
    },
    draw() {
      draws++;
    },
  }));
  mobile.items.push(-9, 0, 0, 0, 1, 0, 0, 13, 0, 0, 0, 0, 1, 0, 100, 0, 0, 0, 0, 0, 1);
  const crop = S.Math.Mat4.identity();
  mobile.draw({}, crop);
  assert.deepEqual(sent, mobile.items.slice(0, 7));
  crop[12] = -13;
  mobile.draw({}, crop);
  assert.deepEqual(sent, mobile.items.slice(7, 14));
  crop[12] = 101;
  mobile.draw({}, crop);
  assert.equal(draws, 2);
  for (const { rows, t } of S.HanMotion.fleet(g, traffic)) {
    assert.ok(rows.length && t.length > 600);
    for (const { center } of rows) {
      const [p, yaw] = t.at(center % t.length);
      assert.ok([...p, yaw].every(Number.isFinite));
    }
  }
  for (const q of [
    g.outline,
    ...g.banks,
    ...g.data.far.map((b) => P.pairs(b, 1)),
    ...g.wood.map(g.way),
    ...g.lawns.map(g.way),
    ...g.structures.map(g.way),
    ...g.data.city.map((b) => P.pairs(b.slice(2), 1)),
    ...S.HanDistrict.data(g).fields.map((q) => q.line),
    ...S.HanDistrict.data(g).towers.map((q) => q.line),
    ...S.HanDistrict.data(g).docks,
  ]) {
    const p = P.polygon(q);
    const order = H.ears(p);
    let a = 0;
    for (let i = 0; i < order.length; i += 3) a += Math.abs(H.area(order.slice(i, i + 3).map((j) => p[j])));
    near(Math.abs(H.area(p)), a);
  }
  if (g.nodeul) {
    const { front, back, blocks, rows, aisles, width } = P.nodeulStand;
    const seatRows = S.HanPavilions.seatRows(g.ground);
    assert.equal(seatRows.length, blocks.length * rows);
    for (const [index, id] of ['stand-steps', 'terrace-steps'].entries()) {
      const flight = g.byId.get(id);
      const at = aisles[index];
      near(width, flight.width);
      assert.ok(blocks.every(([a, b]) => b <= at - width / 2 || a >= at + width / 2));
      near(P.gap(P.nodeulFrame.point(front, at, g.ground), flight.points[1]), 0);
      near(P.gap(P.nodeulFrame.point(back, at, 12.4), flight.points[2]), 0);
      for (const row of seatRows) {
        const end = P.mix(flight.points[1], flight.points[2], (row.i + 1) / rows);
        near(P.gap(end, P.nodeulFrame.point(row.x + row.run * 0.5, at, row.top)), 0);
      }
    }
    // A compact lobby with an open stairwell. Sample both directions
    // on each form factor. Neither a lift nor a vertical teleport
    // connects these two levels. Under the skylight, camera positions
    // can fall back to a first-person lens for a tight corner.
    for (const codes of [
      ['plantbus', 'gardenview'],
      ['gardenview', 'plantbus'],
    ]) {
      const route = R.join(
        g,
        codes.map((c) => R.mark(g, c)),
      );
      for (let metres = 0; metres < route.length; metres += 0.094) {
        const q = R.pose(route, metres);
        for (const [w, h] of [
          [390, 844],
          [1240, 741],
        ]) {
          const v = C.optic(g, follow, q, w, h, false, [0, 0], sight);
          assert.ok(v.eye.every(Number.isFinite) && v.look.every(Number.isFinite));
          if (!v.firstPerson) {
            const behind = v.look.map((x) => -x);
            const depth = sight(H.add(q.p, H.up, 1.06), behind, v.distance + 0.163);
            assert.ok(depth >= v.distance + 0.15);
          }
        }
      }
    }
    const outline = S.HanIchon.outline(g);
    for (const id of ['urban', 'atrium', 'gardenview']) {
      const { eye, target, portrait } = S.HanIchon.lens(id, g);
      const cam = { ...C.initial(g), ...C.viewpoint(eye, target, portrait) };
      for (const [w, h] of [
        [320, 640],
        [1210, 759],
      ]) {
        const v = C.optic(g, cam, pose, w, h);
        const spot = R.mark(g, id);
        near(P.gap(v.eye, w < 640 ? portrait.eye : eye), 0, 0.001);
        assert.ok(P.gap(v.eye, H.add(spot.p, H.up, 1.65)) > 1);
        if (id !== 'urban') {
          assert.ok(P.inside([v.eye[0], v.eye[2]], outline));
          assert.ok(v.eye[1] > 17 && v.eye[1] < 19);
        }
      }
    }
    const lobbyLens = S.HanIchon.lens('urban', g);
    const framing = { ...C.initial(g), ...C.viewpoint(lobbyLens.eye, lobbyLens.target, lobbyLens.portrait) };
    // Do not sweep the centre ray through a lamp during a resize.
    for (let w = 310; w < 1420; w += 15) {
      const v = C.optic(g, framing, pose, w, 802);
      assert.ok(sight(v.eye, v.look, 12) > 11.99);
    }
    // The Stand and the east wing keep their views on portrait screens.
    for (const id of ['roof', 'hall', 'wood', 'terrace']) {
      const { eye, target } = S.HanPavilions.lens(id);
      const camera = { ...C.initial(g), ...C.viewpoint(eye, target) };
      const view = C.optic(g, camera, pose, 390, 844);
      near(P.gap(eye, view.eye), 0, 1e-5);
      near(sight(view.eye, view.look, view.distance), view.distance);
    }
    assert.equal(S.HanPavilions.lens('yard'), null);
    const lot = g.way(1279933074);
    for (const { x, z } of S.HanPavilions.eastParking) {
      for (const u of [-2.26, 2.26])
        for (const v of [-0.92, 0.92]) {
          const [px, , pz] = P.nodeulFrame.point(x + u, z + v, 12.43);
          assert.ok(P.inside([px, pz], lot));
        }
    }
    near(S.HanCity.forestLevel(179, 2.54), 12.213);
    near(S.HanCity.forestLevel(297, 66.7), 5.223);
    // At the roof junction even a portrait lens should clear the
    // overhead trusses and the narrow poles beside the service drive.
    for (const itinerary of [
      ['skyway', 'hall', 'wood'],
      ['skyway', 'roof', 'wood'],
      ['yard', 'terrace', 'court'],
      ['yard', 'stage'],
      ['yard', 'court'],
    ]) {
      const stops = itinerary.map((n) => g.names.find((p) => p.code === n));
      for (const path of [R.join(g, stops), R.join(g, stops.slice().reverse())]) {
        for (const [w, h] of [
          [1080, 840],
          [390, 844],
        ]) {
          let prev;
          for (let k = 0; k <= path.length; k += 0.14) {
            const p = R.pose(path, k);
            const view = C.optic(g, follow, p, w, h, false, [0, 0], sight);
            assert.ok(!view.firstPerson && view.distance > 2.2);
            if (prev) assert.ok(P.gap(view.eye, prev) < 0.7);
            prev = view.eye;
          }
        }
      }
    }
  }
  if (!g.nodeul) {
    // The tanks cut actual holes through all of the grass layers.
    // Recover their removed area from the packed float mesh.
    const point = P.seonyuFrame.point;
    const formats = [
      [1440, 818],
      [390, 844],
      [842, 388],
    ];
    for (const code of ['shade', 'ivy', 'time', 'bamboo', 'brick']) {
      const { eye: lens, target } = S.HanGarden.lens(code);
      const camera = { ...C.initial(g), ...C.viewpoint(lens, target) };
      for (const [w, h] of formats) {
        const view = C.optic(g, camera, pose, w, h);
        near(P.gap(lens, view.eye), 0, 1e-5);
        assert.ok(sight(view.eye, view.look, view.distance) >= view.distance - 0.01);
        near(view.project(camera.center)[0], w * 0.5, 0.008);
        near(view.project(camera.center)[1], h * 0.5, 0.008);
      }
    }
    assert.equal(S.HanGarden.lens('gate'), null);
    // The gallery lights used to cut into a portrait camera on the way
    // back up, causing a four metre jump between consecutive samples.
    const stops = ['time', 'brick'].map((id) => g.names.find((n) => n.code === id));
    for (const order of [stops, stops.slice().reverse()]) {
      const path = R.join(g, order);
      for (const [w, h] of formats) {
        let previous;
        for (let at = 0; at <= path.length; at += 0.14) {
          const sample = R.pose(path, at);
          const view = C.optic(g, follow, sample, w, h, false, [0, 0], sight);
          assert.ok(!view.firstPerson);
          if (sample.edge.way === 'garden-walk') assert.ok(view.eye[1] < 9.01);
          if (previous) assert.ok(P.gap(previous, view.eye) < 0.35);
          previous = view.eye;
        }
      }
    }
    const places = S.HanGarden.columnsAt;
    assert.equal(new Set(places.map((p) => p.join('/'))).size, 35);
    for (const edge of g.byId.get('ivy-aisle').edges) {
      for (const [x, z] of places) {
        const d = P.edgePoint(point(x, z, 6.325), edge.a.p, edge.b.p);
        assert.ok(d.d > 1.78);
      }
    }
    const cap = H.writer();
    S.HanGarden.surface(cap, g.outline, 9.89, 0x00ff00, H.M.grass);
    const { vertices, indices } = cap.finish();
    let area = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const tri = [0, 1, 2].map((k) => [vertices[12 * indices[i + k]], vertices[12 * indices[i + k] + 2]]);
      area += Math.abs(H.area(tri));
    }
    const pits = S.HanGarden.pits.reduce((a, [x, z, u, v]) => a + (u - x) * (v - z), 0);
    near(area + pits, Math.abs(H.area(g.outline)), 0.35);
  }
  const route = R.circuit(g);
  const metro = S.HanMetro,
    terrainGrid = metro.surface(g);
  // The CPU building elevations and the submitted DSM share one triangulation.
  const surface = S.HanCity.relief(g).vertices;
  for (let i = 0; i < terrainGrid.points.length; i += 17) {
    const [x, y, z] = terrainGrid.points[i];
    near(surface[12 * i + 1], y, 0.0001);
    if (i % terrainGrid.w !== terrainGrid.w - 1 && i + terrainGrid.w < terrainGrid.points.length)
      near(terrainGrid.sample(x, z), y, 0.00001);
  }
  const world = metro.placements(g);
  assert.ok(world.every(Number.isFinite));
  assert.equal(world.length / 7, g.nodeul ? 20254 : 23085);
  for (let i = 0; i < world.length; i += 7) {
    const [x, y, z, a, w, h, d] = world.subarray(i, i + 7);
    assert.ok(w >= d && d > 0 && h > 0 && a >= 0 && a < Math.PI);
    assert.ok(y + h >= Math.max(4.58, terrainGrid.sample(x, z)) - 0.02);
    assert.ok(Math.hypot(x, z) <= 7550.1);
  }
  const deckRoads = traffic
    .filter((t) => t.kind === 'road' && t.core)
    .map((r) => ({
      line: r.core.map(([x, , z]) => [x, z]),
      radius: r.width / 2 + (g.nodeul ? 4 : 3.93),
    }));
  assert.equal(deckRoads.length, 2);
  function clearDecks(x, y, z, w, h) {
    if (y + h < (g.nodeul ? 10 : 8) || Math.abs(x) > 820 || Math.abs(z) > 700) return;
    for (const { line, radius } of deckRoads) {
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1],
          b = line[i],
          padding = radius + w * 0.5;
        if (x < Math.min(a[0], b[0]) - padding || x > Math.max(a[0], b[0]) + padding) continue;
        if (z < Math.min(a[1], b[1]) - padding || z > Math.max(a[1], b[1]) + padding) continue;
        assert.ok(P.edgePoint([x, z], a, b).d >= padding);
      }
    }
  }
  for (const { p, w, h } of green.trees) clearDecks(...p, w, h);
  assert.equal(green.distant.length % 7, 0);
  for (let i = 0; i < green.distant.length; i += 7) {
    const [x, y, z, tile, w, h, color] = green.distant.slice(i, i + 7);
    clearDecks(x, y, z, w, h);
    assert.ok([x, y, z, w, h].every(Number.isFinite));
    assert.ok(w > 0 && h > 0 && y > 0 && [0, 2, 3].includes(tile));
    assert.ok(Number.isInteger(color) && color > 0 && color <= 0xffffff);
  }
  let canopies = 0;
  const trees = metro.trees(green.distant, (mesh, kind) => {
    assert.equal(kind, 4);
    assert.ok(mesh.vertices.every(Number.isFinite));
    assert.equal(mesh.vertices.length, 48);
    assert.equal(mesh.indices.length, 6);
    assert.ok(mesh.indices.every((i) => i < 4));
    return {
      place(rows) {
        canopies = rows.length / 7;
      },
      draw() {},
    };
  });
  assert.equal(trees.count, green.distant.length / 7);
  assert.ok(trees.count > 20000);
  const sample = metro.cover(g);
  assert.equal(sample.pixels.length, 4 * sample.width * sample.height);
  // Recover every original aggregate from the actual RGBA texture.
  const treesAndBuildings = Buffer.alloc(sample.width * sample.height);
  for (let i = 0; i < treesAndBuildings.length; i++) {
    const at = i * 4;
    treesAndBuildings[i] = 16 * (sample.pixels[at] / 17) + sample.pixels[at + 1] / 17;
  }
  assert.equal(
    require('node:crypto').createHash('sha256').update(treesAndBuildings).digest('hex'),
    '9516446efd343b834e56b9cc6dd7016fa167cd9c51f1826a095440730c6da7ef',
  );

  const uv = sample.crop;
  const [lat, lon] = g.data.origin;
  near((uv[0] + (126.9856 - lon) * g.data.units[0] * uv[2]) * sample.width, 278.4);
  near((uv[1] + (lat - 37.5515) * g.data.units[1] * uv[3]) * sample.height, 108.75);
  let drawn = -1;
  const buildings = metro.scene(g, (mesh, kind) => {
    assert.equal(kind, 3);
    assert.equal(mesh.indices.length, 30);
    return {
      place(rows) {
        drawn = rows.length / 7;
      },
      draw() {},
    };
  });
  // Keep the two western bridges on the right carriageways, independent
  // of the order in which OSM roads were clipped and serialized.
  const horizon = S.HanHorizon;
  const spans = horizon.data(g);
  const offDeck = (b, x, z) =>
    Math.min(
      ...b.points
        .slice(1)
        .map(([u, , v], j) => P.edgePoint([x, z], [b.points[j][0], b.points[j][2]], [u, v]).d),
    );
  for (const b of spans.values()) {
    assert.ok(b.start > 0 && b.start < b.end && b.end < b.len);
    assert.ok(b.w >= 10 && b.w < 90 && b.len > 930);
    assert.ok(b.points[0][2] > b.points.at(-1)[2]);
    near(P.gap(b.p(0), b.points[0]), 0);
    near(P.gap(b.p(b.len), b.points.at(-1)), 0);
    for (const d of [b.start, b.end, b.len / 2]) {
      const [x, , z] = b.p(d);
      near(offDeck(b, x, z), 0);
    }
  }
  const { islands, banks, far } = horizon.land(g);
  assert.equal(banks.length + far.length + islands.length, g.banks.length + g.data.far.length);
  assert.equal(islands.length, 2);
  for (const ring of islands) {
    assert.ok(Math.abs(H.area(ring)) > 118000);
    assert.equal(H.ears(ring).length, (ring.length - 2) * 3);
  }
  let planted = 0;
  const arch = spans.get('seogang');
  const [x, , z] = arch.p(915);
  assert.ok(islands.some((pts) => P.inside([x, z], pts)));
  horizon.groves(g, (x, y, z, w, h) => {
    assert.ok(islands.some((pts) => P.inside([x, z], pts)));
    if (offDeck(arch, x, z) < arch.w / 2 + 4) assert.ok(y + h < arch.h - 2);
    planted++;
  });
  assert.ok(planted > 3000 && planted < 4300);
  if (!g.nodeul) {
    const red = spans.get('seongsan'),
      cup = spans.get('worldcup');
    for (const [id, here, other] of [
      [333733073, red, cup],
      [867638577, cup, red],
      [153042830, cup, red],
    ]) {
      const [, w, ...line] = g.data.roads.find(([i]) => i === id);
      assert.ok(w < 0 && horizon.replaced(g, id));
      let used = 0,
        ok = 0;
      H.along(
        P.pairs(line, 1).map((q) => H.at(q, 0)),
        5,
        ([x, , z]) => {
          used++;
          if (offDeck(here, x, z) <= here.w / 2) ok++;
          assert.ok(offDeck(other, x, z) > 535);
        },
      );
      assert.ok(used > 200 && ok / used > (id === 867638577 ? 0.96 : 0.999));
    }
    const { d, axis, top, stays } = horizon.tower(cup);
    assert.equal(stays.length, 22);
    near((Math.atan2(top - cup.h, d - axis(top)) * 180) / Math.PI, 78);
    assert.ok(cup.p(axis(top))[2] > cup.p(d)[2]);
    assert.equal(stays.filter(([, p]) => p[2] > cup.p(d)[2]).length, 11);
    for (const [a, b] of stays) {
      assert.ok(a[1] > b[1] && a[1] < top);
      near(offDeck(cup, b[0], b[2]), 0);
    }
  } else {
    const high = spans.get('banpo'),
      low = spans.get('jamsu');
    assert.ok(high.h - low.h > 10 && high.w > low.w);
    H.along(low.points, 15, ([x, , z]) => assert.ok(offDeck(high, x, z) < 2.2));
  }
  const stops = S.HanDistrict.vistas(g);
  assert.equal(new Set(stops.map((v) => v.key)).size, 8);
  const details = S.HanBridges.vistas(g);
  assert.deepEqual(
    details.map((v) => v.key),
    g.nodeul ? ['arch', 'stone', 'pier'] : ['arch', 'girder', 'lane'],
  );
  for (const v of details) {
    assert.ok(v.bridge && v.en && v.ko && v.narrow && !v.visitor);
    for (const [w, h] of [
      [1366, 768],
      [840, 960],
      [320, 568],
      [390, 844],
    ]) {
      const view = C.optic(g, { ...C.initial(g), ...v }, g.names[0], w, h);
      const [x, y] = view.project(view.center);
      near(x, w / 2, 0.016);
      near(y, h / 2, 0.016);
      assert.ok(view.eye[1] > 2.5 && view.distance > 4);
      assert.ok(sight(view.eye, view.look, Math.min(2, view.distance)) >= 1.998);
    }
  }
  const vistas = [...stops, ...shots, ...details, ...S.HanCruise.vistas(g)];
  // Shareable views carry only allowlisted landmark and light codes.
  // A walkway and its overview can have the same name.
  const destinations = [...g.names.map((p) => [p, null]), ...vistas.map((v) => [null, v]), [null, null]];
  const links = new Set();
  for (const [p, v] of destinations) {
    for (const light of [-1, 0, 1, 2, 3]) {
      const hash = R.link(g, p, v, light);
      assert.ok(!links.has(hash));
      links.add(hash);
      const route = R.readLink(hash);
      for (const setting of ['park', 'quiet', 'festival']) {
        const other = R.link(g, p, v, light, setting);
        const spot = setting === 'park' ? route.spot : route.spot || 'all';
        assert.deepEqual(R.readLink(other), { ...route, spot, setting });
        assert.equal(other === hash, setting === 'park');
        assert.equal(R.link(g, p, v, light, 'unknown'), hash);
      }
      assert.equal(route.park, g.key);
      assert.equal(route.light, light);
      if (p) assert.equal(route.spot, p.code);
      else if (v)
        assert.equal(
          vistas.find((o) => R.spotCode(g, o) === route.spot),
          v,
        );
      else assert.equal(route.spot, light < 0 ? '' : 'all');
    }
  }
  for (const bad of [
    '#world',
    '#world/unlisted/yard',
    '#world/nodeul/../../visit',
    '#world/seonyudo/%3Cscript%3E',
    '#world/nodeul/court/23:01',
    '#world/seonyudo/ivy?minutes=10',
    '#world/nodeul/court/noon/start',
    '#world/nodeul/terrace/night/festival/alice',
    '#world/seonyudo/stage/night/people=50',
  ])
    assert.equal(R.readLink(bad), null);

  for (const v of stops) {
    if (!spans.has(v.key)) continue;
    const [x, , z] = v.anchor;
    assert.ok(offDeck(spans.get(v.key), x, z) < 1.6);
  }
  for (const v of stops) {
    const view = C.optic(g, { ...C.initial(g), ...v }, R.pose(route, 0), 1400, 900);
    const visible = trees.draw({}, view.vp);
    assert.ok(visible > 0 && visible < trees.count && visible === canopies);
    const draft = trees.draw({}, view.vp, 0.004);
    assert.ok(draft > 0 && draft <= visible);
    assert.equal(visible, trees.draw({}, view.vp));
    const count = buildings.draw({}, view.vp);
    assert.ok(count > 0 && count < buildings.count && count === drawn);
    const coarse = buildings.draw({}, view.vp, 0.0058);
    assert.ok(coarse > 0 && coarse <= count);
    assert.equal(count, buildings.draw({}, view.vp));
  }

  for (const map of [false, true])
    for (const size of [
      [375, 812],
      [1417, 769],
    ]) {
      const view = C.optic(g, C.initial(g), R.pose(route, 0), ...size, map, [0.07, -0.05]);
      let matches = 0;
      for (const edge of edges) {
        const q = R.point(edge, 0.425);
        const pt = view.project(q.p);
        if (!pt) continue;
        const [x, z] = view.ground(pt[0], pt[1], q.p[1]);
        near(Math.hypot(q.p[0] - x, q.p[2] - z), 0, 0.05);
        const pick = C.closest(g, view, pt[0], pt[1], 0.001);
        assert.ok(pick);
        if (pick.edge !== edge) continue;
        near(pick.u, q.u, 0.00003);
        matches++;
      }
      assert.ok(matches > 0.95 * g.edges.length);
    }
}
