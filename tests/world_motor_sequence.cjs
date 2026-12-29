'use strict';
// No images, individual measurements or network required.
const assert = require('node:assert/strict');
const path = require('node:path');
const zlib = require('node:zlib');
const S = (globalThis.HWMStudio = {});
for (const key of [
  'motor_time_data',
  'motor_time',
  'motor_sequence_data',
  'motor_sequence',
  'motor_sequence_files',
])
  require(path.join(__dirname, '../src/human_worldmodel/studio3d/assets/hwm_' + key + '.js'));
const M = S.MotorSequence;
const result = require('../tools/atlas/motor_sequence_results.json');
const shape = require('../tools/atlas/motor_shape_results.json');
const [check] = require('../tools/atlas/motor_sequence_check.json');
const close = (a, b, eps = 1e-8) => assert(Math.abs(a - b) <= eps, [a, b].join(' vs '));
assert.deepEqual(M.g, result);
assert.deepEqual(M.D.shape, shape);
assert.equal(M.D.schedules.length, 20);
assert.equal(
  M.D.schedules.reduce((v, d) => v + d.runs, 0),
  179,
);
assert.equal(M.N, 104);
assert.equal(M.end, 2288);
assert.equal(M.T.gram[0], 20275);
assert.equal(M.T.window, 12);
assert.equal(
  M.T.histories.reduce((v, k) => v + k[1], 0),
  20275,
);
const learned = M.train(10),
  sym = M.handFilter(10);
assert.equal(learned.length, 61);
assert.equal(sym.length, 13);
sym.forEach((n, i) => close(n, check.symmetric[i], 6e-11));
for (const [i, row] of learned.entries()) row.forEach((x, j) => close(x, M.T.weights.learned[i][j], 2e-10));
for (const penalty of M.penalties) {
  const w = M.handFilter(penalty);
  assert(w.every(Number.isFinite));
  const b = M.train(penalty);
  assert(b.every((r) => r.length === 4 && r.every(Number.isFinite)));
}
for (const invalid of [0, -1, Infinity, 11]) {
  assert.throws(() => M.train(invalid));
  assert.throws(() => M.handFilter(invalid));
}
let skipped = 0;
for (const [index, schedule] of M.D.schedules.entries()) {
  const row = M.preset(index);
  assert.equal(row.length, 10);
  assert.equal(row.at(-1)[0] + row.at(-1)[1] <= M.end, true);
  const dupe = M.mirror(M.mirror(row));
  assert.deepEqual(dupe, row);
  for (const [names, unit] of [
    [['휴식', '왼손', '오른손', '왼발', '오른발', '혀'], '초'],
    [['rest', 'left hand', 'right hand', 'left foot', 'right foot', 'tongue'], 's'],
  ]) {
    const parsed = M.parse(M.describe(row, names, unit));
    assert.deepEqual(
      parsed.blocks.filter((b) => b[2]),
      row,
    );
  }
  const flip = M.signed(M.mirror(row), sym);
  const direct = M.signed(row, sym);
  direct.forEach((x, j) => close(x + flip[j], 2 * sym[0], 1e-12));
  for (const n of M.support(M.commands(row))) assert.ok(n > 0);
  const bytes = zlib.inflateSync(Buffer.from(schedule.signals, 'base64'));
  const items = M.decode(bytes);
  assert.equal(items.length, M.N);
  for (const point of items) {
    if (!point) {
      skipped++;
      continue;
    }
    assert(point.n >= 5 && point.n <= schedule.people);
    for (const key of ['observed', 'fixed', 'learned']) {
      assert.equal(point[key].length, 7);
      assert(point[key].every(Number.isFinite));
    }
  }
  if (index > 0) continue;
  assert.equal(items[8].observed[5], 0.79);
  assert.equal(items[8].learned[5], 1.046);
  for (const type of M.methods) {
    const actual = M.run(row, type, learned);
    assert.equal(actual.length, M.N);
    actual.forEach((v, i) => {
      if (type === 'frozen' && !check.eligible[i]) {
        assert.equal(v, null);
        return;
      }
      assert.equal(v.length, 7);
      for (let j = 0; j < 4; j++)
        close(v[j], (type === 'frozen' ? check.frozen : check.all[type])[i][j], 5.2e-9);
      close(v[4], (v[0] + v[1] - v[2] - v[3]) / 2);
      close(v[5], v[0] - v[1]);
      close(v[6], v[2] - v[3]);
    });
  }
}
assert.equal(skipped, 3);
assert.throws(() => M.decode(new Uint8Array(4)));
const hidden = new Uint8Array(M.D.columns * M.N * 2);
hidden[0] = 4;
assert.throws(() => M.decode(hidden));
const text = M.parse('오른손 12번, 휴식 5초, 왼발 8번');
assert.deepEqual(text, {
  blocks: [
    [0, 154, 2],
    [154, 50, 0],
    [204, 110, 3],
  ],
  end: 314,
});
assert.deepEqual(text, M.parse('right hand 12 reps then rest for 5 s and left foot 8 times'));
assert.deepEqual(text, M.parse('오른 손 15.4초 휴식 5초 왼발 11초'));
assert.equal(M.clock(2288), '03:48.8');
assert.equal(M.motion(text.blocks, 0).count, 0);
assert.equal(M.motion(text.blocks, 22).count, 1);
assert.equal(M.motion(text.blocks, 153).count, 12);
assert.equal(M.motion(text.blocks, 154).code, 0);
assert.equal(M.motion(text.blocks, 226).count, 1);
assert.equal(M.motion(text.blocks, 314).code, 0);
for (const [bad, msg] of [
  ['', 'syntax'],
  ['왼손 500초', 'span'],
  ['혀 -1초', 'syntax'],
  ['left foot 2.2s', 'short'],
  ['왼손 12.55초', 'short'],
  ['rest 1 rep', 'count'],
  ['right foot 1s', 'short'],
  ['오른손 12번, 가슴', 'syntax'],
  ['left fingers 1.5 reps', 'count'],
])
  assert.equal(M.parse(bad).error, msg);
assert(M.support(M.commands(text.blocks)).some((n) => !n));

// The example can be reproduced from the downloaded sufficient statistics.
const pkg = S.MotorSequenceFiles;
const input = {
  blocks: text.blocks,
  index: 0,
  at: 8,
  alpha: 10,
  edit: true,
  method: 'learned',
  observed: M.decode(zlib.inflateSync(Buffer.from(M.D.schedules[0].signals, 'base64'))),
};
function exported(o) {
  const [header, ...lines] = pkg
    .rows(o)
    .trimEnd()
    .split('\r\n')
    .map((s) => s.split(','));
  assert.equal(lines.length, 104);
  assert.equal(new Set(header).size, header.length);
  for (const line of lines) assert.equal(line.length, header.length);
  const rows = lines.map((line) => Object.fromEntries(line.map((value, j) => [header[j], value])));
  assert.deepEqual(
    rows.filter((r) => r.selected === '1').map((r) => Number(r.frame)),
    [8],
  );
  return rows;
}
const observed = exported({ ...input, blocks: M.preset(0), edit: false });
assert.equal(observed[8].source, 'aggregate');
assert.equal(Number(observed[8].observed_left_minus_right_hand_pp), input.observed[8].observed[5]);
assert.equal(Number(observed[8].heldout_learned_left_minus_right_hand_pp), input.observed[8].learned[5]);
assert(observed.every((r) => !r.local_left_hand_pct && !r.local_symmetric_left_minus_right_hand_pp));
const samples = [];
for (const method of M.methods) {
  const s = { ...input, method };
  if (method === 'frozen') s.blocks = M.parse('right hand 5 times, tongue 10 reps, left foot 3 reps').blocks;
  const rows = exported(s);
  assert(
    rows.every(
      (r) =>
        r.source === 'simulation' &&
        !r.observed_people &&
        !r.observed_left_hand_pct &&
        !r.heldout_learned_right_hand_pct,
    ),
  );
  if (method === 'frozen') assert(rows.some((r) => r.local_left_hand_pct === ''));
  const model = pkg.model(s);
  assert.equal(model.edited, true);
  assert.deepEqual(
    model.blocks.map((b) => [b.start, b.duration, b.code]),
    s.blocks,
  );
  assert.equal(model.sufficientStatistics.gramLowerTriangleByRow.length, 1891);
  samples.push({
    model,
    rows: rows.map((r) => [
      r.cue,
      r.all_training_history_matches,
      ...model.output.map((c) => r['local_' + c]),
      r.local_symmetric_left_minus_right_hand_pp,
    ]),
  });
}
if (process.argv.includes('--round-trip')) console.log(JSON.stringify(samples));
