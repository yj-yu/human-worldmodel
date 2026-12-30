'use strict';
const assert = require('node:assert/strict');
const dir = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const name of ['dynamics', 'tissue_signal', 'fruit_data', 'fruit_model', 'fruit_prompt']) {
  require(dir + name + '.js');
}
const { Dynamics: D, FruitModel: M, FruitData: A, FruitPrompt: P } = globalThis.HWMStudio;

assert.equal(P.request('스무디 마시고 20분 걷기'), null);
assert.equal(P.request('식후 실험').draft, '');
const sentence = '스무디 탄수화물 40g 식이섬유 6g 과당비 1.5 20분';
const user = { grams: 40, fiber: 6, ratio: 1.5, minutes: 20 };
for (const s of [
  '식후 실험 ' + sentence,
  '스무디 실험 탄수화물 40그램 식이섬유 6g 과당비 1.5 20분',
  'fruit trial smoothie 40 g carbs, 6 g fibre, ratio 1.5 over 20 min.',
]) {
  assert.deepEqual(P.read(P.request(s).draft), { channel: 'capillary', section: 'edit', row: user });
}
for (const s of [
  '느린 스무디 vs 기본 스무디',
  '스무디 대신 느린 섭취',
  'Slow smoothie versus smoothie',
  'pace',
]) {
  assert.deepEqual(P.read(s), { channel: 'capillary', section: 'contrasts', code: 'SLOW-PRODUCT' });
}
assert.deepEqual(P.read('센서 통과일'), { channel: 'sensor', section: 'meals', code: 'WHOLE' });
assert.equal(P.read('meter: glucose', 'sensor').channel, 'capillary');
assert.equal(P.read('손끝 채혈 스무디', 'sensor').channel, 'capillary');
assert.equal(P.read('스무디', 'sensor').channel, 'sensor');
assert.equal(P.read('CGM: blend vs whole').code, 'BLEND-WHOLE');
for (const [label, key] of [
  ['Glucose drink', 'CONTROL'],
  ['Slow smoothie', 'SLOW'],
  ['Smaller serving', 'DOSE'],
  ['Added inulin', 'FIBRE'],
  ['Whole fruit', 'WHOLE'],
]) {
  assert.equal(P.read('sensor ' + label + ' vs Standard smoothie').code, key + '-PRODUCT');
}
for (const s of [
  '',
  'CGM meter smoothie',
  '과일 40g',
  '통과일 vs 포도당',
  '스무디 31분',
  '스무디 12.5분',
  '스무디 2분 20분',
  '스무디 탄수화물 100g',
  '스무디 탄수화물 30g 5분 걷기',
  'smoothie 34g carbs in 1min',
  'smoothie 4g fibre or 6g',
  'smoothie ratio 1.23',
  '스무디 과당비 0.9',
  'smoothie -40g carbs',
  'x'.repeat(250),
]) {
  assert.throws(() => P.read(s), RangeError, s);
}
assert.throws(() => M.validate({}), RangeError);
for (const row of [{ grams: Infinity }, { fiber: 3 }, { minutes: 2.5 }, { ratio: NaN }]) {
  assert.throws(() => M.validate({ ...user, ...row }), RangeError);
}
assert.throws(() => M.study('meals', 'DOSE-PRODUCT'), RangeError);
assert.throws(() => M.study('contrasts', 'SLOW'), RangeError);
assert.throws(() => M.trial(user, 'wrong'), RangeError);
assert.throws(() => M.estimate(user, -1, 'sensor'), RangeError);
assert.throws(() => M.estimate(user, 11.1, 'capillary'), RangeError);
assert.throws(() => M.estimate(user, 121, 'sensor'), RangeError);

const original = D.plan({}, [D.makeEvent('meal', 80, { amount: 80 })], 720, 415);
const before = JSON.stringify(original);
const temporary = M.world(user, original);
assert.equal(temporary.start, 415);
assert.equal(temporary.n, 720);
assert.equal(temporary.events.length, 1);
assert.equal(temporary.events[0].amount, 46);
assert.equal(temporary.events[0].fiber, 6);
assert.equal(temporary.events[0].duration, 20);
assert.equal(temporary.events[0].at, 0);
assert.equal(JSON.stringify(original), before);
const edited = M.trial(user);
const ratio = M.trial({ ...user, ratio: 1.8 });
assert.deepEqual(edited.solver, ratio.solver);
assert.notDeepEqual(edited.corrected, ratio.corrected);
assert.equal(M.csv(edited).trim().split('\r\n').length, 122);
assert(!M.csv(edited).includes('corrected') && !M.csv(edited, true).includes('observed'));
assert(M.csv(edited, true).includes('exploration_full_fit,edit,capillary,0,'));
assert(!M.csv(edited, true).includes('direct'));
const clean = JSON.stringify(A);
const results = { meals: {}, contrasts: {}, edits: [] };
for (const channel of ['capillary', 'sensor']) {
  for (const [section, cases] of [
    ['meals', M.foods],
    ['contrasts', M.pairs],
  ]) {
    const output = (results[section][channel] = {});
    for (const id of cases) {
      const { paths, ...data } = M.study(section, id, channel);
      assert.equal(paths.length, id.split('-').length);
      assert.deepEqual(data.clock, [0, 15, 30, 45, 60, 90, 120]);
      const csv = M.csv(data);
      assert.equal(csv.trim().split('\r\n').length, 8);
      assert(csv.includes(`${section}_held_out,${id},${channel},120,`));
      assert(!csv.includes('exploration_full_fit'));
      output[id] = data;
    }
  }
  for (const row of [
    user,
    M.recipe('PRODUCT'),
    M.recipe('DOSE'),
    { grams: 30, fiber: 10, ratio: 1.2, minutes: 30 },
    { grams: 49, fiber: 9, ratio: 1.6, minutes: 11 },
  ]) {
    const { paths, ...data } = M.trial(row, channel);
    assert.equal(paths.length, 1);
    results.edits.push(data);
  }
}
assert.equal(JSON.stringify(A), clean);
console.log(JSON.stringify(results));
