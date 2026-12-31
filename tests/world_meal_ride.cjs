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
]
  .join(' ')
  .split(' '))
  require(root + name + '.js');
const S = globalThis.HWMStudio,
  D = S.Dynamics,
  M = S.MealRideModel;
const near = (a, b, e = 1e-7) => assert.ok(Math.abs(a - b) < e, [a, b].join(' != '));
const initial = D.plan({}, [D.makeEvent('meal', 0)]);
const korean = '초코파이 두 개 먹고 30분 뒤 실내 자전거 120W 75rpm 20분, 10분 뒤 소변';
const english =
  'eat two choco pies, 30 minutes later cycle at 120 W 75 rpm for 20 minutes, 10 minutes later urinate';
for (const text of ['meal ride: ' + english, '식후 운동 비교 ' + korean]) {
  const input = M.request(text);
  assert.equal(input.text, text.includes('meal') ? english : korean);
  const { run, assumptions } = M.input(input.text, initial);
  const setup = M.prepare(run, 0, assumptions);
  assert.equal(setup.start, 5);
  assert.equal(setup.meal.amount, 50);
  assert.equal(setup.meal.sugars, 28);
  assert.equal(setup.rows[0].offset, 30);
  assert.equal(setup.fallback, false);
  const p = M.compare(setup, setup.rows);
  assert.deepEqual(p.arms[1].person, p.arms[0].person);
  assert.deepEqual(p.arms[1].data, run.data);
  assert.deepEqual(
    p.arms[0].events.map((e) => e.kind),
    ['meal', 'void'],
  );
  assert.deepEqual(
    p.arms[1].events.map((e) => e.kind),
    ['meal', 'void', 'ergometer'],
  );
  for (const key of M.keys) {
    assert.ok(p.diff(key).every(Number.isFinite));
    assert.ok(
      p
        .diff(key)
        .slice(0, 31)
        .every((v) => v === 0),
    );
  }
  assert.ok(p.diff('hr')[42] > 10);
  assert.ok(p.diff('glucose')[42] < 0);
  assert.equal(p.work[30], 0);
  near(p.work[50], 144);
  near(p.work[120], 144);
  for (const k of ['capillary', 'filtered_capillary', 'sensor', 'filtered_studio']) {
    assert.ok(p.learned[k].every(Number.isFinite));
    assert.ok(p.learned[k].slice(0, 31).every((v) => v === 0));
  }
  assert.ok(p.learned.capillary[46] < 0);
  assert.ok(p.learned.sensor[31] > 0);
  const balance = p.balance();
  assert.ok(balance.error < 1e-9);
  for (const food of balance.meal)
    for (let j = p.start; j <= p.start + 120; j++) {
      near(food.stomach[j] + food.intestine[j] + food.absorbed[j], food.consumed[j]);
    }
  for (const [i, change] of p.diff('glucose').entries())
    near(
      change,
      Object.values(balance.parts).reduce((s, r) => s + r[i], 0),
    );
  assert.notEqual(p.learned.capillary[55], p.diff('glucose')[55]);
  assert.deepEqual(p.sample(59), [undefined, undefined]);
  for (const v of p.sample(60)) {
    assert.equal(v.at, 65);
    near((v.mg / v.ml) * 100, v.mgDl);
    near(v.mgDl / 1000, v.weightVolumePct);
  }
  const csv = M.csv(p)
    .trimEnd()
    .split('\n')
    .map((x) => x.split(','));
  assert.equal(csv.length, 122);
  assert.ok(
    csv.slice(1).every((r) => r.length === csv[0].length && r.every((v) => Number.isFinite(Number(v)))),
  );
  assert.equal(csv[60].at(-1), '');
  for (const [j, id] of ['A', 'B'].entries()) {
    const col = csv[0].indexOf('sample_mg_' + id);
    assert.equal(csv[60][col], '');
    near(Number(csv[61][col]), p.sample(60)[j].mg);
  }
  near(Number(csv[61].at(-1)), p.sample(60)[1].weightVolumePct);
  near(Number(csv[121][1]), 144);
  const trial = p.trial(60, 'glucose');
  assert.equal(trial.tick, 65);
  assert.ok(trial.basis && trial.mealPair);
  assert.deepEqual(trial.preview.assumptions, [assumptions[0], assumptions[2], assumptions[1]]);
  assert.throws(() => p.trial(-1, 'glucose'), /minute/);
  assert.throws(() => p.trial(4, 'sensor'), /minute/);
  // Seated control, alternative day, continuous phase and reversible seeks.
  const [a, b] = p.arms.map((run) => S.LiveMotion.body(run, true));
  const from = 35 * 60,
    to = 55 * 60;
  assert.ok(a.frame(from + 1).pose.seated);
  assert.equal(b.frame(from - 0.03).pedal, undefined);
  near(b.frame(from + 0.2).phase, 25);
  near(b.frame(from + 600.4).phase, 50);
  assert.equal(b.frame(to).pedal, undefined);
  const at = b.frame(from + 0.2);
  assert.ok(at.pose.riding && at.pose.props && !at.pedal.assumed);
  assert.deepEqual(at.channels, []);
  assert.equal(at.state.steps, 0);
  assert.deepEqual(b.frame(from + 24).state, b.clock.frame(from + 24));
  assert.deepEqual(at.pose.bones, b.frame(from + 0.2).pose.bones);
  const other = M.compare(setup, [{ ...setup.rows[0], rpm: undefined }]);
  const fallback = S.LiveMotion.body(other.arms[1]).frame(from + 2);
  assert.ok(fallback.pedal.assumed);
  assert.equal(fallback.pedal.rpm, 75);
  assert.equal(other.events[0].rpm, undefined);
  assert.deepEqual(other.learned.capillary, p.learned.capillary);
}
for (const [text, layer] of [
  ['GLUT4', 'glut'],
  ['근절 비교', 'unit'],
  ['muscle fibre', 'fiber'],
])
  assert.equal(M.request(text).layer, layer);
for (const text of [null, 42, 'meal rideX', 'glut4 therapy', '식후 운동', 'x'.repeat(490)])
  assert.equal(M.request(text), null);
assert.throws(() => M.input('x'.repeat(481), initial), /sentence/);
assert.throws(() => M.prepare(D.plan({}, [])), /meal/);
const meal = D.makeEvent('meal', 15, { duration: 10, amount: 55 });
const walk = D.makeEvent('walk', 20, { duration: 15 });
assert.throws(() => M.prepare(D.plan({}, [meal, walk])), /crossing/);
assert.throws(() => M.prepare(D.plan({}, [D.makeEvent('meal', 1322)], 1440)), /window/);
const box = M.input('초코파이 한상자 먹고 한시간뒤에 쉬를 할때', initial);
const ref = M.prepare(box.run, 0, box.assumptions);
assert.ok(ref.fallback);
assert.equal(ref.meal.amount, 300);
assert.equal(ref.meal.sugars, 168);
assert.equal(ref.start, 20);
const alt = M.compare(ref, [{ ...M.make('ergometer', 30), amount: 120 }]);
near(alt.sample(60)[0].ml, 164);
near(alt.sample(60)[0].mgDl, 6.292733258);
near(alt.sample(60)[1].mgDl, 6.21124, 0.000015);
assert.ok(alt.learned.clipped);
assert.ok(alt.balance().error < 1e-9);
const re = M.prepare(initial);
const row = M.make('ergometer', 0);
const invalid = (changes, pattern) => assert.throws(() => M.compare(re, [{ ...row, ...changes }]), pattern);
invalid({ amount: 201 }, /ergometer/);
invalid({ rpm: 49 }, /rpm/);
invalid({ offset: 1.5 }, /window/);
invalid({ offset: 101 }, /window/);
invalid({ kind: 'walk', amount: 3, rpm: undefined, grade: NaN }, /grade/);
assert.throws(() => M.compare(re, [row, row]), /overlap/);
assert.throws(() => M.compare(re, []), /activity/);
assert.equal(M.free(re, [{ ...row, duration: 120 }]), null);
const more = M.free(re, [row]);
assert.ok(more.offset >= row.duration);
const multi = M.input('식사 탄수화물 65g, 20분 뒤 실내 자전거 120W 80rpm 15분, 25분 뒤 달리기 15분', initial);
const mix = M.prepare(multi.run);
const joint = M.compare(mix, mix.rows);
assert.deepEqual(joint.events, multi.run.events.slice(1));
assert.equal(joint.learned, null);
near(joint.work[120], 108);
assert.ok(joint.balance().error < 1e-9);
assert.ok(S.LiveMotion.body(joint.arms[1], true).frame(61 * 60).pose.running);
const another = M.prepare(
  D.plan({ walkGlucose: true }, [
    walk,
    D.makeEvent('meal', 59),
    D.makeEvent('meal', 90),
    D.makeEvent('water', 97),
  ]),
  1,
);
assert.equal(another.start, 90);
const walking = M.compare(another, [{ ...M.make('walk', 20), grade: 3 }]);
assert.equal(walking.learned, null);
assert.equal(walking.events[0].grade, 3);
assert.equal(walking.work[120], 0);
assert.ok(walking.balance().error < 1e-9);
assert.ok(S.LiveMotion.body(walking.arms[1], true).frame(112 * 60).item.group.incline);
const a = Array(121).fill(0);
assert.throws(() => M.fit(a, a, a), /readout/);
assert.throws(
  () =>
    M.fit(
      a.map(() => 120),
      a.slice(0, 120),
      a,
    ),
  /readout/,
);
assert.throws(
  () =>
    M.fit(
      a.map(() => 120),
      a.map(() => -1),
      a,
    ),
  /readout/,
);

const C = S.MealRideCommon;
const recipe = M.input(korean, initial);
const setup = M.prepare(recipe.run, 0, recipe.assumptions);
const initialValues = C.defaults(setup);
assert.deepEqual(initialValues, { portion: 78, water: 0, gi: 65, at: 60, void: true, percent: 100 });
assert.equal(C.configure(setup, initialValues), setup);
const edited = C.configure(setup, { portion: 468, gi: 72, water: 350, at: 45, percent: 55 });
assert.equal(edited.start, setup.start);
assert.deepEqual(edited.history, [['duration'], [], []]);
assert.equal(edited.meal.amount, 300);
assert.equal(edited.meal.sugars, 168);
assert.equal(edited.meal.gi, 0.72);
assert.equal(edited.meal.fat, 84);
assert.deepEqual(edited.meal.items, [S.Foods.entry('pie', 1, 'box')]);
assert.equal(edited.before.samples[0].at, 50);
assert.equal(edited.before.samples[0].percent, 55);
assert.equal(edited.before.events[1].amount, 350);
assert.deepEqual(C.defaults(setup), initialValues);
assert.equal(C.configure(setup, { void: false }).before.samples.length, 0);
assert.throws(() => C.configure(setup, { portion: 700 }), /mealAmount/);
assert.throws(() => C.configure(setup, { gi: 33 }), /gi/);
assert.throws(() => C.configure(setup, { at: 121 }), /sample/);
assert.throws(() => C.configure(setup, { water: 4 }), /water/);
const prior = M.prepare(D.plan({}, [meal, D.makeEvent('void', 76), D.makeEvent('void', 46)]));
const later = C.configure(prior, { at: 37, percent: 25 });
assert.deepEqual(
  later.before.samples.map((v) => v.at),
  [62, 76],
);
assert.throws(() => C.configure(prior, { at: 51 }), /sample/);
const partial = M.prepare(D.plan({}, [D.serve(meal, 6)]));
assert.throws(() => C.configure(partial, { portion: 47 }), /portion/);
assert.deepEqual(C.configure(partial, { void: true }).meal, partial.meal);
const ordinary = D.makeEvent('meal', 0, {
  amount: 60,
  protein: 16,
  fat: 12,
  fiber: 2,
  sugars: 13,
  moisture: 200,
});
const scaled = C.configure(M.prepare(D.plan({}, [ordinary])), { portion: 30, void: true });
for (const k of S.Foods.fields) near(scaled.meal[k], ordinary[k] / 2);
assert.equal(scaled.before.samples[0].at, 60);
const absorption = M.compare(edited, setup.rows);
assert.deepEqual(absorption.arms[1].events.slice(0, -1), absorption.arms[0].events);
for (const v of absorption.sample(45)) near(v.ml / (v.ml + v.remaining), 0.55);
const layout = S.MealRidePlot.layout(absorption, 'bladder', 420);
for (let i = 0; i <= 120; i++) assert.equal(layout.minute(layout.x(i) / layout.w), i);
assert.ok(layout.b > absorption.sample(45)[0].ml + absorption.sample(45)[0].remaining);
assert.equal(layout.minute(-0.04), 0);
assert.equal(layout.minute(1.4), 120);
for (const language of [true, false]) {
  const l = S.WorldView.strings(language),
    V = S.MealRideView;
  const labels = V.labels(l.t);
  for (const [k, trial] of Object.entries(S.MealRideData.trials)) {
    for (const [id, arm] of Object.entries(trial.schedules)) {
      for (const method of Object.keys(arm.methods)) {
        const result = V.comparison(labels, l.t, id, method);
        assert.ok(!JSON.stringify(result).match(/NaN|undefined/));
        assert.ok(result.trial.includes(V.signed(arm.observed[0])));
        assert.ok(result.errors.includes(trial.summary[method].mae.toFixed(2)));
      }
    }
  }
}

// The sensor is attached at the very same skin vertex across rig variants.
// Exercise, cup and seat props must survive when a housing is added.
for (const name of ['cgm_resolution_scene', 'sensor_trend_patch', 'sensor_trend_scene'])
  require(root + name + '.js');
{
  const mark = S.CgmResolutionScene.landmark(),
    R = S.ReachRig;
  const skin = S.Body.anatomy().layers[0],
    j = mark.layerVertex * 8;
  const anchor = R.bind(skin).slice(j, j + 8);
  for (const binding of [R.riderBind(skin), R.bind(skin, true)])
    assert.deepEqual(binding.slice(j, j + 8), anchor);
  const P = S.SensorTrendPatch;
  const closed = P.housing(false),
    lifted = P.housing(true);
  assert.equal(closed, P.housing(0));
  assert.equal(lifted, P.housing(1));
  const steps = new Set();
  for (let i = 0; i <= 100; i++) {
    const h = P.housing(i / 100);
    steps.add(h);
    const u = Math.round(i / 10) / 10;
    h.center.forEach((v, j) => near(v, closed.center[j] * (1 - u) + lifted.center[j] * u, 2e-7));
    assert.deepEqual(h.vertices.slice(0, 12 * 1200), closed.vertices.slice(0, 12 * 1200));
  }
  assert.equal(steps.size, 11);
  for (const invalid of [NaN, -0.1, 1.01, null, Infinity]) assert.throws(() => P.housing(invalid));
  const row = M.make('ergometer', 30);
  const ride = M.compare(M.prepare(initial), [row]).arms[1];
  const phases = [
    null,
    S.LiveMotion.body(ride, true).frame(42 * 60).pose,
    S.LiveMotion.body(ride, true).frame(10 * 60).pose,
    S.LiveMotion.body(joint.arms[1], true).frame(61 * 60).pose,
    S.LiveMotion.body(walking.arms[1], true).frame(112 * 60).pose,
    R.frame('glass', 0.5, { room: true }),
  ];
  for (const exploded of [false, true]) {
    const device = P.housing(exploded);
    assert.equal(device.count * 12, device.vertices.length);
    assert.ok(device.count > 10000 && device.vertices.every(Number.isFinite));
    assert.ok(device.indices.every((i) => i < device.count));
    assert.ok(device.indices.length / 3 > 12000 && device.weights.length === device.count * 8);
    for (let i = 0; i < device.count; i += 79) {
      const n = device.vertices.slice(i * 12 + 3, i * 12 + 6);
      near(Math.hypot(...n), 1, 2e-5);
      assert.deepEqual(device.weights.slice(i * 8, i * 8 + 8), anchor);
    }
    for (const sample of phases) {
      const old = sample?.props;
      const pose = P.attach(sample, exploded);
      assert.equal(sample?.props, old);
      assert.notEqual(sample, pose);
      assert.equal(pose.props.count, device.count + (old?.count || 0));
      assert.equal(pose.props, P.attach(sample, exploded).props);
      const output = R.deform(pose.props, pose);
      for (const at of [0, device.count - 1, 450]) {
        const p = Array.from(device.vertices.slice(12 * at, 12 * at + 3));
        R.anchor(mark, pose, p).forEach((v, i) => near(v, output.vertices[12 * at + i], 2e-6));
      }
      if (old) {
        const original = R.deform(old, sample);
        assert.deepEqual(output.vertices.slice(device.count * 12), original.vertices);
      }
      const view = { yaw: 0, pitch: 0, zoom: 1 };
      const camera = S.SensorTrendScene.camera(exploded ? 'open' : 'arm', pose, view, 160, 264);
      const frame = S.Body.frame(camera, 160, 264);
      const [x, y] = frame.project(R.anchor(mark, pose, device.center));
      assert.ok(x > 0 && x < 160 && y > 0 && y < 264);
    }
  }
}
