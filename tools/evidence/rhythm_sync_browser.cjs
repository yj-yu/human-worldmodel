/* Local numeric streams only, supplied on a private pipe by rhythm_sync_browser.py. */
'use strict';
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
globalThis.HWMStudio = {};
for (const name of ['rhythm_data', 'rhythm', 'rhythm_sync'])
  require(join(__dirname, '../../src/human_worldmodel/studio3d/assets', 'hwm_' + name + '.js'));
const { RhythmSync: L, Rhythm: R } = globalThis.HWMStudio;
const { control, belt, cases } = JSON.parse(readFileSync(0, 'utf8'));
const log = L.decode(control, 'control');
const trace = L.decode(belt, 'belt');
let largest = 0,
  checks = 0;
function near(v, x) {
  const error = Math.abs(v - x);
  if (!(error < 1e-9)) throw new Error('Disagreement between ports');
  largest = Math.max(largest, error);
  checks++;
}
for (const { steps, at, free, observed, expected, rate } of cases) {
  const paths = { ...L.predict(log, steps, at, free), ...L.updates(log, steps, at) };
  near(paths.fitted.cadence, rate);
  const y = L.observed(trace, at);
  y.forEach((v, i) => near(v, observed[i]));
  for (const [key, [ends, delta, agreement, mae]] of Object.entries(expected)) {
    const p = paths[key];
    if (p.trace.length !== 48) throw new Error('Incomplete forecast');
    const score = L.compare(p, y);
    near(score.agreement, agreement);
    near(score.mae, mae);
    const live = ['rate', 'fresh'].includes(key)
      ? null
      : R.program({ b: 18, q: 18, o: 12, h: 90 }, p.cadence, [{ at: 0, steps }], p.anchor);
    p.trace.forEach(([a, b], j) => {
      near(b, ends[j]);
      near(b - a, delta[j]);
      if (live) near(live.at((j + 1) * 0.5).state.chest[0], ends[j]);
    });
  }
}
process.stdout.write(JSON.stringify({ checks, largest }));
