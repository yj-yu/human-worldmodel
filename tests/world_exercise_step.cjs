'use strict';
// The actual words, clock, chemistry, 3D rig and aggregates used in Studio.
const assert = require('node:assert/strict');
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const name of [
  'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections food_data foods dynamics prompt world_view pair_organs tract_view gait_rig',
  'breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_finish body_playback cardio_clock',
  'gait_data gait_timing walkway walkway_motion reach_weights reach reach_props motion_jaw reach_bind reach_rig run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion',
  'motion_playback muscle_follow motion_compare motion_layers home_map chair_motion home_chair incline_data incline meal_breaks walk_day motion_sip sit_motion',
  'pedal_data pedal_model pedal_transfer_data pedal_transfer pedal_rig pedal_props meal_ride_data meal_ride_model meal_ride_common meal_ride_plot meal_ride_view',
  'effort_viewport gas_data gas_model exercise_step_data exercise_step_model exercise_step_run',
]
  .join(' ')
  .split(' '))
  require(root + name + '.js');
const S = globalThis.HWMStudio,
  D = S.Dynamics,
  M = S.ExerciseStepModel,
  R = S.ExerciseStepRun;
const near = (a, b, e = 1e-7) => assert.ok(Math.abs(a - b) < e, [a, b].join(' != '));

// Prompt recognition must never convert an ordinary request to ride a bike.
for (const name of [
  '운동 반응',
  '자전거 부하 반응',
  '부하 변화',
  'exercise step',
  'exercise response',
  'cycling step',
]) {
  assert.deepEqual(R.request(name), {});
  for (const tail of [
    '100W에서 130W로 75rpm',
    '100와트에서 130와트로 75회전',
    '100 watts to 130 W at 75 rpm',
    '100W → 130W',
    '１００Ｗ -> １３０Ｗ',
  ]) {
    assert.deepEqual(R.request(name + ': ' + tail), { from: 100, to: 130, rpm: 75 });
  }
  assert.deepEqual(R.request(name + ' 75W 유지 110rpm'), { from: 75, to: 75, rpm: 110 });
  assert.deepEqual(R.request(name + ' 190W hold'), { from: 190, to: 190, rpm: 75 });
  for (const tail of [
    '100',
    '100W',
    '50W to 75W',
    '190W to 200W',
    '100W to 131W',
    '100W to 75W',
    '100W hold 49rpm',
    '130W hold 111rpm',
    '75W → 100W 15분',
  ])
    assert.deepEqual(R.request(name + ' ' + tail), { invalid: true });
}
for (const s of ['자전거 120W 20분', '운동 호흡 보정', '운동 반응형', 'Exercise', 'cycle breathing', null])
  assert.equal(R.request(s), null);
const src = R.generated({}, 100, 75);
assert.deepEqual(src.stages, [75, 100]);
assert.equal(src.minute, 7);
assert.deepEqual(R.generated({}, 190).stages, [75, 100, 130, 160, 190]);
assert.equal(R.next(75), 100);
assert.equal(R.next(165), 190);
for (const row of src.history) near(row[1], row[0] * 0.85);
for (const [from, cadence, ratio] of [
  [74, 50, 0.85],
  [191, 75, 1],
  [100.1, 75, 0.85],
  [100, NaN, 0.85],
  [100, 75, 1.5],
])
  assert.throws(() => R.generated({}, from, cadence, ratio), RangeError);
const result = R.solve(src),
  w = result.path;
assert.deepEqual(w, [100, 100, 100, 100, 130, 130, 130, 130]);
assert.equal(R.play(result, 'action', 'A').work, 100);
assert.equal(R.play(result, 'action', 'B').work, 130);
assert.deepEqual(result.cases.blind.initial, result.cases.blind.control);
assert.notDeepEqual(result.cases.action.initial, result.cases.action.control);
for (const k of M.modes) {
  const path = M.rollout(src.history, 4, k, w);
  const changed = M.rollout(src.history, 4, k, w.slice(0, 7).concat(160));
  assert.deepEqual(path.slice(0, 3), changed.slice(0, 3));
  if (!['action', 'neural', 'mechanical'].includes(k)) assert.deepEqual(path, changed);
}

for (const f of [
  () => M.rollout(src.history, 1, 'action'),
  () => M.rollout(src.history, 4, 'bad', w),
  () => M.rollout(src.history, 4, 'action', Array(8)),
  () => M.rollout(src.history, 4, 'mechanical', w.slice(0, 7)),
  () => M.rollout(src.history.slice(1), 4, 'mean'),
  () => M.rollout(src.history, 0, 'blind'),
  () => R.solve(src, 131),
  () => R.solve(src, 90),
  () => R.solve(src, 100, Array(1)),
  () => R.solve(src, 100, [...src.history, src.history[1]]),
  () => R.solve(src, 120, [[4, 4, 10, 25, 120]]),
  () => R.custom(100, 70, src.history.slice(1)),
  () => R.play(result, 'mechanical'),
  () => R.play(result, 'neural', 'C'),
  () => R.play(result, 'action').frame(-0.1),
  () => R.play(result, 'action').frame(NaN),
  () => R.play(result, 'action').frame(121),
])
  assert.throws(f, RangeError);

// The first prediction precedes any new reading. Updating B cannot
// retrospectively move it, the A counterfactual or the original world.
const obs = [
  [1.83, 1.63, 48, 31, 137],
  [1.92, 1.85, 51, 36, 145],
  [2, 1.96, 52, 37, 150],
  [1.91, 1.9, 51, 36, 149],
];
const future = R.solve(src, 130, obs);
assert.deepEqual(future.cases.action.initial, result.cases.action.initial);
assert.deepEqual(future.cases.action.control, result.cases.action.control);
assert.deepEqual(future.cases.action.series[0], result.cases.action.series[0]);
assert.notDeepEqual(future.cases.action.series[1], result.cases.action.series[1]);
assert.equal(R.play(future, 'action').frame(15).status, 'observed');
assert.deepEqual(R.play(future, 'action').means, obs);
assert.equal(R.play(future, 'action', 'A').frame(15).status, 'forecast');
const partial = R.solve(src, 130, obs.slice(0, 2));
const observedPlay = R.play(partial, 'action');
assert.equal(observedPlay.frame(60).status, 'forecast');
assert.deepEqual(observedPlay.frame(59.99), R.play(future, 'action').frame(59.99));
assert.deepEqual(R.play(result, 'action', 'A').frame(16), R.play(future, 'action', 'A').frame(16));
for (const trial of [result, partial, future]) {
  for (const mode of R.modes) {
    const p = R.play(trial, mode),
      original = p.frame(49);
    const totals = Array(5).fill(0);
    for (let i = 0; i < 4; i++) {
      const row = p.means[i];
      const start = p.frame(30 * i),
        end = p.frame(30 * (i + 1));
      assert.ok(start.playable && end.playable);
      assert.equal(start.i, i);
      assert.equal(end.i, Math.min(3, i + 1));
      const middle = p.frame(30 * i + 15);
      near(middle.flow.outC - middle.flow.inC, (middle.rates[1] * 1000) / middle.rates[3]);
      near(middle.flow.inO - middle.flow.outO, (middle.rates[0] * 1000) / middle.rates[3]);
      for (let j = 0; j < 5; j++) {
        near(start.totals[j], totals[j]);
        totals[j] += row[j] / 2;
        near(end.totals[j], totals[j]);
        near(p.frame(30 * (i + 1) - 1e-5).rates[j], end.rates[j]);
        near(start.rates[j], (i ? p.means[i - 1] : src.history.at(-1))[j]);
      }
      near(end.air.cycle, totals[3]);
      near(end.air.beat, totals[4]);
      near(end.kJ, ((i + 1) * 30 * 130) / 1000);
    }
    near(p.frame(60).air.crank, 0);
    near((p.frame(120).torque * Math.PI * 75) / 30, 130);
    assert.deepEqual(p.frame(49), original);
  }
}
// Numerical quadrature independent of the prefix sums. Stress a steep
// drop, where a naive unconstrained cubic can produce negative flux.
const manual = R.custom(100, 75, obs);
const low = [0.3, 0.24, 9, 6, 52];
const drop = R.play(R.solve(manual, 100, [low]), 'action');
let quadrature = Array(5).fill(0);
for (let i = 0; i < 3000; i++) {
  const r = drop.frame((i + 0.5) / 100);
  assert.ok(r.playable && r.rates.every((x) => x > 0));
  r.rates.forEach((v, j) => (quadrature[j] += v / 3000));
}
quadrature.forEach((v, j) => near(v, low[j], 1e-6));
const example = '초코파이 두 개 먹고 30분 뒤 실내 자전거 120W 75rpm 20분, 10분 뒤 소변';
const day = S.MealRideModel.input(example, D.plan({}, [])).run;
const frozen = JSON.stringify(day);
const chosen = R.ride(day, 45.8, 'meal');
assert.equal(chosen.minute, 45);
assert.equal(chosen.clock, 525);
assert.equal(chosen.kind, 'meal');
assert.equal(chosen.from, 120);
assert.equal(R.ride(day, 0).minute, 37);
assert.equal(R.ride(day, 62).minute, 55);
assert.equal(R.ride(D.plan({}, [D.makeEvent('walk', 0)]), 10), null);
assert.equal(R.ride(D.plan({}, [D.makeEvent('ergometer', 0, { amount: 200 })]), 10), null);
assert.equal(R.ride(D.plan({}, [D.makeEvent('ergometer', 0, { amount: 75, duration: 1 })]), 1), null);
const dayClock = S.CardioClock.compile(day);
const two = dayClock.between(43 * 60, 45 * 60);
for (const [j, k] of [
  [0, 'oxygenL'],
  [2, 'airL'],
  [3, 'breathCount'],
  [4, 'beats'],
]) {
  near(
    chosen.history.reduce((sum, row) => sum + row[j] / 2, 0),
    two[k],
  );
}
const changed = D.plan(
  day.person,
  day.events.filter((e) => e.kind !== 'void'),
  day.n,
  day.start,
);
assert.deepEqual(R.ride(changed, 45, 'meal').history, chosen.history);
R.solve(chosen);
assert.equal(JSON.stringify(day), frozen);
const table = R.csv(partial)
  .trim()
  .split('\r\n')
  .map((x) => x.split(','));
assert.ok(table.every((row) => row.length === 13));
assert.equal(table.length, 1 + 4 + 6 * (4 + 4 + 4 + 2) + 2);
assert.deepEqual(table.at(-1).slice(0, 8), ['profile', 'B', '', 'input', '30', '60', '130', '75']);
assert.ok(!R.csv(partial).includes('초코'));
console.log(
  'Checked prompts, history, observation updates, pulse, breaths, integrated flows and schedule isolation',
);

for (const name of ['mask', 'scene', 'plot', 'view']) require(root + 'exercise_step_' + name + '.js');
{
  const t = (ko, en) => en;
  const V = S.ExerciseStepView;
  const words = V.words(t);
  for (const k of Object.keys(words.studies))
    for (let j = 0; j < 5; j++) {
      if (k === 'outside' && j === 4) continue;
      assert.doesNotMatch(V.report(t, words, k, j), /undefined|NaN|Infinity/);
    }
  const ids = [...V.markup({ t }).matchAll(/\bid="ys-([^"]*)"/g)].map((m) => m[1]);
  assert.equal(ids.length, new Set(ids).size);
  // The first and second minutes must not leak into an earlier display.
  // Both stage controls and learned responses are means of held-out forecasts.
  for (const [w, n] of [
    [75, 46],
    [100, 46],
    [130, 46],
    [160, 43],
    [190, 37],
  ])
    for (const stage of [false, true]) {
      const [initial, first, both] = [0, 2, 4].map((r) => R.trial(w, r, stage));
      assert.equal(initial.source.n, n);
      assert.equal(initial.source.stage, stage);
      assert.deepEqual(initial.observed, []);
      assert.equal(first.scores, null);
      assert.equal(initial.scores, null);
      assert.ok(both.scores.oxygen.updated.mae > 0);
      assert.deepEqual(first.observed, both.observed.slice(0, 2));
      const c0 = initial.cases.action,
        c1 = first.cases.action,
        c2 = both.cases.action;
      assert.deepEqual(c1.initial, c0.series);
      assert.deepEqual(c1.series.slice(0, 2), c0.series.slice(0, 2));
      assert.notDeepEqual(c1.series.slice(2), c0.series.slice(2));
      assert.deepEqual(c2.series, c1.series);
      assert.deepEqual(c1.errors, c2.errors.slice(0, 2));
      assert.throws(() => R.csv(first), RangeError);
      for (const s of [0, 29.98, 30, 59.99, 60, 75, 90, 120]) {
        const f = R.play(first, 'action').frame(s);
        assert.ok(f.playable);
        assert.equal(f.status, s < 60 ? 'observed' : 'forecast');
        assert.deepEqual(f.row, s < 60 ? both.observed[f.i] : c1.series[f.i]);
        assert.deepEqual(
          R.play(first, 'action', 'initial').frame(s),
          R.play(initial, 'action', 'initial').frame(s),
        );
        assert.deepEqual(R.play(both, 'action').frame(s).row, both.observed[f.i]);
      }
      for (const display of [initial, first, both])
        for (let j = 0; j < 5; j++) {
          assert.doesNotMatch(
            S.ExerciseStepPlot.chart(t, display, 'action', j, true),
            /undefined|NaN|Infinity/,
          );
          assert.doesNotMatch(V.records(t, words, display, 'action', j), /undefined|NaN|Infinity/);
        }
    }
  for (const x of [
    [76, 4],
    [130, 1],
    [160, 3],
    [130, -1],
  ])
    assert.throws(() => R.trial(...x), RangeError);
}
{
  const mask = S.ExerciseStepMask,
    scene = S.ExerciseStepScene;
  const start = S.ReachRig.joints;
  const J = start + 4;
  assert.equal(mask.rig.joints, J);
  assert.equal(mask.rig.vertex, S.GaitRig.shader(J));
  const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  for (const fine of [false, true]) {
    const surface = mask.mesh(fine);
    assert.equal(surface, mask.mesh(fine));
    assert.ok(surface.vertices.every(Number.isFinite));
    assert.equal(surface.contact.length, 128);
    assert.ok(surface.contact.every((mm) => mm > 25 && mm < 135));
    assert.equal(surface.vertices.length, surface.count * 12);
    assert.equal(surface.weights.length, surface.count * 8);
    assert.equal(surface.indices.length % 3, 0);
    assert.ok(surface.indices.every((i) => i < surface.count));
    const bound = new Set();
    for (let i = 0; i < surface.count; i++) {
      bound.add(surface.weights[i * 8]);
      assert.equal(surface.weights[i * 8 + 4], 255);
    }
    assert.deepEqual(
      [...bound].sort((a, b) => a - b),
      [2, start, start + 1, start + 2, start + 3],
    );
  }
  assert.ok(mask.mesh(true).count > mask.mesh(false).count);
  const playback = R.play(R.solve(R.generated()), 'action');
  for (const s of [0, 0.07, 0.35, 3.55, 29.9, 43.35, 76, 115.1]) {
    const { air } = playback.frame(s);
    const pose = S.PedalRig.frame(air.crank);
    const original = pose.bones.slice();
    const fit = mask.wear(pose, air, 0, false),
      zoom = mask.wear(pose, air, 1, false);
    assert.equal(fit.bones.length, J * 8);
    assert.ok(zoom.bones.every(Number.isFinite));
    assert.deepEqual(fit.bones.slice(0, original.length), original);
    assert.deepEqual(pose.bones, original);
    assert.equal(fit.props.count, pose.props.count + mask.mesh(false).count);
    assert.ok(fit.props.indices.every((i) => i < fit.props.count));
    const a = mask.anchors(fit),
      b = mask.anchors(zoom);
    for (const [part, mm] of Object.entries({
      face: 0,
      seal: 0,
      sample: 22,
      housing: 55,
      wheel: 91,
      screen: 117,
    }))
      near(dist(a[part], b[part]) * 1000, mm, 0.001);
    near(dist(a.housing, a.wheel), 0, 1e-6);
    near(fit.phi, (-2 * Math.PI * air.volume) / 1250);
    for (const mode of scene.modes.filter((k) => k !== 'sac'))
      for (const w of [320, 640]) {
        const h = w === 320 ? 278 : 501;
        const view = scene.camera(scene.start(mode), w, h, zoom);
        assert.ok(Number.isFinite(view.zoom) && view.zoom > 0);
        if (mode === 'meter')
          for (const key of ['wheel', 'screen', 'housing', 'sample']) {
            const [x, y] = S.Body.frame(view, w, h).project(b[key]);
            assert.ok(x > 0 && x < w && y > 0 && y < h);
          }
      }
    assert.throws(() => mask.wear(pose, air, 1.1), RangeError);
  }
}

{
  // The software close-up splits the thin collar at exact material
  // boundaries. Neither another view nor its vertex caches inherit it.
  const A = S.Body.anatomy().layers;
  const mask = S.ExerciseStepMask;
  const f = R.play(R.solve(R.generated()), 'action').frame(45);
  const pose = mask.wear(S.PedalRig.frame(f.air.crank), f.air);
  for (const i of [0, 3]) {
    const src = A[i];
    const original = src.vertices.slice(),
      idx = src.indices.slice();
    const base = mask.rig.deform(src, pose, 0, 0);
    const copy = base.vertices.slice();
    const front = mask.rig.deform(src, { ...pose, closeMask: true }, 0, 0);
    assert.equal(front.vertices.length, front.count * 12);
    assert.ok(front.vertices.every(Number.isFinite));
    assert.ok(front.indices.every((n) => n < front.count));
    if (i === 0) {
      assert.ok(front.count > src.count);
      assert.ok(front.indices.length > src.indices.length);
      assert.equal(front.triangles * 3, front.indices.length);
    }
    assert.notEqual(front.vertices, base.vertices);
    assert.deepEqual(base.vertices, copy);
    assert.deepEqual(mask.rig.deform(src, pose, 0, 0).vertices, copy);
    assert.deepEqual(src.vertices, original);
    assert.deepEqual(src.indices, idx);
  }
}
