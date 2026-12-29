'use strict';
// Every pairing of 1 to 5 atoms drawn from 4 bins, including ties.
// Enumerate the outcomes independently of the greedy assignment.
const assert = require('node:assert/strict');
for (const k of 'food_data foods dynamics specimen oral_label jet_clock jet_allocation jet_trace jet_sources jet_journey jet_dwell jet_elapsed jet_windows jet_dwell_grid jet_dwell_plot'.split(
  ' ',
))
  require('../src/human_worldmodel/studio3d/assets/hwm_' + k + '.js');
const S = globalThis.HWMStudio;
const { JetDwell: A, Dynamics: D } = S;
const near = (x, y) => assert(Math.abs(x - y) <= 2e-9, [x, y].join(' vs '));
const n = 4;
const zeros = () => Array(n).fill(0);
// Rebuild an entropy completion and a family of proportional allocations
// from the two margins only. Test arbitrary fractional diagonal choices
// (including empty waiting rooms). No model delay is supplied.
function checkBand(a, b, mass) {
  const computed = A.envelope(a, b);
  const h = new Float64Array(n),
    old = new Float64Array(n);
  let radius = 0;
  for (const f of [1, 0.27, 0]) {
    h.fill(0);
    old.fill(0);
    let bound = 0;
    for (let j = 0; j < n; j++) {
      const waiting = old.reduce((s, x) => s + x, 0);
      const least = Math.max(0, b[j] - waiting);
      const most = waiting + a[j] ? (a[j] * b[j]) / (waiting + a[j]) : 0;
      const same = least + f * (most - least);
      bound += most - least;
      h[0] += same;
      for (let i = 0; i < j && waiting > 0; i++) {
        const x = (old[i] * (b[j] - same)) / waiting;
        old[i] -= x;
        h[j - i] += x;
      }
      old[j] = a[j] - same;
    }
    radius = bound / mass;
    near(computed.radius, radius);
    for (let d = 0; d <= n; d++) {
      const share = h.subarray(d).reduce((s, x) => s + x, 0) / mass;
      const { low, high, center } = computed.interval(d);
      assert(low <= share + 1e-10 && high + 1e-10 >= share);
      if (f === 1) near(center, share);
      if (d === 1) near(share - center, radius * (1 - f));
    }
  }
}
const unit = A.envelope([1, 1, 0], [0, 1, 1]);
near(unit.radius, 0.25);
assert.deepEqual([...unit.delay], [0.25, 0.5, 0.25]);
assert.throws(() => unit.interval(-1));
for (const [a, b] of [
  [[], []],
  [[0], [0]],
  [[1], [0]],
  [
    [0, 1],
    [1, 0],
  ],
  [[1], [1, 1]],
  [
    [1, 0],
    [2, -1],
  ],
  [[NaN], [0]],
])
  assert.throws(() => A.envelope(a, b));
let examples = 0;
for (let count = 1; count <= 5; count++) {
  const seen = new Map();
  function enumerate(depth, a, b, d) {
    if (depth < count) {
      for (let i = 0; i < n; i++)
        for (let j = i; j < n; j++) {
          a[i]++;
          b[j]++;
          d[j - i]++;
          enumerate(depth + 1, a, b, d);
          a[i]--;
          b[j]--;
          d[j - i]--;
        }
      return;
    }
    const id = [a, b].join('|');
    const row = seen.get(id) ?? {
      a: [...a],
      b: [...b],
      sample: Float64Array.from(d),
      min: zeros().fill(2),
      max: zeros().fill(-1),
      lo: n,
      hi: -1,
    };
    let med = -1,
      k = 0;
    for (let t = 0; t < n; t++) {
      const ratio = 1 - k / count;
      row.min[t] = Math.min(row.min[t], ratio);
      row.max[t] = Math.max(row.max[t], ratio);
      k += d[t];
      if (med === -1 && k * 2 >= count) med = t;
    }
    row.lo = Math.min(row.lo, med);
    row.hi = Math.max(row.hi, med);
    seen.set(id, row);
  }
  enumerate(0, zeros(), zeros(), zeros());
  for (const { a, b, min, max, sample, lo, hi } of seen.values()) {
    checkBand(a, b, count);
    const info = A.analyze({ entry: a, renal: b, mg: count, delay: sample });
    assert.equal(info.low, lo);
    assert.equal(info.high, hi);
    for (let t = 0; t < n; t++) {
      const { low, high } = info.tail(t);
      near(low, min[t]);
      near(high, max[t]);
      for (const opt of [false, true]) {
        const x = zeros(),
          y = zeros();
        let long = 0;
        A.couple(a, b, t, opt, (i, j, v) => {
          assert(i <= j && v > 0);
          x[i] += v;
          y[j] += v;
          if (j - i >= t) long += v;
        });
        assert.deepEqual(x, a);
        assert.deepEqual(y, b);
        near(long / count, opt ? high : low);
      }
    }
    examples++;
  }
}
assert(examples > 900);
assert.throws(() => A.couple([0, 1], [1, 0], 1, true));
assert.throws(() => A.couple([1, 1], [1, 0], 1, false));
assert.throws(() => A.couple([1, 0], [1, 0], 0.5, true));
assert.throws(() => A.couple([1], [1, 0], 1, true));
assert.throws(() => A.couple([2, -1], [1, 0], 1, true));
assert.throws(() => A.couple([0], [0], 1, false));
const e = D.makeEvent;
// The image can be resampled, but its probes and exports keep the
// original minute precision, including partially observed last bins.
function checkGrid(table) {
  const grid = S.JetDwellGrid.create(table.clock);
  const { n, first, last, mg } = grid;
  near(mg, table.mg);
  const box = S.JetDwellPlot.layout(274, 179, grid);
  for (const i of [first, last, Math.floor((first + last) / 2)]) {
    const xy = box.point(box.X(i + 0.5), box.Y(last + 0.5));
    near(xy[0], i);
    near(xy[1], last);
  }
  assert.throws(() => grid.sheet(1, 'illegal'));
  for (const k of ['min', 'model', 'max']) {
    for (const d of [1, 5, 15, 30, n]) {
      const sheet = grid.sheet(d, k);
      const entry = new Float64Array(n),
        renal = new Float64Array(n),
        delay = new Float64Array(n);
      let long = 0;
      sheet.each((i, j, v) => {
        assert(i <= j && v > 0);
        near(sheet.at(i, j), v);
        if (k === 'model' && i === j) near(grid.diagonal[i], v);
        entry[i] += v;
        renal[j] += v;
        delay[j - i] += v;
        if (j - i >= d) long += v;
      });
      near(long / mg, sheet.tail[{ min: 'low', model: 'actual', max: 'high' }[k]]);
      for (let t = 0; t < n; t++) {
        near(grid.entry[t], entry[t]);
        near(grid.renal[t], renal[t]);
        near(sheet.hist[t], delay[t]);
        if (k === 'model') near(grid.delay[t], delay[t]);
      }
      const peak = sheet.peak();
      assert.deepEqual(sheet.representative(-1), peak);
      const hit = sheet.representative(peak.i);
      assert.equal(hit.i, peak.i);
      let earlier = 0;
      for (let j = peak.i; j < hit.j; j++) earlier += sheet.at(peak.i, j);
      assert(earlier <= grid.entry[peak.i] / 2 && earlier + hit.v >= grid.entry[peak.i] / 2 - 1e-12);
      assert.deepEqual(sheet.near(hit.i + 0.25, hit.j - 0.25), hit);
      for (const [axis, step] of [
        ['i', 1],
        ['j', -1],
        ['i', -10],
        ['j', 10],
      ]) {
        const next = sheet.step(peak, axis, step);
        assert((next[axis] - peak[axis]) * step >= 0 && next.v === sheet.at(next.i, next.j));
      }
      const nearest = sheet.near(n + 10, -5);
      assert(nearest.v > 0 && nearest.v === sheet.at(nearest.i, nearest.j));
      assert.equal(sheet.at(2, 1), 0);
    }
  }
  const lines = S.JetDwellGrid.csv(grid, table, 15).trim().split('\r\n').slice(1);
  assert.equal(lines.length, n);
  const pairings = ['min', 'model', 'max'].map((k) => grid.sheet(15, k).hist);
  for (let i = 0; i < n; i++) {
    const row = lines[i].split(',').map(Number);
    assert.deepEqual(row, [
      i,
      table.time(i),
      table.time(i + 1),
      mg,
      grid.entry[i],
      grid.renal[i],
      grid.diagonal[i],
      i,
      ...pairings.map((h) => h[i]),
      15,
    ]);
  }
}

const course = [
  e('meal', 4, { amount: 75, duration: 20, gi: 0.65 }),
  e('water', 24, { amount: 500 }),
  e('void', 42, { amount: 60 }),
  e('void', 113, { amount: 73 }),
];
const run = D.plan(
  { mass: 71.92, height: 175, hr: 57.31, glucose: 88.9, fitness: 44, flow: 3.7, renal: D.kidney() },
  course,
  181,
);
const audit = D.metabolism(run);
for (const cfg of [
  {},
  { mode: 'fill', left: 37, right: 63, width: 3.8, phaseL: 20, phaseR: 80, share: 42 },
]) {
  const plan = S.Jets.create(audit.renal, cfg);
  for (const exchange of [0, 2.75, 5]) {
    const trace = S.JetTrace.create(run, plan, { audit, exchange, from: 0.2, to: 0.61 });
    for (const [seconds, after] of [
      [198.2, false],
      [2520, true],
      [5820.8, false],
      [6780, false],
      [6780, true],
      [9703.7, false],
    ]) {
      const pin = trace.at(seconds, after),
        table = S.JetJourney.create(trace, pin),
        clock = S.JetSources.clock(trace, pin);
      const ledger = A.mix(clock);
      if (!table) {
        assert(ledger.mg < 1e-8);
        continue;
      }
      near(table.mg, ledger.mg);
      const time = S.JetElapsed.create(clock);
      near(time.mg, ledger.mg);
      // The reverse sum of future payments must recover the blood
      // component of the existing retention-conditioned stock ledger.
      for (let m = 0; m <= table.n; m++) {
        const at = table.time(m),
          now = time.inventory(at);
        near(now.retained, table.bins[m][3]);
        near(now.mg, trace.body.at(at).blood);
        assert(now.retained <= now.mg + 1e-9);
        if (!now.mg) continue;
        const minutes = 15 * 60;
        const byEntry = time.inventory(Math.max(0, at - minutes));
        const v = now.share(minutes);
        assert(v >= 0 && v <= 1);
        if (at < minutes) near(v, 0);
        assert(now.mg * v <= byEntry.mg + 1e-8);
      }
      for (const t of [8.5, clock.steps[1].b, seconds * 0.593, seconds - 0.3]) {
        const snapshot = time.inventory(t);
        near(snapshot.mg, trace.body.at(t).blood);
        let last = 1;
        if (snapshot.mg)
          for (let k = 0; k < 140; k++) {
            const share = snapshot.share(k * 60);
            assert(share <= last + 1e-10);
            last = share;
          }
      }
      const age = time.profile(900);
      near(age.mg / ledger.mg, age.share);
      age.renal.forEach((x, i) => assert(x >= 0 && x <= ledger.renal[i] + 1e-10));

      if (exchange === 2.75 && (after || seconds === 5820.8)) checkGrid(table);
      for (const k of ['entry', 'renal']) ledger[k].forEach((q, i) => near(q, table.mass[k][i]));
      const band = A.envelope(ledger.entry, ledger.renal);
      const info = A.analyze(ledger);
      assert(info.low <= info.median && info.median <= info.high);
      for (const t of [0, 1, 5, 15, 30, 300]) {
        const { low, actual, high } = info.tail(t);
        assert(low <= actual + 1e-10 && high + 1e-10 >= actual);
        const bound = band.interval(t);
        assert(bound.low <= actual + 1e-9 && actual <= bound.high + 1e-9);
        if (!t) near(low, 1);
        if (t === 300) near(high, 0);
      }
      // Every entry cohort agrees with the existing pulse-by-pulse solver.
      ledger.entry.forEach((x, i) =>
        near(
          x,
          clock.forward(i, i + 1).reduce((a, b) => a + b, 0),
        ),
      );
    }
  }
}
console.log('Checked ' + examples + ' ordered integer marginal pairs.');

// Boundaries, ties, empty inventories, scale, cancellation and a long job.
{
  const { bounds, solve, limit } = S.JetWindows;
  const md = [1, 1, 0],
    out = [0, 1, 1];
  for (const scale of [1e-21, 1, 71.3, 1e21]) {
    const weight = (x) => x * scale;
    const a = md.map(weight),
      b = out.map(weight);
    for (const capped of [false, true]) {
      const t = bounds(a, b, 2, capped);
      near(t.low, 0);
      near(t.high, capped ? 0.25 : 0.5);
      near(t.maximizer[1] / scale, capped ? 0.5 : 1);
      assert.deepEqual(bounds(a, b, 2, capped), t);
      near(bounds(a, b, 0, capped).low, 1);
      near(bounds(a, b, 3, capped).high, 0);
    }
  }
  const a = new Array(80).fill(1),
    b = a.slice();
  b[0] = 0;
  b[79] = 2;
  let previous = 0;
  for (const f of solve(a, b, limit, true)) {
    assert(previous < f && f < 1);
    previous = f;
  }
  assert(previous > 0);
  const partial = solve(a, b, limit, false);
  assert(!partial.next().done);
  partial.return();
  assert(partial.next().done);
  for (const args of [
    [[], [], 1, true],
    [[1], [], 1, false],
    [[0], [0], 0, true],
    [[1], [2], 1, false],
    [[1, 1], [2, 0], 1, true],
    [[NaN], [0], 1, true],
    [[Infinity], [0], 1, true],
    [[-1, 2], [0, 1], 1, true],
    [[1], [-1], 0, true],
    [a, b, limit + 1, true],
    [a, b, 0.1, false],
    [a, b, -1, false],
    [a, b, 1, null],
  ])
    assert.throws(() => bounds(...args), RangeError);
}

// A fully specified table can still allow both answers about elapsed
// minutes. The model stays fixed while the admissible phase changes.
{
  const a = [0.25, 0.4, 0.35, ...new Array(30).fill(0)];
  const b = new Array(33).fill(0);
  b[2] = 0.2;
  b[15] = 0.3;
  b[17] = 0.5;
  // Construct the model according to the capped proportional rule
  // (the illustration in test_meal_elapsed is a separate fixed table).
  const delay = A.envelope(a, b).delay;
  const stats = A.analyze({ entry: a, renal: b, mg: 1, delay });
  const grid = { entry: a, renal: b, stats };
  const finish = (d) => {
    const work = S.JetWindows.compare(grid, { d, tail: stats.tail(d) });
    let previous = 0;
    for (;;) {
      const item = work.next();
      if (item.done) return item.value;
      assert(item.value > previous && item.value < 1);
      previous = item.value;
    }
  };
  for (let d = 1; d <= 15; d++) {
    const { steps, minutes, fixed, order } = finish(d);
    if (d === 15) {
      near(fixed.low, 0.325);
      near(fixed.high, 0.575);
      assert(fixed.low < 0.5 && fixed.high > 0.5);
    }
    near(order.low, stats.tail(d + 1).low);
    near(order.high, stats.tail(d).high);
    near(fixed.low, stats.tail(d + 1).actual);
    near(fixed.high, stats.tail(d).actual);
    for (const key of ['older', 'capped']) {
      const k = key === 'capped';
      const p = S.JetWindows.bounds(a, b, d + 1, k);
      near(minutes[key].low, p.low);
      assert.deepEqual(minutes[key].minimizer, p.minimizer);
      assert.deepEqual(minutes[key].maximizer, steps[key].maximizer);
      near(minutes[key].high, steps[key].high);
    }
  }
  assert.throws(() => finish(0), RangeError);
  assert.throws(() => finish(16), RangeError);
}
