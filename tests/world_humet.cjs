'use strict';
const assert = require('node:assert/strict');
for (const key of [
  'food_data',
  'foods',
  'dynamics',
  'prompt',
  'humet_data',
  'humet',
  'humet_prompt',
  'humet_chart',
]) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + key + '.js');
}
const { Humet: M, HumetData: N, HumetPrompt: P, HumetChart: C } = globalThis.HWMStudio;
const table = require('../tools/evidence/humet_results.json');
const close = (a, b, eps = 1e-7) => assert.ok(Math.abs(a - b) < eps, a + ' ≠ ' + b);
const t = (x) => x;
const before = JSON.stringify(N);
const text = '영양 음료 마시고 두 시간 뒤 자전거';
assert.equal(P.request('일반 문장'), null);
assert.equal(P.request('대사 비교').train, false);
assert.equal(P.request('대사 학습 ' + text).text, text);
assert.equal(P.request('대사 학습 ' + text).train, true);
assert.equal(P.request('Metabolic lab ' + text).text, text);
for (const s of [
  text,
  '12시 영양 음료, 오후 2시 자전거 타기',
  '12:00 formula, 2 pm cycling',
  'formula then two hours later cycling',
]) {
  assert.deepEqual(P.parse(s), { plan: ['formula', 'none', 'cycling', 'none'] });
}
assert.deepEqual(P.parse('정오 포도당 음료, 한 시간 뒤 고지방 음료, 15시 한랭 자극').plan, [
  'glucose',
  'lipid',
  'none',
  'cold',
]);
for (const s of [
  '',
  '한랭 없는 건강',
  '포도당 50g',
  '영양 음료, 13시 체조',
  '밥',
  '자전거 10분',
  'formula, 12:00 cycle',
  'formula then 4 hours later cycle',
  '11:00 cold',
  '16:00 rest',
  'formula 14:30 cycle',
  '2 pm glucose, 1 pm cycling',
  'formula and',
  '<script>',
  'formula, insulin',
]) {
  assert.ok(P.parse(s).error, s);
  assert.equal(P.parse(s).plan, undefined, s);
}
const official = M.evaluated();
for (const k of ['memory', 'refit', 'gap']) {
  for (let h = 1; h <= 4; h++)
    for (let i = 0; i < 3; i++) {
      const study = table.held_person.level;
      close(official[k][h][i], (k === 'gap' ? study.observed : study.predicted[k])[h - 1][i]);
    }
}
const make = () => ({ A: M.fresh('A'), B: M.fresh('B') });
for (const memory of [true, false]) {
  const model = M.train(memory);
  const expected = table.all_person_demo_only.fits[memory ? 'memory' : 'refit'];
  assert.equal(expected.length, model.weights.length);
  model.weights.forEach((r, i) => r.forEach((x, j) => close(x, expected[i][j], 2e-7)));
  const weightFile = JSON.parse(M.weightsFile(model));
  assert.equal(weightFile.training_pairs, 300);
  assert.equal(weightFile.features.length, 17);
  assert.deepEqual(weightFile.weights, model.weights);
  assert.equal(weightFile.plan, undefined);
  const input = make();
  const first = M.compare(model, input);
  assert.ok(first.original);
  assert.notEqual(first.gap[3][0], official[memory ? 'memory' : 'refit'][3][0]);
  input.B.labs[0][0] += 10;
  const last = M.compare(model, input);
  assert.deepEqual(last.A, first.A);
  assert.equal(last.B[1][0] !== first.B[1][0], memory);
  if (!memory) assert.deepEqual(first.B, last.B);
  if (!memory) assert.ok(last.terms.every((terms) => terms[3].every((x) => x === 0)));
  input.B = M.fresh('A');
  const identical = M.compare(model, input);
  assert.ok(identical.gap.flat().every((v) => v === 0));
  assert.ok(identical.terms.flat(2).every((v) => v === 0));
  input.B.plan[2] = 'cycling';
  const edit = M.compare(model, input);
  assert.deepEqual(identical.A, edit.A);
  assert.deepEqual(identical.B.slice(0, 3), edit.B.slice(0, 3));
  assert.notDeepEqual(identical.B[3], edit.B[3]);
  const csv = M.csv(edit, model, input).trim().split('\r\n');
  assert.equal(csv.length, 16);
  assert.ok(csv.every((row) => row.split(',').length === csv[0].split(',').length));
  assert.equal(csv[10].split(',').at(-1), 'cycling');
  assert.ok(!M.csv(official, null, input).includes('cycling'));
}
for (const bad of [NaN, 0, -1, Infinity, 2]) assert.throws(() => M.train(true, bad), RangeError);
const bad = make();
bad.B.labs[1][1] = NaN;
assert.throws(() => M.compare(M.train(), bad), RangeError);
const actions = ['none', ...N.settings.events];
let samples = 0,
  limited = 0;
for (const penalty of M.penalties)
  for (const memory of [false, true]) {
    const model = M.train(memory, penalty),
      scenario = make();
    for (let i = 0; i < actions.length ** 4; i++) {
      scenario.B.plan = scenario.B.plan.map(
        (_, h) => actions[Math.floor(i / actions.length ** h) % actions.length],
      );
      const r = M.compare(model, scenario);
      if (r.clipped[1]) limited++;
      for (let hour = 0; hour <= 4; hour++) {
        for (let j = 0; j < 3; j++)
          close(
            r.gap[hour][j],
            r.terms[hour].reduce((acc, c) => acc + c[j], 0),
            1e-9,
          );
      }
      if (i % 61 === 0) {
        const state = { result: r, train: true, index: i % 3, h: i % 5, pitch: 0.3, yaw: i * 0.03 };
        for (const width of [255, 640]) {
          const svg = C.phase(state, width, 220).html + C.timeline(t, state, width, 220);
          assert.doesNotMatch(svg, /NaN|Infinity|undefined/);
          for (const x of r.A.concat(r.B)) assert.ok(x.every((v) => v >= 0 && Number.isFinite(v)));
        }
      }
      samples++;
    }
  }
assert.equal(samples, 10368);
assert.ok(limited > 0);
assert.equal(JSON.stringify(N), before);
console.log('Closed-loop schedules and fits', samples, 'with at least one floor in B', limited);
