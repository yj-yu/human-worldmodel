/* Run only with the paired arrival_browser.py offline replication script.
 * Accept the local streams over stdin. Emit only counts and discrepancies. */
'use strict';
const fs = require('node:fs');
const job = JSON.parse(fs.readFileSync(0, 'utf8'));
globalThis.HWMStudio = {};
require('../../src/human_worldmodel/studio3d/assets/hwm_arrival_data.js');
const { HWMStudio } = globalThis;
if (job.fold < 7) HWMStudio.ArrivalData = { weights: JSON.stringify({ net: job.net }) };
require('../../src/human_worldmodel/studio3d/assets/hwm_sensor_step.js');
const model = HWMStudio.SensorStep;
const zero = Array(11).fill(0);
const stats = { point: 0, radius: 0, max_point: 0, max_radius: 0 };
function compare(actual, reference, key) {
  const diff = Math.abs(actual - reference);
  if (!(diff < 0.001)) throw new Error('Check ' + key + ' mismatch of ' + diff);
  stats[key]++;
  stats['max_' + key] = Math.max(stats['max_' + key], diff);
}

for (const { clock, rows, work } of job.recordings) {
  // A three-bin moving sum over meal starts implements uniform delivery.
  // In the 'now' arm move just the focal start to issue. Other new starts
  // and motion remain hidden after issue unless 'full' is requested.
  function run(state, t, at, meal, arm) {
    const current = rows[t] || zero;
    const visible = t < at || arm === 'full';
    const g = [0, 0, 0];
    for (let k = Math.max(0, t - 2); k <= t; k++) {
      if (k === meal && (arm === 'omit' || arm === 'now')) continue;
      if (k >= at && arm !== 'full' && !(k === at && arm === 'now')) continue;
      const food = rows[k === at && arm === 'now' ? meal : k] || zero;
      for (let j = 0; j < 3; j++) g[j] += food[j] / 3;
    }
    const log = visible ? current : zero;
    const pair = t < at ? current.slice(11).map((x) => (x < 0 ? null : x)) : null;
    return model.advance(state, clock + t * 5, g, log.slice(3, 9), log.slice(9, 11), pair);
  }
  const states = [model.blank()];
  for (let t = 0; t < rows.length; t++) states.push(run(states.at(-1), t, Infinity, -1, '').state);
  for (const [at, delay, answer] of work) {
    for (const [arm, ref] of Object.entries(answer)) {
      let state = states[at - delay];
      let j = 0;
      for (let t = at - delay; t < at + 24; t++) {
        const p = run(state, t, at, at - delay, arm);
        state = p.state;
        if (![3, 6, 12, 24].includes(t - at + 1)) continue;
        const [g, b, d, e] = ref[j++];
        compare(p.glucose, g, 'point');
        compare(p.pulse, b, 'point');
        compare(p.glucose_radius, d, 'radius');
        compare(p.pulse_radius, e, 'radius');
      }
    }
  }
}
process.stdout.write(JSON.stringify(stats));
