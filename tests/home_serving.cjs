'use strict';
const assert = require('node:assert/strict');
for (const module of [
  'food_data',
  'foods',
  'dynamics',
  'home_map',
  'home_day',
  'home_mesh',
  'home_cup',
  'home_serving',
  'home_tray',
  'home_kitchen',
  'home_jaw',
  'home_avatar',
  'walkway_motion',
  'home_footsteps',
  'home_gait',
  'home_sneaker',
  'chair_motion',
  'home_chair',
  'home_actor',
  'home_player',
])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + module + '.js');
const { Dynamics: D, Foods: F } = globalThis.HWMStudio;
const { HomeMesh: G, HomeServing: P, HomeKitchen: K, HomeActor: Actor, HomePlayer: Player } = globalThis.HWMStudio;
const plate = P.plan(D.makeEvent('meal', 0, F.meal([F.entry('pie', 12)], 20)));
const { add, sub, scale } = G;
const dist = (a, b) => Math.hypot(...sub(a, b));
const tableDistance = (p) => Math.hypot(Math.max(0, p[2] + 0.48), Math.max(0, p[1] - 0.795));
const mins = {},
  info = {};
function sample(key, x, t) {
  if (mins[key] == null || mins[key] > x) {
    mins[key] = x;
    info[key] = t;
  }
}
function posed(phase, checkArm = false) {
  const action = { kind: 'meal', id: 'table', served: true, foods: ['pie'], plate, phase };
  const d = K.describe(action),
    f = Actor.mealPose(d, 0.13 + 0.096 * d.reach);
  const g = G.create(),
    center = add(f.grip, [-2.51, 0.617, Actor.seat('table').p[1]]);
  g.group(...center, d.turn, () => P.hand(g, d), d.roll, d.tilt);
  if (d.reach === 1) assert(dist(add(f.grip, K.contact(d)), f.lips) < 1e-12);
  const stacks = [0, 1, 2]
    .map((i) => P.spot(i))
    .map(([x, y, z], i) => [x, 0.8126 + 0.029 * Math.ceil((d.frame.stock - i) / 3), z]);
  for (const { points: a } of g.patches)
    for (let i = 0; i < a.length; i += 6) {
      const x = a[i],
        y = a[i + 1],
        z = a[i + 2];
      if (z < -0.56 && y < 1.08) {
        const dr = Math.hypot(x + 2.51, z + 0.748);
        sample('dish', y - (dr < 0.131 ? Math.min(0.824, 0.811 + Math.max(0, dr - 0.085) * 0.304) : 0.797), phase);
        for (const [cx, cy, cz] of stacks)
          if (cy > 0.813) sample('pile', Math.max(y - cy, Math.hypot(x - cx, z - cz) - 0.0365), phase);
      }
      const [u, v, w] = d.axes.map(
        (ax) => ax[0] * (x - center[0]) + ax[1] * (y - center[1]) + ax[2] * (z - center[2]),
      );
      if (d.frame.fraction > 0) sample('finger', Math.max(Math.abs(v) - 0.0145, Math.hypot(u, w) - 0.0365), phase);
    }
  if (!checkArm) return;
  const occ = new Float32Array(96);
  const mesh = Actor.build({
    ...Player.initial(),
    ...Actor.seat('table'),
    action,
    plan: true,
    occlusion: occ,
    coarse: true,
  });
  const joint = (k) => Array.from(occ.slice(k, k + 3));
  const shoulder = joint(56),
    elbow = joint(60),
    wrist = joint(76);
  assert(Math.abs(dist(shoulder, elbow) - 0.28) < 3e-6);
  assert(Math.abs(dist(elbow, wrist) - 0.261) < 3e-6);
  for (let i = 0; i <= 20; i++) {
    const u = i / 20;
    sample('sleeve1', tableDistance(add(elbow, scale(sub(wrist, elbow), u))) - (0.067 - 0.025 * u), phase);
    sample('sleeve2', tableDistance(add(elbow, scale(sub(shoulder, elbow), u))) - (0.067 + 0.01 * u), phase);
  }
  for (const p of mesh)
    if (p.m === G.Mat.sleeve || p.m === G.Mat.knit) {
      const a = p.points;
      for (let i = 0; i < a.length; i += 6) {
        const x = a[i],
          y = a[i + 1],
          z = a[i + 2];
        if (z > -0.48 || y < 0.721 || x < -3.09 || x > -1.93) continue;
        sample('fabric', y - 0.793, phase);
      }
    }
}
for (let k = 0; k <= 720; k++) posed(k / 720, k % 5 === 0);
// Resolve the brief approach and release windows of one whole piece.
for (let k = 0; k <= 210; k++) {
  posed((27 + (k / 210) * 0.22) / 36);
  posed((29 + 0.61 + (k / 210) * 0.39) / 36);
}
for (const key of ['dish', 'pile', 'finger', 'sleeve1', 'sleeve2', 'fabric'])
  assert(mins[key] > 0, key + ' contact at ' + info[key]);
assert(mins.finger < 0.0005);

// Integer minute commits, per-second previews and truncated replays
// must all use the same numerator and the full, unrounded offer.
const near = (a, b, e = 1e-8) => assert.ok(Math.abs(a - b) < e, a + ' differs from ' + b);
const full = P.timeline(plate);
assert.equal(plate.bites, 36);
assert.deepEqual(P.weight(plate, 0.5), { grams: 234, rest: 234, carbs: 150, sugars: 84 });
for (const grams of [1, 2.58, 9.18, 13, 16, 33, 39, 41.77, 105.7, 172.01, 195, 224, 468, 555]) {
  const meal = D.makeEvent('meal', 0, F.meal([F.entry('pie', grams, 'grams')], 20));
  const original = P.timeline(P.plan(meal));
  for (const kept of [1, 2, 7, 11, 19, 20]) {
    const p = P.plan(kept === 20 ? meal : D.serve(meal, kept));
    const tl = P.timeline(p);
    near(tl.end, original.seek(kept / 20));
    let previous = -1;
    for (let second = 0; second <= kept * 60; second++) {
      const t = second / (kept * 60),
        phase = tl.seek(t),
        frame = P.state(p, phase);
      const weight = P.weight(p, t);
      assert(phase > previous);
      previous = phase;
      near(t, tl.read(phase));
      near(phase, original.seek(second / 1200));
      near(weight.rest, frame.left * 39);
      near(weight.rest + weight.grams, grams);
      near(weight.sugars, (meal.sugars * second) / 1200);
      near(weight.carbs, (meal.amount * second) / 1200);
    }
    let phase = 0;
    for (let b = 1; b <= p.bites && phase < tl.end; b++) {
      phase = tl.step(phase, 1);
      near(tl.read(phase), P.atIndex(p, b));
    }
    near(phase, tl.end);
    for (let i = 0; i < p.bites + 1; i++) phase = tl.step(phase, -1);
    near(phase, 0);
  }
}
for (let i = 0; i <= plate.bites; i++) {
  const phase = i / plate.bites;
  near(full.read(phase), phase);
  near(full.seek(phase), phase);
  if (i < plate.bites) near(full.step(full.step(phase, 1), -1), phase);
}
// Returning to a plate resumes with its former cut. The original meal,
// full time and grams remain the common denominator across visits.
for (const grams of [1, 15.56, 39, 105.7, 468, 555]) {
  const source = D.makeEvent('meal', 0, F.meal([F.entry('pie', grams, 'grams')], 20));
  for (let before = 1; before < 20; before++) {
    const left = 20 - before;
    const saved = P.waiting({ source, eaten: before, left });
    const p0 = P.plan(D.serve(source, before));
    const last = P.state(p0, P.timeline(p0).end);
    near(last.left, saved.plate.count);
    if (last.fraction > 1e-8) near(last.fraction, saved.plate.first);
    const mesh = G.create();
    P.setDown(mesh, saved.plate);
    assert(mesh.patches.length);
    for (const kept of new Set([1, left])) {
      const p = P.plan(D.serve(source, kept), before);
      const t = P.timeline(p);
      for (const second of [0, 1, kept * 30, kept * 60 - 1, kept * 60]) {
        const part = second / (kept * 60);
        const frame = P.state(p, t.seek(part));
        const w = P.weight(p, part);
        const share = (before + second / 60) / 20;
        near(t.read(t.seek(part)), part);
        near(w.rest, frame.left * 39);
        near(w.rest, grams * (1 - share));
        near(w.grams, grams * share);
        near(w.carbs, source.amount * share);
        near(w.sugars, source.sugars * share);
      }
    }
  }
}
const mix = D.makeEvent('meal', 0, F.meal([F.entry('gimbap'), F.entry('egg', 2), F.entry('juice')], 18));
const cut = P.plan(D.serve(mix, 9));
assert.equal(cut.bites, undefined);
near(P.timeline(cut).end, 0.5);
near(P.weight(cut, 1).grams, 265);
near(P.weight(cut, 1).carbs, 33.15);
assert.equal(P.plan({ kind: 'water' }), null);

// Integrate the actual oriented triangles. Ignore collapsed patches at
// an endpoint. Every other edge has exactly two incident faces.
function volume(fraction) {
  const local = G.create();
  P.solid(local, P.section(fraction));
  const { vertices: v, indices: ix } = G.arrays(local.patches),
    edges = new Map();
  const xyz = (i) => Array.from(v.slice(ix[i] * 13, ix[i] * 13 + 3));
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  let sum = 0;
  for (let i = 0; i < ix.length; i += 3) {
    const a = xyz(i),
      b = xyz(i + 1),
      c = xyz(i + 2);
    const n = G.cross(sub(b, a), sub(c, a));
    if (Math.hypot(...n) < 1e-15) continue;
    assert(dot(n, v.slice(ix[i] * 13 + 3, ix[i] * 13 + 6)) >= 0);
    sum += dot(a, n) / 6;
    for (const [p, q] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const key = [p.toString(), q.toString()].sort().join('/');
      edges.set(key, (edges.get(key) || 0) + 1);
    }
  }
  assert([...edges.values()].every((n) => n === 2));
  return sum;
}
const unit = volume(1);
assert(unit > 0);
for (const f of [0, 1e-7, 1e-5, 0.001, 0.005, 0.04, 0.08, 0.17, 1 / 3, 0.5, 2 / 3, 0.89, 0.999])
  near(volume(f) / unit, f, 3e-8);
const m = G.create(),
  shade = new Float32Array(32);
P.onTray(m, plate, shade);
assert([0, 1, 2].every((i) => shade[4 * i + 3] > 0));
assert(m.patches.every((p) => p.points.every(Number.isFinite)));
