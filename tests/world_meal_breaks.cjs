'use strict';
// Whole-body movement and paired study invariants. No participant inputs.
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections dynamics world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_finish body_playback cardio_clock gait_data gait_timing walkway walkway_motion reach_weights reach reach_props reach_bind reach_rig run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion motion_playback muscle_follow motion_compare motion_layers home_map chair_motion home_chair incline_data incline meal_breaks walk_day motion_sip sit_motion'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio,
  M = S.MealBreaks;
const D = S.Dynamics,
  C = S.MotionCompare;

const custom = { interval: 45, duration: 3, speed: 4, grade: 5 };
assert.deepEqual(M.request('식사 후 45분마다 3분씩 시속 4km로 경사 5% 걷고 혈당 비교해줘'), {
  options: custom,
  signal: 'glucose',
});
assert.deepEqual(
  M.request('compare walking breaks for 3 minutes every 45 minutes after meals at 4 km/h on a 5% grade'),
  { options: custom, signal: 'insulin' },
);
assert.deepEqual(M.request('식후 30분마다 2분 걷기 실측 비교 보여줘'), {
  options: { interval: 30, duration: 2 },
  signal: 'insulin',
});
for (const message of [
  '식후 20분 걷기',
  '식후 30분마다 16분 걷기 비교',
  '식후 30분마다 2분 경사 5.4% 걷기 비교',
  '식후 30분마다 40분마다 걷기 비교',
  '초코파이 한 상자 먹고 한 시간 뒤에 소변, 식후 걷기 비교',
  'after breakfast walk',
  'walk for 15 minutes after breakfast',
  'compare walking breaks every 20 minutes after meals',
  'compare walking breaks every 30 minutes after meals at 7 km/h',
  'walking breaks every 30 minutes without food',
  null,
  {},
])
  assert.equal(M.request(message), null, String(message));
// A mixed day must preserve the exercise, inactive time and daily clock.
const shared = D.plan(
  { renal: {} },
  [
    D.makeEvent('meal', 0),
    D.makeEvent('run', 27, { duration: 7, amount: 8.5 }),
    D.makeEvent('asleep', 41, { duration: 10 }),
    D.makeEvent('void', 80),
    D.makeEvent('cycle', 126, { duration: 10 }),
    D.makeEvent('walk', 164, { duration: 31, amount: 3.6 }),
  ],
  223,
  1375,
);
const mixed = S.WalkDay.trial(shared, { interval: 30, duration: 4, grade: 4 });
const original = S.SitMotion.compile(shared, true);
const extra = C.breaks(mixed, original);
assert.deepEqual(
  mixed.walks.map((e) => e.at),
  [60, 90, 120, 150, 210],
);
const at = (minute) => extra.sample(minute * 60 + 10);
assert.equal(at(30).first.posture, 'run');
assert.equal(at(30).second.item.speed, 8.5);
assert.equal(at(43).first.posture, 'neutral');
assert.equal(at(130).second.posture, 'neutral');
assert.equal(at(61).first.posture, 'seated');
assert.equal(at(61).second.item.speed, 4);
assert.equal(at(165).first.item.speed, 3.6);
assert.equal(at(165).second.item.speed, 3.6);
assert.equal(at(84).first.state.seconds, at(84).second.state.seconds);
assert.equal(at(84).right.bladder, mixed.b.data.bladder[84]);
const dayCsv = extra
  .exportCsv('glucose')
  .trim()
  .split('\n')
  .map((s) => s.split(','));
assert.equal(dayCsv.length, 225);
assert(!dayCsv[0].includes('planned_draw'));
assert(dayCsv.every((row) => row.length === dayCsv[0].length));
assert.equal(dayCsv[61].at(-2), '1');
assert.equal(dayCsv[65].at(-2), '0');
assert.equal(dayCsv[81].at(-1), '1');
assert.equal(dayCsv[1][11], '5');

const r = S.GaitRig;
const { norm, sub, add, dot, unit, turn, qx, sidePoint, point, first } = r.skeleton;
const near = (a, b, tol = 2e-6) => assert.ok(Math.abs(a - b) <= tol, a + ' versus ' + b);
const identical = (p, q) => near(norm(sub(p, q)), 0);
const bone = (p, j) => p.bones.subarray(j * 8, j * 8 + 8);
function check(p, standing = false) {
  assert(p.bones.every(Number.isFinite));
  for (const side of [-1, 1]) {
    const j = first(side);
    const at = (n, k) => point(bone(p, n), sidePoint(k, side));
    for (const [a, b, k] of [
      [0, j, 'hip'],
      [j, j + 1, 'knee'],
      [j + 1, j + 2, 'ankle'],
      [j + 2, j + 3, 'ball'],
      [1, j + 4, 'shoulder'],
      [j + 4, j + 5, 'elbow'],
    ])
      identical(at(a, k), at(b, k));
    const { hip: h, knee: k, ankle: a } = p.markers[side === 1 ? 1 : 0];
    identical(h, at(j, 'hip'));
    identical(k, at(j, 'knee'));
    identical(a, at(j + 2, 'ankle'));
    if (standing) {
      identical(a, sidePoint('ankle', side));
      identical(at(j + 3, 'ball'), sidePoint('ball', side));
    }
  }
}
const pair = M.trial({}),
  left = S.SitMotion.compile(pair.a),
  comparison = C.breaks(pair, left);
const breakfast = pair.b.events.filter((e) => e.kind === 'meal');
assert.deepEqual(breakfast, pair.a.events);
assert.equal(pair.walks.length, 11);
assert.equal(pair.walks[10].at, 330);
assert.equal(pair.b.events.filter((e) => e.at === 240).length, 2);
for (const k of ['insulin', 'glucose']) {
  const out = M.effect(pair, k);
  assert(out.percent < 0 && out.b < out.a);
  const csv = comparison
    .exportCsv(k)
    .trim()
    .split('\n')
    .map((r) => r.split(','));
  assert.equal(csv.length, 362);
  assert(csv.every((r) => r.length === csv[0].length));
  assert.equal(csv.filter((r) => r.at(-1) === '1').length, 11);
  near(+csv[31][5], pair.b.data[k][30]);
  near(comparison.read(31 * 60).right[k], pair.b.data[k][31]);
}
for (const e of pair.walks) {
  const t = e.at * 60;
  for (const [offset, name] of [
    [-5, 'seated'],
    [-0.52, 'rise'],
    [9, 'walk'],
    [120.5, 'lower'],
    [127, 'seated'],
  ]) {
    const row = comparison.sample(t + offset, true);
    assert.equal(row.first.posture, 'seated');
    assert.equal(row.second.posture ?? row.second.item?.group.condition, name === 'walk' ? 'incline' : name);
    assert.equal(row.second.channels.length, 0);
    assert.equal(row.first.state.seconds, row.second.state.seconds);
    check(row.second.pose, name !== 'walk');
  }
}
assert.equal(comparison.read(360 * 60).right.steps, 0);
assert.equal(comparison.sample(1892).second.item.group.speed, 4.32);
assert(comparison.sample(1892).second.item.group.incline.limited);
const unchanged = D.plan({}, pair.b.events, 360);
for (const k of ['hr', 'glucose', 'insulin', 'steps', 'bladder'])
  assert.deepEqual(pair.b.data[k], unchanged.data[k]);
for (const [a, b] of [
  [0, 1],
  [1, 0],
]) {
  const p = S.SitMotion.transfer('rise', a),
    q = S.SitMotion.transfer('lower', b);
  assert.deepEqual(p.bones, q.bones);
}
for (const kind of ['rise', 'lower']) {
  let prev;
  for (let i = 0; i <= 200; i++) {
    const p = S.SitMotion.transfer(kind, i / 200);
    check(p, true);
    if (prev)
      for (let j = 0; j < 2; j++) {
        for (const key of ['hip', 'knee']) assert(norm(sub(p.markers[j][key], prev.markers[j][key])) < 0.018);
      }
    prev = p;
  }
}
for (const invalid of [
  { interval: 20 },
  { duration: -1 },
  { speed: 10 },
  { grade: 20 },
  { share: 0 },
  { eat: 0 },
  { gi: NaN },
])
  assert.throws(() => M.trial({}, invalid), RangeError);
let poses = 0,
  maxAir = 0,
  maxError = 0,
  maxStep = 0;
for (const [speed, grade] of [2.88, 3.6, 4.32]
  .flatMap((v) => [0, 100 * Math.tan((5 * Math.PI) / 180), 15].map((g) => [v, g]))
  .concat([[5, 10]])) {
  const group = S.Incline.group(speed, grade);
  let previous;
  const ref = group.incline;
  let sum = 0,
    peak = 0;
  for (let i = 0; i < 200; i++) {
    const f = i / 2,
      raw = r.frame(group, f);
    const v = S.Incline.tilt(S.StrideTransition.join(raw, raw, 1), ref.degrees);
    check(v);
    poses++;
    for (let b = 0; b < 2; b++) {
      const m = v.markers[b];
      const q = (f + 50 * b) % 100;
      const knee =
        (Math.acos(Math.min(1, dot(unit(sub(m.knee, m.hip)), unit(sub(m.ankle, m.knee))))) * 180) / Math.PI;
      const err = Math.abs(knee - r.at(ref.series[1], q));
      sum += err;
      peak = Math.max(peak, err);
      const height = turn(qx((ref.degrees * Math.PI) / 180), m.contact)[1];
      assert(height >= -2e-6);
      if (m.stance) maxAir = Math.max(maxAir, height);
      if (previous)
        for (const key of ['ankle', 'knee', 'hip', 'ball'])
          maxStep = Math.max(maxStep, norm(sub(previous[b][key], m[key])));
    }
    previous = v.markers;
  }
  maxError = Math.max(maxError, peak);
  assert(sum / 400 < 0.36);
  if (speed === 5) {
    assert(peak < 1.1);
    assert(sum / 400 < 0.22);
  }
}
assert(maxError < 3.2);
assert(maxAir < 0.00025);
assert(maxStep < 0.021);
console.log({ poses, maxAir, maxError, maxStep });
