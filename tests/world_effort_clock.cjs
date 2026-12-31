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
