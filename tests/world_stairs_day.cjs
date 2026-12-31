'use strict';
const assert = require('node:assert/strict');
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const key of [
  'math atlas_data atlas_details skin_model atlas_renderer world_data body food_data foods dynamics prompt world_view session cardio_clock',
  'gait_data gait_rig gait_timing walkway walkway_motion reach_weights reach reach_props motion_jaw reach_bind reach_rig',
  'run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion',
  'body_finish achilles_mesh muscle_oxygen muscle_oxygen_mesh exercise_step_mask cooldown_kit cooldown_hardware cooldown_gear',
  'stairs_data stairs_rig stairs_stage',
]
  .join(' ')
  .split(' '))
  require(root + key + '.js');
const S = globalThis.HWMStudio;
const { Dynamics: D, WorldStride: W, StairsRig: R, StairsStage: T, ScenarioPrompt: P } = S;
const eq = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, x + ' != ' + y);
const e = (direction, changes = {}) => D.makeEvent('stairs', 2, { direction, rise: 150, ...changes });
const p = D.personOf({ mass: 70 });
const doses = [];
for (const direction of ['up', 'both', 'down']) {
  const stair = e(direction);
  const c = D.stairsCost(stair, p.mass);
  const h = direction === 'both' ? 0 : direction === 'up' ? 1 : -1;
  eq(c.ascent - c.descent, 15 * h);
  eq(c.ascent + c.descent, 15);
  eq(c.work, 171.675 * h);
  eq(c.oxygen, 24.455 + h * 9.045);
  eq(c.oxygen, D.demand(stair, p.mass));
  const r = D.plan(p, [stair], 10);
  const { data: d } = r;
  const f = D.thermalAt(r, 2);
  eq(f.work, c.work);
  eq(f.generated + f.work, f.metabolic);
  eq(D.thermalAt(r, 5).work, 0);
  assert.equal(W.sample(r, 2), null);
  assert.equal(W.sample(r, 6), null);
  assert.deepEqual([...d.stepRate], [0, 0, 0, 100, 100, 100, 0, 0, 0, 0, 0]);
  assert.deepEqual([...d.steps], [0, 0, 0, 100, 200, 300, 300, 300, 300, 300, 300]);
  const live = S.LiveMotion.compile(r);
  const ref = live.frame(221);
  assert.equal(ref.pose.bones.length, 8 * S.ReachRig.joints);
  assert.ok(ref.pose.bones.every(Number.isFinite));
  eq(ref.state.steps, (101 * 100) / 60);
  assert.equal(ref.pose.stairs, true);
  assert.deepEqual(ref.channels, []);
  assert.equal(ref.item.group.stairs.rise, 146);
  assert.equal(ref.item.group.stairs.direction, direction === 'both' ? 'down' : direction);
  assert.equal(live.frame(209.99).item.group.stairs.direction, direction === 'both' ? 'up' : direction);
  assert.equal(live.frame(120).pose.stairs, true);
  assert.equal(live.frame(300).pose, null);
  assert.deepEqual(live.frame(221).pose.bones, ref.pose.bones);
  doses.push([d.oxygen[5], d.hr[5], d.energy[5], d.ventilation[5]]);
}
for (let i = 0; i < doses[0].length; i++) {
  assert.ok(doses[0][i] > doses[1][i] && doses[1][i] > doses[2][i]);
}
for (const [key, invalid] of Object.entries({
  direction: [null, 'left', 1, 0],
  rise: [null, 89, 201, 146.1, NaN, '150'],
  amount: [19, 151, 20.2, Infinity, '91'],
  duration: [-1, 0, 1.1, 181],
  grade: [0],
  rpm: [70],
})) {
  for (const value of invalid) assert.throws(() => D.check([e('up', { [key]: value })]), RangeError);
}
assert.throws(() => D.check([e('up'), D.makeEvent('walk', 4)]));
assert.throws(() => D.makeEvent('walk', 0, { direction: 'down' }));
assert.throws(() => D.makeEvent('run', 0, { rise: 100 }));
for (const size of R.sizes) {
  for (const direction of ['up', 'down']) {
    const g = R.reference(direction, size, 'loop');
    eq(D.stairsCost(e(direction, { rise: size }), 70).depth, g.depth);
    const a = T.dayPose(g, 41),
      b = T.dayPose(g, 69);
    assert.equal(a.props, b.props);
    assert.deepEqual(
      S.Footing.pads(a).feet.map((f) => f.stance),
      a.legs.map((l) => l.stance),
    );
    // The default day projection fits the crown and both shoe contact
    // proxies across a complete cycle and across the reference heights.
    const view = S.Body.frame({ ...S.Body.initialView(), yaw: -1.16, zoom: 0.817, pitch: -0.092 }, 640, 610);
    for (let phase = 0; phase < 100; phase += 2.5) {
      const pose = T.dayPose(g, phase);
      const pads = S.Footing.pads(pose);
      const head = S.GaitRig.point(pose.bones.subarray(16, 24), [0, 1.728, -0.011]);
      const all = [head, ...pads.feet.flatMap((f) => [f.toe, f.heel, f.ball])];
      for (const x of all) {
        const [a, b] = view.project(x);
        assert.ok(a > 0 && a < 640 && b > 2 && b < 608, [phase, direction, size, a, b].join('/'));
      }
    }
    const { count, vertices: v, weights: w, indices } = a.props;
    assert.ok(v.every(Number.isFinite) && count > 0 && indices.every((j) => j < count));
    for (let i = 0; i < w.length; i += 8) {
      assert.ok(w[i + 4] + w[i + 5] + w[i + 6] + w[i + 7] === 255);
      assert.ok(w[i] < 58 && w[i + 1] < 58 && w[i + 2] < 58 && w[i + 3] < 58);
    }
    assert.equal(w[0], S.ReachProps.still);
    const idx = 8 * S.ReachProps.still;
    const xyz = S.GaitRig.skeleton.point(a.bones.subarray(idx, idx + 8), [0, 0, 0]);
    for (let j = 0; j < 3; j++) assert.ok(Math.abs(a.offset[j] - xyz[j]) < 1e-6);
  }
}
const mixed = [
  D.makeEvent('walk', 0, { duration: 1 }),
  D.makeEvent('stairs', 1, { duration: 2, rise: 117 }),
  D.makeEvent('run', 3, { duration: 2 }),
  D.makeEvent('stairs', 5, { duration: 1, direction: 'down' }),
];
const r = D.plan(p, mixed, 9),
  run = S.LiveMotion.compile(r);
for (const m of [58.9, 59.99, 60, 179.98, 180, 181.3, 299.6, 300, 359.9]) {
  const f = run.frame(m);
  if (m === 180) {
    assert.equal(f.transition, 'start');
    assert.equal(f.pose, null);
    continue;
  }
  assert.ok(f.pose.bones.every(Number.isFinite));
  assert.equal(!!f.pose.stairs, (m >= 60 && m < 180) || m >= 300);
}
const round = P.parse('초코파이 두 개 먹고 30분 뒤 계단 3분 오르고 2분 내려가기');
assert.equal(round.focus, 'glucose');
assert.equal(round.events[0].kind, 'meal');
assert.deepEqual(
  round.events.slice(1).map((x) => [x.direction, x.at, x.duration]),
  [
    ['up', 35, 3],
    ['down', 38, 2],
  ],
);
for (const phrase of [
  '계단 3분 오르고 2분 내려가기',
  '계단 오르기 3분, 내려가기 2분',
  'climb stairs for 3 minutes at 100 steps/min, then descend for 2 min',
]) {
  const plan = P.parse(phrase);
  assert.deepEqual(
    plan.events.map((x) => [x.direction, x.at, x.duration]),
    [
      ['up', 0, 3],
      ['down', 3, 2],
    ],
  );
}
for (const phrase of [
  '계단 왕복 3분 높이 15cm 분당 90걸음',
  'climb up and down stairs for 3 minutes at 90 spm with 150 mm risers',
]) {
  const out = P.parse(phrase);
  assert.deepEqual(out.events, [{ ...e('both', { amount: 90 }), at: 0 }]);
  assert.deepEqual(out.assumptions, [[]]);
  assert.equal(out.focus, 'oxygen');
}
assert.equal(P.parse('계단 3분 오르고 2분 쉬고 4분 내려가기').events[1].at, 5);
assert.equal(P.parse('walk down stairs for 4 min').events[0].direction, 'down');
assert.equal(P.parse('계단 3분 225걸음').events[0].amount, 75);
assert.equal(P.parse('계단 5분 내려가고 혈당').focus, 'glucose');
for (const phrase of [
  '계단 2분 분당 170걸음',
  '계단 100걸음 100spm 3분',
  '계단 3분 30cm',
  '계단 안 오르기',
  '계단에서 넘어짐',
  '계단 2분 20.5spm',
  'no stairs after lunch',
  'stairs 5 km/h',
  '계단 2분 111mm 124mm',
  'stairs 2 min 3 W',
]) {
  assert.equal(P.parse(phrase).ok, false, phrase);
}
for (const ko of [true, false]) {
  const l = S.WorldView.strings(ko);
  assert.equal(l.eventName('stairs'), ko ? '계단' : 'Stairs');
  assert.ok(l.eventLine(e('both')).includes(ko ? '왕복' : 'Round trip'));
}
