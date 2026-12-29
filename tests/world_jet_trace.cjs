'use strict';
const assert = require('node:assert/strict');
for (const k of 'food_data foods dynamics specimen oral_label jet_clock jet_allocation jet_trace'.split(' '))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
const { Dynamics: D, Foods: F, Jets: J, JetTrace: T, JetAllocation: A } = globalThis.HWMStudio;
const e = D.makeEvent;
const profile = { mass: 71.92, height: 175, hr: 57.31, glucose: 88.9, fitness: 44, flow: 3.7 };
const pie = e('meal', 0, F.meal([F.entry('pie', 1, 'box')]));
const meal = e('meal', 0, { amount: 58, gi: 0.66, duration: 15 });
const make = (events = [pie, e('void', 80)], settings = {}, n = 210) =>
  D.plan({ ...profile, renal: D.kidney(settings) }, events, n);
const near = (a, b, eps = 1e-8) => assert(Math.abs(a - b) < eps, a + ' ≠ ' + b);
const base = make();
const audit = D.metabolism(base),
  plan = J.create(audit.renal),
  trace = T.create(base, plan, { audit });

// Independent forward enumeration on small integer instances. A full
// set of feasible terminal inventories is carried through every step.
function enumerate(rows) {
  let states = new Map([[0, [0, 0]]]);
  for (const r of rows) {
    const next = new Map();
    for (const [stock, [lo, hi]] of states)
      for (let x = 0; x <= r.renal; x++)
        for (let y = 0; y <= r.sink - r.renal; y++) {
          const q = stock + r.marked - x - y;
          if (q < 0 || q > r.pool) continue;
          const prev = next.get(q) ?? [Infinity, -Infinity];
          next.set(q, [Math.min(prev[0], lo + r.weight * x), Math.max(prev[1], hi + r.weight * x)]);
        }
    states = next;
  }
  assert.ok(states.size > 0);
  return [
    Math.min(...Array.from(states.values(), (x) => x[0])),
    Math.max(...Array.from(states.values(), (x) => x[1])),
  ];
}
function certificate(rows, fit) {
  let mass = 0,
    objective = 0;
  assert.equal(fit.stock[0], 0);
  for (const [i, q] of rows.entries()) {
    const x = fit.exits[i],
      y = fit.other[i];
    assert.ok(x >= 0 && x <= q.renal + 1e-9);
    assert.ok(y >= 0 && y <= q.sink - q.renal + 1e-9);
    mass += q.marked - x - y;
    near(mass, fit.stock[i + 1]);
    assert.ok(mass >= -1e-8 && mass <= q.pool + 1e-8);
    objective += x * q.weight;
  }
  near(objective, fit.mg);
}
let seed = 51273;
const integer = (n) => Math.floor(((seed = (seed * 16807) % 2147483647) / 2147483647) * n);
for (let k = 0; k < 512; k++) {
  const start = integer(7);
  let pool = start;
  const rows = Array.from({ length: 1 + integer(8) }, () => {
    const supply = integer(6),
      marked = integer(supply + 1);
    const sink = integer(Math.min(6, pool + supply + 1)),
      renal = integer(sink + 1);
    pool += supply - sink;
    return { pool, supply, marked, sink, renal, weight: integer(9) / 8 };
  });
  const [lo, hi] = enumerate(rows);
  for (const upper of [false, true]) {
    const fit = A.allocation(start, rows, upper);
    certificate(rows, fit);
    near(fit.mg, upper ? hi : lo);
  }
}
assert.throws(() => A.allocation(-1, []), RangeError);
assert.throws(
  () => A.allocation(4, [{ pool: 5, supply: 1, marked: 1, renal: 1, sink: 1, weight: 0.1 }]),
  RangeError,
);
assert.throws(() => plan.label(null), TypeError);
assert.throws(() => plan.label(() => 1e19), RangeError);
const now = trace.at(4800),
  detail = trace.history(now),
  bounds = trace.bounds(now, detail);
near(now.target.ml, 164);
near(now.target.mg, 9.79948914179536);
near(now.target.marked, 3.9195081543956896);
near(now.target.share, 0.39997066149895216);
near(now.recovered, 0.000013065027181318966, 1e-14);
near(now.consumed, 300000);
near(bounds.low.mg, 0);
near(bounds.high.mg, 5.63896914179536);
near(detail.strongest.pulse.peak, 3025);
assert.equal(detail.strongest.side, 'right');
assert.ok(now.cup);
assert.equal(trace.at(4800, true).target.share, null);
assert.equal(trace.at(4800, true).target.markedDl, null);
near(trace.at(4800, true).removed, now.target.marked);
const invisible = T.create(base, plan, { audit, exchange: 5 }).at(4800);
near(invisible.target.mg, now.target.mg);
near(invisible.target.marked, 3.277373221117518);
assert.ok(invisible.target.share < now.target.share);
const pieces = Array.from({ length: 12 }, (_, i) =>
  T.create(base, plan, { audit, from: i / 12, to: (i + 1) / 12 }),
);
for (const second of [0, 0.234, 121.12, 960.97, 4775.25, 4800, 4800.9, 12000]) {
  const all = trace.at(second),
    cuts = pieces.map((x) => x.at(second));
  for (const k of [
    'consumed',
    'stomach',
    'intestine',
    'first',
    'blood',
    'other',
    'formed',
    'held',
    'waiting',
    'pipe',
    'stored',
    'removed',
  ])
    near(
      cuts.reduce((s, q) => s + q[k], 0),
      all[k],
      2e-7,
    );
  near(
    cuts.reduce((s, q) => s + q.target.marked, 0),
    all.target.marked,
  );
}
assert.throws(() => trace.at(-0.001), RangeError);
assert.throws(() => trace.at(60 * base.n + 0.001), RangeError);
// Check fractional clocks, an empty opening, multiple partial voids,
// both clocks, a final sip and an event cutting right through a jet.
const list = [
  meal,
  e('void', 0),
  e('water', 23, { amount: 500 }),
  e('walk', 31),
  e('void', 47, { amount: 61 }),
  { ...pie, at: 54 },
  e('meal', 79, { amount: 75, gi: 1, drinkRate: 2.5, duration: 5 }),
  e('void', 101, { amount: 35 }),
  e('void', 177),
];
for (const delay of [0, 5, 15]) {
  const run = make(list, { delay, initial: 0, threshold: 145 }, 212);
  const clone = structuredClone(run),
    a = D.metabolism(run);
  const cases = [
    { mode: 'time', left: 60, right: 120, phaseR: 50, width: 8, travel: 4 },
    { mode: 'fill', left: 13, right: 43.2, share: 7, phaseL: 75, phaseR: 15, width: 6, travel: 60 },
  ];
  for (const cfg of cases) {
    const p = J.create(a.renal, cfg);
    const experiment = T.create(run, p, { index: 1, from: 0.058, to: 0.815, exchange: 2.79, audit: a });
    for (const k of ['left', 'right']) {
      const tagged = experiment.tag[k].pulses;
      assert.equal(p[k].pulses.length, tagged.length);
      for (const q of p[k].pulses) {
        const z = tagged[q.index];
        for (const key of ['from', 'to', 'at', 'peak', 'finish', 'ml']) near(z[key], q[key]);
        assert(z.mg >= -1e-10 && z.mg <= q.mg + 1e-10);
      }
    }
    for (let i = 0; i <= run.n; i++) {
      const f = experiment.at(i * 60);
      near(f.balance, 0, 2e-7);
      near(f.blood, experiment.v.blood[i]);
      near(f.marked.fixed.before.mg, experiment.v.before[i]);
      near(f.marked.fixed.after.mg, experiment.v.stored[i]);
    }
    for (const t of [
      0,
      0.1,
      27.5,
      47 * 60,
      54 * 60 + 2.17,
      100 * 60 + 59.91,
      6060,
      6060.01,
      10620,
      12345.15,
      p.end,
    ]) {
      for (const after of [false, true]) {
        const q = experiment.at(t, after),
          h = experiment.history(q),
          b = experiment.bounds(q, h);
        near(h.opening + h.rows.reduce((s, x) => s + x.mg, 0), q.target.mg);
        near(
          h.rows.reduce((s, x) => s + x.marked, 0),
          q.target.marked,
        );
        near(q.balance, 0, 1e-7);
        if (t === 6060 && !after) {
          near(q.target.marked, q.bladder.marked * 0.35);
          near(q.target.ml, q.bladder.ml * 0.35);
        }
        for (const fit of [b.low, b.high]) certificate(b.steps, fit);
        assert.ok(b.low.mg <= q.target.marked + 1e-9 && q.target.marked <= b.high.mg + 1e-9);
      }
    }
    const drink = T.create(run, p, { index: 2, audit: a });
    assert.throws(() => T.create(run, p, { index: 2, from: 0.3, audit: a }), RangeError);
    near(drink.at(6060).balance, 0, 1e-7);
  }
  assert.deepEqual(run, clone);
}
console.log(
  'Bounds, fractional arrivals, meal partitions, unaffected day and 512 exhaustive allocations passed.',
);
