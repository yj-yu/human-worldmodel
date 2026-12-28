'use strict';
const assert = require('node:assert/strict');
for (const name of ['food_data', 'foods', 'dynamics', 'meal_model', 'pathway', 'specimen'])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { Dynamics: D, Pathway: P, Specimen: S } = globalThis.HWMStudio;
const e = D.makeEvent;
const near = (a, b, eps = 1e-8) => assert(Math.abs(a - b) <= eps, `expected ${a} ≃ ${b}`);
const led = (renal, list = [], n = 180) => P.ledger(D.plan({ renal: D.kidney(renal) }, list, n));
const base = [
  e('meal', 0, { amount: 60 }),
  e('walk', 30, { amount: 5.5, duration: 15 }),
  e('meal', 45, { duration: 20, amount: 300, fat: 84, protein: 24 }),
  e('void', 125),
];
// The two visible ureters represent one delay line. At t=0 it already
// contains fasting fluid, even if the starting bladder was empty.
for (const delay of [0, 1, 2, 5, 12, 15]) {
  const l = led({ delay, initial: 0, concentration: 143.7 }, base);
  const { renal: r } = l;
  for (let t = 0; t <= l.n; t++) {
    const packets = S.inFlight(l, t);
    assert.equal(packets.length, delay);
    let ml = 0,
      mg = 0;
    for (const [i, q] of packets.entries()) {
      assert.equal(q.origin, t - i);
      assert.equal(q.arrival, t + delay - i);
      assert(q.arrival > t && q.origin <= t);
      near(q.mgDl, (100 * q.mg) / q.ml);
      if (q.arrival <= l.n) {
        near(q.ml, r.incoming[q.arrival]);
        near(q.mg, r.delivered[q.arrival]);
      }
      ml += q.ml;
      mg += q.mg;
    }
    near(ml, r.transitVolume[t]);
    near(mg, r.transitMass[t]);
  }
  assert.throws(() => S.inFlight(l, -1), RangeError);
  assert.throws(() => S.inFlight(l, 1.5), RangeError);
  assert.throws(() => S.inFlight(l, l.n + 1), RangeError);
}

// Compare a forward tag with the independently computed adjoint weight
// for every one of the first 88 one-minute sources. Partial withdrawals,
// a void at arrival, two successive withdrawals, a dry bladder, no lag
// and a delay crossing the end of the observation window all occur here.
for (const delay of [0, 1, 5, 15]) {
  const list = [
    e('meal', 0, { amount: 132 }),
    e('void', 22, { amount: 35 }),
    e('void', 23, { amount: 50 }),
    e('void', 39),
    e('void', 87),
  ];
  const l = led({ delay, initial: 0 }, list, 88);
  const r = l.renal;
  const checks = r.samples.map((s) => S.build(l, s.at));
  for (let origin = 1; origin <= 88; origin++) {
    let released = 0;
    for (let t = 0; t <= 88; t++) {
      const q = S.tagged(l, origin, t);
      assert.equal(!!q.source, t >= origin);
      assert.equal(q.age, t >= origin && t < origin + delay ? t - origin : null);
      if (q.age != null) near(q.moving.mg, S.inFlight(l, t)[q.age].mg);
      near(q.mixture.mg, r.mass[t]);
      near(q.mixture.ml, r.volume[t]);
      assert.equal(q.mixture.mgDl == null, r.volume[t] === 0);
      near(q.moving.mg + q.retained.mg + q.released.mg, q.source?.mg ?? 0);
      near(q.moving.ml + q.retained.ml + q.released.ml, q.source?.ml ?? 0);
      const sample = checks.find((z) => z.end === t);
      const contribution = sample && t >= origin ? sample.contribution[origin] : 0;
      near(q.collected.mg, contribution * r.excreted[origin]);
      near(q.collected.ml, contribution * r.formed[origin]);
      released += contribution;
      near(q.released.mg, released * r.excreted[origin]);
      if (!sample) continue;
      for (const f of [0, 0.19, 0.5, 0.875, 1]) {
        const live = S.tagged(l, origin, t, {
          at: t,
          out: f * r.voided[t],
          left: r.beforeVolume[t] - f * r.voided[t],
          mass: r.beforeMass[t] - f * r.released[t],
        });
        near(live.collected.ml, q.collected.ml * f);
        near(live.collected.mg, q.collected.mg * f);
        near(live.retained.mg, q.retained.mg + q.collected.mg * (1 - f));
        near(live.released.mg, q.released.mg - q.collected.mg * (1 - f));
        assert(live.retained.mg <= live.mixture.mg + 1e-8);
      }
    }
  }
  assert.throws(() => S.tagged(l, 0, 0), RangeError);
  assert.throws(() => S.tagged(l, 1, 9, { at: 10 }), RangeError);
  assert.throws(() => S.tagged(l, 1, 89), RangeError);
}

const example = led({}, base);
const obs = S.build(example, 125),
  point = S.location(obs, 45);
if (process.argv.includes('--example')) {
  const summary = (r) => {
    const { formed, later, inBladder, enRoute, stock } = S.location(r, 45);
    return {
      ml: r.sample.ml,
      mg: r.sample.mg,
      pct: r.sample.pct,
      bladder: r.bladder,
      transit: r.transit,
      formed,
      later,
      inBladder,
      enRoute,
      stock,
    };
  };
  console.log(JSON.stringify([summary(obs), summary(S.build(example, 125, 'mixed'))]));
}
assert(obs.scheduled);
near(obs.sample.ml, 200);
near(obs.bladder.ml, 100);
near(obs.transit.ml, 4);
near(point.formed.ml, 36);
near(point.later.ml, 60);
near(point.enRoute.ml, 4);
near(point.inBladder.ml, 136);
near(obs.sample.mg, example.renal.samples[0].mg);
near(obs.sample.pct, example.renal.samples[0].weightVolumePct);
near(obs.sample.pct, obs.sample.mgDl / 1000);

const empty = led({ initial: 0, background: 0.75 }, [e('void', 0)]);
assert.equal(S.build(empty, 0).sample.pct, null);
assert.equal(S.location(S.build(empty, 0), 0).inBladder.mgDl, null);
assert.equal(S.build(led({ trace: 0 }), 0).sample.pct, 0);
for (const v of [null, -1, 181, Infinity, NaN, 1.01, '0']) {
  assert.throws(() => S.build(example, v));
  assert.throws(() => S.location(obs, v));
}
for (const v of [null, -1, 16, Infinity, NaN, 1.5, '0']) assert.throws(() => S.build(example, 45, 'mixed', v));
assert.throws(() => S.build(example, 45, 'mix'));
assert.throws(() => S.portion(0, -1));

// Independent, deliberately quadratic reference. Integrate the survival
// function analytically, then walk through every later removal for each
// source pulse. No use of the forward recurrence or its transpose.
function checkAll(a) {
  const r = a.ledger.renal,
    n = a.end,
    d = a.k.delay;
  const integral = (t) =>
    a.k.kind === 'shift' || d === 0 ? Math.max(0, d - t) : (t + d) * Math.exp((-2 * t) / d);
  function fraction(birth, at) {
    if (at < birth) return 0;
    return 1 - integral(at - birth) + integral(at - birth + 1);
  }
  const takes = a.events;
  let carried = 0,
    remain = a.take;
  for (let i = n; i >= 0; i--) {
    if (i < n) remain *= 1 - takes[i];
    if (i > 0) carried += remain * (integral(i - 1) - integral(i));
    near(a.W[i], remain);
  }
  near(carried * r.baseline, a.transit.mg);
  near(carried * r.settings.background, a.transit.ml);
  near(remain * r.settings.initial, a.bladder.ml);
  near(remain * r.initialMass, a.bladder.mg);
  for (let i = 1; i <= n; i++) {
    let sum = 0,
      p = a.take;
    for (let j = n; j >= i; j--) {
      if (j < n) p *= 1 - takes[j];
      sum += p * (fraction(i, j) - fraction(i, j - 1));
    }
    assert(a.contribution[i] >= 0 && a.contribution[i] <= a.take + 1e-12);
    near(sum, a.contribution[i], 2e-12);
  }
  for (let t = 0; t <= n; t++) {
    const v = S.location(a, t);
    for (const u of ['ml', 'mg']) {
      const tol = 1e-7;
      near(v.formed[u] + v.later[u] + a.transit[u] + a.bladder[u], a.sample[u], tol);
      near(v.inBladder[u] + v.enRoute[u] + v.later[u], a.sample[u], tol);
      assert(v.inBladder[u] <= v.stock[u] + tol && v.enRoute[u] <= v.moving[u] + tol);
      near(v.delta[u], v.source[u] * a.contribution[t]);
    }
    const link = a.k.delay === r.settings.delay && (a.k.shift || d === 0);
    if (link) {
      near(v.stock.mg, (t === n ? r.beforeMass : r.mass)[t]);
      near(v.stock.ml, (t === n ? r.beforeVolume : r.volume)[t]);
      near(v.arrived.mg, r.delivered[t]);
      near(v.arrived.ml, r.incoming[t]);
      near(v.moving.ml, r.transitVolume[t]);
      near(v.moving.mg, r.transitMass[t]);
    }
  }
  assert(a.drift.every((x) => x < 1e-7));
  assert(a.water.drift < 1e-7 && a.sugar.drift < 1e-7);
  if (takes[n]) {
    near(a.sample.ml + a.post.ml, a.water.before[n]);
    near(a.sample.mg + a.post.mg, a.sugar.before[n]);
  } else assert.deepEqual(a.sample, a.post);
}
const list = [
  ...base,
  e('void', 0, { amount: 5 }),
  e('water', 3, { amount: 570 }),
  e('void', 4, { amount: 15 }),
  e('void', 44, { amount: 45 }),
  e('void', 61, { amount: 22 }),
  e('void', 90, { amount: 55 }),
  e('void', 157, { amount: 23 }),
];
for (const delay of [0, 1, 5, 15]) {
  const r = led({ delay, concentration: 350, initial: 180, threshold: 140, background: 0.3 }, list);
  for (const kind of ['mixed', 'shift']) {
    for (const m of [0, 1, 2, 4, 19, 44, 60, 89, 90, 125, 126, 157, 164, 180]) checkAll(S.build(r, m, kind));
    for (const k of [0, 5, 15]) checkAll(S.build(r, 127, kind, k));
  }
  const cleared = S.build(r, 157);
  assert.equal(cleared.bladder.ml, 0);
  assert.equal(cleared.transit.mg, 0);
  assert.equal(cleared.volume[125 - delay], 0);
  if (delay) assert(cleared.volume[126 - delay] > 0);
  const blank = led({ delay }, []);
  const future = led({ delay }, [e('meal', 47, { amount: 160 }), e('void', 83)]);
  for (const kind of ['shift', 'mixed']) {
    const x = S.build(blank, 39, kind),
      y = S.build(future, 39, kind);
    assert.deepEqual(x.sample, y.sample);
    assert.deepEqual(S.location(x, 16), S.location(y, 16));
  }
}
for (const kind of ['shift', 'mixed']) {
  const large = led({ delay: 15, initial: 600, concentration: 5000 }, list, 1440);
  const x = S.build(large, 1440, kind);
  near(x.sample.ml, x.post.ml);
  assert(S.location(x, 1440).enRoute.ml === 0);
  assert(x.sugar.drift < 1e-7);
}
for (const sample of [
  S.build(empty, 0),
  obs,
  S.build(led({}, list), 145, 'mixed', 10),
  S.build(led({}, list), 90, 'mixed', 6),
]) {
  const [columns, ...items] = S.csv(sample)
    .trimEnd()
    .split('\r\n')
    .map((row) => row.split(','));
  assert.equal(items.length, sample.end + 2);
  assert(items.every((row) => row.length === columns.length));
  for (const [key, number] of [
    ['share_ml', sample.sample.ml],
    ['share_glucose_mg', sample.sample.mg],
  ]) {
    near(
      items.reduce((x, row) => x + Number(row[columns.indexOf(key)]), 0),
      number,
    );
  }
  assert.equal(items[0][columns.indexOf('target_glucose_pct_wv')] === '', sample.sample.pct === null);
  assert.equal(items[0][columns.indexOf('formation_end_min')], '');
  assert.equal(items[1][columns.indexOf('formation_end_min')], '');
  assert.equal(items[0][columns.indexOf('selection')], sample.scheduled ? 'simulated_void' : 'bladder_contents');
}

// Check the compact specimen balance in the world viewer against the
// independent per-minute ledger. Include voids at the opening instant,
// earlier than the delay, after partial emptying and after a full day.
for (const delay of [0, 1, 3, 7, 15]) {
  for (const renal of [
    {},
    { concentration: 143.7, initial: 175, background: 0.3 },
    { initial: 0, trace: 0 },
  ]) {
    const run = D.plan({ renal: D.kidney({ ...renal, delay }) }, [...list, e('void', 1439)], 1440);
    const { renal: r } = D.metabolism(run);
    let mg = 0,
      ml = 0;
    for (const s of run.samples) {
      const b = S.balance(run, s.at);
      near(b.opening.mg, r.initialMass);
      near(b.inflight.mg, r.transitMass[0]);
      near(b.inflight.ml, r.transitVolume[0]);
      near(b.transit.mg, r.transitMass[s.at]);
      near(b.transit.ml, r.transitVolume[s.at]);
      near(b.earlier.mg, mg);
      near(b.earlier.ml, ml);
      near(b.formed.mg, run.data.glucoseLoss[s.at]);
      near(
        b.formed.ml,
        r.formed.slice(0, s.at + 1).reduce((p, q) => p + q),
      );
      near(b.released.mg, s.mg);
      near(b.residual.mg, r.mass[s.at]);
      near(b.error.ml, 0);
      near(b.error.mg, 0);
      mg += s.mg;
      ml += s.ml;
    }
    assert.throws(() => S.balance(run, 39), RangeError);
  }
}
const unconfigured = D.plan({}, [e('void', 40)]);
near(S.balance(unconfigured, 40).error.mg, 0);
