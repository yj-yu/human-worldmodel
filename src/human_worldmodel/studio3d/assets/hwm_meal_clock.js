/* Hold a common past, then condition the same recurrent model on a known
 * empty hour and an announced plan. Interpolate decoded glucose only.
 * Neither response timing nor effect size is hard-coded for a food. */
(function (S) {
  'use strict';
  const M = S.WristModel,
    { step, bins } = M;
  const comparators = ['shared', 'issue', 'full', 'empty', 'unknown', 'custom'];
  const reports = ['past', 'starts', 'empty', 'first15'];
  const weights = S.MealClockData.coefficient;
  for (const key of ['elapsed', 'issue', 'shared']) {
    const a = weights[key];
    if (
      !a ||
      a.length !== bins ||
      !a.every(
        (v, i) =>
          Number.isFinite(v) && v >= 0 && v <= 1 && (!i || v >= a[i - 1]) && (key !== 'shared' || v === a[0]),
      )
    )
      throw new Error('Invalid meal weights');
    Object.freeze(a);
  }
  Object.freeze(weights);
  function check(ok, key) {
    if (!ok) throw new RangeError(key);
  }
  function disclose(log, key) {
    check(reports.includes(key) && log.length === 2 * bins, 'comparison');
    return log.map((r, j) => {
      if (j < bins) return r;
      if (key === 'past') return null;
      if (key === 'starts') return r?.meal ? { meal: true, dose_known: false } : {};
      if (key === 'first15' && j < bins + 3) return r;
      return {};
    });
  }
  function inputs(history) {
    check(
      M.checked(history).every((r) => r[0] !== null && r[1] !== null),
      'paired',
    );
  }
  function run(predict, history, items) {
    inputs(history);
    const policy = { skin: 'off', gap: 0, glucose: true, diary: true };
    const empty = predict(history, disclose(items, 'empty'), policy);
    const full = predict(history, items, policy);
    const unknown = predict(history, disclose(items, 'past'), policy);
    const first = items.slice(bins).findIndex((r) => r?.meal);
    const rows = full.values.map((r, i) => {
      const z = empty.values[i][0],
        f = r[0];
      const age = first < 0 ? 0 : Math.max(0, i + 1 - first);
      check(age || z === f, 'timing');
      const gain = age ? weights.elapsed[age - 1] : 0;
      const shift = f - z;
      return {
        end: (i + 1) * step,
        since: age * step,
        elapsed: z + gain * shift,
        shared: z + weights.shared[i] * shift,
        issue: z + weights.issue[i] * shift,
        full: f,
        empty: z,
        unknown: unknown.values[i][0],
        last: history[bins - 1][0],
        gain,
        issueGain: age ? weights.issue[i] : 0,
        sharedGain: age ? weights.shared[i] : 0,
        fullClip: full.clipped[i][0],
        emptyClip: empty.clipped[i][0],
        unknownClip: unknown.clipped[i][0],
      };
    });
    return { first, rows, full, empty, unknown };
  }
  function shift(events, at, bin) {
    check(Number.isInteger(bin) && bin >= 0 && bin < bins, 'time');
    const isMeal = (e) => e.kind === 'meal' && e.at >= at && e.at < at + step * bins;
    const meals = events.filter(isMeal);
    check(meals.length, 'meal');
    const times = meals.map((e) => e.at - at);
    const delta = step * (bin - Math.floor(Math.min(...times) / step));
    check(Math.max(...times) + delta < step * bins, 'horizon');
    return events.map((e) => (isMeal(e) ? { ...e, at: e.at + delta } : e));
  }
  function mix(predict, s, log) {
    check(
      comparators.includes(s.against) && Number.isInteger(s.custom) && s.custom >= 0 && s.custom <= 100,
      'comparison',
    );
    const c = run(predict, s.history, log.items);
    const key = s.against;
    const adjusted = (k) => ({
      ...c.full,
      // The clock has only a glucose output. Never present a mixed vector
      // made of calibrated glucose and other, uncalibrated, sensor values.
      values: c.rows.map((r) => [k === 'custom' ? r.empty + (s.custom / 100) * (r.full - r.empty) : r[k]]),
      clipped: c.rows.map((r) => [
        k === 'unknown'
          ? r.unknownClip
          : k === 'empty'
            ? r.emptyClip
            : k === 'full'
              ? r.fullClip
              : r.emptyClip || r.fullClip,
      ]),
    });
    const a = adjusted('elapsed'),
      b = adjusted(key);
    const clock = { first: c.first, rows: c.rows };
    return {
      log,
      other: log,
      a,
      b,
      mode: 'clock',
      policy: a.chosen,
      clock,
      identical: a.values.every((r, i) => r[0] === b.values[i][0]),
    };
  }
  function future(predict, s, log) {
    inputs(s.history);
    const policy = { skin: 'both', gap: 0, glucose: true, diary: true };
    const a = predict(s.history, log.items, policy);
    const b = predict(s.history, disclose(log.items, s.report), policy);
    return {
      log,
      other: log,
      a,
      b,
      policy: a.chosen,
      mode: 'future',
      identical: a.values.every((row, i) => row.every((x, j) => x === b.values[i][j])),
    };
  }
  function csv(s) {
    const columns = [
      'end_min',
      'since_start_bin_min',
      'announced_start',
      'carb_g',
      'fat_g',
      'protein_g',
      'dose_capped',
      'elapsed_weight',
      'issue_weight',
      'shared_weight',
      'elapsed_mg_dl',
      'issue_mg_dl',
      'shared_mg_dl',
      'full_mg_dl',
      'empty_mg_dl',
      'unknown_mg_dl',
      'last_mg_dl',
      'full_clipped',
      'empty_clipped',
      'unknown_clipped',
      'b_model',
      'b_mg_dl',
      'manual_percent',
    ];
    const rows = s.clock.rows.map((r, i) => {
      const meal = s.log.items[i + bins],
        doses = M.axes.map((name) => meal[name] || 0);
      return [
        r.end,
        r.since || '',
        +!!meal.meal,
        ...doses,
        +doses.some((v, j) => v > M.cap * M.dose[j]),
        ...[
          r.gain,
          r.issueGain,
          r.sharedGain,
          r.elapsed,
          r.issue,
          r.shared,
          r.full,
          r.empty,
          r.unknown,
          r.last,
        ].map((x) => x.toFixed(8)),
        +r.fullClip,
        +r.emptyClip,
        +r.unknownClip,
        s.against,
        s.b.values[i][0].toFixed(8),
        s.against === 'custom' ? s.custom : '',
      ].join(',');
    });
    return [columns.join(','), ...rows].join('\r\n') + '\r\n';
  }
  S.MealClock = Object.freeze({
    run,
    mix,
    shift,
    disclose,
    future,
    csv,
    comparators: Object.freeze(comparators),
    reports: Object.freeze(reports),
  });
})(globalThis.HWMStudio);
