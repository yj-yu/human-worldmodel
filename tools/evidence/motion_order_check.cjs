// Compare every simulated forecast bin with the shipped JS engine. No targets.
'use strict';
const fs = require('node:fs');
const { nets, rows, paths } = JSON.parse(fs.readFileSync(0, 'utf8'));
const studio = (globalThis.HWMStudio = {});
const prefix = '../../src/human_worldmodel/studio3d/assets/';
if (nets === null) require(prefix + 'hwm_arrival_data.js');
else studio.ArrivalData = { weights: JSON.stringify({ net: nets }) };
require(prefix + 'hwm_sensor_step.js');
const { advance, blank } = studio.SensorStep;
const results = [];
for (const [index, { time, history, food, motion, flags }] of rows.entries()) {
  const step = (state, i, activity, y) =>
    advance(state, time + (i - history.length) * 5, food[i], activity, flags[i], y);
  let common = blank();
  for (const [i, values] of history.entries()) common = step(common, i, motion[i], values).state;
  for (const path of paths) {
    let state = common;
    for (const [j, activity] of path[index].entries()) {
      const z = step(state, j + history.length, activity, null);
      state = z.state;
      results.push(z.glucose, z.pulse, z.glucose_radius, z.pulse_radius);
    }
  }
}
const bytes = Buffer.alloc(results.length * 8);
results.forEach((v, i) => bytes.writeDoubleLE(v, 8 * i));
process.stdout.write(bytes);
