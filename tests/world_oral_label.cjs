'use strict';
const assert = require('node:assert/strict');
for (const name of ['food_data', 'foods', 'dynamics', 'specimen', 'oral_label'])
  require('../src/human_worldmodel/studio3d/assets/hwm_' + name + '.js');
const { Dynamics: D, OralLabel: L, Foods: F } = globalThis.HWMStudio;
const e = D.makeEvent;
const profile = { mass: 71.92, height: 175, hr: 57.31, glucose: 88.9, fitness: 44, flow: 3.7 };
const pie = e('meal', 0, F.meal([F.entry('pie', 1, 'box')]));
const run = (p = {}, events = [pie, e('void', 80)], n = 210) =>
  D.plan({ ...profile, renal: D.kidney(p) }, events, n);
const near = (x, y, tol = 1e-8) => assert.ok(Math.abs(x - y) <= tol, [x, y].join(' vs '));

// Closed-form limits, then an independent high-resolution RK4 integral of
// the marked MASS and its disappearance from the space. Unequal uptake,
// uneven loss, a flat pool with large exchange and a near-cancelling case.
assert.deepEqual(L.minute(1, 1, 0, 0, 0, 0.27), { h: 1, f: 0.27, mean: 0.27 });
assert.deepEqual(L.minute(12, 1, 0, 11, 0, 0.27), { h: 1, f: 0.27, mean: 0.27 });
near(L.minute(20, 20, 5, 5, 0, 0.75).f, 0.75 * Math.exp(-0.25), 1e-15);
near(L.minute(20, 30, 10, 0, 10, 0.5).f, 2 / 3, 1e-15);
near(L.minute(20, 20, 1e-11, 1e-11, 1e-11, 0).mean, 2.5e-13, 1e-22);
for (const [b, i, o, l, f] of [
  [1, 8, 1, 2, 0.3],
  [10, 50, 59, 43, 0.48],
  [100, 0.04, 0, 0.03, 0],
  [100, 0, 19, 0, 1],
  [12, 32, 32, 28, 0.1],
  [12130, 400, 400.00000001, 10, 0.997],
]) {
  const n = 5000,
    h = 1 / n;
  let mass = b * f,
    mean = 0;
  const density = (x, m) => m / (b + x * (i - o));
  for (let j = 0; j < n; j++) {
    const t = j * h,
      k1 = density(t, mass),
      k2 = density(t + h / 2, mass + (h * (l - o * k1)) / 2),
      k3 = density(t + h / 2, mass + (h * (l - o * k2)) / 2),
      k4 = density(t + h, mass + h * (l - o * k3));
    const u = (k1 + 2 * k2 + 2 * k3 + k4) / 6;
    mass += h * (l - o * u);
    mean += h * u;
  }
  const res = L.minute(b, b + i - o, i, o, l, f);
  near(res.mean, mean, 2e-10);
  near(res.f, mass / (b + i - o), 2e-10);
  near(b * f + l - (b + i - o) * res.f, o * res.mean, 2e-10);
}

// Same day, same physical trajectories, different invisible exchange.
const day = run(),
  backup = structuredClone(day),
  s = L.source(day, 0);
const v = L.solve(s),
  two = L.solve(s, 2),
  five = L.solve(s, 5);
const u = L.frame(v, 80),
  d = L.difference(v, 80);
near(u.sample.ml, 164);
near(u.sample.mg, 9.79954375824306);
near(u.opening, 4.16052);
near(u.tagged.mg, 3.9195557766241573);
near(u.tagged.mgDl, 2.3899730345269);
near(u.fraction, 0.39997329195323);
near(u.low, 0);
near(u.high, 5.63902375824306);
near(L.frame(two, 80).tagged.mg, 3.636914803812);
near(L.frame(five, 80).tagged.mg, 3.2774136709365);
near(d.mg, 3.2387237582431);
near(d.glucose, 49.74235031898112);
near(d.ml, 0);
assert.equal(u.peak, 46);
assert.equal(u.scheduled, true);
assert.equal(L.frame(v, 0).peak, null);
assert.equal(L.frame(v, 81).scheduled, false);
assert.deepEqual(L.difference(five, 80), d);
assert.deepEqual(day, backup);
for (let t = 1; t <= s.n; t++) {
  near(s.pool[t] - s.pool[t - 1], two.supply[t] - two.sink[t]);
  near(v.blood[t] + v.other[t] + v.inFlight[t] + v.stored[t] + v.voided[t], s.part.absorbed[t] * 800);
  assert.ok(v.fraction[t] >= two.fraction[t] && two.fraction[t] >= five.fraction[t]);
}
const csv = L.csv(v, 80)
  .trim()
  .split('\r\n')
  .map((row) => row.split(','));
assert.equal(csv.length, 82);
assert.ok(csv.every((r) => r.length === csv[0].length));
const column = (name) => csv.slice(1).map((r) => Number(r[csv[0].indexOf(name)]));
near(
  column('marked_to_target_mg').reduce((a, b) => a + b),
  u.tagged.mg,
);
near(column('whole_meal_delta_mg')[0], d.mg);
assert.equal(column('weight_in_target')[75], 1);
assert.equal(column('weight_in_target')[76], 0);

// Fractional bites must partition the full signal, even with a changing
// mixed-meal delay, additional dose, exercise, water and repeated voids.
const list = [
  e('meal', 0, { amount: 53, fat: 23, duration: 10 }),
  e('water', 22, { amount: 500 }),
  { ...pie, at: 25 },
  e('void', 0),
  e('walk', 37),
  e('void', 41, { amount: 61 }),
  e('meal', 68, { amount: 75, gi: 1, drinkRate: 2.5, duration: 5 }),
  e('void', 120, { amount: 35 }),
  e('void', 177),
  e('stress', 182),
];
for (const delay of [0, 1, 5, 15]) {
  const multi = run({ delay, initial: 0, threshold: 145 }, list, 310);
  const parts = [0, 0.128, 0.5, 0.911, 1];
  const all = L.solve(L.source(multi, 1), 1.75);
  const bites = parts.slice(1).map((to, j) => L.solve(L.source(multi, 1, { from: parts[j], to }), 1.75));
  const meals = [L.solve(L.source(multi, 0), 1.75), all, L.solve(L.source(multi, 2), 1.75)];
  for (let t = 0; t <= multi.n; t++) {
    for (const key of [
      'blood',
      'mean',
      'other',
      'excreted',
      'inFlight',
      'before',
      'stored',
      'released',
      'voided',
    ]) {
      near(
        bites.reduce((a, b) => a + b[key][t], 0),
        all[key][t],
        2e-7,
      );
    }
    assert.ok(meals.reduce((a, b) => a + b.fraction[t], 0) <= 1 + 1e-11);
    if (t <= 25 + delay) near(all.before[t], 0);
    if (t % 31 === 0 || [41, 120, 177].includes(t)) {
      const w = L.frame(all, t);
      near(
        w.tagged.mg,
        bites.reduce((a, b) => a + L.frame(b, t).tagged.mg, 0),
      );
      if (!t) {
        assert.equal(w.tagged.mgDl, null);
        assert.equal(w.fraction, null);
      }
      if (t === 120) near(w.tagged.mg, all.before[t] * 0.35);
    }
  }
  assert.deepEqual(L.difference(all, 120), L.difference(bites[0], 120));
  assert.throws(() => L.source(multi, 2, { from: 0, to: 0.2 }), RangeError);
  // A longer horizon is not an extra predictor for an earlier sample.
  const early = run(
    { delay, initial: 0, threshold: 145 },
    list.filter((x) => x.at <= 120),
    121,
  );
  const old = L.solve(L.source(early, 1), 1.75);
  near(L.frame(old, 120).tagged.mg, L.frame(all, 120).tagged.mg);
}

// Exhaust every legal integer allocation for small time-expanded flow
// networks, including forced excretion, a late arrival and earlier voids.
// Independent of the reverse optimization used in the app.
let seed = 514873;
function pick(n) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed * n) / 4294967296);
}
let forced = 0,
  interior = 0;
for (let trial = 0; trial < 700; trial++) {
  const n = 1 + pick(5),
    delay = pick(3);
  const renal = {
    settings: { background: 1, initial: 0, delay },
    initialMass: 0,
    baseline: 0,
    formed: [0],
    excreted: [0],
    samples: [],
    transitMass: [0],
    beforeMass: [0],
    beforeVolume: [0],
  };
  const pool = [1 + pick(4)],
    input = [0],
    output = [0],
    label = [0];
  let held = 0,
    water = 0,
    flight = 0;
  for (let t = 1; t <= n; t++) {
    const i = pick(6),
      o = pick(Math.min(6, pool[t - 1] + i)),
      z = pick(o + 1);
    pool.push(pool[t - 1] + i - o);
    input.push(i);
    output.push(o);
    label.push(pick(i + 1));
    renal.excreted.push(z);
    renal.formed.push(1);
    const arrive = renal.excreted[t - delay] || 0;
    held += arrive;
    water++;
    flight += z - arrive;
    renal.beforeMass.push(held);
    renal.beforeVolume.push(water);
    renal.transitMass.push(flight);
    if (pick(3)) {
      const percent = [25, 50, 100][pick(3)];
      renal.samples.push({ at: t, percent });
      held *= 1 - percent / 100;
      water *= 1 - percent / 100;
    }
  }
  const tiny = L.solve({ n, run: { person: { mass: 60 } }, renal, pool, input, output, label });
  const { target, low, high, tagged } = L.frame(tiny, n);
  let mn = Infinity,
    mx = -Infinity;
  function place(t, stock, sum) {
    if (t > n) {
      mn = Math.min(mn, sum);
      mx = Math.max(mx, sum);
      return;
    }
    const mass = stock + label[t],
      urine = renal.excreted[t];
    for (let flow = 0; flow <= urine; flow++) {
      for (let rest = 0; rest <= output[t] - urine; rest++) {
        const next = mass - flow - rest;
        if (next >= 0 && next <= pool[t]) place(t + 1, next, sum + flow * target.contribution[t]);
      }
    }
  }
  place(1, 0, 0);
  near(low, mn, 2e-12);
  near(high, mx, 2e-12);
  if (mn > 0) forced++;
  if (mn < tagged.mg && tagged.mg < mx) interior++;
}
assert.ok(forced > 5 && interior > 50, [forced, interior]);
const dry = L.frame(L.solve(L.source(run({ trace: 0, initial: 0, delay: 0 }, [e('meal')]), 0)), 1);
assert.equal(dry.tagged.mgDl, 0);
assert.equal(dry.fraction, null);
const wet = run({ initial: 600, concentration: 5000, delay: 15 });
const initial = L.frame(L.solve(L.source(wet, 0)), 0);
near(initial.opening, 30000);
near(initial.high, 0);
assert.throws(() => L.source(D.plan(profile, [pie], 210), 0), RangeError);
assert.throws(() => L.source(day, 1), RangeError);
assert.throws(() => L.source(day, 0, { from: 0.5, to: 0.5 }), RangeError);
assert.throws(() => L.frame(v, day.n + 1), RangeError);
for (const bad of [-1, 5.01, NaN, null, Infinity, '2']) assert.throws(() => L.solve(s, bad), RangeError);
assert.throws(() => L.minute(1, 2, 0, 0, 0, 0), RangeError);
assert.throws(() => L.minute(1, 0, 0, 1, 0, 0), RangeError);
assert.throws(() => L.minute(1, 2, 1, 0, 2, 0), RangeError);
console.log('Oral label and allocation bounds', forced, interior);
