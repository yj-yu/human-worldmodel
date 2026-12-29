'use strict';
const assert = require('node:assert/strict');
for (const k of 'food_data foods dynamics specimen oral_label jet_clock jet_allocation jet_trace jet_sources'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
const { Dynamics: D, Foods: F, Jets: J, JetTrace: T, JetSources: U, OralLabel: L } = globalThis.HWMStudio;
const e = D.makeEvent;
const person = { mass: 71.92, height: 175, hr: 57.31, glucose: 88.9, fitness: 44, flow: 3.7 };
const pie = e('meal', 0, F.meal([F.entry('pie', 1, 'box')]));
const make = (items, renal = {}, n = 180) => D.plan({ ...person, renal: D.kidney(renal) }, items, n);
const sum = (a) => a.reduce((a, b) => a + b, 0);
const near = (a, b, eps = 3e-8) => assert(Math.abs(a - b) < eps, a + ' ≠ ' + b);
function example(run, config, options) {
  const audit = D.metabolism(run),
    plan = J.create(audit.renal, config);
  return T.create(run, plan, { ...options, audit });
}
// A separate calculation costing one full solve per minute. Tag the
// systemic input for that minute only, propagate through the original
// two clocks and read the sample without using the attribution kernel.
function isolated(trace, q, m) {
  const s = trace.v.source;
  const label = new Float64Array(s.n + 1);
  label[m + 1] = s.label[m + 1];
  const v = L.solve({ ...s, label }, trace.v.r);
  const formed = [0];
  for (let i = 1; i <= s.n; i++) formed[i] = formed[i - 1] + v.excreted[i];
  const tag = trace.plan.label((t) => {
    if (t <= 0) return 0;
    const j = Math.min(Math.floor(t / 60), s.n - 1),
      i = j + 1,
      u = t / 60 - j;
    const b = s.pool[j] + u * (s.pool[i] - s.pool[j]);
    const { mean } = L.minute(s.pool[j], b, u * v.supply[i], u * v.sink[i], u * label[i], v.fraction[j]);
    return formed[j] + u * s.renal.excreted[i] * mean;
  });
  const snap = tag.at(q.t);
  return {
    tag,
    mg: (q.cup ? snap.bladder.event.out : q.after ? snap.bladder.after : snap.bladder.before).mg,
  };
}
function check(trace, t, after, size = 69, exhaustive = false) {
  const q = trace.at(t, after),
    history = trace.history(q);
  const sheet = U.sheet(trace, q, history, size);
  const { c, grid, kept, entry, lo, hi } = sheet;
  near(c.mg, q.target.marked);
  near(sum(c.minutes), sum(c.jets));
  near(sum(c.jets), sum(grid.w));
  near(sum(grid.blood), entry.mg);
  near(sum(grid.arrivals), kept.mg);
  near(sum(grid.through), c.mg);
  assert.ok(grid.count <= size);
  assert.equal(c.minutes.length, Math.ceil(t / 60));
  if (!c.mg) assert.equal(kept.peak, -1);
  const varying = c.vary((z) => (z.m % 3 ? 5 : 0));
  for (let m = 0; m < c.n; m++) {
    assert(lo[m] <= varying[m] + 1e-10 && hi[m] >= varying[m] - 1e-10);
    if (exhaustive || m === kept.peak || m === entry.peak || m === c.n - 1) {
      const { tag, mg } = isolated(trace, q, m);
      near(mg, c.minutes[m]);
      const col = c.forward(m, m + 1);
      near(sum(col), mg);
      for (const [j, { side, pulse, weight }] of history.rows.entries()) {
        near(col[j], weight * tag[side].pulses[pulse.index].mg);
        if (pulse.to <= m * 60) near(col[j], 0, 1e-14);
      }
    }
  }
  const minutes = new Float64Array(c.n);
  for (let j = 0; j < c.p; j++) {
    if (!exhaustive && j % 13) continue;
    const row = c.reverse(j);
    near(sum(row), c.jets[j]);
    for (let m = 0; m < c.n; m++) minutes[m] += row[m];
  }
  if (exhaustive) for (let i = 0; i < c.n; i++) near(minutes[i], c.minutes[i]);
  for (let pos = 0; pos < grid.w.length; pos += exhaustive ? 1 : 151) {
    const x = pos % grid.count,
      y = Math.floor(pos / grid.count),
      p = grid.point(x, y);
    if (grid.w[pos] === 0) {
      assert.equal(p, null);
      continue;
    }
    const a = sheet.select(p.m, p.j);
    assert.equal(a.x, x);
    assert.equal(a.y, y);
    assert(a.joint > 0 && a.joint <= grid.w[pos] + 1e-10);
  }
  return sheet;
}
const run = make([pie, e('void', 80)]);
const trace = example(run);
const sheet = check(trace, 4800, false, 48, true);
assert.equal(sheet.kept.peak, 40);
assert.equal(sheet.entry.peak, 66);
near(sheet.maximum, 3.9195081544);
near(sheet.minimum, 3.2773732211);
near(sheet.c.input[66], 1503.093547, 1e-6);
near(sheet.c.minutes[40], 0.1090001, 1e-7);
assert.deepEqual(sheet.kept.edges, [25, 36, 45]);
assert.deepEqual(sheet.entry.edges, [35, 51, 65]);
assert.equal(sheet.select(-1), null);
assert.throws(() => sheet.c.vary(5.01), RangeError);
assert.throws(() => sheet.c.vary(() => -1), RangeError);
assert.throws(() => U.sheet(trace, trace.at(4800), undefined, 0), RangeError);

const mixed = make(
  [
    e('void', 0),
    { ...pie, at: 12 },
    e('water', 16, { amount: 420 }),
    e('walk', 29),
    e('void', 47, { amount: 61 }),
    e('meal', 70, { amount: 32, gi: 0.57, duration: 7 }),
    e('void', 100, { amount: 35 }),
    e('void', 160),
  ],
  { initial: 0, delay: 0 },
);
for (const config of [
  { left: 32.9, right: 66.3, phaseR: 78.9, travel: 4, width: 8 },
  { mode: 'fill', left: 13, right: 43.2, phaseR: 90, phaseL: 18.3, share: 34, travel: 4 },
]) {
  for (const options of [
    { from: 0.25, to: 1 / 3, exchange: 0.8 },
    { index: 1, exchange: 4.1 },
  ]) {
    const z = example(mixed, config, options);
    for (const [t, after] of [
      [0, false],
      [0, true],
      [7.12, false],
      [2101.3, false],
      [2820, false],
      [2820, true],
      [6000, false],
      [6000, true],
      [8364.16, false],
      [9600, true],
      [10800, false],
    ])
      check(z, t, after, 43);
  }
}
// If the pool is a sequence of closed minutes, the second difference
// of log mass is nonnegative as exchange increases (Laplace mixture).
const mass = Array.from({ length: 11 }, (_, i) => sum(sheet.c.vary(i / 2)));
for (let j = 1; j < mass.length - 1; j++) {
  assert(mass[j - 1] > mass[j] && mass[j] > mass[j + 1]);
  assert(mass[j] ** 2 <= mass[j - 1] * mass[j + 1] + 1e-9);
}
const full = example(
  make([pie, e('water', 30, { amount: 1400 }), e('void', 1430, { amount: 84 })], {}, 1440),
  { left: 12, right: 12.1 },
);
const c = U.sheet(full, full.at(85800));
assert(c.c.p > 13000 && c.grid.w.length <= 96 * 96);
near(sum(c.grid.w), c.c.mg);
