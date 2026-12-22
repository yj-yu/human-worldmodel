/* Private Python/Node training parity. Run from tests on numeric fixtures.
 * No user paths, intermediate forecasts or coefficients are persisted. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
globalThis.HWMStudio = {};
require('../../src/human_worldmodel/studio3d/assets/hwm_repeat_training.js');
require('../../src/human_worldmodel/studio3d/assets/hwm_meal_sample.js');
const { RepeatTrainer: R, RepeatSample: sample } = HWMStudio;
async function run() {
  const data = JSON.parse(fs.readFileSync(0, 'utf8'));
  const [header, line] = sample.split('\n');
  const output = [];
  for (const study of data) {
    const ticks = [];
    const result = await R.train(study.csv, { progress: (v) => ticks.push(v) });
    assert.ok(ticks[0] === 0 && ticks.at(-1) === 1 && ticks.every((v, i) => !i || v >= ticks[i - 1]));
    const model = R.local(JSON.stringify(study.model));
    assert.throws(() => R.compare(study.model, ...study.input), RangeError);
    const predictions = R.compare(model, ...study.input);
    assert.deepEqual(R.compare(model, study.input[0], study.input[1], study.input[1]).direct, [0, 0, 0, 0, 0, 0]);
    assert.throws(() => R.compare(model, [65, 0, 0], [0, 30, 90], [99, 113, 120]), RangeError);
    assert.throws(() => R.compare(model, [300, 0, 0], [99, 113, 120], [99, 113, 120]), RangeError);
    assert.ok(Object.isFrozen(model) && Object.isFrozen(model.direct[1]));
    output.push({ ...result, predictions });
  }
  const m = output[0].model;
  for (const bad of [
    '{}',
    'not a model',
    '{}' + ' '.repeat(16385),
    ...[
      { format: 'old' },
      { source: 'public' },
      { trace: [1, 2] },
      { direct: m.direct.slice(1) },
      { joint: [[1, 1, 1]] },
      { direct: Array(3).fill(Array(6).fill(200)) },
      { joint: Array(7).fill(Array(6).fill('0')) },
    ].map((ch) => JSON.stringify({ ...m, ...ch })),
  ])
    assert.throws(() => R.local(bad), RangeError);
  const first = header + '\n' + line;
  for (const bad of [
    '',
    header,
    first,
    first + '\n' + line,
    first + '\n' + line.replace('synthetic', 'local'),
    first + ',',
    sample.replace('synthetic,1,', 'synthetic,NAME,'),
    sample.replace('synthetic,1,', 'synthetic,-1,'),
    sample.replace('synthetic,1,', 'synthetic,2147483648,'),
    first.slice(0, first.lastIndexOf(',') + 1),
    ' '.repeat(R.maxBytes + 1),
    header + ('\n' + line).repeat(R.maxRows + 1),
  ])
    await assert.rejects(R.train(bad), (e) => e instanceof RangeError && !e.message.includes('NAME'));
  const ac = new AbortController();
  await assert.rejects(
    R.train(sample, {
      signal: ac.signal,
      progress(v) {
        if (v > 0) ac.abort();
      },
    }),
    (e) => e.name === 'AbortError',
  );
  process.stdout.write(JSON.stringify(output));
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
