'use strict';
// Geometry in millimetres. Compare the actual indexed surfaces from the
// WebGL upload, including the coffee handle, spoon stem and cake piping.
const assert = require('node:assert/strict');
for (const module of [
  'food_data',
  'foods',
  'dynamics',
  'home_mesh',
  'home_cup',
  'home_serving',
  'home_noodles',
  'home_kitchen',
  'home_tray',
  'home_jaw',
  'home_avatar',
])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + module + '.js');
const {
  HomeAvatar: avatar,
  HomeMesh: G,
  HomeKitchen: K,
  HomeServing: P,
  HomeTray: tray,
  Foods: F,
  Dynamics: D,
} = globalThis.HWMStudio;
const plate = P.plan(D.makeEvent('meal', 0, F.meal([F.entry('pie', 12)], 20)));
// Test the triangle surfaces supplied to the renderer, including the
// oblique triangles across each crease. Cull disjoint boxes first.
function triangles(parts) {
  const { vertices, indices } = G.arrays(parts);
  const v = Array.from({ length: vertices.length / 13 }, (_, i) =>
    [vertices[i * 13], vertices[i * 13 + 1], vertices[i * 13 + 2]].map((x) => x * 1000),
  );
  const result = [];
  let n = 0;
  for (let p = 0; p < parts.length; p++) {
    const { nx, ny } = parts[p];
    for (let i = 0; i < nx * ny * 2; i++) {
      const a = v[indices[n++]],
        b = v[indices[n++]],
        c = v[indices[n++]];
      const lo = a.map((x, j) => Math.min(x, b[j], c[j])),
        hi = a.map((x, j) => Math.max(x, b[j], c[j]));
      result.push({ a, b, c, lo, hi, p });
    }
  }
  return result;
}
// Median split along the widest axis keeps the full mesh sweep small.
function bounds(rows) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < 3; i++)
    for (const row of rows) {
      lo[i] = Math.min(lo[i], row.lo[i]);
      hi[i] = Math.max(hi[i], row.hi[i]);
    }
  if (rows.length < 12) return { lo, hi, rows };
  const span = hi.map((x, i) => x - lo[i]),
    axis = span.indexOf(Math.max(...span));
  rows.sort((a, b) => a.lo[axis] + a.hi[axis] - b.lo[axis] - b.hi[axis]);
  const half = Math.floor(rows.length / 2);
  return { lo, hi, left: bounds(rows.slice(0, half)), right: bounds(rows.slice(half)) };
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// Möller–Trumbore with the ray bounded to an open edge.
function cutsEdge(a, b, tri) {
  const d = G.sub(b, a),
    u = G.sub(tri.b, tri.a),
    v = G.sub(tri.c, tri.a);
  const n = G.cross(d, v),
    den = dot(u, n);
  if (Math.abs(den) < 1e-9) return false;
  const p = G.sub(a, tri.a),
    s = dot(n, p) / den;
  if (s < 0 || s > 1) return false;
  const q = G.cross(p, u),
    t = dot(d, q) / den;
  if (t < 0 || s + t > 1) return false;
  const r = dot(v, q) / den;
  return r > 0 && r < 1;
}
function pierces(f, g) {
  return cutsEdge(f.a, f.b, g) || cutsEdge(f.a, f.c, g) || cutsEdge(f.b, f.c, g);
}
function contacts(f, tree, report) {
  for (let i = 0; i < 3; i++) if (f.lo[i] > tree.hi[i] || f.hi[i] < tree.lo[i]) return;
  if (tree.left) {
    contacts(f, tree.left, report);
    contacts(f, tree.right, report);
  } else if (tree.rows) {
    for (const t of tree.rows) contacts(f, t, report);
  } else if (pierces(f, tree) || pierces(tree, f)) report(f, tree);
}
function nearFace(p, t) {
  const a = G.sub(p, t.a),
    b = G.sub(t.b, t.a),
    c = G.sub(t.c, t.a);
  const d = dot(b, b),
    e = dot(b, c),
    f = dot(c, c),
    u = dot(a, b),
    v = dot(a, c),
    w = d * f - e * e;
  const x = (f * u - e * v) / w,
    y = (d * v - e * u) / w;
  if (x >= 0 && y >= 0 && x + y <= 1) return Math.sqrt(Math.max(0, dot(a, a) - u * x - v * y));
  const edge = (s, t) => {
    const a = G.sub(s, t),
      b = G.sub(p, t),
      u = Math.min(1, Math.max(0, dot(b, a) / (dot(a, a) || 1)));
    return Math.sqrt(Math.max(0, dot(b, b) - 2 * u * dot(a, b) + u * u * dot(a, a)));
  };
  return Math.min(edge(t.a, t.b), edge(t.b, t.c), edge(t.c, t.a));
}
function nearMesh(p, t, r) {
  for (let i = 0; i < 3; i++) if (p[i] - r > t.hi[i] || p[i] + r < t.lo[i]) return r;
  if (t.left) return nearMesh(p, t.right, nearMesh(p, t.left, r));
  if (t.rows) {
    for (const q of t.rows) r = nearMesh(p, q, r);
    return r;
  }
  return Math.min(r, nearFace(p, t));
}
function check(label, parts, object, count = 1, gripping = true) {
  const target = bounds(triangles(object));
  const fingers = parts.filter((p) => p.m === G.Mat.skin);
  assert.equal(fingers.length, count * 6);
  assert.equal(parts.filter((p) => p.m === G.Mat.nail).length, count * 10);
  for (const patch of parts) {
    const { points: p, nx, ny, m } = patch;
    for (let i = 0; i < p.length; i += 6) {
      assert(Number.isFinite(p[i] + p[i + 1] + p[i + 2]));
      assert(Math.abs(Math.hypot(p[i + 3], p[i + 4], p[i + 5]) - 1) < 1e-5);
    }
    if (m === G.Mat.skin)
      for (let j = 0; j <= ny; j++) {
        const start = j * (nx + 1) * 6;
        for (let k = 0; k < 6; k++)
          assert(Math.abs(p[start + k] - p[start + k + nx * 6]) < 1e-6, label + ' open seam');
      }
  }
  for (const t of triangles(parts))
    contacts(t, target, (p, q) => assert.fail(label + ' hand ' + p.p + ' crosses object ' + q.p));
  if (!gripping) return;
  // A collision-free hand off to the side is not a grasp. At least two
  // distinct digits on each hand have to come close to the surface.
  for (let side = 0; side < count; side++) {
    let touches = 0;
    for (const { points: p } of fingers.slice(6 * side + 1, 6 * side + 6)) {
      let gap = 3;
      for (let j = 0; j < p.length; j += 6)
        gap = nearMesh([p[j] * 1000, p[j + 1] * 1000, p[j + 2] * 1000], target, gap);
      if (gap < 2.5) touches++;
    }
    assert(touches >= 2, label + ' unsupported');
  }
}
for (const coarse of [false, true]) {
  const make = () => G.create(1839, coarse);
  for (const item of [...F.labels, 'water', 'coffee', 'bowl']) {
    const kind = ['water', 'coffee'].includes(item) ? item : 'meal';
    const id = item === 'bowl' ? 'fridge' : item === 'water' ? 'sink' : 'table';
    const d = K.describe({ kind, id, foods: [item === 'bowl' ? 'rice' : item], phase: 0.48 });
    const hand = make(),
      object = make();
    avatar.foodGrip(hand, d);
    K.held(object, d);
    check(item + ' coarse=' + coarse, hand.patches, object.patches);
  }
  for (const t of [0, 0.085, 0.12, 0.15, 0.21, 0.36, 0.396, 0.584, 0.62]) {
    const d = P.dish(plate, (27 + t) / 36, true);
    const hand = make(),
      object = make();
    P.hand(hand, d);
    P.held(object, d);
    check('lifting ' + t + ' coarse=' + coarse, hand.patches, object.patches, 1, d.lift === 1 && t < 0.45);
  }
  const ramen = P.plan(D.makeEvent('meal', 0, F.meal([F.entry('ramyeon')])));
  for (const t of [0, 0.046, 0.075, 0.12, 0.46, 0.557, 0.587, 0.61]) {
    const d = K.describe({ kind: 'meal', id: 'table', plate: ramen, phase: t / ramen.portions });
    const hand = make(),
      sticks = make();
    avatar.foodGrip(hand, d);
    K.held(sticks, d);
    check('chopsticks at ' + t + ' coarse=' + coarse, hand.patches, sticks.patches);
  }
  const carried = make();
  tray.carry(carried, ['pie'], tray.pose(0.33, true), false, null, plate);
  const skin = (p) => p.m === G.Mat.skin || p.m === G.Mat.nail;
  check(
    'tray coarse=' + coarse,
    carried.patches.filter(skin),
    carried.patches.filter((p) => !skin(p)),
    2,
  );
}

// Both grips are fixed in object space. Also check the moving right
// arm against the rim and the opposite hand on the way in and out.
for (const module of ['walkway_motion', 'home_gait', 'home_dishes', 'home_actor'])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + module + '.js');
const {
  HomeDishes: washing,
  HomeActor: actor,
  HomeCup: { sink },
} = globalThis.HWMStudio;
const setup = (phase, coarse) =>
  actor.build({
    p: sink.feet,
    heading: -Math.PI / 2,
    plan: false,
    action: { id: 'sink', kind: 'dishes', phase },
    coarse,
  });
function splitHands(phase, coarse) {
  const list = setup(phase, coarse);
  const start = list.findIndex((v) => v.m === G.Mat.ceramic),
    left = list.findIndex((v, i) => i > start && v.m === G.Mat.skin);
  const sponge = list.findIndex((v, i) => i > left && v.m === G.Mat.linen);
  const right = list.findIndex((v, i) => i > sponge && v.m === G.Mat.skin);
  const hand = (i) => list.slice(i, i + 16);
  return {
    plate: list.slice(start, left),
    left: hand(left),
    sponge: list.slice(sponge, sponge + 12),
    right: hand(right),
    cuffs: list.slice(0, start),
  };
}
function clear(parts, obstacles, label) {
  const tree = bounds(triangles(obstacles));
  for (const f of triangles(parts))
    contacts(f, tree, (a, b) => assert.fail(label + ' overlap at patches ' + a.p + ' and ' + b.p));
}
for (const coarse of [false, true]) {
  const hold = splitHands(0.4, coarse);
  check('plate', hold.left, hold.plate);
  check('sponge', hold.right, hold.sponge);
  for (const t of [
    0, 0.12, 0.18, 0.2, 0.211, 0.23, 0.29, 0.34, 0.41, 0.45, 0.52, 0.571, 0.62, 0.652, 0.68, 0.708, 0.798,
    0.92, 1,
  ]) {
    const { left, plate, sponge, right, cuffs } = splitHands(t, coarse);
    clear([...cuffs, ...right, ...sponge], plate, 'rim at ' + t);
    clear([...right, ...sponge], left, 'support hand at ' + t);
  }
}
for (let i = 0; i <= 1000; i++) {
  const q = washing.pose(i / 1000);
  for (const h of q.hands) {
    const reach = Math.hypot(...G.sub(h.shoulder, h.wrist));
    assert(reach < 0.28 + 0.261 && reach > 0.28 - 0.261, 'arm length');
  }
  if (q.water > 0) {
    assert(Math.hypot(...G.sub(q.hit, q.center)) < 0.0915, 'jet misses flat part');
    const [a, b, c] = q.hit,
      [x, y, z] = sink.spout;
    assert(b < y && Math.abs(sink.feet[1] - a - z) < 1e-7 && Math.abs(sink.feet[0] + c - x) < 1e-7);
  }
}
