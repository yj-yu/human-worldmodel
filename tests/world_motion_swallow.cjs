'use strict';
const assert = require('node:assert/strict');
// Check the independent seconds clock and volume against the actual
// closed fluid surface before and after articulation.
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract sections dynamics world_view pair_organs tract_view gait_rig breath_data lung_model lv_data lv thorax chest_view gastric_data gastric gastric_cycle_data home_gastric digestive_data body_digestive body_finish body_playback cardio_clock gait_data gait_timing walkway walkway_motion reach_weights reach reach_props reach_bind reach_rig run_data run_model run_rig world_stride footing stride_transition walk_return_data walk_return live_motion motion_playback muscle_follow motion_compare motion_layers home_map chair_motion home_chair incline_data incline meal_breaks walk_day motion_sip sit_motion home_section home_swallow gastric_render gastric_fill motion_swallow swallow_mesh'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const S = globalThis.HWMStudio,
  M = S.MotionSwallow;
const D = S.Dynamics,
  e = D.makeEvent;

const close = (a, b, tol = 1e-8) => assert.ok(Number.isFinite(a) && Math.abs(a - b) < tol, a + ' and ' + b);
assert.deepEqual(
  M.request(
    '초코파이 한 상자 먹고 한 시간 뒤에 소변, 시작 20분 후 물 400mL 추가해서 비교해줘, 식도 통과 보여줘',
  ),
  {
    mode: 'transit',
    text: '초코파이 한 상자 먹고 한 시간 뒤에 소변',
    options: { mode: 'water', water: 400, drinkAt: 20 },
    signal: 'bladder',
  },
);
assert.equal(M.request('compare my day with 0.35 L of water at minute 25, show one sip').options.water, 350);
for (const text of [
  '식도 통과 속도 0.5',
  'compare my day with 3 L of water, show one sip',
  '물 400mL 마시기',
  '달리기 시작, 한 모금 보여줘',
]) {
  assert.equal(M.request(text), null);
}
const sip = S.MotionSip;
const pose = S.SitMotion.transfer('rise', 0);
const glass = e('water', 20, { amount: 400, duration: 5 });
const run = D.plan({}, [e('meal', 0, { duration: 20, amount: 75 }), glass, e('void', 80)], 180);
const plan = JSON.stringify(run);
const [drink] = S.SitMotion.compile(run, true).drinks;
assert.equal(drink.amount, 400);
assert.equal(drink.peak, drink.start + sip.peak());
const smaller = e('water', 20, { amount: 10 });
const [first] = S.SitMotion.compile(D.plan({}, [smaller], 180), true).drinks;
const [both] = S.SitMotion.compile(D.plan({}, [smaller, smaller], 180), true).drinks;
assert.equal(first.amount, 10);
assert.equal(both.amount, 20);
const day = D.plan({}, [e('meal', 0, { duration: 12, amount: 64 }), e('water', 32, { amount: 300 })], 180);
const withWalk = S.WalkDay.trial(day, { mode: 'walk', interval: 30, duration: 2 });
const a = S.SitMotion.compile(day, true);
const b = S.SitMotion.compile(withWalk.b, true);
const [clip] = sip.paired(a.drinks, b.drinks);
assert.equal(clip.side, 'A+B');
assert.ok(clip.A.start < clip.B.start);
assert.equal(clip.start, clip.A.start);
assert.equal(clip.end, clip.B.end);
assert.equal(clip.peak, clip.B.peak);
assert.equal(M.program(clip).read(clip.A.peak).right, null);
assert.equal(b.frame(clip.peak, false).pose.drink.contact, 1);
assert.equal(b.frame(clip.end, false).pose.drink.stage, 'rest');
assert.equal(b.frame(clip.end + 0.001, false).posture, 'seated');
const shared = M.program({ A: first, B: both });
const pair = shared.read(shared.fraction(0.5));
close(pair.left.entered, 5);
close(pair.right.entered, 7.5);
const stagger = M.program({ A: first, B: { ...drink, peak: drink.peak + 1.2 } });
assert.equal(stagger.read(first.peak).right, null);
close(stagger.read(stagger.fraction(0.5)).right.entered, 7.5);
close(stagger.read(stagger.end).left.remaining, 1);
assert.throws(() => M.program({}));
assert.throws(() => M.program({ A: drink }, 3));
// Integrate the oriented triangles, independently of the disk areas
// used to construct them. Translate to a liquid vertex before summing.
const id = S.HomeSection.esophagus().id;
function ml({ vertices: v, indices: f }) {
  let mass = 0,
    k = -1;
  for (let j = 0; j < f.length; j += 3) {
    const a = 12 * f[j];
    if ((v[a + 10] & 4095) !== id || v[a + 8] !== 5) continue;
    if (k < 0) k = a;
    const b = 12 * f[j + 1],
      c = 12 * f[j + 2];
    const x = v[a] - v[k],
      y = v[a + 1] - v[k + 1],
      z = v[a + 2] - v[k + 2];
    const dx = v[b] - v[k],
      dy = v[b + 1] - v[k + 1],
      dz = v[b + 2] - v[k + 2];
    const px = v[c] - v[k],
      py = v[c + 1] - v[k + 1],
      pz = v[c + 2] - v[k + 2];
    mass += x * (dy * pz - dz * py) + y * (dz * px - dx * pz) + z * (dx * py - dy * px);
  }
  assert(k >= 0);
  return (mass * 1e6) / 6;
}
let raw = 0,
  posed = 0,
  total = 0,
  count = 0;
const mesh = S.SwallowMesh;
const empty = mesh.frame(0, null);
close(ml(empty.layer), 0);
const idle = empty.layer.vertices.slice();
const wave = S.HomeGastric.signal(0, 0);
const atlas = S.BodyDigestive.build().cutaway(wave).vertices.slice();
for (const [q, d] of [
  [0, first],
  [1, both],
  [2, drink],
]) {
  const w = M.program({ B: d }, q);
  close(w.end - w.start, [8, 9.3, 13.3][q]);
  close(w.read(w.fraction(0.9)).right.remaining, 0.1 * Math.min(d.amount, 15));
  close(w.read(w.fraction(0.5)).right.entered, 0.5 * Math.min(d.amount, 15));
  let prev = 0,
    volume = 0;
  for (let i = 0; i <= 56; i++) {
    const state = w.read(w.start + ((w.end - w.start) * i) / 56);
    const s = state.right;
    assert.equal(state.left, null);
    close(s.volume, Math.min(d.amount, 15));
    close(
      s.regions.reduce((a, b) => a + b, 0),
      s.volume,
    );
    assert.ok(s.regions.every((x) => x >= -1e-10) && s.entered >= volume);
    volume = s.entered;
    const f = mesh.frame(1, s);
    assert.equal(f.layer.indices, empty.layer.indices);
    assert.equal(f.layer.weights, empty.layer.weights);
    assert.notEqual(f.layer.vertices, empty.layer.vertices);
    assert.equal(f.revision, mesh.frame(1, s).revision);
    assert.ok(f.level >= prev);
    prev = f.level;
    const p = sip.pose(pose, Math.min(sip.total(), sip.peak() + state.elapsed));
    assert.ok(f.layer.vertices.every(Number.isFinite));
    raw = Math.max(raw, Math.abs(ml(f.layer) - s.remaining));
    const actual = ml(S.GaitRig.deform(f.layer, p));
    posed = Math.max(posed, Math.abs(actual - s.remaining));
    close(f.ml, s.entered, 1.1e-6);
    total = Math.max(total, Math.abs(actual + f.ml - s.volume));
    count++;
  }
  close(ml(mesh.frame(1, w.read(w.start).right).layer), Math.min(d.amount, 15), 2e-5);
}
assert.ok(Math.max(raw, posed, total) < 2e-5);
assert.deepEqual(empty.layer.vertices, idle);
assert.deepEqual(S.BodyDigestive.build().cutaway(wave).vertices, atlas);
assert.equal(JSON.stringify(run), plan);
console.log({ count, raw, posed, total });
