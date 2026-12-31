'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const base = path.join(__dirname, '../src/human_worldmodel/studio3d/assets');
require(path.join(base, 'hwm_effort_data.js'));
require(path.join(base, 'hwm_effort_response.js'));
const { EffortResponse: M, EffortData: D } = globalThis.HWMStudio;
const saved = M.save();
assert.deepEqual(JSON.parse(saved), D.fit);
const copy = (a) => JSON.parse(JSON.stringify(a));
let checks = 0;
for (const g of Object.values(D.replay)) {
  const { before, after } = g;
  const fresh = copy(g.history);
  const state = M.issue(fresh, before, after);
  fresh[0][0] = 0;
  assert.deepEqual(state.history, g.history);
  assert.equal(state.revised, null);
  assert.equal(state.outcome, null);
  assert(Object.isFrozen(state.first.ridge[0]));
  const seen = g.observed.slice(0, 2);
  const x = M.advance(state, seen);
  const known = M.advance(
    state,
    seen.map((row) => row[4]),
  );
  assert.equal(known.revised.joint, undefined);
  assert.deepEqual(known.revised.pulse, x.revised.pulse);
  assert.equal(x.first, state.first);
  assert.deepEqual(x.revised.keep, x.first.ridge.slice(2));
  assert.throws(() => M.advance(x, seen));
  assert.throws(() => M.advance(state, g.observed));
  assert.throws(() => M.reveal(x, g.observed));
  const z = M.reveal(x, g.observed.slice(2));
  assert.equal(z.revised, x.revised);
  assert.deepEqual(z.outcome, g.observed);
  assert.equal(x.outcome, null);
  assert.throws(() => M.reveal(z, g.observed.slice(2)));
  assert.throws(() => M.advance(z, seen));
  for (const p of [state.first, x.revised]) {
    for (const rows of Object.values(p)) {
      assert(rows.flat().every((x) => x >= 1 && Number.isFinite(x)));
    }
  }
  assert.deepEqual(M.issue(state.history, before, before).first.ridge, state.first.masked);
  assert.equal(M.save(), saved);
  checks++;
}
assert.equal(checks, 10);
const h = D.replay['19-20'].history;
for (const k of [0, 10, 22, 23, '19', NaN, [], null]) assert.throws(() => M.issue(h, 19, k));
assert.throws(() => M.issue(h, 19, 18));
for (const input of [[...h, h[0]], h.slice(1), [], {}, [...h.slice(0, 3), Array(5)]]) {
  assert.throws(() => M.issue(input, 19, 20));
}
for (const value of [0, -1, Infinity, NaN, undefined, '1', {}]) {
  const x = copy(h);
  x[1][0] = value;
  assert.throws(() => M.issue(x, 19, 20));
}
const low = Array.from({ length: 4 }, () => [2, 2, 2, 2, 2]);
const a = M.issue(low, 14, 11);
assert(a.flags.instant > 0);
assert(a.first.instant.flat().every((v) => v >= 1));
console.log('Effort response ·', checks, 'public protocols, no local input in weights');
