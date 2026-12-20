'use strict';
const check = require('node:assert/strict');
for (const name of [
  'food_data',
  'foods',
  'dynamics',
  'prompt',
  'rollout_data',
  'rollout',
  'replay',
  'proposals',
  'plan_ledger',
]) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
}
const { PlanLedger: L, Rollout: G, ScenarioPrompt: T, SensorReplay: R, Proposals: P } = globalThis.HWMStudio;
const csv = (...s) => [L.CSV, ...s, ''].join('\r\n');
const v1 = '-180,1,1,-120,walk,20,,,';
const v2 = '-145,1,2,-90,walk,20,,,';
const v3 = '-86,1,3,,cancel,,,,';
const meal = '-175,2,1,-132,meal,,60,12,28';
const ordered = csv(v1, meal, v2, v3);
const ledger = L.parse(ordered);
check.deepEqual(ledger, L.parse(csv(v3, v2, meal, v1)));
check.equal(L.csv(ledger), ordered);
check.equal(L.csv(ledger, -155), csv(v1, meal));
check.ok(Object.isFrozen(ledger) && ledger.every(Object.isFrozen));
check.deepEqual(L.visible(ledger, -181).released, []);
check.deepEqual(L.visible(ledger, -181).current, []);
check.equal(L.visible(ledger, -180).current[0].start, -120);
check.equal(L.visible(ledger, -150).current.length, 2);
check.equal(L.visible(ledger, -145).current.at(-1).start, -90);
check.equal(L.visible(ledger, -87).current.length, 1);
check.equal(L.visible(ledger, -86).current.length, 0);
check.equal(L.visible(ledger, -85).released.length, 4);
check.deepEqual(L.schedule(ledger, -180)[12], { ...P.blank(), walk: 1, activity_known: true });
check.deepEqual(L.schedule(ledger, -180)[9], P.blank());
check.equal(L.schedule(ledger, -150)[3].protein, 28);
check.equal(L.schedule(ledger, -150)[6].walk, 1);
check.equal(L.schedule(ledger, -120)[6].walk, 1);
check.equal(L.schedule(ledger, -120)[0].walk, undefined);
check.equal(L.schedule(ledger, -87)[3].walk, 0.4);
check.ok(
  L.schedule(ledger, -86).every((b) =>
    G.encode(0, b)
      .slice(2)
      .every((v) => v === 0),
  ),
);
check.deepEqual(L.changes(L.parse(csv(v1, meal, v2)), -86, [{ kind: 'cancel' }], 1), ledger);
check.throws(() => L.changes(ledger, -140, [{ kind: 'cancel' }], 1), /revision/);
const extra = L.changes(ledger, -180, [{ kind: 'meal', start: -135 }]);
const unknown = L.schedule(extra, -150)[3];
check.equal(unknown.meals_known, true);
check.equal(unknown.dose_known, false);
check.deepEqual([unknown.carb, unknown.fat, unknown.protein], [0, 0, 0]);
const two = L.changes(ledger, -180, [{ kind: 'meal', start: -134, carb: 99, fat: 10, protein: 8 }]);
check.equal(L.schedule(two, -150)[3].carb, 159);
check.ok(L.capped(L.schedule(two, -150)));
check.ok(!L.capped(L.schedule(two, -90)));
const after = L.parse(csv(v1, '-175,2,1,-100,cycle,20,,,'));
check.equal(L.schedule(after, -121)[4].cycle, 0.8);
check.equal(L.schedule(after, -121)[4].walk, 0.2);
check.throws(() => L.parse(csv(v1, '-175,2,1,-101,cycle,20,,,')), /overlap/);
const switchOrder = L.parse(csv(v1, '-150,5,1,-120,run,10,,,', '-150,1,2,,cancel,,,,'));
check.equal(L.schedule(switchOrder, -150)[6].run, 1);
check.equal(L.schedule(switchOrder, -150)[6].walk, undefined);
check.throws(() => L.parse(' '.repeat(1 + L.MAX_BYTES)), /format/);
check.throws(() => L.parse(csv()), /format/);
check.throws(() => L.parse(csv(v1).replace('plan_id', 'subject_id')), /format/);
for (const [name, rows] of [
  ['revision', [v1, v1]],
  ['revision', [v1, v3]],
  ['revision', [v1, '-180,1,2,-90,run,40,,,']],
  ['revision', [v1, '-95,1,2,-10,run,40,,,']],
  ['revision', [v1, v2, v3, '-60,1,4,-10,run,40,,,']],
  ['revision', ['-20,1,1,,cancel,,,,']],
  ['time', ['1,2,1,2,meal,,60,10,30']],
  ['time', ['-5,1,1,-6,run,30,,,']],
  ['time', ['-5,1,1,1500,walk,30,,,']],
  ['dose', ['-15,1,1,20,meal,,20,,0']],
  ['format', ['-15,1,1,20,run,101,1,,']],
  ['format', ['-15,1,1,20,sleep,0,,,']],
  ['format', ['-15,=1+2,1,20,sleep,30,,,']],
  ['kind', ['-15,1,1,20,<html>,30,,,']],
  ['kind', ['-15,1,1,20,observation,30,,,']],
  ['kind', ['-15,1,1,20,__proto__,30,,,']],
])
  check.throws(() => L.parse(csv(...rows)), new RegExp(name));
for (const lang of ['15분 뒤 20분 걷기', 'in 15 minutes walk for 20 minutes']) {
  const inputs = T.parse(lang, { start: 480 });
  const plan = L.changes([], -180, L.fromWorld(inputs.events, -180));
  check.equal(L.csv(plan), csv('-180,1,1,-165,walk,20,,,'));
}
const food = T.parse('초코파이 한 상자 먹고 30분 뒤 15분 걷기', { start: 480 });
const preview = L.changes([], -180, L.fromWorld(food.events, -180));
check.equal(preview[0].carb, 300);
check.equal(preview[1].start, -130);
check.ok(L.capped(L.schedule(preview, -180)));
check.throws(() => L.fromWorld([{ kind: 'void', at: 0 }], 0), /kind/);
const history = R.run(R.parse(R.template(1).replaceAll(',,', ',115,82')), 11);
const one = P.run(history, (at) => L.schedule(L.parse(csv(v1, meal)), at));
const all = P.run(history, (at) => L.schedule(ledger, at));
check.deepEqual(
  one.frames.filter((f) => f.at < -145),
  all.frames.filter((f) => f.at < -145),
);
check.notDeepEqual(one.byTime.get(-120).literal, all.byTime.get(-120).literal);
check.equal(all.byTime.get(-60).first, -1);
check.equal(all.byTime.get(-90).first, 0);
check.deepEqual(P.evaluations(history, one, 60, 1, -150), P.evaluations(history, all, 60, 1, -150));
