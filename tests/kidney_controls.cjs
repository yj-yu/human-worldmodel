'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
for (const a of 'math food_data foods dynamics world_view body_sparks prompt gait_rig muscle_follow sole_support liver_data liver world kidney_data kidney_input kidney_view kidney_board kidney_people'.split(
  ' ',
)) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + a + '.js');
}
const S = globalThis.HWMStudio;
const read = (s) => (!S.World.bodyRequest(s) ? S.KidneyInput.request(s) : null);
for (const s of [
  '신동맥 3번 지름 50% 입구 압력 115 mmHg',
  'renal artery #3 diameter 50% inlet pressure 115',
]) {
  assert.deepEqual(read(s), { vessel: 3, inlet: 115, scale: 0.5, mode: 'change' });
}
assert.deepEqual(read('renal artery tracer at 157 ms'), { tab: 'time', time: 0.157 });
assert.deepEqual(read('콩팥 혈류 200 밀리초'), { tab: 'time', time: 0.2 });
assert.deepEqual(read('신동맥 헤마토크릿 45%'), { tab: 'supply', hct: 45 });
assert.deepEqual(read('신동맥 2853번 직경 70% 0.23초'), {
  tab: 'time',
  scale: 0.7,
  mode: 'change',
  time: 0.23,
  vessel: 2853,
});
assert.deepEqual(read('renal artery pressure map 115 mmHg'), { inlet: 115, mode: 'pressure' });
assert.deepEqual(read('renal blood flow MRI protein'), { tab: 'people', study: 'meal' });
assert.deepEqual(read('신장 혈류 단면 43%'), { cut: 43 });
assert.deepEqual(read('콩팥 혈류 도플러'), { tab: 'people', study: 'velocity' });
for (const s of [
  '신동맥 0번',
  '신동맥 3번 4번',
  '신동맥 mmHg',
  '신동맥 3번 115mmHg 116mmHg',
  'renal artery #2000000',
  '신동맥 3번 지름 30% 감소',
  'kidney perfusion 0%',
  'renal artery #3 diameter -5%',
  'renal artery 84 mmHg',
  '신동맥 86%',
  '신동맥 지름 12%',
  'renal artery tracer 61 s',
  'renal artery tracer 101 ms 0.02 s',
  '신동맥 헤마토크릿 55%',
  '신동맥 136 mmHg',
  '신동맥 1.2번',
  'renal artery cut 95%',
]) {
  assert.equal(read(s)?.invalid, true, s);
}
for (const s of [
  '3번',
  '신장 170 cm',
  'renal function',
  '신장 혈류 보여줘',
  'show kidney blood flow',
  '신동맥 맥파 보여주세요',
  'adrenal artery',
  '혈류가 느리면 신장 혈류 보여줘',
  '신장 혈류 이상 보여줘',
  '신동맥 열지 마',
  'Do not open renal arteries',
  '콩팥 혈류와 혈당',
  '소변과 신장 혈류',
  '식사 먹고 30분 걷고 신동맥 보여줘',
  '신장 170 체중 75',
  'renal blood flow after 5 min',
  '신장 질환',
  'renal artery pain',
  '신동맥 검사 후 물 300 mL',
  '신동맥 135mg/dL',
  'renal arteries after exercise',
]) {
  assert.equal(read(s), null, s);
}
for (const [s, side] of [
  ['오른쪽 신동맥 3번 지름 50%', 1],
  ['전신 연결 신동맥 3번 지름 절반', 0],
  ['left renal artery #3 half diameter', 0],
  ['right renal artery #3 diameter 50%', 1],
]) {
  assert.deepEqual(read(s), { tab: 'body', side, connected: true, vessel: 3, scale: 0.5, mode: 'change' });
}
assert.deepEqual(read('신동맥 최대 심박출량'), { tab: 'body', connected: true, side: 0, peak: true });
assert.deepEqual(read('전신 신장 혈류'), { tab: 'body', connected: true, side: 0 });
assert.deepEqual(read('right renal artery tracer 0.25 s'), {
  tab: 'time',
  connected: true,
  side: 1,
  time: 0.25,
});
assert.deepEqual(read('오른쪽 신동맥 입구 압력 105 mmHg'), { invalid: 'linked' });
assert.deepEqual(read('left and right renal arteries'), { invalid: true });
const d = S.KidneyPeople.observations;
const source = JSON.parse(
  fs.readFileSync(__dirname + '/../tools/evidence/kidney_stress_results.json', 'utf8'),
);
const rows = (rr) =>
  rr.map((row) => [row.target, row.predicted.pressure, row.predicted.pressureFit, row.predicted.buffered]);
assert.deepEqual(d.training, rows(source.mriStages));
assert.deepEqual(
  d.pressures,
  source.mriStages.map((a) => a.map),
);
assert.deepEqual(
  d.flows,
  source.mriStages.map((a) => a.flow),
);
for (const [i, key] of ['first', 'repeat'].entries()) {
  const v = source[key];
  assert.deepEqual(d.doppler[i].values, rows(v.rows));
  assert.deepEqual(
    d.doppler[i].mae,
    ['pressure', 'pressureFit', 'buffered'].map((k) => v.mae[k]),
  );
  assert.deepEqual(d.doppler[i].age, [v.byAge.young, v.byAge.older]);
}
assert.deepEqual(
  d.protein.map((r) => r[4]),
  [17, 15, 16],
);
console.log('Renal commands and study values verified');
