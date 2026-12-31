/* Fixed-clock velocity reference at the proximal stations, R then L.
 * Kept separate from learning. Time is relative to the ECG R wave in ms.
 */
'use strict';
const S = (globalThis.HWMStudio = {});
for (const key of ['lv_data', 'lv', 'pulse_data', 'pulse_wave']) {
  require('../../src/human_worldmodel/studio3d/assets/hwm_' + key + '.js');
}
const hr = 70,
  stroke = 72;
const b = S.PulseWave.solve(hr, stroke);
const ids = [38, 36];
const times = Array.from({ length: 181 }, (_, i) => -50 + 5 * i);
const curves = ids.map((id) => {
  const artery = b.model.rows[id],
    d = 1e3 * artery.d0,
    area = (Math.PI * d * d) / 4;
  return times.map((t) => (1e3 * b.at(id, 0, (t * hr) / 6e4).flow) / area);
});
process.stdout.write(JSON.stringify({ hr, stroke, ids, times, curves }) + '\n');
