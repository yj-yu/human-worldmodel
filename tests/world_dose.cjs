'use strict';
const assert = require('node:assert/strict');
for (const name of 'food_data foods dynamics prompt rollout_data cue rollout rollout_world session sensor_gru composition_data composition composition_world issued_forecast dose_data dose_world dose_chart'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { Dynamics: D, Foods: F, DoseWorld: M, DoseChart: C, IssuedForecast: I } = globalThis.HWMStudio;
const e = D.makeEvent;
const ko = (s) => s;

const run = D.plan(
  {},
  [
    e('meal'),
    e('walk', 30, { duration: 15 }),
    e('meal', 45, F.meal([F.entry('pie', 1, 'box')])),
    e('water', 67),
    e('void', 125),
  ],
  360,
  480,
);
const ctx = M.prepare(run, 2);
const whole = M.row(ctx, 300),
  partial = M.row(ctx, 50),
  without = M.row(ctx, 0);
assert.deepEqual(M.request('식사량 비교 초코파이 한상자'), {
  dose: true,
  text: '초코파이 한상자',
  source: '식사량 비교 초코파이 한상자',
});
assert.equal(M.request('compare portions: rice').text, 'rice');
assert.equal(M.request('식사량 비교하기'), null);
assert.equal(M.request('식사량 2배'), null);
assert.equal(M.request('prefix meal size experiment'), null);
assert.equal(M.request('meal size experiment: ' + 'x'.repeat(3000)), null);
assert.deepEqual(M.options(run), [0, 2]);
assert.throws(() => M.prepare(run, 1), /meal/);
assert.throws(() => ctx.plan(999), /quantity/);
assert.deepEqual(
  ctx.portions.map((p) => p.amount),
  [25, 50, 300],
);
assert.equal(ctx.choices.at(-1), 321);
assert.deepEqual(whole.bin.raw, [300, 84, 24]);
assert.deepEqual(whole.bin.used, [150, 60, 24]);
assert.deepEqual(partial.bin.raw, [50, 14, 4]);
assert.equal(whole.item.duration, 20);
assert.equal(partial.item.duration, 20);
assert.deepEqual(whole.bin.training, { bins: 3, people: 2 });
assert.deepEqual(partial.bin.training, { bins: 573, people: 56 });
assert.equal(whole.sample.at, 125);
assert.equal(whole.portions, 12);
assert.equal(partial.portions, 2);
assert.equal(whole.count, 1);
assert.equal(without.count, 0);
assert.equal(whole.bin.both, true);
assert.equal(partial.bin.changed, false);
assert.equal(M.band(0), 0);
assert.equal(M.band(124.99), 4);
assert.equal(M.band(125), 5);
assert.equal(M.band(150), 5);
assert.equal(M.band(150.01), 6);
assert.equal(M.band(300), 7);
for (const g of [NaN, -1, Infinity]) assert.throws(() => M.band(g), /amount/);
assert.equal(whole.sample.weightVolumePct, whole.sample.mgDl / 1000);
assert.ok(whole.sample.weightVolumePct > partial.sample.weightVolumePct);
assert.deepEqual(ctx.plan(300).events, run.events);
assert.deepEqual(
  ctx.plan(50).events.filter((_, i) => i !== 2),
  ctx.plan(0).events,
);
const same = M.pair(ctx, 50, 300, 80, 'voided');
assert.equal(same.tick, 125);
assert.equal(same.issued.at, 45);
assert.equal(same.reissued.at, 75);
assert.throws(() => M.pair(ctx, 50, 50, 60, 'hr'), /reference/);
assert.throws(() => M.pair(ctx, 50, 0, 90, 'glucose'), /target/);
const rows = I.rows(same.issued, same.preview.after, same.preview.before, same.reissued);
for (const h of [60, 120]) {
  const cur = rows[h / 5 - 1];
  for (const [i, source] of [whole, partial].entries()) {
    assert.deepEqual(source.targets[h].first, cur.issued[i]);
    assert.deepEqual(source.targets[h].new, cur.update[i]);
    assert.deepEqual(source.targets[h].body, cur.body[i]);
    assert.deepEqual(source.targets[h].hold_new, rows[5].body[i]);
  }
}
// No new readings can affect either the first or clock-only estimate.
// Glucose and pulse in the future cannot change any forecast here.
const twin = ctx.plan(300);
twin.data.glucose.fill(170, 75);
twin.data.hr.fill(180, 75);
const late = M.score(twin, 45);
for (const key of ['new', 'clock', 'first', 'hold_new'])
  assert.deepEqual(late.targets[60][key], whole.targets[60][key]);
twin.data.glucose.fill(210, 45, 75);
const early = M.score(twin, 45);
for (const key of ['first', 'clock']) assert.deepEqual(early.targets[60][key], whole.targets[60][key]);
assert.notDeepEqual(early.targets[60].new, whole.targets[60].new);
assert.deepEqual(early.targets[60].hold_new[0], 210);
// A known dose at onset with all other components unspecified saturates
// exactly at the carbohydrate ceiling. The simulated body still changes.
const pure = M.prepare(D.plan({}, [e('meal', 5, { amount: 75 })], 150, 1390), 0);
const a = M.row(pure, 150),
  b = M.row(pure, 300);
for (const k of ['first', 'clock']) assert.deepEqual(a.targets[60][k], b.targets[60][k]);
assert.notDeepEqual(a.targets[60].body, b.targets[60].body);
assert.notDeepEqual(a.targets[60].new, b.targets[60].new);
const next = D.plan({}, [e('meal', 20), e('meal', 23, { amount: 90 }), e('meal', 25, { amount: 22 })], 150, 1390);
const multiple = M.row(M.prepare(next, 0), 90);
assert.equal(multiple.count, 2);
assert.equal(multiple.bin.raw[0], 180);
assert.equal(multiple.bin.changed, true);
const changed = M.prepare(D.plan({}, [e('meal', 1380)], 1440), 0);
assert.equal(changed.max, 60);
assert.equal(M.row(changed, 50).targets[120], undefined);
assert.equal(M.options(D.plan({}, [e('meal', 1381)], 1440)).length, 0);
for (const id of F.labels) {
  const item = e('meal', 7, F.meal([F.entry(id)]));
  const x = M.prepare(D.plan({}, [item], 150), 0);
  assert.deepEqual(x.plan(item.amount).events[0], item);
  assert.ok(x.choices.includes(item.amount));
  for (const g of [x.choices[0], x.choices.at(-1)]) {
    const r = x.selected(g);
    assert.equal(r.duration, item.duration);
    assert.equal(r.gi, item.gi);
    assert.equal(r.amount, g);
    F.check(r, r.items);
  }
}
const points = ctx.points.map((g) => M.row(ctx, g));
const data = M.csv([without, ...points], ctx.start, ctx.at)
  .trim()
  .split('\r\n')
  .map((x) => x.split(','));
assert.equal(data.length, 1 + 2 * (points.length + 1));
assert.ok(data.every((v) => v.length === data[0].length));
assert.equal(data[1][data[0].indexOf('training_bin_count')], '');
assert.equal(data[1].at(-1).length, 64);
assert.equal(C.training(whole.bin, ko).band, '≥300 g');
assert.ok(C.table(ko, without, whole, 120, 2, ['mgDl']).includes('mg/dL'));
for (const [i, keys] of [
  [0, M.keys],
  [1, ['first']],
  [2, ['weightVolumePct']],
  [2, ['ml']],
]) {
  const figure = C.chart(points, whole, partial, 120, i, keys, ko);
  assert.equal(figure.ceiling, i !== 2);
  assert.doesNotMatch(figure.html, /NaN|undefined|Infinity/);
}
assert.doesNotMatch(C.chart([a], a, a, 60, 0, ['first'], ko).html, /NaN|Infinity/);
