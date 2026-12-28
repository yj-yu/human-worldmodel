// Prespecified Bath histories, no post-dose observations in this process.
// The turnover grid changes only the tag. The physical day is solved once.
'use strict';
const assets = '../../src/human_worldmodel/studio3d/assets/';
for (const file of ['dynamics', 'specimen', 'oral_label']) require(assets + 'hwm_' + file + '.js');
const { Dynamics: D, OralLabel: L } = globalThis.HWMStudio,
  e = D.makeEvent;
const profile = { age: 23, mass: 76.3, height: 180, fitness: 53, glucose: 91, renal: D.kidney() };
function history(key) {
  const events = [];
  if (key !== 'FE') events.push(e('meal', 0, { amount: 65, protein: 19, fat: 11, gi: 0.69, duration: 10 }));
  if (key !== 'BR') events.push(e('ergometer', 120, { amount: 159, duration: 60 }));
  events.push(e('meal', 180, { amount: 75, gi: 1, duration: 5, drinkRate: 2.5 }));
  const run = D.plan(profile, events, 300);
  const s = L.source(run, key === 'FE' ? 0 : 1);
  if (s.label.slice(0, 181).some((x) => x !== 0) || !(s.label[181] > 0) || s.meal.amount !== 75)
    throw Error('Intervention time');
  if (process.argv[2] === '--endpoint-maps') {
    // An optional post-hoc analysis. The original grid output is unchanged.
    const endpoints = [0, 5].map((r) => {
      const v = L.solve(s, r);
      return Array.from({ length: 120 }, (_, j) => {
        const t = j + 181;
        const { h, f } = L.minute(s.pool[t - 1], s.pool[t], v.supply[t], v.sink[t], s.label[t], 0);
        if (Math.abs(f + h * v.fraction[t - 1] - v.fraction[t]) > 1e-13) throw Error('Affine map');
        return [h, f];
      });
    });
    return { key, endpoints };
  }
  const grid = Array.from({ length: 101 }, (_, j) => {
    const v = L.solve(s, j / 20);
    const fraction = [],
      memory = [];
    let retention = 1;
    for (let m = 1; m <= 120; m++) {
      if (m > 30) retention *= v.h[m + 180];
      if (m % 10 !== 0) continue;
      fraction.push(v.fraction[m + 180]);
      if (m > 30) memory.push(retention);
    }
    return { fraction, memory };
  });
  return { key, grid };
}
console.log(JSON.stringify(['BR', 'FE', 'BE'].map(history)));
