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
  'sensor_gru',
  'composition_data',
  'composition',
  'composition_world',
  'issued_forecast',
])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const {
  Dynamics: D,
  WorldRollout: L,
  Composition: C,
  CompositionWorld: W,
  IssuedForecast: F,
} = globalThis.HWMStudio;
const e = D.makeEvent;
const at = 45,
  start = 1380;
const history = [e('meal', 5), e('walk', 27, { duration: 11 })];
const plan = (events) => D.plan({}, [...history, ...events], 360, start);
const before = plan([e('walk', 80, { duration: 15 })]);
const change = [
  e('meal', 47, { amount: 300, duration: 20, fat: 84, protein: 24 }),
  e('water', 84),
  e('walk', 97, { duration: 21 }),
  e('void', 127),
];
const after = plan(change);
const f = L.compare(before, at, { changed: after });
const first = F.transfer(f);
assert.deepEqual(F.request('학습 예측 재생 초코파이 한상자'), {
  issued: true,
  text: '초코파이 한상자',
  source: '학습 예측 재생 초코파이 한상자',
});
assert.equal(F.request('예측 재생하기 위한 활동'), null);
assert.equal(F.request('한 시간 뒤 예측 재생'), null);
assert.equal(F.request('Play the forecast: walk for 20 min').text, 'walk for 20 min');
assert.equal(F.request('forecast replay').text, '');
assert.equal(first.at, 45);
assert.equal(first.clock, 1425);
assert.deepEqual(first.ignored, ['water', 'void']);
assert.deepEqual(first.caps, ['carb', 'fat']);
assert.equal(first.excess[0].grams, 300);
assert.equal(first.excess[0].limit, 150);
assert.equal(first.held, 75);
assert.deepEqual(first.paths, [f.a, f.b]);
assert.throws(() => F.transfer({ ...f, policy: 'H' }), /plan/);
assert.throws(() => F.issue({ ...f, a: f.a.slice(1) }), /horizon/);
assert.throws(() => F.issue({ ...f, b: f.b.map(() => [0, Infinity]) }), /pair/);
assert.throws(() => F.issue(f, '__proto__'), /fit/);
assert.throws(() => F.issue({ ...f, at: 1436 }), /time/);
assert.throws(() => F.issue({ ...f, held: -5 }), /held/);
assert.throws(() => {
  first.paths[0][0][1] = 0;
}, TypeError);
assert.throws(() => {
  first.excess[0].grams = 120;
}, TypeError);
const fixed = JSON.stringify(first);
f.a[3][0] = 1000;
f.log.future[0].carb = 300;
assert.equal(JSON.stringify(first), fixed);
assert.equal(F.latest(first, 75), 75);
assert.equal(F.latest(first, 79), 75);
assert.equal(F.end(first, 96), 95);
assert.equal(F.sample(first, at), null);
assert.equal(F.sample(first, at + 3), null);
assert.equal(F.sample(first, 166), null);
const rev = F.revise(first, after, before, 75);
assert.equal(rev.clock, 15);
assert.deepEqual(rev.paths, [L.fromRun(before, 75).values, L.fromRun(after, 75).values]);
const updated = F.rows(first, after, before, rev);
assert.equal(updated.length, 24);
assert.equal(updated[5].update, null);
assert.deepEqual(updated[6].update, F.sample(rev, 80));
assert.notDeepEqual(updated[9].issued, updated[9].update);
assert.equal(JSON.stringify(first), fixed);
assert.deepEqual(updated[5].body[1], L.fromRun(after, 75).history.at(-1));
assert.deepEqual(updated[5].body[0], L.fromRun(before, 75).history.at(-1));
for (const m of [0, 44, 45, 46, 74, 165, 170, NaN]) assert.throws(() => F.revise(first, after, before, m), /time/);
assert.throws(() => F.rows(first, before, after, { ...rev, clock: 300 }), /update/);
assert.throws(() => F.rows(first, before, { ...after, start: 0 }), /clock/);
// Pretend the yet unseen sensor data and the unannounced plan have changed.
// The first update ends at minute 75 exclusive, on elapsed five-minute bins.
const future = plan([...change, e('meal', 165, { amount: 300 })]);
for (const k of F.keys) future.data[k].fill(190, 75);
assert.deepEqual(F.revise(first, future, before, 75), rev);
assert.deepEqual(F.body(future, 75), F.body(after, 75));
assert.notDeepEqual(F.body(future, 80), F.body(after, 80));
assert.notDeepEqual(F.revise(first, future, before, 80), F.revise(first, after, before, 80));
const amended = F.revise(first, plan([...change, e('meal', 140)]), before, 75);
assert.deepEqual(F.sample(rev, 140), F.sample(amended, 140));
assert.notDeepEqual(F.sample(rev, 145), F.sample(amended, 145));
assert.equal(F.rows(first, after, { ...before, n: 78 }).length, 6);
const last = F.issue({ ...f, at: 1434, clock: 1374 });
assert.equal(F.end(last, 1440), 1439);
assert.equal(F.rows(last, D.plan({}, [], 1440, start), D.plan({}, [], 1440, start)).length, 1);
// External data is not attached, not written to CSV and cannot be
// extended with a fabricated history from a simulated body.
const readings = Array.from({ length: 24 }, () => [127.12345, 103.54321]);
const p = L.compare(before, at, { changed: after, readings });
const imported = F.transfer(p);
assert.equal(imported.origin, 'csv');
assert.equal(imported.held, 0);
assert.throws(() => F.revise(imported, after, before, 55), /private/);
assert.throws(() => F.rows(imported, after, before, rev), /update/);
const local = F.transfer({ ...p, delta: p.b });
assert.equal(local.origin, 'local');
assert.equal(local.masked, true);
assert.throws(() => F.revise(local, after, before, 65), /private/);
for (const data of [local, imported, first]) {
  const csv = F.records(data, after, before);
  assert.equal(csv.trim().split('\r\n').length, 25);
  for (const k of ['state', 'log', 'prior', 'delta', 'readings', 'history', 'text']) assert(!(k in data));
  assert.doesNotMatch(csv + JSON.stringify(data), /127\.12345|103\.54321/);
}
const lines = F.records(first, after, before, rev)
  .trim()
  .split('\r\n')
  .map((s) => s.split(','));
assert.equal(lines[0].indexOf('lead_min'), 3);
assert.equal(lines[3][2], '0');
assert.equal(lines[6][lines[0].indexOf('revision_day_min')], '');
assert.equal(lines[7][lines[0].indexOf('revision_day_min')], '75');
for (const row of lines) assert.equal(row.length, lines[0].length);
const edits = W.edit(after, at, 10, 70);
for (const fit of Object.keys(C.fits)) {
  const o = L.fromRun(after, at);
  const sim = C.run(fit, o.clock, o.history, o.log.past, edits.log.future);
  assert.throws(() => F.combination(o, sim, 'D', edits), /branch/);
  const masked = F.combination({ ...o, external: true, delta: true }, sim, 'A', edits);
  assert.equal(masked.origin, 'csv');
  assert.equal(masked.masked, true);
  for (const ref of ['Z', 'M', 'A']) {
    const { preview } = W.pair(after, at, edits, ref, 5);
    const snapshot = F.combination(o, sim, ref, edits);
    assert.deepEqual(snapshot.paths, [sim.values[ref], sim.values.J]);
    assert.equal(snapshot.fit, fit);
    const next = F.revise(snapshot, preview.after, preview.before, 100);
    for (const [j, body] of [preview.before, preview.after].entries()) {
      const a = L.fromRun(body, 100);
      assert.deepEqual(next.paths[j], C.run(fit, a.clock, a.history, a.log.past, a.log.future).values.J);
    }
  }
}
