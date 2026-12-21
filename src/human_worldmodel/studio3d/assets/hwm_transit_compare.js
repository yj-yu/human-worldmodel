/* Inputs and public aggregates for the independent drink comparison.
 * Matching a study determines which observed markers to draw. It never
 * selects a trajectory. Minute steps depend on actions and fitted weights. */
(function (root) {
  'use strict';
  const S = root.HWMStudio,
    T = S.Transit,
    data = S.TransitData;
  const minutes = 180;
  const blank = () => new Float64Array(minutes);
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  function manual(grams, watts, duration = 60, lead = 180) {
    if (
      ![grams, watts, duration, lead].every(Number.isInteger) ||
      grams < 0 ||
      grams > 65 ||
      watts < 0 ||
      watts > 160 ||
      duration < 0 ||
      duration > 60 ||
      lead < 10 ||
      lead > 180
    )
      throw new RangeError('history');
    const carbs = blank(),
      power = blank();
    carbs.fill(grams / 10, minutes - lead, minutes - lead + 10);
    power.fill(watts, minutes - duration);
    let visit = null;
    const breakfast = grams === 65 && lead === 180;
    const exercise = watts === 160 && duration === 60;
    if ((breakfast || !grams) && (exercise || !watts || !duration))
      visit = (breakfast ? 'B' : 'F') + (exercise ? 'E' : 'R');
    return { carbs, watts: power, visit };
  }
  // Take ONLY minutes strictly before the cursor. A planned meal spanning the
  // cursor contributes its already ingested portion. No glucose data are used.
  function capture(events, at) {
    if (!Number.isInteger(at) || at < 0) throw new RangeError('cursor');
    const carbs = blank(),
      watts = blank();
    for (const e of events) {
      if (!['meal', 'ergometer'].includes(e.kind) || e.at >= at) continue;
      for (let i = Math.max(0, minutes + e.at - at); i < minutes; i++) {
        const t = at - minutes + i;
        if (e.kind === 'meal') carbs[i] += S.Dynamics.intakeRate(e, t, e.amount - (e.fiber || 0));
        else if (t < e.at + e.duration) watts[i] += e.amount;
      }
    }
    const grams = sum(carbs),
      peak = Math.max(...watts),
      n = watts.filter((x) => x > 0).length;
    // Reject large out-of-domain exposures. Truncating e.g. a whole box of
    // snacks would silently change the question. The original timeline stays.
    const reason = grams > 65 + 1e-8 || peak > 160 || n > 60 ? 'range' : !grams && !peak ? 'empty' : null;
    return { carbs, watts, visit: null, at, grams, peak, duration: n, reason };
  }
  function observations(visit) {
    const measured = S.FluxData.arms[visit];
    if (measured)
      return Object.fromEntries(
        ['rate', 'glucose'].map((k) => [k, S.FluxData.times.map((at, i) => [at, measured[k].mean[i]])]),
      );
    return { rate: [], glucose: visit === 'FR' ? [30, 120].map((at, i) => [at, data.external.observed[i]]) : [] };
  }
  function solve(input, mode = 'scale', percent = 75, pooled = false) {
    if (
      input.reason ||
      !['scale', 'fit'].includes(mode) ||
      !Number.isInteger(percent) ||
      percent < 75 ||
      percent > 120
    )
      throw new RangeError('comparison');
    const design = T.history(input.carbs, input.watts);
    const curves = {};
    for (const k of mode === 'scale' ? ['glucose', 'scaled'] : ['glucose', 'first', 'joint']) {
      const method = (pooled ? 'pooled_' : '') + (k === 'scaled' ? 'glucose' : k);
      const scale = k === 'scaled' ? percent / 100 : 1;
      curves[k] = { method, scale, ...T.predict(data.weights[method], design, scale) };
    }
    const observed = observations(input.visit);
    const maxDifference =
      mode === 'scale'
        ? Math.max(...curves.glucose.glucose.map((v, i) => Math.abs(v - curves.scaled.glucose[i])))
        : null;
    return { input, design, curves, observed, maxDifference, mode, pooled };
  }
  function records({ input, curves, observed, pooled, mode }) {
    const header = [
      'minute',
      'prior_available_carb_g',
      'prior_cycling_W',
      'test_glucose_ingested_g',
      'group_rate_g_min',
      'group_glucose_change_mg_dL',
      'group_source',
      'fit_history',
    ];
    const fields = [
      'rate_g_min',
      'glucose_change_mg_dL',
      'in_transit_g',
      'appeared_g',
      'unassigned_g',
      'fraction',
      'volume_dL_kg',
      'scale',
    ];
    const methods = Object.keys(curves);
    for (const name of methods) for (const field of fields) header.push(name + '_' + field);
    const lines = [header.join(',')];
    const refs = Object.fromEntries(['rate', 'glucose'].map((k) => [k, new Map(observed[k])]));
    const study =
      input.visit === 'FR' ? 'Hall_S5_S8_CC_BY_4.0' : input.visit ? 'Edinburgh_Bath_608_CC_BY_4.0' : '';
    for (let i = -minutes; i <= 120; i++) {
      const row = [
        i,
        i < 0 ? input.carbs[i + minutes] : '',
        i < 0 ? input.watts[i + minutes] : '',
        i >= 0 && i < 120 ? (i < 5 ? 15 : 0) : '',
        refs.rate.get(i),
        refs.glucose.get(i),
        refs.glucose.has(i) ? study : '',
        pooled ? 'pooled' : 'conditioned',
      ];
      if (i < 0) row.length = header.length;
      else
        for (const out of Object.values(curves))
          row.push(
            out.rate[i],
            out.glucose[i],
            out.inTransit[i],
            out.appeared[i],
            out.unassigned[i],
            out.model.fraction,
            out.model.volume,
            out.scale,
          );
      lines.push(row.map((x) => (typeof x === 'number' ? Number(x.toFixed(10)) : x)).join(','));
    }
    return {
      name: 'glucose-transit-' + mode + '.csv',
      blob: new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }),
    };
  }
  S.TransitCompare = Object.freeze({ manual, capture, solve, records });
})(globalThis);
