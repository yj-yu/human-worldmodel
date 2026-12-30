'use strict';
// Exercise the same fitted meal and paired renal schedule as the browser.
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections food_data foods dynamics prompt specimen oral_label world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_finish body_playback cardio_clock gait_data gait_timing walkway walkway_motion reach_weights reach reach_props motion_jaw reach_bind reach_rig run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion motion_playback muscle_follow motion_compare motion_layers home_map chair_motion home_chair incline_data incline meal_breaks walk_day motion_sip sit_motion home_section home_swallow gastric_render gastric_fill motion_swallow swallow_mesh home_mesh home_serving home_jaw body_response_mesh oral_map meal_timing bite_food motion_bite mouth_mesh bite_trace bite_passage bolus_mesh urinary_render jet_clock jet_trigone jet_path jet_mesh jet_render jet_allocation jet_trace jet_sources jet_journey jet_bites jet_files jet_branch jet_dining'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio,
  D = S.Dynamics;
const close = (x, y, tol = 1e-8) => assert.ok(Number.isFinite(x) && Math.abs(x - y) < tol, x + ' vs ' + y);
const meal = S.ScenarioPrompt.parse('초코파이 한 상자 먹고 한 시간 뒤에 소변', {
  start: 480,
  height: 175,
  after: 0,
  inspectBody: true,
});
const profile = {
  mass: 71.92,
  height: 175,
  hr: 57.31,
  glucose: 88.9,
  fitness: 44,
  flow: 3.7,
  renal: D.kidney(),
};
const day = D.plan(profile, meal.events, 360);
const audit = D.metabolism(day),
  plan = S.Jets.create(audit.renal),
  trace = S.JetTrace.create(day, plan, { audit });
const lab = S.JetBranch.create(trace);
const dining = (grams, water = 0) => S.JetDining.create(lab.solve({ grams, water }));

const baseline = JSON.stringify([day.data, day.events, trace.at(4800).frame.bladder]);
const pair = lab.solve({ grams: 234 }),
  half = S.JetDining.create(pair);
assert.equal(half.a.count, 36);
assert.equal(half.b.count, 18);
assert.equal(half.slots.length, 36);
assert.equal(half.initial, half.slots[1]);
const zero = dining(0);
assert.equal(zero.b.clips.length, 0);
const mass = (arm) => arm.clips.reduce((x, c) => x + c.dose.grams, 0);
close(mass(half.a), 468);
close(mass(half.b), 234);
for (const [k, count] of [
  ['a', 36],
  ['b', 18],
]) {
  let prev = 0,
    total = 0;
  for (const p of half[k].clips) {
    assert.ok(p.start >= prev);
    prev = p.end;
    for (const t of [p.start, p.touch, p.close, p.swallow, p.handoff, p.end]) {
      const { phase: z, clip } = half.at(t)[k];
      assert.equal(clip, p);
      close(z.mouth + z.taken + z.held, 13);
      assert.ok(Math.min(z.mouth, z.held, z.taken) >= -1e-9);
    }
    const swallowed = half.at(p.handoff)[k].phase.taken;
    close(swallowed, p.dose.grams);
    total += swallowed;
  }
  close(total, count * 13);
}
const s = half.initial;
const first = half.at(s.touch);
assert.equal(first.a.t, first.b.t);
assert.equal(first.a.clip.i, 1);
assert.equal(first.b.clip.i, 0);
assert.equal(first.a.phase.stage, 'bite');
assert.equal(first.b.phase.stage, 'chew');
assert.equal(half.choose(s.touch), s);
for (const stage of ['start', 'touch', 'chew', 'swallow']) {
  const z = half.at(half.jump(s, stage));
  assert.equal(z.a.phase.stage, { start: 'reach', touch: 'bite', chew: 'chew', swallow: 'swallow' }[stage]);
  assert.equal(z.a.body.state.seconds, z.b.body.state.seconds);
}
// A mutable tongue must stay independent even when two cameras share a
// canvas and the renderer switches from eating to an idle, empty mouth.
const inside = half.poses(first, 'mouth');
const left = inside.a.swallowFrame,
  right = inside.b.swallowFrame;
assert.notEqual(left.layer.vertices, right.layer.vertices);
const saved = new Float32Array(left.layer.vertices);
assert.equal(left.key, S.MouthMesh.frame(first.a.phase).key);
assert.equal(right.key, S.MouthMesh.frame(first.b.phase).key);
assert.notEqual(left.key, right.key);
assert.notDeepEqual(left.layer.vertices, right.layer.vertices);
assert.equal(inside.a.pose.props, null);
assert.equal(inside.b.pose.props, null);
half.poses(half.at(s.clip.close), 'mouth');
assert.notDeepEqual(left.layer.vertices, saved);
half.poses(first, 'mouth');
assert.deepEqual(left.layer.vertices, saved);
const removed = zero.at(zero.initial.touch);
assert.equal(removed.b.clip, null);
assert.equal(removed.b.phase, undefined);
assert.equal(zero.poses(removed, 'state').b.pose.eating, undefined);
assert.equal(zero.poses(removed, 'mouth').b.swallowFrame.key, '0/1/0/0/0/0/0');
const wet = S.JetDining.create(lab.solve({ grams: 0, water: 350 }), half);
assert.equal(wet.a, half.a);
assert.equal(wet.banks, half.banks);
const sip = wet.at(half.slots[0].touch);
assert.equal(sip.a.phase.stage, 'bite');
assert.equal(sip.b.body.posture, 'drink');
assert.equal(sip.b.clip, null);
const same = dining(468);
assert.equal(same.a, same.b);
const matched = same.poses(same.at(same.initial.touch), 'bite');
assert.equal(matched.a, matched.b);
const more = dining(500);
assert.ok(more.slots.some((s) => s.b && !s.a));
close(mass(more.b), 500);
for (const p of more.slots) {
  assert.ok(p.end > p.start);
  assert.equal(more.choose(p.touch), p);
  assert.equal(more.at(p.touch)[p.a ? 'a' : 'b'].phase.stage, 'bite');
}
const cut = S.JetTrace.create(day, plan, { audit, from: 0.5, to: 0.65 });
const late = S.JetDining.create(S.JetBranch.create(cut).solve({ grams: 0 }));
assert.equal(late.initial.a.i, 18);
assert.equal(late.slots.length, 36);
const busy = D.plan(
  profile,
  [D.makeEvent('meal', 0, { amount: 40, duration: 12 }), D.makeEvent('walk', 0, { duration: 30 })],
  120,
);
const metabolism = D.metabolism(busy);
const conflict = S.JetTrace.create(busy, S.Jets.create(metabolism.renal), { audit: metabolism });
assert.equal(S.JetDining.create(S.JetBranch.create(conflict).solve({ grams: 30 })), null);
assert.equal(JSON.stringify([day.data, day.events, trace.at(4800).frame.bladder]), baseline);

// One timestamp per arm at each milestone. No inferred zero food when
// an arm has no bite, no prompt text and no private identifiers.
async function verifyExport() {
  const [blob, name] = S.JetDining.csv(half, s, s.touch);
  assert.equal(name, 'hwm-bite-comparison.csv');
  const text = await blob.text();
  assert.doesNotMatch(text, /NaN|Infinity|undefined|초코파이|prompt/);
  const [labels, ...lines] = text
    .trim()
    .split('\r\n')
    .map((r) => r.split(','));
  const rows = lines.map((line) => {
    assert.equal(line.length, labels.length);
    return Object.fromEntries(labels.map((k, i) => [k, line[i]]));
  });
  assert.ok(rows.length > 1200);
  for (let i = 0; i < rows.length; i += 2) {
    const x = rows[i],
      y = rows[i + 1];
    assert.equal(x.day_second, y.day_second);
    assert.equal(x.arm, 'A');
    assert.equal(y.arm, 'B');
    if (i) assert.ok(+x.day_second > +rows[i - 2].day_second);
    for (const r of [x, y]) {
      if (+r.mapped === 1) close(+r.bite_food_g, +r.in_hand_g + +r.in_mouth_g + +r.swallowed_g);
      else assert.equal(r.bite_food_g, '');
    }
  }
  const current = rows.filter((x) => x.cursor === '1');
  assert.deepEqual(
    current.map((q) => q.stage),
    ['bite', 'chew'],
  );
  assert.deepEqual(
    current.map((q) => q.bite_index_1),
    ['2', '1'],
  );
  close(+current[0].in_hand_g, 13);
  close(+current[1].in_mouth_g, 13);
  assert.ok(rows.some((q) => q.stage === 'no_bite' && !q.gap_mm));
  assert.ok(
    rows.some(
      (q) => q.arm === 'A' && +q.day_second === s.clip.handoff && Math.abs(+q.swallowed_g - 13) < 1e-7,
    ),
  );
  assert.throws(() => S.JetDining.csv(half, s, s.end + 5), RangeError);
}
verifyExport().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
