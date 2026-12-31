'use strict';
const assert = require('node:assert/strict');
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const k of 'effort_data effort_response onset_data daily_data daily_model daily_context_data daily_context daily_track'.split(
  ' ',
))
  require(root + k + '.js');
const S = globalThis.HWMStudio,
  { DailyData: D, DailyModel: M, DailyTrack: T } = S;
const eq = assert.deepEqual;
const close = (a, b, t = 1e-10) => assert(Math.abs(a - b) < t, [a, b]);
function waveform(seconds, hz) {
  return Array.from({ length: hz * seconds }, (_, i) => {
    const x = Math.sin((4 * Math.PI * i) / hz),
      y = Math.cos((4 * Math.PI * i) / hz);
    return [-1 + 0.1 * x, 0, 0.04 * y, -1 + 0.22 * y, 0.02 * x, 0.24 * x];
  });
}
function visible(t, k, anchor = t.anchor) {
  const slice = T.snapshot(t, k, anchor);
  for (const f of slice.frames) assert(f.end <= k);
  for (const alert of slice.alerts) {
    assert(alert.end <= k);
    if (alert.later) assert(alert.end + 15 <= k);
  }
  const rows = T.results(t, slice)
    .trim()
    .split('\n')
    .slice(1)
    .map((s) => s.split(','));
  for (const r of rows) {
    close(+r[4], k);
    assert(+r[5] <= k);
    if (r[7] === 'observed') assert(+r[6] <= k);
    if (r[7].startsWith('later_')) eq(+r[5], +r[6] + 15);
    assert(+r[9] >= 0 && +r[9] <= 1);
  }
  return [slice, rows];
}

const raw = waveform(90, 50),
  x = M.features(raw),
  paired = raw.flatMap((r) => [r, r]);
eq(M.features(paired, 100), x);
close(x[7], 0.1 / Math.sqrt(2));
close(x[0], -1);
close(M.summary(x)[0][0], Math.sqrt((0.01 + 0.0016) / 2));
const high = M.bin(paired, 100),
  reduced = M.bin(raw);
high.flat().forEach((v, i) => close(v, reduced.flat()[i]));
const score = M.read(raw);
for (const k of ['back', 'pair', 'future', 'transition'])
  close(
    score[k].reduce((a, v) => a + v, 0),
    1,
  );
const changed = raw.map((r, i) => (i >= 150 ? Array(6).fill(1) : r));
eq(M.read(raw), M.read(changed));
assert.notDeepEqual(M.read(raw, 50, 150), M.read(changed, 50, 150));
const bmi = JSON.parse(M.save());
eq(bmi.activity.activity, M.actions);
eq(bmi.activity.pair.nets.length, 3);
eq(bmi.exercise.now, S.OnsetData.fit.now.waist);
assert(!bmi.replay && !bmi.stats);
assert.throws(() => M.features(raw, 25), /block/);
assert.throws(() => M.read(raw.slice(0, 149)), /block/);
assert.throws(() => M.detect([high], 'now'), /clock/);
assert.throws(() => M.detect(Array(12).fill(high), 'now'), /clock/);
assert.throws(() => M.features([Array(6).fill(NaN), ...raw]), /axis/);
assert.throws(() => M.predict(Array(102).fill(Infinity)), /features/);

eq(Object.keys(D.replay).length, 10);
for (const key of Object.keys(D.replay)) {
  const t = T.group(key);
  assert(t.people >= 5 && Object.isFrozen(t.frames));
  eq(visible(t, 2.99)[0].current, null);
  eq(visible(t, t.anchor - 0.001)[0].issue, null);
  eq(visible(t, t.anchor)[0].issue.end, t.anchor);
  eq(visible(t, t.anchor + 14.999)[0].outcome, null);
  eq(visible(t, t.anchor + 15)[0].outcome.end, t.anchor + 15);
  if (t.end === 60) {
    eq(visible(t, 44.999)[0].alerts.length, 0);
    eq(visible(t, 45)[0].alerts[0].later, null);
    eq(visible(t, 59.999)[0].alerts[0].later, null);
    assert(visible(t, 60)[0].alerts[0].later.network > 0);
  }
}
eq(T.group('stop').n, 159);
eq(T.group('start').n, 156);
eq(T.group('return').n, 186);
eq(T.group('return').alerts[0].observed, 1);
eq(T.group('down').frames[0].observed[4], 1);
assert(T.group('down').frames[0].pair[0] > T.group('down').frames[0].pair[4]);
assert.throws(() => T.group('__proto__'), /key/);

const text = T.csv(raw, 50);
eq(text.trim().split('\n').length, 4501);
const imported = T.parse('\ufeff' + text.replaceAll('\n', '\r\n'));
eq(imported.hz, 50);
const mine = T.build(imported);
assert(!Object.hasOwn(mine, 'samples') && !Object.hasOwn(mine, 'people'));
eq(mine.end, 90);
eq(mine.dropped, 0);
eq(mine.frames.length, 30);
eq(mine.alerts.length, 4);
eq(T.build({ samples: raw.slice(0, 157), hz: 50 }).dropped, 7);
eq(T.parse(T.csv(paired, 100)).hz, 100);
const [at, rows] = visible(mine, 45);
eq(at.issue.end, 30);
eq(at.outcome.end, 45);
eq(at.outcome.observed, undefined);
eq(at.alerts[0].later, null);
for (const r of rows) assert(r[7] !== 'observed' && r[1] === 'file');
const altered = imported.samples.map((v, i) => (i < 2250 ? v : [1, 0, 0, 1, 0, 0]));
const other = T.build({ hz: 50, samples: altered });
eq(T.snapshot(other, 45), T.snapshot(mine, 45));
assert.notDeepEqual(T.snapshot(other, 60), T.snapshot(mine, 60));
eq(T.snapshot(mine, 60).alerts[0].later, mine.alerts[0].later);
for (const bad of [
  text.replace('time_s', 'subject'),
  text.replace('0.000,', '1.000,'),
  text.replace('0.020,', '0.040,'),
  text.replace('0.000,', '2026-01-31,'),
  text.replace('0.020,', '=3+4,'),
  text.replace('0.020,', 'Infinity,'),
  text.replace('-1.0000000,', '20.0000000,'),
  text.replace('-1.0000000,', 'NaN,'),
  text.replace('-1.0000000,', ','),
  text.trim().split('\n').slice(0, 150).join('\n'),
  text + 'trailing',
])
  assert.throws(() => T.parse(bad), /daily-/);
assert.throws(() => T.snapshot(mine, 91), /cursor/);
assert.throws(() => T.snapshot(mine, 33, 10), /anchor/);
assert.throws(() => T.snapshot(mine, NaN), /cursor/);
console.log('Daily models, both sampling rates, held-out groups and measurement deadlines verified.');

const C = S.DailyContext;
const learned = JSON.parse(C.save());
eq(learned.components, ['carry', 'transition', 'future']);
assert(!learned.clips && !learned.stats);
eq(learned.context.center.length, 46);
assert(Object.isFrozen(C.stats.next.methods.current));
for (const t of [mine, ...Object.keys(D.replay).map((k) => T.group(k))]) {
  for (const [i, frame] of t.frames.entries()) {
    for (const k of C.methods) {
      const { p, w } = C.read(frame, k);
      eq(p.length, 9);
      eq(w.length, 3);
      for (const prob of [p, w]) {
        assert(prob.every((x) => x >= 0 && x <= 1));
        close(
          prob.reduce((x, y) => x + y, 0),
          1,
          5e-6,
        );
      }
      if (i < 5) eq(C.read(frame, 'context'), C.read(frame, 'online'));
    }
    for (let j = 0; j < 3; j++) {
      const w = [0, 0, 0];
      w[j] = 1;
      eq(C.read(frame, 'manual', w).p, frame[C.experts[j]]);
    }
  }
  const [, rows] = visible(t, t.anchor);
  for (const k of C.methods) {
    const r = rows.filter((row) => row[7] === k && +row[5] === t.anchor);
    eq(r.length, 9);
    assert(r.every((row) => +row[6] === t.anchor + 15));
    eq(rows.filter((row) => row[7] === k + '_weight' && +row[5] === t.anchor).length, 3);
  }
}
const stop = T.group('stop').frames[9];
const mixed = C.read(stop, 'context');
close(mixed.p[0], 0.638834);
assert(Math.abs(C.read(stop, 'manual', mixed.w).p[0] - mixed.p[0]) > 1e-4);
assert.throws(() => C.read(stop, 'manual', [0.2, 0.2, 0.2]), /simplex/);
assert.throws(() => C.read(stop, 'manual', [1, 0.1, -0.1]), /simplex/);
assert.throws(() => C.read(stop, 'constructor'), /method/);
const reset = C.stream();
for (const f of mine.frames) eq(reset(f), f.blends);
eq(reset(mine.frames[0]), mine.frames[0].blends);
const gap = { ...mine.frames[19], end: 33 };
eq(reset(gap), C.stream()(gap));
const feedback = C.stream();
for (const f of mine.frames) eq(feedback({ ...f, observed: [1, 0, 0, 0, 0, 0, 0, 0, 0] }), f.blends);
console.log('History gates, feedback reset, manual simplex and deadlines verified.');
