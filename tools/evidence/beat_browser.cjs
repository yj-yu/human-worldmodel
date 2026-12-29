/* Private local pipe for beat_browser.py. Receive raw samples in memory
 * and return comparisons only to the parent process. No paths or URLs. */
'use strict';
const fs = require('node:fs');
globalThis.HWMStudio = {};
for (const key of ['beat_rows', 'beat_fit'])
  require('../../src/human_worldmodel/studio3d/assets/hwm_' + key + '.js');
const { BeatRows: R, BeatFit: F } = globalThis.HWMStudio;
const buffer = fs.readFileSync(0);
let offset = 0;
function series() {
  const rate = buffer.readUInt32LE(offset),
    n = buffer.readUInt32LE(offset + 4),
    m = buffer.readUInt32LE(offset + 8);
  offset += 16;
  if (rate > 5000 || n > 300 * rate || m > 3000) throw Error('Invalid dimensions');
  const resp = new Float64Array(n);
  for (let i = 0; i < n; i++, offset += 8) resp[i] = buffer.readDoubleLE(offset);
  const beats = new Uint32Array(m);
  for (let i = 0; i < m; i++, offset += 4) beats[i] = buffer.readUInt32LE(offset);
  return R.rows({ rate, resp, beats });
}
const input = series();
const model = F.validate(JSON.parse(JSON.stringify(F.fit(input))));
const reports = [];
function check(block) {
  const score = F.score(model, block);
  reports.push({
    counts: [block.test.triggers, block.test.available, score.observed.length, score.regular],
    mae: score.mae,
    estimates: score.observed.map((v) => [v.sample, v.target, ...F.methods.map((k) => v.predictions[k])]),
  });
}
check(input);
if (offset < buffer.length) check(series());
if (offset !== buffer.length) throw Error('Invalid frame');
process.stdout.write(JSON.stringify({ n: model.n, reports }));
