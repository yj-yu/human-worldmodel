'use strict';
const assert = require('node:assert/strict');
for (const name of 'food_data foods dynamics prompt rollout_data cue rollout rollout_world session sensor_gru composition_data composition composition_world issued_forecast dose_data dose_world condition_data condition pulse_width_data pulse_width condition_world'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const {
  Dynamics: D,
  Foods: F,
  DoseWorld: Q,
  Rollout: R,
  WorldRollout: L,
  Condition: M,
  ConditionWorld: W,
  ConditionData: A,
} = globalThis.HWMStudio;
const e = D.makeEvent;
const inputs = [
  e('meal'),
  e('walk', 30, { duration: 15 }),
  e('meal', 45, F.meal([F.entry('pie', 1, 'box')])),
  e('run', 80, { duration: 10 }),
  e('water', 110),
  e('void', 125),
];
const run = D.plan({}, inputs, 360, 480);
const at = 45,
  ctx = Q.prepare(run, 2);
const close = (a, b, t = 1e-9) => assert.ok(Math.abs(a - b) < t, [a, b].join(' vs '));
const same = (a, b, t = 1e-9) => {
  assert.equal(a.length, b.length);
  a.forEach((v, i) => close(v, b[i], t));
};
assert.deepEqual(W.request('예측 범위 초코파이 한상자'), {
  dose: true,
  condition: true,
  text: '초코파이 한상자',
  source: '예측 범위 초코파이 한상자',
});
assert.equal(W.request('Forecast intervals, rice').text, 'rice');
assert.equal(W.request('forecast rangefinder'), null);
assert.equal(W.request('예측 범위만'), null);
assert.equal(W.request('경로 갱신 ' + 'x'.repeat(2600)), null);
const first = [],
  checks = [];
const basis = Array.from({ length: 96 }, (_, i) =>
  Array.from({ length: 48 }, (_, k) => (i >> 1 === k ? (i % 2 ? 1 : -1) * Math.sqrt(48) : 0)),
);
for (const policy of ['index', 'recorded']) {
  const base = W.start(run, at, policy);
  const all = W.arrive(run, at, 6);
  const later = W.update(base, all, 'both', 81);
  if (policy === 'recorded') {
    assert.deepEqual(base.first, L.fromRun(run, at).values);
    assert.deepEqual(later.rerun, L.fromRun(run, at + 30).values.slice(0, 18));
  } else {
    const hidden = W.start(D.plan({}, inputs.slice(0, 3), 360, 480), at, policy);
    assert.deepEqual(base, hidden);
    assert.deepEqual(R.encode(base.clock, base.future[0]).slice(6), [0, 0, 0, 0, 0, 0, 1, 1, 0, 0]);
    for (const cell of base.future.slice(1))
      assert.ok(
        R.encode(3, cell)
          .slice(2)
          .every((v) => v === 0),
      );
  }
  first.push(base.first);
  const cov = later.covariance;
  const start = W.update(base, [], 'glucose', 81);
  assert.deepEqual(start.updated, start.prior);
  assert.deepEqual(start.rerun, base.first);
  assert.equal(start.used, 0);
  assert.equal(W.design(start), 'prior');
  assert.equal(later.used, 12);
  assert.equal(W.design(later), 'both');
  for (const mode of W.masks) {
    for (let n = 0; n <= 6; n++) {
      const xs = W.arrive(run, at, n);
      assert.deepEqual(xs, all.slice(0, n));
      const x = W.update(base, xs, mode, 81);
      const steps = mode === 'last' ? Math.min(2, 2 * n) : mode === 'both' ? 2 * n : n;
      assert.equal(x.used, steps);
      if (n === 3 && mode === 'both') assert.equal(W.design(x), 'first15');
      if (n === 5) assert.equal(W.design(x), null);
      const rows = W.csv(x, 300, false)
        .trim()
        .split('\r\n')
        .map((r) => r.split(','));
      assert.equal(rows.length, 1 + (24 - n) * 2);
      assert.equal(+rows[1][8], 5 * n + 5);
      assert.equal(+rows.at(-1)[8], 120);
      assert.equal(rows.at(-1).length, rows[0].length);
      close(+rows[1][14], x.prior.low[n][0], 1e-6);
      close(+rows.at(-1).at(-1), x.draws.at(-1).at(-1)[1], 1e-6);
      assert.ok(rows[0].includes('pointwise_p95'));
      for (let j = 0; j < 48; j++) {
        assert.ok(x.covariance[j][j] <= start.covariance[j][j] + 1e-9);
        assert.ok(x.covariance[j][j] + 1e-9 >= cov[j][j]);
        if (!W.allowed(j, n, mode)) continue;
        const value = xs[j >> 1][j % 2];
        assert.equal(x.covariance[j][j], 0);
        for (const draw of x.draws) close(value, draw[j >> 1][j % 2]);
      }
    }
  }
  const one = all.map((r) => r.slice());
  one[5][0] += 13;
  const edit = W.update(base, one, 'both', 81);
  assert.equal(W.design(edit, true), null);
  assert.notDeepEqual(edit.updated.mean[11], later.updated.mean[11]);
  assert.deepEqual(edit.covariance, cov);
  assert.deepEqual(W.update(base, one, 'pulse', 81), W.update(base, all, 'pulse', 81));
  const random = W.update(base, all, 'both', 82);
  assert.deepEqual(random.updated, later.updated);
  assert.notDeepEqual(random.draws, later.draws);
  assert.deepEqual(later, W.update(base, all, 'both', 81));
  // Quadrature innovations have mean zero and covariance I exactly.
  // Each conditioned path together must reproduce every cross-channel covariance.
  for (const early of [
    all,
    all.map(([g, p], i) => [i % 2 ? null : g, i > 2 ? p : null]),
    all.map(() => [null, null]),
  ]) {
    const x = M.forecast(policy, base.first, early, basis);
    const means = x.updated.mean.flat();
    const centered = x.draws.map((v) => v.flat().map((y, i) => (y - means[i]) / A.scale[i % 2]));
    for (let i = 0; i < 48; i++) {
      close(centered.reduce((a, r) => a + r[i], 0) / 96, 0);
      for (let j = 0; j < 48; j++) close(centered.reduce((a, r) => a + r[i] * r[j], 0) / 96, x.covariance[i][j]);
    }
    checks.push({ policy, early, first: base.first, mean: means, low: x.updated.low.flat(), cov: x.covariance });
  }
}
assert.notDeepEqual(first[0], first[1]);
for (const n of [1, 4, 6]) {
  const cutoff = at + n * 5;
  const noPeek = { ...run, data: {} };
  for (const k of ['glucose', 'hr']) {
    noPeek.data[k] = new Proxy(run.data[k], {
      get: (target, k) => {
        assert.ok(+k < cutoff, 'future data');
        return target[k];
      },
    });
  }
  const checked = W.update(W.start(noPeek, at, 'index'), W.arrive(noPeek, at, n), 'both', 17);
  assert.deepEqual(checked, W.update(W.start(run, at, 'index'), W.arrive(run, at, n), 'both', 17));
}
const other = ctx.plan(50);
assert.notDeepEqual(W.start(other, at, 'index').first, first[0]);
assert.deepEqual(
  other.events.filter((v) => v.at !== 45),
  run.events.filter((v) => v.at !== 45),
);
assert.throws(() => M.noise(-1), /seed/);
assert.throws(() => M.forecast('bad', first[0], []), /policy/);
assert.throws(() => W.arrive(run, at, 7), /time/);
assert.throws(() => W.start(run, 5, 'index'), /meal/);
const origin = W.start(run, at, 'index');
assert.throws(() => W.update(origin, [[5, Infinity]], 'both', 1), /reading/);
assert.throws(() => W.update(origin, [[2, 80]], 'wrong', 1), /mask/);
assert.throws(() => W.update(origin, Array(7).fill([10, 12]), 'both', 1), /window/);
assert.throws(() => W.update(origin, [[0, 60]], 'both', 1), /reading/);
assert.equal(W.update(origin, [[2, 80]], 'both', 1).out, true);
const late = D.plan({}, [e('meal', 1380)], 1440, 480);
const end = W.update(W.start(late, 1380, 'index'), [], 'both', 4);
assert.equal(end.limit, 12);
assert.equal(W.csv(end, 60, false).trim().split('\r\n').length, 25);
if (process.argv.includes('--return')) process.stdout.write(JSON.stringify(checks));

const pinned = W.update(origin, W.arrive(run, at, 4), 'both', 3);
const pair = W.pair(ctx, 300, 0, [], pinned, true, 65, 1);
assert.equal(pair.tick, at + 65);
assert.equal(pair.key, 'hr');
assert.equal(pair.range.cutoff, at + 20);
assert.ok(Object.isFrozen(pair.range) && Object.isFrozen(pair.range.mean[2]));
for (const k of ['low', 'mean', 'high']) assert.deepEqual(pair.range[k], pinned.updated[k].slice(4));
for (const k of ['early', 'first', 'draws', 'rerun', 'history', 'arrivals', 'covariance'])
  assert.equal(Object.hasOwn(pair.range, k), false);
assert.throws(() => W.pair(ctx, 300, 0, [], pinned, true, 20, 0), /target/);
assert.throws(() => W.pair(ctx, 300, 0, [], pinned, true, 35, 2), /target/);

const P = globalThis.HWMStudio.PulseWidth;
const extraTests = [];
for (const policy of ['index', 'recorded']) {
  const base = W.start(run, at, policy),
    six = W.arrive(run, at, 6);
  const full = W.update(base, six, 'both', 101);
  const scale = P.compare(base, full);
  close(scale.center, full.updated.mean[11][1]);
  assert.equal(scale.original.factor, 1);
  close(scale.original.low, full.updated.low[11][1]);
  assert.ok(scale.pulse.high > scale.center);
  assert.equal(P.compare(base, W.update(base, six, 'last', 101)), null);
  for (const mode of ['extra_pair', 'extra_pulse']) {
    const hidden = { n: run.n, data: {} };
    const allowed = (k) =>
      new Proxy(run.data[k], {
        get: (target, i) => {
          assert.ok(+i >= at + 40 && +i < at + 45, 'skipped time bin');
          assert.ok(k === 'hr' || mode === 'extra_pair', 'hidden glucose');
          return target[i];
        },
      });
    hidden.data.glucose = allowed('glucose');
    hidden.data.hr = allowed('hr');
    const q = P.query(hidden, at, mode);
    const update = W.update(base, six, mode, 101, q);
    assert.equal(update.used, mode === 'extra_pulse' ? 13 : 14);
    assert.equal(W.design(update), mode);
    assert.equal(update.n, 9);
    assert.deepEqual(update.early.slice(6, 8), [
      [null, null],
      [null, null],
    ]);
    assert.equal(P.compare(base, update), null);
    for (const draw of update.draws) close(draw[8][1], q[1]);
    assert.deepEqual(W.receipt(update, false).mean, update.updated.mean.slice(9));
    const csv = W.csv(update, 300, false).trim().split('\r\n');
    assert.equal(csv.length, 31);
    assert.equal(csv[1].split(',')[8], '50');
    assert.equal(csv[1].split(',')[3], '45');
    assert.equal(csv[1].split(',')[4], mode);
    extraTests.push({
      policy,
      mode,
      history: base.history.at(-1),
      early: six,
      extra: q,
      first: base.first,
      scale,
      center: update.updated.mean,
      low: update.updated.low,
    });
  }
}
assert.throws(() => W.update(origin, W.arrive(run, at, 6), 'extra_pair', 1, [null, 81]), /extra/);
assert.throws(() => W.update(origin, W.arrive(run, at, 6), 'extra_pulse', 1, [123, 81]), /extra/);
assert.throws(() => W.update(origin, W.arrive(run, at, 5), 'extra_pulse', 1, [null, 81]), /extra/);
assert.throws(() => M.forecast('index', origin.first, Array(9).fill([100, 70])), /skipped/);
if (process.argv.includes('--extra')) process.stdout.write(JSON.stringify(extraTests));
