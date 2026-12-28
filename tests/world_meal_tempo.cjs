'use strict';
const assert = require('node:assert/strict');
// Meal duration is the sole intervention. Verify the model on two clock origins.
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections food_data foods dynamics prompt specimen oral_label world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_finish body_playback cardio_clock gait_data gait_timing walkway walkway_motion reach_weights reach reach_props motion_jaw reach_bind reach_rig run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion motion_playback muscle_follow motion_compare motion_layers home_map chair_motion home_chair incline_data incline meal_breaks walk_day motion_sip sit_motion home_section home_swallow gastric_render gastric_fill motion_swallow swallow_mesh home_mesh home_serving home_jaw body_response_mesh oral_map meal_timing bite_food motion_bite mouth_mesh bite_trace bite_passage bolus_mesh rollout_data rollout rollout_world wrist_model wrist_world intake_data intake_model intake_session meal_tempo'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio,
  D = S.Dynamics,
  Tr = S.BiteTrace,
  H = S.MealTempo,
  W = S.WalkDay;
const input = '초코파이 한 상자 먹고 한 시간 뒤에 소변';
function dayFor(prompt = input) {
  const p = S.ScenarioPrompt.parse(prompt, { start: 480, height: 175, after: 0, inspectBody: true });
  return D.plan({ renal: D.kidney() }, p.events, 360);
}
const day = dayFor();

const pies = '초코파이 두 개 먹고 한 시간 뒤에 소변';
const ko = pies + ', 먹는 시간 5분과 20분 비교해줘';
const en = 'eat two choco pies and pee one hour later';
const options = { mode: 'tempo', first: 5, second: 20 };
assert.deepEqual(H.request(ko), { text: pies, options });
assert.deepEqual(H.request('식사 시간 ５분 vs ２０분 비교해 주세요!'), { text: '', options });
assert.deepEqual(H.request(en + ', compare eating over 5 and 20 minutes.'), { text: en, options });
assert.deepEqual(H.request('compare meal durations of 5 minutes versus 20 minutes'), { text: '', options });
assert.equal(dayFor(en).events[0].amount, 50);
for (const bad of [
  '',
  0,
  [],
  input,
  '먹는 시간 0분과 5분 비교해줘',
  '식사 시간 120분과 121분 비교',
  '먹는 시간 5분과 20분 비교하고 30분 걷기',
  'compare eating in -1 and 12 minutes',
  'run 5 minutes then eat breakfast for 20 minutes',
  'a'.repeat(480) + ', ' + ko,
])
  assert.equal(H.request(bad), null);

const near = (x, y, eps = 1e-7) =>
  assert.ok(Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) < eps, [x, y]);
const baseline = dayFor(pies);
const before = JSON.stringify([baseline.events, baseline.person, baseline.data.glucose, baseline.samples]);
const trial = W.trial(baseline, options),
  model = H.compute(trial),
  pair = Tr.compare(trial, null);
const { a, b, tempo } = trial;
assert.equal(tempo.index, 0);
assert.equal(tempo.max, 65);
assert.equal(tempo.inferred, false);
assert.deepEqual(trial.walks, []);
assert.equal(trial.drink, null);
assert.equal(pair.plan.mapped, false);
assert.equal(pair.post, 35);
assert.equal(a.events[0].duration, 5);
assert.equal(b.events[0].duration, 20);
assert.deepEqual({ ...a.events[0], duration: 20 }, b.events[0]);
assert.deepEqual(a.events.slice(1), b.events.slice(1));
assert.deepEqual(a.person, b.person);
assert.deepEqual(a.data.glucose, baseline.data.glucose);
assert.deepEqual(pair.voids, [65]);
assert.deepEqual(
  trial.samples.map((x) => x.at),
  [65],
);
for (const side of [pair.a, pair.b]) {
  near(side.amount, 50);
  for (let i = 0; i <= a.n; i++) {
    const { portions, consumed, scheduled } = Tr.at(side, i, false);
    near(
      portions.reduce((u, v) => u + v),
      side.amount,
    );
    near(consumed + portions[0], side.amount);
    assert.ok(portions.every((v) => v >= -1e-9));
    assert.equal(scheduled, i === 65);
  }
}
near(Tr.at(pair.a, 5, false).consumed, 50);
near(Tr.at(pair.b, 5, false).consumed, 12.5);
near(Tr.at(pair.b, 20, false).consumed, 50);
assert.deepEqual(model.read(30).since, [25, 10]);
assert.deepEqual(
  model.after.map((r) => r.minute),
  [35, 50],
);
for (const [j, rec] of model.after.entries()) near(rec.value, model.read(rec.minute).blood[j]);
assert.ok(Math.abs(model.after[0].value - model.after[1].value) < 1);
assert.ok(model.read(30).delta < -6 && model.read(60).delta > 3);
assert.deepEqual(model.change, [46, 47]);
assert.deepEqual(model.sensorChange, [35, 40]);
assert.equal(model.curve.length, 121);
assert.equal(model.reason, '');
assert.equal(model.origin, 0);
assert.equal(model.read(0).cgm, null);
assert.equal(model.read(31).sensorDelta, null);
assert.equal(model.read(125).sensorDelta, null);
assert.equal(model.curve.filter((v) => v.cgm).length, 24);
assert.throws(() => model.read(-1), /tempo-minute/);
assert.throws(() => model.read(10.25), /tempo-minute/);
assert.throws(() => model.read(a.n + 1), /tempo-minute/);
assert.equal(
  JSON.stringify([baseline.events, baseline.person, baseline.data.glucose, baseline.samples]),
  before,
);

// Rebuild the sensor readout from the original history and scheduled dose.
// Never insert a predicted state or a future blood reading into the history.
for (const [j, run] of [a, b].entries()) {
  const meal = run.events[0];
  const direct = S.IntakeModel.run(Array(24).fill(run.person.glucose), run.start, [
    { at: 0, minutes: meal.duration, grams: [meal.amount, meal.fat, meal.protein] },
  ]);
  for (const row of direct.slice(1)) near(model.read(row.t).cgm[j], row.value);
}
near(model.read(30).sensorDelta, -1.4316290754, 1e-6);
near(model.read(60).sensorDelta, 0.889368197, 1e-6);
const reverse = H.compute(W.trial(baseline, { mode: 'tempo', first: 20, second: 5 }));
const match = H.compute(W.trial(baseline, { mode: 'tempo', first: 12, second: 12 }));
assert.equal(match.change, null);
assert.equal(match.sensorChange, null);
for (const row of model.curve) {
  const opposite = reverse.read(row.minute),
    same = match.read(row.minute);
  near(opposite.delta, -row.delta);
  near(same.delta, 0);
  if (row.cgm) {
    near(opposite.sensorDelta, -row.sensorDelta);
    near(same.sensorDelta, 0);
  }
}

// A full box is outside the Brno nutrient rectangle. The mechanistic
// calculation must remain available, including the same timed withdrawal.
const big = W.trial(day, { mode: 'tempo', first: 20, second: 40 });
const box = H.compute(big),
  marker = Tr.compare(big, null);
assert.equal(big.tempo.max, 80);
assert.deepEqual(
  big.samples.map((s) => s.at),
  [80],
);
assert.equal(box.reason, 'limit');
assert.ok(box.curve.every((v) => v.cgm === null && v.sensorDelta === null));
assert.deepEqual(box.read(30).since, [10, -10]);
near(marker.a.amount, 300);
assert.ok(Tr.at(marker.a, 80).urine.mg > Tr.at(marker.b, 80).urine.mg);
assert.ok(W.csv(big).includes('meal_20_min'));
assert.ok(W.csv(big).includes('meal_40_min'));
const pathRows = Tr.csv(marker)
  .trim()
  .split('\r\n')
  .slice(1)
  .map((s) => s.split(','));
assert.equal(pathRows.length, 2 * (big.a.n + 1));
assert.deepEqual([...new Set(pathRows.map((row) => row[3]))], ['20', '40']);
assert.throws(() => Tr.indices({ ...big, tempo: { ...big.tempo, first: 18 } }, 0), /paired meals/);

const e = D.makeEvent;
const plan = (events, start = 480, n = 360) => D.plan({ renal: D.kidney() }, events, n, start);
const solid = (at, amount = 45, duration = 10) => e('meal', at, { amount, duration });
for (const first of [0, -2, 15.1, 66, 121, '5', NaN]) {
  assert.throws(() => H.resolve(baseline, { first }), /tempo-time/);
  assert.throws(() => H.resolve(baseline, { second: first }), /tempo-time/);
}
assert.throws(() => W.schedule(baseline, { mode: 'tempo', prop: 15 }), /tempo-option/);
assert.throws(() => H.resolve(baseline, { meal: 1 }), /tempo-meal/);
assert.throws(() => H.resolve({ ...baseline, person: { ...baseline.person, renal: null } }), /tempo-meal/);
assert.deepEqual(H.candidates(plan([])), []);
assert.deepEqual(H.candidates(plan([D.serve(day.events[0], 9)])), []);
assert.deepEqual(H.candidates(plan([e('walk', 0, { duration: 15 }), solid(5)])), []);
assert.deepEqual(H.candidates(plan([e('meal', 0), e('meal', 0)])), []);
assert.deepEqual(H.candidates(plan([solid(10), e('void', 15)])), []);
assert.equal(H.resolve(plan([solid(10), e('asleep', 43, { duration: 40 })])).max, 33);
assert.equal(H.resolve(plan([solid(10), e('walk', 40, { duration: 15 })])).max, 30);
assert.equal(H.resolve(plan([solid(0), e('water', 15, { duration: 5 })])).max, 120);
assert.equal(H.resolve(plan([e('meal', 13), e('void', 19)])).first, 6);
assert.equal(H.resolve(plan([e('meal', 13), e('void', 19)])).inferred, true);
const nearEnd = H.compute(W.trial(plan([solid(348)]), { mode: 'tempo' }));
assert.deepEqual(nearEnd.after, [null, null]);
assert.equal(nearEnd.limit, 360);
assert.equal(H.compute(W.trial(plan([solid(0)], 482), options)).reason, 'history');
assert.equal(H.compute(W.trial(plan([solid(0, 5)]), options)).reason, 'limit');

// The original need not be sorted. A keeps its indices. Both use the
// selected meal, even when absolute and relative five-minute grids differ.
const run = plan([solid(85), e('void', 267, { amount: 50 }), solid(7, 22), e('water', 15)], 483);
assert.deepEqual(
  H.candidates(run).map((c) => c.index),
  [2, 0],
);
const multi = W.trial(run, { ...options, meal: 0 });
const read = H.compute(multi);
assert.deepEqual(Tr.indices(multi, 0), [0, 1]);
assert.equal(Tr.compare(multi, null).a.amount, 45);
assert.deepEqual(multi.a.events[2], multi.b.events[0]);
assert.equal(read.origin, 82);
assert.equal(read.read(85).elapsed, 0);
assert.equal(read.read(86).cgm, null);
assert.ok(read.read(87).cgm);
assert.equal(read.read(202).cgm.length, 2);
assert.equal(read.read(207).cgm, null);
assert.equal(read.read(84).delta, 0);
assert.deepEqual(
  read.after.map((v) => v.minute),
  [120, 135],
);
const history = S.WorldRollout.simulated(multi.a, 82).map((row) => row[0]);
const shifted = S.IntakeModel.run(history, 565, [{ at: 3, minutes: 5, grams: [45, 0, 0] }]);
near(shifted[1].value, read.read(87).cgm[0]);

async function exported(p, stats) {
  const [cols, ...records] = (await H.csv(p, stats).text())
    .trim()
    .split('\r\n')
    .map((line) => line.split(','));
  assert.equal(records.length, p.trial.a.n + 1);
  assert.equal(new Set(cols).size, cols.length);
  const row = (n) => Object.fromEntries(cols.map((col, i) => [col, records[n][i]]));
  for (let n = 0; n < records.length; n++) {
    const r = row(n);
    assert.equal(records[n].length, cols.length);
    assert.ok(!/NaN|undefined|Infinity/.test(records[n].join(',')));
    assert.equal(+r.minute, n);
    assert.equal(+r.clock_minutes_since_midnight, (p.trial.a.start + n) % 1440);
    near(+r.delta_b_minus_a_mg_dl, +r.glucose_b_mg_dl - +r.glucose_a_mg_dl);
    near(+r.a_consumed_g + +r.a_pending_g, +r.meal_available_g);
    assert.equal(r.trained_cgm_a_mg_dl === '', !stats.read(n).cgm);
    for (const k of ['a', 'b']) {
      const sample = p.trial[k].samples.find((v) => v.at === n);
      if (!sample) {
        assert.equal(r[k + '_sample_percent_w_v'], '');
        continue;
      }
      near(+r[k + '_sample_mL'], sample.ml);
      near(+r[k + '_sample_glucose_mg'], sample.mg);
      near(+r[k + '_sample_mg_dL'], sample.mgDl);
      near(+r[k + '_sample_percent_w_v'], sample.weightVolumePct);
    }
  }
  return row;
}
Promise.all([exported(pair, model), exported(marker, box), exported(Tr.compare(multi, null), read)])
  .then(([small, large]) => {
    assert.equal(small(30).from_finish_b_min, '10');
    assert.equal(large(30).meal_sugars_g, '168');
    assert.equal(large(30).trained_unavailable, 'limit');
    assert.equal(large(30).trained_delta_b_minus_a_mg_dl, '');
  })
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
