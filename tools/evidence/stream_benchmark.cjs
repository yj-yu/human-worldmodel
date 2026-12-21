/* CPU microbenchmark on synthetic rows. Excludes rendering, parsing and
 * optional history checkpoints in the interactive interface. */
'use strict';
const os = require('node:os');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const root = path.resolve(__dirname, '../../src/human_worldmodel/studio3d/assets');
globalThis.HWMStudio = {};
for (const k of ['rollout_data', 'rollout', 'sensor_gru', 'stream_data', 'stream'])
  require(path.join(root, 'hwm_' + k + '.js'));
const { Stream: T } = HWMStudio;
const pair = (i) => [99 + 14 * Math.sin(i / 16), 76 + 8 * Math.sin(i / 4)];
const seed = Array.from({ length: 24 }, (_, i) => pair(i));
const bank = Array.from({ length: 30 }, (_, i) => seed.map((_, j) => pair(i + j)));
const bins = T.blank();
let state = T.recent('stream', 600, seed),
  guard = 0;
const count = 400,
  rounds = 9;
function timing(fn) {
  const run = () => {
    const t = performance.now();
    for (let i = 0; i < count; i++) guard += fn(i);
    return (performance.now() - t) / count;
  };
  run();
  const ms = Array.from({ length: rounds }, run).sort((a, b) => a - b);
  return { median_ms: ms[(rounds - 1) / 2], min_ms: ms[0], max_ms: ms.at(-1) };
}
const update = timing((i) => {
  state = T.update('stream', state, bank[i % 30][0]);
  return state.h[0][0];
});
const recent = timing((i) => T.recent('window', 600 + i * 5, bank[i % 30]).h[0][0]);
const rollout = timing(() => T.predict('stream', state, bins)[23][1]);
if (!Number.isFinite(guard)) throw Error('Nonfinite result');
console.log(
  JSON.stringify(
    {
      engine: process.version,
      arch: process.arch,
      cpu: os.cpus()[0].model,
      count,
      rounds,
      update,
      recent,
      rollout,
    },
    null,
    2,
  ),
);
