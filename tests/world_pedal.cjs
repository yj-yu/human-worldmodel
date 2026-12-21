// Browser mechanics and surface checks on both reference mesh levels.
// A geometric contact check says nothing about a real rider's knee load.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const assets = path.resolve(__dirname, '../src/human_worldmodel/studio3d/assets');
for (const file of [
  'math',
  'atlas_data',
  'atlas_details',
  'skin_model',
  'atlas_renderer',
  'world_data',
  'body',
  'gait_data',
  'gait_timing',
  'walkway',
  'walkway_motion',
  'gait_rig',
  'reach_props',
  'reach_bind',
  'reach_rig',
  'pedal_data',
  'pedal_model',
  'pedal_transfer_data',
  'pedal_transfer',
  'pedal_rig',
  'pedal_props',
  'dynamics',
  'food_data',
  'foods',
  'session',
  'prompt',
  'run_data',
  'run_model',
  'run_rig',
  'run_trial',
  'pedal_trial',
  'world_stride',
])
  require(path.join(assets, 'hwm_' + file + '.js'));
const {
  Body,
  GaitRig: R,
  PedalRig: P,
  PedalModel: M,
  ReachRig: H,
  WorldStride: W,
  Dynamics: D,
} = globalThis.HWMStudio;
const { norm, sub, sidePoint, point, first, turn, qx } = R.skeleton;
const near = (a, b, limit = 1e-6) => assert.ok(Math.abs(a - b) <= limit, a + ' vs ' + b);
const close = (a, b) => near(norm(sub(a, b)), 0);
const value = (p, i) => p.bones.subarray(i * 8, i * 8 + 8);
const world = D.plan({}, [
  D.makeEvent('walk', 0, { amount: 4, duration: 3 }),
  D.makeEvent('ergometer', 3, { amount: 180, rpm: 78, duration: 7 }),
  D.makeEvent('ergometer', 10, { amount: 130, duration: 5 }),
  D.makeEvent('ergometer', 15, { amount: 200, rpm: 110, duration: 10 }),
]);
const input = W.sample(world, 4);
assert.equal(W.sample(world, 3).speed, 4);
assert.equal(input.cadence, 78);
assert.equal(input.group.watts, 180);
assert.equal(W.sample(world, 10).group.riding, true);
assert.equal(W.sample(world, 11), null);
assert.equal(W.sample(world, 15), null);
assert.equal(W.sample(world, 16).group.model, null);
assert.equal(W.sample(world, 25).cadence, 110);
assert.equal(W.sample(world, 26), null);
near(W.advance(84, input, 60 / 78), 84);
near(W.advance(84, input, 30 / 78), 34);
for (const [w, rpm] of [
  [156, 80],
  [262, 60],
  [180, 59],
  [180, 101],
  [null, 70],
  [157, NaN],
])
  assert.equal(M.predict(w, rpm), null);
const fast = M.predict(261, 100),
  slow = M.predict(157, 60);
assert.equal(fast.grid, true);
assert.equal(input.group.model.grid, false);
near((fast.torque * 2 * Math.PI * 100) / 60, 261);
near(slow.torque, fast.torque, 0.08);
const match = M.predict(((157 * 100) / 60) * 0.99, 100),
  firstLoad = M.predict(157, 60 / 0.99);
near(firstLoad.torque, match.torque);
let difference = 0;
for (let k = 0; k < 360; k++) {
  const theta = (Math.PI * k) / 180;
  near(firstLoad.baseline(theta), match.baseline(theta));
  near(fast.moment(theta + 2 * Math.PI), fast.moment(theta));
  difference += Math.abs(firstLoad.moment(theta) - match.moment(theta));
}
assert.ok(difference / 360 > 1);
const start = W.makePose(input, 0);
assert.equal(start.riding, true);
assert.equal(H.walk(start), start);
const props = start.props;
assert.equal(props.weights.length, props.count * 8);
assert.equal(props.vertices.length, props.count * 12);
assert.ok(props.vertices.every(Number.isFinite));
assert.ok(props.indices.every((v) => v < props.count));
assert.deepEqual(new Set(props.weights.filter((v, i) => !(i % 8))), new Set([5, 11, 25, 26]));
for (let k = 0; k <= 720; k++) {
  const phase = k / 7.2,
    p = P.frame(phase);
  assert.equal(p.props, props);
  assert.ok(p.bones.every(Number.isFinite));
  for (let i = 0; i < H.joints; i++) near(Math.hypot(...value(p, i).slice(0, 4)), 1);
  for (const [i, s] of [
    [0, -1],
    [1, 1],
  ]) {
    const id = first(s),
      m = p.markers[i],
      arm = p.arms[i];
    for (const [joint, index] of [
      ['hip', 0],
      ['knee', 0],
      ['knee', 1],
      ['ankle', 1],
      ['ankle', 2],
    ])
      close(point(value(p, id + index), sidePoint(joint, s)), m[joint]);
    for (const [joint, index] of [
      ['shoulder', 4],
      ['elbow', 4],
      ['elbow', 5],
      ['wrist', 5],
    ])
      close(point(value(p, id + index), sidePoint(joint, s)), arm[joint]);
    close(point(value(p, s < 0 ? 17 : 24), sidePoint('wrist', s)), arm.wrist);
    close(point(value(p, id + 2), P.cleat(s).base), m.pedal);
    close(point(value(p, 26), [s * 0.108, s * 0.17, 0]), m.pedal);
    assert.ok(m.flex > 29 && m.flex < 117);
    assert.ok(arm.wristAngle < 20 && arm.elbowAngle > 32 && arm.elbowAngle < 65);
    near(m.flex, M.leg(-s, ((phase + (i ? 0 : 50)) * Math.PI) / 50).flex);
  }
  if (k === 720) for (let i = 0; i < 2; i++) close(p.markers[i].pedal, start.markers[i].pedal);
}
for (const layers of [Body.anatomy().layers, Body.anatomy(true).layers]) {
  const skin = layers[0],
    raw = skin.vertices.slice();
  const w = H.riderBind(skin);
  assert.notEqual(w, H.bind(skin, true));
  for (let j = 0; j < w.length; j += 8) {
    assert.equal(w[j + 4] + w[j + 5] + w[j + 6], 255);
    assert.ok(Math.max(w[j], w[j + 1], w[j + 2]) < H.joints);
  }
  for (const layer of layers) {
    const out = H.deform(layer, start, 0.7, 0.3);
    assert.ok(out.vertices.every(Number.isFinite));
  }
  for (let k = 0; k < 36; k++) {
    const pose = P.frame((k * 100) / 36),
      v = H.deform(skin, pose).vertices;
    const mins = [1, 1],
      foot = [1, 1];
    for (let i = 0; i < v.length; i += 12) {
      const x = v[i],
        y = v[i + 1],
        z = v[i + 2],
        side = x < 0 ? 0 : 1;
      if (Math.abs(x) > 0.14 && Math.abs(x) < 0.289 && y > 1.06 && y < 1.28 && z > 0.32) {
        mins[side] = Math.min(mins[side], Math.hypot(y - M.grip[1], z - M.grip[2]));
      }
      const m = pose.markers[side];
      if (Math.abs(x - m.pedal[0]) > 0.044 || Math.abs(y - m.pedal[1]) > 0.09) continue;
      const [, height, depth] = turn(qx(m.beta), sub([x, y, z], m.pedal));
      if (Math.abs(depth) < 0.06) foot[side] = Math.min(foot[side], height);
    }
    for (const v of mins) near(v, 0.018, 0.0013);
    for (const v of foot) near(v, 0.018, 0.003);
  }
  assert.deepEqual(skin.vertices, raw);
}

const {
  PedalTrial: F,
  PedalLearning: L,
  ScenarioPrompt: { parse },
  RunTrial: { windowFor },
} = globalThis.HWMStudio;
const template = F.example(),
  refs = F.read('\ufeff' + template.replaceAll('\n', '\r\n'));
const untouched = L.learn(),
  personal = L.learn(refs);
assert.equal(refs.length, 2);
assert.equal(template.trim().split('\n').length, 721);
assert.equal(untouched.count, 0);
assert.equal(personal.count, 2);
const [header, ...rows] = template.trim().split('\n');
const single = [header, ...rows.slice(0, 360).reverse()].join('\n');
assert.deepEqual(F.read(single), refs.slice(0, 1));
for (const bad of [
  single.replace('80,210,0,', '80,210,1,'),
  single.replace('80,210,0,', '80,210,360,'),
  single.replace('80,210,0,', '80,210,1.5,'),
  single.replace('80,210,0,', '60,210,0,'),
  single.replace(/^80,210,0,.+$/m, '80,210,0,1000.01'),
  single.replace(/^80,210,0,.+$/m, '80,210,0,=1+2'),
  single.replace(/^80,210,0,.+$/m, '80,210,0,'),
  single.replaceAll('80,210', '59,210'),
  single.replaceAll('80,210', '80,262'),
  template.replace('80,210', '90,210'),
  template.replace('moment_Nm', 'contact_N'),
  template + rows[0],
  single + '\n'.repeat(F.maxSize),
])
  assert.throws(() => F.read(bad));
assert.throws(() => L.learn([refs[0], refs[0]]));
const m = F.forecast(190.5, 81.7, personal);
assert.ok(!m.grid && !m.used && m.conditioned && m.delta > 0);
assert.equal(m.trace.length, 360);
assert.equal(Math.abs(m.trace[m.peak]), Math.max(...m.trace.map(Math.abs)));
assert.ok(F.forecast(210, 80, personal).used);
assert.ok(!F.forecast(210, 80, untouched).used);
assert.ok(!F.forecast(157, 60, L.learn(refs.slice(0, 1))).used);
assert.equal(F.forecast(156.999, 60, personal), null);
assert.equal(F.forecast(157, 59.9, personal), null);
const exported = (...args) =>
  F.records(...args)
    .trim()
    .split('\n')
    .slice(1)
    .map((x) => x.split(','));
const reversed = L.learn(refs.slice().reverse()).predict(m.watts, m.rpm);
const out = exported(m.watts, m.rpm, personal, true);
const outside = exported(156, 60, personal, false);
const plain = exported(210, 80, untouched, true);
assert.equal(out.length, 360);
for (let i = 0; i < 360; i++) {
  const th = (i * Math.PI) / 180,
    row = out[i];
  assert.equal(row.length, 13);
  near(+row[2], i);
  near(+row[3], M.leg(1, th).flex);
  near(+row[4], M.torque(m.watts, m.rpm));
  near(+row[5], m.baseline(th));
  near(+row[6], m.other[i]);
  near(+row[7], m.personal.carry(th));
  near(+row[8], m.trace[i]);
  near(+row[8], reversed.adaptive(th));
  assert.deepEqual(row.slice(9), ['2', '0', '1', '0']);
  assert.deepEqual(outside[i].slice(5, 9), ['', '', '', '']);
  assert.deepEqual(plain[i].slice(7), ['', '', '0', '0', '0', '1']);
}
const st = { minute: 4, result: { current: world } };
assert.equal(windowFor(world, 4, 'ergometer').max, 6);
assert.throws(() => F.branch(st, 180, 78, 2), /unchanged/);
assert.throws(() => F.branch(st, 180, 77, 7), /window/);
assert.throws(() => F.branch(st, 210, 80, 3), /ergometer/);
const test = F.branch(st, 180, 90, 4);
assert.equal(test.tick, 8);
assert.equal(test.key, 'oxygen');
const after = test.preview.after;
for (const k of Object.keys(D.metrics)) assert.deepEqual(after.data[k].slice(0, 4), world.data[k].slice(0, 4));
assert.equal(W.sample(after, 4).cadence, 78);
assert.equal(W.sample(after, 5).cadence, 90);
assert.equal(W.sample(after, 8).cadence, 90);
assert.equal(W.sample(after, 9).cadence, 78);
assert.equal(W.sample(after, 11), null);
assert.ok(Math.abs(world.data.oxygen[8] - after.data.oxygen[8]) > 0.01);
assert.equal(world.events.length, 4);
assert.deepEqual(
  world.events.slice(-2),
  after.events.filter((e) => e.at >= 10),
);
for (const q of [
  '페달 실험실',
  'pedal lab',
  '3D cycling knee angle at 157 W 60 rpm',
  '실내 자전거 261W 100rpm 무릎 모멘트',
  'ergometer knee angle 178.2 watts at 79 rpm',
]) {
  const x = parse(q);
  assert.equal(x.view, 'pedal-lab', q);
  assert.equal(x.keep, true);
  assert.deepEqual(x.events, []);
}
assert.deepEqual(parse('실내 자전거 261W 100rpm 무릎 모멘트').panel, { side: 1, watts: 261, rpm: 100 });
assert.equal(parse('3D cycling right knee angle at 157 W 60 rpm').panel.side, 0);
for (const q of [
  '10분 걷고 실내 자전거 180W 80rpm으로 15분 왼쪽 무릎 각도',
  '10 min walk then 15 min indoor cycling 180 W 80 rpm knee angle',
]) {
  const plan = parse(q);
  assert.equal(plan.inspect, 11);
  assert.equal(plan.view, 'pedal-lab');
  assert.deepEqual(plan.events[1], { kind: 'ergometer', at: 10, amount: 180, duration: 15, rpm: 80 });
}
for (const q of [
  '실내 자전거 200W 20분 무릎 각도',
  '실내 자전거 261W 100rpm 10분 무릎 모멘트',
  '실내 자전거 300W 100rpm 무릎 모멘트',
  '자전거 150W 90rpm 무릎 다침',
  'cycling right knee moment',
  'ergometer internal moment 80rpm knee',
  'bike knee pain',
  '페달 실험실 190W 310',
  '페달 실험실 120rpm',
  '페달 실험실 200W 100W',
  'cycling knee force 200W 90rpm',
])
  assert.ok(!parse(q).ok, q);
assert.equal(parse('실내 자전거 180W 80rpm으로 20분').view, undefined);
assert.equal(parse('running cycle').view, 'run-lab');
assert.equal(parse('walking cycle').view, 'gait-lab');
