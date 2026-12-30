'use strict';
// Exercise the same fitted meal and paired renal schedule as the browser.
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections food_data foods dynamics prompt specimen oral_label world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_finish body_playback cardio_clock gait_data gait_timing walkway walkway_motion reach_weights reach reach_props motion_jaw reach_bind reach_rig run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion motion_playback muscle_follow motion_compare motion_layers home_map chair_motion home_chair incline_data incline meal_breaks walk_day motion_sip sit_motion home_section home_swallow gastric_render gastric_fill motion_swallow swallow_mesh home_mesh home_serving home_jaw body_response_mesh oral_map meal_timing bite_food motion_bite mouth_mesh bite_trace bite_passage bolus_mesh urinary_render jet_clock jet_trigone jet_path jet_mesh jet_render jet_allocation jet_trace jet_sources jet_journey jet_bites jet_bolus jet_tour'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio,
  D = S.Dynamics,
  T = S.JetTour;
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
const day = D.plan(profile, meal.events, 360),
  seated = S.SitMotion.compile(day, true),
  trial = S.WalkDay.trial(day);
const clips = S.MotionBite.clips(trial, seated, S.MotionCompare.breaks(trial, seated).peer)[0].list;
const audit = D.metabolism(day),
  plan = S.Jets.create(audit.renal),
  trace = S.JetTrace.create(day, plan, { audit }),
  pin = trace.at(4800);
const route = trace.history(pin),
  table = S.JetJourney.create(trace, pin, route),
  jet = route.strongest;
const baseline = JSON.stringify([day.data, day.events, pin, table.bins, jet]);
const keys = (path) => path.clips.map((c) => c.key);
const read = (path, key, f = 0) => {
  const cut = path.clips.find((c) => c.key === key);
  assert.ok(cut, key);
  return path.read(cut.start + f * cut.duration);
};
function validate(path, solver) {
  const { pin, table, clips, end } = path;
  let prev = 0,
    stop = 0;
  for (const shot of clips) {
    assert.equal(shot.start, stop);
    assert.ok(shot.b >= shot.a && shot.a >= prev && shot.b <= pin.t);
    assert.equal(path.read(shot.start).cut, shot);
    assert.equal(path.read(shot.stop - 1e-6).cut, shot);
    close(1000 * shot.start, Math.round(1000 * shot.start));
    for (const u of [0, 0.01, 0.35, 0.5, 0.72, 0.96, 0.9999]) {
      const v = path.read(shot.start + shot.duration * u);
      assert.ok(v.at >= prev - 1e-8 && v.at <= pin.t);
      close(v.u, u);
      const q = solver.at(v.at, v.after);
      close(q.balance, 0, 2e-7);
      assert.equal(v.phase, table.at(v.at));
      close(
        table.bins[v.phase].reduce((a, b) => a + b, 0),
        pin.target.marked,
        2e-7,
      );
      const a = { at: v.at, q, trace: solver };
      for (const lang of [0, 1]) {
        const msg = T.message((...x) => x[lang], a, v, path);
        assert.equal(msg.length, 2);
        for (const s of msg) assert.ok(s && !/NaN|undefined|Infinity/.test(s), s);
      }
      prev = v.at;
    }
    stop = shot.stop;
  }
  assert.equal(stop, end);
  close(1000 * end, Math.round(1000 * end));
  assert.equal(path.read(end + 100).time, end);
  assert.equal(path.read(-10).time, 0);
  assert.equal(path.read(end).at, pin.t);
  assert.equal(path.read(end).after, pin.after);
  assert.equal(path.read(end).key, 'target');
}
assert.equal(clips.length, 36);
const p = S.MotionBite.program(clips[15]);
const path = T.compile(table, pin, p, jet);
assert.deepEqual(
  keys(path),
  'reach teeth chew swallow passage gastric digest blood tract kidney tube jet fill target'.split(' '),
);
close(pin.target.marked, 3.9195081544);
close(read(path, 'reach').at, 500);
close(read(path, 'passage').at, 532.92845);
assert.equal(read(path, 'passage').bolus.q, 1);
assert.equal(read(path, 'passage').bolus.end, 11.7);
close(read(path, 'passage', path.transit.half / path.transit.end).bolus.inStomach, 6.5);
assert.equal(read(path, 'jet').route.side, 'right');
assert.equal(read(path, 'tube').route.pulse.index, 60);
close(read(path, 'tube').at, jet.pulse.launch);
close(read(path, 'jet').at, jet.pulse.at);
for (const [k, m] of [
  ['gastric', 'gastric'],
  ['blood', 'entry'],
  ['kidney', 'renal'],
])
  close(read(path, k, 0.5).at, table.quantile(m).to);
let a = -1;
for (let i = 0; i < 500; i++) {
  const { bolus, at } = read(path, 'passage', i / 500);
  assert.ok(bolus.approach >= a);
  a = bolus.approach;
  close(at, p.handoff);
  close(bolus.inStomach + bolus.inTube, 13);
}
for (const clip of clips) {
  const b = S.MotionBite.program(clip),
    seq = T.compile(table, pin, b, jet);
  close(read(seq, 'reach').at, b.start);
  if (S.JetBolus.available(b, pin.t)) close(read(seq, 'passage', 0.7).at, b.handoff);
  validate(seq, trace);
}
const representative = T.compile(table, pin, { ...p, dose: null }, null);
assert.ok(!keys(representative).includes('jet'));
validate(representative, trace);
const empty = T.compile(table, pin, null, jet);
assert.equal(empty.clips[0].key, 'intake');
validate(empty, trace);
const opts = { mode: 'fill', left: 39.7, right: 81.4, phaseL: 50.6, share: 62 };
const other = D.plan(
  profile,
  [meal.events[0], D.makeEvent('void', 36, { amount: 40 }), D.makeEvent('void', 60, { amount: 75 })],
  150,
);
const scene = D.metabolism(other),
  paired = S.Jets.create(scene.renal, opts);
const altered = S.JetTrace.create(other, paired, { audit: scene, from: 0.1, to: 0.8, exchange: 1.5 });
for (const [second, after] of [
  [1858.75, false],
  [2160, false],
  [2160, true],
  [3600, false],
  [3600, true],
  [7163.1, false],
]) {
  const fixed = altered.at(second, after),
    history = altered.history(fixed),
    t = S.JetJourney.create(altered, fixed, history);
  assert.ok(t);
  const seq = T.compile(t, fixed, p, history.strongest);
  assert.notEqual(seq.end, path.end);
  validate(seq, altered);
}
const run = T.session(path);
assert.ok(!run.advance(0).running);
run.toggle();
close(run.advance(11).time, 0);
close(run.advance(21).time, 0.01);
close(run.advance(10011).time, 0.49);
run.rate(2);
close(run.advance(11000).time, 0.49);
close(run.advance(11070).time, 0.63);
run.skip(5);
const gastric = run.advance(12000);
assert.equal(gastric.key, 'gastric');
assert.ok(!gastric.running);
run.seek(path.end);
assert.equal(run.advance(14000).key, 'target');
run.toggle();
close(run.advance(15000).time, 0);
run.seek(path.end - 0.2);
run.toggle();
run.advance(16000);
assert.ok(!run.advance(16500).running);
for (let k of [NaN, Infinity, null, '1']) {
  for (let op of [path.read, run.seek, run.advance, run.skip, run.rate])
    assert.throws(() => op(k), RangeError);
}
assert.throws(() => run.skip(path.clips.length), RangeError);
assert.throws(() => T.compile(null, pin, p, null), RangeError);
assert.throws(() => T.compile(table, { t: 0 }, p, null), RangeError);
assert.equal(JSON.stringify([day.data, day.events, pin, table.bins, jet]), baseline);
