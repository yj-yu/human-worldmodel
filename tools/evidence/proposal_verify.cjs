/* Cross-check sparse proposals, action timing, branch values and online
 * slopes with the NumPy implementation. Print no individual outputs. */
'use strict';
const readline = require('node:readline');
globalThis.HWMStudio = {};
for (const m of ['rollout_data', 'rollout', 'replay', 'proposals'])
  require('../../src/human_worldmodel/studio3d/assets/hwm_' + m + '.js');
const { SensorReplay, Proposals, RolloutData } = globalThis.HWMStudio;
function assert(ok) {
  if (!ok) throw Error('proposal disagreement');
}
const sparse = (x) => {
  const out = Proposals.blank();
  if (!x) return out;
  if (x[2] && x[12]) {
    out.meals_known = out.meal = true;
    if (x[13]) {
      out.dose_known = true;
      ['carb', 'fat', 'protein'].forEach((key, k) => {
        out[key] = x[3 + k] * RolloutData.model.dose_scale_g[k];
      });
    }
  }
  if (x[14] && x.slice(6, 11).some((v) => v > 0)) {
    out.activity_known = true;
    ['walk', 'run', 'cycle', 'strength', 'other'].forEach((key, k) => {
      out[key] = x[6 + k];
    });
  }
  if (x[11] && x[15]) {
    out.sleep_known = true;
    out.sleep = x[11];
  }
  return out;
};
function check({ now, series, net, diary, runs }) {
  RolloutData.model.net.splice(0, 2, ...net);
  const input = SensorReplay.sensorRows(
    series.map(([a, b], i) => {
      const m = 5 * (i + 1 - series.length);
      return [m, m, a, b];
    }),
  );
  const replay = SensorReplay.run(input, now, { phase: (30 - (now % 30)) % 30 });
  const start = input.start + 1440;
  let largest = 0,
    count = 0;
  for (const [policy, rows] of Object.entries(runs)) {
    const expose = (at) => {
      const elapsed = (at - input.start) / 5;
      const earlier = policy === 'repeat' || (policy === 'alternating' && Math.floor(elapsed / 288) % 2 === 0);
      const left = elapsed - (earlier ? 288 : 0);
      return Array.from({ length: 24 }, (_, i) => sparse(diary[left + i]));
    };
    const output = Proposals.run(replay, expose, { start });
    assert(output.frames.length === rows.length);
    for (const [i, [at, first, expected]] of rows.entries()) {
      const f = output.frames[i];
      assert(first === f.first && at === f.at);
      for (let j = 0; j < 24; j++)
        for (let k = 0; k < 2; k++) {
          const [h, b, w, y] = expected[j][k];
          largest = Math.max(
            largest,
            Math.abs(h - f.history[j][k]),
            Math.abs(b - f.literal[j][k]),
            Math.abs(w - f.weight[j][k]),
            Math.abs(y - f.weighted[j][k]),
          );
          count++;
        }
    }
  }
  assert(largest < 0.0001);
  return { count, largest };
}
async function main() {
  for await (const row of readline.createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    console.log(JSON.stringify(check(JSON.parse(row))));
  }
}
main().catch(() => {
  console.error('Browser comparison failed.');
  process.exitCode = 1;
});
