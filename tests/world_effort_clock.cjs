'use strict';
const assert = require('node:assert/strict');
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const key of 'dynamics gas_data gas_model cardio_clock exercise_step_data exercise_step_model exercise_step_run effort_data effort_response early_data early_response effort_task effort_run rolling_data rolling_effort rolling_run'.split(
  ' ',
))
  require(root + key + '.js');
const S = globalThis.HWMStudio;
const { EffortRun: R, RollingRun: K, RollingEffort: M, RollingData: D } = S;
const eq = assert.deepEqual,
  near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, [a, b].join(' vs '));
// The display uses group means of held-person forecasts, including
// participant-level errors which cannot be recovered from the means.
eq(R.groups.slice().sort(), Object.keys(D.replay).sort());
let differences = 0,
  checks = 0;
for (const key of R.groups) {
  const track = K.group(key);
  eq(track, K.from(R.group(key)));
  assert.ok(track.n >= 5 && Object.isFrozen(track.frames[0].paths));
  eq(
    track.frames.map((x) => x.issued),
    Array.from({ length: 16 }, (_, i) => -105 + i * 15),
  );
  eq(K.snapshot(track, -120).list, []);
  for (const [j, f] of track.frames.entries()) {
    const { issued } = f;
    const before = K.snapshot(track, issued - 1e-6),
      now = K.snapshot(track, issued);
    eq(before.list.length, j);
    eq(now.latest.issued, issued);
    eq(now.measures.emg, f.emg);
    eq(now.measures.motion, f.motion);
    eq(now.latest.target, []);
    near(before.air.beats, now.air.beats, 1e-5);
    near(before.air.cycles, now.air.cycles, 1e-5);
    const view = (delay) => K.snapshot(track, issued + delay, { pin: issued, method: 'network' });
    for (const delay of [0, 44.99, 45, 74.99, 75, 104.99, 105]) {
      const x = view(delay);
      const length = delay >= 105 ? 2 : delay >= 75 ? 1 : 0;
      eq(x.focus.target, f.target.slice(0, length));
      eq(x.focus.errors.network, f.errors.network.slice(0, length));
      if (delay === 45) {
        eq(x.rates, f.paths.network[0]);
        eq(x.from, issued);
      }
    }
    if (j + 2 < 16) {
      eq(f.target[1], track.frames[j + 2].target[0]);
      eq(f.history.slice(1), track.frames[j + 2].history.slice(0, 3));
    }
    if (Math.abs(f.target[0][0] - f.paths.fusion[0][0]) + 1e-4 < f.errors.fusion[0][0]) differences++;
    for (const method of M.methods)
      for (const t of [issued - 0.01, issued, issued + 45, issued + 75, issued + 105]) {
        assert.ok(K.snapshot(track, t, { method }).playable);
        checks++;
      }
  }
  const end = K.snapshot(track, 225);
  eq(end.from, 120);
  eq(end.rates, end.latest.paths.fusion[1]);
  for (const t of [-120, -105, -15, 0, 14.99, 15, 60, 119.99, 120, 194.99, 195, 225]) {
    const view = K.snapshot(track, t);
    for (const row of K.csv(view).trim().split('\n').slice(1)) {
      const x = row.split(',');
      eq(x.length, 11);
      eq(x[0], 'held');
      eq(+x[1], track.n);
      eq(+x[2], t);
      assert.ok(+x[3] <= t);
      if (x[6] !== 'forecast') assert.ok(+x[5] <= t);
      assert.ok(Number.isFinite(+x[10]));
    }
  }
}
assert.ok(differences > 80);
const track = K.group('11-13');
const current = K.snapshot(track, 15).focus;
const emp = Array(8).fill(0),
  acc = Array(4).fill(0);
const trial = K.experiment(current, emp, acc);
const opts = { pin: 15, trial, method: 'fusion' };
const frame = (t) => K.snapshot(track, t, opts);
eq(frame(14.99), K.snapshot(track, 14.99));
assert.ok(!K.csv(frame(14.99)).includes('modified'));
eq(frame(15).measures.heat, emp);
eq(frame(30).measures.heat, track.frames[9].emg);
eq(frame(59.99).rates, K.snapshot(track, 59.99).rates);
eq(frame(60).rates, trial.paths.fusion[0]);
eq(frame(90).rates, trial.paths.fusion[1]);
eq(frame(120).rates, K.snapshot(track, 120).rates);
eq(frame(120).focus.paths, current.paths);
eq(frame(120).focus.errors.network, track.frames[8].errors.network);
assert.ok(K.csv(frame(120)).includes('modified_forecast'));
assert.ok(K.csv(K.snapshot(track, 120, { trial })).includes('modified_forecast'));
for (const t of [0, 15, 30, 60, 75, 90, 105, 120]) {
  near(frame(t - 1e-6).air.beats, frame(t).air.beats, 1e-5);
}
assert.throws(() => K.snapshot(K.group('1-3'), 15, { trial }));
assert.throws(() => K.snapshot(track, -121));
assert.throws(() => K.snapshot(track, 226));
assert.throws(() => K.snapshot(track, 15, { method: 'constructor' }));
assert.throws(() => K.group('__proto__'));
// Neither poisoning future measurements nor changing display labels
// can affect a forecast already on screen.
const perturbed = structuredClone(track);
for (const x of perturbed.frames) {
  if (x.issued > 15) {
    x.history.flatMap((r) => r.fill(1e9));
    x.emg.fill(-3);
    x.motion.fill(3);
    for (const path of Object.values(x.paths)) path.forEach((r) => r.fill(1e9));
  }
  for (let i = 0; i < 2; i++) {
    if (x.issued + 75 + 30 * i > 15) {
      x.target[i].fill(1e9);
      for (const path of Object.values(x.errors)) path[i].fill(1e9);
    }
  }
}
eq(K.snapshot(perturbed, 15), K.snapshot(track, 15));
eq(
  M.issue(current.history, current),
  M.issue(current.history, { ...current, issued: 80, after: 3, task: 5, person: 9, target: null }),
);
const h = current.history;
const level = M.issue(h);
eq(Object.keys(level.scores), ['reference']);
eq(Object.keys(level.paths), ['mean', 'last', 'history']);
eq(M.issue(h, { emg: emp }).paths.motion, undefined);
eq(M.issue(h, { motion: acc }).paths.network, undefined);
eq(M.issue(h, { emg: emp, motion: acc }).paths.history, level.paths.history);
eq(
  M.issue(h, current).scores,
  M.issue(h, { emg: current.emg.map((x) => -x), motion: current.motion.map((x) => -x) }).scores,
);
const output = M.issue(h, { emg: emp, motion: acc });
assert.ok(Object.isFrozen(output.paths.network[1]));
emp[0] = 3;
acc[0] = 3;
eq(output.emg[0], 0);
eq(output.motion[0], 0);
eq(trial.motion[0], 0);
for (const invalid of [
  [],
  [, 1, 1, 1, 1, 1, 1, 1],
  Array(8).fill(Infinity),
  Array(8).fill(3.01),
  Array(8).fill('1'),
]) {
  assert.throws(() => M.issue(h, { emg: invalid }));
}
assert.throws(() => M.issue(h.slice(1)));
assert.throws(() => M.issue([...h.slice(0, 3), [, 2, 3, 4, 5]]));
assert.throws(() => M.issue(h.map((row) => row.map(() => Number.MAX_VALUE))));
const local = R.local(11, 13),
  sensor = R.sense(local, { emg: Array(8).fill(2), motion: Array(4).fill(1) });
const first = R.advance(sensor, [120, 130]);
const finished = R.finish(first, local.state.first.lag.slice(2));
eq(K.snapshot(K.from(local), 14.99), K.snapshot(K.from(finished), 14.99));
const x = K.snapshot(K.from(local), 15);
eq(x.method, 'history');
const finishedTrack = K.from(finished);
eq(K.snapshot(finishedTrack, 15).latest.emg, Array(8).fill(1));
eq(K.snapshot(finishedTrack, 15).latest.motion, Array(4).fill(0));
eq(K.snapshot(finishedTrack, 89.99).focus.target, []);
eq(K.snapshot(finishedTrack, 90).focus.target.length, 1);
eq(K.snapshot(finishedTrack, 120).focus.target.length, 2);
assert.ok(K.csv(K.snapshot(finishedTrack, 120)).includes('absolute_error'));
assert.ok(!K.csv(K.snapshot(finishedTrack, 120)).includes('participant_mae'));
eq(JSON.parse(M.save()), D.fit);
console.log(checks, 'timed forecasts checked with late outcomes and independent local edits');
// Switch to the latest complete measured half-minute without seeing
// unreleased targets. The baseline forecast remains independent.
for (const key of R.groups) {
  const run = K.group(key);
  const seen = (t) => K.snapshot(run, t, { measured: true });
  eq(seen(-120).rates, run.frames[0].history[3]);
  eq(seen(-30.01).rates, run.frames[4].history[3]);
  for (const f of run.frames)
    for (let i = 0; i < 2; i++) {
      const end = f.issued + 75 + i * 30;
      const a = seen(end - 1e-5),
        b = seen(end);
      eq(b.rates, f.target[i]);
      eq(b.rule, 'recorded');
      eq(b.from, end);
      assert.ok(a.from < end && b.playable);
      near(a.air.beats, b.air.beats, 1e-4);
      near(a.air.cycles, b.air.cycles, 1e-4);
      eq(b.focus, K.snapshot(run, end).focus);
    }
}
eq(K.snapshot(perturbed, 15, { measured: true }), K.snapshot(track, 15, { measured: true }));
eq(K.snapshot(track, 60, { measured: true, trial }).rates, K.snapshot(track, 60, { measured: true }).rates);
eq(
  K.snapshot(track, 15, { measured: true, trial }).measures,
  K.snapshot(track, 15, { measured: true }).measures,
);

const request = S.EffortTask.request;
const rolling = { tab: 'clock', rolling: 'timeline', seconds: 45 };
for (const line of [
  '운동 중 산소 섭취량을 15초마다 예측해 줘',
  '운동 연속 예측',
  'rolling exercise forecast',
  'forecast oxygen every 15 seconds',
  '운동 전환 연속 예측',
])
  eq(request(line), rolling);
eq(request('운동 전환 연속 예측 걷기 1.2m/s에서 달리기 2.2m/s로'), { ...rolling, before: 11, after: 13 });
eq(request('운동 중 심박수를 15초마다 예측해줘'), { ...rolling, layer: 'chest', metric: 4 });
eq(request('호흡 15초마다 예측'), { ...rolling, layer: 'meter', metric: 3 });
eq(request('운동 전환 감지'), { tab: 'clock', rolling: 'alerts', layer: 'sensors', seconds: 15 });
eq(request('운동 전환 연속 예측 걷기 1.2에서 달리기 2.2로 8분'), { invalid: true });
for (const line of [
  '연속 예측',
  '15초마다 예측',
  '식후 걷기 운동 중 혈당 15초마다 예측',
  '5분 뒤 실내 자전거 3분',
])
  eq(request(line), null);
// The four sections work for both languages and include no hidden truth.
for (const part of ['effort_plot', 'rolling_plot']) require(root + part + '.js');
const L = S.RollingPlot;
for (const language of [0, 1]) {
  const t = (a, b) => [a, b][language];
  const c = {
    units: ['mL/min', 'mL/min', 'L/min', '/min', 'bpm'],
    names: ['oxygen', 'carbon', 'air', 'rate', 'pulse'],
    symbols: ['O2', 'CO2', 'VE', 'RR', 'HR'],
    digits: [0, 0, 1, 1, 1],
  };
  const valid = (text) => assert.doesNotMatch(text, /undefined|NaN|Infinity|object Object|\bnull\b/);
  for (const seconds of [-120, -105, -15, 0, 15, 89.99, 90, 120, 225]) {
    const v = frame(seconds);
    for (const j of [0, 1, 2, 3, 4]) {
      valid(L.plot(t, c, v, j));
      valid(L.summary(t, c, v, j));
      if (seconds < 90 && seconds >= 15) eq((L.summary(t, c, v, j).match(/<td>—<\/td>/g) || []).length, 4);
    }
    near(L.elapsed(v, L.x(v, Math.round(seconds))), Math.round(seconds));
    eq(L.elapsed(v, 4), null);
  }
  for (const grid of ['base', 'shifted']) {
    for (let j = 0; j < 5; j++) valid(L.results(t, c, j, grid));
    for (const key of ['fusion', 'emg', 'motion']) {
      for (const cut of [0.5, 0.1]) valid(L.alerts(t, grid, key, cut));
    }
  }
  const clean = K.snapshot(track, 15);
  const dirty = K.snapshot(perturbed, 15);
  eq(L.plot(t, c, dirty, 0), L.plot(t, c, clean, 0));
  eq(L.summary(t, c, dirty, 0), L.summary(t, c, clean, 0));
}

for (const phrase of [
  '5초 센서로 운동 전환 감지',
  '운동 5초 근전도로 변화 감지',
  '5초마다 운동 변화 감지해줘',
  'five second switch detection',
]) {
  eq(request(phrase), { tab: 'clock', rolling: 'onset', layer: 'emg', seconds: 15, site: 6 });
}
eq(request('내 운동 센서 CSV 열기'), {
  tab: 'clock',
  rolling: 'onset',
  layer: 'sensors',
  seconds: 15,
  onsetFile: true,
});
eq(request('운동 전환 감지 신경망'), {
  tab: 'clock',
  rolling: 'onset',
  layer: 'sensors',
  seconds: 30,
  onsetModel: 'network',
  recorder: 3,
});
for (const text of [
  '운동 중 5초 센서 비교 후 초코파이를 먹었다',
  'walk five seconds',
  '오늘 5초마다 심박수가 바뀐 것 같아',
  '센서 csv 내용을 보내줘',
])
  eq(request(text), null);
