/* Independent runtime. Keep both sides of this pipe on the same device. */
'use strict';
globalThis.HWMStudio = {};
const { createInterface } = require('node:readline');
for (const k of ['intake_data', 'intake_model', 'passage_data', 'passage']) {
  require('../../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
}
const P = globalThis.HWMStudio.Passage;
const fields = ['probability', 'mean', 'sd', 'generated'];
const totals = Object.fromEntries(fields.map((k) => [k, { points: 0, max_error: 0 }]));
let issues = 0;
const revisions = createInterface({ input: process.stdin, terminal: false });
function compare(k, a, b) {
  if (a.length !== b.length) throw RangeError('Different length');
  for (let i = 0; i < a.length; i++) {
    const delta = Math.abs(a[i] - b[i]);
    if (!Number.isFinite(delta) || delta > 1e-8) throw RangeError('Divergent ' + k);
    totals[k].points++;
    totals[k].max_error = Math.max(totals[k].max_error, delta);
  }
}
revisions.on('line', (s) => {
  const { history, minute, plan, seen, memory, reference } = JSON.parse(s);
  const v = P.compute(history, minute, plan, seen, memory);
  const stats = v.visit(20);
  compare('probability', [...stats.first, ...stats.by, stats.none], reference.p);
  compare('mean', v.mu.slice(1), reference.mean);
  compare('sd', v.sd.slice(1), reference.sd);
  for (const [i, q] of reference.paths) compare('generated', v.path(i).slice(1), q);
  issues++;
});
revisions.on('close', () => console.log(JSON.stringify({ issues, totals })));
