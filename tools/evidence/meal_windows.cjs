// One JSON request per line. No simulated pairs, patient data or clock.
'use strict';
globalThis.HWMStudio = {};
require('../../src/human_worldmodel/studio3d/assets/hwm_jet_windows.js');
const { JetWindows } = globalThis.HWMStudio;
const { createInterface } = require('node:readline');
const reader = createInterface({ input: process.stdin });
reader.on('line', (line) => {
  const { entry, renal, steps } = JSON.parse(line);
  const runs = steps.map((d) => {
    const one = (capped) => {
      const { low, high, minimizer, maximizer } = JetWindows.bounds(entry, renal, d, capped);
      return { low, high, minimizer: Array.from(minimizer), maximizer: Array.from(maximizer) };
    };
    return { d, older: one(false), capped: one(true) };
  });
  process.stdout.write(JSON.stringify(runs) + '\n');
});
