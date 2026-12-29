'use strict';
const assert = require('node:assert/strict');
for (const name of 'dynamics lv_data lv breath_data lung_model beat_clock beat_input beat_files beat_plot'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { Dynamics: D, Ventricle: V, BeatClock: C, Lung: L } = globalThis.HWMStudio;
const data = require('../tools/evidence/beat_development.json');
assert.deepEqual(C.amplitudes, data.descriptive.fraction_q25_q50_q75);
assert.equal(data.descriptive.people, 37);
const within = (a, b, e = 5e-10) => {
  if (!(Math.abs(a - b) <= e)) assert.fail(a + ' vs ' + b);
};
const state = { hr: 70, stroke: 78, rate: 14, depth: 480 };
const defaultClock = C.create(state);
assert.equal(defaultClock.gain, C.amplitudes[1]);
assert.equal(defaultClock.peak, 0.205);
for (const values of [
  { gain: -0.01 },
  { gain: 0.201 },
  { origin: NaN },
  { peak: 1.002 },
  { stroke: 0 },
  { hr: 0 },
  { depth: Infinity },
  { rate: 0 },
])
  assert.throws(() => C.create({ ...state, ...values }), RangeError);
assert.throws(() => C.occurrence(defaultClock, 2.01), RangeError);
assert.throws(() => C.sample(defaultClock, 3.01), RangeError);
assert.throws(() => C.sample(defaultClock, NaN), RangeError);
assert.equal(C.events(defaultClock).length, 16);
const tiny = C.create({ ...state, hr: 35, rate: 120, origin: 0.03 });
assert.equal(C.events(tiny).length, 0);
assert.equal(C.nearest([], 0), null);
const elapsed = (a, b) => a.breath.seconds * b * 1000;
for (const hr of [41.127, 70, 81.233, 172, 201.5])
  for (const rate of [6, 14, 23.34567, 43])
    for (const origin of [0, 0.12, 0.9995])
      for (const gain of [0, 0.01, 0.043, 0.2])
        for (const peak of [0, 0.205, 0.46, 0.82, 1]) {
          const q = C.create({ ...state, hr, rate, origin, gain, peak });
          const list = C.events(q);
          for (let k = -1; k <= q.horizon; k++) {
            assert.equal(C.count(q, k), q.origin + k * q.ratio);
            within((C.count(q, k + 1) - C.count(q, k)) * rate, hr);
          }
          let prev = -Infinity;
          for (const item of list) {
            const { id, coupled, fixed, offset, until, coupledMs, fixedMs } = item;
            assert.ok(coupled >= 0 && coupled <= q.horizon && coupled > prev);
            prev = coupled;
            within(C.count(q, coupled), id);
            within(C.count(q, until), id + 1);
            within(fixedMs, 60000 / hr);
            within(coupledMs, elapsed(q, until - coupled), 1e-8);
            within(elapsed(q, coupled - fixed), offset);
            within(C.sample(q, coupled).beat, 0);
            within(C.sample(q, fixed).baseBeat, 0);
            assert.equal(C.nearest(list, coupled), item);
            assert.ok(Math.abs(offset) <= (gain * q.breath.seconds * 1000) / Math.PI + 1e-8);
            assert.ok(coupledMs <= fixedMs / (1 - gain) + 1e-7 && coupledMs >= fixedMs / (1 + gain) - 1e-7);
            if (!gain) {
              assert.equal(coupled, fixed);
              assert.equal(coupledMs, fixedMs);
              assert.equal(offset, 0);
            }
          }
          for (let i = 20; i >= 0; i--) {
            const p = (q.horizon * i) / 20,
              v = C.sample(q, p);
            const h = 1e-5;
            within(((C.count(q, p + h) - C.count(q, p - h)) * rate) / (2 * h), v.rate, 1e-6);
            assert.ok(v.rate > 0);
            within(v.air.volume, L.sample(q.breath, p).volume);
            within(v.ml, V.ml(q.heart, v.beat));
            within(v.baseMl, V.ml(q.heart, v.baseBeat));
            if (!gain) assert.equal(v.ml, v.baseMl);
          }
        }
const run = D.plan({}, [
  D.makeEvent('run', 15, { amount: 9, duration: 25 }),
  D.makeEvent('walk', 72, { amount: 5, duration: 10 }),
]);
const copy = JSON.stringify(run);
for (const m of [0, 14, 15, 24, 40, 50, 72, 80, 82, 92, run.n]) {
  const start = 0.423,
    beat = 0.214;
  const origin = beat - (start * run.data.hr[m]) / run.data.breaths[m];
  const q = C.fromDay(run, m, { origin });
  const at = C.sample(q, start);
  within(at.baseBeat, beat);
  within(q.heart.output, run.data.flow[m], 0.00001);
  within(q.breath.ventilation, run.data.ventilation[m], 0.00001);
  const high = C.contrast(q);
  const row = C.sample(q, high);
  const gap = Math.abs(row.ml - row.baseMl);
  assert.ok(gap > 1);
  for (let j = 0; j <= 8000; j++) {
    const v = C.sample(q, (j / 8000) * q.horizon);
    assert.ok(gap + 0.015 >= Math.abs(v.ml - v.baseMl));
  }
  assert.equal(C.contrast(C.fromDay(run, m, { gain: 0 }), 0.143), 0.143);
}
assert.equal(JSON.stringify(run), copy);
for (const m of [-1, 1.5, run.n + 1]) assert.throws(() => C.fromDay(run, m), RangeError);

const { BeatInput: I, BeatFiles: F, BeatPlot: P } = globalThis.HWMStudio;
for (const [sentence, expected] of [
  ['호흡에 따라 심박수 5% 변화', { text: '', gain: 0.05 }],
  ['10분 달리기, 숨 쉴 때마다 심박 0.75%씩 변하게 해줘', { text: '10분 달리기', gain: 0.0075 }],
  ['물 200mL 마시기, 호흡과 박동 변동 폭 0%', { text: '물 200mL 마시기', gain: 0 }],
  ['08:30, 호흡에 따라 심박수 ±２０％ 조절', { text: '08:30', gain: 0.2 }],
  [
    'Walk for ten minutes, vary heart rate by 3% with each breath',
    { text: 'Walk for ten minutes', gain: 0.03 },
  ],
  ['compare breath-linked beats at 6 percent', { text: '', gain: 0.06 }],
  ['심박수 20% 변화', null],
  ['vary heart rate by 2%', null],
  ['물 5% 마시기', null],
  ['호흡에 따라 심박수 -0.1% 변화', { invalid: true }],
  ['vary heart rate by 0.123% during breathing', { invalid: true }],
  ['vary heart rate by 20.5% per breath', { invalid: true }],
])
  assert.deepEqual(I.request(sentence), expected, sentence);
const read = (q, series) => {
  const [fields, ...rows] = F.csv(q, 17, series)
    .trim()
    .split('\r\n')
    .map((v) => v.split(','));
  assert.ok(fields.includes('simulated_minute'));
  return rows.map((row) => {
    assert.equal(row.length, fields.length);
    assert.ok(row.every((x) => Number.isFinite(Number(x))));
    assert.equal(row[0], '17');
    return Object.fromEntries(fields.map((k, i) => [k, Number(row[i])]));
  });
};
for (const q of [
  defaultClock,
  C.fromDay(run, 17, { gain: 0.2, peak: 0.4 }),
  C.fromDay(run, 81, { origin: 0.8, gain: 0 }),
]) {
  const rows = read(q, false),
    list = C.events(q);
  assert.equal(rows.length, list.length);
  for (const [i, v] of rows.entries()) {
    assert.equal(v.display_beat, i + 1);
    assert.equal(v.cycle_id, list[i].id);
    within(v.shift_ms, 1000 * (v.varying_onset_s - v.fixed_onset_s), 0.000002);
    within(v.varying_interval_ms, 1000 * (v.varying_next_s - v.varying_onset_s), 0.000002);
    assert.equal(v.next_beyond_plot, Number(v.varying_next_s > q.seconds + 1e-9));
    if (i) within(v.varying_onset_s, rows[i - 1].varying_next_s);
  }
  const sample = read(q, true);
  assert.equal(sample.length, Math.ceil(q.seconds * 100) + 1);
  within(sample.at(-1).time_s, q.seconds, 1e-9);
  for (const v of sample) {
    within(v.varying_lv_ml - v.fixed_lv_ml, v.delta_lv_ml, 2e-9);
    within(v.time_s / q.breath.seconds, v.breaths, 2e-9);
  }
}
for (const w of [272, 480, 950]) {
  assert.equal(P.seek(w, -1), 0);
  assert.equal(P.seek(w, w), 3);
  within(P.seek(w, (Math.min(w * 0.151, 70) + w - Math.min(23, 0.048 * w)) / 2), 1.5);
}
