'use strict';
const assert = require('node:assert/strict');
const root = '../src/human_worldmodel/studio3d/assets/hwm_';
for (const key of 'effort_data effort_response onset_data effort_onset onset_track'.split(' '))
  require(root + key + '.js');
const S = globalThis.HWMStudio;
const { EffortOnset: O, OnsetData: D } = S;
const eq = assert.deepEqual;

const T = S.OnsetTrack;

const fit = JSON.parse(O.save());
assert(!fit.replay);
eq(fit.bins, { now: 9, later: 12 });
assert.equal(Object.keys(D.replay).length, 10);
for (const [key, group] of Object.entries(D.replay)) {
  assert(group.n >= 5);
  const items = O.observed(key, 225);
  assert.equal(items.length, 16);
  for (const [i, item] of items.entries()) {
    const { issued, series } = item;
    eq(issued, (i - 7) * 15);
    assert.equal(O.observed(key, issued - 0.001).length, i);
    const now = O.observed(key, issued).at(-1);
    eq(now.later, null);
    eq(now.series, series.slice(0, 9));
    eq(O.observed(key, issued + 14.999).at(-1), now);
    eq(O.observed(key, issued + 15)[i], item);
    eq(item.series.length, 12);
    for (const mode of ['now', 'later']) {
      const seq = series.slice(0, fit.bins[mode]);
      const result = O.issue(seq, mode);
      const emg = O.issue(
        seq.map((r) => r.slice(0, 8)),
        mode,
        'emg',
      );
      const motion = O.issue(
        seq.map((r) => r.slice(8)),
        mode,
        'motion',
      );
      const waist = O.issue(
        seq.map((r) => [r[8]]),
        mode,
        'waist',
      );
      eq(emg, { emg: result.emg });
      eq(motion, { motion: result.motion, waist: result.waist });
      eq(waist, { waist: result.waist });
      for (const name of O.views) {
        assert(item[mode][name] >= 0 && item[mode][name] <= 1);
        assert(result[name] > 0 && result[name] < 1);
      }
    }
  }
}
const saved = O.observed('11-13', 30)[8];
eq(saved.now.both, D.replay['11-13'].frames[8].scores.now_both);
assert(saved.now.both > 0.74 && saved.later.both > 0.92);
assert.notEqual(O.issue(saved.series, 'later').both, saved.later.both);
assert.throws(() => O.observed('__proto__', 30));
assert.throws(() => O.observed('11-13', NaN));
assert.throws(() => O.issue(saved.series, 'now'));
assert.throws(() => O.issue(saved.series.slice(0, 9), 'later'));
assert.throws(() => O.issue(saved.series, 'later', '__proto__'));
assert.throws(() => O.issue(saved.series, 'later', 'emg'));
for (const bad of [null, undefined, NaN, Infinity, 3.0001, '2']) {
  const series = saved.series.map((r) => r.slice());
  series[8][11] = bad;
  assert.throws(() => O.issue(series, 'later'));
}
const incomplete = saved.series.slice();
delete incomplete[5];
assert.throws(() => O.issue(incomplete, 'later'));
eq(JSON.parse(O.save()), fit);
const interval = T.group('11-13');
eq(interval.frames.length, 16);
const read = (t) => T.snapshot(interval, t, 8);
function rows(v) {
  const [header, ...data] = T.csv(v)
    .trim()
    .split('\n')
    .map((s) => s.split(','));
  return data.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}
for (const [t, count, hasNow, hasLater, at] of [
  [-0.001, 0, false, false, null],
  [0, 6, false, false, 0],
  [4.999, 6, false, false, 0],
  [10, 8, false, false, 10],
  [14.999, 8, false, false, 10],
  [15, 9, true, false, 15],
  [24.999, 10, true, false, 20],
  [29.999, 11, true, false, 25],
  [30, 12, true, true, 30],
  [35, 12, true, true, null],
]) {
  const snap = read(t);
  eq(snap.focus.series.length, count);
  eq(!!snap.focus.now, hasNow);
  eq(!!snap.focus.later, hasLater);
  eq(T.signals(snap).at, at);
  const output = rows(snap);
  assert(output.every((r) => +r.available_s <= t && +r.end_s <= t));
  const f = output.filter((r) => +r.end_s === 15 && r.kind !== 'five_second_input');
  eq(
    f.some((r) => r.kind === 'immediate'),
    hasNow,
  );
  eq(
    f.some((r) => r.kind === 'delayed'),
    hasLater,
  );
}
assert.throws(() => T.group('constructor'));
assert.throws(() => T.snapshot(interval, NaN, 8));
assert.throws(() => T.snapshot(interval, 10, 8.5));
const original = T.template('waist');
for (const text of [
  original.replace('waist', 'name'),
  original.replace('waist', 'waist,date'),
  original.replace('10,', '15,'),
  original + '\n',
  original.slice(0, original.indexOf('45,')),
  original.repeat(5000),
])
  assert.throws(() => T.parse(text));
for (const x of ['', ' 2', '0', 'NaN', '0x40', '2,1', '1e8+5', '1e999', '3 ', '-20', '=X', '<b>'])
  assert.throws(() => T.parse(original.replace(/^5,.*$/m, '5,' + x)));
for (const format of Object.keys(T.fields)) {
  const body = T.template(format);
  const parsed = T.parse('\uFEFF' + body.replaceAll('\n', '\r\n'));
  const track = T.local(parsed);
  eq(track.kind, format);
  eq(track.frames.length, 6);
  const full = T.snapshot(track, 30, 0);
  const view = T.snapshot(track, 15, 0);
  eq(view.time + view.offset, 45);
  eq(T.signals(view).at, 45);
  eq(view.focus.later, null);
  const report = rows(view);
  assert(report.every((r) => +r.available_s <= 45 && +r.end_s <= 45));
  assert(!report.some((r) => r.kind === 'delayed'));
  assert(rows(full).some((r) => r.kind === 'delayed' && +r.available_s === 60));
  const partial = T.local(T.parse(body.split('\n').slice(0, 10).join('\n')));
  eq(T.snapshot(partial, 15, 0).focus, view.focus);
  eq(T.snapshot(partial, 30, 0).focus.later, null);
  eq(T.signals(T.snapshot(partial, 20, 0)).at, null);
  const raw = parsed.raw.map((r, i) => r.map((x, j) => (i >= 9 ? 0.5 : x)));
  const alt = T.local({ kind: format, raw });
  eq(T.snapshot(alt, 15, 0).focus, view.focus);
  assert.notDeepEqual(T.snapshot(alt, 30, 0).focus.later, full.focus.later);
}

const extended = T.local(
  T.parse(
    'end_s,waist\n' + Array.from({ length: 720 }, (_, i) => [(i + 1) * 5, (i % 7) + 1].join(',')).join('\n'),
  ),
);
eq(extended.frames.length, 238);
const last = T.snapshot(extended, 15, 237);
eq(last.time + last.offset, 3600);
assert(last.focus.now && !last.focus.later);
assert(rows(last).every((r) => +r.available_s <= 3600));
const invalidLength =
  'end_s,waist\n' + Array.from({ length: 721 }, (_, i) => [(i + 1) * 5, (i % 7) + 1].join(',')).join('\n');
assert.throws(() => T.parse(invalidLength));
