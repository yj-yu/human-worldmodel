/* Called by local_browser.py. No trace is written or returned. */
'use strict';
const fs = require('node:fs');
globalThis.HWMStudio = {};
require('../../src/human_worldmodel/studio3d/assets/hwm_personal_readout.js');
const totals = { point: 0, radius: 0, count: 0 };
for (const { c, lead, rows } of JSON.parse(fs.readFileSync(0, 'utf8'))) {
  const fit = globalThis.HWMStudio.PersonalReadout.channel(c);
  const due = [];
  for (const row of rows) {
    const [step, clock, mean, last] = row;
    while (due.length && due[0].when <= step) {
      const { target, f } = due.shift();
      f.receive(target);
    }
    const f = fit.forecast(clock, mean, last, row.slice(4, 9), row[9], row[10]);
    if (f.prior !== row[12]) throw new Error('Wrong maturity');
    if (row[11] >= 0) due.push({ when: step + lead, target: row[11], f });
    f.values.forEach((v, k) => {
      const a = Math.abs(v.point - row[13 + k]),
        b = Math.abs(v.adjusted_radius - row[17 + k]);
      if (!(a < 1e-8 && b < 1e-8)) throw new Error('Divergent personal estimate');
      totals.point = Math.max(totals.point, a);
      totals.radius = Math.max(totals.radius, b);
      totals.count++;
    });
  }
}
process.stdout.write(JSON.stringify(totals));
