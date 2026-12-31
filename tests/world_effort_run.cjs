'use strict';
const assert = require('node:assert/strict');
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const key of 'dynamics gas_data gas_model cardio_clock exercise_step_data exercise_step_model exercise_step_run effort_data effort_response early_data early_response effort_task effort_run'.split(
  ' ',
))
  require(root + key + '.js');
const S = globalThis.HWMStudio;
const { EffortRun: R, EffortTask: T, EffortResponse: M, EarlyData: A, EffortData: D } = S;
const near = (a, b, tol = 1e-7) => assert.ok(Math.abs(a - b) < tol, [a, b].join(' vs '));
const eq = assert.deepEqual;
const opts = { initial: 'lag', input: 'emg', update: 'shift' };
eq([...R.groups].sort(), Object.keys(D.replay).sort());
for (const key of R.groups) {
  const run = R.group(key),
    raw = D.replay[key],
    sig = A.replay[key];
  const { before, after, history } = run.state;
  assert.throws(() => R.sense(run, { emg: Array(8).fill(1) }));
  assert.throws(() => R.advance(run, [100, 101]));
  assert.throws(() => R.finish(run, raw.observed.slice(2)));
  const frame = (s) => R.snapshot(run, s, opts);
  const at = frame(0);
  assert.equal(at.rule, 'lag');
  assert.equal(at.active.data, raw.first.lag.mean);
  assert.notDeepEqual(at.active.data, R.local(before, after, history).state.first.lag);
  eq(at.observed, []);
  eq(at.measures.trace, []);
  assert.ok(!R.csv(at).includes('participant_mae'));
  for (const s of [-120, -0.001, 0, 0.99, 1, 14.99, 15, 24, 29.99, 30, 59.99, 60, 89, 90, 119.99, 120]) {
    const v = frame(s);
    assert.ok(v.playable);
    assert.equal(v.measures.trace.length, Math.max(0, Math.min(15, Math.floor(s))));
    eq(v.measures.emg, s < 15 ? null : sig.emg);
    eq(v.measures.motion, s < 15 ? null : sig.motion);
    assert.equal(v.observed.length, Math.max(0, Math.floor(s / 30)));
    assert.equal(v.active?.rule, s < 0 ? undefined : s < 15 ? 'lag' : s < 60 ? 'emg' : 'shift');
    assert.equal(v.rule, s < 0 ? 'history' : s < 60 ? 'lag' : 'shift');
    const lines = R.csv(v).trim().split('\n').slice(1);
    for (const text of lines) {
      const row = text.split(',');
      assert.equal(row.length, 13);
      const k = row[5];
      if (!['history', 'forecast'].includes(k)) assert.ok(+row[9] <= s);
      if (k === 'forecast') assert.ok(+row[6] <= s);
    }
    const blind = R.snapshot(run, s, { ...opts, blind: true });
    assert.ok(Object.keys(blind.models).every((k) => k.startsWith('blind')));
    assert.equal(blind.sum, null);
    assert.equal(blind.rule, s < 0 ? 'history' : s < 60 ? 'coast' : 'blindEmg');
    if (s >= 0 && s < 60) eq(blind.rates, M.avg(history));
    if (s >= 60) eq(blind.rates, sig.forecasts.blindEmg.mean[v.index - 2]);
  }
  for (const s of [-90, -60, -30, 0, 15, 30, 60, 90, 120]) {
    const a = frame(s - 1e-6),
      b = frame(s);
    near(a.air.beats, b.air.beats, 0.00001);
    near(a.air.cycles, b.air.cycles, 0.00001);
  }
  const done = frame(120);
  for (let i = 0; i < 5; i++) {
    const mae = R.score(done, done.active, i);
    eq(mae.n, 2);
    near(mae.mae, M.avg(raw.revised.shift.mae)[i]);
    near(R.score(done, done.models.ridge, i, 2).mae, M.avg(raw.revised.keep.mae)[i]);
    near(done.sum[i], 2 * M.avg(raw.first.lag.mean.slice(0, 2).concat(raw.revised.shift.mean))[i]);
  }
  const plan = T.scenario(run.state);
  if (plan) {
    eq(T.locate(plan, 2), { before, after, at: 2 });
    const day = S.Dynamics.plan({}, plan.events, 5);
    const other = S.Dynamics.plan({}, plan.pinned, 5);
    eq(T.history(day, 2), T.history(other, 2));
    eq(T.history(day, 2), T.generate({}, before));
    for (const r of T.history(day, 2)) near(r[1], 0.85 * r[0]);
    assert.equal(plan.events.length, 2);
    assert.equal(plan.pinned[1].kind, plan.events[0].kind);
    assert.equal(plan.pinned[1].amount, plan.events[0].amount);
    eq(Object.keys(plan), ['events', 'pinned', 'signal']);
  }
}
// All supported pairs, including unchanged commands.
for (const task of M.tasks)
  for (const a of task)
    for (const b of task) {
      const run = R.local(a, b);
      const seed = R.snapshot(run, 0);
      const altered = R.sense(run, { emg: [2, 1, 0.25, 2, 3, 1, 1, 1], motion: [2, 2, 3, 3] });
      const pulse = R.advance(altered, [125, 121]);
      const both = R.finish(pulse, run.state.first.lag.slice(2));
      assert.equal(both.state.first, run.state.first);
      eq(seed, R.snapshot(both, 0));
      eq(R.snapshot(run, 14, opts), R.snapshot(both, 14, opts));
      eq(R.snapshot(altered, 29, opts), R.snapshot(both, 29, opts));
      eq(R.snapshot(altered, 59, opts).models, R.snapshot(both, 59, opts).models);
      eq(R.snapshot(pulse, 89, opts), R.snapshot(both, 89, opts));
      const v = R.snapshot(both, 120, { ...opts, update: 'pulse' });
      assert.equal(v.active.rule, 'pulse');
      assert.equal(v.measures.trace.length, 0);
      eq(v.measures.emg, [1, 0, -2, 1, Math.log2(3), 0, 0, 0]);
      assert.equal(v.models.shift, undefined);
      assert.equal(v.models.joint, undefined);
      eq(R.score(v, v.base, 4).n, 4);
      eq(R.score(v, v.base, 0), { n: 2, mae: 0 });
      assert.throws(() => R.sense(altered, { emg: Array(8).fill(1) }));
      assert.throws(() => R.finish(both, run.state.first.lag.slice(2)));
      assert.throws(() => R.advance(pulse, [125, 121]));
      assert.ok(!R.csv(v).includes('participant_mae'));
    }
const ex = R.local(11, 13);
const joint = R.advance(ex, ex.state.first.lag.slice(0, 2));
assert.equal(R.snapshot(joint, 60, opts).rule, 'shift');
assert.throws(() => R.local(3, 14));
assert.throws(() => R.advance(ex, [9, 59]));
assert.throws(() =>
  R.advance(ex, [
    [9000, 900, 2, 15, 103],
    [1000, 900, 27, 16, 110],
  ]),
);
assert.throws(() => R.local(1, 2, [null, null, null, null]));
assert.throws(() => R.sense(ex, { emg: [] }));
assert.throws(() => R.snapshot(ex, 121));
assert.throws(() => R.snapshot(ex, 20, { input: '__proto__' }));
for (const command of [
  '-',
  '식후 계단 연구',
  '회복 보행 AI',
  '운동 반응 100W에서 130W로',
  '달리기 7km/h 3분',
  '초코파이 두 개 먹고 30분 뒤 계단 3분 3D',
])
  assert.equal(T.request(command), null);
for (const command of [
  '운동 전환 걷기 1.2m/s에서 달리기 2.2m/s로',
  '운동 AI 초속 1.2에서 2.2로',
  '운동 전환 AI 코드 11→13',
  'Exercise AI walk 1.2m/s to run 2.2m/s',
  'effort 1.2 m/s → 2.2 m/s',
])
  eq(T.request(command), { before: 11, after: 13 });
eq(T.request('운동 전환 저항 1→3'), { invalid: true });
eq(T.request('운동 전환 자전거 저항 1에서 3으로 70rpm'), { before: 15, after: 16 });
eq(T.request('운동 전환 오르막 9도 0.6에서 1.2'), { before: 6, after: 7 });
eq(T.request('운동 전환 뒤로 걷기 0.4에서 0.7'), { before: 8, after: 9 });
eq(T.request('effort stairmill 19 to 20'), { before: 19, after: 20 });
eq(T.request('근전도 15초'), { tab: 'sensor', layer: 'emg', seconds: 15, input: 'emg' });
for (const x of [
  '운동 AI 코드 11→5',
  '운동 전환 3W에서 4W',
  '운동 전환 1.2m/s에서 2.2m/s로 8분',
  '운동 AI 뒤로 걷기 0.4에서 1.0',
  'effort 2 to 3',
  'effort 1.2m/s to 2.7km/h',
  'effort codes 5 to 11',
  '운동 전환 계단 기구 13에서 14',
])
  eq(T.request(x), { invalid: true });
