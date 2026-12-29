'use strict';
const assert = require('node:assert/strict');
for (const name of 'breath_data lung_model beat_rows beat_fit'.split(' '))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { BeatRows: R, BeatFit: F } = globalThis.HWMStudio;
const within = (a, b, e = 1e-8) => assert.ok(Math.abs(a - b) < e, a + ' vs ' + b);
const input = R.synthetic();
assert.deepEqual(input, R.synthetic());
const csv = R.example(input);
assert.deepEqual(R.parse('\ufeff' + csv, 250), input);
for (const rate of [0, 1, 333.5, 5001, NaN]) assert.throws(() => R.parse(csv, rate), /beat-rate/);
for (const text of [
  '',
  'name,beat\n3,0\n',
  'resp,beat\n,2\n',
  'resp,beat\n0.5,1,x\n',
  'resp,beat\ntext,1',
  'resp,beat\nInfinity,0',
  'resp,beat\n1e999,1',
  'resp,beat\n9.44,\n',
  'resp,beat\n1,0\n\n1,0',
])
  assert.throws(() => R.parse(text, 250), RangeError);
assert.throws(() => R.parse('resp,beat\n' + '2,0\n'.repeat(1201), 4), /beat-length/);
assert.throws(() => R.parse('resp,beat\n' + '1,1\n'.repeat(3001), 250), /beat-beats/);
assert.throws(() => R.rows({ ...input, beats: [0, 3, 3] }), /beat-beats/);
assert.ok(Number.isNaN(R.parse('resp,beat\n,1\n', 250).resp[0]));
assert.deepEqual(R.parse('resp,beat\n+3e-1,0\r\n-.2,1', 250).beats, [1]);
const block = R.rows(input);
const fit = F.fit(block, true);
assert.equal(fit.n, block.train.rows.length);
assert.equal(fit.synthetic, true);
assert.deepEqual(F.validate(JSON.parse(JSON.stringify(fit))), fit);
assert.equal(F.penalty, 0.1);
assert.equal(fit.history.center.length, 8);
assert.equal(fit.matched.slopes.length, 4);
assert.equal(fit.fresh.slopes.length, 8);
for (const invalid of [
  {},
  [],
  null,
  { ...fit, penalty: 1 },
  { ...fit, n: 30 },
  { ...fit, rate: NaN },
  { ...fit, scheme: 'untrusted' },
  { ...fit, fresh: { ...fit.fresh, scale: Array(8).fill(0) } },
  { ...fit, history: { ...fit.history, slopes: ['?'] } },
  { ...fit, matched: { ...fit.matched, intercept: Infinity } },
])
  assert.throws(() => F.validate(invalid), /beat-model/);
assert.deepEqual(F.validate({ ...fit, untrusted: 'hello' }), fit);
assert.throws(() => F.fit({ train: { rows: [] } }), /beat-train/);
assert.throws(() => F.score(fit, { rate: 250, test: { rows: [] } }), /beat-test/);
assert.throws(() => F.score(fit, { ...block, rate: 333 }), /beat-mismatch/);
const score = F.score(fit, block);
assert.ok(score.observed.length > 120);
assert.ok(score.mae.fresh < score.mae.history);
assert.equal(score.regular, score.observed.length);
assert.deepEqual(score.mae, score.restricted);
const shifted = R.synthetic({ lag: 2 });
assert.deepEqual(shifted.beats, input.beats);
const shiftedRows = R.rows(shifted);
assert.deepEqual(shiftedRows.train, block.train);
const shiftedScore = F.score(fit, shiftedRows);
assert.equal(shiftedScore.mae.history, score.mae.history);
assert.notEqual(shiftedScore.mae.fresh, score.mae.fresh);
for (const factor of [-1, 0.3, 2]) {
  const rescaled = R.rows({ ...input, resp: input.resp.map((v) => 4 + factor * v) });
  const next = F.score(F.fit(rescaled), rescaled);
  for (const method of F.methods) within(next.mae[method], score.mae[method], 1e-7);
}
const same = R.rows({ ...input, resp: input.resp.map(() => 0.37) });
const steady = F.score(F.fit(same), same);
assert.equal(steady.mae.fresh, steady.mae.matched);
assert.equal(steady.mae.delayed, steady.mae.matched);
const changed = structuredClone(block);
const row = changed.test.rows[4];
const predicted = F.predict(fit, row);
delete row.target;
assert.deepEqual(predicted, F.predict(fit, row));
row.target = 4700;
let updated = F.score(fit, changed);
assert.equal(updated.regular, score.regular - 1);
assert.equal(updated.observed[4].predictions.fresh, predicted.fresh);
assert.ok(updated.mae.history > score.mae.history);
for (const rate of [250, 333, 5000]) {
  const resp = new Float64Array(260 * rate);
  const beats = Array.from({ length: 260 }, (_, i) => rate * i);
  const t = rate * 120,
    lag = Math.round(rate / 4);
  resp.fill(50, t - lag);
  let q = R.rows({ rate, resp, beats });
  assert.equal(q.train.triggers, 100);
  assert.equal(q.train.rows.length, 99);
  assert.equal(q.test.rows.length, 139);
  assert.equal(q.test.rows[0].sample, t);
  assert.equal(q.test.rows[0].fresh[0], 0);
  assert.equal(q.test.rows[0].history[0], 1000);
  resp[t - lag - 1] = 10;
  q = R.rows({ rate, resp, beats });
  within(q.test.rows[0].fresh[0], 10 / lag - 10 / (6 * rate));
  resp[t - lag - 1] = NaN;
  q = R.rows({ rate, resp, beats });
  assert.ok(!q.test.rows.some((r) => r.sample === t));
  assert.equal(q.train.rows.length, 99);
}
async function downloads() {
  const [json] = F.file(fit);
  const text = await json.text();
  assert.deepEqual(JSON.parse(text), fit);
  assert.ok(!text.includes('rows') && !text.includes('beats') && !text.includes('sample'));
  const [scores] = F.table(score, 250);
  const lines = (await scores.text()).trim().split('\r\n');
  assert.equal(lines.length, score.observed.length + 1);
  assert.equal(lines[1].split(',')[0], String(score.observed[0].sample));
}
downloads().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
