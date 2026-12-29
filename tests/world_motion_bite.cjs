'use strict';
const assert = require('node:assert/strict');
// Real bilingual prompts through the shared planner, wrist and jaw.
// No DOM or renderer is needed to validate the animated surfaces.
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections food_data foods dynamics prompt specimen oral_label world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_finish body_playback cardio_clock gait_data gait_timing walkway walkway_motion reach_weights reach reach_props motion_jaw reach_bind reach_rig run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion motion_playback muscle_follow motion_compare motion_layers home_map chair_motion home_chair incline_data incline meal_breaks walk_day motion_sip sit_motion home_section home_swallow gastric_render gastric_fill motion_swallow swallow_mesh home_mesh home_serving home_jaw meal_timing bite_food motion_bite mouth_mesh'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
require('../src/human_worldmodel/studio3d/assets/hwm_jet_bites.js');
const S = globalThis.HWMStudio,
  B = S.Body,
  F = S.MouthMesh;
const D = S.Dynamics,
  C = S.MotionCompare;

const R = S.ReachRig,
  K = S.GaitRig.skeleton,
  Z = S.MotionBite,
  T = S.MealTiming,
  J = S.SitMotion.transfer('rise', 0),
  Q = S.MotionJaw,
  at = (p, i, x) => K.point(p.bones.subarray(i * 8, i * 8 + 8), x);
const input = '초코파이 한 상자 먹고 한 시간 뒤에 소변';
const meal = S.ScenarioPrompt.parse(input, { start: 480, height: 175, after: 0, inspectBody: true }),
  a = D.plan({ renal: D.kidney() }, meal.events, 360),
  trial = S.WalkDay.trial(a),
  session = S.SitMotion.compile(a, true),
  paired = C.breaks(trial, session),
  clips = Z.clips(trial, session, paired.peer),
  clip = clips[0].list[0],
  z = Z.program(clip);
const close = (x, y, tol = 2e-8) => assert.ok(Number.isFinite(x) && Math.abs(x - y) < tol, x + ' vs ' + y);
const before = JSON.stringify([trial.a, trial.b]);
assert.deepEqual(Z.request(input + ', 한입 추적해줘.'), { text: input });
assert.deepEqual(Z.request(input + ', 시작 20분 후 물 400mL 추가해서 비교해줘, 한입 추적해줘'), {
  text: input,
  options: { mode: 'water', water: 400, drinkAt: 20 },
  signal: 'bladder',
});
assert.deepEqual(Z.request('show me one bite'), { text: '' });
assert.deepEqual(Z.request('eat an apple, then follow a bite'), { text: 'eat an apple' });
for (const line of [
  '한입',
  '한입 먹고 물 300mL',
  '한입 추적해줘, 5분 걷기',
  'chewing gum',
  'Do not show one bite',
])
  assert.equal(Z.request(line), null);
assert.equal(T.n, 88);
assert.deepEqual(T.cycle, [0.70902, 0.779, 0.85535]);
assert.equal(clips.length, 1);
assert.equal(clips[0].list.length, 36);
const series = S.JetBites.series(clips[0], 0, 1, 4800, 510);
assert.equal(series.clips.length, 36);
assert.equal(series.initial.i, 15);
for (const p of [...series.clips].reverse()) {
  for (const key of ['touch', 'teeth', 'chew', 'swallow', 'done']) {
    const t = series.time(p, key);
    assert.equal(series.at(t), p);
    const a = p.read(t);
    close(a.held + a.mouth + a.taken, p.dose.grams);
    if (key === 'chew') assert.equal(a.stage, 'chew');
    if (key === 'swallow') assert.equal(a.stage, 'swallow');
    if (key === 'done') close(a.taken, p.dose.grams);
  }
}
const lastServing = S.JetBites.series(clips[0], 11 / 12, 1, 4800, 0);
assert.deepEqual(
  lastServing.clips.map((x) => x.i),
  [33, 34, 35],
);
const early = S.JetBites.series(clips[0], 0, 1, z.touch, 0);
assert.equal(early.clips.length, 1);
assert.equal(early.at(z.touch + 0.01), null);
assert.equal(early.time(early.initial, 'swallow'), null);
assert.equal(S.JetBites.series(undefined, 0, 1, 48, 0).initial, null);
assert.equal(clip.dose.pieces, 12);
assert.equal(z.count, 37);
assert.equal(z.rate, 1);
assert.ok(Z.program(clip, 0).count > z.count && Z.program(clip, 2).count < z.count);
assert.throws(() => Z.program(clip, 3), RangeError);
assert.throws(() => z.read(NaN), RangeError);
assert.equal(z.read(z.start - 100).stage, 'reach');
assert.equal(z.read(z.touch).stage, 'bite');
assert.equal(z.read(z.chew).stage, 'chew');
assert.equal(z.read(z.swallow).stage, 'swallow');
assert.equal(z.read(z.end + 100).stage, 'rest');
for (const item of clips[0].list) {
  const { dose: d, i } = item;
  assert.equal(d.piece, 1 + Math.floor(i / 3));
  close(d.grams, 13);
  close(d.before, 13 * i);
  close(d.after + d.rest, 468);
  close(d.carbs, 300 / 36);
  close(d.sugars, 168 / 36);
  close(39 * (d.fraction - d.remaining), d.grams);
  for (const q of [0, 1, 2]) {
    const f = Z.program(item, q);
    assert.ok(f.end <= item.end && f.end > f.start + Z.duration());
    let swallowed = 0;
    for (let j = 0; j <= 100; j++) {
      const t = f.start + ((f.end - f.start) * j) / 100;
      const s = f.read(t);
      close(s.held + s.mouth + s.taken, d.grams);
      assert.ok(s.held >= 0 && s.mouth >= 0 && s.taken >= swallowed);
      swallowed = s.taken;
    }
    close(swallowed, d.grams);
  }
}
// A partially eaten timed meal keeps its original recipe. Never silently
// convert a drink or an untimed meal to a weighed series of solid bites.
const event = a.events[0];
const partial = Z.layout(D.serve(event, 7));
assert.equal(partial.count, 13);
close(partial.mass, (468 * 7) / 20);
close(partial.dose(12).grams, 7.8);
close(partial.dose(12).remaining, 0.8);
const simple = { kind: 'meal', amount: 60, at: 0 };
assert.equal(Z.layout(simple).dose(0), null);
assert.equal(Z.layout({ ...event, duration: 1 }).mapped, false);
const glass = { id: 'milk', grams: 120 };
assert.equal(Z.layout({ ...event, items: [glass] }), null);
assert.equal(Z.layout({ ...event, items: [...event.items, glass] }).mapped, false);
assert.equal(Z.layout({ kind: 'water' }), null);
const fake = (events, drinks = []) =>
  Z.clips({ day: true, a: { events, n: 5 }, b: { events: [], n: 5 } }, { drinks: [] }, { drinks });
const late = fake([simple], [{ start: 0, end: 8 }])[0].list[0];
assert.ok(late.start > 8 && late.end <= 60);
assert.equal(fake([simple, { kind: 'void', at: 0 }]).length, 0);
assert.equal(fake([simple, { kind: 'walk', at: 0, duration: 1 }]).length, 0);
assert.equal(fake([simple], [{ start: 4, end: 55 }]).length, 0);

// Atlas-space checks. The incisal edge follows the solved displacement
// even after composing the measured wrist/torso and seated transforms.
assert.throws(() => Q.geometry(-2), RangeError);
assert.throws(() => Q.geometry(2, 13), RangeError);
const pose = Z.pose(J, z, z.touch);
for (const t of [z.start, z.touch, z.chew, z.close + 0.7 * z.cycle, z.swallow + 0.43, z.end]) {
  const p = Z.pose(J, z, t);
  const s = z.read(t);
  const inc = K.point(Q.geometry(s.gap, s.lateral).local, Q.incisor);
  close((Q.incisor[1] - inc[1]) * 1000, s.gap, 0.0003);
  close((inc[0] - Q.incisor[0]) * 1000, s.lateral, 0.0003);
  const world = at(p, 2, inc);
  at(p, Q.jaw, Q.incisor).forEach((v, i) => close(v, world[i], 2e-6));
  assert.ok(p.bones.every(Number.isFinite));
  assert.ok(p.props.vertices.every(Number.isFinite));
  const { still, dayBase } = S.ReachProps;
  const support = session.frame(t).pose;
  assert.equal(support.props, S.ReachProps.mesh('empty', 'stool'));
  assert.ok(K.norm(K.sub(at(p, still, dayBase), at(support, still, dayBase))) < 1e-6);
}
const teeth = new Set();
for (const l of B.anatomy().layers.filter((x, i) => [0, 2, 4].includes(i))) {
  const w = R.bind(l),
    v = l.vertices;
  for (let j = 0, k = 0; j < v.length; j += 12, k += 8) {
    const id = v[j + 10] & 4095;
    if (v[j + 1] < 1.45) continue;
    assert.equal(w[k + 4] + w[k + 5] + w[k + 6], 255);
    if (id >= 1782 && id <= 1809) {
      teeth.add(id);
      assert.equal(w[k], Q.lower(id) ? Q.jaw : 2);
      assert.equal(w[k + 4], 255);
    }
  }
}
assert.equal(teeth.size, 28);
const esophagus = S.HomeSection.esophagus();
const down = F.sample(z.read(z.end));
[esophagus.rings[0][0], esophagus.top, esophagus.rings[0][1]].forEach((v, i) =>
  close(down.center[i] / 1000, v),
);
for (const dental of [true, false]) {
  const v = F.frame(z.read(z.touch), dental);
  assert.ok(v.layer.vertices.every(Number.isFinite));
  const frozen = v.layer.vertices.slice();
  assert.ok(v.ids.includes(1827));
  assert.equal(v.ids.includes(804), !dental);
  assert.equal(v.ids.includes(3), !dental);
  assert.equal(v.ids.filter((id) => id >= 1782 && id <= 1809).length, dental ? 28 : 14);
  for (const t of [z.chew, z.swallow + 0.46, z.end]) {
    const other = F.frame(z.read(t), dental);
    assert.ok(other.layer.vertices.every(Number.isFinite));
    assert.equal(other, v);
    assert.notDeepEqual(other.layer.vertices, frozen);
  }
  assert.deepEqual(F.frame(z.read(z.touch), dental).layer.vertices, frozen);
}
assert.deepEqual(Z.pose(J, z, z.touch).bones, pose.bones);
assert.equal(JSON.stringify([trial.a, trial.b]), before);
