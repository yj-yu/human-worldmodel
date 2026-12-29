'use strict';
const assert = require('node:assert/strict');
globalThis.HWMStudio = {};
for (const key of [
  'expiration_data',
  'expiration_model',
  'expiration_input',
  'expiration_chart',
  'expiration_python',
  'expiration_files',
])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + key + '.js');
const S = globalThis.HWMStudio,
  D = S.ExpirationData,
  M = S.ExpirationModel;
const all = [];
for (const [i, p] of D.profiles.entries()) {
  assert.equal(p.x.length, 10);
  assert.equal(p.priorX.length, 10);
  assert.equal(p.priorY.length, 50);
  assert.equal(M.support(p).any, false);
  const cases = [p, { ...p, x: p.x.map((v, k) => v * ([1, 3].includes(k) ? 0.912 : 1.05)) }];
  for (const [index, c] of cases.entries()) {
    const outputs = {};
    for (const method of M.methods) {
      const r = M.run(c, method);
      const once = M.predict(method, { ...c, y: Array(50).fill(22) });
      assert.deepEqual(once, r.estimate);
      assert.equal(r.trace.length, 61);
      assert.equal(r.trace[0], 0);
      for (let k = 0; k <= 60; k++) {
        const t = M.sample(r.trace, k / 10);
        assert(Math.abs(t.volume - r.trace[k]) < 1e-12);
        if (k < 60) assert(Math.abs(t.flow / 10 + r.trace[k] - r.trace[k + 1]) < 1e-12);
        if (k < 10) assert.equal(t.tail, null);
        if (k > 10) assert(t.predicted && t.volume >= r.trace[k - 1]);
      }
      outputs[method] = r.estimate;
    }
    all.push({ i, index, c, outputs });
  }
}
const p = D.profiles[3];
assert.deepEqual(M.predict('memory', p, { alpha: 0 }), M.predict('history', p));
assert.deepEqual(M.predict('blend', p, { blend: 1 }), M.predict('replay', p));
assert.deepEqual(M.predict('replay', p), M.predict('replay', { ...p, x: D.profiles[0].x }));
assert(M.support({ ...p, x: D.profiles[6].x }).any);
for (const x of [[], Array(11).fill(0.4), [NaN, ...p.x.slice(1)], Array(10).fill(4)]) {
  assert.throws(() => M.predict('joint', { ...p, x }));
}
assert.throws(() => M.predict('__proto__', p));
assert.throws(() => M.train('constructor', 0.1));
assert.throws(() => M.train('history', 0));
const penalties = D.penalties.map((value) =>
  Object.fromEntries(Object.keys(D.training).map((k) => [k, M.predict(k, p, { penalty: { [k]: value } })])),
);
const I = S.ExpirationInput,
  F = S.ExpirationFiles;
const ko = '강제 날숨, 직전 3.1L 이번 3.45L';
const en = 'forced expiration previous 3,100 ml now 3.45 litres';
assert(I.recognizes(ko) && I.recognizes(en) && I.recognizes('들이마시고 힘껏 숨을 내쉬어'));
for (const s of [
  '물 마시고 세게 숨을 내쉬어',
  '한 시간 뒤 강제 날숨',
  'walk 20 min then spirometry',
  'eat a meal and exhale hard',
  '호흡수',
  '커피 300ml',
])
  assert(!I.recognizes(s), s);
assert.deepEqual(I.parse(ko), I.parse(en));
assert.deepEqual(I.parse(ko), { previous: 3.1, current: 3.45 });
assert.equal(I.parse('기관지 기류 직전 3.2 리터').layer, 'tree');
assert.equal(I.parse('airway flow study').tab, 'study');
assert.equal(I.parse('날숨 실험 학습').tab, 'train');
assert.equal(I.parse('이번 3 L/s').error, 'volume');
assert.equal(I.parse('3.2L 3.5L').error, 'labels');
assert.equal(I.parse('이번 7L').error, 'volume');
assert.equal(I.parse('3100').error, 'units');
const initial = I.start();
const pair = I.apply(initial, I.parse(ko));
const sum = (v) => M.sum(v).toFixed(4);
assert.equal(sum(pair.inputs.x), '3.4500');
assert.equal(sum(pair.inputs.priorX), '3.1000');
const early = I.shape(pair, -0.8),
  late = I.shape(pair, 0.8);
assert.equal(sum(early.inputs.x), sum(late.inputs.x));
assert.deepEqual(early.inputs.priorY, late.inputs.priorY);
assert(early.inputs.x[9] < late.inputs.x[9]);
assert.deepEqual(M.run(early.inputs, 'replay').estimate, M.run(late.inputs, 'replay').estimate);
assert.notDeepEqual(M.run(early.inputs).estimate, M.run(late.inputs).estimate);
const run = M.run(pair.inputs);
assert.equal(run.trace[60].toFixed(3), '4.251');
const next = I.advance(pair, run);
assert.equal(next.step, 3);
assert.deepEqual(M.run(next.inputs).prior, run.trace);
const edited = I.edit(next, 1, 669);
assert.equal(edited.inputs.x[1], 0.669);
assert.notStrictEqual(next.inputs.x, edited.inputs.x);
assert.deepEqual(I.start(), initial);
assert.throws(() => I.edit(next, 10, 0));
assert.throws(() => I.edit(next, 1, -1));
assert.throws(() => I.shape(next, 1.001));
assert.throws(() => I.apply(next, I.parse('6.4L')));
assert.equal(
  S.ExpirationPython,
  require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../tools/evidence/expiration_predict.py'),
    'utf8',
  ),
);
assert.equal(F.file('model', next, M.run(next.inputs), {})[1], 'hwm-expiration-model.json');
assert.equal(F.file('python')[0].size, Buffer.byteLength(S.ExpirationPython));
assert.equal(F.csv(run).trim().split('\n').length, 62);
process.stdout.write(JSON.stringify({ all, penalties }));
