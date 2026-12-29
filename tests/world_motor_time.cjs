'use strict';
// Exercise the downloadable browser model without a DOM or network access.
const assert = require('node:assert/strict');
const path = require('node:path');
const { inflateSync } = require('node:zlib');
const S = (globalThis.HWMStudio = {});
for (const k of [
  'motor_data',
  'motor_maps',
  'motor_time_data',
  'motor_time_pixels',
  'motor_time',
  'motor_time_files',
  'motor_history',
]) {
  require(path.join(__dirname, '../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js'));
}
const M = S.MotorTime,
  D = M.D,
  B = M.train(10);
const check = require('../tools/atlas/motor_time_check.json');
assert.equal(M.N, 184);
assert.equal(M.dt, 2.5);
assert.equal(D.training.gram[0][0], 1771);
for (const [i, row] of B.entries()) {
  for (const [j, v] of row.entries()) assert.ok(Math.abs(v - D.weights.learned[i][j]) < 2e-9);
}
assert.throws(() => M.train(0));
assert.throws(() => M.train(NaN));
assert.ok(Math.abs(M.train(1)[1][0]) > Math.abs(M.train(300)[1][0]));
for (const k of M.methods) {
  const out = M.series(M.cues, k, B);
  assert.equal(out.length, 184);
  for (const [i, y] of out.entries()) {
    assert.equal(y[6], y[4] - y[5]);
    assert.ok(Math.abs(y[6] - check[k][i]) < 6e-8, k + ' ' + i);
  }
  const change = M.change(M.cues, 57, 2, 6);
  const alternate = M.series(change, k, B);
  assert.deepEqual(alternate.slice(0, 57), out.slice(0, 57));
  assert.notDeepEqual(alternate.slice(57, 71), out.slice(57, 71));
  assert.deepEqual(alternate.slice(76), out.slice(76));
}
assert.equal(M.change(M.cues, 180, 3, 5), null);
assert.equal(M.change(M.cues, 1, 5, 4), null);
assert.equal(M.blocks(M.cues).filter((b) => b.cue).length, 15);
assert.equal(M.clock(183), '07:37.5');
const parsed = M.parse('손가락 10초, 휴식 7.5초, 발 15초, 입술 5초');
assert.deepEqual(parsed, M.parse('fingers for 10 seconds, rest 7.5s then foot 15s and lips 5s.'));
assert.deepEqual(parsed.sequence.slice(0, 16), [1, 1, 1, 1, 0, 0, 0, 2, 2, 2, 2, 2, 2, 3, 3, 0]);
assert.equal(parsed.end, 15);
for (const word of [
  '발 10초 왼손',
  '휴식 0초',
  '발 460초 입술 5초',
  '발 1초',
  'foot 15',
  'drink 300 ml',
  '10초',
  '',
]) {
  assert.ok(M.parse(word).error, word);
}
const group = S.MotorMaps.decode(S.MotorData.fields.map((x) => inflateSync(Buffer.from(x, 'base64'))));
const bytes = (x) => inflateSync(Buffer.from(x, 'base64'));
const visits = S.MotorTimePixels.map((p) => ({
  values: new Int8Array(bytes(p.values)),
  counts: bytes(p.counts),
}));
const data = M.unpack(group, visits);
assert.equal(data.site.length, 1246);
for (let v = 0; v < 2; v++) {
  let count = 0,
    kept = 0;
  for (let frame = 0; frame < M.N; frame++) {
    const n = D.visits[v].people[frame];
    kept += n;
    assert.equal(D.visits[v].median[frame][6] !== null, n >= 5);
    for (let index = 0; index < data.site.length; index++) {
      const value = M.sample(data, v, frame, index);
      assert.ok(value.n <= n);
      assert.equal(value.value === null, value.n < 5);
      count += Number(value.value !== null);
    }
  }
  assert.equal(count, D.summary.quality[v].siteFrames);
  assert.equal(kept, D.summary.quality[v].included);
}

// A changed schedule can never borrow a recorded value. The reference
// for this comparison is the fitted intercept, including its nonzero offset.
const F = S.MotorTimeFiles;
for (const method of M.methods) {
  const beta = M.train(100);
  const sequence = M.parse('Fingers 15s, rest 10s, foot 15s, lips 5s').sequence;
  const s = {
    edit: true,
    compact: true,
    at: 8,
    method,
    alpha: 100,
    beta,
    sequence,
    visit: 1,
    output: M.series(sequence, method, beta),
    rest: M.rest(method, beta),
  };
  const reference = M.series(Array(M.N).fill(0), method, beta);
  assert.equal(M.frames(s), 36);
  assert.equal(M.frames({ ...s, at: 40 }), 48);
  assert.equal(M.frames({ ...s, at: 181 }), 184);
  assert.equal(M.frames({ ...s, compact: false }), 184);
  assert.equal(M.frames({ ...s, edit: false }), 184);
  const exported = JSON.parse(JSON.stringify(F.model(s)));
  assert.equal(exported.allRestHandMinusFootPP, s.rest);
  assert.deepEqual(exported.sequence, sequence);
  assert.deepEqual(M.series(sequence, method, exported.weights.learned), s.output);
  assert.ok(!JSON.stringify(exported).includes('"median"'));
  const [header, ...values] = F.rows(s)
    .trim()
    .split('\r\n')
    .map((line) => line.split(','));
  assert.equal(values.length, M.N);
  for (const [i, row] of values.entries()) {
    assert.equal(row.length, header.length);
    assert.equal(s.rest, reference[i][6]);
    for (const [j, k] of header.entries()) {
      if (k.includes('observed')) assert.equal(row[j], '');
    }
    assert.equal(row[header.indexOf('model_rest_hand_minus_foot_pp')], s.rest.toFixed(5));
    assert.equal(row[header.indexOf('edit_minus_rest_pp')], (s.output[i][6] - s.rest).toFixed(5));
  }
  assert.equal(s.output.at(-1)[6], s.rest);
  assert.ok(!F.rows({ ...s, edit: false }).includes('edit_minus_rest_pp'));
}

// History support is the count of matches in *first* visits. Validate
// exported terms on both the original schedule and genuinely new inputs.
const H = S.MotorHistory;
const edited = M.parse('Fingers 15s, rest 10s, foot 15s, lips 5s').sequence;
const arbitrary = Array.from({ length: M.N }, (_, i) => i % 4);
for (const [i, method] of M.methods.entries()) {
  const beta = M.train(10);
  const ref = H.analyze(M.cues, method, beta);
  assert.equal(ref.unsupported, 0);
  assert.equal(ref.different, [4, 44, 40][i]);
  assert.equal(ref.restCount, [887, 18, 18][i]);
  assert.equal(ref.size, 1771);
  const report = H.analyze(edited, method, beta);
  assert.equal(report.rows[8].count, [887, 47, 47][i]);
  assert.equal(report.unsupported, [0, 21, 16][i]);
  if (method === 'learned') {
    assert.deepEqual(
      report.unknown.map((b) => [b.start, b.end]),
      [
        [10, 15],
        [16, 27],
      ],
    );
    assert.deepEqual(
      [8, 10, 27].map((n) => H.nextGap(report, n)),
      [10, 16, 10],
    );
  }
  for (const sequence of [M.cues, edited, arbitrary]) {
    const h = H.analyze(sequence, method, beta);
    const output = M.series(sequence, method, beta);
    const rest = M.rest(method, beta);
    const [header, ...body] = F.rows({
      edit: true,
      visit: 1,
      method,
      beta,
      alpha: 10,
      sequence,
      output,
      rest,
    })
      .trim()
      .split('\r\n')
      .map((v) => v.split(','));
    for (const [j, row] of h.rows.entries()) {
      let match = 0;
      for (let k = 0; k < M.N; k++) {
        let valid = true;
        for (let lag = 0; lag < h.span; lag++)
          if ((M.cues[k - lag] || 0) !== (sequence[j - lag] || 0)) valid = false;
        if (valid) match += D.visits[0].people[k];
      }
      assert.equal(row.count, match);
      assert.equal(Number(body[j][header.indexOf('first_visit_matching_frames')]), match);
      const exact = row.terms.reduce((sum, v) => sum + v, rest);
      const printed = body[j].slice(-h.span).reduce((sum, v) => sum + Number(v), rest);
      assert.ok(Math.abs(output[j][6] - exact) < 1e-12);
      assert.ok(Math.abs(output[j][6] - printed) < 1e-7);
    }
  }
}
