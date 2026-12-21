'use strict';
const assert = require('node:assert/strict');
for (const name of [
  'food_data',
  'foods',
  'dynamics',
  'prompt',
  'rollout_data',
  'cue',
  'rollout',
  'rollout_world',
  'session',
  'breaks_data',
  'breaks',
  'breaks_world',
  'breaks_scene',
])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { Dynamics: D, Breaks: K, BreaksWorld: W, BreaksScene: S, BreaksData: data } = globalThis.HWMStudio;
const run = D.plan({}, [D.makeEvent('meal'), D.makeEvent('walk', 30, { amount: 5.5 })], 360, 480);
const ctx = W.scope(run, [[], ['duration']], 45);
const study = W.prompts('50분마다 시속 3.2km로 5분씩 걷기 vs 50분마다 시속 6km로 5분씩 걷기', ctx);
const pair = W.simulate(ctx, study);

if (process.argv.includes('--records')) {
  // Cross-check even fractional speeds and the first four padded pulse minutes.
  const speed = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
  console.log(
    JSON.stringify(K.models.flatMap((model) => ['raw', 'change'].map((target) => K.solve(speed, model, target)))),
  );
} else checkWalking();

function checkWalking() {
  assert.equal(ctx.n, 180);
  assert.equal(ctx.at, 45);
  assert.equal(ctx.start, 525);
  assert.equal(ctx.blocked.length, 0);
  assert.equal(ctx.saved[0].at, 0);
  assert.equal(ctx.saved[0].duration, 15);
  assert.equal(ctx.kept[1].duration, 15);
  assert.equal(run.events[1].duration, 30);
  assert.deepEqual(ctx.kept[1].assumed, []);
  assert.deepEqual(pair.preview.before.events.slice(0, 2), D.check(ctx.kept));
  assert.deepEqual(pair.preview.after.events.slice(0, 2), D.check(ctx.kept));
  assert.equal(pair.preview.at, 45);
  assert.equal(pair.preview.first >= 95, true);
  assert.equal(pair.network.length, 25);
  assert(pair.network.every((v) => v === 0));
  assert(pair.physical.some((v) => Math.abs(v) > 12));
  assert.equal(pair.sharedExercise, false);
  const preserved = W.simulate(ctx, [[], ctx.saved]).preview.after;
  for (const k of Object.keys(D.metrics)) {
    assert.deepEqual(preserved.data[k].slice(0, run.n + 1), run.data[k]);
    for (const p of [pair.preview.before, pair.preview.after])
      assert.deepEqual(p.data[k].slice(0, 45), run.data[k].slice(0, 45));
  }
  assert.deepEqual(W.request('걷기 학습 8분 걷기'), { text: '8분 걷기', source: '걷기 학습 8분 걷기' });
  assert.equal(W.request('보행 비교하기 위한 연구'), null);
  assert.equal(W.request('걷기 30분'), null);
  assert.equal(W.request('compare paces: rest vs walk for 7 min').text, 'rest vs walk for 7 min');
  assert.deepEqual(
    W.prompts('every 50 minutes walk at 3.2 km/h for 5 min vs every 50 minutes walk at 6 km/h for 5 min', ctx),
    study,
  );
  assert.deepEqual(W.prompts('한 시간 후 8분 걷기', ctx), W.prompts('휴식 vs 한 시간 후 8분 걷기', ctx));
  assert.deepEqual(
    study[0].map((e) => e.at),
    [50, 100, 150],
  );
  assert.equal(W.prompts('10분 뒤 5분 걷기 대비 30분 뒤 5분 걷기', ctx)[1][0].at, 30);
  for (const bad of [
    '',
    'vs',
    'a|b|c',
    '2분마다 5분 걷기',
    'every 0 min walk for 5 min',
    'every 1 min walk for 1 min',
    '물 200mL',
    '휴식 vs 사과 1개',
    '180분 후 5분 걷기',
    '5분마다 10분 걷기',
    '15분 조깅',
    'walk at 7.2 km/h for 8 minutes',
  ]) {
    assert.throws(() => W.prompts(bad, ctx), RangeError, bad);
  }
  assert.throws(() => W.scope(run, [], 361), /branch/);
  for (const bad of [
    [W.walk(0, 2, 181)],
    [W.walk(0, 4, 15), W.walk(10, 4, 2)],
    [W.walk(178, 4, 10)],
    [{ ...W.walk(0, 4), grade: 6 }],
    [D.makeEvent('meal')],
  ]) {
    assert.throws(() => K.trace(bad), RangeError);
  }
  assert.equal(W.scope(D.plan({}, [], 1440), [], 1439).n, 1);
  const tail = W.scope(D.plan({}, [W.walk(7, 3.4), W.walk(182, 3.5, 15)]), [], 10);
  assert.deepEqual(
    tail.saved.map((e) => [e.at, e.duration]),
    [
      [0, 2],
      [172, 8],
    ],
  );
  assert.deepEqual(
    tail.kept.map((e) => [e.at, e.duration]),
    [
      [7, 3],
      [190, 7],
    ],
  );
  const obstacle = W.scope(D.plan({}, [D.makeEvent('run', 5, { duration: 8 })]), [], 0);
  assert.throws(() => W.simulate(obstacle, [[], [W.walk(10, 4)]]), /overlap/);
  const shared = W.simulate(obstacle, study);
  assert(shared.sharedExercise);
  assert.equal(K.forecast(shared).paths[0].arm, null);
  const cake = W.scope(D.plan({}, [D.makeEvent('meal', 48, { amount: 300 })]), [], 45);
  assert.deepEqual(W.simulate(cake, study).network, []);
  const same = W.simulate(ctx, [study[0], study[0]]);
  assert(same.unchanged);
  assert.equal(K.observation(K.forecast(same).paths, 'hr', 'raw', 60), null);
  assert.throws(() => W.apply(same, 0), /unchanged/);
  assert.throws(() => W.apply(pair, 181), /time/);
  const patch = W.apply(pair, 103, 'input');
  assert.equal(patch.tick, 148);
  assert.equal(patch.key, 'hr');
  assert.equal(patch.preview, pair.preview);
  assert(patch.sequence && patch.walking);
  assert.equal(patch.source, 'input');
  const plan = K.forecast(pair);
  assert.deepEqual(
    plan.paths.map((p) => p.arm),
    [1, 2],
  );
  assert.equal(K.match(K.trace([])), 0);
  assert.equal(K.match(K.trace(study[0], 170)), null);
  assert.equal(K.match(K.trace([...study[0], W.walk(159, 3.2)])), null);
  assert.equal(K.match(K.trace(study[1].slice(1))), null);
  const reversed = K.forecast({ tracks: study.slice().reverse(), n: 180 });
  const blind = K.forecast(pair, 'duration');
  for (const k of K.keys) {
    assert(plan.differences[k].slice(0, 51).every((x) => x === 0));
    assert(blind.differences[k].every((v) => v === 0));
    assert(plan.differences[k].every((x, i) => x === -reversed.differences[k][i]));
    for (const target of ['raw', 'change']) {
      for (const [i, t] of data.times.entries()) {
        const v = K.observation(plan.paths, k, target, t);
        assert(Math.abs(v - data.channels[k][target].observed[i]) < 1e-7);
        assert.equal(v, -K.observation(reversed.paths, k, target, t));
        assert.equal(K.observation(plan.paths, k, target, t - 1), null);
      }
    }
  }
  assert(plan.differences.hr[60] > 0);
  assert(K.forecast(pair, 'light', 'change').differences.hr[60] < 0);
  assert(plan.differences.calf[60] > 0.4);
  const free = [[], [W.walk(0, 2.3, 2), W.walk(17, 4.7, 8), W.walk(50, 5.1, 24)]];
  const mix = W.simulate(ctx, free);
  assert(mix.network.some((v) => v !== 0));
  const other = K.forecast(mix);
  assert.equal(K.observation(other.paths, 'hr', 'raw', 60), null);
  const shortened = K.forecast({ tracks: [[], free[1].slice(0, 2)], n: 180 });
  for (const k of K.keys)
    assert.deepEqual(shortened.differences[k].slice(0, 51), other.differences[k].slice(0, 51));
  assert.throws(() => K.solve([1], 'model'), RangeError);
  for (const v of [NaN, -1, 6.6, Infinity]) assert.throws(() => K.step([0, 0], v), /walk/);
  assert.throws(() => K.step([0, 0, 0], 3.2), /state/);
  const csv = W.file(pair, plan)
    .trim()
    .split('\r\n')
    .map((s) => s.split(','));
  assert.equal(csv.length, 182);
  assert(csv.every((row) => row.length === csv[0].length));
  const value = (key, t) => csv[t + 1][csv[0].indexOf(key)];
  assert.equal(value('a_kmh_previous_min', 50), '0');
  assert.equal(value('b_kmh_previous_min', 51), '6');
  assert.equal(value('brno_b_minus_a_bpm', 120), '0');
  assert.equal(value('brno_b_minus_a_bpm', 125), '');
  assert.equal(value('study_mean_if_matched_hr_bpm', 61), '');
  assert.equal(Number(value('study_mean_if_matched_hr_bpm', 60)).toFixed(2), '5.43');
  assert.equal(S.site(59), 2);
  assert.equal(S.site(118), 0);
  assert.equal(S.site(140), 1);
  assert.equal(S.site(205), 0);
  assert.deepEqual(S.color(-10), S.color(-2));
  assert.deepEqual(S.color(2.6), S.color(2));
  assert.notDeepEqual(S.color(1), S.color(-1));
  console.log('walking transfer, temporal filters and trial overlays verified');
}
