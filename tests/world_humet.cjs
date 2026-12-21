'use strict';
const assert = require('node:assert/strict');
for (const key of [
  'food_data',
  'foods',
  'dynamics',
  'prompt',
  'humet_data',
  'humet_fit',
  'humet',
  'humet_prompt',
  'humet_chart',
  'humet_methods',
  'humet_external',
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
const R = globalThis.HWMStudio.HumetMethods;
assert.equal(P.request('대사 학습법 비교').methods, true);
assert.equal(P.request('HuMet loss comparison').methods, true);
assert.equal(P.request('대사 연속 학습 ' + text).trajectory, true);
assert.deepEqual(P.parse(P.request('metabolic rollout training formula, 2 pm cycling').text).plan, [
  'formula',
  'none',
  'cycling',
  'none',
]);
assert.throws(() => M.train(true, 1, 'invalid'), RangeError);
for (const target of [0, 1, 2]) {
  const result = R.paths(official, target);
  const state = { result, h: 3, index: 0, pitch: 0.3, yaw: 1 };
  const csv = R.csv(result).trim().split('\r\n');
  assert.equal(csv.length, 16);
  assert.ok(csv.every((row) => row.split(',').length === 10));
  assert.ok(csv[1].endsWith(',,,,'));
  assert.match(csv[4], /held_person/);
  const markup =
    R.readings(t, state) +
    R.metrics(t, state) +
    R.scores(t, state) +
    C.timeline(t, state, 255, 170) +
    C.phase(state, 255, 170).html;
  assert.doesNotMatch(markup, /undefined|NaN|Infinity/);
  assert.match(markup, /15\.32/);
  if (target === 0) close(result.trajectory[3][0], -0.73611164);
}
for (const penalty of M.penalties)
  for (const memory of [true, false]) {
    const m = M.train(memory, penalty, 'trajectory'),
      z = m.training;
    assert.ok(z.gradient_max <= 1e-5);
    assert.equal(z.iterations, z.losses.length - 1);
    assert.ok(z.losses.slice(1).every((v, i) => v <= z.losses[i]));
    if (!memory)
      assert.ok(
        m.weights
          .slice(-3)
          .flat()
          .every((x) => x === 0),
      );
    const read = JSON.parse(M.weightsFile(m));
    assert.deepEqual(read.weights, m.weights);
    assert.equal(read.trajectory_report_sha256, N.trajectory.report_sha256);
    const pair = make(),
      initial = M.compare(m, pair);
    const simulated = M.csv(initial, m, pair).trim().split('\r\n');
    assert.equal(simulated.length, 16);
    assert.ok(simulated[1].includes(',trajectory,'));
    assert.ok(simulated.every((row) => row.split(',').length === simulated[0].split(',').length));
    if (memory && penalty === 1) {
      close(z.losses[0], 320.6602137, 1e-5);
      close(z.losses.at(-1), 288.9551685, 1e-5);
      pair.A.plan[2] = pair.B.plan[2] = 'formula';
      const common = M.compare(m, pair);
      assert.equal(
        [...initial.clipped, ...common.clipped].reduce((a, b) => a + b),
        0,
      );
      assert.notDeepEqual(common.A, initial.A);
      initial.gap.flat().forEach((value, i) => close(common.gap.flat()[i], value));
    }
  }
assert.equal(JSON.stringify(N), before);

const ext = globalThis.HWMStudio.HumetExternal;
const transfer = require('../tools/evidence/humet_transfer_results.json');
assert.equal(P.request('대사 외부 시험').external, true);
assert.equal(P.request('metabolic transfer').external, true);
assert.equal(C.nearest(400, 372, 2), 2);
let reviewed = 0;
for (const [trial, contrast] of ['BE-BR', 'BE-FE', 'FE-BR', 'R-H'].entries()) {
  const cohort = trial === 3 ? transfer.water : transfer.exercise;
  const [b, a] = contrast.split('-').map((k) => cohort.arms.indexOf(k));
  const channels = trial === 3 ? 2 : 3;
  for (const [learner, rule] of ['trajectory', 'hourly', 'restart'].entries()) {
    const report = cohort.models[rule];
    const origin = '0'.repeat(channels);
    for (let v = 0; v < 2 ** channels; v++) {
      const mask = v.toString(2).padStart(channels, '0');
      const readMask = [...mask].map((k) => k === '1');
      if (channels === 2) readMask.push(true);
      for (let target = 0; target < 3; target++) {
        const result = ext.paths({ trial, learner, readMask, target });
        assert.equal(result.mask, mask);
        assert.equal(result.contrast, contrast);
        const selected = (rows, i) =>
          target === 1 ? rows[a][i] : target === 2 ? rows[b][i] : rows[b][i] - rows[a][i];
        for (let i = 0; i < channels; i++) {
          close(result.issued[1][i], selected(report.at_60.mean, i));
          close(result.updated[1][i], readMask[i] ? result.observed[1][i] : result.issued[1][i]);
          for (const [j, m] of [origin, mask].entries()) {
            close((j ? result.updated : result.issued)[2][i], selected(report.at_120[m].mean, i));
            const mae = !target
              ? report.contrasts[contrast].methods[m].mae
              : report.at_120[m].mae[target === 1 ? a : b];
            close(result.errors[j][target][i], mae[i]);
          }
        }
        assert.deepEqual(
          result.correction,
          [a, b].map((k) => report.raw_negative[mask][k][1]),
        );
        const state = { h: 1, index: channels - 1, result, yaw: 0.2, pitch: 0.5, train: false };
        const output = [
          C.timeline(t, state, 325, 200),
          C.phase(state, 325, 200).html,
          ext.readings(t, state),
          ext.metrics(t, state),
        ].join('');
        assert.doesNotMatch(output, /undefined|NaN|Infinity|16:00/);
        assert.match(output, /120분/);
        const rows = ext
          .csv(result)
          .trim()
          .split('\r\n')
          .map((row) => row.split(','));
        assert.equal(rows.length, 3 * channels + 1);
        assert.ok(rows.every((row) => row.length === rows[0].length));
        assert.equal(rows[channels + 1][12], '');
        close(Number(rows.at(-1)[13]), result.errors[1][target][channels - 1]);
        reviewed++;
      }
    }
  }
}
assert.equal(reviewed, 252);
assert.equal(JSON.stringify(N), before);

const script = P.parse('영양 음료, 13시 혈당 140, 14시 자전거');
assert.deepEqual(script, {
  plan: ['formula', 'none', 'cycling', 'none'],
  updates: [{ hour: 1, index: 0, value: 140 }],
});
assert.deepEqual(P.parse('Formula, 1 pm blood glucose 140, 2 pm cycling'), script);
assert.deepEqual(P.parse('영양 음료 마시고 한 시간 뒤 혈당 140 mg/dL, 한 시간 뒤 자전거'), script);
assert.deepEqual(P.parse('13시 혈당 138.7, 인슐린 0 µU/mL, 젖산 9 mg/dL'), {
  updates: [
    { hour: 1, index: 0, value: 138.7 },
    { hour: 1, index: 1, value: 0 },
    { hour: 1, index: 2, value: 9 },
  ],
});
for (const text of [
  '인슐린 30',
  '13시 혈당 121, 13시 혈당 139',
  '13시 혈당 140 mmol/L',
  '12시 인슐린 90',
  '16시 혈당 120',
  '13시 혈당 -1',
  '13시 혈당 144.5g',
  '13시 인슐린 30mg/dL',
  '13시 혈당 105, 인슐린 128',
  '13시 젖산 8, 12시 자전거',
  '13시 혈당 123.45, 14시 <script>',
  '13시 혈당 151.1.2',
  '1 pm insulin 1000',
  '13시 혈당 120, 두 시간 뒤 30분 자전거',
]) {
  const r = P.parse(text);
  assert.ok(r.error, text);
  assert.equal(r.plan, undefined);
  assert.equal(r.updates, undefined);
}
const fill = () => ({ A: M.fresh('A'), B: M.fresh('B') });
const single = M.train();
for (const row of [
  { gain: 1.1, readings: [null, null, null] },
  { gain: -1, readings: [100, 5, 8] },
  { gain: 0.5, readings: [101, NaN, 5] },
  { gain: 0.5, readings: [101, 5, 61] },
  { gain: 1, readings: [100, , null] },
  { gain: 1, readings: [111, 1] },
  null,
]) {
  const v = fill();
  v.B.updates[0] = row;
  assert.throws(() => M.compare(single, v), RangeError);
}
for (const obj of ['hourly', 'trajectory']) {
  const model = M.train(true, 1, obj);
  const v = fill();
  const w = M.weightsFile(model);
  v.B.plan = script.plan.slice();
  const start = M.compare(model, v);
  assert.equal(start.applied, false);
  v.B.updates[0].readings[0] = 140;
  const full = M.compare(model, v);
  assert.deepEqual(full.prior.B, start.B);
  assert.deepEqual(full.B.slice(0, 2), start.B.slice(0, 2));
  assert.equal(full.inputs.B[1][0], 140);
  close(full.B[2][0], obj === 'hourly' ? 103.049 : 99.654, 0.001);
  for (const channel of [0, 1, 2]) {
    close(full.B[2][channel] - start.B[2][channel], full.terms[2][5][channel]);
  }
  v.B.updates[0].gain = 0.5;
  const half = M.compare(model, v);
  close(half.B[2][0], (full.B[2][0] + start.B[2][0]) / 2);
  const chart = { h: 2, result: half, train: true, index: 0, pitch: 0.55, yaw: 1.2 };
  for (const out of [C.timeline(t, chart, 412, 210), C.phase(chart, 412, 210).html]) {
    assert.match(out, /data-correction="B"/);
    assert.match(out, /data-original="B"/);
    assert.doesNotMatch(out, /NaN|Infinity|undefined/);
  }
  v.B.updates[0].gain = 0;
  assert.deepEqual(M.compare(model, v).B, start.B);
  v.B.updates[0].gain = 1;
  v.B.updates[1].readings[1] = 0;
  const later = M.compare(model, v);
  assert.deepEqual(later.B.slice(0, 3), full.B.slice(0, 3));
  assert.equal(later.inputs.B[2][1], 0);
  assert.notEqual(later.B[3][1], full.B[3][1]);
  assert.equal(w, M.weightsFile(model));
  const lines = M.csv(later, model, v)
    .trim()
    .split('\r\n')
    .map((row) => row.split(','));
  assert.equal(lines[8][lines[0].indexOf('B_reading')], '0.00000000');
  assert.equal(lines[8][lines[0].indexOf('A_reading')], '');
  assert.equal(lines[8][lines[0].indexOf('B_next_input')], '0.00000000');
  assert.deepEqual(later.A, start.A);
  v.A = structuredClone(v.B);
  assert.ok(
    M.compare(model, v)
      .terms.flat(2)
      .every((x) => x === 0),
  );
}
for (const obj of ['hourly', 'trajectory'])
  for (const memory of [false, true])
    for (const penalty of M.penalties) {
      const model = M.train(memory, penalty, obj);
      for (let mask = 1; mask <= 7; mask++)
        for (let draw = 1; draw <= 3; draw++)
          for (const gain of [0, 0.1, 0.5, 0.9, 1]) {
            const v = fill();
            const baseline = M.compare(model, v);
            for (let j = draw - 1; j < 3; j++) {
              for (const [s, k] of M.sides.entries())
                v[k].updates[j] = {
                  gain,
                  readings: M.limits.map((range, i) => ((mask >> i) & 1 ? range[(s + j + i) % 2] : null)),
                };
            }
            const changed = M.compare(model, v);
            assert.deepEqual(changed.prior.A, baseline.A);
            assert.deepEqual(changed.prior.B, baseline.B);
            for (const k of M.sides)
              assert.deepEqual(changed[k].slice(0, draw + 1), baseline[k].slice(0, draw + 1));
            for (const [h, row] of changed.gap.entries())
              row.forEach((v, i) =>
                close(
                  changed.terms[h].reduce((sum, r) => sum + r[i], 0),
                  v,
                ),
              );
          }
    }
assert.equal(JSON.stringify(N), before);
