/* Generate summary statistics of the shipped motions without Python or raw trials. */
'use strict';
const path = require('node:path');
const folder = path.resolve(__dirname, '../../src/human_worldmodel/studio3d/assets');
globalThis.HWMStudio = {};
for (const name of ['sway_data', 'sway_tasks', 'sway_profiles', 'home_sway'])
  require(path.join(folder, 'hwm_' + name + '.js'));
const { HomeSway: Q, SwayData: data } = globalThis.HWMStudio;
const n = data.rate * data.duration;
const profiles = process.argv.includes('--profiles');
function minute(c, seed) {
  const profile = profiles ? Q.person(seed) : null;
  const sample = Q.oscillators(seed, c);
  const sums = Array(6).fill(0),
    squared = Array(6).fill(0),
    path = Array(3).fill(0);
  let previous,
    limited = 0;
  for (let i = 0; i < n; i++) {
    const signal = sample(i / data.rate);
    const raw = profile ? signal.map((x) => x * profile.scale[c]) : signal;
    const values = Q.limited(raw);
    if (raw.some((x, j) => Math.abs(values[j] - x) > 1e-9)) limited++;
    for (let j = 0; j < 6; j++) {
      sums[j] += values[j] / n;
      squared[j] += values[j] ** 2 / n;
      if (previous && j % 2 === 0)
        path[j / 2] += Math.hypot(previous[j] - values[j], previous[j + 1] - values[j + 1]);
    }
    previous = values;
  }
  return {
    sd_mm: squared.map((v, j) => Math.sqrt(v - sums[j] ** 2)),
    speed_mm_s: path.map((v) => (v * data.rate) / (n - 1)),
    limited,
    target: profile?.target[c],
  };
}
const result = {};
for (const condition of ['OR', 'CR', 'OF', 'CF']) {
  result[condition] = Array.from({ length: 128 }, (_, i) => minute(condition, data.seed + i));
}
console.log(JSON.stringify(result));
