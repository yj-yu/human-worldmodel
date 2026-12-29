'use strict';
const assert = require('node:assert/strict');
for (const name of ['food_data', 'foods', 'dynamics', 'jet_clock'])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { Dynamics: D, Foods: F, Jets: J } = globalThis.HWMStudio;
const near = (a, b, eps = 1e-8) => assert.ok(Math.abs(a - b) < eps, a + ' vs ' + b);
const e = D.makeEvent;
const person = { mass: 71.92, height: 175, hr: 57.31, glucose: 88.9, fitness: 44, flow: 3.7 };
const pie = e('meal', 0, F.meal([F.entry('pie', 1, 'box')]));
const day = (renal = {}, events = [pie, e('void', 80)], n = 180) =>
  D.metabolism(D.plan({ ...person, renal: D.kidney(renal) }, events, n)).renal;
const sample = day(),
  base = J.create(sample);
const first = base.at(4800);
near(first.fixed.before.ml, 164);
near(first.fixed.before.mg, 9.79954375824306);
near(first.fixed.before.mgDl, 5.97533155990429);
near(first.bladder.before.ml, 164);
assert.equal(first.bladder.after.mgDl, null);
near(first.left.flow.ml, 0.2);
near(first.right.flow.ml, 0);
near(first.left.active[0].left, 0.5);
near(first.left.active[0].pulse.peak, 4800);
near(base.initial.ml, 4);
near(base.left.steadyDelay, 300);
near(base.left.hold, 248.75);
near(first.pipe.ml, 1 / 3);
near(first.bladder.event.out.mg, first.bladder.before.mg);
assert.equal(base.at(4800 - 1e-6).bladder.event, null);
assert.ok(base.at(4800 + 1).bladder.after.ml > 0);
const grid = base.sweep(4800);
assert.equal(grid.length, 64);
assert.ok(Math.max(...grid.map((x) => x.mgDl)) - Math.min(...grid.map((x) => x.mgDl)) > 0.003);
for (const item of grid) near(item.ml, 164);

// A discharge straddles time zero. Only its second half enters today's
// bladder. Take a 30% specimen in mid-pulse and a full one mid-day.
const schedule = [
  e('void', 0, { amount: 30 }),
  e('water', 0, { amount: 500 }),
  pie,
  e('void', 5, { amount: 50 }),
  e('void', 15),
  e('void', 34, { amount: 40 }),
  e('void', 80, { amount: 70 }),
];
const run = day({ initial: 27, concentration: 81, background: 0.8 }, schedule);
const mid = J.create(run);
near(mid.at(0).bladder.before.ml, 27);
near(mid.at(0).bladder.before.mg, 21.87);
near(mid.at(0).bladder.after.ml, 18.9);
near(mid.at(0).bladder.arrived.mg, 0);
near(mid.at(1.25).bladder.arrived.ml, 1 / 6);
near(mid.at(2.5).bladder.arrived.ml, 1 / 6);
near(mid.at(25).bladder.arrived.ml, 1 / 3);
const locked = J.create(run, { mode: 'fill' });
assert.ok(locked.left.pulses.length > mid.left.pulses.length);
assert.ok(Math.abs(locked.at(2200).bladder.after.ml - mid.at(2200).bladder.after.ml) > 0.001);
const partial = locked.sweep(34 * 60, 4);
for (const row of partial) {
  const other = J.create(run, { mode: 'fill', phaseL: row.phaseL, phaseR: row.phaseR }).at(34 * 60);
  near(row.mgDl, other.bladder.before.mgDl);
  near(row.mg, other.bladder.before.mg);
  near(row.ml, other.bladder.before.ml);
}

// Independent integration of minute quantities across arbitrary boundaries.
function total(r, k, start, end) {
  let acc = Math.max(0, Math.min(0, end) - start) * (k === 'ml' ? r.settings.background : r.baseline);
  const data = k === 'ml' ? r.formed : r.excreted;
  for (let i = Math.max(0, Math.floor(start / 60)); i * 60 < end; i++) {
    const seconds = Math.min(end, 60 * (i + 1)) - Math.max(60 * i, start);
    if (seconds > 1e-8) acc += seconds * data[i + 1];
  }
  return acc / 60;
}
function check(r, options) {
  const result = J.create(r, options),
    cfg = result.cfg;
  for (const c of [result.left, result.right]) {
    const pulses = c.pulses;
    for (const [j, p] of pulses.entries()) {
      if (j) {
        near(p.from, pulses[j - 1].to);
        assert.ok(p.at >= pulses[j - 1].finish - 1e-7);
      }
      near(p.to + c.hold, p.launch);
      near(p.at - p.launch, cfg.travel);
      if (cfg.mode === 'time') near(p.to - p.from, c.period);
      else if (p.to - p.from > cfg.width + 1e-7) near(p.ml, c.target);
      for (const key of ['ml', 'mg']) near(p[key], c.share * total(r, key, p.from, p.to));
    }
  }
  let latest = 0,
    peak = 0;
  for (let i = 0; i < r.formed.length; i++) {
    const f = result.at(60 * i);
    near(f.fixed.before.ml, r.beforeVolume[i]);
    near(f.fixed.before.mg, r.beforeMass[i]);
    near(f.fixed.after.ml, r.volume[i]);
    near(f.fixed.after.mg, r.mass[i]);
    near(f.fixed.event?.out.ml ?? 0, r.voided[i]);
    near(f.fixed.event?.out.mg ?? 0, r.released[i]);
    latest += r.formed[i];
    peak += r.excreted[i];
    near(f.formed.ml, latest);
    near(f.formed.mg, peak);
  }
  // Scrub both ways and include the day endpoints. Integrate the pulse
  // profile on each occupied branch independently from the stock ledger.
  for (let i = 0; i <= 275; i++) {
    const t = i === 0 ? 0 : i === 275 ? result.end : (result.end * ((i * 137) % 277)) / 277;
    const f = result.at(t);
    for (const key of ['ml', 'mg']) {
      near(f.balance[key], 0);
      near(f.formed[key] + result.initial[key], f.bladder.arrived[key] + f.transit[key]);
      near(
        f.bladder.arrived[key] + result.alternative.initial[key],
        f.bladder.after[key] + f.bladder.removed[key],
      );
      for (const leg of [f.left, f.right]) {
        const a = leg.active;
        near(
          leg.pipe[key],
          a.reduce((v, p) => v + p.inPipe[key], 0),
        );
        near(
          leg.flow[key],
          a.reduce((v, p) => v + p.rate[key], 0),
        );
        for (const segment of [leg.pipe, leg.held, leg.waiting, leg.admitted, leg.flow, f.bladder.after])
          assert.ok(segment[key] >= -1e-8);
        for (const p of a) {
          assert.ok(p.back <= p.center && p.center <= p.front);
          assert.ok(p.pulse.to <= t + 1e-7 && p.left <= p.entered);
        }
      }
    }
  }
  assert.deepEqual(result.at(13), result.at(13));
}
for (const r of [
  run,
  day({ initial: 0, trace: 0, delay: 0, background: 0.2 }, schedule),
  day({ initial: 600, concentration: 4000, delay: 15, threshold: 135 }, schedule),
]) {
  const copy = JSON.stringify(r);
  for (const mode of ['time', 'fill']) {
    check(r, { mode });
    check(r, { mode, phaseL: 93, phaseR: 100, share: 73, width: 8, travel: 4, left: 12, right: 133 });
  }
  assert.equal(copy, JSON.stringify(r));
}
const empty = J.create(day({ initial: 0, delay: 0, trace: 0 }, [e('void', 0)]), { phaseL: 25, phaseR: 90 });
assert.equal(empty.at(0).bladder.before.mgDl, null);
near(empty.left.hold, 0);
near(empty.left.steadyDelay, 51.25);
near(empty.at(86).bladder.before.mgDl, 0);
assert.ok(empty.initial.ml > 0);

// Changing any production beyond this minute cannot alter even an active
// packet, an earlier void, or the response of the volume-triggered clock.
for (const mode of ['time', 'fill']) {
  const altered = { ...run, formed: run.formed.slice(), excreted: run.excreted.slice() };
  altered.formed.fill(13, 36);
  altered.excreted.fill(2, 36);
  const one = J.create(run, { mode }),
    two = J.create(altered, { mode });
  for (const t of [0, 6, 330, 60 * 35 - 0.01, 60 * 35]) assert.deepEqual(one.at(t), two.at(t));
  assert.deepEqual(one.sweep(2100, 3), two.sweep(2100, 3));
}
for (const v of [
  { bad: 1 },
  { mode: 'void' },
  { width: 0 },
  { phaseL: Infinity },
  { share: NaN },
  { travel: -2 },
  { left: 151 },
])
  assert.throws(() => J.create(run, v), RangeError);
for (const t of [-1, Infinity, NaN, base.end + 0.1]) {
  assert.throws(() => base.at(t), RangeError);
  assert.throws(() => base.sweep(t), RangeError);
}
assert.throws(() => base.sweep(1, 1), RangeError);
console.log('Bilateral delivery, fixed-world parity, local pulse stocks and phase-grid checks passed');
