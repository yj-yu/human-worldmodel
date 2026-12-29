// One JSON request per line. No simulated pairs, patient data or clock.
'use strict';
globalThis.HWMStudio = {};
require('../../src/human_worldmodel/studio3d/assets/hwm_jet_windows.js');
require('../../src/human_worldmodel/studio3d/assets/hwm_jet_dwell.js');
const { JetWindows, JetDwell } = globalThis.HWMStudio;
const { createInterface } = require('node:readline');
const reader = createInterface({ input: process.stdin });
reader.on('line', (line) => {
  const { entry, renal, steps, order } = JSON.parse(line);
  const runs = steps.map((d) => {
    const one = (capped) => {
      const { low, high, minimizer, maximizer } = JetWindows.bounds(entry, renal, d, capped);
      return { low, high, minimizer: Array.from(minimizer), maximizer: Array.from(maximizer) };
    };
    const record = { d, older: one(false), capped: one(true) };
    if (order) {
      const choose = (max) => {
        const edges = [];
        const value = JetDwell.couple(entry, renal, d, max, (i, j, v) => edges.push([i, j, v]));
        return { value, edges };
      };
      record.order = { low: choose(false), high: choose(true) };
    }
    return record;
  });
  process.stdout.write(JSON.stringify(runs) + '\n');
});
