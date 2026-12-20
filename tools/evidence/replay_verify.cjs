/* Numerical cross-check, reading one recording at a time from replay_verify.py.
 * All sensitive inputs travel through private pipes. Return counts and maxima only.
 */
'use strict';
const readline = require('node:readline');
globalThis.HWMStudio = {};
function moduleFile(name) {
  return require('../../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
}
for (const m of ['rollout_data', 'rollout', 'replay']) moduleFile(m);
const { SensorReplay, RolloutData } = globalThis.HWMStudio;
function invariant(ok) {
  if (!ok) throw Error('Replay disagreement');
}
function verify({ series, now, net, delayed, rows, updates }) {
  // This Node process is isolated from the browser. Select the held-out
  // network parameters and keep all production GRU calculations intact.
  if (net) RolloutData.model.net.splice(0, 2, ...net);
  const input = series.map(([a, b], i) => {
    const end = (i + 1 - series.length) * 5;
    const received = end + (delayed && (i + 1) % 5 === 0 ? 30 : 0);
    return received > 0 ? [end, end, null, null] : [end, received, a, b];
  });
  const source = SensorReplay.sensorRows(input);
  const run = SensorReplay.run(source, now, { phase: (30 - (now % 30)) % 30 });
  invariant(run.flow.updates.every((n, k) => n === updates[k]));
  invariant(rows.length === run.frames.length);
  let max = 0,
    pairs = 0;
  for (let i = 0; i < rows.length; i++) {
    const [at, values] = rows[i],
      frame = run.frames[i];
    invariant(frame.at === at);
    for (let j = 0; j < 24; j++) {
      const target = run.received.get(at + 5 * (j + 1))?.pair || [null, null];
      for (let k = 0; k < 2; k++) {
        const [expected, prior, last, fixed, offset, linear] = values[j][k];
        invariant(expected === target[k] && prior === frame.prior[j][k] && last === frame.history.at(-1)[k]);
        max = Math.max(
          max,
          Math.abs(fixed - frame.fixed[j][k]),
          Math.abs(linear - frame.linear[j][k]),
          Math.abs(offset - frame.offset[j][k]),
        );
        pairs++;
      }
    }
  }
  invariant(max < 0.0001);
  return { pairs, max, origins: rows.length };
}
async function main() {
  for await (const row of readline.createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    console.log(JSON.stringify(verify(JSON.parse(row))));
  }
}
main().catch(() => {
  console.error('Browser replay disagrees with the reference.');
  process.exitCode = 1;
});
