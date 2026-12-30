'use strict';
// Local reference calculation. Only named Bath protocols or the four
// nutrient totals for the external meal simulation enter this process.
const fs = require('node:fs');
const folder = '../../src/human_worldmodel/studio3d/assets/hwm_';
for (const name of ['dynamics', 'tissue_signal', 'fruit_data', 'fruit_model']) require(folder + name + '.js');
const { Dynamics: D, TissueSignal: T, FruitModel: F } = globalThis.HWMStudio;
const menu = JSON.parse(fs.readFileSync(0, 'utf8'));
function path(spec) {
  if (typeof spec === 'string') return F.signal(spec);
  if (!Array.isArray(spec) || spec.length !== 4 || !spec.every(Number.isFinite))
    throw new RangeError('nutrients');
  const [amount, fat, protein, fiber] = spec;
  const meal = D.makeEvent('meal', 0, { amount, fat, protein, fiber });
  return T.trace(D.plan({}, [meal], 120, 480), 9.7).path;
}
const output = menu.map((spec) => {
  const { fluid } = path(spec);
  return Array.from({ length: 8 }, (_, i) => fluid[(i + 1) * 15] - fluid[0]);
});
process.stdout.write(JSON.stringify(output));
