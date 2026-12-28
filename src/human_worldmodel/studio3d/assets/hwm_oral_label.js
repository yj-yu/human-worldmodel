/* A virtual mark on one meal or part of one meal. An observer of an
 * existing day, with no feedback into glucose, insulin or urine. All
 * amounts below are mg unless a field is explicitly in another unit.
 * See tools/evidence/ORAL_LABEL.md for assumptions and proof of bounds. */
(function (S) {
  'use strict';
  const D = S.Dynamics,
    P = S.Specimen;
  const small = 1e-8;
  function close(a, b) {
    if (!(Math.abs(a - b) < small + 1e-11 * Math.abs(b))) throw RangeError('Oral label balance');
  }
  function limit(x, cap) {
    if (!(x >= -small && x <= cap + small)) throw RangeError('Oral label amount');
    return Math.max(0, Math.min(cap, x));
  }
  function columns(n, ...keys) {
    return Object.fromEntries(keys.map((k) => [k, new Float64Array(n + 1)]));
  }
  // Keep the signs of the *integrated* closing-minute terms. Undo the
  // subtraction of basal renal loss before making either flux positive.
  // Baseline is a rate even with a nonstandard opening bladder content.
  function source(run, index, { from = 0, to = 1, audit = D.metabolism(run) } = {}) {
    const { n, start, events, person } = run;
    const { rows, distribution, terms, data, renal } = audit;
    if (!renal.coupled || !person.renal) throw RangeError('Coupled renal model required');
    if (!Number.isInteger(index) || !rows[index]) throw RangeError('Meal index');
    const row = rows[index],
      meal = events.filter((e) => e.kind === 'meal')[index];
    if (!meal || meal.at !== row.event.at) throw RangeError('Meal');
    const part = from === 0 && to === 1 ? row : D.pacedPortion(events, n, index, from, to);
    const { pool, input, output, label } = columns(n, 'pool', 'input', 'output', 'label');
    const termsToSplit = D.glucoseTerms.filter((k) => k !== 'excess' && k !== 'appearance');
    for (let t = 0; t <= n; t++) {
      close(data.glucose[t], run.data.glucose[t]);
      pool[t] = distribution * data.glucose[t];
      if (!t) continue;
      const food = terms.appearance[t] * distribution;
      close(food, (audit.mass.systemic[t] - audit.mass.systemic[t - 1]) * 1000);
      label[t] = limit((part.absorbed[t] - part.absorbed[t - 1]) * D.systemicFraction * 1000, food);
      let supply = food + renal.baseline,
        sink = renal.excreted[t];
      for (const k of termsToSplit) {
        const v = terms[k][t] * distribution;
        if (v > 0) supply += v;
        else sink -= v;
      }
      close(terms.excess[t] * distribution, renal.baseline - renal.excreted[t]);
      close(pool[t] - pool[t - 1], supply - sink);
      input[t] = supply;
      output[t] = sink;
    }
    return { n, start, run, renal, data, index, meal, part, from, to, pool, input, output, label };
  }

  const phi = (x) => (x === 0 ? 1 : -Math.expm1(-x) / x);
  // Exact passive fraction for a linear pool and constant minute fluxes.
  // mean is the fraction in outflow, not the closing pool fraction.
  function minute(b0, b1, i, o, l, f) {
    if (
      ![b0, b1, i, o, l, f].every(Number.isFinite) ||
      !(b0 > 0 && b1 > 0 && i >= 0 && o >= 0 && l >= 0 && l <= i && f >= 0 && f <= 1)
    )
      throw RangeError('Oral label minute');
    close(b1 - b0, i - o);
    const delta = b1 - b0,
      k = delta === 0 ? 1 / b0 : Math.log1p(delta / b0) / delta;
    const a = i * k,
      b = o * k,
      h = Math.exp(-a);
    if (i === 0) return { h, f, mean: f };
    const u = l / i;
    // 1 - b0*k*phi(o*k) is the time-average weight of new input.
    // Use its small-flux limit to avoid subtracting near-equal numbers.
    const w = a + b < 1e-5 ? a * (0.5 - (a + b) / 12) : limit(1 - b0 * k * phi(b), 1);
    return { h, f: limit(h * f - Math.expm1(-a) * u, 1), mean: limit((1 - w) * f + w * u, 1) };
  }
  function solve(s, r = 0) {
    if (!Number.isFinite(r) || r < 0 || r > 5) throw RangeError('Balanced exchange');
    const { n, pool, renal, input, output, label } = s,
      extra = r * s.run.person.mass;
    const { delay } = renal.settings;
    const v = columns(
      n,
      'h',
      'fraction',
      'mean',
      'blood',
      'other',
      'excreted',
      'inFlight',
      'before',
      'stored',
      'released',
      'voided',
      'supply',
      'sink',
    );
    const take = new Map(renal.samples.map((a) => [a.at, a.percent / 100]));
    v.h[0] = 1;
    let total = 0;
    for (let t = 1; t <= n; t++) {
      total += label[t];
      v.supply[t] = input[t] + extra;
      v.sink[t] = output[t] + extra;
      const m = minute(pool[t - 1], pool[t], v.supply[t], v.sink[t], label[t], v.fraction[t - 1]);
      v.h[t] = m.h;
      v.fraction[t] = m.f;
      v.mean[t] = m.mean;
      v.blood[t] = pool[t] * m.f;
      v.other[t] = v.other[t - 1] + (v.sink[t] - renal.excreted[t]) * m.mean;
      v.excreted[t] = renal.excreted[t] * m.mean;
      const arrival = t > delay ? v.excreted[t - delay] : 0;
      v.inFlight[t] = limit(v.inFlight[t - 1] + v.excreted[t] - arrival, renal.transitMass[t]);
      v.before[t] = limit(v.stored[t - 1] + arrival, renal.beforeMass[t]);
      v.released[t] = v.before[t] * (take.get(t) || 0);
      v.voided[t] = v.voided[t - 1] + v.released[t];
      v.stored[t] = v.before[t] - v.released[t];
      close(total, v.blood[t] + v.other[t] + v.inFlight[t] + v.voided[t] + v.stored[t]);
    }
    return { source: s, r, extra, ...v };
  }

  // With a fixed delay and proportional voids, nonzero target weights
  // increase (weakly) with formation time. Fill late urinary sinks first.
  // The same construction for unlabelled material gives the lower end.
  function maximum(v, target, invert = false) {
    const { pool, renal, label } = v.source;
    const last = Math.max(0, target.end - renal.settings.delay);
    const available = new Float64Array(last + 1);
    const entry = (t) => (invert ? v.supply[t] - label[t] : label[t]);
    available[0] = invert ? pool[0] : 0;
    for (let t = 1; t <= last; t++) {
      if (t > 1 && target.contribution[t] < target.contribution[t - 1]) throw RangeError('Arrival order');
      available[t] = Math.min(pool[t], available[t - 1] + entry(t));
    }
    let need = 0,
      total = 0;
    for (let t = last; t > 0; t--) {
      const now = Math.min(renal.excreted[t], Math.max(0, available[t - 1] + entry(t) - need));
      total += now * target.contribution[t];
      need = Math.max(0, need + now - entry(t));
    }
    if (need > available[0] + small) throw RangeError('Oral label stock');
    return total;
  }
  function frame(v, t) {
    const s = v.source;
    const target = P.build(s, t);
    const { sample, scheduled, bladder, transit, contribution } = target;
    const opening = bladder.mg + transit.mg;
    const mg = scheduled ? v.released[t] : v.before[t];
    const end = sample.mg - opening;
    const low = limit(end - maximum(v, target, true), mg),
      high = limit(maximum(v, target), end);
    limit(mg - low, high - low);
    let sum = 0,
      peak = null;
    for (let i = 1; i <= t; i++) {
      const z = contribution[i] * v.excreted[i];
      sum += z;
      if (z > 0 && (peak === null || z > contribution[peak] * v.excreted[peak])) peak = i;
    }
    close(sum, mg);
    const tagged = P.portion(sample.ml, mg);
    const fraction = sample.mg > 0 ? limit(mg / sample.mg, 1) : null;
    return { t, target, opening, sample, scheduled, tagged, fraction, low, high, peak };
  }

  // A different question. Remove the whole meal, including companions,
  // and resimulate. With a partial mark this still removes the whole meal.
  function omit(s) {
    const { person, events, n, start } = s.run;
    const remaining = events.filter((e) => e !== s.meal);
    if (remaining.length !== events.length - 1) throw RangeError('Meal');
    const run = D.plan(person, remaining, n, start);
    return { ...run, renal: D.metabolism(run).renal };
  }
  function difference(v, t, without = omit(v.source)) {
    const withMeal = P.build(v.source, t).sample;
    const withoutMeal = P.build(without, t).sample;
    const delta = (key) =>
      withMeal[key] === null || withoutMeal[key] === null ? null : withMeal[key] - withoutMeal[key];
    return {
      withMeal,
      withoutMeal,
      mg: delta('mg'),
      ml: delta('ml'),
      mgDl: delta('mgDl'),
      glucose: v.source.data.glucose[t] - without.data.glucose[t],
    };
  }

  function csv(v, t) {
    const { target, low, high, tagged } = frame(v, t);
    const s = v.source,
      d = difference(v, t);
    const rows = [
      [
        'target_min',
        'scheduled_void',
        'meal_index_0',
        'from_fraction',
        'to_fraction',
        'exchange_mg_kg_min',
        'minute_end',
        'pool_mg',
        'in_mg',
        'out_mg',
        'marked_in_mg',
        'retention',
        'pool_marked_fraction',
        'out_marked_fraction',
        'marked_pool_mg',
        'marked_other_cumulative_mg',
        'excreted_mg',
        'marked_excreted_mg',
        'marked_transit_mg',
        'marked_before_mg',
        'marked_held_mg',
        'marked_void_mg',
        'marked_void_cumulative_mg',
        'weight_in_target',
        'marked_to_target_mg',
        'target_ml',
        'target_mg',
        'target_marked_mg',
        'allocation_min_mg',
        'allocation_max_mg',
        'target_without_whole_meal_mg',
        'whole_meal_delta_mg',
      ],
    ];
    for (let i = 0; i <= t; i++) {
      const w = target.contribution[i];
      rows.push([
        t,
        +target.scheduled,
        s.index,
        s.from,
        s.to,
        v.r,
        i,
        s.pool[i],
        v.supply[i],
        v.sink[i],
        s.label[i],
        v.h[i],
        v.fraction[i],
        v.mean[i],
        v.blood[i],
        v.other[i],
        s.renal.excreted[i],
        v.excreted[i],
        v.inFlight[i],
        v.before[i],
        v.stored[i],
        v.released[i],
        v.voided[i],
        w,
        w * v.excreted[i],
        target.sample.ml,
        target.sample.mg,
        tagged.mg,
        low,
        high,
        d.withoutMeal.mg,
        d.mg,
      ]);
    }
    return (
      rows
        .map((row) => row.map((x) => (typeof x === 'number' ? Number(x.toPrecision(13)) : x)).join(','))
        .join('\r\n') + '\r\n'
    );
  }
  S.OralLabel = Object.freeze({ source, minute, solve, frame, omit, difference, csv });
})(globalThis.HWMStudio);
