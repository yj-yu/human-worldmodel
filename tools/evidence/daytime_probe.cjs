// Compare the actual browser equations, not a reimplementation.
// The only optional substitutions are two declared diurnal gains.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const vm = require('node:vm');

// Key, reference, day, night, glucose duration, insulin duration,
// source area (0 total, 1 incremental), nominal meal protocol.
const arms = [
  ['alnaimi', 'Al-Naimi 2004', 780, 60, 180, 180, 0],
  ['biston', 'Biston 1996', 510, 1200, 180, 180, 1],
  ['bo', 'Bo 2017', 480, 1200, 180, 180, 0],
  ['gibbs_lo', 'Gibbs 2015', 480, 1200, 180, 180, 1, 'lower'],
  ['gibbs_hi', 'Gibbs 2015', 480, 1200, 180, 180, 1, 'higher'],
  ['gillo', 'Gil-Lozano 2015', 660, 1380, 180, 120, 1],
  ['holm_c', 'Holmback', 720, 0, 180, 180, 1, 'carbs'],
  ['holm_f', 'Holmback', 720, 0, 180, 180, 1, 'fat'],
  ['leung_g', 'Leung 2017', 480, 1200, 120, 0, 1, 'oral'],
  ['leung_lo', 'Leung 2017', 480, 1200, 180, 180, 1, 'lower'],
  ['owen', 'Owen 1996', 480, 1200, 180, 0, 1],
  ['van12', 'Van Cauter 1992', 480, 1200, 120, 120, 1],
  ['van6', 'Van Cauter 1992', 480, 1200, 120, 120, 1],
];
const control = { amount: 75, fat: 15, protein: 15, gi: 0.65, duration: 15 };
const menus = {
  mixed: control,
  lower: { ...control, gi: 0.45 },
  higher: { ...control, gi: 0.85 },
  carbs: { ...control, amount: 90, fat: 10 },
  fat: { ...control, amount: 45, fat: 30 },
  oral: { amount: 75, gi: 1, duration: 5, drinkRate: 2.5 },
};

const source = fs.readFileSync(
  path.join(__dirname, '../../src/human_worldmodel/studio3d/assets/hwm_dynamics.js'),
  'utf8',
);
const hash = crypto.createHash('sha256').update(source).digest('hex');
assert.equal(hash, '18fc36a0ab5b6ef96bbdf0fc624c3f23432b9059d900214e3a1d163b7a0af982');
function solver(sensitivity, release) {
  const wave = 'Math.cos((2 * Math.PI * (start + t - 570)) / 1440)';
  const a = '1 + 0.22 * ' + wave;
  const b = 'const release = 0.14 * positive(g - basal + (reference ? 4 : 0))';
  assert.equal(source.split(a).length, 2);
  assert.equal(source.split(b).length, 2);
  // The shipped pair is always loaded without editing the source.
  let js = source;
  if (sensitivity !== 0.22) js = js.replace(a, '1 + ' + sensitivity + ' * ' + wave);
  if (release !== 0) js = js.replace(b, b + ' * (1 + ' + release + ' * ' + wave + ')');
  const context = { Math, Number, Object, Array, Float64Array, Uint8Array, Set, Map };
  vm.runInNewContext(js, context, { filename: 'hwm_dynamics.js' });
  return context.HWMStudio.Dynamics;
}

function area(x, minutes, incremental, clip) {
  const from = incremental ? x[0] : 0;
  let y = 0;
  for (let t = 0; t <= minutes; t++) {
    const value = x[t] - from;
    y += (t === 0 || t === minutes ? 0.5 : 1) * (clip ? Math.max(0, value) : value);
  }
  return y;
}
function proxy(model, arm, settings = {}) {
  const [, , day, night, g, i, base, food = 'mixed'] = arm;
  const menu = settings.menu ?? menus[food];
  const meal = model.makeEvent('meal', 0, menu);
  const gt = settings.minutes ?? g;
  const it = i ? (settings.minutes ?? i) : 0;
  return [day, night].map((start) => {
    const { data } = model.plan({}, [meal], Math.max(gt, it), start);
    const glucose = area(data.glucose, gt, base, settings.clip);
    const insulin = it ? area(data.insulin, it, base, settings.clip) : null;
    return [glucose, insulin];
  });
}
const grid = [0, 0.055, 0.11, 0.165, 0.22, 0.275, 0.33];
const shifts = [-0.22, -0.165, -0.11, -0.055, 0, 0.055, 0.11, 0.165, 0.22];
const alternatives = {
  fixed120: { minutes: 120 },
  fixed240: { minutes: 240 },
  positive: { clip: true },
  common: { menu: control },
  small: { menu: { ...control, amount: 45 } },
  large: { menu: { ...control, amount: 105 } },
};
function calculate() {
  const scores = [];
  for (const action of grid)
    for (const release of shifts) {
      const model = solver(action, release);
      const simulations = arms.map((a) => proxy(model, a));
      if (action === 0 && release === 0) for (const [x, y] of simulations) assert.deepEqual(x, y);
      const row = { action, release, simulations };
      if (action === 0.22 && release === 0)
        row.variants = Object.fromEntries(
          Object.entries(alternatives).map(([name, opt]) => [name, arms.map((a) => proxy(model, a, opt))]),
        );
      scores.push(row);
    }
  return { hash, arms, menus, grid, shifts, alternatives, scores };
}
if (require.main === module) process.stdout.write(JSON.stringify(calculate()) + '\n');
else module.exports = { solver, area, proxy, menus, arms, calculate };
