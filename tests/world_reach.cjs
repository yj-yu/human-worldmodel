// Geometry checks for the reference scan. The forecasting evaluation
// remains independent of the rendered IK and contact constraints.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const assets = path.resolve(__dirname, '../src/human_worldmodel/studio3d/assets');
for (const name of [
  'math',
  'atlas_data',
  'atlas_details',
  'skin_model',
  'atlas_renderer',
  'world_data',
  'body',
  'gait_rig',
  'gait_data',
  'gait_timing',
  'reach_weights',
  'reach',
  'reach_props',
  'reach_bind',
  'reach_rig',
  'food_data',
  'foods',
  'dynamics',
  'session',
  'prompt',
  'world_reach',
]) {
  require(path.join(assets, 'hwm_' + name + '.js'));
}
const { Body, GaitRig: R, ReachRig: A, ReachProps: P, Reach: H, GaitData } = globalThis.HWMStudio;
const { point, sidePoint, turn, norm, sub } = R.skeleton;
const { layers } = Body.anatomy();
const value = (p, i) => p.bones.subarray(i * 8, i * 8 + 8);
const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) <= tolerance, a + ' vs ' + b);
const gap = (a, b) => norm(sub(a, b));
const xyz = (v, i) => v.subarray(i, i + 3);
const at = (pose, id, joint, side = -1) => point(value(pose, id), sidePoint(joint, side));
const skin = layers[0],
  snapshot = skin.vertices.slice();
assert.throws(() => A.frame('unknown', 0.1), RangeError);
assert.throws(() => A.frame('cup', NaN), RangeError);
assert.equal(A.walk(null), null);
const idle = A.neutral();
assert.equal(idle.stage, 'rest');
assert.equal(idle.props.liquid, 0);
assert.ok(idle.props.weights.every((b, i) => i % 8 !== 0 || b === P.still));
assert.equal(A.neutral(false).props, null);
for (const l of [...layers, ...Body.anatomy(true).layers]) {
  const w = A.bind(l);
  assert.equal(w.length, 8 * l.count);
  for (let i = 0; i < w.length; i += 8) {
    assert.equal(w[i + 4] + w[i + 5] + w[i + 6], 255);
    assert.ok(Math.max(w[i], w[i + 1], w[i + 2]) < A.joints);
  }
}
// Inner elbow and ribs overlap in X below the axillary fold.
for (const layer of [skin, Body.anatomy(true).layers[0]]) {
  const w = A.bind(layer),
    v = layer.vertices;
  let inner = 0,
    lift = 0;
  for (let i = 0, j = 0; i < v.length; i += 12, j += 8) {
    const x = Math.abs(v[i]),
      y = v[i + 1];
    if (w[j + 2] >= 38 && w[j + 6]) lift++;
    if (x >= 0.16 && x <= 0.18 && y >= 1.1 && y <= 1.157 && v[i + 2] < -0.025) {
      inner++;
      assert.ok(w[j + 4] === 0 || w[j + 4] === 255);
    }
  }
  assert.ok(inner > 0 && lift > 0);
}
// Splitting the hand, thigh and pelvis influences cannot move an existing
// walking mesh. This also checks DQS sign and exact byte-weight sums.
const stride = R.frame(GaitData.speeds[1], 65);
const adapted = A.walk(stride);
assert.equal(A.walk(adapted), adapted);
for (const l of layers) {
  const raw = R.deform(l, stride, 0.2, 0.3).vertices;
  const expanded = A.deform(l, adapted, 0.2, 0.3).vertices;
  assert.deepEqual(expanded, raw);
  const sitting = A.deform(l, idle, 0.3, 0.7).vertices;
  assert.ok(sitting.every(Number.isFinite));
}
const vs = A.deform(skin, idle).vertices;
let clearance = Infinity;
for (let i = 0; i < vs.length; i += 12) {
  if (Math.hypot(vs[i], vs[i + 2] + 0.137) < 0.168) clearance = Math.min(clearance, vs[i + 1] - P.seat);
}
near(clearance, 0, 0.002);

// Use just the hand and face vertices when sweeping the surface. The
// collision shapes are conservative cylinders and a sphere. This is a
// regression test, not a general-purpose contact or force solver.
const vertices = [],
  weights = [],
  binding = A.bind(skin);
for (let i = 0, j = 0; i < snapshot.length; i += 12, j += 8) {
  if (
    binding[j] < 17 &&
    !(snapshot[i + 1] > 1.47 && snapshot[i + 1] < 1.605 && Math.abs(snapshot[i]) < 0.055 && snapshot[i + 2] > 0.06)
  )
    continue;
  vertices.push(...snapshot.subarray(i, i + 12));
  weights.push(...binding.subarray(j, j + 8));
}
const sample = { vertices: new Float32Array(vertices), weights: new Uint8Array(weights) };
function contact(p, spec, held) {
  const v = A.deform(sample, p).vertices;
  const [a, b, c, d] = value(p, P.held),
    inv = [-a, -b, -c, d];
  let thumb = 1,
    digits = 1,
    face = 1;
  for (let i = 0, j = 0; i < v.length; i += 12, j += 8) {
    const id = sample.weights[j],
      x = v[i],
      y = v[i + 1],
      z = v[i + 2];
    if (Math.hypot(x + 0.109, z - 0.236) <= 0.238) assert.ok(y >= P.top - 0.001, 'hand below tabletop');
    if (id === 24 || Math.abs(y - p.prop[1]) > 0.09) continue;
    const [u, h, w] = turn(inv, sub(xyz(v, i), p.prop));
    let dist = Math.max(Math.abs(h) - spec.h, Math.hypot(u, w) - spec.r);
    if (p.shape === 'apple') dist = Math.hypot(u, h, w) - spec.r;
    if (p.shape === 'cup' && u < -0.035)
      dist = Math.min(dist, Math.hypot(Math.hypot(u + 0.035, h) - 0.028, w) - 0.0055);
    if (id < 17) face = Math.min(face, dist);
    else if (id >= 21 && id <= 23) thumb = Math.min(thumb, dist);
    else digits = Math.min(digits, dist);
  }
  assert.ok(Math.min(thumb, digits, face) > -0.0025, [p.shape, p.phase, thumb, digits, face].join(' '));
  if (held)
    assert.ok(
      Math.max(thumb, digits) < 0.0025,
      'grip misses object ' + [p.shape, p.phase, thumb, digits].join(' '),
    );
  if (p.contact === 1) assert.ok(face < 0.0025, 'missed lip ' + [p.shape, p.phase, face].join(' '));
}

for (const [shape, spec] of Object.entries(P.vessel)) {
  const { phase, task, seconds } = A.pathFor(shape);
  assert.deepEqual(
    phase.slice().sort((x, y) => x - y),
    phase,
  );
  assert.ok(seconds > 3 && seconds < 9);
  assert.equal(task, shape === 'food' ? 'apple' : shape);
  const [, grasp, peak, drop] = phase;
  const initial = A.frame(shape, 0),
    final = A.frame(shape, 1);
  near(gap(initial.prop, final.prop), 0);
  const mesh = P.mesh(shape, false);
  assert.ok(mesh.vertices.every(Number.isFinite));
  assert.ok(mesh.indices.every((i) => i < mesh.count));
  assert.ok(A.frame(shape, peak).stage === 'sip');
  let prev = null;
  for (let n = 0; n <= 400; n++) {
    const t = n / 400,
      p = A.frame(shape, t, { room: false });
    assert.equal(p.bones.length, A.joints * 8);
    assert.ok(p.bones.every(Number.isFinite));
    assert.equal(p.props, mesh);
    if (n % 50 === 0) assert.deepEqual(p.raw.x, H.sample(task, t).x);
    near(gap(p.goal, p.arm.wrist), 0);
    assert.ok(p.arm.elbowAngle > 40 && p.arm.elbowAngle < 145);
    assert.ok(p.arm.wristAngle < 40);
    for (const side of [-1, 1]) {
      const i = side < 0 ? 3 : 9;
      for (const [joint, a, b] of [
        ['hip', 0, i],
        ['knee', i, i + 1],
        ['ankle', i + 1, i + 2],
        ['shoulder', 1, i + 4],
        ['elbow', i + 4, i + 5],
        ['wrist', i + 5, side < 0 ? 17 : 24],
      ])
        near(gap(at(p, a, joint, side), at(p, b, joint, side)), 0);
    }
    near(gap(point(value(p, P.held), [0, 0, 0]), p.prop), 0);
    if (t < grasp || t > drop) near(gap(initial.prop, p.prop), 0);
    else near(p.grip, 1);
    if (prev) {
      assert.ok(gap(p.prop, prev.prop) < 0.022);
      assert.ok(gap(p.arm.wrist, prev.arm.wrist) < 0.022);
      assert.ok(gap(p.arm.elbow, prev.arm.elbow) < 0.014);
      for (let i = 0; i < p.bones.length; i++) assert.ok(Math.abs(p.bones[i] - prev.bones[i]) < 0.09);
      if (mesh.liquid) assert.ok(p.level <= prev.level + 1e-6);
    }
    prev = p;
    if (n % 4) continue;
    contact(p, spec, t >= grasp && t <= drop);
    const obj = A.deform(mesh, p).vertices;
    let low = Infinity,
      high = -Infinity,
      floor = Infinity;
    for (let i = 0; i < obj.length; i += 12) {
      floor = Math.min(floor, obj[i + 1]);
      if (!mesh.liquid || i < 12 * mesh.liquid) continue;
      low = Math.min(low, obj[i + 1]);
      high = Math.max(high, obj[i + 1]);
    }
    assert.ok(floor > P.top - 0.001);
    if (!n) near(floor, P.top, 0.001);
    if (mesh.liquid) near(low, high);
  }
  if (mesh.liquid) assert.ok(final.level < initial.level);
}
assert.deepEqual(skin.vertices, snapshot);

// One animation is a view into the selected intake. It must not create
// another intake or authorize a dose from the gesture itself.
const { WorldReach: U, ScenarioPrompt: Q, Dynamics: D } = globalThis.HWMStudio;
for (const [text, shape, amount] of [
  ['물 300ml 마시는 동작', 'glass', 300],
  ['커피 한 잔 마시는 모습', 'cup', 100],
  ['초코파이 두개 먹는 동작', 'food', 50],
  ['사과 1개 먹는 모습', 'apple', 25.1],
  ['show me drinking 250 ml water', 'glass', 250],
  ['show eating an apple in 3D', 'apple', 25.1],
  ['animate having coffee', 'cup', 100],
]) {
  const q = Q.parse(text);
  assert.equal(q.ok, true, text);
  assert.equal(q.view, 'reach');
  assert.equal(q.events.length, 1);
  near(q.events[0].amount, amount);
  assert.equal(U.shapeOf(q.events[0]), shape);
  assert.equal(U.active(q.events, 0).shape, shape);
}
for (const query of ['손목 경로 예측', '손목 모션 실험실', 'predict my wrist motion', 'wrist motion forecast']) {
  const q = Q.parse(query);
  assert.equal(q.view, 'reach-lab');
  assert.ok(q.keep && !q.events.length);
}
const replay = Q.parse('먹는 동작 보여줘');
assert.equal(replay.view, 'reach');
assert.ok(replay.keep && !replay.events.length);
const food = D.makeEvent('meal', 8, { duration: 20, amount: 55 });
const water = D.makeEvent('water', 8, { amount: 350 });
const cup = D.makeEvent('coffee', 10, { amount: 62 });
const walk = D.makeEvent('walk', 30, { duration: 10, amount: 4 });
const events = [walk, food, water, cup];
const before = JSON.stringify(events);
assert.equal(U.active(events, 7), null);
assert.equal(U.active(events, 8, 2).shape, 'glass');
assert.equal(U.active(events, 9, 2).shape, 'food');
assert.equal(U.active(events, 10).shape, 'cup');
assert.equal(U.active(events, 10, 1).shape, 'food');
assert.equal(U.active(events, 27).task, 'apple');
assert.equal(U.active(events, 28), null);
const state = {
  result: { current: { events }, base: { events: [D.makeEvent('water', 35, { amount: 144 })] } },
  minute: 35,
  pair: false,
};
assert.deepEqual(U.locate(state), { minute: 10 });
assert.deepEqual(U.locate(state, 1), { minute: 8, index: 1 });
assert.equal(U.locate(state, 0), null);
assert.equal(U.locate(state, 4), null);
assert.deepEqual(U.locate({ ...state, pair: true }), { minute: 35 });
assert.deepEqual(U.locate({ ...state, minute: 1 }), { minute: 8 });
assert.deepEqual(U.locate({ ...state, minute: 17 }), { minute: 17 });
assert.equal(U.locate({ result: { current: { events: [walk] } }, minute: 35 }), null);
assert.equal(JSON.stringify(events), before);
