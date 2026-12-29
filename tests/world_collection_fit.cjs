'use strict';
const assert = require('node:assert/strict');
for (const name of ['collection_data', 'collection_fit'])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { CollectionData: D, CollectionFit: C } = globalThis.HWMStudio;
const near = (a, b, eps = 1e-7) => assert(Math.abs(a - b) <= eps, a + ' / ' + b);
const example = { first: 35, elapsed: 90, wait: 60 },
  snapshot = JSON.stringify(D);
assert.deepEqual(Object.keys(D.moments), ['F', 'G', 'H', 'I']);
assert.equal(D.test.n, 1134);
assert.equal(D.calibration.n, 890);
for (const [key, count] of Object.entries(D.counts)) {
  const model = C.fit('FGH', key);
  assert.equal(model.n, 3125);
  assert.equal(model.beta.length, count + 1);
  for (const [i, b] of model.beta.entries()) near(b, D.models[key][i], 1e-8);
  for (const waves of ['F', 'G', 'H', 'FG', 'FH', 'GH', 'FGH']) {
    for (const alpha of [0.0001, 0.01, 1, 10]) {
      const fit = C.fit(waves, key, alpha);
      assert.equal(
        fit.n,
        Array.from(waves).reduce((n, k) => n + D.moments[k][0][0], 0),
      );
      assert.ok(fit.train > 0 && fit.check > 0);
      assert.ok(fit.beta.every(Number.isFinite));
    }
  }
  for (const wait of [1, 5, 10, 27.5, 40, 120, 480]) {
    const entry = { ...example, wait };
    near(C.estimate(model, entry), C.predict(entry)[key]);
    const p = C.predict(entry),
      [l, h] = C.interval(key, p[key]);
    near(l, Math.max(0, p[key] - D.radii[key]));
    near(h, p[key] + D.radii[key]);
    assert.equal(C.interval('q_' + key, p['q_' + key]), null);
  }
}
const fit = C.fit();
near(fit.train, 89.1824465);
near(fit.check, 84.93592842);
const pred = C.predict(example);
near(pred.history, 100.88452, 1e-6);
near(pred.q_history, 65.89636, 1e-5);
near(pred.carry, (35 * 60) / 90);
near(pred.baseline, 48);
near(C.predict({ ...example, elapsed: 5 }).bounded, 180);
near(C.predict({ ...example, elapsed: 360 }).bounded, 12);
for (const k of ['wait', 'volume', 'q_volume', 'q_wait', 'median', 'baseline'])
  near(pred[k], C.predict({ ...example, elapsed: 20 })[k]);
for (const k of ['first', 'elapsed', 'wait'])
  for (const x of [null, undefined, NaN, 0, Infinity, -43])
    assert.throws(() => C.predict({ ...example, [k]: x }), RangeError);
for (const w of ['I', 'P', 'FPI', '', null, 'GF', 'FF']) assert.throws(() => C.fit(w), RangeError);
for (const x of [0, -1, NaN, '1', Infinity, 10.1]) assert.throws(() => C.fit('FGH', 'wait', x), RangeError);
assert.equal(JSON.stringify(D), snapshot);
