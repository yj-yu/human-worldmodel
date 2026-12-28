/* Glucose mass balance at the proximal tubule and in the mixed sample.
 * These are two kidneys combined. The uniform distribution of saturation
 * concentrations is a model assumption, not a map of individual nephrons.
 * Derivation and limitations in tools/evidence/TUBULE.md. */
(function (S) {
  'use strict';
  const D = S.Dynamics,
    weights = [1 / 6, 2 / 6, 2 / 6, 1 / 6],
    count = 12;
  function check(a, b) {
    if (!(Math.abs(a - b) <= 1e-8 + 1e-11 * Math.abs(b))) throw RangeError('Tubular mass balance');
  }
  function tick(book, t) {
    if (!Number.isInteger(t) || t < 0 || t > book.n) throw RangeError('Tubular time');
  }
  // Integral of max(0,G-c) over [low,high] divided by its width.
  // Use the linear branch when the entire band is saturated to avoid
  // subtracting two large squared concentrations.
  function band(p, index, n) {
    const width = (2 * (D.renalMeanSaturation - p.threshold)) / n;
    return {
      low: p.threshold + index * width,
      high: p.threshold + (index + 1) * width,
      width,
      flow: p.filtration / (100 * n),
      leak: p.trace / 100,
    };
  }
  function totals(b) {
    return { low: b.low, high: b.high, filtered: 0, overflow: 0, trace: 0, saturated: 0 };
  }
  function add(row, b, g, w) {
    const excess = Math.max(0, g - b.low);
    const spill = excess >= b.width ? excess - b.width / 2 : (excess * excess) / (2 * b.width);
    const flow = w * b.flow;
    row.filtered += g * flow;
    row.overflow += spill * flow;
    row.trace += b.leak * (g - spill) * flow;
    row.saturated += w * Math.min(1, excess / b.width);
  }
  function close(row) {
    row.excreted = row.overflow + row.trace;
    row.reabsorbed = row.filtered - row.excreted;
    row.fraction = row.filtered > 0 ? row.excreted / row.filtered : null;
    return row;
  }
  function at(g, settings = {}) {
    const p = D.kidney(settings),
      expected = D.filtrationAt(g, p);
    const b = band(p, 0, 1),
      row = totals(b);
    add(row, b, g, 1);
    close(row);
    check(row.filtered, expected.filtered);
    check(row.excreted, expected.excreted);
    return row;
  }
  function integrate(stages, t, b) {
    const row = totals(b);
    for (let j = 0; j < 4; j++) add(row, b, stages[4 * (t - 1) + j], weights[j]);
    return close(row);
  }
  // All terms come from this run's exact stage values, even when the
  // threshold lies between two evaluations during a single minute.
  function build(run, audit = D.metabolism(run)) {
    const { n, start } = run,
      { renal: r, data } = audit;
    const p = r.settings,
      stages = r.glucoseStages;
    if (stages?.length !== 4 * n || data.glucose?.length !== n + 1) throw RangeError('Tubular stages');
    const bins = Array.from({ length: count }, (_, j) => band(p, j, count));
    const full = band(p, 0, 1),
      minutes = [null];
    let peak = 0,
      first = null,
      totalTrace = 0,
      totalOverflow = 0;
    for (let t = 0; t <= n; t++) {
      check(data.glucose[t], run.data.glucose[t]);
      check(r.volume[t], run.data.bladder[t]);
      if (!t) continue;
      const row = integrate(stages, t, full);
      check(row.filtered, r.filtered[t]);
      check(row.excreted, r.excreted[t]);
      totalTrace += row.trace;
      totalOverflow += row.overflow;
      check(totalTrace + totalOverflow, run.data.glucoseLoss[t]);
      if (row.overflow > 0 && first === null) first = t;
      if (!peak || row.filtered > minutes[peak].filtered) peak = t;
      minutes.push(row);
    }
    return { run, n, start, renal: r, data, bins, minutes, peak, first, totalTrace, totalOverflow };
  }
  // Keep every event and every other profile field fixed. Changing the
  // kidney can also change the plasma trajectory and the initial inventory.
  function compare(book, change) {
    const { person, events, n, start } = book.run;
    if (
      !change ||
      typeof change !== 'object' ||
      Array.isArray(change) ||
      !Object.keys(change).every((k) => ['filtration', 'threshold', 'trace'].includes(k))
    )
      throw RangeError('Tubular setting');
    const renal = D.kidney({ ...book.renal.settings, ...change });
    return build(D.plan({ ...person, renal }, events, n, start));
  }
  function sample(book, t) {
    const x = S.Specimen.build(book, t);
    let overflow = 0,
      trace = 0,
      largest = null;
    for (let u = 1; u <= t; u++) {
      const w = x.contribution[u],
        m = book.minutes[u];
      overflow += m.overflow * w;
      trace += m.trace * w;
      if (
        w * m.excreted > 0 &&
        (largest === null || w * m.excreted > x.contribution[largest] * book.minutes[largest].excreted)
      )
        largest = u;
    }
    const opening = x.bladder.mg + x.transit.mg;
    check(x.sample.mg, opening + trace + overflow);
    check(x.sample.mg, x.scheduled ? book.renal.released[t] : book.renal.beforeMass[t]);
    return {
      value: x.sample,
      scheduled: x.scheduled,
      bladder: x.bladder,
      transit: x.transit,
      contribution: x.contribution,
      opening,
      trace,
      overflow,
      largest,
    };
  }
  function frame(book, t) {
    tick(book, t);
    const { renal: r, data } = book,
      p = r.settings,
      g = data.glucose[t];
    const instant = at(g, p),
      minute = book.minutes[t];
    // At the opening there is no preceding minute. An instantaneous rate
    // can be inspected but cannot contribute glucose to the sample.
    const bands = book.bins.map((b) => {
      if (t) return integrate(r.glucoseStages, t, b);
      const row = totals(b);
      add(row, b, g, 1);
      return close(row);
    });
    const basis = minute || instant;
    for (const key of ['filtered', 'reabsorbed', 'overflow', 'trace', 'excreted', 'saturated'])
      check(
        bands.reduce((sum, v) => sum + v[key], 0),
        basis[key] * (key === 'saturated' ? bands.length : 1),
      );
    return {
      t,
      g,
      instant,
      minute,
      bands,
      sample: sample(book, t),
      arrival: t ? t + p.delay : null,
      moving: r.transitMass[t],
      delivered: r.delivered[t],
      formed: r.formed[t],
      settings: p,
      coupled: r.coupled,
      peak: book.peak,
      first: book.first,
    };
  }
  function csv(book, t) {
    const m = frame(book, t),
      s = m.sample,
      p = m.settings;
    const rows = [
      [
        'target_min',
        'selection',
        'coupled',
        'gfr_ml_min',
        'threshold_mg_dl',
        'trace_pct',
        'delay_min',
        'source',
        'formation_end_min',
        'arrival_min',
        'end_glucose_mg_dl',
        'mean_glucose_mg_dl',
        'filtered_mg',
        'returned_mg',
        'saturated_fraction',
        'overflow_mg',
        'trace_mg',
        'formed_ml',
        'fraction_in_target',
        'target_water_ml',
        'target_opening_mg',
        'target_overflow_mg',
        'target_trace_mg',
        'target_total_mg',
      ],
    ];
    const base = [
      t,
      s.scheduled ? 'void' : 'bladder',
      +m.coupled,
      p.filtration,
      p.threshold,
      p.trace,
      p.delay,
    ];
    for (const stock of ['bladder', 'transit']) {
      const { ml, mg } = s[stock];
      rows.push([...base, 'opening_' + stock, ...Array(11).fill(null), ml, mg, 0, 0, mg]);
    }
    for (let u = 1; u <= t; u++) {
      const a = book.minutes[u],
        w = s.contribution[u],
        ml = book.renal.formed[u];
      rows.push([
        ...base,
        'minute',
        u,
        u + p.delay,
        book.data.glucose[u],
        (100 * a.filtered) / p.filtration,
        a.filtered,
        a.reabsorbed,
        a.saturated,
        a.overflow,
        a.trace,
        ml,
        w,
        w * ml,
        0,
        w * a.overflow,
        w * a.trace,
        w * a.excreted,
      ]);
    }
    return rows.map((row) => row.join(',')).join('\n') + '\n';
  }
  S.Tubule = Object.freeze({ at, build, compare, frame, csv });
})(globalThis.HWMStudio);
