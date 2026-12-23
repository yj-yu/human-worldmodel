/* Outside-range propagation check. Only a sensitivity calculation.
 * Use exactly the nutrient totals for 12 labelled 39 g pieces. */
'use strict';
const { solver } = require('./daytime_probe.cjs');
const fs = require('node:fs');
const assert = require('node:assert/strict');
function trial(D, start) {
  const meal = D.makeEvent('meal', 0, {
    amount: 300,
    sugars: 168,
    protein: 24,
    fat: 84,
    duration: 20,
    gi: 0.65,
  });
  const take = D.makeEvent('void', 80, { amount: 100 });
  const run = D.plan({}, [meal, take], 81, start);
  const { glucose } = run.data;
  const { ml, mg, mgDl } = run.samples[0];
  const peak = Math.max(...glucose.slice(0, 81));
  return { start, peak, peakAt: glucose.indexOf(peak), at80: glucose[80], ml, mg, mgDl };
}
function check(gains) {
  return gains.map(([a, b]) => {
    const D = solver(a, b);
    const runs = [480, 1330].map((start) => trial(D, start));
    if (a === 0 && b === 0) assert.deepEqual(runs[0], { ...runs[1], start: 480 });
    return { a, b, runs };
  });
}
if (require.main === module)
  process.stdout.write(JSON.stringify(check(JSON.parse(fs.readFileSync(0, 'utf8')))) + '\n');
else module.exports = { check };
