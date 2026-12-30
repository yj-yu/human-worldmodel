'use strict';
// Independent clocks and exact partitions under replay, scrubs and reference changes.
const assert = require('node:assert/strict');
globalThis.HWMStudio = {};
for (const key of ['home_swallow', 'bite_passage', 'jet_bolus']) {
  require('../src/human_worldmodel/studio3d/assets/hwm_' + key + '.js');
}
const S = globalThis.HWMStudio,
  B = S.JetBolus;
const p = Object.freeze({
  handoff: 532.92845,
  end: 534,
  i: 15,
  dose: Object.freeze({ grams: 13, carbs: 300 / 36, sugars: 168 / 36 }),
  plan: Object.freeze({ count: 36 }),
});
const close = (x, y, t = 1e-10) => assert.ok(Number.isFinite(x) && Math.abs(x - y) < t, x + ' vs ' + y);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
assert.ok(B.available(p, p.handoff));
assert.ok(!B.available(p, p.handoff - 1e-6));
for (const q of [null, { ...p, end: p.handoff - 0.01 }, { ...p, handoff: NaN }]) {
  assert.ok(!B.available(q, 4800));
  assert.throws(() => B.session(q), RangeError);
}
const b = B.session(p);
assert.ok(b.clip === p);
assert.deepEqual([b.path.q, b.path.at, b.path.end], [1, p.handoff, 11.7]);
for (const k of [NaN, Infinity, -Infinity, '0', null]) {
  assert.throws(() => b.seek(k), RangeError);
  assert.throws(() => b.advance(k), RangeError);
}
for (const q of [-1, 3, 0.5, NaN]) assert.throws(() => b.reference(q), RangeError);
for (const key of [-1, 4, 2.5, NaN]) assert.throws(() => b.path.region(key), RangeError);
b.seek(-1);
b.toggle();
close(b.advance(752).time, 0);
close(b.advance(900).time, 0.148);
close(b.advance(5900).time, 0.648);
b.pause();
assert.ok(!b.advance(6600).running);
close(b.advance(9500).time, 0.648);
b.toggle();
close(b.advance(12300).time, 0.648);
b.seek(1e4);
close(b.advance(20000).time, 11.7);
b.toggle();
close(b.advance(23000).time, 0);
for (let i = 1; i <= 23; i++) assert.ok(b.advance(23000 + 500 * i).running);
const end = b.advance(35000);
assert.ok(!end.running);
close(end.time, 11.7);
close(end.entered, 0.9);
b.track();
b.reference(2);
const long = b.advance(36000);
close(long.time, 11.7);
assert.ok(long.track && long.entered < 0.5);
b.reference(0);
close(b.advance(36000).time, 8);
b.seek(0);
for (const [q, max] of [8, 11.7, 16.7].entries()) {
  b.reference(q);
  assert.equal(b.path.end, max);
  assert.equal(b.path.at, p.handoff);
  b.seek(b.path.half);
  close(b.advance(0).entered, 0.5);
  close(b.path.half, b.path.region(3));
  let last = -1;
  for (let j = 0; j < 4; j++) {
    const t = b.path.region(j);
    assert.ok(t > last);
    b.seek(t);
    const s = b.advance(0);
    close(s.center, j === 3 ? 1 : (j + 0.5) / 3);
    assert.ok(s.regions[j] >= 0.5 - 1e-9);
    last = t;
  }
  for (let tick = Math.round(max * 100); tick >= 0; tick--) {
    b.seek(tick / 100);
    const s = b.advance(36000);
    assert.ok(!s.running && s.track);
    close(s.time, tick / 100);
    close(sum(s.regions), 1);
    close(s.inTube + s.inStomach, p.dose.grams);
    for (const [array, field] of [
      ['portions', 'grams'],
      ['carbs', 'carbs'],
      ['sugars', 'sugars'],
    ]) {
      close(sum(s[array]), p.dose[field]);
      for (let j = 0; j < 4; j++) close(s[array][j], s.regions[j] * p.dose[field]);
    }
  }
}
const generic = B.session({ ...p, dose: null });
generic.seek(generic.path.half);
for (const key of ['carbs', 'portions', 'sugars', 'inStomach', 'inTube'])
  assert.equal(generic.advance(0)[key], null);
async function verifyCSV(session, known) {
  const lines = (await session.path.csv(true).text()).trim().split('\r\n');
  const keys = lines.shift().split(',');
  assert.equal(keys.length, 31);
  assert.equal(lines.length, Math.round(100 * session.path.end) + 1);
  for (const [i, row] of lines.entries()) {
    const values = row.split(',');
    const s = session.path.read(i / 100);
    assert.equal(values.length, keys.length);
    for (const [j, k] of ['upper', 'middle', 'lower', 'stomach'].entries()) {
      for (const [field, property] of [
        ['food', 'portions'],
        ['carbs', 'carbs'],
        ['sugars', 'sugars'],
      ]) {
        const value = values[keys.indexOf(k + '_' + field + '_g')];
        if (known) close(+value, s[property][j]);
        else assert.equal(value, '');
      }
    }
  }
}
Promise.all([verifyCSV(b, true), verifyCSV(generic, false)]).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
