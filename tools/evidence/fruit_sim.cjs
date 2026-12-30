'use strict';
// Synthetic reference only. No visit, date or measurement leaves Python.
// Pass the scenarios down stdin. Return minute-level changes from baseline.
const root = '../../src/human_worldmodel/studio3d/assets/hwm_';
for (const name of ['dynamics', 'tissue_signal']) require(root + name + '.js');
const { Dynamics: D, TissueSignal: T } = globalThis.HWMStudio;
const menu = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
const answers = menu.map(([g, f, r, d]) => {
  const params =
    !f && !r ? { amount: g, duration: d, drinkRate: 2.5 } : { amount: g + f, duration: d, fiber: f };
  const event = D.makeEvent('meal', 0, params);
  const run = D.plan({}, [event], 120, 480);
  const { blood, fluid } = T.trace(run, 9.7).path;
  return Array.from(blood, (v, i) => [v - blood[0], fluid[i] - fluid[0]]);
});
console.log(JSON.stringify(answers));
