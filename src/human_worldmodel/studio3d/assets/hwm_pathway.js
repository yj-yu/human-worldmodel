/* Per-minute transport with two independent clocks. The body timeline uses
 * its actual events and profile. Research replays one recipe on the fixed
 * training clock. Sensor observations never change the balance of a body.
 * See docs/17-action-world-model.md and tools/evidence/MEAL_LEARNING.md. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    D = S.Dynamics,
    M = S.MealModel;
  const [emptying, sensitivity] = M.weights.kinetic;
  const probe = Object.freeze({ emptying, sensitivity });
  const parts = Object.freeze([
    'stomach',
    'intestine',
    'systemic',
    'glucose',
    'insulin',
    'kidney',
    'transit',
    'bladder',
  ]);
  const sum = (numbers) => numbers.reduce((v, s) => v + s, 0);
  function cumulative(values) {
    let v = 0;
    return Float64Array.from(values, (x) => (v += x));
  }
  function ledger(run, alternative = false) {
    const audit = D.metabolism(run, alternative ? probe : {});
    const { mass, renal, data, terms } = audit;
    const { n, events, start } = run;
    const total = Object.fromEntries(
      ['filtered', 'excreted', 'reabsorbed', 'formed', 'delivered', 'incoming', 'released', 'voided'].map((k) => [
        k,
        cumulative(renal[k]),
      ]),
    );
    const count = n + 1;
    const prior = (a, t) => (t ? a[t - 1] : a[0]);
    const change = (a) => Float64Array.from(a, (v, t) => v - prior(a, t));
    const emptying = change(Float64Array.from(mass.consumed, (v, t) => v - mass.stomach[t]));
    const uptake = change(mass.absorbed);
    const series = {
      stomach: mass.stomach,
      intestine: mass.intestine,
      systemic: mass.systemicRate,
      glucose: data.glucose,
      insulin: data.insulin,
      kidney: renal.excreted,
      transit: renal.transitMass,
      bladder: renal.concentration,
      volume: renal.volume,
      consumed: mass.consumed,
      absorbed: mass.absorbed,
      filtered: renal.filtered,
      reabsorbed: renal.reabsorbed,
      flow: renal.formed,
      mass: renal.mass,
      voided: renal.voided,
      released: renal.released,
      delivered: renal.delivered,
      emptying,
      uptake,
      glucoseChange: change(data.glucose),
      insulinChange: change(data.insulin),
    };
    const error = { food: 0, glucose: 0, insulin: 0, urine: 0, water: 0 };
    const check = (k, x) => {
      error[k] = Math.max(error[k], Math.abs(x));
    };
    // The fasting fluid already inside the ureters belongs to the initial
    // inventory. Glucose appearing in circulation is not a second meal.
    const carried = renal.transitMass[0] + renal.initialMass;
    const initial = renal.transitVolume[0] + renal.settings.initial;
    for (let t = 0; t < count; t++) {
      check('food', mass.consumed[t] - mass.stomach[t] - mass.intestine[t] - mass.absorbed[t]);
      check('glucose', sum(D.glucoseTerms.map((k) => terms[k][t])) - series.glucoseChange[t]);
      check('insulin', sum(D.insulinTerms.map((k) => terms[k][t])) - series.insulinChange[t]);
      check('urine', carried + total.excreted[t] - renal.transitMass[t] - renal.mass[t] - total.released[t]);
      check('water', initial + total.formed[t] - renal.transitVolume[t] - renal.volume[t] - total.voided[t]);
    }
    if (!Object.values(error).every((x) => x < 1e-6)) throw Error('Pathway conservation');
    return { ...audit, n, events, start, alternative, series, total, error };
  }
  function portion(ledger, t) {
    if (!Number.isInteger(t) || t < 0 || t > ledger.n) throw RangeError('time');
    const { renal } = ledger;
    const sample = renal.samples.find((v) => v.at === t);
    const concentration = renal.concentration[t];
    // Sample concentration is undefined at zero volume. Never turn an
    // empty bladder into a reading of 0 mg/dL.
    return {
      sample,
      concentration,
      percent: concentration === null ? null : concentration / 1000,
      volume: renal.beforeVolume[t],
      mass: renal.beforeMass[t],
      residual: renal.volume[t],
      remaining: renal.mass[t],
    };
  }
  function study(event) {
    // The external comparison uses a common pulse, GI, 08:00 start, 72 kg
    // and fasting 90. Strip food names, sugar subsets, water and duration.
    if (event.kind !== 'meal' || event.drinkRate !== undefined) throw RangeError('meal');
    const { amount, fat = 0, protein = 0, fiber = 0 } = event;
    const { mass_kg: mass, baseline_mg_dl: glucose, gi, start_min: start } = M.inputs;
    const meal = D.makeEvent('meal', 0, { amount, fat, protein, fiber, gi: gi / 100 });
    const n = M.times.at(-1);
    const run = { person: { mass, glucose }, events: [meal], start, n };
    const curve = (options) => {
      const output = D.metabolism(run, options).data.glucose;
      return Float64Array.from(output, (x) => x - output[0]);
    };
    const fixed = curve(),
      kinetic = curve(probe);
    const { available, factor } = D.mealKinetics(meal);
    const ridge = M.times.map((t, i) => {
      const [b, c, d, e] = M.weights.ridge[i];
      const residual = b + c * ((available - 50) / 50) + d * Math.log(factor) + (e * fixed[t]) / 40;
      return fixed[t] + Math.max(-20, Math.min(20, residual));
    });
    const outside = [amount, fat, protein, fiber].map((v, i) => v < M.support[i][0] || v > M.support[i][1]);
    return { fixed, kinetic, ridge, outside, available };
  }
  function update({ kinetic }, observation) {
    const { minute: s, change } = observation;
    if (!Number.isFinite(change) || !Number.isFinite(s) || s <= 25 || s > 30) throw RangeError('update');
    const i = Math.floor(s);
    const error = change - (kinetic[i] + (s - i) * (kinetic[i + 1] - kinetic[i]));
    return Array.from(kinetic, (v, t) => (t < s ? null : v + error * Math.exp(-(t - s) / 45)));
  }
  S.Pathway = Object.freeze({ ledger, portion, parts, study, update, probe });
})(globalThis);
