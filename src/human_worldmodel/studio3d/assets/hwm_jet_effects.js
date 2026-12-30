/* Re-run the crossed settings in the same synthetic body. The order
 * here is the order of changing a parameter, never the order of events
 * within a day. All schedules share the same real simulation clock. */
(function (S) {
  'use strict';
  const inputs = ['grams', 'water', 'threshold'];
  const metrics = {
    glucose: 'blood_glucose_mg_dl',
    ml: 'target_ml',
    mg: 'target_mg',
    mgDl: 'target_mg_dl',
    marked: 'marked_target_mg',
    share: 'marked_share_pct',
  };
  const delta = (a, b) => (a == null || b == null ? null : b - a);
  const changed = (pair) => inputs.filter((k) => pair.request[k] !== pair.a[k]);
  function compare(keys, values) {
    const all = values.length - 1;
    const total = delta(values[0], values[all]);
    const parts = keys.map((key, j) => {
      const bit = 1 << j;
      const steps = [];
      let share = 0;
      for (let mask = 0; mask < all; mask++) {
        if (mask & bit) continue;
        const shift = delta(values[mask], values[mask | bit]);
        const weight = S.BodyResponse.weight(mask, keys.length);
        steps.push({ mask, next: mask | bit, shift, weight });
        if (shift == null) share = null;
        else if (share != null) share += weight * shift;
      }
      return { key, steps, alone: steps[0].shift, last: steps.at(-1).shift, share };
    });
    return { total, parts, values };
  }
  function create(lab, pair) {
    const keys = changed(pair),
      all = (1 << keys.length) - 1;
    const cases = Array(all + 1);
    cases[0] = pair.a;
    cases[all] = pair.b;
    let next = 1;
    function advance() {
      if (next >= all) return true;
      const patch = {};
      for (let i = 0; i < keys.length; i++) if (next & (1 << i)) patch[keys[i]] = pair.request[keys[i]];
      cases[next] = lab.solve(patch).b;
      ++next;
      return next >= all;
    }
    function progress() {
      return { done: Math.min(all + 1, next + 1), count: all + 1 };
    }
    function at(t, after = false) {
      if (next < all) throw RangeError('pending');
      const obs = cases.map((arm) => S.JetBranch.read(arm, t, after));
      const kind = obs[0].kind;
      const table = {};
      for (const k of Object.keys(metrics)) {
        const values = obs.map((row) => (k === 'share' && row.share != null ? row.share * 100 : row[k]));
        table[k] = compare(keys, values);
      }
      return { t, after, kind, table };
    }
    const parameters = (arm) => [arm.grams, arm.water, arm.threshold];
    // A fixed bit assignment keeps masks comparable across exports,
    // including a comparison where only two controls changed.
    const pattern = (mask) =>
      keys.reduce((bits, key, i) => (mask & (1 << i) ? bits | (1 << inputs.indexOf(key)) : bits), 0);
    function csv(t, after = false) {
      const { kind, table } = at(t, after);
      const { meal, index, from, to } = pair.a.trace.v.source;
      const head = [
        'day_second',
        'after_void',
        'material',
        'meal_index_0',
        'meal_second',
        'window_from',
        'window_to',
        'dose_unit',
        'metric',
        'change',
        'from_mask',
        'to_mask',
        'from_dose_g',
        'from_added_water_ml',
        'from_threshold_mg_dl',
        'to_dose_g',
        'to_added_water_ml',
        'to_threshold_mg_dl',
        'before',
        'after',
        'increment',
        'weight',
        'weighted_increment',
        'average_change',
        'applied_alone',
        'applied_last',
        'a_value',
        'b_value',
        'b_minus_a',
      ];
      const rows = [];
      for (const [k, metric] of Object.entries(metrics)) {
        const { parts, total, values } = table[k];
        for (const { key, share, alone, last, steps } of parts)
          for (const s of steps) {
            rows.push([
              t,
              Number(after),
              kind,
              index,
              meal.at * 60,
              from,
              to,
              S.Dynamics.offered(meal).items ? 'food' : 'carb',
              metric,
              key,
              pattern(s.mask),
              pattern(s.next),
              ...parameters(cases[s.mask]),
              ...parameters(cases[s.next]),
              values[s.mask],
              values[s.next],
              s.shift,
              s.weight,
              s.shift == null ? null : s.shift * s.weight,
              share,
              alone,
              last,
              values[0],
              values.at(-1),
              total,
            ]);
          }
      }
      return S.JetFiles.file(head, rows, 'hwm-meal-effects');
    }
    return { advance, progress, at, csv, keys };
  }
  S.JetEffects = Object.freeze({ create, changed });
})(globalThis.HWMStudio);
