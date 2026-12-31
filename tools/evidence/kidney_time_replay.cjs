// Replay the exact viewer code. The full-tree evaluator supplies the vessel IDs.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', '..', 'src', 'human_worldmodel', 'studio3d', 'assets');
require(path.join(root, 'hwm_kidney_data.js'));
require(path.join(root, 'hwm_kidney.js'));
const K = globalThis.HWMStudio.Kidney;
require(path.join(root, 'hwm_kidney_time_data.js'));
require(path.join(root, 'hwm_kidney_time.js'));
const Clock = globalThis.HWMStudio.KidneyTime;
async function replay() {
  const { grid, conditions, late } = JSON.parse(fs.readFileSync(0, 'utf8'));
  if (late) {
    require(path.join(root, 'hwm_kidney_late_data.js'));
    require(path.join(root, 'hwm_kidney_late.js'));
  }
  const t = await K.prepare();
  const packet = await (late ? globalThis.HWMStudio.KidneyLate : Clock).prepare(t);
  for (const { vessel, scale, inlet } of conditions) {
    const selected = t.index.get(vessel);
    if (selected === undefined) throw new Error('Vessel absent');
    const f = K.solve(t, { selected, scale, inlet });
    const c = Clock.clock(t, packet, f);
    process.stdout.write(
      JSON.stringify({
        mean: c.mean,
        median: c.quantile(0.5),
        capacity: c.capacity,
        selected: c.arrival[selected],
        cumulative: Array.from(c.cdf(grid)),
        group: Array.from(c.cdf(grid, true)),
        at: [0.1, 0.2, 0.5, 1, 10, 60].map(c.fraction),
      }) + '\n',
    );
  }
}
replay().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
