'use strict';
for (const m of 'math atlas_data atlas_details skin_model atlas_renderer urinary_data food_data foods dynamics urinary urinary_render body jet_clock jet_trigone jet_path jet_mesh jet_render specimen oral_label jet_allocation jet_trace jet_sources jet_journey'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + m + '.js');
const S = global.HWMStudio,
  { Urinary: U, Dynamics: D } = S;

const e = D.makeEvent;
const pie = e('meal', 0, S.Foods.meal([S.Foods.entry('pie', 1, 'box')]));
const person = {
  mass: 71.92,
  height: 175,
  hr: 57.31,
  glucose: 88.9,
  fitness: 44,
  flow: 3.7,
  renal: D.kidney(),
};
function traceFor(events, option = {}, cfg = {}, n = 181) {
  const day = D.plan(person, events, n);
  const audit = D.metabolism(day),
    plan = S.Jets.create(audit.renal, cfg);
  return S.JetTrace.create(day, plan, { ...option, audit });
}

const assert = require('node:assert/strict'),
  J = S.JetJourney;
function near(a, b, eps = 1.3e-8) {
  assert(Math.abs(a - b) < eps, [a, b].join(' vs '));
}
const meal = e('meal', 20, { amount: 60, duration: 9, gi: 0.63, fat: 17, protein: 22 });
const schedule = [
  pie,
  meal,
  e('void', 26, { amount: 54 }),
  e('void', 62, { amount: 30 }),
  e('void', 80, { amount: 42 }),
  e('void', 120),
];
const cfg = { mode: 'fill', left: 39.7, right: 81.4, phaseL: 50.6, share: 62 };
const exchange = 1.75;
function check(trace, t, after = false) {
  const pin = trace.at(t, after),
    tab = J.create(trace, pin);
  if (!tab) {
    assert(pin.target.marked <= 1e-8);
    return;
  }
  let prev = 0;
  for (const key of tab.keys) {
    near(
      tab.mass[key].reduce((a, b) => a + b),
      pin.target.marked,
    );
    const { from, to, m } = tab.quantile(key);
    assert(tab.total[key][m] < pin.target.marked / 2 && tab.total[key][m + 1] >= pin.target.marked / 2);
    assert(from >= prev && to > from && to <= t);
    prev = from;
  }
  for (const bin of tab.bins) {
    assert(bin.every((x) => x >= 0));
    near(
      bin.reduce((a, b) => a + b),
      tab.mg,
    );
  }
  near(tab.bins[0][0], tab.mg);
  assert.deepEqual(tab.bins.at(-1), [0, 0, 0, 0, 0, tab.mg]);
  for (const k of tab.keys) assert.equal(tab.total[k].at(-1), tab.mg);
  assert.equal(tab.at(t), tab.n);
  assert.equal(tab.at(60 * 2 + 50), Math.min(tab.n, 2));
  assert.throws(() => tab.quantile('other'));
  assert.throws(() => tab.quantile('entry', 0));
  assert.equal(J.csv(tab).trim().split('\r\n').length, 1 + tab.n);
  return tab;
}
const base = traceFor(schedule, { exchange }, cfg);
for (const t of [
  0,
  0.5,
  60,
  310.97,
  26 * 60,
  26 * 60 + 0.05,
  61 * 60,
  78 * 60 + 0.36,
  80 * 60,
  119 * 60 + 0.1,
  120 * 60,
  178 * 60,
]) {
  for (const post of [true, false]) check(base, t, post);
}
const pin = base.at(80 * 60);
const shared = check(base, pin.t);
const { run } = base.v.source;
// Each mass column must also be reproduced by a forward label that
// physically stops at the chosen boundary and leaves all other fluxes
// unperturbed. Retain coincident and subsequent withdrawals.
const { plan } = base;
function kept(f) {
  const b = f.bladder;
  return (b.event ? b.event.out : b.before).mg;
}
const audit = D.metabolism(run);
for (const m of [1, 8, 10, 12, 18, 24, 30, 40, 60, 62, 74, 79]) {
  // Mark only the early part of the meal.
  if (m < 20) {
    const early = S.JetTrace.create(run, plan, { audit, exchange, to: m / 20 });
    near(early.at(pin.t).target.marked, shared.total.intake[m]);
  }
  // Prevent all later entry from the stomach. Only material already
  // present in the intestine at m can still reach blood. In the second
  // test, prevent absorption as well. No use of the inverse matrix.
  for (const k of ['gastric', 'entry']) {
    const row = structuredClone(audit.rows[0]);
    const dt = k === 'entry' ? 0 : 0.06;
    const keep = 1 - dt + dt ** 2 / 2 - dt ** 3 / 6 + dt ** 4 / 24;
    for (let u = m + 1; u <= run.n; u++) {
      row.consumed[u] = row.consumed[m];
      row.stomach[u] = row.stomach[m];
      row.intestine[u] = row.intestine[u - 1] * keep;
      row.absorbed[u] = row.consumed[m] - row.stomach[m] - row.intestine[u];
    }
    const limited = S.JetTrace.create(run, plan, {
      audit: { ...audit, rows: [row, ...audit.rows.slice(1)] },
      exchange,
    });
    near(limited.at(pin.t).target.marked, shared.total[k][m]);
  }
  // Label only early renal production.
  const tag = plan.label((s) => base.body.through(Math.min(s, 60 * m)));
  near(kept(tag.at(pin.t)), shared.total.renal[m]);
  // Early arrivals present immediately after m survive the remaining
  // withdrawals and the 42% target collection.
  const early = base.at(m * 60, true).bladder.marked;
  const factor = (m < 26 ? 0.46 : 1) * (m < 62 ? 0.7 : 1) * 0.42;
  near(early * factor, shared.total.arrival[m]);
}
// Two competing rate-limited drinks, an untimed food and the last
// portion of a paced mixed meal use the same day-wide coefficients.
const drink = (at) => e('meal', at, { amount: 75, duration: 5, drinkRate: 2.5 });
for (const index of [0, 1, 2]) {
  const trace = traceFor([drink(0), drink(5), e('meal', 14, { amount: 47 }), e('void', 131)], { index });
  check(trace, 7860);
  check(trace, 181 * 60);
}
const two = traceFor(schedule, { index: 1, from: 0.21, to: 0.86, exchange }, cfg);
check(two, 4104.09);
const last = traceFor([pie, e('void', 80)], { from: 11 / 12 });
const end = check(last, 4800);
assert(end.mass.intake.every((x, i) => i === 18 || i === 19 || x === 0));
const single = check(traceFor([pie, e('void', 80)]), 4800);
assert.deepEqual(
  single.keys.map((k) => single.quantile(k).m),
  [8, 25, 36, 46, 51],
);
near(single.mg, 3.9195081544);
