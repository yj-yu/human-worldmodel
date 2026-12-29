'use strict';
const assert = require('node:assert/strict');
globalThis.HWMStudio = {};
for (const key of ['expiration_data', 'expiration_model'])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + key + '.js');
const S = globalThis.HWMStudio,
  D = S.ExpirationData,
  M = S.ExpirationModel;
const all = [];
for (const [i, p] of D.profiles.entries()) {
  assert.equal(p.x.length, 10);
  assert.equal(p.priorX.length, 10);
  assert.equal(p.priorY.length, 50);
  assert.equal(M.support(p).any, false);
  const cases = [p, { ...p, x: p.x.map((v, k) => v * ([1, 3].includes(k) ? 0.912 : 1.05)) }];
  for (const [index, c] of cases.entries()) {
    const outputs = {};
    for (const method of M.methods) {
      const r = M.run(c, method);
      const once = M.predict(method, { ...c, y: Array(50).fill(22) });
      assert.deepEqual(once, r.estimate);
      assert.equal(r.trace.length, 61);
      assert.equal(r.trace[0], 0);
      for (let k = 0; k <= 60; k++) {
        const t = M.sample(r.trace, k / 10);
        assert(Math.abs(t.volume - r.trace[k]) < 1e-12);
        if (k < 60) assert(Math.abs(t.flow / 10 + r.trace[k] - r.trace[k + 1]) < 1e-12);
        if (k < 10) assert.equal(t.tail, null);
        if (k > 10) assert(t.predicted && t.volume >= r.trace[k - 1]);
      }
      outputs[method] = r.estimate;
    }
    all.push({ i, index, c, outputs });
  }
}
const p = D.profiles[3];
assert.deepEqual(M.predict('memory', p, { alpha: 0 }), M.predict('history', p));
assert.deepEqual(M.predict('blend', p, { blend: 1 }), M.predict('replay', p));
assert.deepEqual(M.predict('replay', p), M.predict('replay', { ...p, x: D.profiles[0].x }));
assert(M.support({ ...p, x: D.profiles[6].x }).any);
for (const x of [[], Array(11).fill(0.4), [NaN, ...p.x.slice(1)], Array(10).fill(4)]) {
  assert.throws(() => M.predict('joint', { ...p, x }));
}
assert.throws(() => M.predict('__proto__', p));
assert.throws(() => M.train('constructor', 0.1));
assert.throws(() => M.train('history', 0));
const penalties = D.penalties.map((value) =>
  Object.fromEntries(Object.keys(D.training).map((k) => [k, M.predict(k, p, { penalty: { [k]: value } })])),
);
process.stdout.write(JSON.stringify({ all, penalties }));
