/* Frozen 75 g experiments. No fitted constants, network or personal data.
 * For the choice of endpoints see COLLECTION_PROTOCOL.md. */
'use strict';
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const release = '8f7776cff0c0988726419b7904bfb4b9bec261bd';
const dir = join(__dirname, '../../src/human_worldmodel/studio3d/assets');
const hashes = {
  dynamics: '90796ff79d5a3be589510899f87f8ce850c9b24a38ffbe56573a630ecd21a0e4',
  transit: 'f478b0ce6de0271be5a653dd07670c62d3554ff81163756b27b786fd2bbbc929',
  transit_data: 'ee24ea853b42a7d0de7eb4dc7e77c819332f2b6fc86c7ae9e59c427ad63318b5',
};
for (const [key, hash] of Object.entries(hashes)) {
  const path = key === 'dynamics' ? join(__dirname, 'frozen/hwm_dynamics.js') : join(dir, 'hwm_' + key + '.js');
  assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'), hash, key);
  require(path);
}
require(join(dir, 'hwm_collection.js'));
const { Dynamics: D, Transit: T, TransitData: data, Collection: C } = globalThis.HWMStudio;
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const near = (a, b, tol = 1e-8) => assert(Math.abs(a - b) < tol, a + ' vs ' + b);
const profile = { mass: 76, height: 180, age: 23, fitness: 53, glucose: 90 };
const e = D.makeEvent;
const solution = e('meal', 0, { amount: 75, gi: 1, drinkRate: 2.5, duration: 5 });
const food = e('meal', 5, { amount: 7.5, gi: 0.65, duration: 10, fat: 20, protein: 22.5 });
function simulate(visits, { water = 300, renal = {}, mixed = false } = {}) {
  const events = [solution];
  if (water) events.push(e('water', 0, { amount: water, duration: 5 }));
  if (mixed) events.push(food);
  for (const t of visits) events.push(e('void', t, { amount: 100 }));
  const end = visits.at(-1);
  const body = D.metabolism(D.plan({ ...profile, renal: { initial: 0, ...renal } }, events, end + 1, 660));
  const r = body.renal;
  const { delay, initial, background } = r.settings;
  assert(r.coupled);
  assert.deepEqual(
    r.samples.map((x) => x.at),
    visits,
  );
  const samples = r.samples.map(({ at, ml, mg, mgDl }) => ({ at, ml, mg, mgDl }));
  let formed = 0,
    excreted = 0,
    removedMl = 0,
    removedMg = 0;
  const drink = body.rows[0];
  const appearance = drink.absorbed.map((x) => x * D.systemicFraction);
  for (let t = 0; t <= end; t++) {
    formed += r.formed[t];
    excreted += r.excreted[t];
    removedMl += r.voided[t];
    removedMg += r.released[t];
    near(initial + delay * background + formed, removedMl + r.volume[t] + r.transitVolume[t]);
    near(r.initialMass + delay * r.baseline + excreted, removedMg + r.mass[t] + r.transitMass[t]);
    near(drink.consumed[t], drink.stomach[t] + drink.intestine[t] + drink.absorbed[t]);
    near(drink.consumed[t], Math.min(t, 5) * 15);
    assert(appearance[t] >= 0 && appearance[t] <= 75 * D.systemicFraction + 1e-8);
    if (!mixed) near(appearance[t], body.mass.systemic[t]);
  }
  near(removedMl, sum(samples.map((x) => x.ml)));
  near(removedMg, sum(samples.map((x) => x.mg)));
  for (const sample of samples) near(sample.mgDl, (100 * sample.mg) / sample.ml);
  const glucose = body.data.glucose.subarray(0, end + 1);
  const peak = Math.max(...glucose);
  const urine = {
    waterInputMl: water,
    settings: r.settings,
    initialMg: r.initialMass,
    excretedMg: excreted,
    inTransitMg: r.transitMass[end],
    peakMgDl: peak,
    peakAt: glucose.indexOf(peak),
    samples,
    combined: { mg: removedMg, ml: removedMl, mgDl: (100 * removedMg) / removedMl },
  };
  return { urine, appearance, glucose: glucose.map((x) => x - profile.glucose) };
}
// Step the exact same model to 360. Match each browser state at 0..120.
function extended(method) {
  const theta = data.weights[method],
    design = [1, 0, 0];
  const orig = T.predict(theta, design);
  const model = T.parameters(theta, design);
  let s = T.initial();
  const appearance = [],
    glucose = [];
  for (let t = 0; t <= 360; t++) {
    const inTransit = sum(s.pools);
    near(s.consumed, Math.min(t, 5) * 15);
    near(inTransit + s.appeared + s.unassigned, s.consumed);
    assert(s.pools.every((x) => x >= 0) && s.appeared >= 0 && s.appeared <= 75 * model.fraction + 1e-8);
    const next = T.advance(model, s, t < 5 ? 15 : 0);
    if (t <= 120) {
      for (const k of ['glucose', 'appeared', 'consumed', 'unassigned']) near(orig[k][t], s[k]);
      near(orig.inTransit[t], inTransit);
      near(orig.rate[t], next.appeared - s.appeared);
    }
    appearance.push(s.appeared);
    glucose.push(s.glucose);
    s = next;
  }
  return { appearance, glucose, limitG: 75 * model.fraction };
}
const plasma = 18.0182,
  urineConversion = 18.0156;
function amount(diff, increasePct) {
  const g = (100 * diff) / increasePct;
  return {
    controlG: g,
    controlRoundingG: [(100 * (diff - 0.05)) / (increasePct + 0.05), (100 * (diff + 0.05)) / (increasePct - 0.05)],
    otherG: g + diff,
  };
}
const observedDrink = {
  60: { ...amount(6.4, 51.6), controlDeltaMgDl: (8.4 - 5.2) * plasma, otherDeltaMgDl: (10 - 5.4) * plasma },
  120: { ...amount(10.7, 53.2), controlDeltaMgDl: (7.9 - 5.2) * plasma, otherDeltaMgDl: (8.9 - 5.4) * plasma },
};
const observedMeal = {
  g120: 57,
  g360: 79,
  fraction120: 57 / 79,
  geometricRatios: [381 / 1018, 723 / 1018],
  urineUpperExclusiveMg: 200,
};
function drinkResult({ appearance, glucose }) {
  return Object.fromEntries(
    [60, 120].map((t) => [
      t,
      {
        g: appearance[t],
        differenceG: appearance[t] - observedDrink[t].controlG,
        deltaMgDl: glucose[t],
        differenceMgDl: glucose[t] - observedDrink[t].controlDeltaMgDl,
      },
    ]),
  );
}
function mealResult({ appearance, limitG }) {
  const [g60, g120, g360] = [60, 120, 360].map((t) => appearance[t]);
  const fraction60 = g60 / g360,
    fraction120 = g120 / g360;
  return {
    limitG,
    g60,
    g120,
    g360,
    difference120G: g120 - 57,
    difference360G: g360 - 79,
    fraction60,
    fraction120,
    differenceFraction120: fraction120 - observedMeal.fraction120,
    differencesFromGeometric: [fraction60 - 381 / 1018, fraction120 - 723 / 1018],
  };
}
function checkPath(points) {
  const r = C.collect(points);
  // Independent midpoint integration on 1/1000 min steps including
  // pre-window arrivals. Explicitly write the two positive parts.
  const q = 1000,
    width = 2 * (33700 / 139 - 190);
  let fine = 5 * points[0][1] * 1.2 * 0.0003;
  for (let j = 1; j < points.length; j++) {
    const [a, ga] = points[j - 1],
      [b, gb] = points[j];
    for (let i = 0; i < (Math.min(b, 115) - a) * q; i++) {
      const g = ga + ((gb - ga) * (i + 0.5)) / ((b - a) * q);
      const excess = (Math.max(0, g - 190) ** 2 - Math.max(0, g - 190 - width) ** 2) / (2 * width);
      fine += (1.2 * (0.0003 * g + 0.9997 * excess)) / q;
    }
  }
  near(r.collected, fine, 1e-6);
  return { points, mg: r.collected, ml: r.waterTotal, mgDl: r.mgDl, belowThresholdBoundMg: r.bound };
}
const fasted = simulate([360]);
const mixed = simulate([120, 360], { mixed: true });
const single = simulate([360], { mixed: true });
for (const k of ['mg', 'ml', 'mgDl']) near(mixed.urine.combined[k], single.urine.combined[k]);
for (let t = 0; t <= 360; t++) near(mixed.appearance[t], fasted.appearance[t]);
const drinks = { body: drinkResult(fasted) };
const meal = { body: mealResult({ ...mixed, limitG: D.systemicFraction * 75 }) };
for (const method of ['glucose', 'first', 'joint']) {
  const trial = extended(method);
  drinks[method] = drinkResult(trial);
  meal[method] = mealResult(trial);
}
const settings = {
  reference: {},
  lowerThreshold: { renal: { threshold: 171 } },
  noTrace: { renal: { trace: 0 } },
  noDelay: { renal: { delay: 0 } },
  longerDelay: { renal: { delay: 15 } },
  higherFiltration: { renal: { filtration: 180 } },
  initialContents: { renal: { initial: 100 } },
  noWater: { water: 0 },
  lessWater: { water: 150 },
};
const rows = (n, variants) => Object.fromEntries(variants.map((k) => [k, simulate([n], settings[k]).urine]));
const a = [0, 5 * plasma],
  b = [120, 5.5 * plasma];
const result = {
  release,
  hashes,
  profile,
  drink: { observed: observedDrink, simulated: drinks },
  meal: { observed: observedMeal, simulated: meal, urine: mixed.urine, singleSample: single.urine.combined },
  mass120: {
    observed: { n: 3243, medianMg: 20, quartilesMg: [6.3, 48] },
    simulated: rows(120, Object.keys(settings)),
  },
  concentration210: {
    observed: [
      [22, 0.31, 0.24],
      [34, 0.19, 0.06],
    ].map(([n, mean, sem]) => ({ n, meanMgDl: mean * urineConversion, semMgDl: sem * urineConversion })),
    simulated: rows(210, ['reference', 'lessWater', 'noWater']),
  },
  paths: {
    linear: checkPath([a, b]),
    peak: checkPath([a, [60, 210], b]),
    boundFixedTraceDefaultMg: 120 * 1.2 * 190 * 0.0003,
    boundFixedTraceAllFlowsAndThresholdsMg: 120 * 1.8 * 230 * 0.0003,
  },
};
const raw =
  JSON.stringify(
    result,
    (_, x) => {
      if (typeof x !== 'number') return x;
      assert(Number.isFinite(x));
      return Number(x.toFixed(6));
    },
    2,
  ) + '\n';
if (process.argv[2] === '--check') {
  assert.equal(raw, readFileSync(join(__dirname, 'collection_results.json'), 'utf8'));
  console.log('Verified frozen curves, urine balance, quadrature and reported endpoints.');
} else {
  assert.equal(process.argv.length, 2);
  process.stdout.write(raw);
}
