'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const S = (globalThis.HWMStudio = {});
for (const id of ['plasma', 'neuro_study_data', 'neuro_response']) {
  require(path.join(__dirname, '../src/human_worldmodel/studio3d/assets/hwm_' + id + '.js'));
}
const N = S.NeuroResponse;
const read = (k) => require('../tools/evidence/occipital_' + k + '.json');
const locked = read('lock'),
  extra = read('extra'),
  results = read('results'),
  components = read('components');
const close = (x, y, tol = 6e-9) => assert.ok(Number.isFinite(x) && Math.abs(x - y) < tol, x + ' vs ' + y);
assert.equal(N.sha256, results.modelSha256);
assert.equal(N.sha256, extra.modelSha256);
assert.equal(N.sha256, components.modelSha256);
const map = { instant: 'instant_instant', lag: 'lag_lag', amplitude: 'instant_lag', timing: 'lag_instant' };
let checks = 0,
  points = 0;
for (const clock of ['windows', 'endpoints']) {
  for (const key of ['lean', 'obesity', 't2d', 't1d', 'week0', 'week12']) {
    const visit = key.startsWith('week');
    const modes = visit ? ['ticks', 'ordinal', 'first', 'split'] : ['ticks'];
    for (const scale of visit ? ['printed', 'times10'] : ['printed']) {
      for (const a of modes) {
        const g = N.study(key, clock, scale, a),
          suffix = key + (scale === 'printed' ? '' : 'Times10');
        const published =
          key === 't1d'
            ? extra.clocks[clock]
            : visit
              ? results.clock[clock].paired[a][scale].visits[key]
              : results.clock[clock].sameStudy[key];
        assert.equal(g.input.length, N.groups[key].plasma.length);
        assert.equal(g.times.length, 12);
        assert.equal(g.observed.length, 12);
        assert.equal(g.source.observedAt.length, visit ? 13 : 12);
        if (visit) {
          assert.equal(g.observations[0].join(), { ticks: '10', ordinal: '5', first: '5', split: '5,10' }[a]);
          assert.equal(g.observations.at(-1)[0], a === 'ordinal' ? 110 : 120);
        }
        for (const model of ['zero', 'instant', 'lag', 'shift']) {
          const ref = published[model];
          const curve = key === 't1d' ? ref.prediction : locked.clocks[clock][model][suffix];
          for (const [i, y] of g.rows[model].curve.entries()) {
            close(y, curve[i], key === 't1d' ? 6e-9 : 8e-11);
            points++;
          }
          for (const k of ['mae', 'bias', 'early', 'late']) {
            close(g.rows[model][k], ref[k]);
            checks++;
          }
        }
        if (a === 'ticks') {
          const ref = components.clock[clock][suffix];
          for (const [model, name] of Object.entries(map)) {
            for (const k of ['mae', 'bias', 'early', 'late']) {
              close(g.rows[model][k], ref[name][k]);
              checks++;
            }
          }
        }
      }
    }
  }
}
assert.equal(points, 1920);
assert.equal(checks, 896);
// Piecewise-linear time interpolation, delayed queries before and after
// the first knot and exact integral for a unit ramp, g=1, τ=2.
const x = new Int32Array([0, 3, 5]),
  q = [0, 0.25, 2.5, 4, 5];
const ramp = N.run(x, [2, 5, 7], q, 'lag', { minutes: 2, gain: 1 });
const delayed = N.run(x, [2, 5, 7], q, 'shift', { minutes: 0.375, gain: 2 });
for (const [j, t] of q.entries()) {
  const sol = (u) => u - 2 + 2 * Math.exp(-u / 2);
  const area = (u) => (u * u) / 2 - 2 * sol(u);
  const f = (u) => Math.max(0, u - 0.375);
  close(ramp.end[j], sol(t), 1e-12);
  close(delayed.end[j], 2 * f(t), 1e-12);
  if (!j) continue;
  const h = q[j - 1];
  close(ramp.average[j], (area(t) - area(h)) / (t - h), 1e-12);
  close(delayed.average[j], (f(t) ** 2 - f(h) ** 2) / (t - h), 1e-12);
}
for (const [times, glucose, out] of [
  [[0, 2], [0, 1], [3]],
  [[0, 2], [0, NaN], [2]],
  [[1, 2], [5, 4], [1]],
  [[0, 0], [0, 1], [0]],
  [
    [0, 2],
    [5, 6],
    [0, 0],
  ],
]) {
  assert.throws(() => N.run(times, glucose, out, 'lag', N.params('lag', 'windows')), RangeError);
}
const original = Object.freeze([90, 110, 147, 135, 96, 74, 62]);
const day = N.day(original);
const withFuture = N.day([...original, 400, 400, 400]);
const offset = N.day(original.map((x) => x + 13));
assert.deepEqual(day.lag, withFuture.lag.slice(0, day.lag.length));
assert.ok(day.lag.every((n, i) => Math.abs(n - offset.lag[i]) < 1e-12));
assert.equal(day.instant[0], 0);
assert.equal(day.lag[0], 0);
close(day.plasma[1], 110 / 18.0156);
assert.equal(N.day([100]).lag[0], 0);
assert.deepEqual(N.day([104, 104, 104, 104]).lag, [0, 0, 0, 0]);
assert.ok(N.day([100, 90, 70]).lag.at(-1) < 0);
assert.equal(N.study('week0').factor, 1);
assert.equal(N.study('week0').align, 'ticks');
assert.equal(N.study('lean', 'windows', 'times10').factor, 1);
assert.throws(() => N.study('week0', 'bad'), RangeError);
assert.throws(() => N.params('lag', 'toString'), RangeError);
assert.throws(() => N.study('missing'), RangeError);
console.log(
  points,
  'model points and',
  checks,
  'metrics matched the locked and independent Python calculations',
);
