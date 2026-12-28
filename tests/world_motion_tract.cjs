'use strict';
// One frozen minute, one common scale, two independently timed withdrawals.
const assert = require('node:assert/strict');
for (const name of 'math atlas_data atlas_details skin_model atlas_renderer world_data body urinary_data urinary pathway_mesh body_tract dynamics home_uroflow void_curve_data void_clock specimen oral_label meal_breaks walk_day motion_tract'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { Dynamics: D, MotionTract: T, BodyTract: Mesh, Urinary: U } = globalThis.HWMStudio;
const event = D.makeEvent;
function near(x, y) {
  assert.ok(Math.abs(x - y) < 1e-8, x + ' vs ' + y);
}
const plan = [
  event('meal', 0, { amount: 130 }),
  event('void', 80, { amount: 45 }),
  event('void', 150, { amount: 100 }),
];
const person = { renal: { initial: 125, concentration: 22 } };
const a = D.plan(person, plan, 300);
const b = D.plan(person, [...plan, event('water', 20, { amount: 400 })], 300);
const before = JSON.stringify([a, b]);
assert.equal(T.routes.length, 10);
assert.deepEqual(T.matched([a], 0, 9000), [80, 150]);
assert.deepEqual(T.matched([a, b], 0, 4800), [80]);
assert.deepEqual(T.matched([b, a], 4801, 8999), []);
const other = D.plan(person, [plan[2]], 300);
assert.deepEqual(T.matched([a, other], 0, 9000), [150]);
for (const args of [[], [a, { ...a, start: 30 }], [a, { ...a, n: a.n - 1 }]])
  assert.throws(() => T.matched(args, 0, 1), RangeError);
assert.throws(() => T.program([a, b], 35), RangeError);
const max = Math.max(
  ...[a, b].flatMap((d) => [...d.data.bladder, ...d.samples.map((s) => s.ml + s.remaining)]),
);
assert.deepEqual(T.reference([a, b]), Mesh.shape(max));
assert.deepEqual(T.reference([b, a]), T.reference([a, b]));
for (const at of [80, 150]) {
  const p = T.program([a, b], at);
  assert.ok(p.models[0].total < p.models[1].total);
  assert.equal(p.total, p.models[1].total);
  const mid = T.replay(p, (p.total + p.models[0].total) / 2);
  assert.equal(mid[0].fraction, 1);
  assert.equal(mid[0].rate, 0);
  assert.ok(mid[1].fraction < 1);
  assert.deepEqual(T.replay(p, -10), T.replay(p, 0));
  assert.deepEqual(T.replay(p, 1e9), T.replay(p, p.total));
  assert.throws(() => T.replay(p, NaN), RangeError);
  const prev = [0, 0];
  for (let j = 0; j <= 1000; j++) {
    for (const [i, row] of T.replay(p, (j * p.total) / 1000).entries()) {
      const s = p.models[i].sample;
      near(row.left + row.out, s.ml + s.remaining);
      near(row.mass + row.glucose, s.mg + s.residual);
      near(row.mgSec, (row.rate * s.mg) / s.ml);
      assert.ok(row.out >= prev[i] - 1e-9 && row.rate >= 0);
      prev[i] = row.out;
      if (j === 1000) {
        const now = T.content([a, b][i], at);
        near(row.out, s.ml);
        near(row.glucose, s.mg);
        near(row.left, now.left);
        near(row.mass, now.mass);
        if (at === 150) assert.equal(row.bladder, null);
        else near(row.bladder, now.bladder);
      }
    }
  }
  const lines = T.csv(p).trim().split('\n');
  const cols = lines.shift().split(',');
  assert.ok(lines.length >= Math.ceil(10 * p.total) * 2);
  let last = -1;
  for (const [j, line] of lines.entries()) {
    const values = line.split(',');
    const r = Object.fromEntries(cols.map((k, i) => [k, values[i]]));
    assert.equal(values.length, cols.length);
    assert.ok(!/NaN|undefined|Infinity|null/.test(line));
    assert.equal(r.source, 'simulation');
    assert.equal(+r.void_min, at);
    assert.equal(r.side, j % 2 ? 'B' : 'A');
    const t = Number(r.seconds);
    if (j % 2) assert.equal(last, t);
    else assert.ok(t > last);
    last = t;
    const idx = j % 2,
      frame = T.replay(p, t)[idx];
    near(+r.remaining_ml, frame.left);
    near(+r.voided_glucose_mg, frame.glucose);
    near(+r.duration_s, p.models[idx].total);
    near(+r.flow_ml_s, frame.rate);
    near(+r.glucose_mg_s, frame.mgSec);
    near(+r.geometry_ml, Math.max(U.low, Math.min(U.high, frame.left)));
    if (frame.left === 0) assert.equal(r.bladder_mg_dl, '');
    if (!frame.out) assert.equal(r.sample_mg_dl, '');
  }
  near(last, p.total);
}
assert.equal(JSON.stringify([a, b]), before);
const empty = (initial) => D.plan({ renal: { initial } }, [event('void', 0)], 120);
const c = empty(0),
  d = empty(600);
assert.deepEqual(T.matched([c], 0, 1), []);
assert.deepEqual(T.matched([c, d], 0, 1), [0]);
const p = T.program([c, d], 0);
assert.ok(p.outside);
assert.equal(p.models[0].total, 0);
assert.equal(T.replay(p, 0)[0].bladder, null);
assert.equal(T.replay(p, p.total)[1].glucose, d.samples[0].mg);
assert.ok(!/NaN|undefined|Infinity|null/.test(T.csv(p)));
