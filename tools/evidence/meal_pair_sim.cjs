'use strict';
// Only a fixed synthetic nutrient composition enters this calculation.
const root = '../../src/human_worldmodel/studio3d/assets/hwm_';
for (const name of ['dynamics', 'tissue_signal']) require(root + name + '.js');
const { Dynamics: D, TissueSignal: T } = globalThis.HWMStudio;
const recipe = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
const meal = D.makeEvent('meal', 0, recipe);
const run = D.plan({}, [meal], 120, 480);
const { blood, fluid } = T.trace(run, 9.7).path;
const changes = Array.from(blood, (v, i) => [v - blood[0], fluid[i] - fluid[0]]);
process.stdout.write(JSON.stringify(changes));
