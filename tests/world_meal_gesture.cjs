'use strict';
const assert = require('node:assert/strict');
// Reconstruct identified food gestures from the selected meal only.
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections food_data foods dynamics prompt specimen oral_label world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_finish body_playback cardio_clock gait_data gait_timing walkway walkway_motion reach_weights reach reach_props motion_jaw reach_bind reach_rig run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion motion_playback muscle_follow motion_compare motion_layers home_map chair_motion home_chair incline_data incline meal_breaks walk_day motion_sip sit_motion home_section home_swallow gastric_render gastric_fill motion_swallow swallow_mesh home_mesh home_serving home_jaw body_response_mesh oral_map meal_timing bite_food motion_bite mouth_mesh bite_trace bite_passage bolus_mesh tissue_signal fruit_data fruit_model fruit_prompt meal_update_data meal_update_model meal_gesture'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio,
  D = S.Dynamics,
  M = S.MealUpdateModel,
  G = S.MealGesture;
const close = (a, b) => assert.ok(Number.isFinite(a) && Math.abs(a - b) < 1e-7, a + ' vs ' + b);
const original = D.plan({}, [], 200, 480);
function text(s) {
  const m = M.parse(s, original);
  const lap = M.create(m.run);
  return { lap, plan: G.forMeal(lap, m.item) };
}
function check(program) {
  const sip = program.type === 'sip';
  assert.deepEqual(program.clocks, sip ? [8, 9.3, 13.3] : [8, 11.7, 16.7]);
  for (let q = 0; q < 3; q++) {
    const step = program.stage('transit', q);
    close(step.end, program.clocks[q]);
    const point = (t) => program.read('transit', t, q).packet;
    close(point(0).entered, 0);
    close(point(step.mark).entered, 0.5);
    close(point(step.end).entered, 0.9);
    let previous = 0;
    for (let j = 0; j <= 32; j++) {
      const row = point((j * step.end) / 32);
      assert.ok(row.regions.every((v) => v >= 0 && v <= 1));
      close(
        row.regions.reduce((a, b) => a + b),
        1,
      );
      close(row.regions[3], row.entered);
      if (sip) close(row.liquid.entered, row.entered * 15);
      assert.ok(row.entered >= previous - 1e-8);
      previous = row.entered;
    }
    const late = point(step.end);
    point(step.mark);
    assert.deepEqual(point(step.end), late);
    assert.throws(() => point(step.end + 1), RangeError);
  }
  assert.throws(() => program.stage('transit', -1), RangeError);
  assert.throws(() => program.read('hand', NaN), RangeError);
  if (sip) assert.throws(() => program.stage('mouth'), RangeError);
  for (const phase of sip ? ['hand', 'transit'] : ['hand', 'mouth', 'transit']) {
    const step = program.stage(phase);
    for (const t of [0, step.mark, step.end]) {
      const row = program.read(phase, t),
        frame = program.scene(row);
      assert.ok(frame.pose.seated && frame.pose.bones.every(Number.isFinite));
      assert.equal(!!frame.swallowFrame, phase !== 'hand');
      for (const [w, h] of [
        [320, 274],
        [512, 440],
      ]) {
        const v = G.camera(phase, G.home(phase), w, h, frame.pose);
        assert.ok(v.zoom > 0 && Object.values(v).every(Number.isFinite));
      }
    }
  }
}
const { lap, plan } = text('초코파이 두 개 먹고 30분 뒤 20분 걷기');
const snapshot = () =>
  JSON.stringify([lap.body.events, lap.ref, lap.sample(0), lap.sample(30), lap.sample(60), lap.answer()]);
const before = snapshot();
assert.equal(plan.type, 'solid');
assert.equal(plan.slots.length, 6);
assert.deepEqual(plan.slots[5], { number: 6, count: 6, after: 250 });
assert.throws(() => plan.select(6), RangeError);
const last = plan.select(5);
assert.equal(last.bite.dose.piece, 2);
assert.equal(last.bite.dose.portion, 3);
close(last.bite.dose.rest, 0);
const totals = { grams: 0, carbs: 0, sugars: 0 };
for (const i of plan.slots.keys()) {
  const { bite } = plan.select(i);
  for (const k of Object.keys(totals)) totals[k] += bite.dose[k];
}
close(totals.grams, 78);
close(totals.carbs, 50);
close(totals.sugars, 28);
check(last);
check(plan.select(0));
assert.equal(snapshot(), before);
const box = text('초코파이 한 상자 먹고 한 시간 뒤에 소변');
assert.equal(box.plan.slots.length, 36);
assert.equal(box.plan.select(35).bite.dose.piece, 12);
const liquid = text('스무디 탄수화물 40g 식이섬유 6g 과당비 1.5 20분');
check(liquid.plan.select());
assert.equal(text('탄수화물 40g').plan, null);
for (const code of S.FruitModel.foods) {
  const group = G.forMeal(M.create(M.menu(code)), code);
  assert.equal(group.type, code === 'WHOLE' ? 'solid' : 'sip');
  if (code === 'WHOLE') assert.equal(group.select().bite.dose, null);
}
const meal = lap.body.events.find((e) => e.kind === 'meal');
function day(events, i = 0) {
  return G.forMeal(M.create(D.plan({}, events, 240, 480), i), 'world');
}
// With an intervening event, meal 2 has source event index 2.
const first = D.makeEvent('meal', 0, { amount: 40 }),
  water = D.makeEvent('water', 15, { amount: 250 });
const later = [first, water, { ...meal, at: 45 }];
assert.equal(day(later), null);
assert.equal(day(later, 1).select().bite.index, 2);
close(day(later, 1).select().bite.start, 45 * 60);
// A competing bout consumes the first slots. Never relabel the remaining portions.
const walking = (duration) => D.makeEvent('walk', 0, { duration });
assert.equal(day([meal, walking(10)]), null);
const partial = day([meal, walking(2)]);
assert.ok(partial.slots[0].number > 1);
assert.equal(partial.select().bite.i + 1, partial.slots[0].number);
assert.equal(day([M.menu('CONTROL').events[0], walking(5)]), null);
