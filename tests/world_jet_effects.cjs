'use strict';
const assert = require('node:assert/strict');
for (const name of 'food_data foods dynamics specimen oral_label jet_clock jet_allocation jet_trace jet_files jet_branch body_response jet_effects'.split(
  ' ',
)) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
}
const { Dynamics: D, Foods: F, Jets: J, JetTrace: T, JetBranch: X, JetEffects: E } = globalThis.HWMStudio;
const e = D.makeEvent;
const subject = {
  mass: 71.92,
  height: 175,
  hr: 57.31,
  glucose: 88.9,
  fitness: 44,
  flow: 3.7,
  renal: D.kidney(),
};
const pie = e('meal', 0, F.meal([F.entry('pie', 1, 'box')]));
function setup(events = [pie, e('void', 80)], cfg = {}, options = {}) {
  const a = D.plan(subject, events, 210);
  const audit = D.metabolism(a);
  const plan = J.create(audit.renal, cfg);
  const lab = X.create(T.create(a, plan, { audit, ...options }));
  return lab;
}
function near(x, y, eps = 1e-8) {
  if (x === null || y === null) assert.equal(x, y);
  else assert.ok(Math.abs(x - y) < eps, x + ' ≠ ' + y);
}
function build(lab, patch) {
  const pair = lab.solve(patch);
  const fixed = JSON.stringify([pair.a.run.events, pair.b.run.events, pair.a.plan.cfg, pair.b.plan.cfg]);
  const job = E.create(lab, pair);
  const count = 2 ** job.keys.length;
  const steps = Math.max(0, count - 2);
  assert.equal(job.progress().count, count);
  for (let i = 0; i < steps; i++) {
    assert.deepEqual(job.progress(), { done: i + 2, count });
    assert.throws(() => job.at(4800), /pending/);
    assert.equal(job.advance(), i === steps - 1);
  }
  assert.equal(job.advance(), true);
  assert.deepEqual(job.progress(), { done: count, count });
  assert.equal(
    fixed,
    JSON.stringify([pair.a.run.events, pair.b.run.events, pair.a.plan.cfg, pair.b.plan.cfg]),
  );
  return { pair, job };
}
const lab = setup();
const { pair, job } = build(lab, { grams: 234, water: 350 });
assert.deepEqual(job.keys, ['grams', 'water']);
const { table, kind } = job.at(4800);
assert.equal(kind, 'cup');
const c = table.mgDl;
[5.975298, 4.666866, 3.259524, 2.545774].forEach((v, i) => near(c.values[i], v, 1e-6));
near(c.total, -3.42952436);
near(c.parts[0].share, -1.01109122);
near(c.parts[1].share, -2.41843314);
near(c.parts[0].alone, c.values[1] - c.values[0]);
near(c.parts[0].last, c.values[3] - c.values[2]);
near(c.parts[0].share, (c.parts[0].alone + c.parts[0].last) / 2);
near(table.ml.parts[0].share, 0);
near(table.mg.parts[1].share, 0);
near(table.ml.parts[1].share, 136.64176038);
near(table.glucose.parts[0].share, -22.47076359);
near(table.share.parts[0].share, -15.13305953);
const residual = job.at(4800, true);
assert.equal(residual.kind, 'residual');
for (const k of ['mgDl', 'share']) {
  assert.ok(residual.table[k].values.every((x) => x === null));
  assert.ok(residual.table[k].parts.every((p) => p.share === null));
}
near(residual.table.mg.total, 0);
assert.deepEqual(job.at(4800).table, table);
assert.equal(job.at(4800.05).kind, 'bladder');
assert.equal(job.at(4799.95).kind, 'bladder');
// Recreate each independent synthetic day, including all three changes.
// Check all six orders directly so the weights cannot self-validate.
const triple = build(lab, { grams: 234, water: 350, threshold: 135 });
const days = Array.from({ length: 8 }, (_, mask) => {
  const person = { ...subject, renal: D.kidney({ threshold: mask & 4 ? 135 : 190 }) };
  const items = [F.entry('pie', mask & 1 ? 6 : 12)];
  const events = [e('meal', 0, F.meal(items, 20))];
  if (mask & 2) events.push(e('water', 0, { amount: 350 }));
  events.push(e('void', 80));
  const run = D.plan(person, events, 210);
  const audit = D.metabolism(run),
    plan = J.create(audit.renal);
  return { run, plan, trace: T.create(run, plan, { audit }) };
});
const orders = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];
for (const t of [0, 2.8, 36.14878, 899.75, 4270, 4799.999, 4800, 4800.001, 9320, 12600]) {
  const row = triple.job.at(t);
  const arms = days.map((d) => X.read(d, t));
  for (const [k, { values, total, parts }] of Object.entries(row.table)) {
    const expected = arms.map((a) => (k === 'share' && a[k] != null ? a[k] * 100 : a[k]));
    values.forEach((x, i) => near(x, expected[i]));
    if (expected.includes(null)) {
      assert.ok(parts.every((p) => p.share === null));
      continue;
    }
    const means = [0, 0, 0];
    for (const order of orders) {
      let mask = 0;
      for (const i of order) {
        const next = mask | (1 << i);
        means[i] += (expected[next] - expected[mask]) / orders.length;
        mask = next;
      }
    }
    let sum = 0;
    for (let i = 0; i < 3; i++) {
      const part = parts[i];
      near(part.share, means[i]);
      near(part.alone, expected[1 << i] - expected[0]);
      near(part.last, expected[7] - expected[7 ^ (1 << i)]);
      near(
        part.steps.reduce((x, y) => x + y.weight, 0),
        1,
      );
      sum += part.share;
    }
    near(total, sum);
  }
}
const high = triple.job.at(4800).table.mgDl;
assert.ok(high.parts[2].share > 70 && high.parts[0].share < -49 && high.total > 6);
assert.notEqual(high.parts[0].share, triple.pair.at(4800).concentration.mass);
// A rounded recipe and a partial sample must use the original request
// in each crossed schedule, irrespective of total ingredient rounding.
const partial = setup(
  [
    e('meal', 0, F.meal([F.entry('pie', 3), F.entry('apple'), F.entry('bread')])),
    e('void', 80, { amount: 35 }),
  ],
  { mode: 'fill', share: 62, phaseL: 13, phaseR: 86 },
  { from: 0.2, to: 0.8, exchange: 0.45 },
);
const edit = { grams: 125.304, water: 210 };
const partialJob = build(partial, edit);
edit.grams = 30;
assert.equal(partialJob.pair.request.grams, 125.304);
for (const after of [true, false]) {
  const obs = partialJob.job.at(4800, after);
  assert.equal(obs.kind, after ? 'residual' : 'cup');
  for (const [mask, patch] of [
    {},
    { grams: 125.304 },
    { water: 210 },
    { grams: 125.304, water: 210 },
  ].entries()) {
    const check = partial.solve(patch).at(4800, after).b;
    for (const k of ['mgDl', 'marked', 'ml', 'glucose']) near(obs.table[k].values[mask], check[k]);
  }
}
const none = build(lab, {}),
  one = build(lab, { water: 350 }),
  omit = build(lab, { grams: 0, water: 350 });
assert.equal(none.job.at(4800).table.ml.parts.length, 0);
near(one.job.at(4800).table.ml.parts[0].share, table.ml.total);
near(omit.job.at(4800).table.marked.values[1], 0);
near(omit.job.at(4800).table.marked.values[3], 0);
// A and B are both possible at the event limit, but adding water to A
// before removing the meal would create an inadmissible combination.
const crowded = setup([pie, ...Array.from({ length: D.maxEvents - 1 }, (_, i) => e('void', 20 + 5 * i))]);
const both = crowded.solve({ grams: 0, water: 150 });
const unavailable = E.create(crowded, both);
assert.equal(unavailable.advance(), false);
assert.throws(() => unavailable.advance(), /count/);
assert.throws(() => unavailable.at(1200), /pending/);
assert.equal(both.b.run.events.length, D.maxEvents);
async function checkFile(x, after, expectedCount) {
  const [blob, name] = x.csv(4800, after);
  assert.equal(name, 'hwm-meal-effects.csv');
  const text = await blob.text();
  assert.ok(!/NaN|Infinity|null|undefined|person|\bpie\b|prompt|초코/u.test(text));
  const [h, ...rows] = text
    .trimEnd()
    .split('\r\n')
    .map((s) => s.split(','));
  assert.equal(rows.length, expectedCount);
  return rows.map((r) => {
    assert.equal(r.length, h.length);
    const obj = Object.fromEntries(h.map((k, i) => [k, r[i]]));
    assert.equal(obj.material, after ? 'residual' : 'cup');
    const flag = { grams: 1, water: 2, threshold: 4 }[obj.change];
    assert.equal(+obj.from_mask ^ flag, +obj.to_mask);
    if (after && obj.metric === 'target_mg_dl') {
      for (const k of ['before', 'after', 'increment', 'average_change', 'weighted_increment', 'b_minus_a'])
        assert.equal(obj[k], '');
    } else if (!after) {
      near(+obj.after - obj.before, +obj.increment);
      near(+obj.weight * obj.increment, +obj.weighted_increment);
    }
    return obj;
  });
}
(async () => {
  await checkFile(job, false, 24);
  const saved = await checkFile(triple.job, false, 72);
  await checkFile(triple.job, true, 72);
  const set = saved.filter((x) => x.metric === 'target_mg_dl');
  for (const part of high.parts)
    near(
      set.filter((x) => x.change === part.key).reduce((sum, r) => sum + Number(r.weighted_increment), 0),
      part.share,
    );
  const wet = build(lab, { water: 350, threshold: 139 });
  const rows = await checkFile(wet.job, false, 24);
  assert.deepEqual([...new Set(rows.map((x) => +x.to_mask))].sort(), [2, 4, 6]);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
