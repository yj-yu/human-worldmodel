'use strict';
const assert = require('node:assert/strict');
for (const k of 'food_data foods dynamics specimen oral_label jet_clock jet_allocation jet_trace jet_files jet_branch'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
const { Dynamics: D, Foods: F, Jets: J, JetTrace: T } = globalThis.HWMStudio;
const e = D.makeEvent;
const profile = { mass: 71.92, height: 175, hr: 57.31, glucose: 88.9, fitness: 44, flow: 3.7 };
const pie = e('meal', 0, F.meal([F.entry('pie', 1, 'box')]));
const meal = e('meal', 0, { amount: 58, gi: 0.66, duration: 15 });
const make = (events = [pie, e('void', 80)], settings = {}, n = 210) =>
  D.plan({ ...profile, renal: D.kidney(settings) }, events, n);
const near = (a, b, eps = 1e-8) => assert(Math.abs(a - b) < eps, a + ' ≠ ' + b);
const base = make();
const audit = D.metabolism(base),
  plan = J.create(audit.renal),
  trace = T.create(base, plan, { audit });

const X = globalThis.HWMStudio.JetBranch;

const before = JSON.stringify([base.events, base.person, base.data, plan.cfg]);
const explorer = X.create(trace);
assert.equal(explorer.settings.unit, 39);
assert.equal(explorer.settings.grams, 468);
assert.ok(explorer.settings.max >= 468 && explorer.settings.max < 550);
assert.ok(explorer.solve({ grams: explorer.settings.max }).b.meal.fat <= 90);
assert.throws(() => explorer.solve({ grams: explorer.settings.max + 0.1 }), RangeError);
const same = explorer.solve({});
const sample = 4800;
assert.equal(same.a, same.b);
for (const k of X.columns) near(same.at(sample).delta[k], 0);
const pieHalf = e('meal', 0, F.meal([F.entry('pie', 6)], 20));
const half = explorer.solve({ grams: 234 });
const direct = make([pieHalf, e('void', 80)]);
assert.deepEqual(half.b.run.events, direct.events);
assert.deepEqual(half.b.run.data, direct.data);
assert.equal(half.b.meal.duration, 20);
assert.equal(half.b.meal.sugars, 84);
assert.equal(half.b.meal.amount, 150);
const water = explorer.solve({ water: 350 }).at(sample),
  result = half.at(sample);
near(result.a.glucose, 138.64235, 0.00001);
near(result.b.glucose, 116.171587, 0.00001);
near(result.a.mgDl, 5.975298, 0.00001);
near(result.b.mgDl, 4.666866, 0.00001);
near(result.a.share, 0.399971, 0.00001);
near(result.b.share, 0.24864, 0.00001);
near(result.b.marked, 1.903006, 0.00001);
assert.ok(water.b.ml > water.a.ml);
near(water.delta.mg, 0);
near(water.concentration.mass, 0);
near(water.concentration.volume, water.delta.mgDl);
near(result.concentration.volume, 0);
near(result.concentration.mass, result.delta.mgDl);
assert.equal(half.at(sample, true).concentration, null);
near(water.b.mgDl, 3.259524, 0.00001);
near(water.b.mgDl, (100 * water.b.mg) / water.b.ml);
assert.equal(half.at(sample).a.kind, 'cup');
assert.equal(half.at(sample, true).b.kind, 'residual');
assert.equal(half.at(sample + 0.1).a.kind, 'bladder');
for (const k of ['a', 'b']) {
  const q = half.at(sample, true)[k];
  near(q.ml, 0);
  near(q.mg, 0);
  assert.equal(q.mgDl, null);
  assert.equal(q.share, null);
}
assert.equal(half.at(sample, true).delta.mgDl, null);
const lower = explorer.solve({ threshold: 160 });
near(lower.at(sample).b.mgDl, 57.039415, 0.0001);
assert.deepEqual(lower.b.run.events, base.events);
assert.notEqual(lower.b.run.data.glucose[80], base.data.glucose[80]);
const missing = explorer.solve({ grams: 0 });
assert.equal(missing.b.trace, null);
assert.deepEqual(missing.b.run.events, [e('void', 80)]);
near(missing.at(sample).b.recovered ?? -1, -1);
near(missing.at(sample).b.mg, 6.56082);
near(missing.at(sample).b.marked, 0);
assert.ok(Math.abs(missing.at(sample).delta.mg + result.a.marked) > 0.2);
for (const params of [
  { grams: -1 },
  { grams: Infinity },
  { grams: NaN },
  { grams: 0.2 },
  { water: 1 },
  { water: 1501 },
  { threshold: 42 },
  { threshold: Infinity },
  { hour: 80 },
])
  assert.throws(() => explorer.solve(params), RangeError);
assert.equal(before, JSON.stringify([base.events, base.person, base.data, plan.cfg]));
// Edit only the selected meal, with two withdrawals, another meal, an
// asymmetric filling trigger, a partial source window and nonzero exchange.
function branch(list, index = 0) {
  const run = make(list);
  const audit = D.metabolism(run);
  const plan = J.create(audit.renal, { mode: 'fill', share: 62, phaseL: 13, phaseR: 86 });
  const selected = run.events.filter((x) => x.kind === 'meal')[index];
  const part = selected.duration && !selected.drinkRate ? { from: 0.2, to: 0.8 } : {};
  return X.create(T.create(run, plan, { index, ...part, exchange: 0.45, audit }));
}
const list = [
  meal,
  e('void', 46, { amount: 30 }),
  e('meal', 55, { ...pie }),
  e('void', 152, { amount: 73 }),
  e('meal', 180, { amount: 31 }),
];
const more = branch(list, 1);
for (const grams of [0, 39, 115.45]) {
  const pair = more.solve({ grams, water: 216, threshold: 181 });
  assert.deepEqual(pair.b.plan.cfg, pair.a.plan.cfg);
  assert.deepEqual(
    pair.b.run.events.filter((x) => x.at !== 55),
    list.filter((x) => x.at !== 55),
  );
  if (grams) {
    const z = pair.b.trace;
    assert.equal(z.v.r, 0.45);
    assert.equal(z.v.source.index, 1);
    assert.equal(z.v.source.from, 0.2);
    assert.equal(z.v.source.to, 0.8);
    near(z.v.source.meal.items[0].grams, grams);
  } else assert.equal(pair.b.trace, null);
  let series = pair.series();
  assert.equal(series.length, 213);
  for (const p of [...series, pair.at(140.52), pair.at(6387.1)]) {
    assert.ok(
      X.columns.every((k) => [p.a, p.b, p.delta].every((r) => r[k] === null || Number.isFinite(r[k]))),
    );
    near(p.a.balance, 0, 1e-6);
    near(p.b.balance, 0, 1e-6);
    if (!grams) near(p.b.marked, 0);
    if (p.a.ml > 0) near(p.a.mgDl * p.a.ml, 100 * p.a.mg);
    if (p.b.ml > 0) near(p.b.mgDl * p.b.ml, 100 * p.b.mg);
    assert.equal(p.a.kind, p.b.kind);
    if (p.delta.mgDl !== null) {
      near(p.concentration.mass + p.concentration.volume, p.delta.mgDl);
    } else assert.equal(p.concentration, null);
  }
  const pin = pair.at(9120);
  const rest = pair.at(9120, true);
  for (const k of ['a', 'b']) {
    near(pin[k].mg + rest[k].mg, pin[k].stored);
    near(pin[k].ml + rest[k].ml, pin[k].volume);
    near(pin[k].mgDl, rest[k].mgDl);
  }
  assert.deepEqual(pair.at(6123.124), pair.at(6123.124));
}
const partial = D.serve(pie, 7);
const partialPair = branch([partial, e('void', 80)]).solve({ grams: 81.9 });
assert.deepEqual(partialPair.b.meal, D.serve(pieHalf, 7));
near(partialPair.b.grams, 81.9);
const brew = e('meal', 0, { amount: 60, drinkRate: 2.1, duration: 11 });
const drink = branch([brew]).solve({ grams: 26 });
assert.deepEqual(drink.b.meal, { ...brew, amount: 26 });
const mix = e('meal', 0, {
  amount: 50,
  fat: 12,
  protein: 6,
  fiber: 5,
  sugars: 25,
  moisture: 140,
  gi: 0.5,
  duration: 17,
});
const reduced = branch([mix]).solve({ grams: 25 });
assert.deepEqual(reduced.b.meal, {
  ...mix,
  amount: 25,
  fat: 6,
  protein: 3,
  fiber: 2.5,
  sugars: 12.5,
  moisture: 70,
});
const full = branch([meal, ...Array.from({ length: D.maxEvents - 1 }, (_, i) => e('void', 20 + 5 * i))]);
assert.throws(() => full.solve({ water: 150 }), /count/);
assert.equal(full.solve({ grams: 0, water: 150 }).b.run.events.length, D.maxEvents);
// Numerical export resolves the cup/residual discontinuity, the exact
// sub-minute cursor and undefined values without copying user input.
(async () => {
  const [blob, name] = X.csv(half, { t: 4800, after: true }, { t: 4832.17, after: false });
  assert.equal(name, 'hwm-body-comparison.csv');
  const [header, ...rows] = (await blob.text())
    .trimEnd()
    .split('\r\n')
    .map((r) => r.split(','));
  assert.equal(rows.length, (210 + 1 + 1 + 1) * 2);
  assert.equal(new Set(header).size, header.length);
  assert.ok(rows.every((row) => row.length === header.length));
  const read = (r, k) => r[header.indexOf(k)];
  const exact = rows.filter((r) => read(r, 'cursor') === '1');
  assert.deepEqual(
    exact.map((r) => read(r, 'arm')),
    ['A', 'B'],
  );
  near(+read(exact[1], 'day_second'), 4832.17);
  const pins = rows.filter((r) => read(r, 'pinned') === '1');
  assert.equal(pins.length, 2);
  assert.ok(pins.every((r) => read(r, 'target_mg_dl') === '' && read(r, 'material') === 'residual'));
  const cups = rows.filter((r) => read(r, 'material') === 'cup');
  near(+read(cups[0], 'target_pct_wv'), result.a.mgDl / 1000);
  near(+read(cups[1], 'target_mg'), result.b.mg);
  near(+read(cups[1], 'marked_fraction'), result.b.share);
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
